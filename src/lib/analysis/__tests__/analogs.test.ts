import { describe, expect, it } from "vitest";
import type { Point } from "../../types";
import {
  ANALOG_DEFAULTS,
  analogFeatureTable,
  computeAnalogs,
  longMaWindow,
  selectAnalogs,
  summarizeReturns,
} from "../analogs";
import { dailyVol, rsi, sma } from "../indicators";

const DAY = 86400;

/** Small seeded PRNG (mulberry32) so synthetic markets are reproducible. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(rand: () => number): number {
  const u = Math.max(rand(), 1e-12);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand());
}

/** Weekday-only daily closes (a geometric random walk with drift) starting Mon 2016-12-05. */
function randomWalk(n: number, seed: number, mu = 0.0003, sigma = 0.012): Point[] {
  const rand = mulberry32(seed);
  const out: Point[] = [];
  let t = Date.UTC(2016, 11, 5) / 1000;
  let logP = Math.log(100);
  while (out.length < n) {
    const wd = new Date(t * 1000).getUTCDay();
    if (wd !== 0 && wd !== 6) {
      out.push([t, Math.exp(logP)]);
      logP += mu + sigma * gaussian(rand);
    }
    t += DAY;
  }
  return out;
}

const TEN_YEARS = 2610; // ≈ 10 years of weekdays
const opts = { asset: "test", assetName: "테스트 자산" };

describe("computeAnalogs on a 10-year random walk with drift", () => {
  const pts = randomWalk(TEN_YEARS, 20261206);
  const n = pts.length;
  const res = computeAnalogs(pts, opts);

  it("returns a result with the requested shape", () => {
    expect(res).not.toBeNull();
    const r = res!;
    expect(r.asset).toBe("test");
    expect(r.assetName).toBe("테스트 자산");
    expect(r.asOf).toBe(pts[n - 1][0]);
    expect(r.years).toBeCloseTo(10, 0);
    expect(r.horizons.map((h) => h.days)).toEqual([5, 20, 60]);
    expect(r.baseline.map((h) => h.days)).toEqual([5, 20, 60]);
    expect(r.note).toContain("보장하지 않습니다");
  });

  it("finds at most k matches and uses every match at every horizon", () => {
    const r = res!;
    expect(r.matches).toBeGreaterThan(0);
    expect(r.matches).toBeLessThanOrEqual(ANALOG_DEFAULTS.k);
    for (const h of r.horizons) expect(h.samples).toBe(r.matches);
  });

  it("produces finite, ordered statistics", () => {
    for (const h of [...res!.horizons, ...res!.baseline]) {
      for (const x of [h.mean, h.median, h.winRate, h.p10, h.p90]) expect(Number.isFinite(x)).toBe(true);
      expect(h.winRate).toBeGreaterThanOrEqual(0);
      expect(h.winRate).toBeLessThanOrEqual(100);
      expect(h.p10).toBeLessThanOrEqual(h.median);
      expect(h.median).toBeLessThanOrEqual(h.p90);
    }
  });

  it("computes the baseline over every eligible day (lookback 200, last 60 days excluded)", () => {
    const eligible = n - 1 - 60 - (200 - 1) + 1;
    for (const b of res!.baseline) expect(b.samples).toBe(eligible);
  });

  it("only matches days at least 60 trading days before the end, most recent first", () => {
    const r = res!;
    const cutoff = pts[n - 1 - ANALOG_DEFAULTS.excludeRecent][0];
    expect(r.episodes.length).toBeGreaterThan(0);
    expect(r.episodes.length).toBeLessThanOrEqual(ANALOG_DEFAULTS.maxEpisodes);
    for (const e of r.episodes) {
      expect(e.date).toBeLessThanOrEqual(cutoff);
      expect(Number.isFinite(e.ret20)).toBe(true);
    }
    const dates = r.episodes.map((e) => e.date);
    expect([...dates].sort((a, b) => b - a)).toEqual(dates);
  });

  it("de-clusters matches: no two matched days within 10 trading days", () => {
    const indexOf = new Map(pts.map((p, i) => [p[0], i]));
    const idx = res!.episodes.map((e) => indexOf.get(e.date) as number);
    for (let a = 0; a < idx.length; a++)
      for (let b = a + 1; b < idx.length; b++) expect(Math.abs(idx[a] - idx[b])).toBeGreaterThan(ANALOG_DEFAULTS.minGap);
  });

  it("reports the episode's forward 20-day return from the data", () => {
    const indexOf = new Map(pts.map((p, i) => [p[0], i]));
    for (const e of res!.episodes) {
      const i = indexOf.get(e.date) as number;
      expect(e.ret20).toBeCloseTo((pts[i + 20][1] / pts[i][1] - 1) * 100, 1); // rounded to 0.01 in the result
    }
  });

  it("describes the current state with concrete numbers", () => {
    const c = res!.conditions;
    expect(c.length).toBeGreaterThanOrEqual(3);
    expect(c.length).toBeLessThanOrEqual(5);
    for (const line of c) expect(line).toMatch(/\d/);
    expect(c.some((l) => l.startsWith("RSI(14) "))).toBe(true);
    expect(c.some((l) => l.startsWith("최근 20거래일 "))).toBe(true);
    expect(c.some((l) => l.includes("200일 이동평균 대비"))).toBe(true);
  });

  it("is deterministic", () => {
    expect(computeAnalogs(pts, opts)).toEqual(res);
  });
});

