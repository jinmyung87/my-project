import { describe, expect, it } from "vitest";
import type { Coin, FearGreed, Point, StockQuote, TrendingData, UpbitTicker } from "../../../types";
import { BANNED_PHRASES, buildTrendingContent, fearGreedContext, fmtSharePct, fmtShares, mcapKrwBySymbol, rangeTag, stockReason, trendingCoinReason, upbitReason } from "../trending";

const DAY = 86400;
const T0 = 1796000000;

function up(symbol: string, nameKo: string, changePct: number, volumeKrw24h: number, more: Partial<UpbitTicker> = {}): UpbitTicker {
  return { market: `KRW-${symbol}`, symbol, nameKo, nameEn: symbol, price: 1000, change: (1000 * changePct) / 100, changePct, volumeKrw24h, ...more };
}
function st(symbol: string, name: string, changePct: number, more: Partial<StockQuote> = {}): StockQuote {
  return { key: symbol, symbol, name, price: 50, change: 0, changePct, currency: "USD", time: T0, market: "US", marketCapKrw: 4.7e12, volume: 2_305_665, ...more };
}
const fgOf = (value: number, labelKo: string): FearGreed => ({ value, label: "x", labelKo, history: Array.from({ length: 31 }, (_, i) => [T0 + i * DAY, i === 30 ? value : 50 - (i % 5)] as Point) });

function make(dir: number): TrendingData {
  const btc = up("BTC", "비트코인", dir * 3, 3.4e11, { coinId: "bitcoin", high52: 2000, low52: 500 });
  const xrp = up("XRP", "리플", dir * 4, 2e11, { coinId: "ripple" });
  const abc = up("ABC", "에이비씨", dir * 26.7, 3.79e10, { warning: true, high52: 1010 });
  const zzz = up("ZZZ", "지지지", -18.2 + dir, 1.2e9, { low52: 990 });
  return {
    cryptoTrending: [
      { id: "official-trump", symbol: "trump", name: "Official Trump", nameKo: "오피셜 트럼프", rank: 136, priceUsd: 0.74, change24h: dir * 0.17, score: 0 },
      { id: "bitcoin", symbol: "btc", name: "Bitcoin", score: 1 },
    ],
    upbitTopVolume: [btc, xrp, abc],
    upbitGainers: [abc, xrp, btc],
    upbitLosers: [zzz, btc],
    usGainers: [st("ATRC", "AtriCure, Inc.", 23.9 + dir, { high52: 51 }), st("S", "SentinelOne", 12)],
    usLosers: [st("FRHC", "Freedom Holding", -25.4 + dir)],
    usActives: [st("NVDA", "엔비디아", dir * 7.8, { volume: 334_956_173 })],
    krMovers: [
      st("005380", "현대차", dir * 3.75, { market: "KR", currency: "KRW", mcapEstimated: true, sector: "자동차", marketCapKrw: 5.5e13, volume: undefined }),
      st("005930", "삼성전자", -dir * 1.2, { market: "KR", currency: "KRW", mcapEstimated: true, sector: "반도체" }),
      st("035420", "NAVER", 0, { market: "KR", currency: "KRW", mcapEstimated: true, sector: "인터넷" }),
    ],
    fearGreed: fgOf(dir > 0 ? 80 : dir < 0 ? 8 : 50, dir > 0 ? "극단적 탐욕" : dir < 0 ? "극단적 공포" : "중립"),
    status: { source: "test", fetchedAt: T0, stale: false },
  };
}

const allText = (c: ReturnType<typeof buildTrendingContent>) =>
  [...c.summary, ...c.insights.flatMap((i) => [i.title, i.body]), ...c.impacts.flatMap((i) => [i.audience, i.title, i.body, i.metric ?? ""]), ...c.faq.flatMap((f) => [f.q, f.a])].join("\n");

const expectClean = (text: string) => {
  for (const phrase of BANNED_PHRASES) expect(text).not.toContain(phrase);
  expect(text).not.toMatch(/undefined|NaN|Infinity|null/);
};

