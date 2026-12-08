/**
 * Compact wire format for long daily series (server → client tools). One point per KST day; timestamps
 * are rebuilt as KST midnight − 9h + 12h (= 03:00 UTC), which maps back to the same KST day.
 */
import type { Point } from "../../types";
import { kstDay } from "./stats";

export interface Packed {
  /** KST day number of the first point */
  t0: number;
  /** day deltas (first is 0) */
  d: number[];
  v: number[];
}

export interface PackedHistory {
  id: string;
  /** unix seconds when the data were fetched */
  asOf: number;
  display: Packed;
  krw: Packed;
}

/** Keep ~6 significant digits (2 decimals for small values) to shrink the JSON. */
export function roundForWire(v: number): number {
  const a = Math.abs(v);
  if (a >= 1e5) return Math.round(v);
  if (a >= 100) return Math.round(v * 100) / 100;
  return Number(v.toPrecision(6));
}

export function encodeSeries(points: Point[]): Packed {
  const d: number[] = [];
  const v: number[] = [];
  let prev = points.length ? kstDay(points[0][0]) : 0;
  const t0 = prev;
  for (const [t, val] of points) {
    const day = kstDay(t);
    d.push(day - prev);
    v.push(roundForWire(val));
    prev = day;
  }
  return { t0, d, v };
}

export function decodeSeries(p: Packed): Point[] {
  const out: Point[] = [];
  let day = p.t0;
  for (let i = 0; i < p.v.length; i++) {
    day += p.d[i] ?? 0;
    out.push([day * 86400 + 3 * 3600, p.v[i]]);
  }
  return out;
}
