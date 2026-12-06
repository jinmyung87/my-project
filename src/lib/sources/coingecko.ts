/**
 * CoinGecko public API (free tier, attribution required: "Data by CoinGecko").
 * Optional COINGECKO_DEMO_API_KEY raises the rate limit.
 */
import { fetchJson, roundSig } from "./http";

const BASE = "https://api.coingecko.com/api/v3";

function headers(): Record<string, string> | undefined {
  const key = process.env.COINGECKO_DEMO_API_KEY;
  return key ? { "x-cg-demo-api-key": key } : undefined;
}

export interface CgMarket {
  id: string;
  symbol: string;
  name: string;
  image?: string;
  rank: number;
  price: number;
  marketCap: number;
  volume: number;
  high24h?: number;
  low24h?: number;
  change1h?: number;
  change24h?: number;
  change7d?: number;
  change30d?: number;
  change1y?: number;
  ath?: number;
  athChangePct?: number;
  athDate?: string;
  circulatingSupply?: number;
  maxSupply?: number | null;
  /** 7d hourly prices, downsampled to ≤ 84 points to keep payloads small */
  sparkline?: number[];
  lastUpdated?: string;
}

interface RawMarket {
  id: string;
  symbol: string;
  name: string;
  image?: string;
  current_price: number | null;
  market_cap: number | null;
  market_cap_rank: number | null;
  total_volume: number | null;
  high_24h?: number | null;
  low_24h?: number | null;
  price_change_percentage_1h_in_currency?: number | null;
  price_change_percentage_24h_in_currency?: number | null;
  price_change_percentage_7d_in_currency?: number | null;
  price_change_percentage_30d_in_currency?: number | null;
  price_change_percentage_1y_in_currency?: number | null;
  price_change_percentage_24h?: number | null;
  ath?: number | null;
  ath_change_percentage?: number | null;
  ath_date?: string | null;
  circulating_supply?: number | null;
  max_supply?: number | null;
  sparkline_in_7d?: { price?: number[] } | null;
  last_updated?: string;
}

const num = (v: number | null | undefined) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);

function downsample(arr: number[], max: number): number[] {
  if (arr.length <= max) return arr.map((v) => roundSig(v, 6));
  const step = arr.length / max;
  const out: number[] = [];
  for (let i = 0; i < max; i++) out.push(roundSig(arr[Math.floor(i * step)], 6));
  out[out.length - 1] = roundSig(arr[arr.length - 1], 6);
  return out;
}

export async function fetchMarkets(perPage = 100): Promise<CgMarket[]> {
  const url = `${BASE}/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=${perPage}&page=1&sparkline=true&price_change_percentage=1h,24h,7d,30d,1y`;
  const raw = await fetchJson<RawMarket[]>(url, { headers: headers(), timeoutMs: 12000 });
  if (!Array.isArray(raw) || raw.length === 0) throw new Error("coingecko markets: empty");
  return raw
    .filter((c) => typeof c.current_price === "number" && c.current_price > 0)
    .map((c, i) => ({
      id: c.id,
      symbol: c.symbol.toUpperCase(),
      name: c.name,
      image: c.image,
      rank: c.market_cap_rank ?? i + 1,
      price: c.current_price as number,
      marketCap: c.market_cap ?? 0,
      volume: c.total_volume ?? 0,
      high24h: num(c.high_24h),
      low24h: num(c.low_24h),
      change1h: num(c.price_change_percentage_1h_in_currency),
      change24h: num(c.price_change_percentage_24h_in_currency) ?? num(c.price_change_percentage_24h),
      change7d: num(c.price_change_percentage_7d_in_currency),
      change30d: num(c.price_change_percentage_30d_in_currency),
      change1y: num(c.price_change_percentage_1y_in_currency),
      ath: num(c.ath),
      athChangePct: num(c.ath_change_percentage),
      athDate: c.ath_date ?? undefined,
      circulatingSupply: num(c.circulating_supply),
      maxSupply: c.max_supply ?? null,
      sparkline: c.sparkline_in_7d?.price?.length ? downsample(c.sparkline_in_7d.price, 84) : undefined,
      lastUpdated: c.last_updated,
    }));
}

export interface CgTrendingCoin {
  id: string;
  symbol: string;
  name: string;
  rank?: number;
  price?: number;
  change24h?: number;
  thumb?: string;
  score: number;
}

interface RawTrending {
  coins?: Array<{
    item: {
      id: string;
      symbol: string;
      name: string;
      market_cap_rank?: number | null;
      small?: string;
      thumb?: string;
      score?: number;
      data?: { price?: number | string; price_change_percentage_24h?: Record<string, number> };
    };
  }>;
}

export async function fetchTrending(): Promise<CgTrendingCoin[]> {
  const raw = await fetchJson<RawTrending>(`${BASE}/search/trending`, { headers: headers() });
  const coins = raw.coins ?? [];
  if (!coins.length) throw new Error("coingecko trending: empty");
  return coins.map(({ item }, i) => ({
    id: item.id,
    symbol: item.symbol.toUpperCase(),
    name: item.name,
    rank: item.market_cap_rank ?? undefined,
    price: typeof item.data?.price === "number" ? item.data.price : item.data?.price ? Number(item.data.price) : undefined,
    change24h: item.data?.price_change_percentage_24h?.usd,
    thumb: item.small ?? item.thumb,
    score: item.score ?? i,
  }));
}

export interface CgGlobal {
  totalMcapUsd: number;
  totalVolumeUsd: number;
  btcDominance: number;
  ethDominance: number;
  mcapChange24h: number;
}

interface RawGlobal {
  data?: {
    total_market_cap?: Record<string, number>;
    total_volume?: Record<string, number>;
    market_cap_percentage?: Record<string, number>;
    market_cap_change_percentage_24h_usd?: number;
  };
}

export async function fetchGlobal(): Promise<CgGlobal> {
  const raw = await fetchJson<RawGlobal>(`${BASE}/global`, { headers: headers() });
  const d = raw.data;
  if (!d?.total_market_cap?.usd) throw new Error("coingecko global: empty");
  return {
    totalMcapUsd: d.total_market_cap.usd,
    totalVolumeUsd: d.total_volume?.usd ?? 0,
    btcDominance: d.market_cap_percentage?.btc ?? 0,
    ethDominance: d.market_cap_percentage?.eth ?? 0,
    mcapChange24h: d.market_cap_change_percentage_24h_usd ?? 0,
  };
}
