/**
 * Symbol groups and snapshot keys shared by the cached getters (Next runtime) and
 * scripts/build-snapshot.ts (plain Node). No Next.js imports here.
 */
import { CURRENCIES, INDICES, KR_STOCKS, LONG_HISTORY, MACRO, WORLD_EXTRAS } from "./universe";

/** Everything priced off one 1-year spark request group (macro, indices, FX, world extras). */
export const CORE_SYMBOLS: string[] = Array.from(
  new Set([
    ...MACRO.map((m) => m.symbol),
    ...INDICES.map((i) => i.symbol),
    ...CURRENCIES.flatMap((c) => [c.yahooCross, c.yahooPerUsd].filter((s): s is string => Boolean(s))),
    ...WORLD_EXTRAS.flatMap((w) => [w.symbol, w.fxPerUsd].filter((s): s is string => Boolean(s))),
  ]),
);

export const KR_SYMBOLS: string[] = KR_STOCKS.map((s) => s.symbol);

export const LONG_SYMBOLS: string[] = Object.values(LONG_HISTORY).map((l) => l.symbol);

export const SCREENERS = ["largest_market_cap", "day_gainers", "day_losers", "most_actives"] as const;

export const KEYS = {
  cgMarkets: "cg:markets",
  cgTrending: "cg:trending",
  cgGlobal: "cg:global",
  upbitMarkets: "upbit:markets",
  upbitTickers: "upbit:tickers",
  upbitCandles: (market: string) => `upbit:candles:${market}`,
  fng: "fng",
  erUsd: "er:usd",
  spot: (sym: "XAU" | "XAG") => `spot:${sym}`,
  sparkCore: "yahoo:spark:core:1y",
  sparkKr: "yahoo:spark:kr:3mo",
  sparkLong: "yahoo:spark:long:10y",
  screener: (id: string) => `yahoo:screener:${id}`,
} as const;

/** Display names for status lines */
export function sourceLabel(key: string): string {
  if (key.startsWith("cg:")) return "CoinGecko";
  if (key.startsWith("upbit:")) return "업비트";
  if (key.startsWith("yahoo:")) return "Yahoo Finance";
  if (key === "fng") return "Alternative.me";
  if (key.startsWith("er:")) return "ExchangeRate-API";
  if (key.startsWith("spot:")) return "gold-api.com";
  return key;
}
