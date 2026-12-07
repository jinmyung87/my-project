/**
 * Choreography for <ChartAnalysisShow />: 10 scripted "analyst" cursors that draw the analysis on the chart.
 *
 *  - buildTimeline(analysis)          → which of the 10 roles run, when, and the ticker text (geometry-free).
 *  - buildScript(analysis, geom, tl)  → cursor tracks (keyframes) + marks (what gets drawn, and when).
 *  - cursorAt / markProgress          → evaluate them at time t (seconds). t = Infinity is the final state.
 *
 * Everything is deterministic: "random" bends and spots come from a PRNG seeded by the asset id.
 * Pure module (no React, no clock).
 */
import type { ChartAnalysis, DealingRange, LiquidityPool, PriceZone, StructureEvent, SwingPoint } from "@/lib/analysis/chart/contracts";
import { fmtNum } from "@/lib/format";
import { clamp, fmtAxisPrice, pointAlong, type Geometry } from "./chartGeometry";

/* ───────────────────────────── roles ───────────────────────────── */

export type RoleKey = "trace" | "highs" | "lows" | "support" | "resistance" | "structure" | "liquidity" | "range" | "ote" | "verdict";

export interface RoleDef {
  n: number;
  key: RoleKey;
  /** name tag on the cursor */
  name: string;
  /** accent colour (chosen for the dark stage) */
  color: string;
}

export const ROLES: readonly RoleDef[] = [
  { n: 1, key: "trace", name: "가격 추적", color: "#fb923c" },
  { n: 2, key: "highs", name: "스윙 고점", color: "#f472b6" },
  { n: 3, key: "lows", name: "스윙 저점", color: "#22d3ee" },
  { n: 4, key: "support", name: "지지 구간", color: "#60a5fa" },
  { n: 5, key: "resistance", name: "저항 구간", color: "#f87171" },
  { n: 6, key: "structure", name: "시장 구조", color: "#a78bfa" },
  { n: 7, key: "liquidity", name: "유동성", color: "#34d399" },
  { n: 8, key: "range", name: "균형가", color: "#e2e8f0" },
  { n: 9, key: "ote", name: "OTE", color: "#facc15" },
  { n: 10, key: "verdict", name: "결론", color: "#ffffff" },
];

/** Semantic colours on the dark stage (Korean convention: up = red, down = blue). */
export const STAGE = {
  up: "#ff6b6b",
  down: "#5b9dff",
  flat: "#9ca3af",
  ote: "#facc15",
} as const;

export function sideColor(side: "up" | "down" | "neutral"): string {
  return side === "up" ? STAGE.up : side === "down" ? STAGE.down : STAGE.flat;
}

/* ───────────────────────────── item selection ───────────────────────────── */

export interface Items {
  highs: SwingPoint[];
  lows: SwingPoint[];
  supports: PriceZone[];
  resistances: PriceZone[];
  events: StructureEvent[];
  pools: LiquidityPool[];
  range: DealingRange | null;
}

/** What gets drawn (fewer things in compact mode). */
export function selectItems(a: ChartAnalysis, compact = false): Items {
  const t0 = a.points.length ? a.points[0][0] : -Infinity;
  const inWindow = (t: number) => t >= t0;
  const swings = a.swings.filter((s) => inWindow(s.t)).sort((p, q) => p.t - q.t);
  const nSwing = compact ? 4 : 6;
  const nZone = compact ? 2 : 3;
  return {
    highs: swings.filter((s) => s.kind === "high").slice(-nSwing),
    lows: swings.filter((s) => s.kind === "low").slice(-nSwing),
    supports: a.zones.filter((z) => z.kind === "support").slice(0, nZone),
    resistances: a.zones.filter((z) => z.kind === "resistance").slice(0, nZone),
    events: a.events
      .filter((e) => inWindow(e.swingT))
      .sort((p, q) => p.t - q.t)
      .slice(compact ? -2 : -3),
    pools: a.liquidity
      .filter((l) => l.ts.length >= 2 && l.ts.every(inWindow))
      .sort((p, q) => Math.max(...q.ts) - Math.max(...p.ts))
      .slice(0, compact ? 2 : 3),
    range: a.range,
  };
}

