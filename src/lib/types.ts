/**
 * Shared domain types. Everything here must be JSON-serializable
 * (results cross the `'use cache'` boundary and the snapshot file).
 */

/** [unix seconds, value] — daily or intraday point, oldest first in arrays. */
export type Point = [number, number];

export type Tone = "up" | "down" | "flat";

export interface DataStatus {
  /** Human-readable source list, e.g. "Yahoo Finance · CoinGecko" */
  source: string;
  /** unix seconds when this data was fetched (or snapshot time when stale) */
  fetchedAt: number;
  /** true when any part came from the bundled snapshot instead of a live API */
  stale: boolean;
  /** keys of sources that fell back to snapshot */
  fallbacks?: string[];
}

export interface Quote {
  /** stable internal key, e.g. 'usdkrw', 'gold', 'kospi', 'btc', '005930' */
  key: string;
  /** provider symbol, e.g. 'KRW=X', 'GC=F', '^KS11' */
  symbol: string;
  /** Korean display name */
  name: string;
  price: number;
  /** absolute change vs previous close (same unit as price) */
  change: number;
  /** percent change vs previous close: -1.23 means -1.23% */
  changePct: number;
  /** 'KRW' | 'USD' | 'JPY' ... | 'pt' (index points) | '%' (yield) */
  currency: string;
  /** unix seconds of the last price */
  time: number;
  high52?: number;
  low52?: number;
  /** daily closes, oldest first (usually 1 year) */
  history?: Point[];
  marketCap?: number;
  volume?: number;
}

/* ───────────────────────────── FX ───────────────────────────── */

export interface CurrencyDef {
  code: string; // 'USD'
  name: string; // '미국 달러'
  country: string; // '미국'
  flag: string; // emoji
  /** quoted per this many units (JPY, VND, IDR → 100) */
  unit: number;
  /** typical bank cash spread (fraction), e.g. 0.0175 = 1.75% */
  cashSpread: number;
  /** typical bank wire (송금) spread (fraction) */
  wireSpread: number;
  /** url slug under /exchange/ */
  slug: string;
  /** Yahoo symbol giving KRW per 1 unit directly (e.g. 'JPYKRW=X'), if reliable */
  yahooCross?: string;
  /** Yahoo symbol giving units per 1 USD (e.g. 'VND=X'), used to derive the cross */
  yahooPerUsd?: string;
  /** search keywords this page should rank for */
  keywords: string[];
}

export interface FxRate extends Quote {
  code: string;
  /** quote unit (1 or 100) — price is KRW per `unit` units */
  unit: number;
  /** estimated bank rates (KRW per unit), from typical spreads */
  cashBuy: number; // 현찰 살 때
  cashSell: number; // 현찰 팔 때
  wireSend: number; // 송금 보낼 때
  wireReceive: number; // 송금 받을 때
  def: CurrencyDef;
}

export interface FxData {
  usd: FxRate;
  rates: FxRate[]; // includes USD first
  dxy?: Quote; // 달러인덱스
  us10y?: Quote; // 미 10년물 금리 (%)
  status: DataStatus;
}

/* ───────────────────────────── Gold ───────────────────────────── */

export interface GoldData {
  /** international gold, USD per troy ounce (COMEX front-month futures) */
  intl: Quote;
  /** silver, USD per troy ounce */
  silver?: Quote;
  /** spot gold USD/oz from a spot feed, when available */
  spotUsd?: number;
  usdkrw: Quote;
  /** international price converted: KRW per gram of pure gold */
  krwPerGram: number;
  /** KRW per 1돈 (3.75g) */
  krwPerDon: number;
  /** daily change of the KRW per 돈 price (%) */
  donChangePct: number;
  /** 1돈 KRW history derived from gold × FX, oldest first */
  donHistory: Point[];
  /** Estimated retail ranges for 1돈 순금 (24K) — clearly an estimate */
  retail: { buyLow: number; buyHigh: number; sellLow: number; sellHigh: number };
  status: DataStatus;
}

/* ───────────────────────────── Crypto ───────────────────────────── */

