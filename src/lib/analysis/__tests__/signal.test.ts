import { describe, expect, it } from "vitest";
import type { Point } from "../../types";
import { computeSignal, labelOf, toneOfScore } from "../signal";

const DAY = 86400;
const T0 = Date.UTC(2025, 0, 1) / 1000;

/** n daily points of a smooth trend (drift per day) with small deterministic wiggles */
function trend(n: number, drift: number): Point[] {
  return Array.from({ length: n }, (_, i) => [T0 + i * DAY, 100 * Math.exp(drift * i + 0.01 * Math.sin(i / 3))] as Point);
}

describe("computeSignal", () => {
  it("diagnoses a steady uptrend as up (score > 20)", () => {
    const s = computeSignal(trend(300, 0.003), { subject: "금값" });
    expect(s.enoughData).toBe(true);
    expect(s.score).toBeGreaterThan(20);
    expect(s.tone).toBe("up");
    expect(["상승 우위", "강한 상승 추세"]).toContain(s.label);
    expect(s.summary).toContain("금값");
    expect(s.factors.find((f) => f.key === "alignment")?.value).toBe("정배열");
    expect(s.stats.ret20).toBeGreaterThan(0);
  });

  it("diagnoses a steady downtrend as down (score < -20)", () => {
    const s = computeSignal(trend(300, -0.003));
    expect(s.score).toBeLessThan(-20);
    expect(s.tone).toBe("down");
    expect(["하락 우위", "강한 하락 추세"]).toContain(s.label);
    expect(s.factors.find((f) => f.key === "alignment")?.value).toBe("역배열");
    expect(s.stats.fromHigh52).toBeLessThan(0);
  });

  it("keeps the score within [-100, 100] and the RSI within [0, 100]", () => {
    for (const drift of [0.02, -0.02, 0]) {
      const s = computeSignal(trend(260, drift));
      expect(Math.abs(s.score)).toBeLessThanOrEqual(100);
      expect(s.stats.rsi14).toBeGreaterThanOrEqual(0);
      expect(s.stats.rsi14).toBeLessThanOrEqual(100);
    }
  });

  it("uses the 120-day average when there are fewer than 200 points", () => {
    const s = computeSignal(trend(150, 0.003));
    expect(s.factors.find((f) => f.key === "long")?.label).toBe("120일 이동평균 대비");
    expect(computeSignal(trend(250, 0.003)).factors.find((f) => f.key === "long")?.label).toBe("200일 이동평균 대비");
  });

  it('returns "데이터 부족" with fewer than 30 points or no data', () => {
    for (const pts of [trend(29, 0.01), [], undefined]) {
      const s = computeSignal(pts);
      expect(s.label).toBe("데이터 부족");
      expect(s.enoughData).toBe(false);
      expect(s.score).toBe(0);
      expect(s.tone).toBe("flat");
      expect(s.factors).toEqual([]);
    }
  });

  it("is deterministic", () => {
    const p = trend(300, 0.001);
    expect(computeSignal(p, { periodsPerYear: 365 })).toEqual(computeSignal(p, { periodsPerYear: 365 }));
  });
});

describe("labelOf / toneOfScore thresholds", () => {
  it("maps score bands to labels", () => {
    expect(labelOf(100)).toBe("강한 상승 추세");
    expect(labelOf(50)).toBe("강한 상승 추세");
    expect(labelOf(49)).toBe("상승 우위");
    expect(labelOf(20)).toBe("상승 우위");
    expect(labelOf(19)).toBe("중립·횡보");
    expect(labelOf(-19)).toBe("중립·횡보");
    expect(labelOf(-20)).toBe("하락 우위");
    expect(labelOf(-49)).toBe("하락 우위");
    expect(labelOf(-50)).toBe("강한 하락 추세");
  });

  it("maps scores to tones", () => {
    expect(toneOfScore(20)).toBe("up");
    expect(toneOfScore(19)).toBe("flat");
    expect(toneOfScore(-20)).toBe("down");
  });
});