/* ───────────────────────────── timeline ───────────────────────────── */

export interface Step {
  role: RoleDef;
  /** seconds from the start of the show */
  start: number;
  duration: number;
  end: number;
  /** nothing to draw for this role (data missing) — duration 0, ticker says so */
  skipped: boolean;
  /** number of things this role draws */
  count: number;
  /** ticker line once the step is complete */
  doneText: string;
}

export interface Timeline {
  steps: Step[];
  /** cursors fly in during [0, intro] */
  intro: number;
  /** end of the show (result panel revealed) */
  total: number;
}

export const INTRO = 0.55;
const STAGGER = 0.72;
const TRACE_DUR = 2.4;
const VERDICT_DUR = 1.8;
const OUTRO = 0.5;

function countDuration(count: number): number {
  return Math.min(2.6, 1.3 + 0.28 * count);
}

function labelCounts(list: SwingPoint[]): string {
  const counts = new Map<string, number>();
  for (const s of list) if (s.label) counts.set(s.label, (counts.get(s.label) ?? 0) + 1);
  const parts = [...counts.entries()].map(([k, v]) => `${k} ${v}`);
  return parts.length ? ` (${parts.join(" · ")})` : "";
}

function stepText(key: RoleKey, a: ChartAnalysis, it: Items): { count: number; text: string; skippedText: string } {
  const p = (v: number) => fmtAxisPrice(v, a.meta);
  switch (key) {
    case "trace":
      return { count: a.points.length, text: `종가 ${fmtNum(a.points.length)}일 경로 추적`, skippedText: "가격 데이터 없음" };
    case "highs":
      return {
        count: it.highs.length,
        text: `스윙 고점 ${it.highs.length}곳${labelCounts(it.highs)}`,
        skippedText: "뚜렷한 스윙 고점 없음",
      };
    case "lows":
      return { count: it.lows.length, text: `스윙 저점 ${it.lows.length}곳${labelCounts(it.lows)}`, skippedText: "뚜렷한 스윙 저점 없음" };
    case "support":
      return {
        count: it.supports.length,
        text: it.supports.length ? `지지 구간 ${it.supports.length}곳 · 가장 가까운 ${p(it.supports[0].mid)}` : "",
        skippedText: "아래쪽 지지 구간 없음",
      };
    case "resistance":
      return {
        count: it.resistances.length,
        text: it.resistances.length ? `저항 구간 ${it.resistances.length}곳 · 가장 가까운 ${p(it.resistances[0].mid)}` : "",
        skippedText: "위쪽 저항 구간 없음",
      };
    case "structure": {
      const last = it.events[it.events.length - 1];
      return {
        count: it.events.length,
        text: last ? `구조 이벤트 ${it.events.length}개 · 최근 ${last.kind} ${last.direction === "up" ? "↑" : "↓"}` : "",
        skippedText: "BOS·CHoCH 없음",
      };
    }
    case "liquidity": {
      const swept = it.pools.filter((l) => l.swept).length;
      return {
        count: it.pools.length,
        text: `같은 고점·저점 유동성 ${it.pools.length}곳${swept ? ` (스윕 ${swept})` : ""}`,
        skippedText: "같은 고점·저점 없음",
      };
    }
    case "range": {
      const r = it.range;
      const zoneKo = r ? (r.zone === "premium" ? "프리미엄" : r.zone === "discount" ? "디스카운트" : "균형") : "";
      return {
        count: r ? 1 : 0,
        text: r ? `균형가 ${p(r.eq)} · 현재 ${zoneKo} 구간` : "",
        skippedText: "거래 범위 없음",
      };
    }
    case "ote": {
      const o = it.range?.ote;
      return {
        count: o ? 1 : 0,
        text: o ? `OTE 62~79% · ${p(o.low)}~${p(o.high)}` : "",
        skippedText: "OTE 구간 없음",
      };
    }
    case "verdict":
      return { count: 1, text: `결론: ${a.bias.label}`, skippedText: "" };
  }
}

