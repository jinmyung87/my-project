/**
 * "발표 후 시장 반응": how much a daily series moved on the session that contains a US release.
 * Pure — callers pass daily closes (oldest first) from getLongHistory().
 *
 * Daily points from Yahoo are stamped inside their trading date in UTC (00:00 for KRW=X/BTC, 05:00 for GC=F,
 * 14:30 for ^GSPC), so the UTC date of a point's timestamp is its trading date. A release at 8:30 a.m. or
 * 2:00 p.m. ET on date D happens before the D close of every series used here, so the reaction is
 * close(D) / close(previous trading day) − 1. When the D session is missing (weekend for FX, data gap),
 * the first session after D is used if it is at most `maxGapDays` later; otherwise the row is skipped.
 */
import type { Point } from "../types";
import { addDays } from "./time";

function utcDateKey(unixSec: number): string {
  return new Date(unixSec * 1000).toISOString().slice(0, 10);
}

export interface SessionChange {
  /** trading date used (UTC date of the point) */
  date: string;
  /** % change vs the previous close */
  pct: number;
}

export function sessionChange(points: readonly Point[] | null | undefined, eventDate: string, opts: { maxGapDays?: number; asOf?: number } = {}): SessionChange | null {
  if (!points || points.length < 2) return null;
  const maxGap = addDays(eventDate, opts.maxGapDays ?? 3);
  let idx = -1;
  for (let i = 0; i < points.length; i++) {
    if (utcDateKey(points[i][0]) >= eventDate) {
      idx = i;
      break;
    }
  }
  if (idx <= 0) return null;
  const date = utcDateKey(points[idx][0]);
  if (date > maxGap) return null;
  // The last point may be an intraday quote: only use completed sessions (a later point exists or asOf is a day past).
  if (idx === points.length - 1 && !(opts.asOf && opts.asOf - points[idx][0] > 86_400)) return null;
  const prev = points[idx - 1][1];
  const cur = points[idx][1];
  if (!(prev > 0) || !Number.isFinite(cur)) return null;
  return { date, pct: (cur / prev - 1) * 100 };
}