describe("computeAnalogs edge cases", () => {
  it("returns null for series shorter than ~300 points", () => {
    expect(computeAnalogs(randomWalk(299, 1), opts)).toBeNull();
    expect(computeAnalogs(randomWalk(120, 1), opts)).toBeNull();
    expect(computeAnalogs([], opts)).toBeNull();
  });

  it("works from 300 points with the 120-day average", () => {
    const r = computeAnalogs(randomWalk(300, 2), opts);
    expect(r).not.toBeNull();
    expect(r!.conditions.some((l) => l.includes("120일 이동평균 대비"))).toBe(true);
    expect(r!.note).toContain("표본이 적어"); // few de-clustered matches → explicit caution
  });

  it("returns null when the forward horizon leaves too few comparable days", () => {
    expect(computeAnalogs(randomWalk(400, 3), { ...opts, horizons: [250] })).toBeNull();
  });

  it("honours custom horizons and k", () => {
    const pts = randomWalk(1500, 4);
    const r = computeAnalogs(pts, { ...opts, horizons: [30, 10, 10], k: 12 })!;
    expect(r.horizons.map((h) => h.days)).toEqual([10, 30]);
    expect(r.matches).toBeLessThanOrEqual(12);
    const cutoff = pts[pts.length - 1 - 60][0];
    for (const e of r.episodes) expect(e.date).toBeLessThanOrEqual(cutoff);
  });

  it("accepts a k smaller than the usual minimum sample", () => {
    const r = computeAnalogs(randomWalk(1500, 4), { ...opts, k: 2 });
    expect(r).not.toBeNull();
    expect(r!.matches).toBe(2);
  });

  it("uses calendar-day wording for 365-day markets", () => {
    const r = computeAnalogs(randomWalk(800, 5), { ...opts, periodsPerYear: 365 })!;
    expect(r.conditions.some((l) => l.startsWith("최근 20일 "))).toBe(true);
  });

  it("ignores invalid, non-positive and out-of-order points", () => {
    const pts = randomWalk(700, 6);
    const dirty: Point[] = [];
    pts.forEach((p, i) => {
      dirty.push(p);
      if (i % 50 === 0) dirty.push([p[0] + 60, Number.NaN]);
      if (i % 61 === 0) dirty.push([p[0] + 120, 0]);
      if (i % 77 === 0) dirty.push([p[0] - 3600, p[1] * 2]); // goes back in time → dropped
    });
    expect(computeAnalogs(dirty, opts)).toEqual(computeAnalogs(pts, opts));
  });

  it("finds past days in the same phase of a recurring pattern", () => {
    const rand = mulberry32(7);
    const period = 250;
    const t0 = Date.UTC(2016, 11, 5) / 1000;
    const pts: Point[] = Array.from({ length: 2520 }, (_, i) => [
      t0 + i * DAY,
      100 * Math.exp(0.25 * Math.sin((2 * Math.PI * i) / period) + 0.004 * gaussian(rand)),
    ]);
    const r = computeAnalogs(pts, { ...opts, k: 8 })!;
    const phaseNow = (pts.length - 1) % period;
    for (const e of r.episodes) {
      const d = Math.abs((Math.round((e.date - t0) / DAY) % period) - phaseNow);
      expect(Math.min(d, period - d)).toBeLessThanOrEqual(30); // random days would average ±62
    }
  });
});

