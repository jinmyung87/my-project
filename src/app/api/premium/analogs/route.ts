/**
 * GET /api/premium/analogs?asset=btc|gold|usdkrw — "과거 유사 국면" statistics (premium).
 *
 * Responses (JSON):
 *  200 AnalogResult + { status: DataStatus }   Cache-Control: private, max-age=300
 *  400 { error: "invalid_asset", allowed }      unknown or missing `asset`
 *  402 { error: "premium_required" }            no `st_premium` cookie
 *  503 { error: "data_unavailable" }            no long history or too little of it
 *
 * Premium gate is a DEMO: any non-empty `st_premium` cookie (set client-side by the demo upgrade flow)
 * passes. Replace it with a server-verified session before charging anyone.
 *
 * Cache Components: reading the request (search params, cookies) makes this handler request-time, so
 * it is never prerendered. The expensive part (10y history + analog search) lives in a `'use cache'`
 * helper — `'use cache'` cannot be used in the handler body itself.
 */
import { cacheLife } from "next/cache";
import type { NextRequest } from "next/server";
import { computeAnalogs } from "@/lib/analysis/analogs";
import type { AnalogResult } from "@/lib/analysis/contracts";
import { getLongHistory } from "@/lib/data/market";
import type { DataStatus, LongHistoryKey } from "@/lib/types";

/** 365 for crypto (trades every day), 252 for exchange-traded assets and FX */
// Stock indices (kospi, spx) are deliberately NOT offered: nothing about stocks/ETFs/indices is sold
// before 유사투자자문업 신고 (자본시장법 제101조).
const ASSETS: Partial<Record<LongHistoryKey, { periodsPerYear: number }>> = {
  btc: { periodsPerYear: 365 },
  gold: { periodsPerYear: 252 },
  usdkrw: { periodsPerYear: 252 },
};

const PREMIUM_COOKIE = "st_premium";
const NO_STORE = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };

function isAsset(x: string): x is LongHistoryKey {
  return Object.prototype.hasOwnProperty.call(ASSETS, x);
}

async function loadAnalogs(asset: LongHistoryKey): Promise<(AnalogResult & { status: DataStatus }) | null> {
  "use cache";
  cacheLife("hours");
  const history = await getLongHistory(asset);
  if (!history || !history.points.length) return null;
  const result = computeAnalogs(history.points, {
    asset,
    assetName: history.name,
    periodsPerYear: ASSETS[asset]?.periodsPerYear ?? 252,
  });
  return result ? { ...result, status: history.status } : null;
}

export async function GET(request: NextRequest) {
  const asset = (request.nextUrl.searchParams.get("asset") ?? "").trim().toLowerCase();
  if (!isAsset(asset)) {
    return Response.json({ error: "invalid_asset", allowed: Object.keys(ASSETS) }, { status: 400, headers: NO_STORE });
  }

  if (!request.cookies.get(PREMIUM_COOKIE)?.value) {
    return Response.json({ error: "premium_required" }, { status: 402, headers: NO_STORE });
  }

  const data = await loadAnalogs(asset);
  if (!data) {
    return Response.json({ error: "data_unavailable" }, { status: 503, headers: NO_STORE });
  }
  return Response.json(data, { headers: { "Cache-Control": "private, max-age=300", Vary: "Cookie", "X-Robots-Tag": "noindex" } });
}
