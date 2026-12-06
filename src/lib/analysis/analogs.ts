/**
 * "과거 유사 국면" — historical-analog statistics (premium feature).
 *
 * Every past day is described by six trailing technical features:
 *   price vs MA20 / MA60 / MA200 (MA120 for short histories), RSI(14), 20-day return,
 *   20-day volatility ÷ 120-day volatility.
 * Features are z-scaled over the history, today's state is compared with every eligible past day by
 * Euclidean distance, and the k nearest days (de-clustered) are summarized by what happened AFTER them.
 * This is a descriptive statistic of the past, not a forecast: wording must never promise returns.
 *
 * No look-ahead:
 *  - every feature of day i uses closes up to and including day i only (trailing windows);
 *  - a past day is a candidate only if its whole forward window (longest horizon) is already in the
 *    data AND it lies at least 60 trading days before the last point (its outcome never overlaps today);
 *  - the z-scaling uses the history up to the as-of date only (the last point), never anything later.
 *
 * Cost: O(n) features + O(n log n) sort + O(n·k) de-clustering — a few ms for 10 years of daily data.
 */
import { fmtNum, fmtPct } from "../format";
import type { Point } from "../types";
import type { AnalogHorizon, AnalogResult } from "./contracts";

export interface AnalogOptions {
  /** stable key, e.g. 'btc' | 'gold' | 'usdkrw' | 'kospi' | 'spx' */
  asset: string;
  /** Korean display name, e.g. "비트코인" */
  assetName: string;
  /** 252 for stocks/FX/gold, 365 for crypto. Only changes wording ("거래일" vs "일"). */
  periodsPerYear?: number;
  /** forward horizons in trading days (= data points), default [5, 20, 60] */
  horizons?: number[];
  /** number of analog days to keep, default 40 */
  k?: number;
}

export const ANALOG_DEFAULTS = {
  horizons: [5, 20, 60],
  k: 40,
  /** fewer daily closes than this → null */
  minPoints: 300,
  /** candidates must lie at least this many trading days before the last point */
  excludeRecent: 60,
  /** two selected days must be MORE than this many trading days apart */
  minGap: 10,
  /** most recent matched days returned as `episodes` */
  maxEpisodes: 8,
} as const;

/** below this many eligible past days the statistics are not meaningful */
const MIN_ELIGIBLE = 60;
/** below this many de-clustered matches (or k, if smaller) → null */
const MIN_MATCHES = 5;
/** results with fewer matches get an explicit small-sample caution in `note` */
const SMALL_SAMPLE = 20;
const MAX_K = 500;
const VOL_SHORT = 20;
const VOL_LONG = 120;
const RSI_N = 14;
const RET_N = 20;
const DAY = 86400;

/** Raw state of one day. Every value uses closes up to and including that day only. */
export interface AnalogFeatureRow {
  /** price / MA20 − 1 */
  ma20Gap: number;
  /** price / MA60 − 1 */
  ma60Gap: number;
  /** price / MA(longMa) − 1 */
  maLongGap: number;
  /** Wilder RSI(14), 0–100 */
  rsi14: number;
  /** 20-period return (fraction) */
  ret20: number;
  /** stdev of the last 20 daily returns ÷ stdev of the last 120 (1 when undefined) */
  volRatio: number;
}

export interface AnalogFeatureTable {
  /** long moving-average window actually used: 200, or 120 for short histories */
  longMa: number;
  /** first index with every feature defined */
  start: number;
  /** aligned with the input values; undefined before `start` */
  rows: Array<AnalogFeatureRow | undefined>;
}

/** MA200 when the history is long enough to leave plenty of candidates after the lookback, else MA120. */
export function longMaWindow(n: number): number {
  return n >= 600 ? 200 : 120;
}

