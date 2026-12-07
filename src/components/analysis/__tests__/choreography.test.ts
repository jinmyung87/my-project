import { describe, expect, it } from "vitest";
import type { ChartAnalysis } from "@/lib/analysis/chart/contracts";
import { SAMPLE_ANALYSIS } from "../__fixtures__/sample-analysis";
import { buildGeometry, chartHeight } from "../chartGeometry";
import {
  ROLES,
  buildScript,
  buildTimeline,
  cursorAt,
  hashString,
  markProgress,
  seededRandom,
  selectItems,
  textWidth,
} from "../choreography";

const a = SAMPLE_ANALYSIS;
const geom = (an: ChartAnalysis, width = 720, compact = false) =>
  buildGeometry(an, { width, height: chartHeight(width, compact), compact });

const BANNED = /매수|매도|진입|손절|목표가/;

describe("timeline", () => {
  const tl = buildTimeline(a);

  it("has the 10 roles in order with distinct colours", () => {
    expect(tl.steps.map((s) => s.role.n)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(tl.steps.map((s) => s.role.key)).toEqual(ROLES.map((r) => r.key));
    expect(new Set(ROLES.map((r) => r.color)).size).toBe(10);
  });

  it("runs every step for the full fixture and lasts 8–12 s", () => {
    expect(tl.steps.every((s) => !s.skipped)).toBe(true);
    expect(tl.total).toBeGreaterThanOrEqual(8);
    expect(tl.total).toBeLessThanOrEqual(12);
  });

  it("durations add up: end = start + duration, verdict is last, total covers it", () => {
    for (const s of tl.steps) {
      expect(s.end).toBeCloseTo(s.start + s.duration, 9);
      expect(s.duration).toBeGreaterThan(0);
    }
    const verdict = tl.steps[9];
    const others = tl.steps.slice(0, 9);
    expect(verdict.start).toBeGreaterThanOrEqual(Math.max(...others.map((s) => s.end)));
    expect(tl.total).toBeGreaterThan(verdict.end);
    // starts are staggered and non-decreasing after the trace
    for (let i = 2; i < 9; i++) expect(tl.steps[i].start).toBeGreaterThan(tl.steps[i - 1].start);
  });

  it("ticker texts are informative and never use trading words", () => {
    for (const s of tl.steps) {
      expect(s.doneText.length).toBeGreaterThan(3);
      expect(s.doneText).not.toMatch(BANNED);
    }
    expect(tl.steps[1].doneText).toContain("HH");
    expect(tl.steps[9].doneText).toBe("결론: 약한 상승 우위");
  });

  it("skips steps whose data is missing and gets shorter", () => {
    const bare: ChartAnalysis = { ...a, liquidity: [], range: null, events: [], zones: a.zones.filter((z) => z.kind === "support") };
    const t2 = buildTimeline(bare);
    const skipped = t2.steps.filter((s) => s.skipped).map((s) => s.role.key);
    expect(skipped).toEqual(["resistance", "structure", "liquidity", "range", "ote"]);
    for (const s of t2.steps.filter((x) => x.skipped)) {
      expect(s.duration).toBe(0);
      expect(s.doneText).toContain("건너뜀");
    }
    expect(t2.steps).toHaveLength(10);
    expect(t2.total).toBeLessThan(tl.total);
  });

  it("OTE is skipped when the range has no OTE", () => {
    const t3 = buildTimeline({ ...a, range: { ...a.range!, ote: null } });
    expect(t3.steps.find((s) => s.role.key === "ote")!.skipped).toBe(true);
    expect(t3.steps.find((s) => s.role.key === "range")!.skipped).toBe(false);
  });

  it("compact mode draws fewer items", () => {
    const full = selectItems(a, false);
    const small = selectItems(a, true);
    expect(small.highs.length).toBeLessThanOrEqual(4);
    expect(small.highs.length).toBeLessThan(full.highs.length);
    expect(small.supports.length).toBeLessThanOrEqual(2);
  });
});

describe("script", () => {
  const tl = buildTimeline(a);
  const g = geom(a);
  const script = buildScript(a, g, tl);

  it("has 10 cursors with monotonic keyframes", () => {
    expect(script.cursors).toHaveLength(10);
    for (const c of script.cursors) {
      for (let i = 1; i < c.keys.length; i++) expect(c.keys[i].t).toBeGreaterThanOrEqual(c.keys[i - 1].t);
      for (const k of c.keys) {
        expect(Number.isFinite(k.x)).toBe(true);
        expect(Number.isFinite(k.y)).toBe(true);
      }
    }
  });

  it("is deterministic for the same asset and differs for another asset id", () => {
    const again = buildScript(a, g, tl);
    expect(JSON.stringify(again.cursors)).toBe(JSON.stringify(script.cursors));
    expect(JSON.stringify(again.marks)).toBe(JSON.stringify(script.marks));
    const other = { ...a, meta: { ...a.meta, id: "gold" as const } };
    const o = buildScript(other, g, tl);
    expect(JSON.stringify(o.cursors)).not.toBe(JSON.stringify(script.cursors));
  });

  it("draws every role's marks inside the stage", () => {
    const kinds = new Set(script.marks.map((m) => m.kind));
    for (const k of ["trace", "dot", "tag", "rect", "line", "ripple", "cross", "pulse"]) expect(kinds.has(k as never)).toBe(true);
    for (const m of script.marks) {
      if ("x" in m) {
        expect(m.x).toBeGreaterThanOrEqual(0);
        expect(m.x).toBeLessThanOrEqual(g.width);
      }
      expect(m.t0).toBeLessThanOrEqual(tl.total);
    }
    const tags = script.marks.filter((m) => m.kind === "tag").map((m) => (m.kind === "tag" ? m.text : ""));
    expect(tags).toContain("BOS ↑");
    expect(tags).toContain("유동성 스윕");
    expect(tags).toContain("OTE 62~79%");
    expect(tags.some((x) => x.startsWith("결론 · 약한 상승 우위"))).toBe(true);
    for (const tag of tags) expect(tag).not.toMatch(BANNED);
  });

  it("cursors are hidden in the final state and before they appear", () => {
    for (const c of script.cursors) {
      expect(cursorAt(c, Infinity)).toBeNull();
      expect(cursorAt(c, tl.total)).toBeNull();
    }
    const mid = cursorAt(script.cursors[0], tl.steps[0].start + 1);
    expect(mid).not.toBeNull();
    expect(mid!.pressed).toBe(true); // tracing holds the button
    expect(mid!.opacity).toBe(1);
  });

  it("the verdict cursor reaches the current price", () => {
    const v = script.cursors[9];
    const step = tl.steps[9];
    const st = cursorAt(v, step.start + 0.62)!;
    const [lx, ly] = g.xy[g.xy.length - 1];
    expect(Math.abs(st.x - lx)).toBeLessThan(3);
    expect(Math.abs(st.y - ly)).toBeLessThan(3);
  });

  it("works at mobile width and in compact mode", () => {
    const s = buildScript(a, geom(a, 390), tl);
    expect(s.cursors).toHaveLength(10);
    const tc = buildTimeline(a, { compact: true });
    const sc = buildScript(a, geom(a, 360, true), tc, { compact: true });
    expect(sc.marks.length).toBeLessThan(script.marks.length);
  });
});

describe("helpers", () => {
  it("markProgress clamps and treats Infinity as done", () => {
    expect(markProgress(0, 1, 2)).toBe(0);
    expect(markProgress(2, 1, 2)).toBe(0.5);
    expect(markProgress(Infinity, 1, 2)).toBe(1);
  });

  it("seeded PRNG is reproducible and in [0,1)", () => {
    const r1 = seededRandom(hashString("bitcoin"));
    const r2 = seededRandom(hashString("bitcoin"));
    for (let i = 0; i < 50; i++) {
      const v = r1();
      expect(v).toBe(r2());
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
    expect(hashString("bitcoin")).not.toBe(hashString("gold"));
  });

  it("textWidth counts Hangul wider than digits", () => {
    expect(textWidth("지지", 10)).toBeGreaterThan(textWidth("12", 10));
  });
});
