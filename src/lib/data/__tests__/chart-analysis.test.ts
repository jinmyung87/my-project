/**
 * Data loader for "차트 분석". market.ts (→ next/cache) is mocked: the real module is never loaded.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Point } from "@/lib/types";

const mocks = vi.hoisted(() => ({ getLongHistory: vi.fn(), getCoinDetail: vi.fn(), getStockData: vi.fn() }));
vi.mock("next/cache", () => ({ cacheLife: vi.fn() }));
vi.mock("../market", () => mocks);

import { CHART_ASSETS, chartAssetMeta, getAllChartAnalyses, getChartAnalysis, isChartAssetId } from "../chart-analysis";

const DAY = 86400;
const T0 = Date.UTC(2026, 0, 5) / 1000;
const pts = (n: number, base = 100): Point[] =>
  Array.from({ length: n }, (_, i) => [T0 + i * DAY, base * Math.exp(0.003 * i) * (1 + 0.03 * Math.sin((2 * Math.PI * i) / 20))]);

describe("chart-analysis loader", () => {
  beforeEach(() => {
    mocks.getLongHistory.mockReset().mockImplementation(async (key: string) => ({ key, points: pts(300, 1000), status: {} }));
    mocks.getCoinDetail.mockReset().mockImplementation(async () => ({ coin: {}, krwHistory: pts(200, 3_000_000), status: {} }));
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
    expect(isChartAssetId("gold")).toBe(true);
    expect(isChartAssetId("doge")).toBe(false);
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
});
