/**
 * "차트 분석" engine — support/resistance + ICT-style market structure on DAILY CLOSES.
 *
 * Pure & deterministic: no fetching, no clock, no randomness, no Next.js imports.
 * Produces the `ChartAnalysis` contract (./contracts.ts). Every concept is a close-only approximation:
 *
 *  1. Window      last WINDOW (250) clean bars (finite, > 0, sorted, one per timestamp). < MIN_BARS (40) → insufficient.
 *  2. Volatility  m = median |daily return|. Zone tolerance tol = clamp(0.8·m, 0.2%, 3%) of price,
 *                 liquidity tolerance = clamp(0.35·m, 0.1%, 1.2%).
 *  3. Swings      fractal pivots: a close strictly above (below) the k closes before it and ≥ (≤) the k after it.
 *                 k = 5 (≥ 200 bars) / 4 (≥ 120) / 3, +1 for very noisy series (m > 2.5%), max 5.
 *                 Consecutive same-kind pivots are merged, keeping the extreme → highs/lows alternate.
 *  4. Labels      HH/LH vs the previous swing high, HL/LL vs the previous swing low.
 *                 trend = up when the last two highs AND lows rise by more than tol/2, down when both fall, else range.
 *  5. Events      walk the bars; a swing becomes usable k bars after it formed. A close above the latest
 *                 unbroken swing high = up break (BOS when the structure was already up or undefined, CHoCH when it
 *                 was down); mirrored for lows. The latest 4 events are kept.
 *  6. Zones       swing prices clustered within 1.5·tol, neighbours ≤ tol apart merged (max 4·tol wide), padded by
 *                 tol/4 and rounded outward to 4 significant digits. support = cluster mid ≤ price, resistance = above.
 *                 strength from touches (max 3) + 1 if touched in the last 60 bars → ≥4:3, 3:2, else 1.
 *                 ≤ 3 per side, nearest first.
 *  7. Liquidity   ≥ 2 swing highs (lows) within the liquidity tolerance with no close beyond the pool in between
 *                 = buy-side (sell-side) pool; swept when a later close went beyond it.
 *  8. Range       from the older of the last swing high / swing low to the last bar: highest & lowest close.
 *                 position 0..1, premium > 0.55, discount < 0.45; OTE = 62–79 % retracement of that leg.
 *  9. Bias        score = round(100 · Σ wᵢ·fᵢ), fᵢ ∈ [-1, 1] (see BIAS_WEIGHTS / computeBias).
 * 10. Text        scenarios + 3-line summary in plain Korean; descriptive only, no recommendations, no targets.
 */
import type { Point } from "../../types";
import { fmtNum, fmtPct, isNum, kstDateKey } from "../../format";
import { clamp, dailyVol, pctReturn } from "../indicators";
import { topic } from "../signal";
import type {
  BiasReason,
  ChartAnalysis,
  ChartAssetMeta,
  DealingRange,
  LiquidityPool,
  PriceZone,
  StructureBias,
  StructureEvent,
  SwingPoint,
} from "./contracts";

export const WINDOW = 250;
export const MIN_BARS = 40;
/** bars considered "recent" for zone strength */
const RECENT_BARS = 60;
/** an event older than this many bars counts half in the bias */
const EVENT_FRESH_BARS = 40;
const MAX_EVENTS = 4;
const MAX_POOLS = 6;
const ZONES_PER_SIDE = 3;

/** Weights of the bias factors (sum = 1). Missing factors contribute 0 (no re-normalisation). */
export const BIAS_WEIGHTS = {
  /** trend labels (60 %) + latest BOS/CHoCH direction (40 %, halved when older than 40 bars) */
  structure: 0.35,
  /** 20-bar return / (daily vol · √20), squashed with tanh */
  momentum: 0.2,
  /** dealing-range position: discount → +, premium → − ((0.5 − position) · 2) */
  position: 0.15,
  /** room: (dist. to nearest resistance − dist. to nearest support) / sum; one side missing → ±0.5 */
  room: 0.15,
  /**
   * unswept liquidity within reach (≤ max(20 × median daily move, 3 %)): the nearer untouched pool pulls
   * (buy-side above → +, sell-side below → −); only one side → ±0.6
   */
  liquidity: 0.15,
} as const;

const CRYPTO_IDS = new Set(["bitcoin", "ethereum", "ripple"]);

/** Swing with its bar index inside the analysed window (index is stripped from the public output). */
export interface Swing extends SwingPoint {
  i: number;
}

type Trend = ChartAnalysis["trend"];

/* ───────────────────────────── helpers ───────────────────────────── */

/** Finite, positive values, sorted by time, one point per timestamp (last wins). */
export function cleanPoints(points: Point[] | null | undefined): Point[] {
  if (!Array.isArray(points)) return [];
  const ok = points.filter((p): p is Point => Array.isArray(p) && isNum(p[0]) && isNum(p[1]) && p[1] > 0);
  const sorted = [...ok].sort((a, b) => a[0] - b[0]);
  const out: Point[] = [];
  for (const [t, v] of sorted) {
    if (out.length && out[out.length - 1][0] === t) out[out.length - 1] = [t, v];
    else out.push([t, v]);
  }
  return out;
}

