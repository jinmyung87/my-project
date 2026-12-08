import { describe, expect, it } from "vitest";
import type { Point } from "../../../types";
import { HISTORY_ASSETS, historyAsset } from "../assets";
import { buildAssetSeries } from "../build";
import { buildAssetHistoryContent, buildWhatIfContent, buildYearContent, fmtValue, josa, peerRows, simulateYear } from "../content";
import { decodeSeries, encodeSeries } from "../packed";
import {
  alignAsOf,
  availableYears,
  cagr,
  dailyByKst,
  dayOfYmd,
  kstDay,
  kstYmd,
  lookupDay,
  maxDrawdown,
  monthlyStats,
  parseDayKey,
  simulate,
  startableYears,
  thinWeekly,
  usdOzToKrwDon,
  yearlyStats,
} from "../stats";

const DAY = 86400;
/** unix seconds at a given UTC hour of a civil date */
const at = (y: number, m: number, d: number, h = 0) => Date.UTC(y, m - 1, d, h) / 1000;

/** daily series (every calendar day) between two dates with a value function of the day offset */
function daily(from: [number, number, number], days: number, f: (i: number) => number, hourUtc = 0): Point[] {
  const t0 = at(...from, hourUtc);
  return Array.from({ length: days }, (_, i) => [t0 + i * DAY, f(i)] as Point);
}

describe("KST calendar", () => {
  it("keys US and Korean closes of the same date to the same KST day", () => {
    expect(kstDay(at(2020, 3, 2, 14))).toBe(kstDay(at(2020, 3, 2, 0))); // 23:00 KST vs 09:00 KST
    expect(kstYmd(at(2020, 12, 31, 16))).toEqual({ y: 2021, m: 1, d: 1 }); // 01:00 KST next day
  });
  it("parses date keys and rejects invalid dates", () => {
    expect(parseDayKey("2020-02-29")).toBe(dayOfYmd(2020, 2, 29));
    expect(parseDayKey("2021-02-29")).toBeNull();
    expect(parseDayKey("2021-13-01")).toBeNull();
    expect(parseDayKey("abc")).toBeNull();
  });
  it("keeps one point per KST day (latest wins)", () => {
    const pts: Point[] = [
      [at(2020, 1, 2, 0), 1],
      [at(2020, 1, 2, 6), 2],
      [at(2020, 1, 3, 0), 3],
    ];
    expect(dailyByKst(pts)).toEqual([
      [at(2020, 1, 2, 6), 2],
      [at(2020, 1, 3, 0), 3],
    ]);
  });
});

describe("KRW conversion by date alignment", () => {
  it("uses the same-day FX close, forward-fills weekends and drops points before FX data", () => {
    // BTC every day (Fri 2020-01-03 … Mon 01-06), FX only on weekdays from 01-03
    const btc: Point[] = [
      [at(2020, 1, 2), 100],
      [at(2020, 1, 3), 110],
      [at(2020, 1, 4), 120],
      [at(2020, 1, 5), 130],
      [at(2020, 1, 6), 140],
    ];
    const fx: Point[] = [
      [at(2020, 1, 3), 1000],
      [at(2020, 1, 6), 1200],
    ];
    expect(alignAsOf(btc, fx, (a, b) => a * b)).toEqual([
      [at(2020, 1, 3), 110_000],
      [at(2020, 1, 4), 120_000],
      [at(2020, 1, 5), 130_000],
      [at(2020, 1, 6), 168_000],
    ]);
  });
  it("matches a COMEX close (05:00 UTC) with the KRW close of the same KST date", () => {
    const gold: Point[] = [[at(2020, 1, 3, 5), 1500]];
    const fx: Point[] = [
      [at(2020, 1, 2, 0), 1000],
      [at(2020, 1, 3, 0), 1200],
    ];
    const [[, v]] = alignAsOf(gold, fx, usdOzToKrwDon);
    expect(v).toBeCloseTo((1500 * 1200 * 3.75) / 31.1034768, 6);
  });
  it("drops points when the FX series has a long gap", () => {
    const a: Point[] = [[at(2020, 3, 1), 1]];
    const b: Point[] = [[at(2020, 1, 1), 1]];
    expect(alignAsOf(a, b, (x, y) => x * y)).toEqual([]);
  });
  it("buildAssetSeries converts per asset kind", () => {
    const fx: Point[] = [[at(2020, 1, 2), 1000]];
    const raw: Point[] = [[at(2020, 1, 2, 14), 3000]];
    const spx = buildAssetSeries(historyAsset("sp500")!, raw, fx)!;
    expect(spx.display[0][1]).toBe(3000);
    expect(spx.krw[0][1]).toBe(3_000_000);
    const jpy = buildAssetSeries(historyAsset("jpy")!, [[at(2020, 1, 2), 9.5]], null)!;
    expect(jpy.display[0][1]).toBeCloseTo(950);
    expect(buildAssetSeries(historyAsset("bitcoin")!, raw, null)).toBeNull();
  });
});