describe("analogFeatureTable", () => {
  const v = randomWalk(800, 8).map((p) => p[1]);
  const table = analogFeatureTable(v, 200);

  it("starts once the 200-day lookback is available", () => {
    expect(table.start).toBe(199);
    expect(table.rows[198]).toBeUndefined();
    expect(table.rows[199]).toBeDefined();
    expect(longMaWindow(599)).toBe(120);
    expect(longMaWindow(600)).toBe(200);
  });

  it("has no look-ahead: row i only depends on values up to i", () => {
    for (const i of [199, 250, 431, 650, 799]) {
      expect(analogFeatureTable(v.slice(0, i + 1), 200).rows[i]).toEqual(table.rows[i]);
    }
  });

  it("matches the reference indicators", () => {
    for (const i of [210, 500, 799]) {
      const past = v.slice(0, i + 1);
      const row = table.rows[i]!;
      expect(row.ma20Gap).toBeCloseTo(v[i] / (sma(past, 20) as number) - 1, 10);
      expect(row.ma60Gap).toBeCloseTo(v[i] / (sma(past, 60) as number) - 1, 10);
      expect(row.maLongGap).toBeCloseTo(v[i] / (sma(past, 200) as number) - 1, 10);
      expect(row.rsi14).toBeCloseTo(rsi(past, 14) as number, 8);
      expect(row.ret20).toBeCloseTo(v[i] / v[i - 20] - 1, 12);
      expect(row.volRatio).toBeCloseTo((dailyVol(past, 20) as number) / (dailyVol(past, 120) as number), 8);
    }
  });
});

describe("selectAnalogs", () => {
  it("picks nearest first and skips days within minGap of a pick (ties → more recent)", () => {
    const cands = Array.from({ length: 31 }, (_, j) => ({ index: 100 + j, dist: Math.abs(j - 15) }));
    cands.push({ index: 50, dist: Number.NaN });
    const picked = selectAnalogs(cands, 5, 10);
    expect(picked).toEqual([115, 126, 104]);
  });

  it("stops at k", () => {
    const cands = Array.from({ length: 100 }, (_, j) => ({ index: j * 20, dist: j }));
    expect(selectAnalogs(cands, 7)).toEqual([0, 20, 40, 60, 80, 100, 120]);
  });
});

describe("summarizeReturns", () => {
  it("computes mean, median, win rate and interpolated p10/p90", () => {
    const s = summarizeReturns(20, [7, -2, 3, 0, 1, 6, -1, 5, 2, 4, Number.NaN]);
    expect(s).toEqual({ days: 20, samples: 10, mean: 2.5, median: 2.5, winRate: 70, p10: -1.1, p90: 6.1 });
  });

  it("handles one sample and no samples", () => {
    expect(summarizeReturns(5, [3])).toEqual({ days: 5, samples: 1, mean: 3, median: 3, winRate: 100, p10: 3, p90: 3 });
    expect(summarizeReturns(5, []).samples).toBe(0);
  });
});
