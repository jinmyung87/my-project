import { describe, expect, it } from "vitest";
import type { Point } from "../../types";
import {
  changeOverDays,
  combineAsOf,
  dayIndex,
  downsample,
  last,
  rangeOverDays,
  scale,
  sliceDays,
  values,
  withLatest,
} from "../series";

const DAY = 86400;
/** 2026-01-05 00:00 UTC (a Monday) */
const T0 = Date.UTC(2026, 0, 5) / 1000;
const at = (day: number, hour = 0) => T0 + day * DAY + hour * 3600;

/** one point per day: value = start + i */
function daily(n: number, start = 100): Point[] {
  return Array.from({ length: n }, (_, i) => [at(i), start + i] as Point);
}

describe("dayIndex", () => {
  it("groups timestamps by UTC calendar day", () => {
    expect(dayIndex(at(3, 0))).toBe(dayIndex(at(3, 23)));
    expect(dayIndex(at(4, 0))).toBe(dayIndex(at(3, 23)) + 1);
  });
});

describe("combineAsOf", () => {
  const a: Point[] = [
    [at(0), 10],
    [at(1), 11],
    [at(2), 12],
    [at(3), 13],
    [at(4), 14],
  ];

  it("joins each `a` point with the latest `b` value on or before its day and drops points before the first `b`", () => {
    const b: Point[] = [
      [at(1), 2],
      [at(3), 3],
    ];
    expect(combineAsOf(a, b, (x, y) => x * y)).toEqual([
      [at(1), 22],
      [at(2), 24], // as-of: day 2 has no b → uses day 1's value
      [at(3), 39],
      [at(4), 42],
    ]);
  });

  it("matches by calendar day, not by exact timestamp", () => {
    const b: Point[] = [[at(0, 23), 5]]; // later the same UTC day
    expect(combineAsOf(a.slice(0, 2), b, (x, y) => x + y)).toEqual([
      [at(0), 15],
      [at(1), 16],
    ]);
  });

  it("skips non-finite results and handles empty inputs", () => {
    const b: Point[] = [
      [at(0), 0],
      [at(2), 2],
    ];
    expect(combineAsOf(a.slice(0, 3), b, (x, y) => x / y)).toEqual([[at(2), 6]]);
    expect(combineAsOf([], b, (x) => x)).toEqual([]);
    expect(combineAsOf(a, [], (x) => x)).toEqual([]);
  });
});

describe("changeOverDays", () => {
  it("uses the as-of value `days` calendar days before the last point", () => {
    const p = daily(40); // 100 … 139
    expect(changeOverDays(p, 30)).toBeCloseTo((139 / 109 - 1) * 100, 10);
    expect(changeOverDays(p, 1)).toBeCloseTo((139 / 138 - 1) * 100, 10);
  });

  it("falls back to the latest point before the target day when that day is missing", () => {
    const p: Point[] = [
      [at(0), 100],
      [at(5), 110], // nothing between day 1 and day 4
      [at(10), 121],
    ];
    expect(changeOverDays(p, 7)).toBeCloseTo(21, 10); // target = day 3 → as-of value is day 0 (100)
  });

  it("returns undefined without enough history or with a zero base", () => {
    expect(changeOverDays(daily(10), 30)).toBeUndefined();
    expect(changeOverDays([], 5)).toBeUndefined();
    expect(
      changeOverDays(
        [
          [at(0), 0],
          [at(5), 10],
        ],
        5,
      ),
    ).toBeUndefined();
  });
});

describe("withLatest", () => {
  const p: Point[] = [
    [at(0), 1],
    [at(1, 1), 2],
  ];

  it("replaces the last point when the live value is on the same day (keeping the later time)", () => {
    expect(withLatest(p, at(1, 5), 9)).toEqual([
      [at(0), 1],
      [at(1, 5), 9],
    ]);
    // an earlier timestamp on the same day keeps the stored time but takes the new value
    expect(withLatest(p, at(1, 0), 9)).toEqual([
      [at(0), 1],
      [at(1, 1), 9],
    ]);
  });

  it("appends a point for a new day", () => {
    expect(withLatest(p, at(2, 3), 7)).toEqual([...p, [at(2, 3), 7]]);
  });

  it("ignores values older than the series and starts a series when empty", () => {
    expect(withLatest(p, at(-3), 5)).toBe(p);
    expect(withLatest([], at(4), 5)).toEqual([[at(4), 5]]);
  });

  it("does not mutate the input", () => {
    const copy = p.map((x) => [...x]);
    withLatest(p, at(1, 5), 9);
    withLatest(p, at(2), 9);
    expect(p).toEqual(copy);
  });
});

describe("small helpers", () => {
  it("values / last / scale", () => {
    const p = daily(3, 10);
    expect(values(p)).toEqual([10, 11, 12]);
    expect(last(p)).toEqual([at(2), 12]);
    expect(last([])).toBeUndefined();
    expect(last(undefined)).toBeUndefined();
    expect(scale(p, 100).map((x) => x[1])).toEqual([1000, 1100, 1200]);
  });

  it("sliceDays and rangeOverDays look back from the series' own last point", () => {
    const p = daily(30); // 100 … 129
    expect(sliceDays(p, 5).map((x) => x[1])).toEqual([124, 125, 126, 127, 128, 129]);
    expect(rangeOverDays(p, 5)).toEqual({ high: 129, low: 124 });
    expect(rangeOverDays([], 5)).toEqual({});
  });

  it("downsample keeps at most `max` points and always the last one", () => {
    const p = daily(100);
    const d = downsample(p, 10);
    expect(d).toHaveLength(10);
    expect(d[0]).toEqual(p[0]);
    expect(d.at(-1)).toEqual(p.at(-1));
    expect(downsample(p, 200)).toBe(p);
  });
});