/** Median absolute daily return (fraction). 0 for a flat or too short series. */
export function medianAbsMove(values: number[]): number {
  const m: number[] = [];
  for (let i = 1; i < values.length; i++) if (values[i - 1] > 0) m.push(Math.abs(values[i] / values[i - 1] - 1));
  if (!m.length) return 0;
  m.sort((a, b) => a - b);
  const h = Math.floor(m.length / 2);
  return m.length % 2 ? m[h] : (m[h - 1] + m[h]) / 2;
}

/** Fractal span k (bars on each side) from the bar count and noise. */
export function pivotSpan(bars: number, medMove: number): number {
  let k = bars >= 200 ? 5 : bars >= 120 ? 4 : 3;
  if (medMove > 0.025 && k < 5) k += 1;
  return k;
}

/** Zone tolerance as a fraction of price. */
export function zoneTolerance(medMove: number): number {
  return clamp(0.8 * medMove, 0.002, 0.03);
}

/** Equal-highs/lows tolerance as a fraction of price. */
export function liquidityTolerance(medMove: number): number {
  return clamp(0.35 * medMove, 0.001, 0.012);
}

/** "12월 7일" (KST) */
export function monthDay(t: number): string {
  const [, m, d] = kstDateKey(t).split("-");
  return `${Number(m)}월 ${Number(d)}일`;
}

/** Rounding step for zone bounds: 4 significant digits (2,232,697 → 1,000; 58,460 → 10; 1,251 → 1; 707 → 0.1). */
export function niceStep(price: number): number {
  return price > 0 && isNum(price) ? 10 ** (Math.floor(Math.log10(price)) - 3) : 1;
}

function stepDigits(step: number): number {
  return Math.max(0, -Math.round(Math.log10(step)));
}

function roundTo(x: number, step: number, fn: (v: number) => number): number {
  return Number((fn(x / step) * step).toPrecision(12));
}

type Fmt = Pick<ChartAssetMeta, "currency" | "digits">;

/** One price with the asset's unit: "64,200원" / "$4,120.5" / "2,450.12". `digits` defaults to meta.digits. */
export function fmtLevel(n: number, meta: Fmt, digits = meta.digits): string {
  const s = fmtNum(n, digits);
  return meta.currency === "KRW" ? `${s}원` : meta.currency === "USD" ? `$${s}` : s;
}

/** A zone edge: like fmtLevel but without decimals finer than the zone rounding step. */
export function fmtEdge(n: number, meta: Fmt): string {
  return fmtLevel(n, meta, Math.min(meta.digits, stepDigits(niceStep(Math.abs(n)))));
}

/** A price band: "64,200~65,100원" / "$4,120~$4,180" / "2,450~2,480". */
export function fmtBand(low: number, high: number, meta: Fmt): string {
  const d = Math.min(meta.digits, stepDigits(niceStep(Math.max(Math.abs(low), Math.abs(high)))));
  const a = fmtNum(Math.min(low, high), d);
  const b = fmtNum(Math.max(low, high), d);
  if (a === b) return fmtLevel(low, meta, d);
  return meta.currency === "KRW" ? `${a}~${b}원` : meta.currency === "USD" ? `$${a}~$${b}` : `${a}~${b}`;
}

const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);

/* ───────────────────────────── 3. swings ───────────────────────────── */

/**
 * Fractal pivots on closes. A swing high is strictly above the `k` closes before it and ≥ the `k` closes after it
 * (so a flat top is marked once, on its first bar). Consecutive same-kind pivots are merged keeping the extreme.
 */
export function findSwings(points: Point[], k: number): Swing[] {
  const n = points.length;
  const raw: Swing[] = [];
  for (let i = k; i < n - k; i++) {
    const v = points[i][1];
    let isHigh = true;
    let isLow = true;
    for (let j = 1; j <= k && (isHigh || isLow); j++) {
      const l = points[i - j][1];
      const r = points[i + j][1];
      if (!(v > l && v >= r)) isHigh = false;
      if (!(v < l && v <= r)) isLow = false;
    }
    if (isHigh) raw.push({ t: points[i][0], price: v, kind: "high", i });
    else if (isLow) raw.push({ t: points[i][0], price: v, kind: "low", i });
  }
  const out: Swing[] = [];
  for (const s of raw) {
    const prev = out[out.length - 1];
    if (prev && prev.kind === s.kind) {
      const moreExtreme = s.kind === "high" ? s.price > prev.price : s.price < prev.price;
      if (moreExtreme) out[out.length - 1] = s;
    } else out.push(s);
  }
  return out;
}

/* ───────────────────────────── 4. labels & trend ───────────────────────────── */

/** HH/LH for highs, HL/LL for lows, relative to the previous swing of the same kind (first of each kind: none). */
export function labelSwings<T extends SwingPoint>(swings: T[]): T[] {
  let prevHigh: number | undefined;
  let prevLow: number | undefined;
  return swings.map((s) => {
    let label: SwingPoint["label"];
    if (s.kind === "high") {
      if (prevHigh !== undefined) label = s.price > prevHigh ? "HH" : "LH";
      prevHigh = s.price;
    } else {
      if (prevLow !== undefined) label = s.price > prevLow ? "HL" : "LL";
      prevLow = s.price;
    }
    return label ? { ...s, label } : { ...s };
  });
}