describe("nearest-date lookup", () => {
  const pts: Point[] = [
    [at(2020, 1, 2), 10], // Thu
    [at(2020, 1, 3), 11], // Fri
    [at(2020, 1, 6), 12], // Mon
  ];
  it("returns the exact day", () => {
    expect(lookupDay(pts, dayOfYmd(2020, 1, 3))).toMatchObject({ exact: true, point: pts[1] });
  });
  it("falls back to the previous trading day on a weekend", () => {
    expect(lookupDay(pts, dayOfYmd(2020, 1, 5))).toMatchObject({ exact: false, before: true, gapDays: 2, point: pts[1] });
  });
  it("uses the first close when the date is before the data", () => {
    expect(lookupDay(pts, dayOfYmd(2019, 12, 25))).toMatchObject({ before: false, gapDays: 8, point: pts[0] });
  });
  it("returns null far after the end", () => {
    expect(lookupDay(pts, dayOfYmd(2020, 3, 1))).toBeNull();
    expect(lookupDay([], 1)).toBeNull();
  });
});

describe("yearly / monthly stats", () => {
  // 2019-12-20 … 2021-03-31, value = day index + 100
  const pts = daily([2019, 12, 20], 468, (i) => 100 + i);
  const years = yearlyStats(pts);
  it("groups by KST year with first/last/avg/high/low and changes", () => {
    expect(years.map((y) => y.key)).toEqual([2019, 2020, 2021]);
    const y2020 = years[1];
    expect(y2020.count).toBe(366);
    expect(y2020.first.v).toBe(112);
    expect(y2020.last.v).toBe(477);
    expect(y2020.avg).toBeCloseTo((112 + 477) / 2, 6);
    expect(y2020.high.v).toBe(477);
    expect(y2020.low.v).toBe(112);
    expect(y2020.changePct).toBeCloseTo((477 / 112 - 1) * 100, 6);
    expect(y2020.periodChangePct).toBeCloseTo((477 / 111 - 1) * 100, 6);
    expect(years[0].periodChangePct).toBeUndefined();
  });
  it("publishes only years with enough data", () => {
    expect(availableYears(pts)).toEqual([2020, 2021]); // 2019: 12 days only
  });
  it("what-if years need data from early January", () => {
    expect(startableYears(pts)).toEqual([2020, 2021]);
    const late = daily([2017, 11, 9], 400, () => 1);
    expect(startableYears(late)).toEqual([2018]);
  });
  it("monthly stats chain the previous month's close", () => {
    const months = monthlyStats(pts, 2020, years[0].last.v);
    expect(months).toHaveLength(12);
    expect(months[0].periodChangePct).toBeCloseTo((142 / 111 - 1) * 100, 6);
    expect(months[1].first.v).toBe(143);
  });
});

describe("CAGR, MDD, simulation", () => {
  it("computes CAGR and refuses short spans", () => {
    expect(cagr(100, 200, 2)).toBeCloseTo((Math.SQRT2 - 1) * 100, 6);
    expect(cagr(100, 200, 0.5)).toBeUndefined();
    expect(cagr(0, 200, 3)).toBeUndefined();
  });
  it("finds the maximum drawdown and its recovery", () => {
    const pts: Point[] = [10, 20, 15, 5, 12, 25, 22].map((v, i) => [at(2020, 1, 1 + i), v] as Point);
    const dd = maxDrawdown(pts)!;
    expect(dd.pct).toBeCloseTo(-75, 6);
    expect(dd.peak.v).toBe(20);
    expect(dd.trough.v).toBe(5);
    expect(dd.recovered?.v).toBe(25);
    expect(maxDrawdown([[1, 1], [2, 2]] as Point[])!.pct).toBe(0);
  });
  it("simulates a lump sum from the first close on/after the start day", () => {
    const pts = daily([2018, 1, 2], 365 * 3, (i) => 100 * 2 ** (i / 365));
    const sim = simulate(pts, dayOfYmd(2018, 1, 1), 1_000_000)!;
    expect(sim.start.v).toBe(100);
    expect(sim.finalValue).toBeCloseTo(1_000_000 * (pts.at(-1)![1] / 100), 3);
    expect(sim.cagrPct).toBeCloseTo(100, 0);
    expect(sim.mdd.pct).toBe(0);
    expect(simulate(pts, dayOfYmd(2030, 1, 1), 1)).toBeNull();
    expect(simulate(pts, dayOfYmd(2018, 1, 1), 0)).toBeNull();
  });
});

