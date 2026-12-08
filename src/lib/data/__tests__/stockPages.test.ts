import { describe, expect, it } from "vitest";
import { KR_STOCK_PAGES, STOCK_PAGES, STOCK_PAGE_LINKS, US_STOCK_PAGES, parseStockSlug, sectorPeers, stockHref } from "../stockPages";

describe("stock page universe", () => {
  it("has ~30+ KR and ~30+ US pages with unique slugs", () => {
    expect(KR_STOCK_PAGES.length).toBeGreaterThanOrEqual(30);
    expect(US_STOCK_PAGES.length).toBeGreaterThanOrEqual(30);
    expect(new Set(STOCK_PAGES.map((d) => d.slug)).size).toBe(STOCK_PAGES.length);
    expect(STOCK_PAGE_LINKS).toHaveLength(STOCK_PAGES.length);
    // duplicate share classes are excluded
    expect(US_STOCK_PAGES.some((d) => d.symbol === "GOOG" || d.symbol === "BRK-A")).toBe(false);
  });

  it("KR slugs are 6-digit codes, US slugs lowercase tickers", () => {
    for (const d of KR_STOCK_PAGES) expect(d.slug).toMatch(/^\d{6}$/);
    for (const d of US_STOCK_PAGES) expect(d.slug).toBe(d.ticker.toLowerCase());
  });
});

describe("parseStockSlug", () => {
  it("accepts canonical slugs", () => {
    expect(parseStockSlug("005930")).toMatchObject({ canonical: true, def: { name: "삼성전자", market: "KR" } });
    expect(parseStockSlug("nvda")).toMatchObject({ canonical: true, def: { ticker: "NVDA", market: "US" } });
    expect(parseStockSlug("brk-b")).toMatchObject({ canonical: true, def: { ticker: "BRK-B" } });
  });

  it("maps alternative spellings to the canonical page", () => {
    expect(parseStockSlug("NVDA")).toMatchObject({ canonical: false, def: { slug: "nvda" } });
    expect(parseStockSlug("005930.KS")).toMatchObject({ canonical: false, def: { slug: "005930" } });
    expect(parseStockSlug("brk.b")).toMatchObject({ canonical: false, def: { slug: "brk-b" } });
    expect(parseStockSlug("%4E%56%44%41")).toMatchObject({ def: { slug: "nvda" } });
  });

  it("rejects unknown or malformed input", () => {
    for (const s of ["nope", "", "123456", "../etc", "005930; drop", "a".repeat(30), "%E0%A4%A", "naver"]) expect(parseStockSlug(s)).toBeNull();
    expect(parseStockSlug(undefined)).toBeNull();
  });
});

describe("stockHref / sectorPeers", () => {
  it("links from codes, tickers and asset keys", () => {
    expect(stockHref("005930")).toBe("/stocks/005930");
    expect(stockHref("kr:000660")).toBe("/stocks/000660");
    expect(stockHref("us:NVDA")).toBe("/stocks/nvda");
    expect(stockHref("TSLA")).toBe("/stocks/tsla");
    expect(stockHref("GOOG")).toBeUndefined();
    expect(stockHref("ZZZZ")).toBeUndefined();
    expect(stockHref(undefined)).toBeUndefined();
  });

  it("peers share market and sector and exclude self", () => {
    const sam = parseStockSlug("005930")!.def;
    const peers = sectorPeers(sam);
    expect(peers.map((p) => p.name)).toContain("SK하이닉스");
    expect(peers.every((p) => p.market === "KR" && p.sector === sam.sector && p.slug !== sam.slug)).toBe(true);
  });
});