/**
 * up = last high HH and last low HL (each by more than tol/2), down = LH + LL, otherwise range.
 * When `price` is given, the unconfirmed current leg counts: a close beyond the last swing high (low) is treated as
 * a provisional HH (LL), so a fresh breakout is not reported as "range" just because its pivot is not confirmed yet.
 */
export function trendOf(swings: SwingPoint[], tolFrac: number, price?: number): Trend {
  return structureDirs(swings, tolFrac, price).trend;
}

type Dir = "up" | "down" | "flat";

/** Direction of the last two highs and last two lows (with the provisional current leg) → trend. null dirs = too few swings. */
export function structureDirs(swings: SwingPoint[], tolFrac: number, price?: number): { trend: Trend; high: Dir | null; low: Dir | null } {
  const highs = swings.filter((s) => s.kind === "high");
  const lows = swings.filter((s) => s.kind === "low");
  if (highs.length < 2 || lows.length < 2) return { trend: "range", high: null, low: null };
  const eps = tolFrac / 2;
  const lastH = highs[highs.length - 1].price;
  const lastL = lows[lows.length - 1].price;
  let dh = lastH / highs[highs.length - 2].price - 1;
  let dl = lastL / lows[lows.length - 2].price - 1;
  if (price !== undefined && isNum(price)) {
    if (price / lastH - 1 > eps) dh = price / lastH - 1;
    if (price / lastL - 1 < -eps) dl = price / lastL - 1;
  }
  const dir = (d: number): Dir => (d > eps ? "up" : d < -eps ? "down" : "flat");
  const high = dir(dh);
  const low = dir(dl);
  const trend: Trend = high === "up" && low === "up" ? "up" : high === "down" && low === "down" ? "down" : "range";
  return { trend, high, low };
}

/* ───────────────────────────── 5. BOS / CHoCH ───────────────────────────── */

/**
 * Walks the closes. A swing is usable only `k` bars after it formed (its fractal is then confirmed).
 * Close > latest unbroken swing high → up break; close < latest unbroken swing low → down break.
 * A break against the current structure state is a CHoCH; otherwise (same direction or no state yet) a BOS.
 * Returns ALL events (oldest first) and the final structure state.
 */
export function detectStructure(
  points: Point[],
  swings: Swing[],
  k: number,
): { events: StructureEvent[]; state: "up" | "down" | null } {
  const events: StructureEvent[] = [];
  let state: "up" | "down" | null = null;
  let hi: Swing | null = null;
  let lo: Swing | null = null;
  let si = 0;
  for (let j = 0; j < points.length; j++) {
    while (si < swings.length && swings[si].i + k <= j) {
      const s = swings[si++];
      if (s.kind === "high") hi = s;
      else lo = s;
    }
    const [t, c] = points[j];
    if (hi && c > hi.price) {
      events.push({ kind: state === "down" ? "CHoCH" : "BOS", direction: "up", t, level: hi.price, swingT: hi.t });
      state = "up";
      hi = null;
    } else if (lo && c < lo.price) {
      events.push({ kind: state === "up" ? "CHoCH" : "BOS", direction: "down", t, level: lo.price, swingT: lo.t });
      state = "down";
      lo = null;
    }
  }
  return { events, state };
}

/* ───────────────────────────── 6. zones ───────────────────────────── */

/**
 * Clusters swing prices (width ≤ 1.5·tol) into support/resistance zones around `price`.
 * `bars` = window length (for recency). Returns ≤ 3 per side sorted by |distancePct|.
 */
export function buildZones(swings: Swing[], price: number, tolFrac: number, bars: number): PriceZone[] {
  if (!swings.length || !(price > 0)) return [];
  const tolAbs = tolFrac * price;
  const sorted = [...swings].sort((a, b) => a.price - b.price || a.t - b.t);
  const clusters: Swing[][] = [];
  for (const s of sorted) {
    const cur = clusters[clusters.length - 1];
    if (cur && s.price - cur[0].price <= 1.5 * tolAbs) cur.push(s);
    else clusters.push([s]);
  }
  // merge neighbouring clusters whose padded bands nearly touch (gap ≤ tol) while the result stays ≤ 4·tol wide
  const merged: Swing[][] = [];
  for (const c of clusters) {
    const cur = merged[merged.length - 1];
    if (cur && c[0].price - cur[cur.length - 1].price <= tolAbs && c[c.length - 1].price - cur[0].price <= 4 * tolAbs) {
      cur.push(...c);
    } else merged.push([...c]);
  }
  const pad = tolAbs * 0.25;
  const step = niceStep(price);
  const zones: PriceZone[] = merged.map((c) => {
    const prices = c.map((s) => s.price);
    const min = Math.min(...prices);
    const max = Math.max(...prices);
    const mid = (min + max) / 2;
    const last = c.reduce((a, b) => (b.i > a.i ? b : a));
    const recent = last.i >= bars - RECENT_BARS ? 1 : 0;
    const s = Math.min(c.length, 3) + recent;
    return {
      kind: mid <= price ? "support" : "resistance",
      low: roundTo(min - pad, step, Math.floor),
      high: roundTo(max + pad, step, Math.ceil),
      mid,
      touches: c.length,
      strength: s >= 4 ? 3 : s >= 3 ? 2 : 1,
      lastT: last.t,
      distancePct: (mid / price - 1) * 100,
    };
  });
  const near = (kind: PriceZone["kind"]) =>
    zones
      .filter((z) => z.kind === kind)
      .sort((a, b) => Math.abs(a.distancePct) - Math.abs(b.distancePct))
      .slice(0, ZONES_PER_SIDE);
  return [...near("support"), ...near("resistance")].sort((a, b) => Math.abs(a.distancePct) - Math.abs(b.distancePct));
}

