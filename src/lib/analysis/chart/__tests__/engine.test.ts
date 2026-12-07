import { describe, expect, it } from "vitest";
import type { Point } from "@/lib/types";
import type { ChartAnalysis, ChartAssetMeta } from "../contracts";
import {
  analyzeChart,
  buildZones,
  dealingRange,
  detectStructure,
  findLiquidity,
  findSwings,
  fmtBand,
  labelSwings,
  MIN_BARS,
  trendOf,
  WINDOW,
  type Swing,
} from "../engine";

const DAY = 86400;
const T0 = Date.UTC(2026, 0, 5) / 1000;
const TAU = 2 * Math.PI;

function series(n: number, f: (i: number) => number): Point[] {
  return Array.from({ length: n }, (_, i) => [T0 + i * DAY, f(i)] as Point);
}

const INDEX_META: ChartAssetMeta = { id: "kospi", name: "코스피", pairLabel: "코스피 지수", currency: "", digits: 2, marketHref: "/stocks" };
const KRW_META: ChartAssetMeta = { id: "ethereum", name: "이더리움", pairLabel: "ETH/KRW", currency: "KRW", digits: 0, marketHref: "/crypto/ethereum" };
const USD_META: ChartAssetMeta = { id: "bitcoin", name: "비트코인", pairLabel: "BTC/USD", currency: "USD", digits: 0, marketHref: "/bitcoin" };

const wave = (i: number, period = 20, amp = 0.03) => 1 + amp * Math.sin((TAU * i) / period);
const UP = series(250, (i) => 100 * Math.exp(0.004 * i) * wave(i));
const DOWN = series(250, (i) => 100 * Math.exp(-0.004 * i) * wave(i));
const RANGE = series(250, (i) => 100 * (1 + 0.05 * Math.sin((TAU * i) / 25) + 0.004 * Math.sin(i * 1.7)));
const V = series(180, (i) => (i < 120 ? 100 * Math.exp(-0.004 * i) : 100 * Math.exp(-0.48 + 0.004 * (i - 120))) * wave(i));
const FLAT = series(120, () => 50);

const BANNED = ["매수", "매도", "사세요", "팔으세요", "진입", "손절", "익절", "목표가", "목표", "수익 보장", "확실", "반드시"];

function allStrings(a: ChartAnalysis): string[] {
  return [...a.summary, a.scenarios.up, a.scenarios.down, a.bias.label, ...a.bias.reasons.map((r) => r.text)];
}

