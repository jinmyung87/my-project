/**
 * Cached, fault-tolerant wrappers around every external source.
 * - `'use cache'` + `cacheLife` → results are shared across requests and baked into prerendered HTML.
 * - On failure we fall back to the bundled snapshot (src/lib/data/snapshot.json) and mark the data `stale`.
 */
import { cacheLife } from "next/cache";
import snapshotJson from "./snapshot.json";
import { KEYS, CORE_SYMBOLS, KR_SYMBOLS, LONG_SYMBOLS } from "./sourceKeys";
import * as cg from "../sources/coingecko";
import * as upbit from "../sources/upbit";
import * as yahoo from "../sources/yahoo";
import * as misc from "../sources/misc";
import type { Point } from "../types";

export interface Fetched<T> {
  key: string;
  data: T;
  /** unix seconds */
  fetchedAt: number;
  stale: boolean;
  error?: string;
}

interface SnapshotFile {
  createdAt: number;
  entries: Record<string, { t: number; v: unknown }>;
}

const SNAPSHOT = snapshotJson as unknown as SnapshotFile;

function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/** Exported for tests. Call only inside a `'use cache'` scope (reads the clock). */
export async function withFallback<T>(key: string, fn: () => Promise<T>): Promise<Fetched<T>> {
  try {
    const data = await fn();
    return { key, data, fetchedAt: Math.floor(Date.now() / 1000), stale: false };
  } catch (e) {
    const snap = SNAPSHOT.entries[key];
    if (snap) {
      if (process.env.NODE_ENV !== "test") console.warn(`[market-data] ${key} failed (${errMsg(e)}) → snapshot`);
      return { key, data: snap.v as T, fetchedAt: snap.t, stale: true, error: errMsg(e) };
    }
    throw new Error(`[market-data] ${key} failed and no snapshot: ${errMsg(e)}`);
  }
}

/* ───────────── CoinGecko ───────────── */

export async function cgMarkets(): Promise<Fetched<cg.CgMarket[]>> {
  "use cache";
  cacheLife("minutes");
  return withFallback(KEYS.cgMarkets, () => cg.fetchMarkets(100));
}

export async function cgTrending(): Promise<Fetched<cg.CgTrendingCoin[]>> {
  "use cache";
  cacheLife({ stale: 300, revalidate: 300, expire: 7200 });
  return withFallback(KEYS.cgTrending, () => cg.fetchTrending());
}

export async function cgGlobal(): Promise<Fetched<cg.CgGlobal>> {
  "use cache";
  cacheLife({ stale: 300, revalidate: 300, expire: 7200 });
  return withFallback(KEYS.cgGlobal, () => cg.fetchGlobal());
}

/* ───────────── Upbit ───────────── */

export async function upbitMarkets(): Promise<Fetched<upbit.UpbitMarket[]>> {
  "use cache";
  cacheLife("hours");
  return withFallback(KEYS.upbitMarkets, () => upbit.fetchUpbitMarkets());
}

export async function upbitTickers(): Promise<Fetched<upbit.UpbitTickerRaw[]>> {
  "use cache";
  cacheLife("minutes");
  return withFallback(KEYS.upbitTickers, () => upbit.fetchUpbitTickers());
}

export async function upbitCandles(market: string): Promise<Fetched<Point[]>> {
  "use cache";
  cacheLife({ stale: 300, revalidate: 600, expire: 86400 });
  return withFallback(KEYS.upbitCandles(market), () => upbit.fetchUpbitDailyCandles(market, 200));
}

/* ───────────── Small sources ───────────── */

export async function fearGreed(): Promise<Fetched<misc.FearGreedRaw>> {
  "use cache";
  cacheLife("hours");
  return withFallback(KEYS.fng, () => misc.fetchFearGreed(90));
}

export async function erApiUsd(): Promise<Fetched<misc.ErApiRates>> {
  "use cache";
  cacheLife("hours");
  return withFallback(KEYS.erUsd, () => misc.fetchErApiUsd());
}

export async function spotMetal(sym: "XAU" | "XAG"): Promise<Fetched<misc.SpotMetal>> {
  "use cache";
  cacheLife("minutes");
  return withFallback(KEYS.spot(sym), () => misc.fetchSpotMetal(sym));
}

/* ───────────── Yahoo ───────────── */

export async function sparkCore(): Promise<Fetched<Record<string, yahoo.YahooSeries>>> {
  "use cache";
  cacheLife("minutes");
  return withFallback(KEYS.sparkCore, () => yahoo.fetchSpark(CORE_SYMBOLS, "1y"));
}

export async function sparkKr(): Promise<Fetched<Record<string, yahoo.YahooSeries>>> {
  "use cache";
  cacheLife("minutes");
  return withFallback(KEYS.sparkKr, () => yahoo.fetchSpark(KR_SYMBOLS, "3mo"));
}

export async function sparkLong(): Promise<Fetched<Record<string, yahoo.YahooSeries>>> {
  "use cache";
  cacheLife("hours");
  return withFallback(KEYS.sparkLong, () => yahoo.fetchSpark(LONG_SYMBOLS, "10y"));
}

export async function screener(id: yahoo.ScreenerId): Promise<Fetched<yahoo.YahooScreenerQuote[]>> {
  "use cache";
  cacheLife({ stale: 120, revalidate: 300, expire: 7200 });
  return withFallback(KEYS.screener(id), () => yahoo.fetchScreener(id, 25));
}

/** Snapshot creation time (unix s), 0 when no snapshot is bundled. */
export function snapshotCreatedAt(): number {
  return SNAPSHOT.createdAt;
}
