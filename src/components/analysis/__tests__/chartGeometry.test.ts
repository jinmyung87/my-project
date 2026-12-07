import { describe, expect, it } from "vitest";
import { SAMPLE_ANALYSIS } from "../__fixtures__/sample-analysis";
import {
  buildGeometry,
  chartHeight,
  fmtAxisPrice,
  monthTicks,
  niceStep,
  pointAlong,
  priceTicks,
  thinTicks,
  valueDomain,
} from "../chartGeometry";
import type { Point } from "@/lib/types";

const a = SAMPLE_ANALYSIS;

describe("fixture sanity", () => {
  it("has ~200 daily points ending at asOf and consistent swings", () => {
    expect(a.points).toHaveLength(200);
    expect(a.points[a.points.length - 1][0]).toBe(a.asOf);
    expect(a.price).toBe(a.points[a.points.length - 1][1]);
    for (const s of a.swings) {
      const p = a.points.find((q) => q[0] === s.t);
      expect(p?.[1]).toBe(s.price);
    }
    expect(a.range!.ote!.low).toBeLessThan(a.range!.ote!.high);
    expect(a.summary[0].startsWith("12월 7일 기준")).toBe(true);
  });
});

describe("price formatting", () => {
  it("formats per currency and digits", () => {
    expect(fmtAxisPrice(102800, { currency: "USD", digits: 0 })).toBe("$102,800");
    expect(fmtAxisPrice(1402.5, { currency: "KRW", digits: 2 })).toBe("1,402.50원");
    expect(fmtAxisPrice(2510.3, { currency: "", digits: 2 })).toBe("2,510.30");
    expect(fmtAxisPrice(-5, { currency: "USD", digits: 0 })).toBe("-$5");
  });
});

describe("ticks", () => {
  it("nice steps are 1/2/2.5/5 × 10^n", () => {
    expect(niceStep(20000, 4)).toBe(5000);
    expect(niceStep(9, 4)).toBe(2.5);
    expect(niceStep(0.3, 3)).toBe(0.1);
  });

  it("price ticks are inside the domain and evenly spaced", () => {
    const ticks = priceTicks(86123, 111456, 4);
    expect(ticks[0]).toBeGreaterThanOrEqual(86123);
    expect(ticks[ticks.length - 1]).toBeLessThanOrEqual(111456);
    const step = ticks[1] - ticks[0];
    for (let i = 1; i < ticks.length; i++) expect(ticks[i] - ticks[i - 1]).toBeCloseTo(step, 6);
  });

  it("month ticks fall on KST month starts, January shows the year", () => {
    // 2025-12-31 15:00Z = 2026-01-01 00:00 KST
    const pts: Point[] = [
      [Date.UTC(2025, 11, 30, 15) / 1000, 1],
      [Date.UTC(2025, 11, 31, 15) / 1000, 1],
      [Date.UTC(2026, 0, 31, 15) / 1000, 1],
    ];
    expect(monthTicks(pts)).toEqual([
      { t: pts[1][0], label: "2026.1" },
      { t: pts[2][0], label: "2월" },
    ]);
  });

  it("sample has a tick per month (Jun…Dec)", () => {
    const labels = monthTicks(a.points).map((m) => m.label);
    expect(labels).toEqual(["6월", "7월", "8월", "9월", "10월", "11월", "12월"]);
  });

  it("thinTicks keeps the latest tick and enforces the gap", () => {
    const ticks = [0, 10, 30, 60, 65].map((pos) => ({ value: pos, pos, label: String(pos) }));
    const out = thinTicks(ticks, 25);
    expect(out.map((t) => t.pos)).toEqual([0, 30, 65]);
  });
});

describe("geometry", () => {
  it("domain covers the line and nearby levels", () => {
    const [min, max] = valueDomain(a);
    expect(min).toBeLessThan(Math.min(...a.points.map((p) => p[1])));
    expect(max).toBeGreaterThan(109800);
  });

  for (const [width, compact] of [
    [390, false],
    [720, false],
    [360, true],
  ] as const) {
    it(`maps points inside the plot at ${width}px${compact ? " (compact)" : ""}`, () => {
      const g = buildGeometry(a, { width, height: chartHeight(width, compact), compact });
      expect(g.xy).toHaveLength(a.points.length);
      for (const [x, y] of g.xy) {
        expect(x).toBeGreaterThanOrEqual(g.plot.left);
        expect(x).toBeLessThanOrEqual(g.plot.right);
        expect(y).toBeGreaterThanOrEqual(g.plot.top);
        expect(y).toBeLessThanOrEqual(g.plot.bottom);
      }
      expect(g.plot.right).toBeLessThan(width - 40); // room for y labels
      expect(g.linePath.startsWith("M")).toBe(true);
      expect(g.areaPath.endsWith("Z")).toBe(true);
      expect(g.yTicks.length).toBeGreaterThanOrEqual(3);
      expect(g.xTicks.length).toBeGreaterThan(1);
      // higher price → smaller y
      expect(g.y(100000)).toBeLessThan(g.y(90000));
    });
  }

  it("is deterministic", () => {
    const g1 = buildGeometry(a, { width: 720, height: 360, compact: false });
    const g2 = buildGeometry(a, { width: 720, height: 360, compact: false });
    expect(g1.linePath).toBe(g2.linePath);
  });

  it("pointAlong interpolates the polyline ends", () => {
    const xy: [number, number][] = [
      [0, 0],
      [10, 10],
      [20, 0],
    ];
    expect(pointAlong(xy, 0)).toEqual([0, 0]);
    expect(pointAlong(xy, 1)).toEqual([20, 0]);
    expect(pointAlong(xy, 0.25)).toEqual([5, 5]);
  });
});