/* ───────────────────────────── 7. liquidity ───────────────────────────── */

/**
 * Equal highs / equal lows. Same-kind swings within `liqTolFrac` form a pool when no close between them went
 * beyond the pool level. buy-side = above equal highs, sell-side = below equal lows. Swept = a later close went
 * beyond. Unswept pools first (nearest first), then swept ones (most recent first); at most 6.
 */
export function findLiquidity(points: Point[], swings: Swing[], price: number, liqTolFrac: number): LiquidityPool[] {
  const pools: Array<LiquidityPool & { lastI: number }> = [];
  for (const kind of ["high", "low"] as const) {
    const list = swings.filter((s) => s.kind === kind).sort((a, b) => a.price - b.price || a.i - b.i);
    const clusters: Swing[][] = [];
    for (const s of list) {
      const cur = clusters[clusters.length - 1];
      if (cur && s.price - cur[0].price <= liqTolFrac * cur[0].price) cur.push(s);
      else clusters.push([s]);
    }
    for (const c of clusters) {
      if (c.length < 2) continue;
      const byTime = [...c].sort((a, b) => a.i - b.i);
      const lastS = byTime[byTime.length - 1];
      const members: Swing[] = [lastS];
      let level = lastS.price;
      for (let m = byTime.length - 2; m >= 0; m--) {
        const s = byTime[m];
        const cand = kind === "high" ? Math.max(level, s.price) : Math.min(level, s.price);
        let clean = true;
        for (let j = s.i + 1; j < members[0].i; j++) {
          const v = points[j][1];
          if (kind === "high" ? v > cand : v < cand) {
            clean = false;
            break;
          }
        }
        if (!clean) break;
        members.unshift(s);
        level = cand;
      }
      if (members.length < 2) continue;
      let swept = false;
      for (let j = lastS.i + 1; j < points.length; j++) {
        const v = points[j][1];
        if (kind === "high" ? v > level : v < level) {
          swept = true;
          break;
        }
      }
      pools.push({
        kind: kind === "high" ? "buy-side" : "sell-side",
        price: level,
        ts: members.map((s) => s.t),
        swept,
        lastI: lastS.i,
      });
    }
  }
  const dist = (p: LiquidityPool) => Math.abs(p.price / price - 1);
  const open = pools.filter((p) => !p.swept).sort((a, b) => dist(a) - dist(b));
  const taken = pools.filter((p) => p.swept).sort((a, b) => b.lastI - a.lastI);
  return [...open, ...taken].slice(0, MAX_POOLS).map(({ kind, price: lvl, ts, swept }) => ({ kind, price: lvl, ts, swept }));
}

/* ───────────────────────────── 8. dealing range ───────────────────────────── */

/**
 * Range from the older of the last swing high / last swing low to the last bar (highest and lowest close in that
 * stretch, so it always contains the current price). OTE = 62–79 % retracement of the leg low→high (or high→low).
 */
export function dealingRange(points: Point[], swings: Swing[], price: number): DealingRange | null {
  let lastHigh: Swing | undefined;
  let lastLow: Swing | undefined;
  for (const s of swings) {
    if (s.kind === "high") lastHigh = s;
    else lastLow = s;
  }
  if (!lastHigh || !lastLow || !(price > 0)) return null;
  const start = Math.min(lastHigh.i, lastLow.i);
  let hiI = start;
  let loI = start;
  for (let j = start; j < points.length; j++) {
    if (points[j][1] > points[hiI][1]) hiI = j;
    if (points[j][1] < points[loI][1]) loI = j;
  }
  const high = points[hiI][1];
  const low = points[loI][1];
  const r = high - low;
  if (!(r > 0)) return null;
  const position = (price - low) / r;
  const legDirection: "up" | "down" = hiI > loI ? "up" : "down";
  const ote =
    legDirection === "up"
      ? { low: high - 0.79 * r, high: high - 0.62 * r, legDirection }
      : { low: low + 0.62 * r, high: low + 0.79 * r, legDirection };
  return {
    high,
    low,
    highT: points[hiI][0],
    lowT: points[loI][0],
    eq: low + r / 2,
    position,
    zone: position > 0.55 ? "premium" : position < 0.45 ? "discount" : "equilibrium",
    ote,
  };
}

/* ───────────────────────────── 9. bias ───────────────────────────── */

export interface BiasInput {
  meta: ChartAssetMeta;
  points: Point[];
  price: number;
  trend: Trend;
  swings: SwingPoint[];
  events: StructureEvent[];
  zones: PriceZone[];
  liquidity: LiquidityPool[];
  range: DealingRange | null;
  /** median |daily return| (fraction), fallback for volatility */
  medMove: number;
}

