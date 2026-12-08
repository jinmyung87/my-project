/**
 * Cached data getters for the individual stock pages (/stocks/<ticker>). Never throw: missing data → null fields.
 *
 * Request strategy (Yahoo rate limits):
 *  - 1-year daily history for EVERY stock page symbol in one batched spark call (≈6 requests of 15 symbols),
 *    cached for hours (`stockPagesHistory`).
 *  - Live quotes: KR from the existing `sparkKr()` (shared with /stocks, minutes); US from one batched 5-day spark
 *    for all US symbols (≈3 requests, minutes). Indices / USDKRW from the shared `sparkCore()`.
 *  - Offline / failure: the bundled snapshot has no entry for the new keys → KR falls back to the 3-month `sparkKr`
 *    snapshot history, US to the `largest_market_cap` screener quote (no history). Pages then show a note.
 */
import type { MetadataRoute } from "next";
import { cacheLife } from "next/cache";
import * as C from "./cached";
import type { Fetched } from "./cached";
import { sourceLabel } from "./sourceKeys";
import { STOCK_PAGES, US_STOCK_PAGES, parseStockSlug, stockPagePath, type StockPageDef } from "./stockPages";
import { fetchSpark, type YahooSeries } from "../sources/yahoo";
import { rangeOverDays, withLatest } from "../analysis/series";
import { absoluteUrl } from "../seo";
import type { DataStatus, Point } from "../types";

const KEY_HISTORY = "yahoo:spark:stockpages:1y";
const KEY_US_QUOTES = "yahoo:spark:stockpages:us:5d";

async function safe<T>(p: Promise<T>): Promise<T | null> {
  try {
    return await p;
  } catch (e) {
    console.warn(e instanceof Error ? e.message : e);
    return null;
  }
}

/** 1y daily history for all stock-page symbols (one batched spark call). */
export async function stockPagesHistory(): Promise<Fetched<Record<string, YahooSeries>>> {
  "use cache";
  cacheLife("hours");
  return C.withFallback(KEY_HISTORY, () => fetchSpark(STOCK_PAGES.map((d) => d.symbol), "1y"));
}

/** Live-ish quotes for the US universe (short range keeps the payload small). */
export async function stockPagesUsQuotes(): Promise<Fetched<Record<string, YahooSeries>>> {
  "use cache";
  cacheLife("minutes");
  return C.withFallback(KEY_US_QUOTES, () => fetchSpark(US_STOCK_PAGES.map((d) => d.symbol), "5d"));
}

function statusOf(parts: Array<Fetched<unknown> | null>, wanted: number): DataStatus {
  const ok = parts.filter((p): p is Fetched<unknown> => Boolean(p));
  const labels = Array.from(new Set(ok.map((p) => sourceLabel(p.key))));
  const stale = ok.filter((p) => p.stale);
  return {
    source: labels.join(" · ") || "-",
    fetchedAt: ok.length ? Math.min(...ok.map((p) => p.fetchedAt)) : 0,
    stale: stale.length > 0 || ok.length < wanted,
    fallbacks: stale.length ? stale.map((p) => p.key) : undefined,
  };
}

export interface StockPageQuote {
  price: number;
  change: number;
  changePct: number;
  /** unix seconds of the last trade */
  time: number;
}

export interface StockPageIndex {
  key: "kospi" | "kosdaq" | "nasdaq";
  name: string;
  price: number;
  changePct: number;
  history: Point[];
}

export interface StockPageData {
  def: StockPageDef;
  quote: StockPageQuote | null;
  /** daily closes oldest first, ending at the live quote; [] when unavailable */
  history: Point[];
  /** "1y" full history, "3mo" fallback (KR snapshot), "none" */
  historySpan: "1y" | "3mo" | "none";
  high52?: number;
  low52?: number;
  /** KR: shares(추정) × price; US: Yahoo screener market cap × USDKRW (when in the top list) */
  marketCapKrw?: number;
  marketCapUsd?: number;
  mcapEstimated: boolean;
  usdkrw?: number;
  usdkrwChangePct?: number;
  /** comparison index: KOSPI (.KS), KOSDAQ (.KQ), NASDAQ (US) */
  index: StockPageIndex | null;
  status: DataStatus;
}

export interface StockPageListItem {
  def: StockPageDef;
  price?: number;
  changePct?: number;
  time?: number;
}

const INDEX_OF: Record<string, { key: StockPageIndex["key"]; symbol: string; name: string }> = {
  KOSPI: { key: "kospi", symbol: "^KS11", name: "코스피" },
  KOSDAQ: { key: "kosdaq", symbol: "^KQ11", name: "코스닥" },
  US: { key: "nasdaq", symbol: "^IXIC", name: "나스닥" },
};

function quoteOf(s: YahooSeries | undefined): StockPageQuote | null {
  if (!s || !Number.isFinite(s.price) || !(s.price > 0)) return null;
  return {
    price: s.price,
    change: Number.isFinite(s.change) ? s.change : 0,
    changePct: Number.isFinite(s.changePct) ? s.changePct : 0,
    time: s.time,
  };
}

