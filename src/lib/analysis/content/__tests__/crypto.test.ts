import { describe, expect, it } from "vitest";
import type { Coin, CryptoData, Point, UpbitTicker } from "../../../types";
import type { PageContent } from "../../contracts";
import {
  altStrengthIndex,
  buildBitcoinContent,
  buildCoinContent,
  buildCryptoMarketContent,
  CRYPTO_TAX_NOTE,
  decomposeUpbitChange,
  estimateHalving,
  HALVING,
  josa,
  range24hUsd,
  kimchiCostKrw,
  kimchiExtremes,
  kimchiPhrase,
  marketBreadth,
  median,
  relativeToBtc,
  turnoverPct,
  usdtPremiumPct,
} from "../crypto";

const DAY = 86400;
/** 2026-12-07 00:00 UTC */
const NOW = Date.UTC(2026, 11, 7) / 1000;
const USDKRW = 1400;

function coin(o: Partial<Coin> & Pick<Coin, "id" | "symbol" | "rank" | "priceUsd">): Coin {
  const priceKrw = o.priceUsd * USDKRW;
  return {
    name: o.symbol,
    nameKo: o.symbol,
    priceKrw,
    marketCapUsd: 1e9,
    volumeUsd: 5e7,
    ...o,
  };
}

/** Upbit-listed coin with the given kimchi premium (%). */
function listed(o: Partial<Coin> & Pick<Coin, "id" | "symbol" | "rank" | "priceUsd">, kimchiPct: number): Coin {
  const c = coin(o);
  return { ...c, upbitKrw: c.priceKrw * (1 + kimchiPct / 100), kimchiPct };
}

function btcCoin(change: { c24?: number; c7?: number; c30?: number }, kimchiPct: number | null = 2): Coin {
  const base = {
    id: "bitcoin",
    symbol: "BTC",
    name: "Bitcoin",
    nameKo: "비트코인",
    rank: 1,
    priceUsd: 50_000,
    marketCapUsd: 1e12,
    volumeUsd: 4e10,
    change24h: change.c24,
    change7d: change.c7,
    change30d: change.c30,
    change1y: -20,
    high24hUsd: 51_000,
    low24hUsd: 48_000,
    athUsd: 126_080,
    athChangePct: -60.34,
    athDate: "2025-10-06T10:57:42.000Z",
    circulatingSupply: 20_119_925,
    maxSupply: 21_000_000,
  };
  return kimchiPct === null ? coin(base) : listed(base, kimchiPct);
}

function ticker(c: Coin, changePct: number, volumeKrw24h = 1e11): UpbitTicker {
  return { market: `KRW-${c.symbol}`, symbol: c.symbol, nameKo: c.nameKo, nameEn: c.name, price: c.upbitKrw ?? 0, change: 0, changePct, volumeKrw24h, coinId: c.id };
}

function market(coins: Coin[], o: Partial<CryptoData> = {}): CryptoData {
  return {
    coins,
    global: { totalMcapUsd: 1.7e12, totalVolumeUsd: 1e11, btcDominance: 54.6, ethDominance: 10.3, mcapChange24h: 1.4 },
    fearGreed: {
      value: 30,
      label: "Fear",
      labelKo: "공포",
      history: Array.from({ length: 40 }, (_, i) => [NOW - (39 - i) * DAY, 60 - i] as Point),
    },
    usdkrw: USDKRW,
    usdtKrw: 1414,
    upbit: coins.filter((c) => c.upbitKrw).map((c) => ticker(c, c.change24h ?? 0)),
    trending: [],
    status: { source: "test", fetchedAt: NOW, stale: false },
    ...o,
  };
}