export interface Coin {
  id: string; // coingecko id, used as slug
  symbol: string; // 'BTC'
  name: string; // 'Bitcoin'
  nameKo: string; // '비트코인'
  image?: string;
  rank: number;
  priceUsd: number;
  /** global price converted to KRW with the official USD/KRW rate */
  priceKrw: number;
  /** Upbit KRW market price, if listed */
  upbitKrw?: number;
  /** kimchi premium in % vs global price × USD/KRW, if listed on Upbit */
  kimchiPct?: number;
  change1h?: number;
  change24h?: number;
  change7d?: number;
  change30d?: number;
  change1y?: number;
  marketCapUsd: number;
  volumeUsd: number;
  high24hUsd?: number;
  low24hUsd?: number;
  athUsd?: number;
  athChangePct?: number;
  athDate?: string;
  circulatingSupply?: number;
  maxSupply?: number | null;
  /** 7-day hourly USD prices (≈168 points) */
  sparkline7d?: number[];
  isStable?: boolean;
  /** Upbit 유의종목/투자주의 flag */
  upbitWarning?: boolean;
  upbitVolumeKrw24h?: number;
}

export interface UpbitTicker {
  market: string; // 'KRW-BTC'
  symbol: string; // 'BTC'
  nameKo: string;
  nameEn: string;
  price: number;
  change: number;
  changePct: number;
  volumeKrw24h: number;
  high52?: number;
  low52?: number;
  warning?: boolean;
  /** coingecko id when we could match it */
  coinId?: string;
}

export interface TrendingCoin {
  id: string;
  symbol: string;
  name: string;
  nameKo?: string;
  rank?: number;
  priceUsd?: number;
  change24h?: number;
  thumb?: string;
  /** 0 = most searched */
  score: number;
}

export interface FearGreed {
  value: number; // 0-100
  label: string; // provider label, e.g. 'Extreme Fear'
  labelKo: string; // '극단적 공포'
  history: Point[]; // daily, oldest first
}

export interface CryptoGlobal {
  totalMcapUsd: number;
  totalVolumeUsd: number;
  btcDominance: number; // %
  ethDominance: number; // %
  mcapChange24h: number; // %
}

export interface CryptoData {
  coins: Coin[]; // top 100 by market cap
  global: CryptoGlobal;
  fearGreed?: FearGreed;
  usdkrw: number;
  /** Upbit USDT/KRW (the "crypto dollar" rate) */
  usdtKrw?: number;
  /** all Upbit KRW markets, sorted by 24h KRW volume desc */
  upbit: UpbitTicker[];
  trending: TrendingCoin[];
  status: DataStatus;
}

/* ───────────────────────────── Stocks ───────────────────────────── */

export interface StockQuote extends Quote {
  market: "KR" | "US";
  /** market cap converted to KRW */
  marketCapKrw?: number;
  /** true when market cap = estimated shares × price */
  mcapEstimated?: boolean;
  sector?: string;
  exchange?: string;
}

export interface StockData {
  indices: Quote[]; // KOSPI, KOSDAQ, S&P500, NASDAQ, DOW, SOX, NIKKEI, VIX
  kr: StockQuote[]; // Korean large caps sorted by (estimated) market cap
  us: StockQuote[]; // US largest market caps
  usGainers: StockQuote[];
  usLosers: StockQuote[];
  usActives: StockQuote[];
  macro: { usdkrw: Quote; us10y?: Quote; dxy?: Quote; wti?: Quote; vix?: Quote };
  status: DataStatus;
}

/* ───────────────────────────── Market cap ───────────────────────────── */

export interface AssetCap {
  key: string;
  name: string; // Korean
  nameEn?: string;
  kind: "commodity" | "crypto" | "stock";
  country?: string; // 'US' | 'KR' | 'TW' | 'SA' | 'Global'
  symbol?: string;
  marketCapUsd: number;
  marketCapKrw: number;
  price: number;
  priceCurrency: string;
  changePct: number;
  estimated?: boolean;
  href?: string;
  image?: string;
}

export interface MarketCapData {
  world: AssetCap[];
  us: AssetCap[];
  kr: AssetCap[];
  crypto: AssetCap[];
  usdkrw: number;
  status: DataStatus;
}

/* ───────────────────────────── Trending ───────────────────────────── */

export interface TrendingData {
  cryptoTrending: TrendingCoin[];
  upbitTopVolume: UpbitTicker[];
  upbitGainers: UpbitTicker[];
  upbitLosers: UpbitTicker[];
  usGainers: StockQuote[];
  usLosers: StockQuote[];
  usActives: StockQuote[];
  krMovers: StockQuote[];
  fearGreed?: FearGreed;
  status: DataStatus;
}

/* ───────────────────────────── Long history ───────────────────────────── */

export type LongHistoryKey = "btc" | "gold" | "usdkrw" | "kospi" | "spx" | "nasdaq" | "eth" | "jpykrw" | "silver";

export interface LongHistory {
  key: LongHistoryKey;
  symbol: string;
  name: string;
  /** ~10 years of daily closes, oldest first */
  points: Point[];
  status: DataStatus;
}
