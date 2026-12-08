/**
 * Pure statistics for long daily series (Point = [unixSeconds, value], oldest first).
 * Used by /history (과거 시세) and /what-if (투자 수익률 시뮬레이터). No React, no fetching, no clock.
 *
 * Calendar logic is in KST: every point is keyed by its Korea calendar day, so a COMEX close at 05:00 UTC,
 * an S&P 500 bar at 14:30 UTC and a KRW=X bar at 00:00 UTC on the same date share one day key.
 */
import type { Point } from "../../types";

const DAY = 86400;
const KST_OFFSET = 9 * 3600;

/** Days since 1970-01-01 in KST. */
export function kstDay(unixSec: number): number {
  return Math.floor((unixSec + KST_OFFSET) / DAY);
}

/** Civil date (KST) of a unix time. month is 1–12. */
export function kstYmd(unixSec: number): { y: number; m: number; d: number } {
  const dt = new Date((kstDay(unixSec) * DAY) * 1000);
  return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate() };
}

/** KST day number of a civil date. */
export function dayOfYmd(y: number, m: number, d: number): number {
  return Math.floor(Date.UTC(y, m - 1, d) / 1000 / DAY);
}

/** "2026-12-07" for a KST day number. */
export function dayKeyOf(day: number): string {
  return new Date(day * DAY * 1000).toISOString().slice(0, 10);
}

/** Parse "YYYY-MM-DD" → KST day number (null when malformed). */
export function parseDayKey(s: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s.trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const day = dayOfYmd(y, mo, d);
  const back = new Date(day * DAY * 1000);
  if (back.getUTCMonth() + 1 !== mo) return null; // 2월 30일 등
  return day;
}

/** One point per KST day (the last one wins — live bars replace the day's close). */
export function dailyByKst(points: Point[]): Point[] {
  const out: Point[] = [];
  let lastDay = -Infinity;
  for (const p of points) {
    if (!(Number.isFinite(p[1]) && p[1] > 0)) continue;
    const d = kstDay(p[0]);
    if (d === lastDay) out[out.length - 1] = p;
    else if (d > lastDay) {
      out.push(p);
      lastDay = d;
    }
  }
  return out;
}

/**
 * As-of join by KST day: for every point of `a`, combine with the latest `b` value on the same KST day or
 * before it (forward fill — e.g. weekend bitcoin closes use Friday's USD/KRW). Points of `a` that come
 * before the first `b` value, or more than `maxGapDays` after the last usable `b` value, are dropped.
 */
export function alignAsOf(a: Point[], b: Point[], fn: (av: number, bv: number) => number, maxGapDays = 10): Point[] {
  const out: Point[] = [];
  if (!a.length || !b.length) return out;
  let j = 0;
  let lastB: number | undefined;
  let lastBDay = -Infinity;
  for (const [t, av] of a) {
    const d = kstDay(t);
    while (j < b.length && kstDay(b[j][0]) <= d) {
      lastB = b[j][1];
      lastBDay = kstDay(b[j][0]);
      j++;
    }
    if (lastB === undefined || d - lastBDay > maxGapDays) continue;
    const v = fn(av, lastB);
    if (Number.isFinite(v) && v > 0) out.push([t, v]);
  }
  return out;
}

/** Troy ounces → grams, and 1돈 = 3.75 g. */
export const TROY_OZ_G = 31.1034768;
export const DON_G = 3.75;

/** USD per troy ounce × KRW per USD → KRW per 돈 (international price converted, no VAT / premium). */
export function usdOzToKrwDon(usdPerOz: number, usdkrw: number): number {
  return (usdPerOz * usdkrw * DON_G) / TROY_OZ_G;
}

/* ───────────────────────────── Lookup ───────────────────────────── */

export interface LookupResult {
  point: Point;
  /** true when the series has a close on the requested KST day */
  exact: boolean;
  /** the found point is before the requested day (previous trading day) */
  before: boolean;
  /** calendar days between requested day and the found point (≥ 0) */
  gapDays: number;
}