/** 30 alts: the first `strong` beat BTC over 30d. */
function alts(n: number, strong: number, btc30: number): Coin[] {
  return Array.from({ length: n }, (_, i) =>
    listed(
      {
        id: `alt-${i}`,
        symbol: `ALT${i}`,
        nameKo: `알트${i}`,
        rank: i + 2,
        priceUsd: 10 + i,
        marketCapUsd: 5e10 / (i + 1),
        volumeUsd: 1e9 / (i + 1),
        change24h: i % 2 ? 1.5 : -1.5,
        change7d: i % 3 ? 4 : -4,
        change30d: i < strong ? btc30 + 5 : btc30 - 5,
        athUsd: 100,
        athChangePct: -80,
      },
      i * 0.2 - 1,
    ),
  );
}

const usdt = listed({ id: "tether", symbol: "USDT", nameKo: "테더", rank: 3, priceUsd: 1.0004, marketCapUsd: 1.8e11, volumeUsd: 9e10, isStable: true, change24h: 0.01 }, 1);

function daily(n: number, start: number, driftPct: number): Point[] {
  return Array.from({ length: n }, (_, i) => [NOW - (n - 1 - i) * DAY, start * (1 + driftPct / 100) ** i * (1 + 0.01 * Math.sin(i * 1.3))] as Point);
}

function allText(c: PageContent): string {
  return [...c.summary, ...c.insights.flatMap((i) => [i.title, i.body]), ...c.impacts.flatMap((i) => [i.audience, i.title, i.body, i.metric ?? ""]), ...c.faq.flatMap((f) => [f.q, f.a])].join("\n");
}

/** Shared guards: no leaked placeholders, no advice wording, no exchange promotion. */
function expectClean(c: PageContent) {
  const text = allText(c);
  expect(text).not.toMatch(/undefined|NaN|Infinity|null|\[object/);
  expect(text).not.toMatch(/추천|매수하세요|매도하세요|지금 사야|사세요|파세요|목표가|수익 보장|가입하|회원가입|가입 안내|레퍼럴|바이낸스에서|바이비트|OKX/i);
  expect(c.summary).toHaveLength(3);
  for (const s of c.summary) expect(s.length).toBeGreaterThan(10);
  for (const f of c.faq) expect(f.a.length).toBeGreaterThan(20);
}

describe("helpers", () => {
  it("josa picks the particle by final consonant", () => {
    expect(josa("리플", "은", "는")).toBe("은");
    expect(josa("테더", "은", "는")).toBe("는");
    expect(josa("비트코인", "을", "를")).toBe("을");
    expect(josa("OKB", "은", "는")).toBe("는");
    expect(josa("USD1", "은", "는")).toBe("은");
    // lower-case Latin names: l/m/n/ng close the syllable, everything else is read with a trailing vowel
    expect(josa("Monero", "은", "는")).toBe("는");
    expect(josa("Pi Network", "은", "는")).toBe("는");
    expect(josa("Rain", "은", "는")).toBe("은");
    expect(josa("Pearl", "을", "를")).toBe("을");
    expect(josa("Staking", "과", "와")).toBe("과");
    expect(josa("币安人生 (BinanceLife)", "은", "는")).toBe("은(는)");
  });

  it("range24hUsd widens the provider's 24h range to include the current price", () => {
    expect(range24hUsd({ priceUsd: 48120, high24hUsd: 47911, low24hUsd: 43426 })).toEqual({ high: 48120, low: 43426 });
    expect(range24hUsd({ priceUsd: 40, high24hUsd: 50, low24hUsd: 45 })).toEqual({ high: 50, low: 40 });
    expect(range24hUsd({ priceUsd: 47, high24hUsd: 50, low24hUsd: 45 })).toEqual({ high: 50, low: 45 });
    expect(range24hUsd({ priceUsd: 47, high24hUsd: undefined, low24hUsd: 45 })).toBeNull();
    expect(range24hUsd({ priceUsd: 47, high24hUsd: 50, low24hUsd: 0 })).toBeNull();
  });

  it("median", () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
    expect(median([])).toBeUndefined();
  });

  it("kimchiPhrase is true for premium, discount and parity", () => {
    expect(kimchiPhrase(2.5)).toContain("높습니다(김치프리미엄)");
    expect(kimchiPhrase(-1.2)).toContain("낮습니다(역프리미엄)");
    expect(kimchiPhrase(0.01)).toContain("거의 같습니다");
  });

  it("kimchiCostKrw matches amount − global value", () => {
    expect(kimchiCostKrw(2, 1_000_000)).toBeCloseTo(1_000_000 - 1_000_000 / 1.02, 6);
    expect(kimchiCostKrw(-2, 1_000_000)).toBeLessThan(0);
    expect(kimchiCostKrw(0, 1_000_000)).toBe(0);
  });

  it("usdtPremiumPct / turnoverPct handle missing data", () => {
    expect(usdtPremiumPct({ usdtKrw: 1414, usdkrw: 1400 })).toBeCloseTo(1, 10);
    expect(usdtPremiumPct({ usdkrw: 1400 })).toBeUndefined();
    expect(usdtPremiumPct(null)).toBeUndefined();
    expect(turnoverPct({ volumeUsd: 5, marketCapUsd: 100 })).toBe(5);
    expect(turnoverPct({ volumeUsd: 5, marketCapUsd: 0 })).toBeUndefined();
  });

  it("decomposeUpbitChange parts add up to the total", () => {
    const d = decomposeUpbitChange(7.33, 5.11, -0.4);
    expect(d).not.toBeNull();
    expect((d?.usd ?? 0) + (d?.fx ?? 0) + (d?.residual ?? 0)).toBeCloseTo(7.33, 10);
    expect(decomposeUpbitChange(undefined, 1, 1)).toBeNull();
    expect(decomposeUpbitChange(1, 1, null)).toBeNull();
  });

  it("estimateHalving derives the block height from supply", () => {
    const h = estimateHalving(20_119_925, NOW);
    expect(h.estimated).toBe(true);
    expect(h.estHeight).toBe(978_376);
    expect(h.blocksLeft).toBe(HALVING.nextBlock - 978_376);
    expect(h.daysLeft).toBe(497);
    expect(h.etaLabel).toBe("2028년 4월 전후");
    expect(h.progressPct).toBeGreaterThan(60);
  });

  it("estimateHalving falls back when the supply is unusable", () => {
    for (const s of [undefined, null, 19_000_000, 20_400_000, NaN]) {
      const h = estimateHalving(s, NOW);
      expect(h.estimated).toBe(false);
      expect(h.etaLabel).toBe(HALVING.fallbackLabel);
    }
    expect(estimateHalving(20_119_925, undefined).estimated).toBe(false);
  });
});

