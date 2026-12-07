/**
 * Route handler test for GET /api/premium/analogs. The data layer (market.ts → next/cache) is mocked:
 * the real module is never loaded.
 */
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LongHistory, Point } from "../types";

const mocks = vi.hoisted(() => ({ getLongHistory: vi.fn() }));
vi.mock("next/cache", () => ({ cacheLife: vi.fn() }));
vi.mock("@/lib/data/market", () => ({ getLongHistory: mocks.getLongHistory }));

import { GET } from "@/app/api/premium/analogs/route";

const DAY = 86400;
const T0 = Date.UTC(2016, 11, 6) / 1000;

function history(key: LongHistory["key"], name: string, n: number): LongHistory {
  const points: Point[] = Array.from({ length: n }, (_, i) => [
    T0 + i * DAY,
    100 * Math.exp(0.0004 * i + 0.08 * Math.sin(i / 9) + 0.05 * Math.sin(i / 31) + 0.02 * Math.sin(i * 1.3)),
  ]);
  return { key, symbol: "TEST", name, points, status: { source: "Yahoo Finance", fetchedAt: points[n - 1][0], stale: false } };
}

const req = (query: string, cookie?: string) =>
  new NextRequest(`http://localhost/api/premium/analogs${query}`, cookie ? { headers: { cookie } } : undefined);

describe("GET /api/premium/analogs", () => {
  beforeEach(() => {
    mocks.getLongHistory.mockReset();
  });

  it("400 for an unknown or missing asset", async () => {
    // kospi/spx are rejected on purpose: no paid stock-index statistics before 유사투자자문업 신고.
    for (const q of ["?asset=doge", "?asset=kospi", "?asset=spx", "?asset=", ""]) {
      const res = await GET(req(q, "st_premium=1"));
      expect(res.status).toBe(400);
      expect(await res.json()).toMatchObject({ error: "invalid_asset", allowed: ["btc", "gold", "usdkrw"] });
    }
    expect(mocks.getLongHistory).not.toHaveBeenCalled();
  });

  it("402 without a non-empty st_premium cookie", async () => {
    for (const cookie of [undefined, "st_premium=", "other=1"]) {
      const res = await GET(req("?asset=btc", cookie));
      expect(res.status).toBe(402);
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(await res.json()).toEqual({ error: "premium_required" });
    }
    expect(mocks.getLongHistory).not.toHaveBeenCalled();
  });

  it("200 with analog statistics and a private cache header for premium users", async () => {
    mocks.getLongHistory.mockResolvedValue(history("btc", "비트코인", 3650));
    const res = await GET(req("?asset=BTC", "st_premium=demo"));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, max-age=300");
    expect(mocks.getLongHistory).toHaveBeenCalledWith("btc");

    const body = await res.json();
    expect(body).toMatchObject({ asset: "btc", assetName: "비트코인", status: { source: "Yahoo Finance" } });
    expect(body.horizons.map((h: { days: number }) => h.days)).toEqual([5, 20, 60]);
    expect(body.matches).toBeGreaterThan(0);
    expect(body.conditions.some((c: string) => c.startsWith("최근 20일 "))).toBe(true); // crypto: 365-day wording
  });

  it("uses trading-day wording for exchange-traded assets", async () => {
    mocks.getLongHistory.mockResolvedValue(history("gold", "금", 2500));
    const body = await (await GET(req("?asset=gold", "st_premium=1"))).json();
    expect(body.conditions.some((c: string) => c.startsWith("최근 20거래일 "))).toBe(true);
  });

  it("503 when the long history is missing or too short", async () => {
    mocks.getLongHistory.mockResolvedValue(null);
    const missing = await GET(req("?asset=gold", "st_premium=1"));
    expect(missing.status).toBe(503);
    expect(await missing.json()).toEqual({ error: "data_unavailable" });

    mocks.getLongHistory.mockResolvedValue(history("gold", "국제 금", 120));
    expect((await GET(req("?asset=gold", "st_premium=1"))).status).toBe(503);
  });
});
