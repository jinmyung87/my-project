/**
 * Server data loader for "차트 분석": picks the daily-close series of each asset from the existing cached getters
 * and runs the pure engine. `'use cache'` + cacheLife("hours") — the analysis is based on daily closes.
 * Never throws: missing data → null.
 *
 * Assets = the 9 configured CHART_ASSETS (ids/URLs fixed) + the top ~20 Upbit-listed, non-stable coins by market
 * cap (CoinGecko ids, same slugs as /crypto/[id]). Coin candles come from getCoinDetail(), the same cached entry
 * /crypto/[id] already uses, so no extra Upbit requests are made (429-safe at build time).
 */
import type { MetadataRoute } from "next";
import { cacheLife } from "next/cache";
import { analyzeChart } from "../analysis/chart/engine";
import { isChartAssetSlug, isCoreChartAssetId, type ChartAnalysis, type ChartAssetId, type ChartAssetMeta, type CoreChartAssetId } from "../analysis/chart/contracts";
import { absoluteUrl } from "../seo";
import type { Coin, LongHistoryKey, Point } from "../types";
import { getCoinDetail, getCryptoData, getLongHistory, getStockData } from "./market";
import { COIN_NAME_KO } from "./universe";

/** The 9 configured ("주요 자산") assets, in display order. */
export const CHART_ASSETS: ChartAssetMeta[] = [
  { id: "bitcoin", name: "비트코인", pairLabel: "BTC/USD", currency: "USD", digits: 0, marketHref: "/bitcoin", group: "core", symbol: "BTC" },
  { id: "ethereum", name: "이더리움", pairLabel: "ETH/KRW (업비트)", currency: "KRW", digits: 0, marketHref: "/crypto/ethereum", group: "core", symbol: "ETH" },
  { id: "ripple", name: "리플", pairLabel: "XRP/KRW (업비트)", currency: "KRW", digits: 0, marketHref: "/crypto/ripple", group: "core", symbol: "XRP" },
  { id: "gold", name: "국제 금", pairLabel: "금 선물 (달러/온스)", currency: "USD", digits: 1, marketHref: "/gold", group: "core" },
  { id: "usdkrw", name: "원/달러 환율", pairLabel: "원/달러", currency: "KRW", digits: 2, marketHref: "/exchange", group: "core" },
  { id: "kospi", name: "코스피", pairLabel: "코스피 지수", currency: "", digits: 2, marketHref: "/stocks", group: "core" },
  { id: "kosdaq", name: "코스닥", pairLabel: "코스닥 지수", currency: "", digits: 2, marketHref: "/stocks", group: "core" },
  { id: "spx", name: "S&P 500", pairLabel: "S&P 500 지수", currency: "", digits: 2, marketHref: "/stocks", group: "core" },
  { id: "nasdaq", name: "나스닥", pairLabel: "나스닥 종합지수", currency: "", digits: 0, marketHref: "/stocks", group: "core" },
];

const CORE_META = new Map<string, ChartAssetMeta>(CHART_ASSETS.map((m) => [m.id, m]));

/** How many coins the "코인 TOP 20" group holds. */
export const TOP_COIN_COUNT = 20;

/**
 * Offline / API-failure fallback for the coin group: Upbit KRW-listed, non-stable coins in rough market-cap order
 * (CoinGecko id + ticker). Used only when the live market-cap list is unavailable.
 */
export const FALLBACK_TOP_COINS: ReadonlyArray<{ id: string; symbol: string }> = [
  { id: "solana", symbol: "SOL" },
  { id: "dogecoin", symbol: "DOGE" },
  { id: "cardano", symbol: "ADA" },
  { id: "tron", symbol: "TRX" },
  { id: "chainlink", symbol: "LINK" },
  { id: "stellar", symbol: "XLM" },
  { id: "sui", symbol: "SUI" },
  { id: "avalanche-2", symbol: "AVAX" },
  { id: "hedera-hashgraph", symbol: "HBAR" },
  { id: "bitcoin-cash", symbol: "BCH" },
  { id: "shiba-inu", symbol: "SHIB" },
  { id: "polkadot", symbol: "DOT" },
  { id: "pepe", symbol: "PEPE" },
  { id: "uniswap", symbol: "UNI" },
  { id: "near", symbol: "NEAR" },
  { id: "ethereum-classic", symbol: "ETC" },
  { id: "aptos", symbol: "APT" },
  { id: "aave", symbol: "AAVE" },
  { id: "polygon-ecosystem-token", symbol: "POL" },
  { id: "arbitrum", symbol: "ARB" },
];