describe("market-wide metrics", () => {
  const btc = btcCoin({ c24: 1, c7: 2, c30: 3 });
  const coins = [btc, usdt, ...alts(30, 9, 3)];

  it("marketBreadth ignores stablecoins", () => {
    const b = marketBreadth(coins);
    expect(b.n24).toBe(31);
    expect(b.up24).toBe(1 + 15);
    expect(b.up24Pct).toBeCloseTo((16 / 31) * 100, 10);
    expect(b.up7).toBe(1 + 20);
    expect(marketBreadth([]).up24Pct).toBeUndefined();
  });

  it("altStrengthIndex = share of top-50 alts beating BTC over 30d", () => {
    const a = altStrengthIndex(coins);
    expect(a?.sample).toBe(30);
    expect(a?.outperform).toBe(9);
    expect(a?.pct).toBeCloseTo(30, 10);
    expect(a?.label).toBe("비트코인 우위");
    expect(altStrengthIndex([btc, ...alts(30, 30, 3)])?.label).toBe("알트코인 강세");
    expect(altStrengthIndex([btc, ...alts(30, 0, 3)])?.label).toBe("비트코인 강세");
    expect(altStrengthIndex([btc, ...alts(5, 5, 3)])?.pct).toBeUndefined();
    expect(altStrengthIndex(alts(30, 5, 3))).toBeNull();
  });

  it("kimchiExtremes excludes stablecoins and never overlaps", () => {
    const k = kimchiExtremes([...coins, listed({ id: "usdc", symbol: "USDC", rank: 7, priceUsd: 1, isStable: true }, 9)]);
    expect(k.count).toBe(31);
    expect(k.high).toHaveLength(5);
    expect(k.low).toHaveLength(5);
    expect(k.high.every((c) => !c.isStable)).toBe(true);
    expect(k.high[0].kimchiPct).toBeGreaterThan(k.high[4].kimchiPct as number);
    expect(k.low[0].kimchiPct).toBeLessThan(k.low[4].kimchiPct as number);
    expect(k.high.some((c) => k.low.includes(c))).toBe(false);
    expect(kimchiExtremes([btc]).high).toHaveLength(0);
  });

  it("relativeToBtc returns coin − BTC and nothing for BTC itself", () => {
    const r = relativeToBtc(coins[2], btc);
    expect(r.map((x) => x.label)).toEqual(["24시간", "7일", "30일"]);
    expect(r[2].diff).toBeCloseTo(5, 10);
    expect(relativeToBtc(btc, btc)).toEqual([]);
    expect(relativeToBtc(coin({ id: "x", symbol: "X", rank: 9, priceUsd: 1 }), btc)[0].diff).toBeUndefined();
  });
});