/** Light quotes for every stock page (hub link grid, sector peers, sitemap). */
export async function getStockPageList(): Promise<StockPageListItem[]> {
  "use cache";
  cacheLife("minutes");
  const [kr, us, hist, big] = await Promise.all([
    safe(C.sparkKr()),
    safe(stockPagesUsQuotes()),
    safe(stockPagesHistory()),
    safe(C.screener("largest_market_cap")),
  ]);
  return STOCK_PAGES.map((def) => {
    let q = quoteOf((def.market === "KR" ? kr : us)?.data[def.symbol]) ?? quoteOf(hist?.data[def.symbol]);
    if (!q && def.market === "US") {
      const s = big?.data.find((x) => x.symbol === def.symbol);
      if (s && s.price > 0) q = { price: s.price, change: s.change, changePct: s.changePct, time: s.time };
    }
    return q ? { def, price: q.price, changePct: q.changePct, time: q.time } : { def };
  });
}

/** Everything one stock page needs. Returns null only for unknown slugs. */
export async function getStockPageData(slug: string): Promise<StockPageData | null> {
  "use cache";
  cacheLife("minutes");
  const parsed = parseStockSlug(slug);
  if (!parsed) return null;
  const def = parsed.def;
  const isKr = def.market === "KR";

  const [hist, live, core, big, er] = await Promise.all([
    safe(stockPagesHistory()),
    safe(isKr ? C.sparkKr() : stockPagesUsQuotes()),
    safe(C.sparkCore()),
    isKr ? Promise.resolve(null) : safe(C.screener("largest_market_cap")),
    safe(C.erApiUsd()),
  ]);

  const histSeries = hist?.data[def.symbol];
  const liveSeries = live?.data[def.symbol];
  const screenerHit = big?.data.find((x) => x.symbol === def.symbol);

  let quote = quoteOf(liveSeries) ?? quoteOf(histSeries);
  if (!quote && screenerHit && screenerHit.price > 0) {
    quote = { price: screenerHit.price, change: screenerHit.change, changePct: screenerHit.changePct, time: screenerHit.time };
  }

  let base: Point[] = [];
  let historySpan: StockPageData["historySpan"] = "none";
  if (histSeries && histSeries.points.length > 1) {
    base = histSeries.points;
    historySpan = "1y";
  } else if (isKr && liveSeries && liveSeries.points.length > 1) {
    base = liveSeries.points; // sparkKr = 3 months
    historySpan = "3mo";
  }
  const history = quote && base.length ? withLatest(base, quote.time, quote.price) : base;

  let high52 = histSeries?.high52 ?? liveSeries?.high52 ?? screenerHit?.high52;
  let low52 = histSeries?.low52 ?? liveSeries?.low52 ?? screenerHit?.low52;
  if (historySpan === "1y" && history.length > 150) {
    const r = rangeOverDays(history, 365);
    high52 = r.high;
    low52 = r.low;
  }
  if (quote && high52 !== undefined && low52 !== undefined) {
    // the live price can sit just outside the range computed from closes
    high52 = Math.max(high52, quote.price);
    low52 = Math.min(low52, quote.price);
  }

  const S = core?.data ?? {};
  const fx = S["KRW=X"];
  const usdkrw = fx?.price ?? er?.data.rates.KRW;
  const usdkrwChangePct = fx?.changePct;

  const idxDef = INDEX_OF[isKr ? (def.exchange ?? "KOSPI") : "US"];
  const idxSeries = S[idxDef.symbol];
  const index: StockPageIndex | null = idxSeries
    ? {
        key: idxDef.key,
        name: idxDef.name,
        price: idxSeries.price,
        changePct: idxSeries.changePct,
        history: withLatest(idxSeries.points, idxSeries.time, idxSeries.price),
      }
    : null;

  let marketCapKrw: number | undefined;
  let marketCapUsd: number | undefined;
  let mcapEstimated = false;
  if (quote && isKr && def.shares) {
    marketCapKrw = def.shares * quote.price;
    mcapEstimated = true;
  } else if (screenerHit?.marketCap) {
    // scale the screener cap to the (possibly newer) quote price
    marketCapUsd = quote && screenerHit.price > 0 ? (screenerHit.marketCap * quote.price) / screenerHit.price : screenerHit.marketCap;
    marketCapKrw = usdkrw ? marketCapUsd * usdkrw : undefined;
  }

  const used: Array<Fetched<unknown> | null> = [hist, live, core];
  if (!isKr) used.push(big);
  return {
    def,
    quote,
    history,
    historySpan,
    high52,
    low52,
    marketCapKrw,
    marketCapUsd,
    mcapEstimated,
    usdkrw,
    usdkrwChangePct,
    index,
    status: statusOf(used, used.length),
  };
}

/**
 * Sitemap entries for stock pages that currently have data (pages without data are noindex).
 * Never throws; lastModified = the quote time from the data.
 */
export async function stockPageSitemapEntries(): Promise<MetadataRoute.Sitemap> {
  try {
    const list = await getStockPageList();
    return list
      .filter((it) => typeof it.price === "number")
      .map((it) => ({
        url: absoluteUrl(stockPagePath(it.def)),
        ...(it.time ? { lastModified: new Date(it.time * 1000) } : {}),
        changeFrequency: "daily" as const,
        priority: 0.7,
      }));
  } catch {
    return [];
  }
}
