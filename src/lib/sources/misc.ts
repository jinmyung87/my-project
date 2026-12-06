/**
 * Small free sources:
 *  - alternative.me Crypto Fear & Greed Index (attribution required)
 *  - open.er-api.com (ExchangeRate-API open access, daily, attribution required) — FX fallback
 *  - gold-api.com spot metals — gold fallback
 */
import { fetchJson } from "./http";
import type { Point } from "../types";

/* ───────────── Fear & Greed ───────────── */

export interface FearGreedRaw {
  value: number;
  label: string;
  history: Point[]; // oldest first
}

interface RawFng {
  data?: Array<{ value: string; value_classification: string; timestamp: string }>;
}

export async function fetchFearGreed(limit = 90): Promise<FearGreedRaw> {
  const raw = await fetchJson<RawFng>(`https://api.alternative.me/fng/?limit=${limit}`);
  const data = raw.data ?? [];
  if (!data.length) throw new Error("fear&greed: empty");
  const history = data
    .map((d) => [Number(d.timestamp), Number(d.value)] as Point)
    .filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]))
    .sort((a, b) => a[0] - b[0]);
  return { value: Number(data[0].value), label: data[0].value_classification, history };
}

const FNG_KO: Record<string, string> = {
  "Extreme Fear": "극단적 공포",
  Fear: "공포",
  Neutral: "중립",
  Greed: "탐욕",
  "Extreme Greed": "극단적 탐욕",
};

export function fearGreedLabelKo(label: string, value?: number): string {
  if (FNG_KO[label]) return FNG_KO[label];
  if (typeof value !== "number") return label;
  if (value < 25) return "극단적 공포";
  if (value < 45) return "공포";
  if (value <= 55) return "중립";
  if (value <= 75) return "탐욕";
  return "극단적 탐욕";
}

/* ───────────── open.er-api.com ───────────── */

export interface ErApiRates {
  base: string;
  /** units per 1 USD */
  rates: Record<string, number>;
  time: number; // unix seconds of last update
}

interface RawEr {
  result?: string;
  base_code?: string;
  rates?: Record<string, number>;
  time_last_update_unix?: number;
}

export async function fetchErApiUsd(): Promise<ErApiRates> {
  const raw = await fetchJson<RawEr>("https://open.er-api.com/v6/latest/USD");
  if (raw.result !== "success" || !raw.rates?.KRW) throw new Error("er-api: bad response");
  return { base: "USD", rates: raw.rates, time: raw.time_last_update_unix ?? 0 };
}

/* ───────────── gold-api.com ───────────── */

export interface SpotMetal {
  symbol: "XAU" | "XAG";
  priceUsd: number;
  time: number;
}

interface RawGoldApi {
  price?: number;
  updatedAt?: string;
}

export async function fetchSpotMetal(symbol: "XAU" | "XAG"): Promise<SpotMetal> {
  const raw = await fetchJson<RawGoldApi>(`https://api.gold-api.com/price/${symbol}`);
  if (typeof raw.price !== "number" || raw.price <= 0) throw new Error(`gold-api ${symbol}: bad response`);
  const t = raw.updatedAt ? Math.floor(Date.parse(raw.updatedAt) / 1000) : 0;
  return { symbol, priceUsd: raw.price, time: Number.isFinite(t) ? t : 0 };
}
