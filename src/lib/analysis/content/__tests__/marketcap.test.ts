import { describe, expect, it } from "vitest";
import type { AssetCap, MarketCapData } from "../../../types";
import { buildMarketCapContent, capFacts, capText, countryMeta, ratioText, worldRank } from "../marketcap";

const FX = 1400;
function cap(key: string, name: string, kind: AssetCap["kind"], usd: number, changePct: number, more: Partial<AssetCap> = {}): AssetCap {
  return { key, name, kind, marketCapUsd: usd, marketCapKrw: usd * FX, price: 100, priceCurrency: "USD", changePct, ...more };
}

function make(dir: number): MarketCapData {
  const gold = cap("gold", "금", "commodity", 26e12, dir * 0.4, { estimated: true, country: "Global", href: "/gold", price: 3700 });
  const silver = cap("silver", "은", "commodity", 2.6e12, dir * 0.8, { estimated: true, country: "Global" });
  const us = [
    cap("us:NVDA", "엔비디아", "stock", 5.2e12, dir * 2, { country: "US", symbol: "NVDA" }),
    cap("us:AAPL", "애플", "stock", 5e12, dir * 0.5, { country: "US", symbol: "AAPL" }),
    cap("us:MSFT", "마이크로소프트", "stock", 4e12, dir * 0.3, { country: "US", symbol: "MSFT" }),
    cap("us:GOOGL", "알파벳(구글)", "stock", 3.5e12, dir * 0.2, { country: "US", symbol: "GOOGL" }),
    cap("us:AMZN", "아마존", "stock", 2.5e12, -dir * 0.1, { country: "US", symbol: "AMZN" }),
  ];
  const kr = [
    cap("kr:005930", "삼성전자", "stock", 4e11, dir * 1.1, { country: "KR", symbol: "005930", estimated: true, priceCurrency: "KRW" }),
    cap("kr:000660", "SK하이닉스", "stock", 2e11, dir * 1.9, { country: "KR", symbol: "000660", estimated: true, priceCurrency: "KRW" }),
    cap("kr:373220", "LG에너지솔루션", "stock", 1e11, -dir * 0.6, { country: "KR", symbol: "373220", estimated: true, priceCurrency: "KRW" }),
  ];
  const crypto = [
    cap("coin:bitcoin", "비트코인", "crypto", 1.8e12, dir * 3, { symbol: "BTC", href: "/crypto/bitcoin" }),
    cap("coin:ethereum", "이더리움", "crypto", 3e11, dir * 4, { symbol: "ETH", href: "/crypto/ethereum" }),
    cap("coin:tether", "테더", "crypto", 1.5e11, 0, { symbol: "USDT", href: "/crypto/tether" }),
  ];
  const world = [gold, silver, ...us, ...kr, ...crypto.filter((c) => c.symbol !== "USDT")].sort((a, b) => b.marketCapUsd - a.marketCapUsd).slice(0, 10);
  return { world, us, kr, crypto, usdkrw: FX, status: { source: "test", fetchedAt: 1796580415, stale: false } };
}

const allText = (c: ReturnType<typeof buildMarketCapContent>) =>
  [...c.summary, ...c.insights.flatMap((i) => [i.title, i.body]), ...c.impacts.flatMap((i) => [i.audience, i.title, i.body, i.metric ?? ""]), ...c.faq.flatMap((f) => [f.q, f.a])].join("\n");

