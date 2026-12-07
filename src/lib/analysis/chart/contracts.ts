/**
 * Contract for the "차트 분석" feature (support/resistance + ICT-style market structure).
 *
 * Produced by the pure engine `analyzeChart()` in src/lib/analysis/chart/engine.ts (server side, cached),
 * consumed by the animated client component <ChartAnalysisShow /> in src/components/analysis/.
 * Everything here is plain JSON-serializable data (it crosses the Server → Client boundary).
 *
 * Input data are DAILY CLOSES only (Point = [unixSeconds, close]); there are no highs/lows/opens,
 * so every ICT concept is the close-based approximation described on each field. The UI must say so.
 *
 * Compliance: this is a descriptive "구조 진단", never a buy/sell recommendation or a target price.
 * Zones are areas where price turned in the PAST; the bias is a summary of the current structure.
 */
import type { Point } from "@/lib/types";

/** The 9 hand-configured assets (indices, FX, gold, BTC/ETH/XRP). Their ids and URLs never change. */
export const CORE_CHART_ASSET_IDS = ["bitcoin", "ethereum", "ripple", "gold", "usdkrw", "kospi", "kosdaq", "spx", "nasdaq"] as const;
export type CoreChartAssetId = (typeof CORE_CHART_ASSET_IDS)[number];

/**
 * Slug used in /analysis/[asset]: one of CORE_CHART_ASSET_IDS or a CoinGecko coin id (same slug as /crypto/[id]).
 * A plain string at the type level — validate with `isChartAssetSlug()` (shape) and the loader's
 * `isChartAssetId()` (membership in the current asset list).
 */
export type ChartAssetId = string;

const SLUG_RE = /^[a-z0-9]+(?:[-.][a-z0-9]+)*$/;

/** Shape check for an asset slug (lower-case CoinGecko-style id, ≤ 64 chars). Pure; does not check membership. */
export function isChartAssetSlug(id: unknown): id is ChartAssetId {
  return typeof id === "string" && id.length > 0 && id.length <= 64 && SLUG_RE.test(id);
}

export function isCoreChartAssetId(id: string): id is CoreChartAssetId {
  return (CORE_CHART_ASSET_IDS as readonly string[]).includes(id);
}

export interface ChartAssetMeta {
  id: ChartAssetId;
  /** Korean display name, e.g. "비트코인" */
  name: string;
  /** e.g. "BTC/USD", "원/달러", "코스피 지수" */
  pairLabel: string;
  /** "USD" | "KRW" | "" (index points) — drives number formatting */
  currency: "USD" | "KRW" | "";
  /** digits for price labels on the chart (0 for KRW coins & indices with big values, 2 for FX…) */
  digits: number;
  /** Related market page, e.g. "/bitcoin", "/gold", "/exchange", "/stocks", "/crypto/solana" */
  marketHref: string;
  /** "core" = the 9 configured assets, "coin" = Upbit-listed top coins added from the market-cap list. Default "core". */
  group?: "core" | "coin";
  /** Ticker for coins, e.g. "SOL" (keywords, titles). */
  symbol?: string;
}

/** A confirmed swing point (fractal pivot on closes: higher/lower than `k` bars on each side). */
export interface SwingPoint {
  t: number;
  price: number;
  kind: "high" | "low";
  /** Structure label relative to the previous swing of the same kind. */
  label?: "HH" | "LH" | "HL" | "LL";
}

/** Break of structure (trend continuation) or change of character (first break against the trend). */
export interface StructureEvent {
  kind: "BOS" | "CHoCH";
  direction: "up" | "down";
  /** time of the close that broke the level */
  t: number;
  /** the swing level that was broken */
  level: number;
  /** time of the swing that defined `level` (to draw a horizontal line from swingT to t) */
  swingT: number;
}

export interface PriceZone {
  kind: "support" | "resistance";
  low: number;
  high: number;
  mid: number;
  /** how many swing points fell in this zone */
  touches: number;
  /** 1 (weak) … 3 (strong): from touches and recency */
  strength: 1 | 2 | 3;
  /** time of the most recent touch */
  lastT: number;
  /** signed % distance from current price to `mid` ((mid / price) - 1) * 100 */
  distancePct: number;
}

/** Equal highs / equal lows (within tolerance) = resting liquidity in ICT terms. */
export interface LiquidityPool {
  kind: "buy-side" | "sell-side"; // buy-side = above equal highs, sell-side = below equal lows
  price: number;
  /** times of the swings that form the pool (≥ 2) */
  ts: number[];
  /** already taken (price traded through it after formation) */
  swept: boolean;
}

/** Dealing range = last significant swing high/low that contains the current price. */
export interface DealingRange {
  high: number;
  low: number;
  highT: number;
  lowT: number;
  /** 50% equilibrium */
  eq: number;
  /** 0 = at range low, 1 = at range high (can be <0 or >1 if price left the range) */
  position: number;
  zone: "premium" | "discount" | "equilibrium";
  /** ICT optimal trade entry retracement band (62%–79%) of the most recent leg, as price bounds */
  ote: { low: number; high: number; legDirection: "up" | "down" } | null;
}

export interface BiasReason {
  text: string;
  /** +1 supports the up side, -1 the down side, 0 neutral context */
  sign: 1 | -1 | 0;
}

export interface StructureBias {
  /** -100 … 100 */
  score: number;
  side: "up" | "down" | "neutral";
  /** "상승 우위" | "약한 상승 우위" | "중립" | "약한 하락 우위" | "하락 우위" */
  label: string;
  reasons: BiasReason[];
}

export interface ChartAnalysis {
  meta: ChartAssetMeta;
  /** data time (unix seconds) of the last point — use for "기준 시각", never Date.now() */
  asOf: number;
  /** window actually analysed, daily closes oldest first (typically the last 120–260 bars) */
  points: Point[];
  price: number;
  /** change of the last bar vs the previous bar, % */
  changePct: number | null;
  swings: SwingPoint[];
  trend: "up" | "down" | "range";
  /** most recent BOS/CHoCH (may be null) and a few earlier ones for drawing */
  events: StructureEvent[];
  /** nearest zones, sorted by |distancePct|, at most 3 support + 3 resistance */
  zones: PriceZone[];
  liquidity: LiquidityPool[];
  range: DealingRange | null;
  bias: StructureBias;
  /** conditional, descriptive sentences ("종가가 X 위로 올라서면 …", "X 아래로 내려가면 …"); no targets */
  scenarios: { up: string; down: string };
  /** 3-line plain-Korean summary, first line starts with the date ("12월 7일 기준 …") */
  summary: [string, string, string];
  /** set when there is not enough data; the UI then shows a friendly fallback */
  insufficient?: boolean;
}