export function buildTimeline(a: ChartAnalysis, opts: { compact?: boolean } = {}): Timeline {
  const it = selectItems(a, opts.compact);
  const steps: Step[] = [];
  let nextStart = INTRO + 0.45;
  let lastEnd = 0;
  for (const role of ROLES) {
    const { count, text, skippedText } = stepText(role.key, a, it);
    if (role.key === "verdict") continue;
    const skipped = count === 0;
    let start: number;
    let duration: number;
    if (role.key === "trace") {
      start = INTRO;
      duration = skipped ? 0 : TRACE_DUR;
    } else if (skipped) {
      start = nextStart;
      duration = 0;
    } else {
      start = nextStart;
      duration = role.key === "range" ? 2.0 : role.key === "ote" ? 1.5 : countDuration(count);
      nextStart += STAGGER;
    }
    const end = start + duration;
    lastEnd = Math.max(lastEnd, end);
    steps.push({ role, start, duration, end, skipped, count, doneText: skipped ? `${skippedText} (건너뜀)` : text });
  }
  const verdict = ROLES[9];
  const vStart = lastEnd + 0.15;
  steps.push({
    role: verdict,
    start: vStart,
    duration: VERDICT_DUR,
    end: vStart + VERDICT_DUR,
    skipped: false,
    count: 1,
    doneText: stepText("verdict", a, it).text,
  });
  return { steps, intro: INTRO, total: vStart + VERDICT_DUR + OUTRO };
}

/* ───────────────────────────── PRNG ───────────────────────────── */

export function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** mulberry32 — tiny deterministic PRNG in [0, 1). */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ───────────────────────────── script ───────────────────────────── */

export interface Key {
  t: number;
  x: number;
  y: number;
  /** perpendicular bend of the curve arriving at this key, as a fraction of the distance */
  bend: number;
  /** straight, constant-speed segment (tracing / dragging) */
  linear?: boolean;
}

export interface CursorTrack {
  role: RoleDef;
  keys: Key[];
  /** [from, to] seconds while the button is held */
  presses: [number, number][];
  appear: number;
  vanish: number;
}

interface MarkBase {
  t0: number;
}
export type Mark = MarkBase &
  (
    | { kind: "trace"; dur: number }
    | {
        kind: "line";
        x1: number;
        y1: number;
        x2: number;
        y2: number;
        color: string;
        width: number;
        dash?: string;
        dur: number;
        opacity?: number;
      }
    | {
        kind: "rect";
        x: number;
        y: number;
        w: number;
        h: number;
        fill: string;
        fillOpacity: number;
        stroke?: string;
        dur: number;
        grow: "drag" | "x" | "fade";
      }
    | { kind: "dot"; x: number; y: number; r: number; color: string }
    | {
        kind: "tag";
        x: number;
        y: number;
        text: string;
        color: string;
        anchor: "start" | "middle" | "end";
        filled?: boolean;
        strike?: boolean;
        size?: number;
      }
    | { kind: "cross"; x: number; y: number; color: string }
    | { kind: "ripple"; x: number; y: number; color: string }
    | { kind: "pulse"; x: number; y: number; color: string }
  );

export interface Script {
  cursors: CursorTrack[];
  marks: Mark[];
  total: number;
}

/** Rough SVG text width (Hangul ≈ 1em, latin/digits ≈ 0.6em). */
export function textWidth(text: string, size: number): number {
  let w = 0;
  for (const ch of text) w += /[ㄱ-힝]/.test(ch) ? size * 0.98 : /[ .,:·]/.test(ch) ? size * 0.32 : size * 0.6;
  return w;
}

class TrackBuilder {
  keys: Key[] = [];
  presses: [number, number][] = [];
  constructor(
    private rng: () => number,
    x: number,
    y: number,
  ) {
    this.keys.push({ t: 0, x, y, bend: 0 });
  }
  get last(): Key {
    return this.keys[this.keys.length - 1];
  }
  to(t: number, x: number, y: number, linear = false): this {
    const tt = Math.max(t, this.last.t);
    this.keys.push({ t: tt, x, y, bend: linear ? 0 : (this.rng() - 0.5) * 0.55, linear });
    return this;
  }
  hold(t: number): this {
    return this.to(t, this.last.x, this.last.y, true);
  }
  press(from: number, to: number): this {
    this.presses.push([from, to]);
    return this;
  }
}