function expectCleanText(a: ChartAnalysis) {
  for (const s of allStrings(a)) {
    expect(s.length).toBeGreaterThan(0);
    for (const w of BANNED) expect(s, `banned "${w}" in: ${s}`).not.toContain(w);
    expect(s).not.toMatch(/NaN|undefined|Infinity|null|\[object/);
    expect(s).not.toMatch(/은\(는\)|을\(를\)/);
  }
  expect(a.summary).toHaveLength(3);
  expect(a.summary[2].endsWith("과거 가격 패턴의 구조 진단이며 매매 권유가 아닙니다.")).toBe(true);
}

function expectSaneNumbers(a: ChartAnalysis) {
  expect(a.bias.score).toBeGreaterThanOrEqual(-100);
  expect(a.bias.score).toBeLessThanOrEqual(100);
  expect(Number.isInteger(a.bias.score)).toBe(true);
  expect(Object.is(a.bias.score, -0)).toBe(false);
  // everything numeric in the result is finite
  JSON.stringify(a, (_k, v) => {
    if (typeof v === "number") expect(Number.isFinite(v)).toBe(true);
    return v;
  });
  // zones on the correct side, ≤ 3 per side, sorted by distance
  const sup = a.zones.filter((z) => z.kind === "support");
  const res = a.zones.filter((z) => z.kind === "resistance");
  expect(sup.length).toBeLessThanOrEqual(3);
  expect(res.length).toBeLessThanOrEqual(3);
  for (const z of sup) expect(z.mid).toBeLessThanOrEqual(a.price);
  for (const z of res) expect(z.mid).toBeGreaterThan(a.price);
  for (const z of a.zones) {
    expect(z.low).toBeLessThanOrEqual(z.mid);
    expect(z.high).toBeGreaterThanOrEqual(z.mid);
    expect([1, 2, 3]).toContain(z.strength);
    expect(z.distancePct).toBeCloseTo((z.mid / a.price - 1) * 100, 8);
  }
  const d = a.zones.map((z) => Math.abs(z.distancePct));
  expect(d).toEqual([...d].sort((x, y) => x - y));
  // swings alternate and are time-ordered
  for (let i = 1; i < a.swings.length; i++) {
    expect(a.swings[i].kind).not.toBe(a.swings[i - 1].kind);
    expect(a.swings[i].t).toBeGreaterThan(a.swings[i - 1].t);
  }
  for (const p of a.liquidity) expect(p.ts.length).toBeGreaterThanOrEqual(2);
  if (a.range) {
    expect(a.range.high).toBeGreaterThan(a.range.low);
    expect(a.range.eq).toBeCloseTo((a.range.high + a.range.low) / 2, 8);
  }
  expect(a.events.length).toBeLessThanOrEqual(4);
}

describe("analyzeChart — synthetic structures", () => {
  it("clean uptrend → up structure, latest break is an up BOS, positive score", () => {
    const a = analyzeChart(UP, INDEX_META);
    expect(a.insufficient).toBeUndefined();
    expect(a.trend).toBe("up");
    expect(a.events.at(-1)).toMatchObject({ kind: "BOS", direction: "up" });
    expect(a.bias.score).toBeGreaterThan(15);
    expect(a.bias.side).toBe("up");
    expect(a.bias.reasons[0]).toMatchObject({ sign: 1 });
    expect(a.summary[0]).toMatch(/^\d{1,2}월 \d{1,2}일 기준 코스피는 고점과 저점이 함께 높아지는 상승 구조/);
    expect(a.swings.filter((s) => s.kind === "high").slice(1).every((s) => s.label === "HH")).toBe(true);
    expect(a.swings.filter((s) => s.kind === "low").slice(1).every((s) => s.label === "HL")).toBe(true);
    expectCleanText(a);
    expectSaneNumbers(a);
  });

  it("clean downtrend → down structure, latest break is a down BOS, negative score", () => {
    const a = analyzeChart(DOWN, KRW_META);
    expect(a.trend).toBe("down");
    expect(a.events.at(-1)).toMatchObject({ kind: "BOS", direction: "down" });
    expect(a.bias.score).toBeLessThan(-15);
    expect(a.bias.side).toBe("down");
    expect(a.summary[0]).toContain("이더리움은 고점과 저점이 함께 낮아지는 하락 구조");
    expect(a.summary[1]).toMatch(/원/);
    expectCleanText(a);
    expectSaneNumbers(a);
  });

  it("range → range trend, equal highs/lows become liquidity pools, zones on both sides", () => {
    const a = analyzeChart(RANGE, USD_META);
    expect(a.trend).toBe("range");
    expect(Math.abs(a.bias.score)).toBeLessThan(60);
    expect(a.liquidity.length).toBeGreaterThan(0);
    expect(a.zones.some((z) => z.kind === "support")).toBe(true);
    expect(a.zones.some((z) => z.kind === "resistance")).toBe(true);
    expect(a.zones.some((z) => z.touches >= 3)).toBe(true);
    expect(a.scenarios.up).toContain("$");
    expectCleanText(a);
    expectSaneNumbers(a);
  });

  it("V-reversal → a CHoCH up after the down BOS, ends in an up structure", () => {
    const a = analyzeChart(V, INDEX_META);
    const chochUp = a.events.find((e) => e.kind === "CHoCH" && e.direction === "up");
    expect(chochUp).toBeDefined();
    expect(chochUp!.t).toBeGreaterThan(V[120][0]);
    // full event history (the result keeps only the latest 4): the decline produced down BOS first
    const { events } = detectStructure(a.points, findSwings(a.points, 4), 4);
    const firstChoch = events.findIndex((e) => e.kind === "CHoCH" && e.direction === "up");
    expect(events.slice(0, firstChoch).some((e) => e.kind === "BOS" && e.direction === "down")).toBe(true);
    expect(a.trend).toBe("up");
    expect(a.bias.score).toBeGreaterThan(0);
    expectCleanText(a);
    expectSaneNumbers(a);
  });

  it("flat line → no swings, no zones, neutral, still a complete analysis", () => {
    const a = analyzeChart(FLAT, INDEX_META);
    expect(a.insufficient).toBeUndefined();
    expect(a.swings).toEqual([]);
    expect(a.zones).toEqual([]);
    expect(a.liquidity).toEqual([]);
    expect(a.range).toBeNull();
    expect(a.trend).toBe("range");
    expect(a.bias).toMatchObject({ score: 0, side: "neutral", label: "중립" });
    expect(a.changePct).toBe(0);
    expectCleanText(a);
    expectSaneNumbers(a);
  });

  it("too-short series → insufficient with safe empty fields", () => {
    const a = analyzeChart(UP.slice(0, MIN_BARS - 1), INDEX_META);
    expect(a.insufficient).toBe(true);
    expect(a).toMatchObject({ swings: [], events: [], zones: [], liquidity: [], range: null, trend: "range" });
    expect(a.bias).toMatchObject({ score: 0, side: "neutral", label: "중립", reasons: [] });
    expect(a.price).toBe(UP[MIN_BARS - 2][1]);
    expect(a.summary[0]).toMatch(/^\d{1,2}월 \d{1,2}일 기준 코스피는/);
    expectCleanText(a);

    const empty = analyzeChart([], USD_META);
    expect(empty).toMatchObject({ insufficient: true, asOf: 0, price: 0, changePct: null, points: [] });
    expectCleanText(empty);
  });

  it("filters NaN / zero / negative / infinite values, sorts and de-duplicates timestamps", () => {
    const dirty: Point[] = [...UP].reverse();
    dirty.splice(10, 0, [T0 + 3 * DAY, Number.NaN], [T0 + 4 * DAY, 0], [T0 + 5 * DAY, -3], [T0 + 6 * DAY, Infinity], [Number.NaN, 100]);
    dirty.push([UP[200][0], UP[200][1]]); // duplicate timestamp
    const a = analyzeChart(dirty, INDEX_META);
    const b = analyzeChart(UP, INDEX_META);
    expect(a.points).toEqual(b.points);
    expect(a).toEqual(b);
    expectSaneNumbers(a);
  });

  it("uses at most WINDOW bars and reports asOf / price / changePct of the last bar", () => {
    const long = series(600, (i) => 100 * Math.exp(0.002 * i) * wave(i, 30));
    const a = analyzeChart(long, INDEX_META);
    expect(a.points).toHaveLength(WINDOW);
    expect(a.asOf).toBe(long[599][0]);
    expect(a.price).toBe(long[599][1]);
    expect(a.changePct).toBeCloseTo((long[599][1] / long[598][1] - 1) * 100, 10);
  });

  it("is deterministic and JSON-serializable", () => {
    for (const s of [UP, DOWN, RANGE, V, FLAT]) {
      const a = analyzeChart(s, KRW_META);
      expect(analyzeChart(s, KRW_META)).toEqual(a);
      expect(JSON.parse(JSON.stringify(a))).toEqual(a);
    }
  });

  it("never throws and keeps text clean on noisy pseudo-random walks", () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) - 0.5;
    for (const [meta, vol] of [
      [USD_META, 0.03],
      [KRW_META, 0.05],
      [INDEX_META, 0.008],
    ] as const) {
      for (let run = 0; run < 5; run++) {
        let v = 1000;
        const s = series(200 + run * 13, () => (v *= 1 + vol * rnd() * 2));
        const a = analyzeChart(s, meta);
        expectCleanText(a);
        expectSaneNumbers(a);
      }
    }
  });
});