/** Commodity-backed tokens track gold, not a coin chart — keep them out of the coin group (gold has its own page). */
const EXCLUDED_SYMBOLS = new Set(["XAUT", "PAXG"]);

/** Price-label digits for a KRW coin price: 4 significant digits, at least 0 (95,000,000 → 0; 245 → 1; 0.0123 → 5). */
export function coinDigits(price: number | null | undefined): number {
  if (!price || !Number.isFinite(price) || price <= 0) return 2;
  if (price >= 1000) return 0;
  return Math.min(8, Math.max(0, 3 - Math.floor(Math.log10(price))));
}

export function coinMeta(id: string, symbol: string, nameKo?: string, price?: number): ChartAssetMeta {
  const sym = symbol.toUpperCase();
  return {
    id,
    name: COIN_NAME_KO[sym] ?? nameKo ?? sym,
    pairLabel: `${sym}/KRW (업비트)`,
    currency: "KRW",
    digits: coinDigits(price),
    marketHref: `/crypto/${id}`,
    group: "coin",
    symbol: sym,
  };
}

/**
 * Pure: top `n` Upbit-KRW-listed, non-stable coins by market-cap rank, excluding the core ids.
 * Falls back to FALLBACK_TOP_COINS when the live list yields fewer than 5 coins (offline / API failure).
 */
export function selectTopCoins(coins: Coin[] | null | undefined, n = TOP_COIN_COUNT): ChartAssetMeta[] {
  const seen = new Set<string>();
  const live = [...(coins ?? [])]
    .filter((c) => c.upbitKrw && c.upbitKrw > 0 && !c.isStable && !EXCLUDED_SYMBOLS.has(c.symbol) && !isCoreChartAssetId(c.id) && isChartAssetSlug(c.id))
    .sort((a, b) => a.rank - b.rank)
    .filter((c) => (seen.has(c.id) ? false : (seen.add(c.id), true)))
    .slice(0, n)
    .map((c) => coinMeta(c.id, c.symbol, c.nameKo, c.upbitKrw));
  if (live.length >= 5) return live;
  return FALLBACK_TOP_COINS.slice(0, n).map((c) => coinMeta(c.id, c.symbol));
}

/** Core 9 + the coin group, in display order. Cached; never throws (offline → static fallback coins). */
export async function getChartAssets(): Promise<ChartAssetMeta[]> {
  "use cache";
  cacheLife("hours");
  let coins: Coin[] | null = null;
  try {
    coins = (await getCryptoData())?.coins ?? null;
  } catch {
    coins = null;
  }
  return [...CHART_ASSETS, ...selectTopCoins(coins)];
}

/** Ids for generateStaticParams (core + coins). */
export async function getChartAssetIds(): Promise<ChartAssetId[]> {
  return (await getChartAssets()).map((m) => m.id);
}

/** Membership check: a well-formed slug that is in the current asset list. */
export async function isChartAssetId(id: string): Promise<boolean> {
  if (!isChartAssetSlug(id)) return false;
  if (isCoreChartAssetId(id)) return true;
  return (await getChartAssets()).some((m) => m.id === id);
}

/** Sync meta lookup for the 9 core assets only (null for coins / unknown ids). */
export function chartAssetMeta(id: string): ChartAssetMeta | null {
  return CORE_META.get(id) ?? null;
}

/** Meta for any asset id (core or coin); null when unknown or malformed. */
export async function resolveChartAsset(id: string): Promise<ChartAssetMeta | null> {
  if (!isChartAssetSlug(id)) return null;
  const core = CORE_META.get(id);
  if (core) return core;
  return (await getChartAssets()).find((m) => m.id === id) ?? null;
}

/** Asset ids → long-history keys (10y Yahoo daily closes). */
const LONG_KEY: Partial<Record<CoreChartAssetId, LongHistoryKey>> = {
  bitcoin: "btc",
  gold: "gold",
  usdkrw: "usdkrw",
  kospi: "kospi",
  spx: "spx",
};

/** Asset ids → StockData.indices keys (1y Yahoo daily closes). */
const INDEX_KEY: Partial<Record<CoreChartAssetId, string>> = { kosdaq: "kosdaq", nasdaq: "nasdaq" };

