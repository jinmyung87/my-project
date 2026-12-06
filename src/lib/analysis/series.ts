/**
 * Pure helpers for daily series (Point = [unixSeconds, value], oldest first).
 */
import type { Point } from "../types";

const DAY = 86400;

/** UTC calendar-day index — used to align series from different markets. */
export function dayIndex(unixSec: number): number {
  return Math.floor(unixSec / DAY);
}

/**
 * Combine two series by calendar day. For each point of `a`, uses the latest `b` value on the same day
 * or before it (as-of join). Points of `a` before the first `b` value are dropped.
 */
export function combineAsOf(a: Point[], b: Point[], fn: (av: number, bv: number) => number): Point[] {
  if (!a.length || !b.length) return [];
  const out: Point[] = [];
  let j = 0;
  let lastB: number | undefined;
  for (const [t, av] of a) {
    const d = dayIndex(t);
    while (j < b.length && dayIndex(b[j][0]) <= d) {
      lastB = b[j][1];
      j++;
    }
    if (lastB === undefined) continue;
    const v = fn(av, lastB);
    if (Number.isFinite(v)) out.push([t, v]);
  }
  return out;
}

export function values(points: Point[]): number[] {
  return points.map((p) => p[1]);
}

export function last(points: Point[] | undefined): Point | undefined {
  return points && points.length ? points[points.length - 1] : undefined;
}

/** Points within the last `days` calendar days of the series' own last point. */
export function sliceDays(points: Point[], days: number): Point[] {
  const end = last(points);
  if (!end) return [];
  const from = end[0] - days * DAY;
  return points.filter((p) => p[0] >= from);
}

/** % change from the value `days` ago (as-of) to the last value. */
export function changeOverDays(points: Point[], days: number): number | undefined {
  const end = last(points);
  if (!end) return undefined;
  const target = end[0] - days * DAY;
  let base: number | undefined;
  for (const p of points) {
    if (p[0] <= target) base = p[1];
    else break;
  }
  if (base === undefined || base === 0) return undefined;
  return (end[1] / base - 1) * 100;
}

/** Max / min of values over the last `days` days. */
export function rangeOverDays(points: Point[], days = 365): { high?: number; low?: number } {
  const s = sliceDays(points, days);
  if (!s.length) return {};
  let high = -Infinity;
  let low = Infinity;
  for (const [, v] of s) {
    if (v > high) high = v;
    if (v < low) low = v;
  }
  return { high, low };
}

/** Multiply every value (e.g. unit conversion ×100). */
export function scale(points: Point[], k: number): Point[] {
  return points.map(([t, v]) => [t, v * k]);
}

/** Keep at most `max` points (uniform downsample, always keeps the last). */
export function downsample(points: Point[], max: number): Point[] {
  if (points.length <= max) return points;
  const step = points.length / max;
  const out: Point[] = [];
  for (let i = 0; i < max - 1; i++) out.push(points[Math.floor(i * step)]);
  out.push(points[points.length - 1]);
  return out;
}

/** Replace/append the latest live value so the chart ends at the current price. */
export function withLatest(points: Point[], time: number, value: number): Point[] {
  const end = last(points);
  if (!end) return [[time, value]];
  if (dayIndex(end[0]) === dayIndex(time)) return [...points.slice(0, -1), [Math.max(end[0], time), value]];
  if (time > end[0]) return [...points, [time, value]];
  return points;
}