describe("packed wire format", () => {
  it("round-trips KST days and values", () => {
    const pts: Point[] = [
      [at(2020, 1, 2, 14), 3257.85],
      [at(2020, 1, 3, 14), 3234.85],
      [at(2020, 1, 6, 14), 3246.28],
    ];
    const back = decodeSeries(encodeSeries(pts));
    expect(back.map((p) => kstDay(p[0]))).toEqual(pts.map((p) => kstDay(p[0])));
    expect(back.map((p) => p[1])).toEqual([3257.85, 3234.85, 3246.28]);
  });
});

describe("content builders", () => {
  const gold = historyAsset("gold")!;
  // 2017-01-02 … ~2020-06: rising with a dip in 2018
  const pts = daily([2017, 1, 2], 1270, (i) => 150_000 + i * 100 - (i > 400 && i < 600 ? 30_000 : 0));
  const years = availableYears(pts);

  it("asset page summary has the all-time high/low and no unresolved particles", () => {
    const c = buildAssetHistoryContent(gold, pts, years)!;
    expect(c.high.v).toBe(pts.at(-1)![1]);
    const text = [c.h1, c.description, ...c.summary, ...c.facts, ...c.faq.map((f) => f.a)].join(" ");
    expect(text).not.toMatch(/NaN|undefined|Infinity|은\(는\)|이\(가\)/);
    expect(text).toContain(fmtValue(gold, c.high.v));
  });

  it("year page text differs between years", () => {
    const a = buildYearContent(gold, pts, 2018, years)!;
    const b = buildYearContent(gold, pts, 2019, years)!;
    expect(a.summary[0]).not.toBe(b.summary[0]);
    expect(a.months).toHaveLength(12);
    const text = [a.description, ...a.summary, ...a.facts, ...a.faq.map((f) => f.a)].join(" ");
    expect(text).not.toMatch(/NaN|undefined|Infinity|은\(는\)|이\(가\)/);
  });

  it("what-if content ranks peers and includes the compliance line", () => {
    const btc = pts.map(([t, v]) => [t, v * (1 + (t - pts[0][0]) / (DAY * 300))] as Point);
    const peers = peerRows(
      [
        { id: "gold", krw: pts },
        { id: "bitcoin", krw: btc },
      ],
      2018,
    );
    expect(peers).toHaveLength(2);
    const sim = simulateYear(pts, 2018)!;
    const c = buildWhatIfContent(gold, 2018, sim, peers);
    expect(c.rank).toBe(2);
    const text = [c.h1, c.description, ...c.summary, ...c.facts, ...c.faq.map((f) => f.a)].join(" ");
    expect(text).toContain("과거 수익률은 미래 수익을 보장하지 않습니다");
    expect(text).not.toMatch(/NaN|undefined|Infinity|은\(는\)|을\(를\)|추천|매수하세요/);
  });

  it("registry ids are unique", () => {
    expect(new Set(HISTORY_ASSETS.map((a) => a.id)).size).toBe(HISTORY_ASSETS.length);
  });
});

describe("helpers", () => {
  it("josa picks particles after values and names", () => {
    expect(josa("925,568원/돈", "으로/로")).toBe("925,568원/돈으로");
    expect(josa("5,223.94pt", "은/는")).toBe("5,223.94pt는");
    expect(josa("달러", "으로/로")).toBe("달러로");
    expect(josa("2021년 비트코인 가격", "은/는")).toBe("2021년 비트코인 가격은");
    expect(josa("S&P 500", "이/가")).toBe("S&P 500이");
  });
  it("thinWeekly keeps the first and last closes", () => {
    const pts = daily([2020, 1, 1], 30, (i) => i); // Wed 2020-01-01
    const w = thinWeekly(pts);
    expect(w[0]).toEqual(pts[0]);
    expect(w.at(-1)).toEqual(pts.at(-1));
    expect(w.length).toBeLessThan(8);
  });
});
