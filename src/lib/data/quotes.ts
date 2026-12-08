/**
 * Live quotes payload (src/components/live/types.ts) built from the cached market getters.
 *
 *   loadQuotes()       GET /api/quotes — every source, snapshot fallback included (marked `stale`).
 *   loadFreshQuotes()  web-push check run — sources that fell back to the bundled snapshot are left out,
 *                      so a closed browser is never alerted from days-old fallback numbers.
 *
 * Both are `'use cache'` (≈1 minute), so the JSON is built at most once a minute per server.
 */
import { cacheLife } from "next/cache";
import { buildQuotesPayload } from "@/components/live/payload";
import type { QuotesPayload } from "@/components/live/types";
import { getAllChartAnalyses } from "./chart-analysis";
import { getCryptoData, getFxData, getGoldData, getStockData } from "./market";

async function inputs() {
  const [fx, gold, crypto, stocks, analyses] = await Promise.all([
    getFxData().catch(() => null),
    getGoldData().catch(() => null),
    getCryptoData().catch(() => null),
    getStockData().catch(() => null),
    getAllChartAnalyses().catch(() => []),
  ]);
  return { fx, gold, crypto, stocks, analyses };
}

export async function loadQuotes(): Promise<QuotesPayload | null> {
  "use cache";
  cacheLife("minutes");
  const i = await inputs();
  if (!i.fx && !i.gold && !i.crypto && !i.stocks) return null;
  return buildQuotesPayload(i);
}

export async function loadFreshQuotes(): Promise<QuotesPayload | null> {
  "use cache";
  cacheLife("minutes");
  const i = await inputs();
  const fresh = <T extends { status: { stale: boolean } } | null>(d: T): T | null => (d && !d.status.stale ? d : null);
  const fx = fresh(i.fx);
  const gold = fresh(i.gold);
  const crypto = fresh(i.crypto);
  const stocks = fresh(i.stocks);
  if (!fx && !gold && !crypto && !stocks) return null;
  return buildQuotesPayload({ fx, gold, crypto, stocks, analyses: i.analyses });
}
