/**
 * Upbit public quotation API (no key). Rate limit is generous (≈10 req/s per IP).
 * Note: Upbit's daily change is measured from 09:00 KST (00:00 UTC).
 */
import { fetchJson, roundSig } from "./http";
import type { Point } from "../types";

const BASE = "https://api.upbit.com/v1";

export interface UpbitMarket {
  market: string;
  symbol: string;
  nameKo: string;
  nameEn: string;
  warning: boolean;
  caution: boolean;
}

interface RawMarket {
  market: string;
  korean_name: string;
  english_name: string;
  market_warning?: string;
  market_event?: { warning?: boolean; caution?: Record<string, boolean> };
}

export async function fetchUpbitMarkets(): Promise<UpbitMarket[]> {
  const raw = await fetchJson<RawMarket[]>(`${BASE}/market/all?isDetails=true`);
  const out = raw
    .filter((m) => m.market.startsWith("KRW-"))
    .map((m) => ({
      market: m.market,
      symbol: m.market.slice(4),
      nameKo: m.korean_name,
      nameEn: m.english_name,
      warning: Boolean(m.market_event?.warning) || m.market_warning === "CAUTION",
      caution: Object.values(m.market_event?.caution ?? {}).some(Boolean),
    }));
  if (!out.length) throw new Error("upbit markets: empty");
  return out;
}

export interface UpbitTickerRaw {
  market: string;
  price: number;
  prevClose: number;
  change: number;
  changePct: number;
  volumeKrw24h: number;
  high52?: number;
  low52?: number;
  time: number; // unix seconds
}

interface RawTicker {
  market: string;
  trade_price: number;
  prev_closing_price: number;
  signed_change_price: number;
  signed_change_rate: number;
  acc_trade_price_24h: number;
  highest_52_week_price?: number;
  lowest_52_week_price?: number;
  timestamp: number;
}

/** All KRW-market tickers. */
export async function fetchUpbitTickers(): Promise<UpbitTickerRaw[]> {
  const raw = await fetchJson<RawTicker[]>(`${BASE}/ticker/all?quote_currencies=KRW`);
  if (!Array.isArray(raw) || !raw.length) throw new Error("upbit tickers: empty");
  return raw.map((t) => ({
    market: t.market,
    price: t.trade_price,
    prevClose: t.prev_closing_price,
    change: t.signed_change_price,
    changePct: t.signed_change_rate * 100,
    volumeKrw24h: Math.round(t.acc_trade_price_24h),
    high52: t.highest_52_week_price,
    low52: t.lowest_52_week_price,
    time: Math.floor(t.timestamp / 1000),
  }));
}

interface RawCandle {
  candle_date_time_utc: string;
  trade_price: number;
}

/**
 * Upbit allows only a few candle requests per second per IP. A build prerenders dozens of coin pages at once,
 * so candle requests in one process are started one at a time, at least CANDLE_GAP_MS apart.
 */
const CANDLE_GAP_MS = 160;
let candleGate: Promise<void> = Promise.resolve();
function nextCandleSlot(): Promise<void> {
  const slot = candleGate;
  candleGate = slot.then(() => new Promise<void>((r) => setTimeout(r, CANDLE_GAP_MS)));
  return slot;
}

/** Daily closes (KRW), oldest first. `count` ≤ 200. */
export async function fetchUpbitDailyCandles(market: string, count = 200): Promise<Point[]> {
  await nextCandleSlot();
  const raw = await fetchJson<RawCandle[]>(
    `${BASE}/candles/days?market=${encodeURIComponent(market)}&count=${Math.min(200, count)}`,
    { retries: 4 },
  );
  if (!Array.isArray(raw) || !raw.length) throw new Error(`upbit candles ${market}: empty`);
  return raw
    .map((c) => [Math.floor(Date.parse(`${c.candle_date_time_utc}Z`) / 1000), roundSig(c.trade_price, 7)] as Point)
    .filter((p) => Number.isFinite(p[0]) && p[1] > 0)
    .sort((a, b) => a[0] - b[0]);
}