describe("buildBitcoinContent", () => {
  const cases = [
    { name: "up", c24: 5.1, c7: 9, c30: 20, upbit: 7.3, kimchi: 2.4 },
    { name: "down", c24: -4.2, c7: -12, c30: -30, upbit: -5, kimchi: -1.1 },
    { name: "flat", c24: 0.01, c7: 0.1, c30: 0.2, upbit: 0, kimchi: 0.01 },
    { name: "rebound", c24: 3, c7: -15, c30: -30, upbit: 2, kimchi: 3.5 },
  ];

  for (const k of cases) {
    it(`is consistent when the market is ${k.name}`, () => {
      const btc = btcCoin(k, k.kimchi);
      const crypto = market([btc, usdt, ...alts(30, 12, k.c30)]);
      crypto.upbit = [ticker(btc, k.upbit), ...crypto.upbit.slice(1)];
      const c = buildBitcoinContent({ crypto, krwHistory: daily(200, 6e7, k.c7 / 7), longUsd: daily(900, 30_000, 0.05), fxChangePct: 0.3 });
      expectClean(c);
      expect(c.priceSource).toBe("upbit");
      expect(c.priceKrw).toBe(btc.upbitKrw);
      expect(c.upbitChangePct).toBe(k.upbit);
      expect(c.decomposition?.total).toBe(k.upbit);
      expect(c.signal.enoughData).toBe(true);
      expect(c.halving.estimated).toBe(true);
      expect(c.impacts.length).toBeGreaterThanOrEqual(4);
      expect(c.insights.length).toBeGreaterThanOrEqual(6);
      expect(c.faq.length).toBeGreaterThanOrEqual(5);

      const [s1, s2, s3] = c.summary;
      if (k.upbit > 0.05) expect(s1).toContain("올랐고");
      else if (k.upbit < -0.05) expect(s1).toContain("내렸고");
      else expect(s1).toContain("보합");
      if (k.name === "rebound") expect(s2).toContain("반등");
      if (k.name === "down") expect(s2).toContain("하락 흐름이 이어지고");
      if (k.name === "up") expect(s2).toContain("상승 흐름이 이어지고");
      if (k.kimchi > 0.05) expect(s3).toContain("더 내는");
      else if (k.kimchi < -0.05) expect(s3).toContain("덜 내는");
      else expect(s3).toContain("거의 같아");

      const buy = c.impacts[0];
      expect(buy.sentiment).toBe(k.kimchi >= 0.5 ? "negative" : k.kimchi <= -0.5 ? "positive" : "neutral");
      expect(buy.title).toContain(k.kimchi >= 0.5 ? "비싸게" : k.kimchi <= -0.5 ? "싸게" : "거의 같은");
      const hold = c.impacts[1];
      expect(hold.sentiment).toBe((c.hold7dPct ?? 0) > 0.05 ? "positive" : (c.hold7dPct ?? 0) < -0.05 ? "negative" : "neutral");
      expect(allText(c)).toContain("2029-01-01");
      expect(allText(c)).toContain("2026-12-02");
    });
  }

  it("uses the global price when BTC is not on Upbit and skips kimchi copy", () => {
    const btc = btcCoin({ c24: -2, c7: 1, c30: 4 }, null);
    const c = buildBitcoinContent({ crypto: market([btc, ...alts(30, 20, 4)], { usdtKrw: undefined, fearGreed: undefined }) });
    expectClean(c);
    expect(c.priceSource).toBe("global");
    expect(c.priceKrw).toBe(btc.priceKrw);
    expect(c.upbitChangePct).toBeUndefined();
    expect(c.decomposition).toBeNull();
    expect(c.usdtPremiumPct).toBeUndefined();
    expect(c.signal.enoughData).toBe(false);
    expect(c.impacts.some((i) => i.audience.includes("업비트"))).toBe(false);
    expect(c.summary[0]).toContain("내렸습니다");
  });

  it("survives a coin with only the required fields", () => {
    const bare = coin({ id: "bitcoin", symbol: "BTC", nameKo: "비트코인", rank: 1, priceUsd: 50_000 });
    const c = buildBitcoinContent({ crypto: market([bare], { fearGreed: undefined, usdtKrw: undefined, upbit: [] }), krwHistory: null, longUsd: null, fxChangePct: null });
    expectClean(c);
    expect(c.halving.estimated).toBe(false);
    expect(c.altStrength).toBeNull();
  });

  it("returns a friendly fallback when the data is missing", () => {
    for (const crypto of [null, market([])]) {
      const c = buildBitcoinContent({ crypto });
      expectClean(c);
      expect(c.btc).toBeNull();
      expect(c.priceSource).toBeNull();
      expect(c.insights).toEqual([]);
      expect(c.impacts).toEqual([]);
      expect(c.faq.length).toBeGreaterThanOrEqual(4);
      expect(c.summary[0]).toContain("불러오지 못했습니다");
    }
  });
});

