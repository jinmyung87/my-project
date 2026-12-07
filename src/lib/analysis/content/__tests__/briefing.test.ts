import { describe, expect, it } from "vitest";
import type { Coin, CryptoData, CurrencyDef, DataStatus, FxData, FxRate, GoldData, Point, Quote, StockData } from "../../../types";
import { briefingMovers, briefingSignals, buildBriefing, topMover } from "../briefing";

const DAY = 86400;
/** 2026-12-07 00:30 UTC = 09:30 KST */
const NOW = Date.UTC(2026, 11, 7, 0, 30) / 1000;
const status: DataStatus = { source: "test", fetchedAt: NOW, stale: false };

/** n daily closes ending at `last`, with a drift per day and a small deterministic wiggle (≈ ±amp) */
function series(n: number, last: number, drift = 0, amp = 0.004): Point[] {
  const raw = Array.from({ length: n }, (_, i) => Math.exp(drift * i + amp * Math.sin(i * 1.7) + amp * Math.cos(i * 0.9)));
  const k = last / raw[n - 1];
  return raw.map((v, i) => [NOW - (n - 1 - i) * DAY, v * k] as Point);
}

function quote(key: string, name: string, price: number, changePct: number, currency: string, history?: Point[]): Quote {
  return { key, symbol: key, name, price, change: price - price / (1 + changePct / 100), changePct, currency, time: NOW, history };
}

const usdDef: CurrencyDef = { code: "USD", name: "미국 달러", country: "미국", flag: "", unit: 1, cashSpread: 0.0175, wireSpread: 0.01, slug: "usd", keywords: [] };

function fxRate(def: CurrencyDef, price: number, changePct: number, history?: Point[]): FxRate {
  const q = quote(def.code.toLowerCase(), def.name, price, changePct, "KRW", history);
  return { ...q, code: def.code, unit: def.unit, cashBuy: price * 1.0175, cashSell: price * 0.9825, wireSend: price * 1.01, wireReceive: price * 0.99, def };
}

function fxData(changePct: number, dxyPct = changePct, drift = 0): FxData {
  const usd = fxRate(usdDef, 1470.5, changePct, series(260, 1470.5, drift));
  const jpy = fxRate({ ...usdDef, code: "JPY", name: "일본 엔", unit: 100, slug: "jpy" }, 945.2, -0.1);
  return { usd, rates: [usd, jpy], dxy: quote("dxy", "달러인덱스", 99.12, dxyPct, "pt"), status };
}

function goldData(intlPct: number, fxPct: number, drift = 0): GoldData {
  const krwPerDon = 700_000;
  return {
    intl: quote("gold", "국제 금", 4200, intlPct, "USD"),
    silver: quote("silver", "국제 은", 58.2, 0.4, "USD"),
    usdkrw: quote("usdkrw", "원/달러 환율", 1470.5, fxPct, "KRW"),
    krwPerGram: krwPerDon / 3.75,
    krwPerDon,
    donChangePct: ((1 + intlPct / 100) * (1 + fxPct / 100) - 1) * 100,
    donHistory: series(260, krwPerDon, drift, 0.006),
    retail: { buyLow: 1, buyHigh: 2, sellLow: 1, sellHigh: 2 },
    status,
  };
}

function cryptoData(change24h: number, opts: { kimchi?: number; fg?: number } = {}): CryptoData {
  const priceUsd = 90_000;
  const usdkrw = 1470.5;
  const kimchi = opts.kimchi ?? 1.2;
  const hourly = Array.from({ length: 168 }, (_, i) => priceUsd * (1 + 0.004 * Math.sin(i * 1.3)));
  const btc: Coin = {
    id: "bitcoin",
    symbol: "BTC",
    name: "Bitcoin",
    nameKo: "비트코인",
    rank: 1,
    priceUsd,
    priceKrw: priceUsd * usdkrw,
    upbitKrw: priceUsd * usdkrw * (1 + kimchi / 100),
    kimchiPct: kimchi,
    change24h,
    marketCapUsd: 1.8e12,
    volumeUsd: 5e10,
    sparkline7d: hourly,
  };
  const fg = opts.fg ?? 50;
  return {
    coins: [btc],
    global: { totalMcapUsd: 3.1e12, totalVolumeUsd: 1e11, btcDominance: 58.3, ethDominance: 11.2, mcapChange24h: change24h / 2 },
    fearGreed: { value: fg, label: "x", labelKo: fg <= 25 ? "극단적 공포" : fg >= 75 ? "극단적 탐욕" : "중립", history: [] },
    usdkrw,
    usdtKrw: usdkrw * 1.004,
    upbit: [],
    trending: [],
    status,
  };
}