/** Index of the last point whose KST day ≤ day (−1 if none). Binary search. */
export function indexOnOrBefore(points: Point[], day: number): number {
  let lo = 0;
  let hi = points.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (kstDay(points[mid][0]) <= day) {
      ans = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return ans;
}

/**
 * Close on or near a KST day: the same day if it traded, else the most recent previous close
 * (within `maxBackDays`), else the next close after it (when the day is before the series starts
 * or inside a long gap). Null when the series is empty or the day is after the last point + maxBackDays.
 */
export function lookupDay(points: Point[], day: number, maxBackDays = 10): LookupResult | null {
  if (!points.length) return null;
  const i = indexOnOrBefore(points, day);
  if (i >= 0) {
    const gap = day - kstDay(points[i][0]);
    if (gap === 0) return { point: points[i], exact: true, before: false, gapDays: 0 };
    if (gap <= maxBackDays) return { point: points[i], exact: false, before: true, gapDays: gap };
    if (i === points.length - 1) return null; // after the end of the data
  }
  const next = points[i + 1];
  if (!next) return null;
  return { point: next, exact: false, before: false, gapDays: kstDay(next[0]) - day };
}

/* ───────────────────────────── Extremes ───────────────────────────── */

export interface Extreme {
  t: number;
  v: number;
}

export function highLow(points: Point[]): { high: Extreme; low: Extreme } | null {
  if (!points.length) return null;
  let hi = points[0];
  let lo = points[0];
  for (const p of points) {
    if (p[1] > hi[1]) hi = p;
    if (p[1] < lo[1]) lo = p;
  }
  return { high: { t: hi[0], v: hi[1] }, low: { t: lo[0], v: lo[1] } };
}

/* ───────────────────────────── Yearly / monthly stats ───────────────────────────── */

export interface PeriodStat {
  /** year (yearly) or month 1–12 (monthly) */
  key: number;
  count: number;
  first: Extreme;
  last: Extreme;
  avg: number;
  high: Extreme;
  low: Extreme;
  /** last close ÷ first close − 1, in % (연초 대비 연말 / 월초 대비 월말) */
  changePct: number;
  /** last close ÷ previous period's last close − 1, in % (undefined for the first period) */
  periodChangePct?: number;
  /** (high − low) ÷ low, in % */
  rangePct: number;
}

function statOf(key: number, pts: Point[], prevLast?: number): PeriodStat {
  const hl = highLow(pts)!;
  const first = pts[0];
  const last = pts[pts.length - 1];
  const avg = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  return {
    key,
    count: pts.length,
    first: { t: first[0], v: first[1] },
    last: { t: last[0], v: last[1] },
    avg,
    high: hl.high,
    low: hl.low,
    changePct: (last[1] / first[1] - 1) * 100,
    periodChangePct: prevLast ? (last[1] / prevLast - 1) * 100 : undefined,
    rangePct: (hl.high.v / hl.low.v - 1) * 100,
  };
}

function groupBy(points: Point[], keyOf: (t: number) => number): Array<[number, Point[]]> {
  const out: Array<[number, Point[]]> = [];
  for (const p of points) {
    const k = keyOf(p[0]);
    const g = out[out.length - 1];
    if (g && g[0] === k) g[1].push(p);
    else out.push([k, [p]]);
  }
  return out;
}

/** Calendar-year stats (KST), oldest first. periodChangePct uses the previous year's last close. */
export function yearlyStats(points: Point[]): PeriodStat[] {
  const groups = groupBy(points, (t) => kstYmd(t).y);
  const out: PeriodStat[] = [];
  let prevLast: number | undefined;
  for (const [y, pts] of groups) {
    out.push(statOf(y, pts, prevLast));
    prevLast = pts[pts.length - 1][1];
  }
  return out;
}

/**
 * Monthly stats of one year. `prevLast` (last close of the previous year) lets January's monthly change
 * compare with December of the previous year.
 */
export function monthlyStats(points: Point[], year: number, prevLast?: number): PeriodStat[] {
  const inYear = points.filter((p) => kstYmd(p[0]).y === year);
  const groups = groupBy(inYear, (t) => kstYmd(t).m);
  const out: PeriodStat[] = [];
  let pl = prevLast;
  for (const [m, pts] of groups) {
    out.push(statOf(m, pts, pl));
    pl = pts[pts.length - 1][1];
  }
  return out;
}

/** Points of one KST calendar year. */
export function pointsOfYear(points: Point[], year: number): Point[] {
  return points.filter((p) => kstYmd(p[0]).y === year);
}

/** Minimum data to publish a year page: ≥ 40 closes spanning ≥ 60 days. */
export const MIN_YEAR_POINTS = 40;
export const MIN_YEAR_SPAN_DAYS = 60;

export function hasEnoughYear(stat: Pick<PeriodStat, "count" | "first" | "last">): boolean {
  return stat.count >= MIN_YEAR_POINTS && (stat.last.t - stat.first.t) / DAY >= MIN_YEAR_SPAN_DAYS;
}

/** Years with enough data for a year page, oldest first. */
export function availableYears(points: Point[]): number[] {
  return yearlyStats(points)
    .filter(hasEnoughYear)
    .map((s) => s.key);
}

/**
 * Years whose data start in the first `maxDays` days of January (KST), so "start = first trading day of
 * the year" is truthful. Years whose first close comes later (e.g. ETH 2017-11) are excluded.
 */
export function startableYears(points: Point[], maxDays = 10): number[] {
  const out: number[] = [];
  for (const s of yearlyStats(points)) {
    const { m, d } = kstYmd(s.first.t);
    if (m === 1 && d <= maxDays && points[points.length - 1][0] - s.first.t >= 30 * DAY) out.push(s.key);
  }
  return out;
}

/* ───────────────────────────── Returns ───────────────────────────── */

/** Compound annual growth rate in %, or undefined when the span is under `minYears`. */
export function cagr(startValue: number, endValue: number, years: number, minYears = 1): number | undefined {
  if (!(startValue > 0 && endValue > 0 && years >= minYears)) return undefined;
  return ((endValue / startValue) ** (1 / years) - 1) * 100;
}

export interface Drawdown {
  /** peak-to-trough decline in % (≤ 0; 0 when the series never fell below a prior peak) */
  pct: number;
  peak: Extreme;
  trough: Extreme;
  /** first point after the trough that regained the peak (undefined if not yet recovered) */
  recovered?: Extreme;
}

/** Maximum drawdown over the series. */
export function maxDrawdown(points: Point[]): Drawdown | null {
  if (!points.length) return null;
  let peak = points[0];
  let best: { pct: number; peak: Point; trough: Point } = { pct: 0, peak: points[0], trough: points[0] };
  for (const p of points) {
    if (p[1] > peak[1]) peak = p;
    const dd = (p[1] / peak[1] - 1) * 100;
    if (dd < best.pct) best = { pct: dd, peak, trough: p };
  }
  let recovered: Extreme | undefined;
  if (best.pct < 0) {
    const r = points.find((p) => p[0] > best.trough[0] && p[1] >= best.peak[1]);
    if (r) recovered = { t: r[0], v: r[1] };
  }
  return {
    pct: best.pct,
    peak: { t: best.peak[0], v: best.peak[1] },
    trough: { t: best.trough[0], v: best.trough[1] },
    recovered,
  };
}

export interface Simulation {
  start: Extreme;
  end: Extreme;
  amount: number;
  /** units bought at the start close */
  units: number;
  finalValue: number;
  profit: number;
  returnPct: number;
  years: number;
  /** undefined for periods under one year */
  cagrPct?: number;
  mdd: Drawdown;
  /** highest valuation reached during the period */
  peakValue: Extreme;
}

/**
 * Lump-sum buy-and-hold on a KRW-valued series from the first close on/after `startDay` (KST) to the
 * last close (or the last close on/before `endDay`). No fees, taxes, dividends or spreads.
 */
export function simulate(points: Point[], startDay: number, amount: number, endDay?: number): Simulation | null {
  if (!(amount > 0) || !points.length) return null;
  const si = points.findIndex((p) => kstDay(p[0]) >= startDay);
  if (si < 0) return null;
  const ei = endDay === undefined ? points.length - 1 : indexOnOrBefore(points, endDay);
  if (ei <= si) return null;
  const window = points.slice(si, ei + 1);
  const s = window[0];
  const e = window[window.length - 1];
  const units = amount / s[1];
  const finalValue = units * e[1];
  const years = (e[0] - s[0]) / (365.25 * DAY);
  const hl = highLow(window)!;
  return {
    start: { t: s[0], v: s[1] },
    end: { t: e[0], v: e[1] },
    amount,
    units,
    finalValue,
    profit: finalValue - amount,
    returnPct: (e[1] / s[1] - 1) * 100,
    years,
    cagrPct: cagr(s[1], e[1], years),
    mdd: maxDrawdown(window)!,
    peakValue: { t: hl.high.t, v: units * hl.high.v },
  };
}

/** Weekly (last close of each 7-day bucket) thinning for long charts; always keeps the first and last points. */
export function thinWeekly(points: Point[]): Point[] {
  const out: Point[] = [];
  let bucket = -1;
  for (const p of points) {
    const b = Math.floor((kstDay(p[0]) + 3) / 7); // weeks starting Monday
    if (b === bucket && out.length > 1) out[out.length - 1] = p;
    else if (b === bucket) out.push(p); // first week: keep the very first close as the chart's start
    else {
      out.push(p);
      bucket = b;
    }
  }
  return out;
}
