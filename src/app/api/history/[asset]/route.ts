/**
 * GET /api/history/<asset> — compact daily series for the client tools on /history (날짜별 조회) and
 * /what-if (수익률 시뮬레이터). Prerendered per asset (generateStaticParams + 'use cache' loader) and
 * refreshed with the hourly cache of getLongHistory.
 *
 * 200 { id, asOf, display: Packed, krw: Packed }  — Packed = { t0: KST day of the first close, d: day deltas, v: values }
 * 404 { error: "not_found" } for unknown assets or assets without data.
 */
import { cacheLife } from "next/cache";
import { encodeSeries, type PackedHistory } from "@/lib/analysis/history/packed";
import { getHistoryAssetIds, getHistorySeries } from "@/lib/data/history";

export async function generateStaticParams(): Promise<Array<{ asset: string }>> {
  return (await getHistoryAssetIds()).map((asset) => ({ asset }));
}

async function load(asset: string): Promise<PackedHistory | null> {
  "use cache";
  cacheLife("hours");
  const s = await getHistorySeries(asset);
  if (!s) return null;
  return { id: s.id, asOf: s.status.fetchedAt, display: encodeSeries(s.display), krw: encodeSeries(s.krw) };
}

export async function GET(_req: Request, ctx: RouteContext<"/api/history/[asset]">) {
  const { asset } = await ctx.params;
  const data = await load(asset);
  if (!data) return Response.json({ error: "not_found" }, { status: 404, headers: { "X-Robots-Tag": "noindex" } });
  return Response.json(data, {
    headers: {
      "Cache-Control": "public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400",
      "X-Robots-Tag": "noindex",
    },
  });
}
