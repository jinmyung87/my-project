/**
 * Technical indicators on plain number arrays (oldest first). Pure & deterministic.
 * Functions return `undefined` when there is not enough data.
 */

export function mean(xs: number[]): number | undefined {
  if (!xs.length) return undefined;
  let s = 0;
  for (const x of xs) s += x;
  return s / xs.length;
}

export function stdev(xs: number[]): number | undefined {
  if (xs.length < 2) return undefined;
  const m = mean(xs) as number;
  let s = 0;
  for (const x of xs) s += (x - m) ** 2;
  return Math.sqrt(s / (xs.length - 1));
}

/** Simple moving average of the last `n` values. */
export function sma(values: number[], n: number): number | undefined {
  if (n <= 0 || values.length < n) return undefined;
  return mean(values.slice(-n));
}

/** Full SMA series aligned to `values` (undefined until n values exist). */
export function smaSeries(values: number[], n: number): Array<number | undefined> {
  const out: Array<number | undefined> = new Array(values.length).fill(undefined);
  let s = 0;
  for (let i = 0; i < values.length; i++) {
    s += values[i];
    if (i >= n) s -= values[i - n];
    if (i >= n - 1) out[i] = s / n;
  }
  return out;
}

/** Exponential moving average (last value). */
export function ema(values: number[], n: number): number | undefined {
  if (values.length < n) return undefined;
  const k = 2 / (n + 1);
  let e = mean(values.slice(0, n)) as number;
  for (let i = n; i < values.length; i++) e = values[i] * k + e * (1 - k);
  return e;
}

/** Wilder's RSI (last value), 0–100. */
export function rsi(values: number[], n = 14): number | undefined {
  if (values.length < n + 1) return undefined;
  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= n; i++) {
    const d = values[i] - values[i - 1];
    if (d >= 0) gain += d;
    else loss -= d;
  }
  gain /= n;
  loss /= n;
  for (let i = n + 1; i < values.length; i++) {
    const d = values[i] - values[i - 1];
    gain = (gain * (n - 1) + Math.max(d, 0)) / n;
    loss = (loss * (n - 1) + Math.max(-d, 0)) / n;
  }
  if (loss === 0) return gain === 0 ? 50 : 100;
  const rs = gain / loss;
  return 100 - 100 / (1 + rs);
}

/** Simple daily returns (fractions). */
export function returns(values: number[]): number[] {
  const out: number[] = [];
  for (let i = 1; i < values.length; i++) {
    if (values[i - 1] > 0) out.push(values[i] / values[i - 1] - 1);
  }
  return out;
}

/** Return over the last `n` periods in % (e.g. n=20 → ~1 month of trading days). */
export function pctReturn(values: number[], n: number): number | undefined {
  if (values.length <= n) return undefined;
  const base = values[values.length - 1 - n];
  if (!base) return undefined;
  return (values[values.length - 1] / base - 1) * 100;
}

/** Daily volatility (stdev of simple returns) over the last `n` returns. */
export function dailyVol(values: number[], n = 60): number | undefined {
  const r = returns(values).slice(-n);
  return r.length >= Math.min(n, 10) ? stdev(r) : undefined;
}

/** Annualized volatility in %, `periodsPerYear` = 252 (stocks/FX) or 365 (crypto). */
export function annualVol(values: number[], n = 60, periodsPerYear = 252): number | undefined {
  const v = dailyVol(values, n);
  return v === undefined ? undefined : v * Math.sqrt(periodsPerYear) * 100;
}

/** Max drawdown (fraction, negative) over the series. */
export function maxDrawdown(values: number[]): number | undefined {
  if (!values.length) return undefined;
  let peak = values[0];
  let mdd = 0;
  for (const v of values) {
    if (v > peak) peak = v;
    const dd = v / peak - 1;
    if (dd < mdd) mdd = dd;
  }
  return mdd;
}

/** Percentile rank (0–100) of x within xs. */
export function percentileRank(xs: number[], x: number): number | undefined {
  if (!xs.length) return undefined;
  let below = 0;
  let equal = 0;
  for (const v of xs) {
    if (v < x) below++;
    else if (v === x) equal++;
  }
  return ((below + 0.5 * equal) / xs.length) * 100;
}

/** Where the last value sits inside [min, max] of the last `n` values, 0–100. */
export function rangePosition(values: number[], n = 252): number | undefined {
  const s = values.slice(-n);
  if (s.length < 2) return undefined;
  const hi = Math.max(...s);
  const lo = Math.min(...s);
  if (hi === lo) return 50;
  return ((s[s.length - 1] - lo) / (hi - lo)) * 100;
}

/** Pearson correlation of two equally long arrays. */
export function correlation(a: number[], b: number[]): number | undefined {
  const n = Math.min(a.length, b.length);
  if (n < 3) return undefined;
  const x = a.slice(-n);
  const y = b.slice(-n);
  const mx = mean(x) as number;
  const my = mean(y) as number;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    sxy += (x[i] - mx) * (y[i] - my);
    sxx += (x[i] - mx) ** 2;
    syy += (y[i] - my) ** 2;
  }
  if (!sxx || !syy) return undefined;
  return sxy / Math.sqrt(sxx * syy);
}

export function clamp(x: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, x));
}
