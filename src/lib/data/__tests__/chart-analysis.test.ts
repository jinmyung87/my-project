/**
 * Data loader for "차트 분석". market.ts (→ next/cache) is mocked: the real module is never loaded.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Point } from "@/lib/types";

const mocks = vi.hoisted(() => ({ getLongHistory: vi.fn(), getCoinDetail: vi.fn(), getStockData: vi.fn(), getCryptoData: vi.fn() }));
vi.mock("next/cache", () => ({ cacheLife: vi.fn() }));
vi.mock("../market", () => mocks);

import type { ChartAnalysis } from "@/lib/analysis/chart/contracts";
import { isChartAssetSlug } from "@/lib/analysis/chart/contracts";
import { nextAsset } from "@/lib/analysis/chart/page-content";
import type { Coin } from "@/lib/types";
import {
  analysisSitemapEntries,
  analysisSitemapEntriesOf,
  CHART_ASSETS,
  chartAssetMeta,
  coinDigits,
  FALLBACK_TOP_COINS,
  getAllChartAnalyses,
  getChartAnalysis,
  getChartAssets,
  isChartAssetId,
  resolveChartAsset,
  selectTopCoins,
  sufficientAnalyses,
  TOP_COIN_COUNT,
} from "../chart-analysis";

const DAY = 86400;
const T0 = Date.UTC(2026, 0, 5) / 1000;
const pts = (n: number, base = 100): Point[] =>
  Array.from({ length: n }, (_, i) => [T0 + i * DAY, base * Math.exp(0.003 * i) * (1 + 0.03 * Math.sin((2 * Math.PI * i) / 20))]);

describe("chart-analysis loader", () => {
  beforeEach(() => {
    mocks.getLongHistory.mockReset().mockImplementation(async (key: string) => ({ key, points: pts(300, 1000), status: {} }));
    mocks.getCoinDetail.mockReset().mockImplementation(async () => ({ coin: {}, krwHistory: pts(200, 3_000_000), status: {} }));
    mocks.getCryptoData.mockReset().mockResolvedValue(null);
    mocks.getStockData.mockReset().mockResolvedValue({
      indices: [
        { key: "kospi", history: pts(250, 2500) },
        { key: "kosdaq", history: pts(250, 800) },
        { key: "nasdaq", history: pts(250, 20000) },
      ],
    });
  });

  it("CHART_ASSETS covers all 9 ids once, with valid meta", () => {
    const ids = CHART_ASSETS.map((m) => m.id);
    expect(ids).toEqual(["bitcoin", "ethereum", "ripple", "gold", "usdkrw", "kospi", "kosdaq", "spx", "nasdaq"]);
    for (const m of CHART_ASSETS) {
      expect(m.name.length).toBeGreaterThan(0);
      expect(m.marketHref.startsWith("/")).toBe(true);
      expect(["USD", "KRW", ""]).toContain(m.currency);
      expect(Number.isInteger(m.digits)).toBe(true);
    }
    expect(chartAssetMeta("usdkrw")?.currency).toBe("KRW");
    expect(chartAssetMeta("nope")).toBeNull();
  });

  it("routes each asset to the right getter", async () => {
    const longKeys: Record<string, string> = { bitcoin: "btc", gold: "gold", usdkrw: "usdkrw", kospi: "kospi", spx: "spx" };
    for (const [id, key] of Object.entries(longKeys)) {
      const a = await getChartAnalysis(id);
      expect(a?.meta.id).toBe(id);
      expect(mocks.getLongHistory).toHaveBeenLastCalledWith(key);
    }
    expect((await getChartAnalysis("ethereum"))?.price).toBeGreaterThan(1_000_000);
    expect(mocks.getCoinDetail).toHaveBeenLastCalledWith("ethereum");
    await getChartAnalysis("ripple");
    expect(mocks.getCoinDetail).toHaveBeenLastCalledWith("ripple");
    const kosdaq = await getChartAnalysis("kosdaq");
    expect(kosdaq?.price).toBeGreaterThan(500);
    expect(kosdaq?.price).toBeLessThan(2000);
    expect((await getChartAnalysis("nasdaq"))?.price).toBeGreaterThan(10000);
  });

  it("returns null for unknown ids, missing data or failing getters (never throws)", async () => {
    expect(await getChartAnalysis("doge")).toBeNull();
    mocks.getLongHistory.mockResolvedValue(null);
    expect(await getChartAnalysis("bitcoin")).toBeNull();
    mocks.getCoinDetail.mockResolvedValue({ coin: {}, krwHistory: null, status: {} });
    expect(await getChartAnalysis("ethereum")).toBeNull();
    mocks.getStockData.mockResolvedValue({ indices: [] });
    expect(await getChartAnalysis("kosdaq")).toBeNull();
    mocks.getLongHistory.mockRejectedValue(new Error("boom"));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await getChartAnalysis("gold")).toBeNull();
    warn.mockRestore();
  });

  it("short history yields an insufficient analysis rather than null", async () => {
    mocks.getLongHistory.mockResolvedValue({ key: "gold", points: pts(20), status: {} });
    expect(await getChartAnalysis("gold")).toMatchObject({ insufficient: true, zones: [] });
  });

  it("getAllChartAnalyses keeps CHART_ASSETS order and drops missing assets", async () => {
    mocks.getCoinDetail.mockResolvedValue(null);
    const all = await getAllChartAnalyses();
    expect(all.map((a) => a.meta.id)).toEqual(["bitcoin", "gold", "usdkrw", "kospi", "kosdaq", "spx", "nasdaq"]);
  });

  it("validates asset ids: slug shape + membership (core or coin group)", async () => {
    expect(isChartAssetSlug("solana")).toBe(true);
    expect(isChartAssetSlug("avalanche-2")).toBe(true);
    expect(isChartAssetSlug("Solana")).toBe(false);
    expect(isChartAssetSlug("../etc")).toBe(false);
    expect(isChartAssetSlug("")).toBe(false);
    expect(isChartAssetSlug("a".repeat(65))).toBe(false);
    expect(isChartAssetSlug(42)).toBe(false);
    expect(await isChartAssetId("gold")).toBe(true);
    expect(await isChartAssetId("solana")).toBe(true); // fallback coin list (getCryptoData → null)
    expect(await isChartAssetId("doge")).toBe(false);
    expect(await isChartAssetId("nope")).toBe(false);
    expect(await isChartAssetId("<script>")).toBe(false);
    expect(await resolveChartAsset("nope")).toBeNull();
    expect(await resolveChartAsset("dogecoin")).toMatchObject({ name: "도지코인", symbol: "DOGE", group: "coin", currency: "KRW", marketHref: "/crypto/dogecoin" });
    // core ids and URLs unchanged
    expect((await resolveChartAsset("ripple"))?.marketHref).toBe("/crypto/ripple");
  });

  it("asset list: core 9 first, then top Upbit-listed non-stable coins by rank (live)", async () => {
    const mk = (id: string, symbol: string, rank: number, extra: Partial<Coin> = {}): Coin =>
      ({ id, symbol, name: id, nameKo: symbol, rank, priceUsd: 1, priceKrw: 1400, upbitKrw: 1400, marketCapUsd: 1, volumeUsd: 1, ...extra }) as Coin;
    const coins: Coin[] = [
      mk("bitcoin", "BTC", 1),
      mk("ethereum", "ETH", 2),
      mk("tether", "USDT", 3, { isStable: true }),
      mk("ripple", "XRP", 4),
      mk("binancecoin", "BNB", 5, { upbitKrw: undefined }), // not on Upbit KRW
      mk("tether-gold", "XAUT", 6),
      ...Array.from({ length: 30 }, (_, i) => mk(`coin-${i}`, `C${i}`, 30 - i + 10)),
      mk("solana", "SOL", 7, { upbitKrw: 210_000 }),
    ];
    const top = selectTopCoins(coins);
    expect(top).toHaveLength(TOP_COIN_COUNT);
    expect(top[0]).toMatchObject({ id: "solana", name: "솔라나", symbol: "SOL", pairLabel: "SOL/KRW (업비트)", digits: 0 });
    const ids = top.map((m) => m.id);
    for (const bad of ["bitcoin", "ethereum", "ripple", "tether", "binancecoin", "tether-gold"]) expect(ids).not.toContain(bad);
    expect(new Set(ids).size).toBe(ids.length);

    mocks.getCryptoData.mockResolvedValue({ coins });
    const assets = await getChartAssets();
    expect(assets.slice(0, 9).map((m) => m.id)).toEqual(CHART_ASSETS.map((m) => m.id));
    expect(assets[9].id).toBe("solana");
  });

  it("asset list falls back to the static coin list offline / on failure", async () => {
    expect(selectTopCoins(null).map((m) => m.id)).toEqual(FALLBACK_TOP_COINS.slice(0, TOP_COIN_COUNT).map((c) => c.id));
    expect(selectTopCoins([]).length).toBe(TOP_COIN_COUNT);
    mocks.getCryptoData.mockRejectedValue(new Error("offline"));
    const assets = await getChartAssets();
    expect(assets).toHaveLength(9 + TOP_COIN_COUNT);
    expect(assets.find((m) => m.id === "cardano")).toMatchObject({ name: "에이다", symbol: "ADA" });
    for (const m of assets) expect(isChartAssetSlug(m.id)).toBe(true);
    for (const c of FALLBACK_TOP_COINS) expect(CHART_ASSETS.some((m) => m.id === c.id)).toBe(false);
  });

  it("coin analyses use getCoinDetail's cached Upbit candles, with digits from the price", async () => {
    mocks.getCoinDetail.mockImplementation(async () => ({ coin: {}, krwHistory: pts(200, 0.02), status: {} }));
    const a = await getChartAnalysis("shiba-inu");
    expect(mocks.getCoinDetail).toHaveBeenLastCalledWith("shiba-inu");
    expect(a?.meta.group).toBe("coin");
    expect(a?.meta.digits).toBeGreaterThanOrEqual(5);
    expect(coinDigits(95_000_000)).toBe(0);
    expect(coinDigits(245)).toBe(1);
    expect(coinDigits(1.5)).toBe(3);
    expect(coinDigits(NaN)).toBe(2);
    // thin coin (offline snapshot): insufficient, not thrown
    mocks.getCoinDetail.mockImplementation(async () => ({ coin: {}, krwHistory: pts(10, 300), status: {} }));
    expect(await getChartAnalysis("solana")).toMatchObject({ insufficient: true });
    mocks.getCoinDetail.mockResolvedValue(null);
    expect(await getChartAnalysis("dogecoin")).toBeNull();
  });

  it("next asset wraps around and skips unknown ids", () => {
    const list = [{ id: "a" }, { id: "b" }, { id: "c" }];
    expect(nextAsset(list, "a")?.id).toBe("b");
    expect(nextAsset(list, "c")?.id).toBe("a");
    expect(nextAsset(list, "zzz")?.id).toBe("a");
    expect(nextAsset([{ id: "a" }], "a")).toBeNull();
    expect(nextAsset([], "a")).toBeNull();
  });

  it("sitemap entries include only assets with sufficient data", async () => {
    mocks.getCoinDetail.mockImplementation(async (id: string) =>
      id === "solana" ? { coin: {}, krwHistory: pts(200, 200_000), status: {} } : id === "dogecoin" ? { coin: {}, krwHistory: pts(5, 300), status: {} } : null,
    );
    const entries = await analysisSitemapEntries();
    const urls = entries.map((e) => e.url);
    expect(urls.some((u) => u.endsWith("/analysis/bitcoin"))).toBe(true);
    expect(urls.some((u) => u.endsWith("/analysis/solana"))).toBe(true);
    expect(urls.some((u) => u.endsWith("/analysis/dogecoin"))).toBe(false); // insufficient
    expect(urls.some((u) => u.endsWith("/analysis/cardano"))).toBe(false); // no data
    expect(urls.some((u) => u.endsWith("/analysis/ethereum"))).toBe(false);
    for (const e of entries) {
      expect(e.lastModified).toBeInstanceOf(Date);
      expect(Number.isFinite((e.lastModified as Date).getTime())).toBe(true);
    }
    const fake = { insufficient: true, asOf: 1, price: 1, meta: CHART_ASSETS[0] } as ChartAnalysis;
    expect(sufficientAnalyses([null, undefined, fake])).toEqual([]);
    expect(analysisSitemapEntriesOf([fake, null])).toEqual([]);
  });
});
