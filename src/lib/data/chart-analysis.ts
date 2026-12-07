/**
 * Server data loader for "차트 분석": picks the daily-close series of each asset from the existing cached getters
 * and runs the pure engine. `'use cache'` + cacheLife("hours") — the analysis is based on daily closes.
 * Never throws: missing data → null.
 */
import { cacheLife } from "next/cache";
import { analyzeChart } from "../analysis/chart/engine";
import type { ChartAnalysis, ChartAssetId, ChartAssetMeta } from "../analysis/chart/contracts";
import type { LongHistoryKey, Point } from "../types";
import { getCoinDetail, getLongHistory, getStockData } from "./market";

export const CHART_ASSETS: ChartAssetMeta[] = [
  { id: "bitcoin", name: "비트코인", pairLabel: "BTC/USD", currency: "USD", digits: 0, marketHref: "/bitcoin" },
  { id: "ethereum", name: "이더리움", pairLabel: "ETH/KRW (업비트)", currency: "KRW", digits: 0, marketHref: "/crypto/ethereum" },
  { id: "ripple", name: "리플", pairLabel: "XRP/KRW (업비트)", currency: "KRW", digits: 0, marketHref: "/crypto/ripple" },
  { id: "gold", name: "국제 금", pairLabel: "금 선물 (달러/온스)", currency: "USD", digits: 1, marketHref: "/gold" },
  { id: "usdkrw", name: "원/달러 환율", pairLabel: "원/달러", currency: "KRW", digits: 2, marketHref: "/exchange" },
  { id: "kospi", name: "코스피", pairLabel: "코스피 지수", currency: "", digits: 2, marketHref: "/stocks" },
  { id: "kosdaq", name: "코스닥", pairLabel: "코스닥 지수", currency: "", digits: 2, marketHref: "/stocks" },
  { id: "spx", name: "S&P 500", pairLabel: "S&P 500 지수", currency: "", digits: 2, marketHref: "/stocks" },
  { id: "nasdaq", name: "나스닥", pairLabel: "나스닥 종합지수", currency: "", digits: 0, marketHref: "/stocks" },
];

const META = new Map<string, ChartAssetMeta>(CHART_ASSETS.map((m) => [m.id, m]));

/** Asset ids → long-history keys (10y Yahoo daily closes). */
const LONG_KEY: Partial<Record<ChartAssetId, LongHistoryKey>> = {
  bitcoin: "btc",
  gold: "gold",
  usdkrw: "usdkrw",
  kospi: "kospi",
  spx: "spx",
};

/** Asset ids → CoinGecko ids (Upbit KRW daily candles via getCoinDetail). */
const COIN_ID: Partial<Record<ChartAssetId, string>> = { ethereum: "ethereum", ripple: "ripple" };

/** Asset ids → StockData.indices keys (1y Yahoo daily closes). */
const INDEX_KEY: Partial<Record<ChartAssetId, string>> = { kosdaq: "kosdaq", nasdaq: "nasdaq" };

export function isChartAssetId(id: string): id is ChartAssetId {
  return META.has(id);
}

export function chartAssetMeta(id: string): ChartAssetMeta | null {
  return META.get(id) ?? null;
}

async function seriesOf(id: ChartAssetId): Promise<Point[] | null> {
  const longKey = LONG_KEY[id];
  if (longKey) return (await getLongHistory(longKey))?.points ?? null;
  const coinId = COIN_ID[id];
  if (coinId) return (await getCoinDetail(coinId))?.krwHistory ?? null;
  const indexKey = INDEX_KEY[id];
  if (indexKey) return (await getStockData())?.indices.find((q) => q.key === indexKey)?.history ?? null;
  return null;
}

export async function getChartAnalysis(id: string): Promise<ChartAnalysis | null> {
  "use cache";
  cacheLife("hours");
  const meta = META.get(id);
  if (!meta) return null;
  try {
    const points = await seriesOf(meta.id);
    if (!points || !points.length) return null;
    return analyzeChart(points, meta);
  } catch (e) {
    console.warn(`[chart-analysis] ${id}: ${e instanceof Error ? e.message : String(e)}`);
    return null;
  }
}

/**
 * The same analysis run on the series WITHOUT its last bar — i.e. what this page showed one daily bar earlier.
 * Used for the honest "어제와 달라진 점" comparison (diffAnalyses in src/lib/analysis/chart/diff.ts). null when missing.
 */
export async function getPreviousChartAnalysis(id: string): Promise<ChartAnalysis | null> {
  "use cache";
  cacheLife("hours");
  const meta = META.get(id);
  if (!meta) return null;
  try {
    const points = await seriesOf(meta.id);
    if (!points || points.length < 2) return null;
    return analyzeChart(points.slice(0, -1), meta);
  } catch (e) {
    console.warn(`[chart-analysis] previous ${id}: ${e instanceof Error ? e.message : String(e)}`);
    return null;
  }
}

/** Every asset that has data, in CHART_ASSETS order (for the hub / home). */
export async function getAllChartAnalyses(): Promise<ChartAnalysis[]> {
  "use cache";
  cacheLife("hours");
  const all = await Promise.all(CHART_ASSETS.map((m) => getChartAnalysis(m.id)));
  return all.filter((a): a is ChartAnalysis => Boolean(a));
}
