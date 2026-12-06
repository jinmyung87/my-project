/**
 * Yahoo Finance public endpoints that work without authentication:
 *  - v7/finance/spark  : multi-symbol daily history + meta (price, change %, 52w)
 *  - v1/finance/screener/predefined/saved : US screeners (largest market cap, gainers, losers, most actives)
 * NOTE: Yahoo data is for prototyping; commercial use needs a licensed feed (see docs/DATA_SOURCES.md).
 */
import { chunk, fetchJson, roundSig } from "./http";
import type { Point } from "../types";

const HOSTS = ["https://query1.finance.yahoo.com", "https://query2.finance.yahoo.com"];

export interface YahooSeries {
  symbol: string;
  name?: string;
  currency?: string;
  price: number;
  change: number;
  changePct: number;
  /** unix seconds of last trade */
  time: number;
  high52?: number;
  low52?: number;
  /** daily closes oldest first, null values removed */
  points: Point[];
}

interface SparkMeta {
  symbol: string;
  currency?: string;
  shortName?: string;
  longName?: string;
  regularMarketPrice?: number;
  regularMarketChangePercent?: number;
  fulldayChange?: number;
  regularMarketTime?: number;
  fiftyTwoWeekHigh?: number;
  fiftyTwoWeekLow?: number;
  chartPreviousClose?: number;
}

interface SparkResponse {
  spark?: {
    result?: Array<{
      symbol: string;
      response?: Array<{
        meta: SparkMeta;
        timestamp?: number[];
        indicators?: { quote?: Array<{ close?: Array<number | null> }> };
      }>;
    }>;
  };
}

async function getWithHostFallback<T>(path: string): Promise<T> {
  let lastErr: unknown;
  for (const host of HOSTS) {
    try {
      return await fetchJson<T>(`${host}${path}`, { retries: 1 });
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

function normalizeSpark(item: NonNullable<NonNullable<SparkResponse["spark"]>["result"]>[number]): YahooSeries | null {
  const resp = item.response?.[0];
  if (!resp?.meta) return null;
  const m = resp.meta;
  const ts = resp.timestamp ?? [];
  const closes = resp.indicators?.quote?.[0]?.close ?? [];
  const points: Point[] = [];
  for (let i = 0; i < ts.length; i++) {
    const c = closes[i];
    if (!(typeof c === "number" && Number.isFinite(c) && c > 0)) continue;
    const p: Point = [ts[i], roundSig(c, 7)];
    // The live bar can duplicate the latest daily bar a few hours apart — keep the newer one.
    const last = points.at(-1);
    if (last && p[0] - last[0] < 12 * 3600) points[points.length - 1] = p;
    else points.push(p);
  }
  const price = typeof m.regularMarketPrice === "number" ? m.regularMarketPrice : points.at(-1)?.[1];
  if (typeof price !== "number" || !Number.isFinite(price)) return null;

  let changePct = typeof m.regularMarketChangePercent === "number" ? m.regularMarketChangePercent : NaN;
  let change = typeof m.fulldayChange === "number" ? m.fulldayChange : NaN;
  if (!Number.isFinite(changePct) || !Number.isFinite(change)) {
    const prev = points.length >= 2 ? points[points.length - 2][1] : undefined;
    if (prev) {
      change = price - prev;
      changePct = (change / prev) * 100;
    } else {
      change = 0;
      changePct = 0;
    }
  }
  if (!Number.isFinite(change) && Number.isFinite(changePct)) change = price - price / (1 + changePct / 100);

  return {
    symbol: item.symbol,
    name: m.shortName ?? m.longName,
    currency: m.currency,
    price,
    change,
    changePct,
    time: m.regularMarketTime ?? points.at(-1)?.[0] ?? 0,
    high52: m.fiftyTwoWeekHigh && m.fiftyTwoWeekHigh > 0 ? m.fiftyTwoWeekHigh : undefined,
    low52: m.fiftyTwoWeekLow && m.fiftyTwoWeekLow > 0 ? m.fiftyTwoWeekLow : undefined,
    points,
  };
}

export type SparkRange = "5d" | "1mo" | "3mo" | "6mo" | "1y" | "2y" | "5y" | "10y";

/**
 * Daily history + live meta for many symbols. Returns a record keyed by symbol (missing symbols are omitted).
 */
export async function fetchSpark(symbols: string[], range: SparkRange = "1y"): Promise<Record<string, YahooSeries>> {
  const out: Record<string, YahooSeries> = {};
  const groups = chunk(Array.from(new Set(symbols)), 15);
  const results = await Promise.allSettled(
    groups.map((g) =>
      getWithHostFallback<SparkResponse>(
        `/v7/finance/spark?symbols=${g.map(encodeURIComponent).join(",")}&range=${range}&interval=1d`,
      ),
    ),
  );
  let anyOk = false;
  for (const r of results) {
    if (r.status !== "fulfilled") continue;
    anyOk = true;
    for (const item of r.value.spark?.result ?? []) {
      const s = normalizeSpark(item);
      if (s) out[s.symbol] = s;
    }
  }
  if (!anyOk) {
    const firstErr = results.find((r) => r.status === "rejected") as PromiseRejectedResult | undefined;
    throw firstErr?.reason ?? new Error("yahoo spark failed");
  }
  return out;
}

/* ───────────────────────────── Screener ───────────────────────────── */

export type ScreenerId = "largest_market_cap" | "day_gainers" | "day_losers" | "most_actives";

export interface YahooScreenerQuote {
  symbol: string;
  name: string;
  price: number;
  change: number;
  changePct: number;
  marketCap?: number;
  volume?: number;
  currency: string;
  exchange?: string;
  time: number;
  high52?: number;
  low52?: number;
}

interface ScreenerResponse {
  finance?: {
    result?: Array<{
      quotes?: Array<{
        symbol?: string;
        shortName?: string;
        longName?: string;
        displayName?: string;
        regularMarketPrice?: number;
        regularMarketChange?: number;
        regularMarketChangePercent?: number;
        marketCap?: number;
        regularMarketVolume?: number;
        currency?: string;
        fullExchangeName?: string;
        regularMarketTime?: number;
        fiftyTwoWeekHigh?: number;
        fiftyTwoWeekLow?: number;
        quoteType?: string;
      }>;
    }>;
  };
}

export async function fetchScreener(id: ScreenerId, count = 25): Promise<YahooScreenerQuote[]> {
  const json = await getWithHostFallback<ScreenerResponse>(
    `/v1/finance/screener/predefined/saved?scrIds=${id}&count=${count}`,
  );
  const quotes = json.finance?.result?.[0]?.quotes ?? [];
  const out: YahooScreenerQuote[] = [];
  for (const q of quotes) {
    if (!q.symbol || typeof q.regularMarketPrice !== "number") continue;
    out.push({
      symbol: q.symbol,
      name: q.shortName ?? q.longName ?? q.displayName ?? q.symbol,
      price: q.regularMarketPrice,
      change: q.regularMarketChange ?? 0,
      changePct: q.regularMarketChangePercent ?? 0,
      marketCap: q.marketCap,
      volume: q.regularMarketVolume,
      currency: q.currency ?? "USD",
      exchange: q.fullExchangeName,
      time: q.regularMarketTime ?? 0,
      high52: q.fiftyTwoWeekHigh,
      low52: q.fiftyTwoWeekLow,
    });
  }
  if (!out.length) throw new Error(`yahoo screener ${id}: empty`);
  return out;
}