export function biasLabel(score: number): { side: StructureBias["side"]; label: string } {
  if (score >= 40) return { side: "up", label: "상승 우위" };
  if (score >= 15) return { side: "up", label: "약한 상승 우위" };
  if (score > -15) return { side: "neutral", label: "중립" };
  if (score > -40) return { side: "down", label: "약한 하락 우위" };
  return { side: "down", label: "하락 우위" };
}

const signOf = (f: number): BiasReason["sign"] => (f > 0.1 ? 1 : f < -0.1 ? -1 : 0);

/** Prefer the nearest zone of strength ≥ 2 on a side, else the nearest one. */
function keyZone(zones: PriceZone[], kind: PriceZone["kind"]): PriceZone | undefined {
  const side = zones.filter((z) => z.kind === kind).sort((a, b) => Math.abs(a.distancePct) - Math.abs(b.distancePct));
  return side.find((z) => z.strength >= 2) ?? side[0];
}

function structureText(dirs: { trend: Trend; high: Dir | null; low: Dir | null }): string {
  if (dirs.trend === "up") return "최근 고점·저점이 모두 높아지는 상승 구조(HH·HL)";
  if (dirs.trend === "down") return "최근 고점·저점이 모두 낮아지는 하락 구조(LH·LL)";
  if (!dirs.high || !dirs.low) return "고점·저점이 아직 뚜렷하게 만들어지지 않은 구조";
  if (dirs.high === "flat" && dirs.low === "flat") return "고점·저점이 거의 같은 높이에서 오가는 박스권 구조";
  if (dirs.high === "up" && dirs.low === "down") return "고점은 높아지고 저점은 낮아지며 폭이 넓어지는 박스권 구조";
  if (dirs.high === "down" && dirs.low === "up") return "고점은 낮아지고 저점은 높아지며 폭이 좁아지는 박스권 구조";
  const hw = { up: "높아지고", down: "낮아지고", flat: "비슷한 높이이고" }[dirs.high];
  const lw = { up: "높아지는", down: "낮아지는", flat: "비슷한 높이인" }[dirs.low];
  return `고점은 ${hw} 저점은 ${lw} 박스권 구조`;
}

function eventText(e: StructureEvent, meta: ChartAssetMeta): string {
  const what = e.direction === "up" ? `직전 고점(${fmtLevel(e.level, meta)})을 넘어서며` : `직전 저점(${fmtLevel(e.level, meta)})을 밑돌며`;
  const effect =
    e.kind === "CHoCH"
      ? `구조가 ${e.direction === "up" ? "상승" : "하락"} 쪽으로 바뀌는 신호(CHoCH)`
      : `${e.direction === "up" ? "상승" : "하락"} 구조가 이어지는 신호(BOS)`;
  return `${monthDay(e.t)} 종가가 ${what} ${effect}`;
}

/**
 * score = round(100 · Σ wᵢ·fᵢ) with BIAS_WEIGHTS:
 *  structure  f = 0.6·trend(+1 up / −1 down / 0 range) + 0.4·dir(latest event) (×0.5 when > 40 bars old)
 *  momentum   f = tanh(ret20 / (vol60 · √20))
 *  position   f = (0.5 − position) · 2   (discount favours up, premium favours down — ICT)
 *  room       f = (|d_res| − |d_sup|) / (|d_res| + |d_sup|) for the nearest strong zones; only support → +0.5, only resistance → −0.5
 *  liquidity  f = (d_sell − d_buy) / (d_sell + d_buy) for the nearest unswept pools; only buy-side → +0.6, only sell-side → −0.6
 */