const zoneDots = (s: 1 | 2 | 3) => "●".repeat(s) + "○".repeat(3 - s);

export function buildScript(a: ChartAnalysis, g: Geometry, tl: Timeline, opts: { compact?: boolean } = {}): Script {
  const compact = !!opts.compact;
  const it = selectItems(a, compact);
  const rng = seededRandom(hashString(a.meta.id || "asset"));
  const { plot } = g;
  const pw = plot.right - plot.left;
  const ph = plot.bottom - plot.top;
  const cy = (v: number) => clamp(g.y(v), plot.top, plot.bottom);
  const cx = (t: number) => clamp(g.x(t), plot.left, plot.right);
  const marks: Mark[] = [];
  const cursors: CursorTrack[] = [];
  const stepOf = (k: RoleKey) => tl.steps.find((s) => s.role.key === k)!;
  const verdict = stepOf("verdict");
  const last = g.xy.length ? g.xy[g.xy.length - 1] : ([plot.right, (plot.top + plot.bottom) / 2] as [number, number]);
  const fs = compact ? 9.5 : 10.5;
  /** narrow stage (phones) or compact: fewer secondary labels */
  const dense = compact || g.width < 520;

  ROLES.forEach((role, i) => {
    const step = stepOf(role.key);
    // Fly in from outside the stage (seeded side/offset) to a hover spot along the top of the plot.
    const side = (i + Math.floor(rng() * 4)) % 4;
    const off = rng();
    const start: [number, number] =
      side === 0
        ? [-30, plot.top + off * ph]
        : side === 1
          ? [g.width + 30, plot.top + off * ph]
          : side === 2
            ? [plot.left + off * pw, -30]
            : [plot.left + off * pw, g.height + 30];
    const tb = new TrackBuilder(rng, start[0], start[1]);
    const hoverX = plot.left + ((i + 0.5) / 10) * pw + (rng() - 0.5) * pw * 0.05;
    const hoverY = plot.top + 16 + (i % 2) * ph * 0.16 + rng() * ph * 0.08;
    const appear = 0.04 * i;
    tb.to(appear + 0.32 + 0.03 * i, hoverX, hoverY);

    const travel = Math.min(0.4, step.duration * 0.22);
    const work0 = step.start + travel;
    const workDur = Math.max(0.1, step.duration - travel);

    if (!step.skipped) {
      tb.hold(step.start);
      switch (role.key) {
        case "trace": {
          marks.push({ kind: "trace", t0: work0, dur: workDur });
          const [sx, sy] = g.xy[0] ?? [plot.left, plot.bottom];
          tb.to(work0, sx, sy);
          tb.press(work0, work0 + workDur);
          const n = 28;
          for (let k = 1; k <= n; k++) {
            const [px, py] = pointAlong(g.xy, k / n);
            tb.to(work0 + (workDur * k) / n, px, py, true);
          }
          break;
        }
        case "highs":
        case "lows": {
          const list = role.key === "highs" ? it.highs : it.lows;
          const per = workDur / list.length;
          list.forEach((s, k) => {
            const ta = work0 + k * per + per * 0.55;
            const x = cx(s.t);
            const y = cy(s.price);
            tb.to(ta, x, y);
            tb.press(ta, ta + 0.12);
            const tone = s.label === "HH" || s.label === "HL" ? STAGE.up : s.label ? STAGE.down : role.color;
            marks.push({ kind: "ripple", t0: ta, x, y, color: role.color });
            marks.push({ kind: "dot", t0: ta, x, y, r: compact ? 3 : 3.5, color: role.color });
            marks.push({
              kind: "tag",
              t0: ta + 0.08,
              x,
              y: s.kind === "high" ? y - 9 : y + 16,
              text: s.label ?? (s.kind === "high" ? "H" : "L"),
              color: tone,
              anchor: "middle",
              size: fs,
            });
          });
          break;
        }
        case "support":
        case "resistance": {
          const list = role.key === "support" ? it.supports : it.resistances;
          const per = workDur / list.length;
          const tint = role.key === "support" ? STAGE.down : STAGE.up;
          list.forEach((z, k) => {
            const ta = work0 + k * per;
            const drag = per * 0.72;
            const yTop = cy(z.high);
            let yBot = cy(z.low);
            if (yBot - yTop < 4) yBot = Math.min(plot.bottom, yTop + 4);
            const xL = clamp(cx(z.lastT) - pw * 0.28, plot.left, plot.right - pw * 0.35);
            tb.to(ta, xL, yTop)
              .press(ta, ta + drag)
              .to(ta + drag, plot.right, yBot, true);
            marks.push({ kind: "ripple", t0: ta, x: xL, y: yTop, color: role.color });
            marks.push({
              kind: "rect",
              t0: ta,
              dur: drag,
              x: xL,
              y: yTop,
              w: plot.right - xL,
              h: yBot - yTop,
              fill: tint,
              fillOpacity: 0.2,
              stroke: tint,
              grow: "drag",
            });
            // only the nearest zone of each kind gets a label (the rest are self-explanatory bands)
            if (!dense && k === 0)
              marks.push({
                kind: "tag",
                t0: ta + drag,
                x: plot.right - 4,
                y: role.key === "support" ? yBot + 11 : yTop - 4,
                text: `${role.key === "support" ? "지지" : "저항"} ${zoneDots(z.strength)}`,
                color: tint,
                anchor: "end",
                size: fs - 0.5,
              });
          });
          break;
        }
        case "structure": {
          const per = workDur / it.events.length;
          it.events.forEach((e, k) => {
            const ta = work0 + k * per;
            const drag = per * 0.62;
            const x1 = cx(e.swingT);
            const x2 = Math.max(x1 + 12, cx(e.t));
            const y = cy(e.level);
            const color = e.direction === "up" ? STAGE.up : STAGE.down;
            tb.to(ta, x1, y)
              .press(ta, ta + drag)
              .to(ta + drag, x2, y, true);
            marks.push({ kind: "ripple", t0: ta, x: x1, y, color: role.color });
            marks.push({ kind: "line", t0: ta, dur: drag, x1, y1: y, x2, y2: y, color, width: 1.6 });
            marks.push({
              kind: "tag",
              t0: ta + drag,
              x: (x1 + x2) / 2,
              y: e.direction === "up" ? y - 5 : y + 13,
              text: `${e.kind} ${e.direction === "up" ? "↑" : "↓"}`,
              color,
              anchor: "middle",
              size: fs,
            });
          });
          break;
        }
        case "liquidity": {
          const per = workDur / it.pools.length;
          it.pools.forEach((l, k) => {
            const ta = work0 + k * per;
            const y = cy(l.price);
            const xs = l.ts.map(cx).sort((p, q) => p - q);
            const hop = (per * 0.45) / xs.length;
            xs.forEach((x, j) => {
              const tj = ta + hop * (j + 1);
              tb.to(tj, x, y).press(tj, tj + 0.1);
              marks.push({ kind: "ripple", t0: tj, x, y, color: role.color });
              marks.push({ kind: "cross", t0: tj, x, y, color: role.color });
            });
            const t1 = ta + hop * xs.length;
            const drag = per * 0.4;
            const xEnd = Math.min(plot.right, xs[xs.length - 1] + pw * 0.08);
            tb.press(t1 + 0.05, t1 + drag).to(t1 + drag, xEnd, y, true);
            marks.push({
              kind: "line",
              t0: t1,
              dur: drag,
              x1: xs[0],
              y1: y,
              x2: xEnd,
              y2: y,
              color: role.color,
              width: 1.4,
              dash: "2 4",
              opacity: l.swept ? 0.5 : 1,
            });
            marks.push({
              kind: "tag",
              t0: t1 + drag,
              x: xs[0] + 6,
              y: l.kind === "buy-side" ? y - 5 : y + 13,
              text: l.swept ? "유동성 스윕" : "유동성",
              color: role.color,
              anchor: "start",
              strike: l.swept,
              size: fs - 0.5,
            });
          });
          break;
        }
        case "range": {
          const r = it.range!;
          const x0 = clamp(Math.min(cx(r.highT), cx(r.lowT)), plot.left, plot.right - 30);
          const yH = cy(r.high);
          const yL = cy(r.low);
          const yE = cy(r.eq);
          const drag = workDur * 0.5;
          tb.to(work0, x0, yH)
            .press(work0, work0 + drag)
            .to(work0 + drag, plot.right, yL, true);
          marks.push({ kind: "ripple", t0: work0, x: x0, y: yH, color: role.color });
          marks.push({
            kind: "rect",
            t0: work0,
            dur: drag,
            x: x0,
            y: yH,
            w: plot.right - x0,
            h: Math.max(4, yL - yH),
            fill: role.color,
            fillOpacity: 0.04,
            stroke: role.color,
            grow: "drag",
          });
          const tEq = work0 + drag + 0.05;
          const eqDur = workDur * 0.25;
          tb.to(tEq, x0, yE)
            .press(tEq, tEq + eqDur)
            .to(tEq + eqDur, plot.right, yE, true);
          marks.push({
            kind: "line",
            t0: tEq,
            dur: eqDur,
            x1: x0,
            y1: yE,
            x2: plot.right,
            y2: yE,
            color: role.color,
            width: 1.2,
            dash: "5 4",
          });
          const tL = tEq + eqDur;
          marks.push({
            kind: "rect",
            t0: tL,
            dur: 0.35,
            x: x0,
            y: yH,
            w: plot.right - x0,
            h: Math.max(0, yE - yH),
            fill: STAGE.up,
            fillOpacity: 0.08,
            grow: "fade",
          });
          marks.push({
            kind: "rect",
            t0: tL,
            dur: 0.35,
            x: x0,
            y: yE,
            w: plot.right - x0,
            h: Math.max(0, yL - yE),
            fill: STAGE.down,
            fillOpacity: 0.08,
            grow: "fade",
          });
          marks.push({
            kind: "tag",
            t0: tL,
            x: plot.right - 4,
            y: yE - 4,
            text: "균형 50%",
            color: role.color,
            anchor: "end",
            size: fs - 0.5,
          });
          if (!dense) {
            marks.push({
              kind: "tag",
              t0: tL + 0.1,
              x: x0 + 4,
              y: yH + 12,
              text: "프리미엄",
              color: STAGE.up,
              anchor: "start",
              size: fs - 0.5,
            });
            marks.push({
              kind: "tag",
              t0: tL + 0.18,
              x: x0 + 4,
              y: yL - 5,
              text: "디스카운트",
              color: STAGE.down,
              anchor: "start",
              size: fs - 0.5,
            });
          }
          break;
        }
        case "ote": {
          const r = it.range!;
          const o = r.ote!;
          const x0 = clamp(Math.min(cx(r.highT), cx(r.lowT)), plot.left, plot.right - 30);
          const yT = cy(o.high);
          const yB = Math.max(yT + 3, cy(o.low));
          const sweep = workDur * 0.75;
          tb.to(work0, x0, (yT + yB) / 2)
            .press(work0, work0 + sweep)
            .to(work0 + sweep, plot.right, (yT + yB) / 2, true);
          marks.push({ kind: "ripple", t0: work0, x: x0, y: (yT + yB) / 2, color: role.color });
          marks.push({
            kind: "rect",
            t0: work0,
            dur: sweep,
            x: x0,
            y: yT,
            w: plot.right - x0,
            h: yB - yT,
            fill: STAGE.ote,
            fillOpacity: 0.24,
            stroke: STAGE.ote,
            grow: "x",
          });
          marks.push({
            kind: "tag",
            t0: work0 + sweep,
            x: x0 + 4,
            y: yB - 3,
            text: "OTE 62~79%",
            color: STAGE.ote,
            anchor: "start",
            size: fs - 0.5,
          });
          break;
        }
        case "verdict": {
          const [lx, ly] = last;
          const arrive = step.start + 0.6;
          tb.to(arrive, lx, ly);
          const color = sideColor(a.bias.side);
          [0, 0.3, 0.6].forEach((d) => {
            tb.press(arrive + d, arrive + d + 0.1);
            marks.push({ kind: "ripple", t0: arrive + d, x: lx, y: ly, color });
          });
          marks.push({
            kind: "line",
            t0: arrive,
            dur: 0.5,
            x1: lx,
            y1: ly,
            x2: plot.left,
            y2: ly,
            color,
            width: 1,
            dash: "3 3",
            opacity: 0.8,
          });
          marks.push({ kind: "pulse", t0: arrive, x: lx, y: ly, color });
          marks.push({ kind: "dot", t0: arrive, x: lx, y: ly, r: 4.5, color });
          marks.push({
            kind: "tag",
            t0: arrive + 0.25,
            x: plot.right + 4,
            y: ly + 4,
            text: fmtAxisPrice(a.price, a.meta),
            color,
            anchor: "start",
            filled: true,
            size: fs,
          });
          const score = Math.round(a.bias.score);
          marks.push({
            kind: "tag",
            t0: arrive + 0.75,
            x: plot.left + 6,
            y: plot.top + 12,
            text: `결론 · ${a.bias.label} ${score > 0 ? "+" : ""}${score}`,
            color,
            anchor: "start",
            filled: true,
            size: fs + 0.5,
          });
          tb.hold(arrive + 1.0).to(arrive + 1.5, lx + 16, ly + (ly > (plot.top + plot.bottom) / 2 ? -26 : 22));
          break;
        }
      }
    }

    if (role.key !== "verdict") {
      // Back to its hover spot (keeps the drawing readable), then gather around the current price for the verdict.
      tb.to(Math.max(tb.last.t, step.end) + 0.45, hoverX, hoverY);
      const ang = (i / 9) * Math.PI * 2 + rng() * 0.4;
      const rad = (compact ? 30 : 42) + rng() * 16;
      const gx = clamp(last[0] + Math.cos(ang) * rad - 10, plot.left, g.width - 30);
      const gy = clamp(last[1] + Math.sin(ang) * rad, plot.top, plot.bottom);
      tb.hold(verdict.start + 0.15 + 0.03 * i).to(verdict.start + 0.85 + 0.03 * i, gx, gy);
    }
    tb.hold(tl.total);
    cursors.push({ role, keys: tb.keys, presses: tb.presses, appear, vanish: tl.total - 0.05 });
  });

  return { cursors, marks: declutterTags(marks, plot), total: tl.total };
}

