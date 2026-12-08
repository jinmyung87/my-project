import { describe, expect, it } from "vitest";
import type { Coin } from "../../../types";
import {
  COIN_QTY,
  buildCoinQtyContent,
  buildCoinQtyView,
  coinQtyDescription,
  coinQtyKeywords,
  coinQtyParams,
  coinQtySitemapEntries,
  coinQtyTitle,
  fractionWords,
  krwWords,
  parseQtySlug,
  qtyLabel,
  qtyPath,
  qtySlug,
  qtyText,
} from "../coinqty";
import { buildAltSeasonContent, buildHeatmapContent, heatmapSitemapEntries } from "../heatmap";
import { computeAltSeason } from "../../heatmap/altseason";
import { coinTiles } from "../../heatmap/tiles";

const BAD = /NaN|Infinity|undefined|은\(는\)|이\(가\)|을\(를\)|과\(와\)|\bnull\b/;

describe("qty slugs", () => {
  it("parses canonical curated slugs only", () => {
    expect(parseQtySlug("bitcoin", "qty-0.1")?.amount).toBe(0.1);
    expect(parseQtySlug("ripple", "qty-10000")?.amount).toBe(10000);
    expect(parseQtySlug("shiba-inu", "qty-100000000")?.amount).toBe(1e8);
    for (const bad of ["qty-0.10", "qty-.1", "qty-00.1", "qty-1e-1", "qty-0,1", "0.1", "qty-0.3", "QTY-0.1", "qty-+1", "qty-1.", "qty-01", "qty-10000.0"]) {
      expect(parseQtySlug("bitcoin", bad)).toBeNull();
    }
    expect(parseQtySlug("ripple", "qty-0.1")).toBeNull();
    expect(parseQtySlug("unknown-coin", "qty-1")).toBeNull();
  });

  it("round-trips every curated amount and has unique params", () => {
    const params = coinQtyParams();
    expect(params.length).toBe(COIN_QTY.reduce((s, d) => s + d.amounts.length, 0));
    expect(new Set(params.map((p) => `${p.id}/${p.qty}`)).size).toBe(params.length);
    for (const d of COIN_QTY) {
      expect([...d.amounts].sort((a, b) => a - b)).toEqual([...d.amounts]);
      for (const a of d.amounts) {
        expect(parseQtySlug(d.id, qtySlug(a))?.amount).toBe(a);
        expect(qtyPath(d.id, a)).toBe(`/crypto/${d.id}/qty-${a}`);
      }
    }
    expect(coinQtySitemapEntries().length).toBe(params.length);
  });

  it("labels and words", () => {
    expect(qtyText(0.1)).toBe("0.1개");
    expect(qtyText(10000)).toBe("1만개");
    expect(qtyText(1e9)).toBe("10억개");
    expect(qtyText(1000)).toBe("1000개");
    expect(qtyLabel(COIN_QTY[0], 0.1)).toBe("비트코인 0.1개");
    expect(krwWords(135_204_321)).toBe("1억 3,520만원");
    expect(krwWords(8_450)).toBe("8,450원");
    expect(krwWords(99_999_999)).toBe("1억원");
    expect(krwWords(250_000)).toBe("25만원");
    expect(fractionWords(0.1)).toBe("10분의 1");
    expect(fractionWords(0.005)).toBe("200분의 1");
    expect(fractionWords(2)).toBeNull();
  });
});

function coin(p: Partial<Coin> & { id: string; symbol: string; rank: number }): Coin {
  return {
    name: p.symbol,
    nameKo: p.symbol,
    priceUsd: 1,
    priceKrw: 1400,
    marketCapUsd: 1e9 / p.rank,
    volumeUsd: 1,
    change24h: 1.2,
    change7d: -3.4,
    change30d: 5.6,
    change1y: 80,
    circulatingSupply: 19_900_000,
    ...p,
  } as Coin;
}

const USDKRW = 1400;
const btc = coin({ id: "bitcoin", symbol: "BTC", nameKo: "비트코인", rank: 1, priceUsd: 90_000, priceKrw: 90_000 * USDKRW, upbitKrw: 127_000_000, kimchiPct: 0.79, maxSupply: 21_000_000 });
const xrp = coin({ id: "ripple", symbol: "XRP", nameKo: "리플", rank: 4, priceUsd: 2, priceKrw: 2800, upbitKrw: 2790, kimchiPct: -0.36, change24h: -2.5, circulatingSupply: 60e9 });
const sol = coin({ id: "solana", symbol: "SOL", nameKo: "솔라나", rank: 6, priceUsd: 130, priceKrw: 130 * USDKRW });
const flat = coin({ id: "dogecoin", symbol: "DOGE", nameKo: "도지코인", rank: 9, priceUsd: 0.2, priceKrw: 280, change24h: 0.01, change7d: undefined, change30d: undefined, change1y: undefined });
const coins = [btc, xrp, sol, flat];

