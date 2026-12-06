import { describe, expect, it } from "vitest";
import type { Point } from "../../types";
import {
  alignedReturns,
  decomposeKrwChange,
  describeCorrelation,
  describeKrwChange,
  returnCorrelation,
} from "../drivers";

const DAY = 86400;
/** Mon 2026-01-05 00:00 UTC */
const T0 = Date.UTC(2026, 0, 5) / 1000;

/** deterministic, irregular daily series (every calendar day) */
function wiggly(n: number, phase = 0): Point[] {
  return Array.from({ length: n }, (_, i) => [T0 + i * DAY, 100 * Math.exp(0.02 * Math.sin(i * 1.7 + phase) + 0.001 * i)] as Point);
}

const weekdaysOnly = (p: Point[]) => p.filter(([t]) => ![0, 6].includes(new Date(t * 1000).getUTCDay()));

describe("returnCorrelation", () => {
  const a = wiggly(120);

  it("is 1 for proportional series", () => {
    const b = a.map(([t, v]) => [t, v * 2.5] as Point);
    expect(returnCorrelation(a, b)).toBeCloseTo(1, 10);
  });

  it("is ≈ -1 for an inverse series", () => {
    const b = a.map(([t, v]) => [t, 1e4 / v] as Point);
    expect(returnCorrelation(a, b) as number).toBeLessThan(-0.99);
  });

  it("aligns by calendar day: different intraday times and a weekday-only market still match", () => {
    const shifted = a.map(([t, v]) => [t + 15 * 3600, v * 3] as Point); // same UTC day, later hour
    expect(returnCorrelation(a, shifted)).toBeCloseTo(1, 10);
    // a 24/7 market vs. its weekday-only copy: returns span the same intervals (Fri → Mon)
    expect(returnCorrelation(a, weekdaysOnly(a))).toBeCloseTo(1, 10);
    const { ra, rb } = alignedReturns(a, weekdaysOnly(a));
    expect(ra).toEqual(rb);
  });

  it("uses only the last `days` overlapping returns", () => {
    // identical for 90 days, then b moves opposite to a for the last 30 days
    const b: Point[] = a.map(([t, v], i) => [t, i < 90 ? v : (a[89][1] * a[89][1]) / v] as Point);
    expect(returnCorrelation(a, b, 25) as number).toBeLessThan(-0.99);
    expect(returnCorrelation(a, b, 119) as number).toBeGreaterThan(returnCorrelation(a, b, 25) as number);
  });

  it("returns undefined without enough overlap or for flat series", () => {
    expect(returnCorrelation(a.slice(0, 10), a.slice(0, 10))).toBeUndefined(); // 9 returns < 20
    expect(returnCorrelation(a.slice(0, 60), a.slice(60))).toBeUndefined(); // no common days
    expect(returnCorrelation(a, a.map(([t]) => [t, 5] as Point))).toBeUndefined();
    expect(returnCorrelation(a, a, 2)).toBeUndefined();
    expect(returnCorrelation([], a)).toBeUndefined();
  });

  it("stays within [-1, 1]", () => {
    const b = wiggly(120, 1.3);
    const c = returnCorrelation(a, b) as number;
    expect(c).toBeGreaterThanOrEqual(-1);
    expect(c).toBeLessThanOrEqual(1);
  });
});

describe("describeCorrelation", () => {
  it("names strength and direction", () => {
    expect(describeCorrelation(0.85)).toBe("강한 양(+)의 상관");
    expect(describeCorrelation(-0.7)).toBe("강한 음(-)의 상관");
    expect(describeCorrelation(0.5)).toBe("뚜렷한 양(+)의 상관");
    expect(describeCorrelation(-0.3)).toBe("약한 음(-)의 상관");
    expect(describeCorrelation(0.2)).toBe("약한 양(+)의 상관");
    expect(describeCorrelation(0.1)).toBe("상관 거의 없음");
    expect(describeCorrelation(-0.19)).toBe("상관 거의 없음");
    expect(describeCorrelation(Number.NaN)).toBe("상관 판단 불가");
  });
});

describe("decomposeKrwChange", () => {
  it("splits a KRW change into asset, FX and cross terms that add up", () => {
    const d = decomposeKrwChange(1, -0.5); // gold +1% in USD, USD/KRW −0.5%
    expect(d.total).toBeCloseTo(0.495, 12); // 1.01 × 0.995 − 1
    expect(d.asset).toBe(1);
    expect(d.fx).toBe(-0.5);
    expect(d.cross).toBeCloseTo(-0.005, 12);
    expect(d.asset + d.fx + d.cross).toBeCloseTo(d.total, 12);
  });

  it("matches (1 + a)(1 + f) − 1 for large moves", () => {
    const d = decomposeKrwChange(-10, -2);
    expect(d.total).toBeCloseTo((0.9 * 0.98 - 1) * 100, 10);
    expect(d.cross).toBeCloseTo(0.2, 12);
    expect(decomposeKrwChange(10, 10).total).toBeCloseTo(21, 10);
  });

  it("is all zeros when nothing moved", () => {
    expect(decomposeKrwChange(0, 0)).toEqual({ total: 0, asset: 0, fx: 0, cross: 0 });
  });

  it("describes the split in one line", () => {
    expect(describeKrwChange(decomposeKrwChange(-0.8, -0.4), { total: "국내 금값", asset: "국제 금" })).toBe(
      "국내 금값 -1.20% = 국제 금 -0.80% + 환율 -0.40%",
    );
    expect(describeKrwChange(decomposeKrwChange(-10, -2), { total: "원화 비트코인", asset: "달러 비트코인", fx: "원/달러" })).toBe(
      "원화 비트코인 -11.80% = 달러 비트코인 -10.00% + 원/달러 -2.00% + 교차효과 +0.20%p",
    );
  });
});