/**
 * Greedy label placement: a tag that would overlap an earlier tag is nudged up/down by one line
 * (up to two lines), staying inside the plot. Deterministic.
 */
export function declutterTags(marks: Mark[], plot: Geometry["plot"]): Mark[] {
  const boxes: { x0: number; x1: number; y0: number; y1: number }[] = [];
  const left = (m: { x: number; anchor: "start" | "middle" | "end" }, w: number) =>
    m.anchor === "middle" ? m.x - w / 2 : m.anchor === "end" ? m.x - w : m.x;
  // pills (verdict chip, price tag) never move; every other tag avoids them
  for (const m of marks) {
    // swing / verdict dots are fixed too: a tag must not sit on top of a marker circle
    if (m.kind === "dot") {
      boxes.push({ x0: m.x - m.r - 1, x1: m.x + m.r + 1, y0: m.y - m.r - 1, y1: m.y + m.r + 1 });
      continue;
    }
    if (m.kind !== "tag" || !m.filled) continue;
    const size = m.size ?? 10;
    const w = textWidth(m.text, size);
    const x0 = left(m, w);
    boxes.push({ x0: x0 - 6, x1: x0 + w + 6, y0: m.y - size - 2, y1: m.y + 7 });
  }
  // Structure tags (BOS/CHoCH, zone, range, liquidity labels) are placed first; the many short swing labels
  // (HH/HL/LH/LL) fill the remaining space and are dropped when they would collide — the dots stay.
  const minor = (m: Mark) => m.kind === "tag" && !m.filled && /^(HH|HL|LH|LL|H|L)$/.test(m.text);
  const order = marks.map((_, i) => i).sort((a, b) => Number(minor(marks[a])) - Number(minor(marks[b])) || a - b);
  const out: (Mark | null)[] = marks.slice();
  for (const i of order) {
    const m = marks[i];
    if (m.kind !== "tag" || m.filled) continue;
    const isMinor = minor(m);
    const size = m.size ?? 10;
    const w = textWidth(m.text, size);
    const x0 = left(m, w);
    const line = size + 3;
    const hits = (dy: number) => boxes.some((b) => x0 < b.x1 && x0 + w > b.x0 && m.y + dy - size < b.y1 && m.y + dy + 3 > b.y0);
    let best: number | null = null;
    for (const dy of isMinor ? [0] : [0, -line, line, -2 * line, 2 * line]) {
      const y = m.y + dy;
      if (y - size < plot.top || y + 3 > plot.bottom + 2) continue;
      if (!hits(dy)) {
        best = dy;
        break;
      }
    }
    if (best === null && isMinor) {
      out[i] = null;
      continue;
    }
    const dy = best ?? 0;
    boxes.push({ x0: x0 - 2, x1: x0 + w + 2, y0: m.y + dy - size - 1, y1: m.y + dy + 4 });
    out[i] = dy ? { ...m, y: m.y + dy } : m;
  }
  return out.filter((m): m is Mark => m !== null);
}