describe("building blocks", () => {
  const P = (vals: number[]): Point[] => vals.map((v, i) => [T0 + i * DAY, v]);

  it("findSwings marks fractal pivots and merges consecutive same-kind pivots keeping the extreme", () => {
    const pts = P([1, 2, 3, 5, 3, 2, 1, 2, 3, 2, 1, 0.5, 1, 2, 3, 4, 3, 2, 1]);
    expect(findSwings(pts, 2).map((s) => [s.kind, s.price, s.i])).toEqual([
      ["high", 5, 3],
      ["low", 1, 6],
      ["high", 3, 8],
      ["low", 0.5, 11],
      ["high", 4, 15],
    ]);
    // two highs with no confirmed low between them → only the higher one survives
    expect(findSwings(P([1, 2, 5, 3, 4, 3.5, 6, 2, 1, 2, 3]), 2).map((s) => [s.kind, s.price])).toEqual([
      ["high", 6],
      ["low", 1],
    ]);
    // plateau top is marked once (first bar)
    expect(findSwings(P([1, 2, 3, 3, 2, 1, 2]), 2).map((s) => s.i)).toEqual([2]);
  });

  it("labelSwings / trendOf", () => {
    const sw: Swing[] = [
      { t: 1, price: 10, kind: "high", i: 1 },
      { t: 2, price: 8, kind: "low", i: 2 },
      { t: 3, price: 12, kind: "high", i: 3 },
      { t: 4, price: 9, kind: "low", i: 4 },
    ];
    expect(labelSwings(sw).map((s) => s.label)).toEqual([undefined, undefined, "HH", "HL"]);
    expect(trendOf(sw, 0.01)).toBe("up");
    // a close below the last swing low counts as a provisional LL → no longer up
    expect(trendOf(sw, 0.01, 8.5)).toBe("range");
    expect(trendOf(sw.slice(0, 3), 0.01)).toBe("range");
  });

  it("detectStructure: BOS in the trend direction, CHoCH on the first break against it", () => {
    // up legs, then a break below the last higher low
    const pts = P([10, 11, 12, 11, 10.5, 11.5, 13, 12, 11.2, 12, 14, 13, 12, 11, 10, 9]);
    const sw = findSwings(pts, 1);
    const { events } = detectStructure(pts, sw, 1);
    expect(events.map((e) => `${e.kind}:${e.direction}`)).toEqual(["BOS:up", "BOS:up", "CHoCH:down"]);
    expect(events[2]).toMatchObject({ level: 11.2, swingT: pts[8][0], t: pts[13][0] });
    for (const e of events) expect(e.swingT).toBeLessThan(e.t);
  });

  it("buildZones clusters nearby swings and splits support / resistance around price", () => {
    const sw: Swing[] = [
      { t: 1, price: 100, kind: "low", i: 1 },
      { t: 2, price: 120, kind: "high", i: 2 },
      { t: 3, price: 100.3, kind: "low", i: 3 },
      { t: 4, price: 119.8, kind: "high", i: 4 },
      { t: 5, price: 100.1, kind: "low", i: 95 },
    ];
    const z = buildZones(sw, 110, 0.005, 100);
    expect(z).toHaveLength(2);
    const sup = z.find((x) => x.kind === "support")!;
    const res = z.find((x) => x.kind === "resistance")!;
    expect(sup).toMatchObject({ touches: 3, strength: 3, lastT: 5 });
    expect(res).toMatchObject({ touches: 2, strength: 1 });
    expect(sup.low).toBeLessThanOrEqual(100);
    expect(res.high).toBeGreaterThanOrEqual(120);
  });

  it("findLiquidity: equal highs form a buy-side pool that is swept once a close exceeds it", () => {
    const pts = P([5, 8, 10, 8, 6, 8, 10.02, 8, 6, 7, 8, 9, 9.5]);
    const sw = findSwings(pts, 2);
    const pools = findLiquidity(pts, sw, 9.5, 0.005);
    expect(pools[0]).toMatchObject({ kind: "buy-side", price: 10.02, swept: false, ts: [pts[2][0], pts[6][0]] });
    expect(pools).toContainEqual(expect.objectContaining({ kind: "sell-side", price: 6, swept: false }));
    const pts2 = [...pts, [T0 + 13 * DAY, 10.5] as Point];
    const after = findLiquidity(pts2, findSwings(pts2, 2), 10.5, 0.005);
    expect(after.find((p) => p.kind === "buy-side")).toMatchObject({ price: 10.02, swept: true });
  });

  it("dealingRange: position, premium/discount and the OTE band of the latest leg", () => {
    const pts = P([100, 104, 108, 112, 110, 106, 102, 104, 108, 112, 116, 120, 118, 117]);
    const sw = findSwings(pts, 2);
    const r = dealingRange(pts, sw, 117)!;
    expect(r).toMatchObject({ high: 120, low: 102, zone: "premium" });
    expect(r.position).toBeCloseTo(15 / 18, 10);
    expect(r.ote).toMatchObject({ legDirection: "up" });
    expect(r.ote!.low).toBeCloseTo(120 - 0.79 * 18, 10);
    expect(r.ote!.high).toBeCloseTo(120 - 0.62 * 18, 10);
  });

  it("fmtBand formats with the asset unit and zone precision", () => {
    expect(fmtBand(64200, 65100, KRW_META)).toBe("64,200~65,100원");
    expect(fmtBand(4120, 4180, USD_META)).toBe("$4,120~$4,180");
    expect(fmtBand(2450.12, 2480.55, INDEX_META)).toBe("2,450~2,481");
    expect(fmtBand(633.04, 647.25, INDEX_META)).toBe("633.0~647.3");
  });
});