describe("buildCryptoMarketContent", () => {
  it("describes breadth, kimchi and alt strength from the data", () => {
    const btc = btcCoin({ c24: 1, c7: 2, c30: 3 });
    const crypto = market([btc, usdt, ...alts(30, 9, 3)]);
    const c = buildCryptoMarketContent(crypto);
    expectClean(c);
    expect(c.breadth?.n24).toBe(31);
    expect(c.altStrength?.pct).toBeCloseTo(30, 10);
    expect(c.kimchi?.high).toHaveLength(5);
    expect(c.usdtPremiumPct).toBeCloseTo(1, 10);
    expect(c.totalMcapKrw).toBe(1.7e12 * USDKRW);
    expect(c.summary[0]).toContain("올랐습니다");
    expect(c.summary[1]).toContain("31개");
    expect(c.upbitTop10SharePct).toBeGreaterThan(0);
    expect(c.impacts.length).toBeGreaterThanOrEqual(3);
    expect(c.faq.some((f) => f.a.includes("2029-01-01"))).toBe(true);
  });

  it("stays truthful when everything falls and there is no Upbit data", () => {
    const btc = { ...btcCoin({ c24: -6, c7: -10, c30: -20 }, null) };
    const down = alts(30, 0, -20).map((a) => ({ ...a, change24h: -3, change7d: -8, upbitKrw: undefined, kimchiPct: undefined }));
    const crypto = market([btc, ...down], { upbit: [], usdtKrw: undefined });
    crypto.global.mcapChange24h = -5.2;
    const c = buildCryptoMarketContent(crypto);
    expectClean(c);
    expect(c.summary[0]).toContain("내렸습니다");
    expect(c.summary[1]).toContain("대부분이 내린 장");
    expect(c.summary[2]).toContain("표시하지 않습니다");
    expect(c.kimchi?.count).toBe(0);
    expect(c.upbitTop10SharePct).toBeUndefined();
  });

  it("flat market wording", () => {
    const crypto = market([btcCoin({ c24: 0, c7: 0, c30: 0 })]);
    crypto.global.mcapChange24h = 0.01;
    const c = buildCryptoMarketContent(crypto);
    expectClean(c);
    expect(c.summary[0]).toContain("거의 변동이 없습니다");
    expect(c.summary[1]).toContain("비슷한 장");
    expect(c.breadth?.down24).toBe(0);
  });

  it("returns a fallback for null / empty data", () => {
    for (const d of [null, market([])]) {
      const c = buildCryptoMarketContent(d);
      expectClean(c);
      expect(c.breadth).toBeNull();
      expect(c.insights).toEqual([]);
      expect(c.faq.length).toBeGreaterThanOrEqual(3);
    }
  });
});