/** Wilder RSI for every index (NaN until `n` changes exist). Same recurrence as `indicators.rsi`. */
function rsiSeries(values: number[], n: number): Float64Array {
  const out = new Float64Array(values.length).fill(Number.NaN);
  if (values.length < n + 1) return out;
  const rsiOf = (g: number, l: number) => (l === 0 ? (g === 0 ? 50 : 100) : 100 - 100 / (1 + g / l));
  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= n; i++) {
    const d = values[i] - values[i - 1];
    if (d >= 0) gain += d;
    else loss -= d;
  }
  gain /= n;
  loss /= n;
  out[n] = rsiOf(gain, loss);
  for (let i = n + 1; i < values.length; i++) {
    const d = values[i] - values[i - 1];
    gain = (gain * (n - 1) + Math.max(d, 0)) / n;
    loss = (loss * (n - 1) + Math.max(-d, 0)) / n;
    out[i] = rsiOf(gain, loss);
  }
  return out;
}

/**
 * Trailing features for every day (values: positive daily closes, oldest first).
 * Row i depends only on values[0..i] — computing on `values.slice(0, i + 1)` gives the same row.
 */
export function analogFeatureTable(values: number[], longMa = longMaWindow(values.length)): AnalogFeatureTable {
  const n = values.length;
  const start = Math.max(longMa - 1, VOL_LONG, RET_N, RSI_N);
  const rows: Array<AnalogFeatureRow | undefined> = new Array(n).fill(undefined);
  if (n <= start) return { longMa, start, rows };

  // Prefix sums: prices (moving averages), daily returns and squared returns (rolling volatility).
  const ps = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) ps[i + 1] = ps[i] + values[i];
  const rs = new Float64Array(n); // rs[i] = Σ r_j for j = 1..i
  const rs2 = new Float64Array(n);
  for (let i = 1; i < n; i++) {
    const r = values[i] / values[i - 1] - 1;
    rs[i] = rs[i - 1] + r;
    rs2[i] = rs2[i - 1] + r * r;
  }
  const ma = (i: number, w: number) => (ps[i + 1] - ps[i + 1 - w]) / w;
  /** sample stdev of the `w` returns ending at day i */
  const vol = (i: number, w: number) => {
    const s = rs[i] - rs[i - w];
    const s2 = rs2[i] - rs2[i - w];
    return Math.sqrt(Math.max(0, (s2 - (s * s) / w) / (w - 1)));
  };
  const rsi = rsiSeries(values, RSI_N);

  for (let i = start; i < n; i++) {
    const p = values[i];
    const vShort = vol(i, VOL_SHORT);
    const vLong = vol(i, VOL_LONG);
    rows[i] = {
      ma20Gap: p / ma(i, 20) - 1,
      ma60Gap: p / ma(i, 60) - 1,
      maLongGap: p / ma(i, longMa) - 1,
      rsi14: rsi[i],
      ret20: p / values[i - RET_N] - 1,
      volRatio: vLong > 0 ? vShort / vLong : 1,
    };
  }
  return { longMa, start, rows };
}

/**
 * Distance space. Ratios are log-transformed so that equal up and down moves are symmetric and the
 * (right-skewed) volatility ratio does not dominate; scale is irrelevant because features are z-scaled.
 */
function toVector(r: AnalogFeatureRow): number[] {
  return [
    Math.log1p(r.ma20Gap),
    Math.log1p(r.ma60Gap),
    Math.log1p(r.maLongGap),
    r.rsi14 / 100,
    Math.log1p(r.ret20),
    Math.log(Math.min(20, Math.max(0.05, r.volRatio))),
  ];
}

/** 1 / stdev per column (0 for constant or empty columns so they never affect the distance). */
function inverseStd(vecs: number[][]): number[] {
  const dims = vecs[0]?.length ?? 0;
  const inv: number[] = [];
  for (let f = 0; f < dims; f++) {
    let s = 0;
    let c = 0;
    for (const v of vecs) {
      if (Number.isFinite(v[f])) {
        s += v[f];
        c++;
      }
    }
    if (c < 2) {
      inv.push(0);
      continue;
    }
    const m = s / c;
    let ss = 0;
    for (const v of vecs) if (Number.isFinite(v[f])) ss += (v[f] - m) ** 2;
    const sd = Math.sqrt(ss / (c - 1));
    inv.push(sd > 1e-12 ? 1 / sd : 0);
  }
  return inv;
}