export function computeBias(input: BiasInput): StructureBias {
  const { meta, points, price, trend, swings, events, zones, liquidity, range, medMove } = input;
  const reasons: BiasReason[] = [];
  let total = 0;
  const values = points.map((p) => p[1]);

  // structure
  const tScore = trend === "up" ? 1 : trend === "down" ? -1 : 0;
  const dirs = structureDirs(swings, zoneTolerance(medMove), price);
  reasons.push({ text: structureText({ ...dirs, trend }), sign: tScore as BiasReason["sign"] });
  const ev = events[events.length - 1];
  let evScore = 0;
  if (ev) {
    const barsSince = points.filter((p) => p[0] > ev.t).length;
    evScore = (ev.direction === "up" ? 1 : -1) * (barsSince <= EVENT_FRESH_BARS ? 1 : 0.5);
    reasons.push({ text: eventText(ev, meta), sign: ev.direction === "up" ? 1 : -1 });
  }
  total += BIAS_WEIGHTS.structure * clamp(0.6 * tScore + 0.4 * evScore, -1, 1);

  // momentum
  const ret20 = pctReturn(values, 20);
  if (ret20 !== undefined && isNum(ret20)) {
    const vol = Math.max(dailyVol(values, 60) ?? medMove * 1.25, 1e-4);
    const f = Math.tanh(ret20 / 100 / (vol * Math.sqrt(20)));
    total += BIAS_WEIGHTS.momentum * f;
    const period = CRYPTO_IDS.has(meta.id) ? "20일" : "20거래일";
    const word = Math.abs(ret20) < 0.05 ? "거의 제자리" : ret20 > 0 ? "오름세" : "내림세";
    reasons.push({ text: `최근 ${period} ${fmtPct(ret20, 1)} — ${word}`, sign: signOf(f) });
  }

  // position in the dealing range
  if (range) {
    const f = clamp((0.5 - range.position) * 2, -1, 1);
    total += BIAS_WEIGHTS.position * f;
    const pct = Math.round(clamp(range.position, 0, 1) * 100);
    const band = fmtBand(range.low, range.high, meta);
    const text =
      range.zone === "premium"
        ? `가격이 최근 거래 범위(${band})의 ${pct}% 위치 — 프리미엄(상단) 구간`
        : range.zone === "discount"
          ? `가격이 최근 거래 범위(${band})의 ${pct}% 위치 — 디스카운트(하단) 구간`
          : `가격이 최근 거래 범위(${band})의 중간(${pct}%) — 균형 구간`;
    reasons.push({ text, sign: signOf(f) });
  }

  // room to the nearest strong zones
  const sup = keyZone(zones, "support");
  const res = keyZone(zones, "resistance");
  if (sup || res) {
    let f: number;
    let text: string;
    const supT = sup ? `지지 구간 ${fmtBand(sup.low, sup.high, meta)}까지 ${fmtPct(sup.distancePct, 1)}` : "";
    const resT = res ? `저항 구간 ${fmtBand(res.low, res.high, meta)}까지 ${fmtPct(res.distancePct, 1)}` : "";
    if (sup && res) {
      const dS = Math.abs(sup.distancePct);
      const dR = Math.abs(res.distancePct);
      f = dS + dR > 0 ? (dR - dS) / (dR + dS) : 0;
      const tail = f > 0.1 ? "아래 지지가 더 가까움" : f < -0.1 ? "위 저항이 더 가까움" : "위아래 거리가 비슷함";
      text = `${supT}, ${resT} — ${tail}`;
    } else if (sup) {
      f = 0.5;
      text = `${supT}, 위쪽으로는 분석 기간 안에 가격이 멈췄던 구간이 없음`;
    } else {
      f = -0.5;
      text = `${resT}, 아래쪽으로는 분석 기간 안에 가격이 멈췄던 구간이 없음`;
    }
    total += BIAS_WEIGHTS.room * f;
    reasons.push({ text, sign: signOf(f) });
  }

  // unswept liquidity within reach (≤ 20 typical daily moves, at least 3 %)
  const reach = clamp(20 * medMove, 0.03, 0.15);
  const inReach = (p: LiquidityPool) => !p.swept && Math.abs(p.price / price - 1) <= reach;
  const buy = liquidity.filter((p) => p.kind === "buy-side" && p.price > price && inReach(p)).sort((a, b) => a.price - b.price)[0];
  const sell = liquidity.filter((p) => p.kind === "sell-side" && p.price < price && inReach(p)).sort((a, b) => b.price - a.price)[0];
  if (buy || sell) {
    let f: number;
    if (buy && sell) {
      const dB = buy.price / price - 1;
      const dS = 1 - sell.price / price;
      f = dB + dS > 0 ? (dS - dB) / (dB + dS) : 0;
    } else f = buy ? 0.6 : -0.6;
    total += BIAS_WEIGHTS.liquidity * f;
    if (buy) reasons.push({ text: `위쪽 ${fmtLevel(buy.price, meta)} 부근에서 고점이 ${buy.ts.length}번 같은 높이로 멈춤 — 아직 넘지 않은 자리`, sign: 1 });
    if (sell) reasons.push({ text: `아래쪽 ${fmtLevel(sell.price, meta)} 부근에서 저점이 ${sell.ts.length}번 같은 높이로 멈춤 — 아직 깨지지 않은 자리`, sign: -1 });
  }

  const score = Math.round(clamp(total * 100, -100, 100)) || 0;
  return { score, ...biasLabel(score), reasons };
}

/* ───────────────────────────── 10. text ───────────────────────────── */

export interface TextInput {
  meta: ChartAssetMeta;
  points: Point[];
  price: number;
  asOf: number;
  trend: Trend;
  swings: SwingPoint[];
  events: StructureEvent[];
  zones: PriceZone[];
  range: DealingRange | null;
  bias: StructureBias;
}

function sideZones(zones: PriceZone[], kind: PriceZone["kind"]): PriceZone[] {
  return zones.filter((z) => z.kind === kind).sort((a, b) => Math.abs(a.distancePct) - Math.abs(b.distancePct));
}

function lastOf(swings: SwingPoint[], kind: SwingPoint["kind"]): SwingPoint | undefined {
  for (let i = swings.length - 1; i >= 0; i--) if (swings[i].kind === kind) return swings[i];
  return undefined;
}