async function seriesOf(meta: ChartAssetMeta): Promise<Point[] | null> {
  const id = meta.id;
  if (isCoreChartAssetId(id)) {
    const longKey = LONG_KEY[id];
    if (longKey) return (await getLongHistory(longKey))?.points ?? null;
    const indexKey = INDEX_KEY[id];
    if (indexKey) return (await getStockData())?.indices.find((q) => q.key === indexKey)?.history ?? null;
  }
  // ethereum, ripple and every coin-group asset: Upbit KRW daily closes, shared with /crypto/[id].
  if (id === "ethereum" || id === "ripple" || meta.group === "coin") return (await getCoinDetail(id))?.krwHistory ?? null;
  return null;
}

/** Coins: derive label digits from the analysed series itself (stable for a given data set). */
function withDigits(meta: ChartAssetMeta, points: Point[]): ChartAssetMeta {
  if (meta.group !== "coin") return meta;
  return { ...meta, digits: coinDigits(points[points.length - 1]?.[1]) };
}

async function analyse(id: string, dropLast: boolean): Promise<ChartAnalysis | null> {
  const meta = await resolveChartAsset(id);
  if (!meta) return null;
  try {
    const points = await seriesOf(meta);
    if (!points || points.length < (dropLast ? 2 : 1)) return null;
    const used = dropLast ? points.slice(0, -1) : points;
    return analyzeChart(used, withDigits(meta, points));
  } catch (e) {
    console.warn(`[chart-analysis] ${dropLast ? "previous " : ""}${id}: ${e instanceof Error ? e.message : String(e)}`);
    return null;
  }
}

/** A missing/short series is usually a transient rate limit (Upbit 429 at build): retry within minutes, not hours. */
function isGood(a: ChartAnalysis | null): boolean {
  return Boolean(a && !a.insufficient);
}

export async function getChartAnalysis(id: string): Promise<ChartAnalysis | null> {
  "use cache";
  const a = await analyse(id, false);
  if (isGood(a)) cacheLife("hours");
  else cacheLife("minutes");
  return a;
}

/**
 * The same analysis run on the series WITHOUT its last bar — i.e. what this page showed one daily bar earlier.
 * Used for the honest "어제와 달라진 점" comparison (diffAnalyses in src/lib/analysis/chart/diff.ts). null when missing.
 */
export async function getPreviousChartAnalysis(id: string): Promise<ChartAnalysis | null> {
  "use cache";
  const a = await analyse(id, true);
  if (isGood(a)) cacheLife("hours");
  else cacheLife("minutes");
  return a;
}

/** Every asset that has data (core + coins), in display order (for the hub / home / RSS). */
export async function getAllChartAnalyses(): Promise<ChartAnalysis[]> {
  "use cache";
  const assets = await getChartAssets();
  const all = await Promise.all(assets.map((m) => getChartAnalysis(m.id)));
  if (all.every(isGood)) cacheLife("hours");
  else cacheLife("minutes");
  return all.filter((a): a is ChartAnalysis => Boolean(a));
}

/** Pure: analyses with enough data to be worth indexing (not null, not `insufficient`, a real timestamp). */
export function sufficientAnalyses(list: Array<ChartAnalysis | null | undefined>): ChartAnalysis[] {
  return list.filter((a): a is ChartAnalysis => Boolean(a && !a.insufficient && a.asOf > 0 && Number.isFinite(a.price) && a.price > 0));
}

/** Pure: sitemap entries for /analysis/[asset] pages with sufficient data. */
export function analysisSitemapEntriesOf(list: Array<ChartAnalysis | null | undefined>): MetadataRoute.Sitemap {
  return sufficientAnalyses(list).map((a) => ({
    url: absoluteUrl(`/analysis/${a.meta.id}`),
    lastModified: new Date(a.asOf * 1000),
    changeFrequency: "daily" as const,
    priority: a.meta.group === "coin" ? 0.7 : 0.8,
  }));
}

/**
 * Sitemap entries for every /analysis/[asset] page that has sufficient data (thin / fallback pages are left out;
 * they also carry robots noindex). Does not include the /analysis hub itself. Never throws.
 */
export async function analysisSitemapEntries(): Promise<MetadataRoute.Sitemap> {
  try {
    return analysisSitemapEntriesOf(await getAllChartAnalyses());
  } catch {
    return [];
  }
}
