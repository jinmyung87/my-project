import { describe, expect, it } from "vitest";
import type { ChartAnalysis } from "@/lib/analysis/chart/contracts";
import type { CryptoData, FxData, GoldData, StockData } from "@/lib/types";
import { buildQuotesPayload, nearestBand, roundPrice } from "../payload";

const status = (fetchedAt: number, stale = false) => ({ source: "x", fetchedAt, stale });

const fx = {
  usd: {},
  rates: [
    { code: "USD", unit: 1, price: 1312.4812, changePct: -0.4213, def: { slug: "usd", name: "미국 달러" } },
    { code: "JPY", unit: 100, price: 816.7, changePct: -0.16, def: { slug: "jpy", name: "일본 엔" } },
  ],
  status: status(100),
} as unknown as FxData;

const gold = {
  intl: { price: 3774.5, changePct: 0.3 },
  usdkrw: { price: 1312.48, changePct: -0.42 },
  krwPerDon: 612_345.678,
  donChangePct: 0.12,
  status: status(200),
} as unknown as GoldData;

const crypto = {
  coins: [
    { id: "bitcoin", symbol: "BTC", nameKo: "비트코인", priceUsd: 47_412.123, upbitKrw: 64_325_000, kimchiPct: 3.3251, change24h: 0.9 },
    { id: "tether", symbol: "USDT", nameKo: "테더", priceUsd: 1, upbitKrw: 1350, isStable: true },
    { id: "ethereum", symbol: "ETH", nameKo: "이더리움", priceUsd: 1500, upbitKrw: 1_972_000, change24h: -1 },
    { id: "notlisted", symbol: "NL", nameKo: "미상장", priceUsd: 2 },
  ],
  upbit: [{ symbol: "BTC", changePct: 1.29 }],
  fearGreed: { value: 6, labelKo: "극단적 공포" },
  status: status(300, true),
} as unknown as CryptoData;

const stocks = {
  indices: [
    { key: "kospi", name: "코스피", price: 5223.94, changePct: 0.8 },
    { key: "vix", name: "VIX", price: 20, changePct: 1 },
  ],
  status: status(250),
} as unknown as StockData;

const analysis = {
  meta: { id: "bitcoin", name: "비트코인", currency: "USD", digits: 0 },
  price: 47_000,
  bias: { label: "하락 우위", score: -50.4, side: "down" },
  zones: [
    { kind: "resistance", low: 58_460, high: 58_900, mid: 58_680 },
    { kind: "resistance", low: 70_000, high: 71_000, mid: 70_500 },
    { kind: "support", low: 40_000, high: 41_000, mid: 40_500 },
  ],
} as unknown as ChartAnalysis;

describe("buildQuotesPayload", () => {
  const p = buildQuotesPayload({ fx, gold, crypto, stocks, analyses: [analysis] });

  it("builds compact quotes with the watchlist key convention", () => {
    expect(p.q["fx:usd"]).toEqual({ n: "원/달러", p: 1312.48, c: -0.42, cur: "KRW", href: "/exchange" });
    expect(p.q["fx:jpy"]).toMatchObject({ sfx: "(100엔)", href: "/exchange/jpy" });
    expect(p.q.gold).toMatchObject({ p: 612_345.68, sfx: "/돈", href: "/gold" });
    expect(p.q["gold:intl"]).toMatchObject({ p: 3774.5, cur: "USD" });
    expect(p.q["index:kospi"]).toMatchObject({ p: 5223.94, cur: "pt" });
    expect(p.q["index:vix"]).toBeUndefined();
  });

  it("uses Upbit KRW + Upbit change for coins, skips stablecoins and unlisted coins", () => {
    expect(p.q["coin:bitcoin"]).toEqual({ n: "비트코인", p: 64_325_000, c: 1.29, cur: "KRW", u: 47_412.12, k: 3.33, href: "/bitcoin" });
    expect(p.q["coin:ethereum"]).toMatchObject({ c: -1, href: "/crypto/ethereum" });
    expect(p.q["coin:tether"]).toBeUndefined();
    expect(p.q["coin:notlisted"]).toBeUndefined();
    expect(p.q["kimchi:btc"]).toMatchObject({ p: 3.325, cur: "%" });
    expect(p.q.fng).toMatchObject({ p: 6, l: "극단적 공포" });
  });

  it("adds chart-analysis bias + nearest bands in the analysis units (BTC → USD)", () => {
    expect(p.ta.bitcoin).toEqual({
      n: "비트코인",
      b: "하락 우위",
      s: -50,
      side: "down",
      px: 47_412.12,
      cur: "USD",
      d: 0,
      sup: [40_000, 41_000],
      res: [58_460, 58_900],
    });
  });

  it("asOf = newest data time; stale when any part is stale; small JSON", () => {
    expect(p.asOf).toBe(300);
    expect(p.stale).toBe(true);
    expect(JSON.stringify(p).length).toBeLessThan(3_000);
  });

  it("survives missing inputs", () => {
    const empty = buildQuotesPayload({ fx: null, gold: null, crypto: null, stocks: null, analyses: [] });
    expect(empty).toEqual({ v: 1, asOf: 0, stale: false, q: {}, ta: {} });
  });
});

describe("coin analyses (non-core ids)", () => {
  it("take the live Upbit KRW price of coin:<id>", () => {
    const sol = { ...analysis, meta: { id: "ethereum-like", name: "X", currency: "KRW", digits: 0 }, price: 1 } as unknown as ChartAnalysis;
    const c2 = { ...crypto, coins: [...crypto.coins, { id: "ethereum-like", symbol: "XL", nameKo: "X", priceUsd: 1, upbitKrw: 1450 }] } as unknown as CryptoData;
    const p = buildQuotesPayload({ fx, gold, crypto: c2, stocks, analyses: [sol] });
    expect(p.ta["ethereum-like"]?.px).toBe(1450);
  });
});

describe("helpers", () => {
  it("roundPrice", () => {
    expect(roundPrice(64_325_000.4)).toBe(64_325_000.4);
    expect(roundPrice(1312.4812)).toBe(1312.48);
    expect(roundPrice(0.0489012)).toBe(0.0489);
    expect(roundPrice(3.3251)).toBe(3.325);
  });
  it("nearestBand measures distance to the band edge", () => {
    expect(nearestBand(analysis.zones, "resistance", 47_000)).toEqual([58_460, 58_900]);
    expect(nearestBand(analysis.zones, "resistance", 69_000)).toEqual([70_000, 71_000]);
    expect(nearestBand([], "support", 1)).toBeUndefined();
  });
});