function stockData(kospiPct: number, spxPct: number, vix = 15, drift = 0): StockData {
  const indices = [
    quote("kospi", "코스피", 4100.05, kospiPct, "pt", series(260, 4100.05, drift, 0.007)),
    quote("kosdaq", "코스닥", 930.4, kospiPct / 2, "pt"),
    quote("spx", "S&P 500", 6850.2, spxPct, "pt", series(260, 6850.2, drift, 0.006)),
    quote("nasdaq", "나스닥", 23500.1, spxPct * 1.2, "pt"),
    quote("vix", "VIX 공포지수", vix, -1, "pt"),
  ];
  return { indices, kr: [], us: [], usGainers: [], usLosers: [], usActives: [], macro: { usdkrw: quote("usdkrw", "원/달러 환율", 1470.5, 0, "KRW"), vix: indices[4] }, status };
}

const BANNED = /추천|매수하|매도하|사야|팔아야|놓치|호재|작전|세력|보장|undefined|NaN|Infinity/;

function allText(b: ReturnType<typeof buildBriefing>): string {
  return [b.headline, ...b.summary, ...b.sections.flatMap((s) => s.lines), ...b.watch].join("\n");
}

describe("buildBriefing", () => {
  it("describes a rising day with matching words and tones", () => {
    const b = buildBriefing({ fx: fxData(0.42), gold: goldData(0.8, 0.42), crypto: cryptoData(3.1), stocks: stockData(1.1, 0.6) });
    expect(b.date).toBe(NOW);
    expect(b.dateKey).toBe("2026-12-07");
    expect(b.sections.map((s) => s.key)).toEqual(["fx", "gold", "crypto", "stocks"]);
    for (const s of b.sections) {
      expect(s.tone).toBe("up");
      expect(s.lines.length).toBeGreaterThanOrEqual(2);
      expect(s.lines.length).toBeLessThanOrEqual(4);
      expect(s.href.startsWith("/")).toBe(true);
    }
    const fx = b.sections[0].lines.join(" ");
    expect(fx).toContain("1,470.50원");
    expect(fx).toContain("0.42% 올랐습니다");
    expect(fx).toContain("같은 방향");
    expect(b.sections[1].lines.join(" ")).toContain("700,000원");
    expect(b.sections[3].lines[0]).toContain("4,100.05로 전일 대비 1.10% 올랐습니다");
    expect(b.summary).toHaveLength(3);
    expect(b.summary[1]).toContain("상승 5개, 하락 0개");
    expect(allText(b)).not.toMatch(BANNED);
    expect(allText(b)).not.toContain("내렸습니다");
  });

  it("describes a falling day with matching words and tones", () => {
    const b = buildBriefing({ fx: fxData(-0.35, 0.2), gold: goldData(-1.2, -0.35), crypto: cryptoData(-4.2), stocks: stockData(-0.9, -1.4) });
    for (const s of b.sections) expect(s.tone).toBe("down");
    const fx = b.sections[0].lines.join(" ");
    expect(fx).toContain("0.35% 내렸습니다");
    expect(fx).toContain("반대 방향");
    expect(b.sections[1].lines[0]).toContain("내렸습니다");
    expect(b.sections[2].lines[0]).toContain("4.20% 내렸습니다");
    expect(b.summary[1]).toContain("상승 0개, 하락 5개");
    expect(allText(b)).not.toMatch(BANNED);
    expect(allText(b)).not.toContain("올랐습니다");
  });

  it("describes a flat day without up/down wording", () => {
    const b = buildBriefing({ fx: fxData(0, 0), gold: goldData(0, 0), crypto: cryptoData(0), stocks: stockData(0, 0) });
    for (const s of b.sections) expect(s.tone).toBe("flat");
    expect(b.sections[0].lines[0]).toContain("변동이 거의 없었습니다");
    expect(b.summary[1]).toContain("보합 5개");
    expect(b.headline).toContain("평소 변동폭 이내");
    const t = allText(b);
    expect(t).not.toContain("올랐습니다");
    expect(t).not.toContain("내렸습니다");
    expect(t).not.toMatch(BANNED);
  });

  it("picks the headline by move size relative to each asset's own volatility", () => {
    // BTC moves most in % but gold's move is far larger relative to its usual daily range
    const d = { fx: fxData(0.05), gold: goldData(3.5, 0.05), crypto: cryptoData(1.0), stocks: stockData(0.1, 0.1) };
    const movers = briefingMovers(d);
    expect(movers.map((m) => m.key)).toEqual(["usdkrw", "gold", "btc", "kospi", "spx"]);
    for (const m of movers) expect(m.z).toBeTypeOf("number");
    expect(topMover(movers)?.key).toBe("gold");
    const b = buildBriefing(d);
    expect(b.headline).toContain("금 1돈");
    expect(b.headline).toContain("오늘 가장 큰 움직임");
    // line 1 answers "what moved most" in a full sentence; line 2 lists the rest without repeating it
    expect(b.summary[0]).toMatch(/^금 1돈이 전일 대비 [0-9.]+% 올라 /);
    expect(b.summary[0]).toContain("가장 크게 움직였습니다");
    expect(b.summary[1]).not.toContain("금 1돈");
    expect(b.summary[1]).toContain("비트코인");
    expect(b.summary.join(" ")).not.toContain("자기 변동성");
    expect(b.watch.join(" ")).toContain("금 1돈");
  });

  it("omits sections whose data is null and still returns valid text", () => {
    const b = buildBriefing({ fx: null, gold: goldData(0.3, 0.1), crypto: null, stocks: null });
    expect(b.sections.map((s) => s.key)).toEqual(["gold"]);
    expect(b.headline).toContain("금 1돈");
    expect(b.summary.every((l) => l.length > 0)).toBe(true);
    expect(b.dateKey).toBe("2026-12-07");
    expect(allText(b)).not.toMatch(BANNED);
  });

  it("returns a friendly fallback when every source is null", () => {
    const b = buildBriefing({ fx: null, gold: null, crypto: null, stocks: null });
    expect(b.date).toBe(0);
    expect(b.dateKey).toBe("");
    expect(b.sections).toEqual([]);
    expect(b.headline).toContain("불러오지 못했습니다");
    expect(b.summary).toHaveLength(3);
    expect(b.watch).toHaveLength(1);
    expect(allText(b)).not.toMatch(BANNED);
  });

  it("flags extremes in the watch list and fills with calm readings otherwise", () => {
    const hot = buildBriefing({ fx: fxData(0.1), gold: goldData(0.1, 0.1), crypto: cryptoData(-6, { kimchi: 4.5, fg: 12 }), stocks: stockData(-0.2, -0.3, 27.5) });
    const hotText = hot.watch.join("\n");
    expect(hot.watch.length).toBeGreaterThanOrEqual(3);
    expect(hot.watch.length).toBeLessThanOrEqual(5);
    expect(hotText).toContain("김치프리미엄 +4.50%");
    expect(hotText).toContain("극단적 공포");
    expect(hotText).toContain("VIX 27.50");

    const calm = buildBriefing({ fx: fxData(0.1), gold: goldData(0.1, 0.1), crypto: cryptoData(0.2, { kimchi: 0.8, fg: 50 }), stocks: stockData(0.1, 0.1, 14) });
    const calmText = calm.watch.join("\n");
    expect(calm.watch.length).toBeGreaterThanOrEqual(3);
    expect(calmText).toContain("3% 미만");
    expect(calmText).toContain("20 미만");
    expect(calmText).not.toContain("극단적 공포 구간입니다");
  });

  it("reports a 1-year high when the series trends up, and uses btcHistory for the BTC signal", () => {
    const d = { fx: fxData(0.2, 0.2, 0.002), gold: goldData(0.4, 0.2, 0.003), crypto: cryptoData(1), stocks: stockData(0.5, 0.4, 15, 0.002) };
    const without = briefingSignals(d);
    expect(without.btc.enoughData).toBe(false);
    expect(without.gold.tone).toBe("up");
    const withHist = briefingSignals({ ...d, btcHistory: series(200, 130_000_000, 0.004, 0.01) });
    expect(withHist.btc.enoughData).toBe(true);
    const b = buildBriefing({ ...d, btcHistory: series(200, 130_000_000, 0.004, 0.01) });
    expect(b.watch.join("\n")).toContain("1년 최고 부근");
    // the summary names the direction in words; raw scores stay on the cards
    expect(b.summary[2]).toContain("상승 흐름");
    expect(b.summary[2]).toContain("추세 진단");
    expect(b.summary[2]).not.toMatch(/점수|-100|[+-][0-9]+[)]/);
    expect(b.sections[2].lines.join(" ")).toContain("비트코인 추세 진단은");
  });
});
