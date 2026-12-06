import { describe, expect, it } from "vitest";
import {
  annualVol,
  clamp,
  correlation,
  dailyVol,
  ema,
  maxDrawdown,
  mean,
  pctReturn,
  percentileRank,
  rangePosition,
  returns,
  rsi,
  sma,
  smaSeries,
  stdev,
} from "../indicators";

const range = (n: number, start = 1) => Array.from({ length: n }, (_, i) => start + i);

describe("mean / stdev", () => {
  it("computes the mean and the sample standard deviation", () => {
    expect(mean([1, 2, 3, 4])).toBe(2.5);
    expect(mean([])).toBeUndefined();
    expect(stdev([2, 4, 4, 4, 5, 5, 7, 9])).toBeCloseTo(2.13809, 4); // sample (n−1)
    expect(stdev([1])).toBeUndefined();
  });
});

describe("sma / smaSeries / ema", () => {
  it("averages the last n values", () => {
    expect(sma(range(10), 3)).toBe(9);
    expect(sma(range(10), 10)).toBe(5.5);
  });

  it("returns undefined without enough data or for a non-positive window", () => {
    expect(sma([1, 2], 3)).toBeUndefined();
    expect(sma(range(5), 0)).toBeUndefined();
  });

  it("smaSeries aligns with the input and matches sma at every index", () => {
    const v = [5, 3, 8, 1, 9, 2, 7];
    const s = smaSeries(v, 3);
    expect(s.slice(0, 2)).toEqual([undefined, undefined]);
    for (let i = 2; i < v.length; i++) expect(s[i]).toBeCloseTo(sma(v.slice(0, i + 1), 3) as number, 12);
  });

  it("ema of a constant series is that constant", () => {
    expect(ema(new Array(30).fill(7), 10)).toBeCloseTo(7, 12);
    expect(ema([1, 2], 5)).toBeUndefined();
  });
});

describe("rsi (Wilder, 14)", () => {
  it("is 100 for a series that only rises and 0 for one that only falls", () => {
    expect(rsi(range(30))).toBe(100);
    expect(rsi(range(30).reverse())).toBe(0);
  });

  it("is ≈50 for an alternating up/down series", () => {
    const alt = Array.from({ length: 60 }, (_, i) => (i % 2 === 0 ? 10 : 11));
    const r = rsi(alt) as number;
    expect(r).toBeGreaterThan(45);
    expect(r).toBeLessThan(55);
  });

  it("is 50 for a flat series and undefined with fewer than n+1 values", () => {
    expect(rsi(new Array(20).fill(5))).toBe(50);
    expect(rsi(range(14))).toBeUndefined();
    expect(rsi(range(15))).toBe(100);
  });

  it("is higher when gains dominate", () => {
    const upish = Array.from({ length: 40 }, (_, i) => 100 + i + (i % 3 === 0 ? -1.5 : 0));
    const downish = upish.map((x) => 300 - x);
    expect(rsi(upish) as number).toBeGreaterThan(60);
    expect(rsi(downish) as number).toBeLessThan(40);
  });
});

describe("returns / pctReturn / volatility", () => {
  it("computes simple returns and n-period % returns", () => {
    const r = returns([100, 110, 99]);
    expect(r).toHaveLength(2);
    expect(r[0]).toBeCloseTo(0.1, 12);
    expect(r[1]).toBeCloseTo(-0.1, 12);
    expect(returns([0, 10, 11])).toHaveLength(1); // a zero base is skipped
    expect(pctReturn([100, 105, 120], 2)).toBeCloseTo(20, 12);
    expect(pctReturn([100, 105], 2)).toBeUndefined();
  });

  it("volatility is zero for constant growth and annualizes with √periods", () => {
    const geo = Array.from({ length: 80 }, (_, i) => 100 * 1.01 ** i);
    expect(dailyVol(geo, 60)).toBeCloseTo(0, 10);
    const zig = Array.from({ length: 80 }, (_, i) => (i % 2 === 0 ? 100 : 102));
    const d = dailyVol(zig, 60) as number;
    expect(annualVol(zig, 60, 252)).toBeCloseTo(d * Math.sqrt(252) * 100, 10);
    expect(annualVol(zig, 60, 365)).toBeCloseTo(d * Math.sqrt(365) * 100, 10);
  });
});

describe("maxDrawdown", () => {
  it("finds the deepest peak-to-trough decline (negative fraction)", () => {
    expect(maxDrawdown([100, 120, 90, 130, 65])).toBeCloseTo(-0.5, 12);
    expect(maxDrawdown([100, 80, 120, 108])).toBeCloseTo(-0.2, 12);
  });

  it("is 0 for a rising series and undefined for an empty one", () => {
    expect(maxDrawdown(range(10))).toBe(0);
    expect(maxDrawdown([])).toBeUndefined();
  });
});

describe("rangePosition / percentileRank", () => {
  it("places the last value inside the [min, max] of the window (0–100)", () => {
    expect(rangePosition([1, 2, 3, 4, 5], 5)).toBe(100);
    expect(rangePosition([5, 4, 3, 2, 1], 5)).toBe(0);
    expect(rangePosition([0, 10, 5], 3)).toBe(50);
    expect(rangePosition([10, 0, 100, 25], 3)).toBe(25); // window = last 3 values
  });

  it("is 50 for a flat window and undefined with < 2 values", () => {
    expect(rangePosition([3, 3, 3])).toBe(50);
    expect(rangePosition([3])).toBeUndefined();
  });

  it("ranks with half credit for ties", () => {
    expect(percentileRank([1, 2, 3, 4], 3)).toBe(62.5);
    expect(percentileRank([], 1)).toBeUndefined();
  });
});

describe("correlation / clamp", () => {
  it("is ±1 for perfectly linear relations and undefined for flat input", () => {
    const x = [1, 2, 3, 4, 5];
    expect(correlation(x, x.map((v) => 3 * v + 2))).toBeCloseTo(1, 12);
    expect(correlation(x, x.map((v) => -v))).toBeCloseTo(-1, 12);
    expect(correlation(x, [2, 2, 2, 2, 2])).toBeUndefined();
    expect(correlation([1, 2], [1, 2])).toBeUndefined();
  });

  it("clamps", () => {
    expect(clamp(5, 0, 1)).toBe(1);
    expect(clamp(-5, 0, 1)).toBe(0);
    expect(clamp(0.5, 0, 1)).toBe(0.5);
  });
});
