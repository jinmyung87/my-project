/**
 * Pure chart geometry for <ChartAnalysisShow />: scales, ticks, paths and price labels.
 * No React, no clock, no randomness — safe in tests and during render.
 */
import type { ChartAnalysis, ChartAssetMeta } from "@/lib/analysis/chart/contracts";
import { fmtKstDate, fmtNum, isNum } from "@/lib/format";
import type { Point } from "@/lib/types";

export interface Layout {
  width: number;
  height: number;
  compact: boolean;
}

export interface Plot {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface Tick {
  value: number;
  pos: number;
  label: string;
}

export interface Geometry {
  width: number;
  height: number;
  plot: Plot;
  t0: number;
  t1: number;
  min: number;
  max: number;
  x: (t: number) => number;
  y: (v: number) => number;
  /** the price line, "M…L…" */
  linePath: string;
  /** closed area under the line */
  areaPath: string;
  /** screen coordinates of every point (same order as analysis.points) */
  xy: [number, number][];
  yTicks: Tick[];
  xTicks: Tick[];
}

/** Default design size used for SSR and the first client render (hydration-safe). */
export const DEFAULT_WIDTH = 720;

export function chartHeight(width: number, compact: boolean): number {
  if (compact) return width < 520 ? 210 : 240;
  return width < 520 ? 300 : 360;
}

/** Short price label for axes and tags, following meta.currency / meta.digits. */
export function fmtAxisPrice(v: number, meta: Pick<ChartAssetMeta, "currency" | "digits">): string {
  if (!isNum(v)) return "-";
  const s = fmtNum(Math.abs(v), meta.digits);
  const sign = v < 0 ? "-" : "";
  if (meta.currency === "USD") return `${sign}$${s}`;
  if (meta.currency === "KRW") return `${sign}${s}원`;
  return `${sign}${s}`;
}

/** Full price text for sentences in the result panel: "$102,800" / "1,402.50원" / "2,510.30". */
export const fmtZonePrice = fmtAxisPrice;

/** "Nice" step (1, 2, 2.5, 5 × 10^n) so there are about `count` ticks in [min, max]. */
export function niceStep(span: number, count: number): number {
  if (!(span > 0) || count < 1) return 1;
  const raw = span / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const n = raw / mag;
  const nice = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10;
  return nice * mag;
}

export function priceTicks(min: number, max: number, count: number): number[] {
  const step = niceStep(max - min, count);
  const out: number[] = [];
  const start = Math.ceil(min / step) * step;
  for (let v = start; v <= max + step * 1e-9; v += step) out.push(Number(v.toPrecision(12)));
  return out;
}

/**
 * Month-start ticks in KST: the first point of every new KST month.
 * Label "3월"; January shows the year ("2026.1").
 */
export function monthTicks(points: Point[]): { t: number; label: string }[] {
  const out: { t: number; label: string }[] = [];
  let prevKey = "";
  for (let i = 0; i < points.length; i++) {
    const d = fmtKstDate(points[i][0]); // "2026.12.07"
    const key = d.slice(0, 7);
    if (i > 0 && key !== prevKey) {
      const y = d.slice(0, 4);
      const m = Number(d.slice(5, 7));
      out.push({ t: points[i][0], label: m === 1 ? `${y}.1` : `${m}월` });
    }
    prevKey = key;
  }
  return out;
}

/** Thin out ticks so labels are at least `minGap` px apart (keeps the latest ones). */
export function thinTicks(ticks: Tick[], minGap: number): Tick[] {
  const out: Tick[] = [];
  for (let i = ticks.length - 1; i >= 0; i--) {
    const last = out[out.length - 1];
    if (!last || Math.abs(last.pos - ticks[i].pos) >= minGap) out.push(ticks[i]);
  }
  return out.reverse();
}

/** Value domain: the closes, plus analysis levels when they are not far outside the line. */
export function valueDomain(a: ChartAnalysis): [number, number] {
  const vals = a.points.map((p) => p[1]).filter(isNum);
  if (!vals.length) return [0, 1];
  let min = Math.min(...vals);
  let max = Math.max(...vals);
  const span0 = max - min || Math.abs(max) * 0.02 || 1;
  const extras: number[] = [];
  for (const z of a.zones) extras.push(z.low, z.high);
  if (a.range) {
    extras.push(a.range.high, a.range.low);
    if (a.range.ote) extras.push(a.range.ote.low, a.range.ote.high);
  }
  for (const v of extras) {
    if (isNum(v) && v >= min - span0 * 0.2 && v <= max + span0 * 0.2) {
      min = Math.min(min, v);
      max = Math.max(max, v);
    }
  }
  const span = max - min || Math.abs(max) * 0.02 || 1;
  return [min - span * 0.07, max + span * 0.09];
}

export function buildGeometry(a: ChartAnalysis, layout: Layout): Geometry {
  const { width, height, compact } = layout;
  const pts = a.points;
  const [min, max] = valueDomain(a);
  const rawTicks = priceTicks(min, max, compact ? 3 : 4);
  const longest = Math.max(4, ...rawTicks.map((v) => fmtAxisPrice(v, a.meta).length));
  const plot: Plot = {
    left: 10,
    right: width - Math.min(96, Math.round(longest * 6.4) + 14),
    top: compact ? 14 : 18,
    bottom: height - 24,
  };
  const t0 = pts.length ? pts[0][0] : 0;
  const t1 = pts.length ? pts[pts.length - 1][0] : 1;
  const tSpan = t1 - t0 || 1;
  // Leave ~4% of room on the right for the current-price dot and its pulse.
  const innerW = (plot.right - plot.left) * 0.96;
  const x = (t: number) => plot.left + ((t - t0) / tSpan) * innerW;
  const y = (v: number) => plot.top + (1 - (v - min) / (max - min || 1)) * (plot.bottom - plot.top);

  const xy: [number, number][] = pts.map((p) => [x(p[0]), y(p[1])]);
  const linePath = xy.map(([px, py], i) => `${i ? "L" : "M"}${px.toFixed(1)},${py.toFixed(1)}`).join("");
  const areaPath = xy.length ? `${linePath}L${xy[xy.length - 1][0].toFixed(1)},${plot.bottom}L${xy[0][0].toFixed(1)},${plot.bottom}Z` : "";

  const yTicks: Tick[] = rawTicks.map((v) => ({ value: v, pos: y(v), label: fmtAxisPrice(v, a.meta) }));
  const xTicks = thinTicks(
    monthTicks(pts).map((m) => ({ value: m.t, pos: x(m.t), label: m.label })),
    compact || width < 520 ? 52 : 44,
  );
  return { width, height, plot, t0, t1, min, max, x, y, linePath, areaPath, xy, yTicks, xTicks };
}

/** Screen point on the price line at fraction u ∈ [0, 1] of its length in index space. */
export function pointAlong(xy: [number, number][], u: number): [number, number] {
  if (!xy.length) return [0, 0];
  const f = Math.min(1, Math.max(0, u)) * (xy.length - 1);
  const i = Math.floor(f);
  const j = Math.min(xy.length - 1, i + 1);
  const r = f - i;
  return [xy[i][0] + (xy[j][0] - xy[i][0]) * r, xy[i][1] + (xy[j][1] - xy[i][1]) * r];
}

export function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}