/* ───────────────────────────── evaluation ───────────────────────────── */

export function easeInOut(u: number): number {
  return u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2;
}

export function easeOutBack(u: number): number {
  const c1 = 1.7;
  const c3 = c1 + 1;
  return 1 + c3 * (u - 1) ** 3 + c1 * (u - 1) ** 2;
}

/** 0 before t0, 1 after t0 + dur (and at t = Infinity), eased in between. */
export function markProgress(t: number, t0: number, dur: number): number {
  if (t >= t0 + dur) return 1;
  if (t <= t0) return 0;
  return (t - t0) / dur;
}

export interface CursorState {
  x: number;
  y: number;
  pressed: boolean;
  opacity: number;
}

/** Cursor position at time t, or null when it is not on stage (before it appears / after the show). */
export function cursorAt(track: CursorTrack, t: number): CursorState | null {
  if (!Number.isFinite(t) || t < track.appear || t >= track.vanish) return null;
  const keys = track.keys;
  let x = keys[keys.length - 1].x;
  let y = keys[keys.length - 1].y;
  for (let i = 1; i < keys.length; i++) {
    const b = keys[i];
    if (t >= b.t) continue;
    const a = keys[i - 1];
    const u = b.t > a.t ? (t - a.t) / (b.t - a.t) : 1;
    if (b.linear) {
      x = a.x + (b.x - a.x) * u;
      y = a.y + (b.y - a.y) * u;
    } else {
      const e = easeInOut(u);
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy) || 1;
      const px = (-dy / len) * b.bend * len;
      const py = (dx / len) * b.bend * len;
      const c1x = a.x + dx * 0.3 + px;
      const c1y = a.y + dy * 0.3 + py;
      const c2x = a.x + dx * 0.7 + px;
      const c2y = a.y + dy * 0.7 + py;
      const m = 1 - e;
      x = m * m * m * a.x + 3 * m * m * e * c1x + 3 * m * e * e * c2x + e * e * e * b.x;
      y = m * m * m * a.y + 3 * m * m * e * c1y + 3 * m * e * e * c2y + e * e * e * b.y;
    }
    break;
  }
  // idle hover: a tiny deterministic bob so parked cursors feel alive
  y += Math.sin(t * 3.1 + track.role.n * 1.7) * 1.2;
  const pressed = track.presses.some(([p0, p1]) => t >= p0 && t <= p1);
  const fadeIn = clamp((t - track.appear) / 0.25, 0, 1);
  const fadeOut = clamp((track.vanish - t) / 0.3, 0, 1);
  return { x, y, pressed, opacity: Math.min(fadeIn, fadeOut) };
}