describe("buildCoinContent", () => {
  const btc = btcCoin({ c24: 1, c7: -3, c30: -10 });
  const xrp = listed(
    { id: "ripple", symbol: "XRP", nameKo: "리플", rank: 4, priceUsd: 0.75, marketCapUsd: 4.5e10, volumeUsd: 9e9, change24h: 4, change7d: -1, change30d: -4, change1y: 30, athUsd: 3.65, athChangePct: -79.5, athDate: "2025-07-18T00:00:00.000Z", circulatingSupply: 6e10, maxSupply: 1e11, high24hUsd: 0.78, low24hUsd: 0.7, upbitWarning: true },
    3.2,
  );
  const crypto = market([btc, usdt, xrp, ...alts(30, 10, -10).map((a, i) => ({ ...a, rank: i + 5 }))]);

  it("regular listed coin: relative performance, turnover, kimchi and a signal", () => {
    const c = buildCoinContent({ coin: xrp, crypto, krwHistory: daily(200, 1000, 0.1) });
    expectClean(c);
    expect(c.isStable).toBe(false);
    expect(c.priceSource).toBe("upbit");
    expect(c.priceKrw).toBe(xrp.upbitKrw);
    expect(c.relative).toHaveLength(3);
    expect(c.relative[0].diff).toBeCloseTo(3, 10);
    expect(c.relative[2].diff).toBeCloseTo(6, 10);
    expect(c.turnoverPct).toBeCloseTo(20, 10);
    expect(c.signal?.enoughData).toBe(true);
    expect(c.overview.length).toBeGreaterThanOrEqual(3);
    expect(c.insights.length).toBeGreaterThanOrEqual(6);
    expect(c.impacts.length).toBeGreaterThanOrEqual(3);
    expect(c.faq.length).toBeGreaterThanOrEqual(5);
    expect(c.summary[0]).toContain("리플은");
    expect(c.summary[0]).toContain("올랐습니다");
    // the 24h change is the global USD move, not the Upbit KRW move shown in the hero
    expect(c.summary[0]).toContain("달러 가격은 24시간 동안");
    // a premium is a price gap, not an up/down factor
    expect(c.insights.find((i) => i.title.startsWith("김치프리미엄"))?.tone).toBe("flat");
    // "최고가에 샀다면" is a profit/loss, never a negative "평가액"
    expect(allText(c)).not.toMatch(/평가액은 [-+]/);
    expect(c.summary[1]).toContain("비트코인보다 6.00%p 높은 성과");
    expect(c.insights.some((i) => i.title.includes("유의종목"))).toBe(true);
    expect(c.faq.find((f) => f.q.includes("전망"))?.a).toContain("투자 권유가 아닙니다");
    expect(c.impacts[0].title).toContain("비싸게");
  });

  it("falling coin underperforming BTC, without history", () => {
    const weak = { ...xrp, change24h: -8, change7d: -20, change30d: -35, kimchiPct: -2, upbitKrw: xrp.priceKrw * 0.98, upbitWarning: false };
    const c = buildCoinContent({ coin: weak, crypto, krwHistory: null });
    expectClean(c);
    expect(c.signal).toBeNull();
    expect(c.summary[0]).toContain("내렸습니다");
    expect(c.summary[1]).toContain("낮은 성과");
    expect(c.impacts[0].title).toContain("싸게");
    expect(c.impacts[0].sentiment).toBe("positive");
    expect(c.hold7dPct).toBe(-20);
    expect(c.faq.find((f) => f.q.includes("전망"))?.a).toContain("이력이 없어");
  });

  it("coin not listed on Upbit shows the converted price and no kimchi copy", () => {
    const hype = coin({ id: "hyperliquid", symbol: "HYPE", nameKo: "하이퍼리퀴드", rank: 12, priceUsd: 30, change24h: 0, change7d: 0.2, change30d: -10 });
    const c = buildCoinContent({ coin: hype, crypto });
    expectClean(c);
    expect(c.priceSource).toBe("global");
    expect(c.priceKrw).toBe(30 * USDKRW);
    expect(c.summary[0]).toContain("거의 변동이 없습니다");
    expect(c.summary[2]).toContain("환산가");
    expect(c.faq.some((f) => f.q.includes("원화 가격은 어떻게"))).toBe(true);
    expect(c.faq.some((f) => f.q.includes("김치프리미엄은 얼마"))).toBe(false);
    expect(c.impacts[0].sentiment).toBe("neutral");
  });

  it("coin with only the required fields", () => {
    const bare = coin({ id: "bare", symbol: "BARE", rank: 99, priceUsd: 0.000012, marketCapUsd: 0, volumeUsd: 0 });
    const c = buildCoinContent({ coin: bare, crypto: market([bare], { fearGreed: undefined, usdtKrw: undefined, upbit: [] }) });
    expectClean(c);
    expect(c.relative).toEqual([]);
    expect(c.turnoverPct).toBeUndefined();
    expect(c.hold7dPct).toBeUndefined();
  });

  it("stablecoin: peg and premium instead of trend", () => {
    const c = buildCoinContent({ coin: usdt, crypto, krwHistory: daily(200, 1400, 0) });
    expectClean(c);
    expect(c.isStable).toBe(true);
    expect(c.signal).toBeNull();
    expect(c.relative).toEqual([]);
    expect(c.pegDeviationPct).toBeCloseTo(0.04, 6);
    expect(c.summary[0]).toContain("스테이블코인");
    expect(c.summary[0]).toContain("테더는");
    expect(c.summary[1]).toContain("높습니다");
    expect(c.faq.some((f) => f.q.includes("1달러"))).toBe(true);
    expect(c.faq.some((f) => f.q.includes("전망"))).toBe(false);
    expect(allText(c)).not.toContain("추세 점수");
  });

  it("stablecoin below peg and not on Upbit", () => {
    const usdc = coin({ id: "usd-coin", symbol: "USDC", nameKo: "USD코인", rank: 6, priceUsd: 0.991, isStable: true });
    const c = buildCoinContent({ coin: usdc, crypto });
    expectClean(c);
    expect(c.summary[0]).toContain("낮습니다");
    expect(c.summary[1]).toContain("표시하지 않습니다");
    expect(c.insights[0].title).toContain("이탈 폭 확대");
  });

  it("bitcoin itself compares against the whole market", () => {
    const c = buildCoinContent({ coin: btc, crypto });
    expectClean(c);
    expect(c.relative).toEqual([]);
    expect(c.insights[0].title).toContain("전체 시총");
  });

  it("every FAQ set carries the dated tax note", () => {
    expect(CRYPTO_TAX_NOTE).toContain("2029-01-01 시행(2026-12-02 국회 본회의 통과 기준, 공포 여부 확인 필요)");
    expect(buildCoinContent({ coin: xrp, crypto }).faq.at(-1)?.a).toBe(CRYPTO_TAX_NOTE);
  });
});