/** Conditional, descriptive "what would change the structure" sentences (no targets, no advice). */
export function buildScenarios(input: TextInput): { up: string; down: string } {
  const { meta, price, trend, swings, zones, range, points } = input;
  const [r1, r2] = sideZones(zones, "resistance");
  const [s1, s2] = sideZones(zones, "support");
  const lastHigh = lastOf(swings, "high");
  const lastLow = lastOf(swings, "low");
  const values = points.map((p) => p[1]);
  const hiRef = range?.high ?? (values.length ? Math.max(...values) : price);
  const loRef = range?.low ?? (values.length ? Math.min(...values) : price);

  let up: string;
  if (r1) {
    const breaksHigh = Boolean(lastHigh && lastHigh.price > price && lastHigh.price <= r1.high);
    const effect = breaksHigh
      ? trend === "up"
        ? "상승 구조가 이어지는 것(BOS)으로 봅니다."
        : trend === "down"
          ? "구조가 상승 쪽으로 바뀌는 신호(CHoCH)로 봅니다."
          : "박스권 위쪽으로 벗어나 상승 구조가 만들어지는 것으로 봅니다."
      : trend === "up"
        ? "상승 흐름에 힘이 더해지는 것으로 봅니다."
        : trend === "down"
          ? "하락 흐름이 약해지는 것으로 봅니다."
          : "박스권 안에서 위쪽으로 힘이 실리는 것으로 봅니다.";
    const next = r2
      ? ` 그 위로 과거 가격이 멈췄던 구간은 ${fmtBand(r2.low, r2.high, meta)}입니다.`
      : " 그 위로는 분석 기간 안에 가격이 멈췄던 구간이 없습니다.";
    up = `종가가 저항 구간 ${fmtBand(r1.low, r1.high, meta)} 위로 올라서면 ${effect}${next}`;
  } else {
    up = `현재 가격이 분석 기간의 고점권이라 위쪽에 과거 가격이 멈췄던 구간이 없습니다. 종가가 최근 고점 ${fmtLevel(hiRef, meta)} 위에서 유지되는지가 ${trend === "up" ? "상승 구조가 이어지는지" : "흐름이 위로 바뀌는지"}를 가늠하는 기준입니다.`;
  }

  let down: string;
  if (s1) {
    const breaksLow = Boolean(lastLow && lastLow.price < price && lastLow.price >= s1.low);
    const effect = breaksLow
      ? trend === "down"
        ? "하락 구조가 이어지는 것(BOS)으로 봅니다."
        : trend === "up"
          ? "구조가 하락 쪽으로 바뀌는 신호(CHoCH)로 봅니다."
          : "박스권 아래쪽으로 벗어나 하락 구조가 만들어지는 것으로 봅니다."
      : trend === "down"
        ? "하락 흐름에 힘이 더해지는 것으로 봅니다."
        : trend === "up"
          ? "상승 흐름이 약해지는 것으로 봅니다."
          : "박스권 안에서 아래쪽으로 힘이 실리는 것으로 봅니다.";
    const next = s2
      ? ` 그 아래로 과거 가격이 멈췄던 구간은 ${fmtBand(s2.low, s2.high, meta)}입니다.`
      : " 그 아래로는 분석 기간 안에 가격이 멈췄던 구간이 없습니다.";
    down = `종가가 지지 구간 ${fmtBand(s1.low, s1.high, meta)} 아래로 마감하면 ${effect}${next}`;
  } else {
    down = `현재 가격이 분석 기간의 저점권이라 아래쪽에 과거 가격이 멈췄던 구간이 없습니다. 종가가 최근 저점 ${fmtLevel(loRef, meta)} 아래로 내려가는지가 ${trend === "down" ? "하락 구조가 이어지는지" : "흐름이 아래로 바뀌는지"}를 가늠하는 기준입니다.`;
  }
  return { up, down };
}

const TREND_PHRASE: Record<Trend, string> = {
  up: "고점과 저점이 함께 높아지는 상승 구조",
  down: "고점과 저점이 함께 낮아지는 하락 구조",
  range: "고점·저점의 방향이 뚜렷하지 않은 박스권 구조",
};

