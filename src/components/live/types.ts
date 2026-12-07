/**
 * Wire format of GET /api/quotes (compact on purpose — every open tab polls it once a minute).
 * Plain JSON, shared by the route (server), the live provider (client) and the alert engine (pure).
 *
 * Quote keys follow the watchlist id convention (src/components/retention/watchlistStore.ts):
 *   fx:usd · fx:jpy (100엔) · gold (금 1돈, KRW) · gold:intl (국제 금, USD/oz)
 *   coin:<coingecko id> (업비트 원화, `u` = USD) · index:kospi|kosdaq|spx|nasdaq · fng (공포탐욕) · kimchi:btc (%)
 */
import type { ChartAssetId } from "@/lib/analysis/chart/contracts";

export const QUOTES_VERSION = 1;

/** "%": value is a percentage (김프) · "pt": index points / plain number · "" : unitless (공포탐욕 0–100) */
export type LiveCurrency = "KRW" | "USD" | "pt" | "%" | "";

export interface LiveQuote {
  /** Korean display name, e.g. "비트코인" */
  n: string;
  /** current price / value */
  p: number;
  /** daily (24h for coins) change % */
  c?: number;
  cur: LiveCurrency;
  /** USD price (coins) */
  u?: number;
  /** kimchi premium % (coins listed on Upbit) */
  k?: number;
  /** label for a value (공포탐욕 "공포" …) */
  l?: string;
  /** price suffix, e.g. "/돈", "(100엔)" */
  sfx?: string;
  /** internal page for this asset */
  href: string;
}

/** Chart-analysis snapshot per asset id (core assets + top coins; daily-close structure + the live price in zone units). */
export interface LiveTa {
  n: string;
  /** bias label, e.g. "약한 상승 우위" */
  b: string;
  /** bias score −100…100 */
  s: number;
  side: "up" | "down" | "neutral";
  /** live price in zone units (null when unknown) */
  px: number | null;
  /** zone currency */
  cur: "KRW" | "USD" | "";
  /** digits used for levels */
  d: number;
  /** nearest support band [low, high] */
  sup?: [number, number];
  /** nearest resistance band [low, high] */
  res?: [number, number];
}

/** Page of a chart-analysis asset (not sent over the wire to keep the payload small). */
export function taHref(id: string): string {
  return `/analysis/${encodeURIComponent(id)}`;
}

export interface QuotesPayload {
  v: number;
  /** unix seconds of the most recent data in the payload (data time, not server time) */
  asOf: number;
  /** true when any part fell back to the bundled snapshot */
  stale: boolean;
  q: Record<string, LiveQuote>;
  ta: Partial<Record<ChartAssetId, LiveTa>>;
}

/** Keys shown in the global ticker bar, in order. */
export const TICKER_KEYS: ReadonlyArray<{ key: string; label: string }> = [
  { key: "fx:usd", label: "원/달러" },
  { key: "gold", label: "금 1돈" },
  { key: "coin:bitcoin", label: "BTC" },
  { key: "index:kospi", label: "코스피" },
  { key: "fng", label: "공포탐욕" },
];