describe("helpers", () => {
  it("ratioText switches between 배 and % 수준", () => {
    expect(ratioText(26, 5.2)).toBe("5.0배");
    expect(ratioText(1.8, 26)).toBe("6.9% 수준");
    expect(ratioText(0.01, 26)).toBe("0.04% 수준");
    expect(ratioText(13, 26)).toBe("50% 수준");
    expect(ratioText(1, 0)).toBe("-");
  });
  it("capText / countryMeta / worldRank", () => {
    expect(capText({ marketCapKrw: 7.28e15, marketCapUsd: 5.2e12 })).toBe("7,280조원(5.2조 달러)");
    expect(countryMeta("KR")).toEqual({ flag: "🇰🇷", name: "한국" });
    expect(countryMeta(undefined).name).toBe("글로벌");
    expect(countryMeta("BR").name).toBe("BR");
    const d = make(1);
    expect(worldRank(d, "gold")).toBe(1);
    expect(worldRank(d, "coin:bitcoin")).toBe(8);
    expect(worldRank(d, "nope")).toBeUndefined();
    expect(worldRank(null, "gold")).toBeUndefined();
  });
  it("capFacts computes ranks, totals and breadth", () => {
    const f = capFacts(make(1));
    expect(f.top?.key).toBe("gold");
    expect(f.topCompany?.key).toBe("us:NVDA");
    expect(f.btcRank).toBe(8);
    expect(f.krTopRank).toBe(9);
    expect(f.cryptoCount).toBe(3);
    expect(f.cryptoTotalUsd).toBeCloseTo(2.25e12);
    expect(f.up + f.down + f.flat).toBe(10);
    expect(f.counts).toMatchObject({ stockUs: 5, stockKr: 1, crypto: 2, commodity: 2 });
    expect(capFacts(null)).toMatchObject({ top: undefined, cryptoCount: 0, up: 0, down: 0 });
  });
});

describe("buildMarketCapContent", () => {
  it.each([
    ["up", 1],
    ["down", -1],
    ["flat", 0],
  ])("builds computed comparisons when markets are %s", (_n, dir) => {
    const c = buildMarketCapContent(make(dir));
    const text = allText(c);
    expect(c.summary[0]).toContain("1위는 금(추정)");
    expect(c.summary[0]).toContain("기업 중 1위는 엔비디아");
    expect(text).toContain("금 시총은 1위 기업 엔비디아의 5.0배");
    expect(text).toContain("비트코인은 세계 자산 8위");
    expect(text).toContain("삼성전자, 세계 자산 9위 (추정)");
    expect(text).toContain("코인 상위 3개 합계는 애플의 45% 수준");
    // 1·2위 share of tracked KR caps: (4+2)/7
    expect(text).toContain("85.7%");
    expect(c.impacts).toHaveLength(4);
    // particles after "…원": "원으로", never "원로"
    expect(text).not.toMatch(/원로[,s]/);
    // comparison cards are background facts, not up/down factors
    for (const i of c.insights.filter((x) => x.kind === "context")) expect(i.tone).toBe("flat");
    expect(c.faq.length).toBeGreaterThanOrEqual(5);
    const breadth = c.insights.find((i) => i.kind === "why");
    expect(breadth?.tone).toBe(dir > 0 ? "up" : dir < 0 ? "down" : "flat");
    const gold = c.impacts.find((i) => i.href === "/gold");
    expect(gold?.sentiment).toBe(dir > 0 ? "positive" : dir < 0 ? "negative" : "neutral");
    expect(text).not.toMatch(/undefined|NaN|Infinity|null/);
  });

  it("stays true when bitcoin or the Korean leader is outside the world list", () => {
    const d = make(1);
    const c = buildMarketCapContent({ ...d, world: d.world.filter((a) => a.country !== "KR" && a.kind !== "crypto") });
    const text = allText(c);
    expect(text).toContain("비트코인은 세계 상위 7위 밖");
    expect(text).toContain("세계 상위 7위 밖 (추정)");
    expect(text).not.toMatch(/세계 자산 undefined위/);
  });

  it("always labels estimates", () => {
    const c = buildMarketCapContent(make(1));
    expect(c.summary[2]).toContain("추정");
    expect(c.faq.find((f) => f.q.includes("금 시가총액"))?.a).toMatch(/220,000톤\(추정\)/);
    expect(c.faq.find((f) => f.q.includes("코스피 시가총액 1위"))?.a).toContain("추정");
  });

  it("returns a friendly fallback for null / empty data", () => {
    for (const input of [null, undefined, { ...make(1), world: [], us: [], kr: [], crypto: [] }]) {
      const c = buildMarketCapContent(input);
      expect(c.summary[0]).toContain("불러오지 못했습니다");
      expect(c.insights).toEqual([]);
      expect(c.impacts).toEqual([]);
      expect(c.faq.length).toBeGreaterThanOrEqual(5);
      expect(allText(c)).not.toMatch(/undefined|NaN/);
    }
  });
});