/** 3 plain-Korean lines: date + structure + score / position + nearest zones / what would change it + disclaimer. */
export function buildSummary(input: TextInput): [string, string, string] {
  const { meta, price, asOf, trend, events, zones, range, bias, points } = input;
  const line1 = `${monthDay(asOf)} 기준 ${topic(meta.name)} ${TREND_PHRASE[trend]}이고, 종합 점수는 ${signed(bias.score)}점(${bias.label})입니다.`;

  const s1 = sideZones(zones, "support")[0];
  const r1 = sideZones(zones, "resistance")[0];
  const supT = s1 ? `가까운 지지 구간은 ${fmtBand(s1.low, s1.high, meta)}(${fmtPct(s1.distancePct, 1)})` : "";
  const resT = r1 ? `${s1 ? "" : "가까운 "}저항 구간은 ${fmtBand(r1.low, r1.high, meta)}(${fmtPct(r1.distancePct, 1)})` : "";
  const zonesT =
    s1 && r1
      ? `${supT}, ${resT}입니다.`
      : s1
        ? `${supT}이고, 위쪽에는 과거 가격이 멈췄던 구간이 없습니다.`
        : r1
          ? `${resT}이고, 아래쪽에는 과거 가격이 멈췄던 구간이 없습니다.`
          : "가까운 지지·저항 구간은 뚜렷하지 않습니다.";
  const zoneKo = range ? (range.zone === "premium" ? "프리미엄(상단) 구간" : range.zone === "discount" ? "디스카운트(하단) 구간" : "균형 구간") : "";
  const line2 = range
    ? `현재 가격(${fmtLevel(price, meta)})은 최근 거래 범위의 ${Math.round(clamp(range.position, 0, 1) * 100)}% 위치인 ${zoneKo}이며, ${zonesT}`
    : `현재 가격은 ${fmtLevel(price, meta)}이며, ${zonesT}`;

  const ev = events[events.length - 1];
  const recentChoch = ev && ev.kind === "CHoCH" && points.filter((p) => p[0] > ev.t).length <= 30;
  const lead = recentChoch ? `${monthDay(ev.t)} 종가로 구조가 ${ev.direction === "up" ? "상승" : "하락"} 쪽으로 바뀌는 신호(CHoCH)가 나왔고, ` : "";
  const upKey = r1 ? fmtEdge(r1.high, meta) : range ? `최근 고점 ${fmtLevel(range.high, meta)}` : "";
  const downKey = s1 ? fmtEdge(s1.low, meta) : range ? `최근 저점 ${fmtLevel(range.low, meta)}` : "";
  const keys =
    upKey && downKey
      ? `종가 기준 위쪽 ${upKey} 돌파, 아래쪽 ${downKey} 이탈 여부가 다음 구조 변화의 기준입니다.`
      : upKey
        ? `종가 기준 위쪽 ${upKey} 돌파 여부가 다음 구조 변화의 기준입니다.`
        : downKey
          ? `종가 기준 아래쪽 ${downKey} 이탈 여부가 다음 구조 변화의 기준입니다.`
          : "뚜렷한 고점·저점이 없어 구조 변화의 기준을 아직 정하기 어렵습니다.";
  const line3 = `${lead}${keys} 과거 가격 패턴의 구조 진단이며 매매 권유가 아닙니다.`;
  return [line1, line2, line3];
}

/* ───────────────────────────── entry point ───────────────────────────── */

function insufficientAnalysis(meta: ChartAssetMeta, pts: Point[]): ChartAnalysis {
  const last = pts[pts.length - 1];
  const prev = pts[pts.length - 2];
  const first = last
    ? `${monthDay(last[0])} 기준 ${topic(meta.name)} 구조를 진단할 만큼 가격 이력이 충분하지 않습니다.`
    : `${topic(meta.name)} 지금은 구조를 진단할 가격 이력을 불러오지 못했습니다.`;
  return {
    meta,
    asOf: last ? last[0] : 0,
    points: pts,
    price: last ? last[1] : 0,
    changePct: last && prev ? (last[1] / prev[1] - 1) * 100 : null,
    swings: [],
    trend: "range",
    events: [],
    zones: [],
    liquidity: [],
    range: null,
    bias: { score: 0, side: "neutral", label: "중립", reasons: [] },
    scenarios: {
      up: "가격 이력이 부족해 위쪽 기준 구간을 정하지 않았습니다.",
      down: "가격 이력이 부족해 아래쪽 기준 구간을 정하지 않았습니다.",
    },
    summary: [first, `일별 종가가 ${MIN_BARS}개 이상 모이면 지지·저항 구간과 구조 분석을 보여 드립니다.`, "과거 가격 패턴의 구조 진단이며 매매 권유가 아닙니다."],
    insufficient: true,
  };
}

/** Full analysis of daily closes (oldest first). Never throws; < 40 clean bars → `insufficient: true`. */
export function analyzeChart(points: Point[], meta: ChartAssetMeta): ChartAnalysis {
  const pts = cleanPoints(points).slice(-WINDOW);
  if (pts.length < MIN_BARS) return insufficientAnalysis(meta, pts);

  const values = pts.map((p) => p[1]);
  const [asOf, price] = pts[pts.length - 1];
  const prev = values[values.length - 2];
  const medMove = medianAbsMove(values);
  const tolFrac = zoneTolerance(medMove);
  const k = pivotSpan(pts.length, medMove);

  const swings = labelSwings(findSwings(pts, k));
  const trend = trendOf(swings, tolFrac, price);
  const { events } = detectStructure(pts, swings, k);
  const recentEvents = events.slice(-MAX_EVENTS);
  const zones = buildZones(swings, price, tolFrac, pts.length);
  const liquidity = findLiquidity(pts, swings, price, liquidityTolerance(medMove));
  const range = dealingRange(pts, swings, price);
  const publicSwings: SwingPoint[] = swings.map(({ t, price: p, kind, label }) => (label ? { t, price: p, kind, label } : { t, price: p, kind }));

  const bias = computeBias({ meta, points: pts, price, trend, swings: publicSwings, events: recentEvents, zones, liquidity, range, medMove });
  const textIn: TextInput = { meta, points: pts, price, asOf, trend, swings: publicSwings, events: recentEvents, zones, range, bias };

  return {
    meta,
    asOf,
    points: pts,
    price,
    changePct: prev > 0 ? (price / prev - 1) * 100 : null,
    swings: publicSwings,
    trend,
    events: recentEvents,
    zones,
    liquidity,
    range,
    bias,
    scenarios: buildScenarios(textIn),
    summary: buildSummary(textIn),
  };
}
