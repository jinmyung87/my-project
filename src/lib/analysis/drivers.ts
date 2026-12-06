/**
 * Cross-asset helpers for "왜 움직였나 / 움직이는 요인" cards:
 *  - how closely two markets moved together (return correlation, calendar-day aligned);
 *  - how a KRW-denominated price change splits into the asset's own move and the FX move
 *    (e.g. 국내 금값 = 국제 금(USD) × 원/달러 환율).
 * Pure functions, no I/O. Descriptive only — correlation is not causation, and the wording must say so
 * where it matters.
 */
import { fmtPct } from "../format";
import type { Point } from "../types";
import { clamp, correlation } from "./indicators";
import { dayIndex } from "./series";

/** Last positive finite value per UTC calendar day (points oldest first; later points on a day win). */
function byDay(points: Point[]): Map<number, number> {
  const m = new Map<number, number>();
  for (const p of points) {
    const [t, v] = p;
    if (Number.isFinite(t) && Number.isFinite(v) && v > 0) m.set(dayIndex(t), v);
  }
  return m;
}

/**
 * Daily simple returns (fractions) of two series over the calendar days on which BOTH have a value.
 * Each return spans consecutive common days, so a weekday-only market and a 24/7 market are compared
 * over identical intervals (e.g. Friday → Monday). `days` holds the day index of each return's end.
 */
export function alignedReturns(a: Point[], b: Point[]): { days: number[]; ra: number[]; rb: number[] } {
  const ma = byDay(a);
  const mb = byDay(b);
  const common = Array.from(ma.keys())
    .filter((d) => mb.has(d))
    .sort((x, y) => x - y);
  const days: number[] = [];
  const ra: number[] = [];
  const rb: number[] = [];
  for (let i = 1; i < common.length; i++) {
    const d0 = common[i - 1];
    const d1 = common[i];
    ra.push((ma.get(d1) as number) / (ma.get(d0) as number) - 1);
    rb.push((mb.get(d1) as number) / (mb.get(d0) as number) - 1);
    days.push(d1);
  }
  return { days, ra, rb };
}

/**
 * Pearson correlation (−1..1) of daily % returns over the last `days` overlapping calendar days.
 * undefined when there are too few overlapping returns (fewer than min(days, 20), at least 3) or a
 * series is flat.
 * Caveat for copy: markets that close at different times (코스피 vs S&P 500) react to each other with a
 * one-day lag, so same-day correlation understates their link.
 */
export function returnCorrelation(a: Point[], b: Point[], days = 60): number | undefined {
  const n = Math.floor(days);
  if (!Number.isFinite(n) || n < 3) return undefined;
  const { ra, rb } = alignedReturns(a ?? [], b ?? []);
  if (ra.length < Math.min(n, 20)) return undefined;
  const c = correlation(ra.slice(-n), rb.slice(-n));
  return c === undefined || !Number.isFinite(c) ? undefined : clamp(c, -1, 1);
}

/** "강한 양(+)의 상관" / "뚜렷한 음(-)의 상관" / "약한 양(+)의 상관" / "상관 거의 없음" */
export function describeCorrelation(c: number): string {
  if (!Number.isFinite(c)) return "상관 판단 불가";
  const abs = Math.abs(c);
  if (abs < 0.2) return "상관 거의 없음";
  const dir = c > 0 ? "양(+)의 상관" : "음(-)의 상관";
  if (abs >= 0.7) return `강한 ${dir}`;
  if (abs >= 0.4) return `뚜렷한 ${dir}`;
  return `약한 ${dir}`;
}

export interface KrwChangeDecomposition {
  /** KRW price change in %: (1 + asset)(1 + fx) − 1 */
  total: number;
  /** part from the asset's own (USD) move, %p */
  asset: number;
  /** part from the USD/KRW move, %p */
  fx: number;
  /** interaction term asset × fx, %p (small unless both moves are large) */
  cross: number;
}

/**
 * Split a KRW-price change into asset and FX parts. KRW price = USD price × USD/KRW, so
 * total = a + f + a·f (all in %): e.g. gold +1% and USD/KRW −0.5% → total +0.495%
 * = asset +1%p + fx −0.5%p + cross −0.005%p. Parts always add up to `total`.
 */
export function decomposeKrwChange(usdChangePct: number, fxChangePct: number): KrwChangeDecomposition {
  const cross = (usdChangePct * fxChangePct) / 100;
  return { total: usdChangePct + fxChangePct + cross, asset: usdChangePct, fx: fxChangePct, cross };
}

/**
 * One-line decomposition, e.g. "국내 금값 -1.20% = 국제 금 -0.80% + 환율 -0.40%".
 * The interaction term is appended only when it is visible at the given precision.
 */
export function describeKrwChange(
  d: KrwChangeDecomposition,
  labels: { total: string; asset: string; fx?: string },
  digits = 2,
): string {
  const parts = [`${labels.asset} ${fmtPct(d.asset, digits)}`, `${labels.fx ?? "환율"} ${fmtPct(d.fx, digits)}`];
  if (Math.abs(d.cross) >= 0.5 * 10 ** -digits) parts.push(`교차효과 ${fmtPct(d.cross, digits)}p`);
  return `${labels.total} ${fmtPct(d.total, digits)} = ${parts.join(" + ")}`;
}
