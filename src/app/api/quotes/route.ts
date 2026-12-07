/**
 * GET /api/quotes — compact live snapshot of the key prices the site shows (see src/components/live/types.ts).
 *
 * 200 QuotesPayload   Cache-Control: public, max-age=30, s-maxage=60, stale-while-revalidate=300
 * 503 { error: "data_unavailable" }  (no-store) when every getter failed
 * Other methods → 405 automatically.
 *
 * Cheap by design: it only reads the existing `'use cache'` getters (≈1-minute cache; chart analyses hourly),
 * wrapped in one more `'use cache'` helper so the JSON itself is built at most once a minute per server.
 * Cache Components: `connection()` makes the handler request-time (never prerendered at build), so the
 * CDN headers below are what actually controls freshness. No request data is read; nothing is personalised.
 */
import { cacheLife } from "next/cache";
import { connection } from "next/server";
import { getAllChartAnalyses } from "@/lib/data/chart-analysis";
import { getCryptoData, getFxData, getGoldData, getStockData } from "@/lib/data/market";
import { buildQuotesPayload } from "@/components/live/payload";
import type { QuotesPayload } from "@/components/live/types";

async function loadQuotes(): Promise<QuotesPayload | null> {
  "use cache";
  cacheLife("minutes");
  const [fx, gold, crypto, stocks, analyses] = await Promise.all([
    getFxData().catch(() => null),
    getGoldData().catch(() => null),
    getCryptoData().catch(() => null),
    getStockData().catch(() => null),
    getAllChartAnalyses().catch(() => []),
  ]);
  if (!fx && !gold && !crypto && !stocks) return null;
  return buildQuotesPayload({ fx, gold, crypto, stocks, analyses });
}

export async function GET() {
  await connection();
  const data = await loadQuotes();
  if (!data) {
    return Response.json({ error: "data_unavailable" }, { status: 503, headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });
  }
  return Response.json(data, {
    headers: {
      "Cache-Control": "public, max-age=30, s-maxage=60, stale-while-revalidate=300",
      "CDN-Cache-Control": "public, s-maxage=60, stale-while-revalidate=300",
      "X-Robots-Tag": "noindex",
    },
  });
}