describe("reason strings (numbers only)", () => {
  it("upbitReason lists change, volume, rank, turnover, 52-week position and warning", () => {
    const t = up("ABC", "에이비씨", 26.7, 3.79e10, { warning: true, high52: 1010 });
    expect(upbitReason(t, { volumeRank: 3, mcapKrw: 3.79e11 })).toBe("전일 대비 +26.70% · 거래대금 379억원 · 업비트 거래대금 3위 · 시총 대비 거래대금 10.0% · 52주 최고가 부근 · 업비트 유의종목");
    expect(upbitReason(up("X", "엑스", -5, 2e9))).toBe("전일 대비 -5.00% · 거래대금 20억원");
    expect(upbitReason(up("X", "엑스", 0, 2e9), { volumeRank: 40, mcapKrw: 0 })).toBe("전일 대비 0.00% · 거래대금 20억원");
  });
  it("rangeTag", () => {
    expect(rangeTag(100, 100, 50)).toBe("52주 최고가 부근");
    expect(rangeTag(51, 100, 50)).toBe("52주 최저가 부근");
    expect(rangeTag(70, 100, 50)).toBe("52주 고점 대비 -30.0%");
    expect(rangeTag(70)).toBeUndefined();
    expect(rangeTag(0, 100, 50)).toBeUndefined();
  });
  it("trendingCoinReason / stockReason", () => {
    expect(trendingCoinReason({ id: "a", symbol: "a", name: "A", rank: 136, change24h: 0.17, score: 0 }, 0)).toBe("검색 순위 1위 · 24시간 +0.17% · 시총 136위");
    expect(trendingCoinReason({ id: "a", symbol: "a", name: "A", score: 3 }, 3)).toBe("검색 순위 4위");
    expect(stockReason(st("ATRC", "AtriCure", 23.89, { high52: 51 }))).toBe("하루 +23.89% · 시총 4.7조원 · 거래량 231만주 · 52주 최고가 부근");
    expect(stockReason(st("005380", "현대차", -3.75, { market: "KR", mcapEstimated: true, sector: "자동차", marketCapKrw: 5.5e13, volume: undefined }))).toBe("하루 -3.75% · 추정 시총 55조원 · 업종 자동차");
    expect(stockReason(st("X", "X", 0, { marketCapKrw: undefined, volume: undefined }))).toBe("하루 0.00%");
  });
  it("mcapKrwBySymbol converts global caps to KRW", () => {
    const coin = { symbol: "BTC", priceUsd: 50000, priceKrw: 70_000_000, marketCapUsd: 1e12 } as Coin;
    expect(mcapKrwBySymbol([coin]).get("BTC")).toBeCloseTo(1.4e15);
    expect(mcapKrwBySymbol(null).size).toBe(0);
  });
});

describe("small-number formatting", () => {
  it("fmtSharePct never collapses a small ratio to 0.0%", () => {
    expect(fmtSharePct(12.34)).toBe("12.3%");
    expect(fmtSharePct(0.1)).toBe("0.1%");
    expect(fmtSharePct(0.028)).toBe("0.03%");
    expect(fmtSharePct(0.001)).toBe("0.01% 미만");
    expect(fmtSharePct(0)).toBe("0.0%");
    expect(fmtSharePct(Number.NaN)).toBe("-");
  });
  it("fmtShares keeps one decimal above 1억주", () => {
    expect(fmtShares(2.64e8)).toBe("2.6억주");
    expect(fmtShares(41_890_000)).toBe("4,189만주");
    expect(fmtShares(-1)).toBe("-");
  });
});

describe("fearGreedContext", () => {
  it("describes level and 7-day change without a directional call", () => {
    const c = fearGreedContext(fgOf(8, "극단적 공포"));
    expect(c?.text).toContain("현재 8, '극단적 공포' 구간");
    expect(c?.text).toMatch(/7일 전\(\d+\)보다 \d+포인트 낮아졌습니다/);
    expect(c?.text).toContain("가격 방향을 알려 주지는 않습니다");
    expect(fearGreedContext(fgOf(80, "극단적 탐욕"))?.text).toContain("높아졌습니다");
    expect(fearGreedContext({ value: 50, label: "x", labelKo: "중립", history: [] })?.weekAgo).toBeUndefined();
    expect(fearGreedContext(null)).toBeNull();
    expect(fearGreedContext(undefined)).toBeNull();
  });
});

describe("buildTrendingContent", () => {
  it.each([
    ["up", 1],
    ["down", -1],
    ["flat", 0],
  ])("is data-only and compliant when markets are %s", (_n, dir) => {
    const d = make(dir);
    const c = buildTrendingContent(d, { coins: [{ symbol: "BTC", priceUsd: 50000, priceKrw: 70_000_000, marketCapUsd: 1e12 } as Coin] });
    const text = allText(c);
    expectClean(text);
    expect(c.summary[0]).toContain("거래대금 1위는 비트코인(BTC), 거래대금 3,400억원");
    expect(c.summary[2]).toContain("매수·매도 권유가 아닙니다");
    expect(c.insights.length).toBeGreaterThanOrEqual(5);
    expect(c.impacts.every((i) => i.sentiment === "neutral")).toBe(true);
    expect(c.faq).toHaveLength(7);
    // every insight carries at least one number from the data
    for (const i of c.insights) expect(`${i.title} ${i.body}`).toMatch(/\d/);
    expect(text).toContain("유의종목 1개");
    const share = c.insights.find((i) => i.kind === "why");
    expect(share?.tone).toBe(dir > 0 ? "up" : dir < 0 ? "down" : "flat");
  });

  it("returns a friendly fallback for null data and survives empty lists", () => {
    for (const input of [null, undefined]) {
      const c = buildTrendingContent(input);
      expect(c.summary[0]).toContain("불러오지 못했습니다");
      expect(c.insights).toEqual([]);
      expect(c.impacts).toEqual([]);
      expect(c.faq).toHaveLength(7);
      expectClean(allText(c));
    }
    const empty: TrendingData = { cryptoTrending: [], upbitTopVolume: [], upbitGainers: [], upbitLosers: [], usGainers: [], usLosers: [], usActives: [], krMovers: [], status: { source: "t", fetchedAt: T0, stale: true } };
    const c = buildTrendingContent(empty);
    expect(c.summary[0]).toContain("불러오지 못했습니다");
    expectClean(allText(c));
    const cryptoOnly = buildTrendingContent({ ...make(1), usGainers: [], usLosers: [], usActives: [], krMovers: [], fearGreed: undefined });
    expect(cryptoOnly.summary[1]).toContain("주식 순위 데이터는 지금 불러오지 못했습니다");
    expectClean(allText(cryptoOnly));
  });
});