describe("coin qty view & content", () => {
  it("computes Upbit / global values, kimchi gap and past values", () => {
    const v = buildCoinQtyView(parseQtySlug("bitcoin", "qty-0.1")!, btc, coins, USDKRW, 1_765_000_000);
    expect(v.upbitValue).toBeCloseTo(12_700_000, 6);
    expect(v.globalValue).toBeCloseTo(0.1 * 90_000 * USDKRW, 6);
    expect(v.kimchiDiff).toBeCloseTo(12_700_000 - 12_600_000, 6);
    expect(v.compare.map((c) => c.label)).toEqual(["24시간 전", "7일 전", "30일 전", "1년 전"]);
    const d1 = v.compare[0];
    expect(d1.value * 1.012).toBeCloseTo(v.globalValue, 4);
    expect(v.rows.find((r) => r.current)?.amount).toBe(0.1);
    expect(v.others.map((o) => o.id)).toEqual(["ripple", "solana", "dogecoin"]);
  });

  it.each([
    ["bitcoin", "qty-0.1", btc],
    ["bitcoin", "qty-1", btc],
    ["bitcoin", "qty-10", btc],
    ["ripple", "qty-10000", xrp],
    ["solana", "qty-0.5", sol],
    ["dogecoin", "qty-1000", flat],
  ] as const)("writes clean, amount-specific text for %s %s", (id, slug, c) => {
    const t = parseQtySlug(id, slug)!;
    const v = buildCoinQtyView(t, c, coins, USDKRW, 1_765_000_000);
    const content = buildCoinQtyContent(v);
    const all = [...content.summary, ...content.notes.flatMap((n) => [n.title, n.body]), ...content.faq.flatMap((f) => [f.q, f.a]), coinQtyTitle(v, t), coinQtyDescription(v, t), ...coinQtyKeywords(t)].join("\n");
    expect(all).not.toMatch(BAD);
    expect(content.summary[0]).toContain(qtyLabel(t.def, t.amount));
    if (c === btc && t.amount === 0.1) expect(all).toContain("10,000,000사토시");
    if (c === sol) expect(all).toContain("업비트 원화 시세가 없어");
  });

  it("falls back gracefully without data", () => {
    const t = parseQtySlug("ripple", "qty-100")!;
    expect(coinQtyTitle(null, t)).toBe("리플 100개 가격 — XRP 원화 환산");
    expect(coinQtyDescription(null, t)).not.toMatch(BAD);
  });
});

describe("heatmap & alt-season content", () => {
  it("builds clean text", () => {
    const alts = Array.from({ length: 30 }, (_, i) => coin({ id: `a${i}`, symbol: `A${i}`, nameKo: `알트${i}`, rank: i + 2, change30d: i - 10 }));
    const all = [btc, ...alts];
    const alt = computeAltSeason(all);
    const a = buildAltSeasonContent({ alt, btcDominance: 58.2, ethDominance: 11.9, mcapChange24h: -1.2, btcShareTop: 66 });
    const h = buildHeatmapContent({ coins: coinTiles(all, USDKRW, 50), kr: [], us: [], world: [] }, 58.2);
    const text = [...a.summary, ...a.insights.flatMap((x) => [x.title, x.body]), ...a.faq.flatMap((f) => [f.q, f.a]), ...h.summary, ...h.insights.flatMap((x) => [x.title, x.body]), ...h.faq.flatMap((f) => [f.q, f.a])].join("\n");
    expect(text).not.toMatch(BAD);
    expect(a.summary[0]).toMatch(/지수\(30일 기준\)는 \d+(으로|로) '/);
    const none = buildAltSeasonContent({ alt: null });
    expect(none.summary.join(" ")).not.toMatch(BAD);
    expect(heatmapSitemapEntries().map((e) => e.url.replace(/^https?:\/\/[^/]+/, ""))).toEqual(["/heatmap", "/crypto/altseason"]);
  });
});