/**
 * Greedy nearest-first selection with de-clustering: walks candidates from most to least similar and
 * skips any day within `minGap` trading days (|i − j| ≤ minGap) of an already selected one, so a single
 * episode is not counted many times. Ties go to the more recent day. Returns indices in selection order.
 */
export function selectAnalogs(
  candidates: Array<{ index: number; dist: number }>,
  k: number,
  minGap: number = ANALOG_DEFAULTS.minGap,
): number[] {
  const sorted = candidates.filter((c) => Number.isFinite(c.dist)).sort((a, b) => a.dist - b.dist || b.index - a.index);
  const picked: number[] = [];
  for (const c of sorted) {
    if (picked.length >= k) break;
    if (picked.some((p) => Math.abs(p - c.index) <= minGap)) continue;
    picked.push(c.index);
  }
  return picked;
}

/** Linear-interpolated quantile of an ascending array (same as numpy's default). */
function quantile(sorted: number[], q: number): number {
  if (sorted.length === 1) return sorted[0];
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

const round = (x: number, d: number) => {
  const k = 10 ** d;
  const r = Math.round(x * k) / k;
  return r === 0 ? 0 : r; // no "-0" in JSON
};

/** Forward-return distribution (returns in %) for one horizon. */
export function summarizeReturns(days: number, returnsPct: number[]): AnalogHorizon {
  const xs = returnsPct.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  const n = xs.length;
  if (!n) return { days, samples: 0, mean: 0, median: 0, winRate: 0, p10: 0, p90: 0 };
  let sum = 0;
  let wins = 0;
  for (const x of xs) {
    sum += x;
    if (x > 0) wins++;
  }
  return {
    days,
    samples: n,
    mean: round(sum / n, 2),
    median: round(quantile(xs, 0.5), 2),
    winRate: round((wins / n) * 100, 1),
    p10: round(quantile(xs, 0.1), 2),
    p90: round(quantile(xs, 0.9), 2),
  };
}

/** Finite, positive values with strictly increasing timestamps (later duplicates are dropped). */
function cleanPoints(points: Point[]): Point[] {
  const out: Point[] = [];
  for (const p of points) {
    if (!Array.isArray(p)) continue;
    const [t, v] = p;
    if (!Number.isFinite(t) || !Number.isFinite(v) || v <= 0) continue;
    if (out.length && t <= out[out.length - 1][0]) continue;
    out.push([t, v]);
  }
  return out;
}

function normalizeHorizons(hs: number[] | undefined): number[] {
  const clean = Array.from(new Set((hs ?? []).map((h) => Math.round(h)).filter((h) => Number.isFinite(h) && h >= 1)));
  return (clean.length ? clean : [...ANALOG_DEFAULTS.horizons]).sort((a, b) => a - b);
}

/** Korean description of the current state with numbers, 5 lines. Labels follow the displayed (rounded) values. */
function describeState(r: AnalogFeatureRow, longMa: number, dayWord: string): string[] {
  const pct = (x: number) => fmtPct(x * 100, 1);
  const rsi = Math.round(r.rsi14);
  const rsiLabel = rsi >= 70 ? "과열" : rsi <= 30 ? "과매도" : "중립";
  const vr = Math.round(r.volRatio * 10) / 10;
  const volLabel = vr >= 1.3 ? " (확대)" : vr <= 0.8 ? " (축소)" : "";
  return [
    `최근 20${dayWord} ${pct(r.ret20)}`,
    `60일 이동평균 대비 ${pct(r.ma60Gap)}`,
    `${longMa}일 이동평균 대비 ${pct(r.maLongGap)}`,
    `RSI(14) ${rsi} (${rsiLabel})`,
    `변동성 평소의 ${fmtNum(vr, 1)}배${volLabel}`,
  ];
}

/**
 * Historical analogs of the CURRENT state (last point). `points`: ~10 years of daily closes, oldest first.
 * Returns null when the history is too short (< 300 points) or too few comparable past days exist.
 */
export function computeAnalogs(points: Point[], opts: AnalogOptions): AnalogResult | null {
  const clean = cleanPoints(points ?? []);
  const n = clean.length;
  if (n < ANALOG_DEFAULTS.minPoints) return null;

  const times = clean.map((p) => p[0]);
  const values = clean.map((p) => p[1]);
  const horizons = normalizeHorizons(opts.horizons);
  const maxH = horizons[horizons.length - 1];
  const kRaw = opts.k ?? ANALOG_DEFAULTS.k;
  const k = Number.isFinite(kRaw) ? Math.min(MAX_K, Math.max(1, Math.round(kRaw))) : ANALOG_DEFAULTS.k;
  const dayWord = (opts.periodsPerYear ?? 252) >= 365 ? "일" : "거래일";

  const { longMa, start, rows } = analogFeatureTable(values);
  const last = n - 1;
  const current = rows[last];
  if (!current) return null;

  // (a) full forward data for the longest horizon, (b) ≥ excludeRecent days before the last point.
  const candEnd = last - Math.max(maxH, ANALOG_DEFAULTS.excludeRecent);
  if (candEnd - start + 1 < MIN_ELIGIBLE) return null;

  // z-scaling over every day with features, i.e. the history up to the as-of date.
  const vecs: number[][] = [];
  for (let i = start; i <= last; i++) vecs.push(toVector(rows[i] as AnalogFeatureRow));
  const inv = inverseStd(vecs);
  const cur = vecs[last - start];
  if (!cur.every((x) => Number.isFinite(x))) return null;

  const candidates: Array<{ index: number; dist: number }> = [];
  for (let i = start; i <= candEnd; i++) {
    const x = vecs[i - start];
    let d = 0;
    for (let f = 0; f < cur.length; f++) {
      const z = (x[f] - cur[f]) * inv[f];
      d += z * z;
    }
    candidates.push({ index: i, dist: Math.sqrt(d) });
  }

  const picked = selectAnalogs(candidates, k, ANALOG_DEFAULTS.minGap);
  if (picked.length < Math.min(MIN_MATCHES, k)) return null;

  const fwd = (i: number, h: number) => (values[i + h] / values[i] - 1) * 100;
  const eligible: number[] = [];
  for (let i = start; i <= candEnd; i++) eligible.push(i);

  const episodes = [...picked]
    .sort((a, b) => b - a)
    .slice(0, ANALOG_DEFAULTS.maxEpisodes)
    .map((i) => (i + RET_N <= last ? { date: times[i], ret20: round(fwd(i, RET_N), 2) } : { date: times[i] }));

  const years = round((times[last] - times[0]) / (365.25 * DAY), 1);
  const note =
    `최근 ${years}년 일별 데이터에서 지금과 지표 상태(이동평균 이격·RSI·20${dayWord} 수익률·변동성)가 가장 비슷했던 ` +
    `과거 ${picked.length}개 시점의 이후 성과를 단순 집계한 참고 통계입니다. ` +
    "비슷한 국면이 같은 결과로 이어진다는 보장이 없으며, 미래 수익을 보장하지 않습니다(투자 권유 아님)." +
    (picked.length < SMALL_SAMPLE ? " 표본이 적어 해석에 특히 유의해야 합니다." : "");

  return {
    asset: opts.asset,
    assetName: opts.assetName,
    asOf: times[last],
    conditions: describeState(current, longMa, dayWord),
    matches: picked.length,
    horizons: horizons.map((h) => summarizeReturns(h, picked.map((i) => fwd(i, h)))),
    baseline: horizons.map((h) => summarizeReturns(h, eligible.map((i) => fwd(i, h)))),
    episodes,
    years,
    note,
  };
}
