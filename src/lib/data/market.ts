/**
 * Domain aggregators — the ONLY data API pages should use.
 * Every function is `'use cache'`d (≈1 min) and never throws: missing data → null / empty arrays + status.
 */
import { cacheLife } from "next/cache";
import * as C from "./cached";
import type { Fetched } from "./cached";
import { sourceLabel } from "./sourceKeys";
import {
  COIN_NAME_KO,
  CURRENCIES,
  DON_GRAMS,
  GOLD_ABOVE_GROUND_TONNES,
  GOLD_RETAIL,
  INDICES,
  KR_STOCKS,
  LONG_HISTORY,
  SILVER_ABOVE_GROUND_TONNES,
  STABLECOINS,
  TROY_OZ_GRAMS,
  US_NAMES_KO,
  WORLD_EXTRAS,
} from "./universe";
import { combineAsOf, rangeOverDays, scale, withLatest } from "../analysis/series";
import { fearGreedLabelKo } from "../sources/misc";
import { assembleMetals, type MetalsData } from "../analysis/content/metals";
import type { YahooScreenerQuote, YahooSeries } from "../sources/yahoo";
import type { ErApiRates } from "../sources/misc";
import type {
  AssetCap,
  Coin,
  CryptoData,
  CurrencyDef,
  DataStatus,
  FearGreed,
  FxData,
  FxRate,
  GoldData,
  LongHistory,
  LongHistoryKey,
  MarketCapData,
  Point,
  Quote,
  StockData,
  StockQuote,
  TrendingCoin,
  TrendingData,
  UpbitTicker,
} from "../types";

/* ───────────────────────────── helpers ───────────────────────────── */

async function safe<T>(p: Promise<T>): Promise<T | null> {
  try {
    return await p;
  } catch (e) {
    console.warn(e instanceof Error ? e.message : e);
    return null;
  }
}

function statusOf(parts: Array<Fetched<unknown> | null>): DataStatus {
  const ok = parts.filter((p): p is Fetched<unknown> => Boolean(p));
  const labels = Array.from(new Set(ok.map((p) => sourceLabel(p.key))));
  const stale = ok.filter((p) => p.stale);
  return {
    source: labels.join(" · ") || "-",
    fetchedAt: ok.length ? Math.min(...ok.map((p) => p.fetchedAt)) : 0,
    stale: stale.length > 0 || ok.length < parts.length,
    fallbacks: stale.length ? stale.map((p) => p.key) : undefined,
  };
}

function mergeStatus(statuses: Array<DataStatus | undefined | null>): DataStatus {
  const s = statuses.filter((x): x is DataStatus => Boolean(x));
  const labels = Array.from(new Set(s.flatMap((x) => x.source.split(" · ")).filter((l) => l && l !== "-")));
  const times = s.map((x) => x.fetchedAt).filter((t) => t > 0);
  return {
    source: labels.join(" · ") || "-",
    fetchedAt: times.length ? Math.min(...times) : 0,
    stale: s.some((x) => x.stale) || s.length < statuses.length,
    fallbacks: s.flatMap((x) => x.fallbacks ?? []),
  };
}

/**
 * Yahoo series → Quote. `unit` scales prices (JPY per 100). When the series covers ≥ ~1y,
 * 52-week high/low are computed from closes; otherwise Yahoo's meta values are used.
 */
function toQuote(
  s: YahooSeries | undefined,
  key: string,
  name: string,
  currency: string,
  unit = 1,
  rangeFromHistory = true,
): Quote | undefined {
  if (!s || !Number.isFinite(s.price)) return undefined;
  const price = s.price * unit;
  const history = withLatest(unit === 1 ? s.points : scale(s.points, unit), s.time, price);
  let high52 = s.high52 !== undefined ? s.high52 * unit : undefined;
  let low52 = s.low52 !== undefined ? s.low52 * unit : undefined;
  if (rangeFromHistory && history.length > 150) {
    const r = rangeOverDays(history, 365);
    high52 = r.high;
    low52 = r.low;
  }
  return {
    key,
    symbol: s.symbol,
    name,
    price,
    change: s.change * unit,
    changePct: s.changePct,
    currency,
    time: s.time,
    high52,
    low52,
    history,
  };
}

/* ───────────────────────────── FX ───────────────────────────── */

function bankRates(def: CurrencyDef, q: Quote): FxRate {
  return {
    ...q,
    code: def.code,
    unit: def.unit,
    cashBuy: q.price * (1 + def.cashSpread),
    cashSell: q.price * (1 - def.cashSpread),
    wireSend: q.price * (1 + def.wireSpread),
    wireReceive: q.price * (1 - def.wireSpread),
    def,
  };
}

function buildRate(def: CurrencyDef, S: Record<string, YahooSeries>, er: ErApiRates | undefined): FxRate | undefined {
  const key = def.code.toLowerCase();
  const name = `${def.name} (${def.code})`;
  const cross = def.yahooCross ? S[def.yahooCross] : undefined;
  if (cross && cross.points.length >= 20) {
    const q = toQuote(cross, key, name, "KRW", def.unit);
    if (q) return bankRates(def, q);
  }
  const usd = S["KRW=X"];
  const per = def.yahooPerUsd ? S[def.yahooPerUsd] : undefined;
  if (usd && per && per.price > 0) {
    const price = (usd.price / per.price) * def.unit;
    const changePct = ((1 + usd.changePct / 100) / (1 + per.changePct / 100) - 1) * 100;
    const time = Math.max(usd.time, per.time);
    const history = withLatest(
      combineAsOf(usd.points, per.points, (u, p) => (u / p) * def.unit),
      time,
      price,
    );
    const r = rangeOverDays(history, 365);
    return bankRates(def, {
      key,
      symbol: `${def.code}KRW`,
      name,
      price,
      change: price - price / (1 + changePct / 100),
      changePct,
      currency: "KRW",
      time,
      high52: r.high,
      low52: r.low,
      history,
    });
  }
  if (er && er.rates[def.code] && er.rates.KRW) {
    const price = (er.rates.KRW / er.rates[def.code]) * def.unit;
    return bankRates(def, {
      key,
      symbol: `${def.code}KRW`,
      name,
      price,
      change: 0,
      changePct: 0,
      currency: "KRW",
      time: er.time,
    });
  }
  return undefined;
}

export async function getFxData(): Promise<FxData | null> {
  "use cache";
  cacheLife("minutes");
  const [core, er] = await Promise.all([safe(C.sparkCore()), safe(C.erApiUsd())]);
  const S = core?.data ?? {};
  const rates = CURRENCIES.map((def) => buildRate(def, S, er?.data)).filter((r): r is FxRate => Boolean(r));
  const usd = rates.find((r) => r.code === "USD");
  if (!usd) return null;
  const usedEr = rates.some((r) => !r.history);
  return {
    usd,
    rates,
    dxy: toQuote(S["DX-Y.NYB"], "dxy", "달러인덱스", "pt"),
    us10y: toQuote(S["^TNX"], "us10y", "미 국채 10년물 금리", "%"),
    status: statusOf(usedEr ? [core, er] : [core]),
  };
}

/* ───────────────────────────── Gold ───────────────────────────── */

export async function getGoldData(): Promise<GoldData | null> {
  "use cache";
  cacheLife("minutes");
  const [core, spot, er] = await Promise.all([safe(C.sparkCore()), safe(C.spotMetal("XAU")), safe(C.erApiUsd())]);
  const S = core?.data ?? {};
  let intl = toQuote(S["GC=F"], "gold", "국제 금", "USD");
  if (!intl && spot) {
    intl = { key: "gold", symbol: "XAU", name: "국제 금", price: spot.data.priceUsd, change: 0, changePct: 0, currency: "USD", time: spot.data.time };
  }
  let usdkrw = toQuote(S["KRW=X"], "usdkrw", "원/달러 환율", "KRW");
  if (!usdkrw && er) {
    usdkrw = { key: "usdkrw", symbol: "USDKRW", name: "원/달러 환율", price: er.data.rates.KRW, change: 0, changePct: 0, currency: "KRW", time: er.data.time };
  }
  if (!intl || !usdkrw) return null;

  const krwPerGram = (intl.price * usdkrw.price) / TROY_OZ_GRAMS;
  const krwPerDon = krwPerGram * DON_GRAMS;
  const donHistory = withLatest(
    combineAsOf(intl.history ?? [], usdkrw.history ?? [], (g, fx) => ((g * fx) / TROY_OZ_GRAMS) * DON_GRAMS),
    Math.max(intl.time, usdkrw.time),
    krwPerDon,
  );
  const donChangePct = ((1 + intl.changePct / 100) * (1 + usdkrw.changePct / 100) - 1) * 100;

  return {
    intl,
    silver: toQuote(S["SI=F"], "silver", "국제 은", "USD"),
    spotUsd: spot?.data.priceUsd,
    usdkrw,
    krwPerGram,
    krwPerDon,
    donChangePct,
    donHistory,
    retail: {
      buyLow: krwPerDon * GOLD_RETAIL.buyLow,
      buyHigh: krwPerDon * GOLD_RETAIL.buyHigh,
      sellLow: krwPerDon * GOLD_RETAIL.sellLow,
      sellHigh: krwPerDon * GOLD_RETAIL.sellHigh,
    },
    status: statusOf(core ? [core, spot] : [spot, er]),
  };
}

/* ───────────────────────────── Crypto ───────────────────────────── */

export async function getCryptoData(): Promise<CryptoData | null> {
  "use cache";
  cacheLife("minutes");
  const [mk, gl, fng, um, ut, tr, core, er] = await Promise.all([
    safe(C.cgMarkets()),
    safe(C.cgGlobal()),
    safe(C.fearGreed()),
    safe(C.upbitMarkets()),
    safe(C.upbitTickers()),
    safe(C.cgTrending()),
    safe(C.sparkCore()),
    safe(C.erApiUsd()),
  ]);
  if (!mk) return null;
  const usdkrw = core?.data["KRW=X"]?.price ?? er?.data.rates.KRW;
  if (!usdkrw) return null;

  const upMarkets = new Map((um?.data ?? []).map((m) => [m.symbol, m]));
  const upTick = new Map((ut?.data ?? []).map((t) => [t.market.slice(4), t]));
  const symToId = new Map<string, string>();

  const coins: Coin[] = mk.data.map((c) => {
    const sym = c.symbol;
    const t = upTick.get(sym);
    const m = upMarkets.get(sym);
    const priceKrw = c.price * usdkrw;
    let upbitKrw: number | undefined;
    let kimchiPct: number | undefined;
    if (t && t.price > 0 && priceKrw > 0) {
      const k = (t.price / priceKrw - 1) * 100;
      // Guard against symbol collisions (different assets sharing a ticker).
      if (Math.abs(k) < 50) {
        upbitKrw = t.price;
        kimchiPct = k;
        if (!symToId.has(sym)) symToId.set(sym, c.id);
      }
    }
    return {
      id: c.id,
      symbol: sym,
      name: c.name,
      nameKo: COIN_NAME_KO[sym] ?? m?.nameKo ?? c.name,
      image: c.image,
      rank: c.rank,
      priceUsd: c.price,
      priceKrw,
      upbitKrw,
      kimchiPct,
      change1h: c.change1h,
      change24h: c.change24h,
      change7d: c.change7d,
      change30d: c.change30d,
      change1y: c.change1y,
      marketCapUsd: c.marketCap,
      volumeUsd: c.volume,
      high24hUsd: c.high24h,
      low24hUsd: c.low24h,
      athUsd: c.ath,
      athChangePct: c.athChangePct,
      athDate: c.athDate,
      circulatingSupply: c.circulatingSupply,
      maxSupply: c.maxSupply,
      sparkline7d: c.sparkline,
      isStable: STABLECOINS.has(sym),
      upbitWarning: upbitKrw ? m?.warning : undefined,
      upbitVolumeKrw24h: upbitKrw ? t?.volumeKrw24h : undefined,
    };
  });

  const upbit: UpbitTicker[] = (ut?.data ?? [])
    .map((t) => {
      const sym = t.market.slice(4);
      const m = upMarkets.get(sym);
      return {
        market: t.market,
        symbol: sym,
        nameKo: COIN_NAME_KO[sym] ?? m?.nameKo ?? sym,
        nameEn: m?.nameEn ?? sym,
        price: t.price,
        change: t.change,
        changePct: t.changePct,
        volumeKrw24h: t.volumeKrw24h,
        high52: t.high52,
        low52: t.low52,
        warning: m?.warning,
        coinId: symToId.get(sym),
      };
    })
    .sort((a, b) => b.volumeKrw24h - a.volumeKrw24h);

  const trending: TrendingCoin[] = (tr?.data ?? []).map((t) => ({
    id: t.id,
    symbol: t.symbol,
    name: t.name,
    nameKo: COIN_NAME_KO[t.symbol] ?? upMarkets.get(t.symbol)?.nameKo,
    rank: t.rank,
    priceUsd: t.price,
    change24h: t.change24h,
    thumb: t.thumb,
    score: t.score,
  }));

  let fearGreed: FearGreed | undefined;
  if (fng) {
    fearGreed = {
      value: fng.data.value,
      label: fng.data.label,
      labelKo: fearGreedLabelKo(fng.data.label, fng.data.value),
      history: fng.data.history,
    };
  }

  const g = gl?.data;
  const totalMcap = coins.reduce((s, c) => s + c.marketCapUsd, 0);
  return {
    coins,
    global: g ?? {
      totalMcapUsd: totalMcap,
      totalVolumeUsd: coins.reduce((s, c) => s + c.volumeUsd, 0),
      btcDominance: totalMcap ? ((coins.find((c) => c.symbol === "BTC")?.marketCapUsd ?? 0) / totalMcap) * 100 : 0,
      ethDominance: totalMcap ? ((coins.find((c) => c.symbol === "ETH")?.marketCapUsd ?? 0) / totalMcap) * 100 : 0,
      mcapChange24h: 0,
    },
    fearGreed,
    usdkrw,
    usdtKrw: upTick.get("USDT")?.price,
    upbit,
    trending,
    status: statusOf([mk, gl, fng, um, ut, tr, core]),
  };
}

/** One coin from the top-100 list, plus Upbit KRW daily closes when listed. */
export async function getCoinDetail(id: string): Promise<{ coin: Coin; krwHistory: Point[] | null; status: DataStatus } | null> {
  "use cache";
  cacheLife("minutes");
  const crypto = await getCryptoData();
  const coin = crypto?.coins.find((c) => c.id === id);
  if (!crypto || !coin) return null;
  const candles = coin.upbitKrw ? await getUpbitDailyCandles(`KRW-${coin.symbol}`) : null;
  return {
    coin,
    krwHistory: candles ? withLatest(candles.points, crypto.status.fetchedAt, coin.upbitKrw ?? candles.points.at(-1)?.[1] ?? 0) : null,
    status: candles ? mergeStatus([crypto.status, candles.status]) : crypto.status,
  };
}

export async function getUpbitDailyCandles(market: string): Promise<{ points: Point[]; status: DataStatus } | null> {
  "use cache";
  const f = await safe(C.upbitCandles(market));
  if (!f) {
    // usually a 429: try again soon instead of keeping "no data" for 10 minutes
    cacheLife("minutes");
    return null;
  }
  cacheLife({ stale: 300, revalidate: 600, expire: 86400 });
  return { points: f.data, status: statusOf([f]) };
}

/* ───────────────────────────── Stocks ───────────────────────────── */

function fromScreener(list: YahooScreenerQuote[] | undefined, usdkrw: number | undefined, limit: number): StockQuote[] {
  if (!list) return [];
  const seen = new Set(list.map((q) => q.symbol));
  return list
    .filter((q) => !(q.symbol === "GOOG" && seen.has("GOOGL")) && !(q.symbol === "BRK-A" && seen.has("BRK-B")))
    .slice(0, limit)
    .map((q) => ({
      key: q.symbol,
      symbol: q.symbol,
      name: US_NAMES_KO[q.symbol] ?? q.name,
      price: q.price,
      change: q.change,
      changePct: q.changePct,
      currency: q.currency,
      time: q.time,
      high52: q.high52,
      low52: q.low52,
      marketCap: q.marketCap,
      marketCapKrw: q.marketCap && usdkrw ? q.marketCap * usdkrw : undefined,
      volume: q.volume,
      market: "US" as const,
      exchange: q.exchange,
    }));
}

export async function getStockData(): Promise<StockData | null> {
  "use cache";
  cacheLife("minutes");
  const [core, kr, big, gain, lose, act, er] = await Promise.all([
    safe(C.sparkCore()),
    safe(C.sparkKr()),
    safe(C.screener("largest_market_cap")),
    safe(C.screener("day_gainers")),
    safe(C.screener("day_losers")),
    safe(C.screener("most_actives")),
    safe(C.erApiUsd()),
  ]);
  const S = core?.data ?? {};
  const indices = INDICES.map((d) => toQuote(S[d.symbol], d.key, d.name, d.currency)).filter((q): q is Quote => Boolean(q));
  let usdkrwQ = toQuote(S["KRW=X"], "usdkrw", "원/달러 환율", "KRW");
  if (!usdkrwQ && er) {
    usdkrwQ = { key: "usdkrw", symbol: "USDKRW", name: "원/달러 환율", price: er.data.rates.KRW, change: 0, changePct: 0, currency: "KRW", time: er.data.time };
  }
  if (!usdkrwQ) return null;
  const usdkrw = usdkrwQ.price;

  const krStocks: StockQuote[] = [];
  for (const def of KR_STOCKS) {
    const q = toQuote(kr?.data[def.symbol], def.code, def.name, "KRW", 1, false);
    if (!q) continue;
    const mcap = def.shares * q.price;
    krStocks.push({
      ...q,
      market: "KR",
      marketCap: mcap,
      marketCapKrw: mcap,
      mcapEstimated: true,
      sector: def.sector,
      exchange: def.symbol.endsWith(".KQ") ? "KOSDAQ" : "KOSPI",
    });
  }
  krStocks.sort((a, b) => (b.marketCapKrw ?? 0) - (a.marketCapKrw ?? 0));

  return {
    indices,
    kr: krStocks,
    us: fromScreener(big?.data, usdkrw, 25),
    usGainers: fromScreener(gain?.data, usdkrw, 10),
    usLosers: fromScreener(lose?.data, usdkrw, 10),
    usActives: fromScreener(act?.data, usdkrw, 10),
    macro: {
      usdkrw: usdkrwQ,
      us10y: toQuote(S["^TNX"], "us10y", "미 국채 10년물 금리", "%"),
      dxy: toQuote(S["DX-Y.NYB"], "dxy", "달러인덱스", "pt"),
      wti: toQuote(S["CL=F"], "wti", "WTI 원유", "USD"),
      vix: indices.find((i) => i.key === "vix"),
    },
    status: statusOf([core, kr, big, gain, lose, act]),
  };
}

/* ───────────────────────────── Market cap ───────────────────────────── */

export async function getMarketCapData(): Promise<MarketCapData | null> {
  "use cache";
  cacheLife("minutes");
  const [stocks, crypto, gold, core] = await Promise.all([
    getStockData(),
    getCryptoData(),
    getGoldData(),
    safe(C.sparkCore()),
  ]);
  const usdkrw = gold?.usdkrw.price ?? stocks?.macro.usdkrw.price ?? crypto?.usdkrw;
  if (!usdkrw) return null;
  const S = core?.data ?? {};
  const toKrw = (usd: number) => usd * usdkrw;

  const commodities: AssetCap[] = [];
  if (gold) {
    const oz = (GOLD_ABOVE_GROUND_TONNES * 1e6) / TROY_OZ_GRAMS;
    const usd = gold.intl.price * oz;
    commodities.push({ key: "gold", name: "금", nameEn: "Gold", kind: "commodity", country: "Global", marketCapUsd: usd, marketCapKrw: toKrw(usd), price: gold.intl.price, priceCurrency: "USD", changePct: gold.intl.changePct, estimated: true, href: "/gold" });
    if (gold.silver) {
      const soz = (SILVER_ABOVE_GROUND_TONNES * 1e6) / TROY_OZ_GRAMS;
      const susd = gold.silver.price * soz;
      commodities.push({ key: "silver", name: "은", nameEn: "Silver", kind: "commodity", country: "Global", marketCapUsd: susd, marketCapKrw: toKrw(susd), price: gold.silver.price, priceCurrency: "USD", changePct: gold.silver.changePct, estimated: true, href: "/gold" });
    }
  }

  const cryptoCaps: AssetCap[] = (crypto?.coins ?? []).map((c) => ({
    key: `coin:${c.id}`,
    name: c.nameKo,
    nameEn: c.name,
    kind: "crypto" as const,
    country: "Global",
    symbol: c.symbol,
    marketCapUsd: c.marketCapUsd,
    marketCapKrw: toKrw(c.marketCapUsd),
    price: c.priceUsd,
    priceCurrency: "USD",
    changePct: c.change24h ?? 0,
    href: `/crypto/${c.id}`,
    image: c.image,
  }));

  /** Foreign companies that appear in the US screener (ADRs / US listings) → home country. */
  const US_LISTED_FOREIGN: Record<string, string> = {
    TSM: "TW", ASML: "NL", SKHY: "KR", NVO: "DK", SAP: "DE", TM: "JP", BABA: "CN", AZN: "GB", SHEL: "GB", HSBC: "GB", NVS: "CH", SONY: "JP", PDD: "CN", ARM: "GB", SHOP: "CA", RY: "CA", TD: "CA", MUFG: "JP", SAN: "ES", UL: "GB", BHP: "AU", TTE: "FR", HDB: "IN", INFY: "IN",
  };
  const usCaps: AssetCap[] = (stocks?.us ?? [])
    .filter((s) => s.marketCap)
    .map((s) => ({
      key: `us:${s.symbol}`,
      name: s.name,
      nameEn: s.symbol,
      kind: "stock" as const,
      country: US_LISTED_FOREIGN[s.symbol] ?? "US",
      symbol: s.symbol,
      marketCapUsd: s.marketCap as number,
      marketCapKrw: toKrw(s.marketCap as number),
      price: s.price,
      priceCurrency: s.currency,
      changePct: s.changePct,
    }));

  const krCaps: AssetCap[] = (stocks?.kr ?? []).map((s) => ({
    key: `kr:${s.key}`,
    name: s.name,
    kind: "stock" as const,
    country: "KR",
    symbol: s.key,
    marketCapUsd: (s.marketCapKrw ?? 0) / usdkrw,
    marketCapKrw: s.marketCapKrw ?? 0,
    price: s.price,
    priceCurrency: "KRW",
    changePct: s.changePct,
    estimated: true,
  }));

  const extras: AssetCap[] = [];
  for (const w of WORLD_EXTRAS) {
    const s = S[w.symbol];
    if (!s) continue;
    const perUsd = w.usdPeg ?? (w.fxPerUsd ? S[w.fxPerUsd]?.price : undefined);
    if (!perUsd) continue;
    const usd = (s.price / perUsd) * w.shares;
    extras.push({ key: w.key, name: w.name, nameEn: w.nameEn, kind: "stock", country: w.country, symbol: w.symbol, marketCapUsd: usd, marketCapKrw: toKrw(usd), price: s.price, priceCurrency: w.currency, changePct: s.changePct, estimated: true });
  }

  // A Korean company listed both in Seoul (krCaps, 추정) and in the US (e.g. SK hynix "SKHY") must be counted once in the world ranking.
  const usCapsForWorld = krCaps.length ? usCaps.filter((c) => c.country !== "KR") : usCaps;
  const world = [...commodities, ...cryptoCaps.filter((c) => !STABLECOINS.has(c.symbol ?? "")), ...usCapsForWorld, ...krCaps, ...extras]
    .filter((a) => a.marketCapUsd > 0)
    .sort((a, b) => b.marketCapUsd - a.marketCapUsd)
    .slice(0, 50);

  return {
    world,
    us: usCaps,
    kr: krCaps,
    crypto: cryptoCaps,
    usdkrw,
    status: mergeStatus([stocks?.status, crypto?.status, gold?.status]),
  };
}

/* ───────────────────────────── Trending ───────────────────────────── */

export async function getTrendingData(): Promise<TrendingData | null> {
  "use cache";
  cacheLife("minutes");
  const [crypto, stocks] = await Promise.all([getCryptoData(), getStockData()]);
  if (!crypto && !stocks) return null;
  const liquid = (crypto?.upbit ?? []).filter((t) => t.volumeKrw24h >= 1e9); // 24h 거래대금 10억원 이상
  return {
    cryptoTrending: crypto?.trending ?? [],
    upbitTopVolume: (crypto?.upbit ?? []).slice(0, 15),
    upbitGainers: [...liquid].sort((a, b) => b.changePct - a.changePct).slice(0, 10),
    upbitLosers: [...liquid].sort((a, b) => a.changePct - b.changePct).slice(0, 10),
    usGainers: stocks?.usGainers ?? [],
    usLosers: stocks?.usLosers ?? [],
    usActives: stocks?.usActives ?? [],
    krMovers: [...(stocks?.kr ?? [])].sort((a, b) => Math.abs(b.changePct) - Math.abs(a.changePct)).slice(0, 10),
    fearGreed: crypto?.fearGreed,
    status: mergeStatus([crypto?.status, stocks?.status]),
  };
}

/* ───────────────────────────── Long history (10y) ───────────────────────────── */

export async function getLongHistory(key: LongHistoryKey): Promise<LongHistory | null> {
  "use cache";
  cacheLife("hours");
  const f = await safe(C.sparkLong());
  const def = LONG_HISTORY[key];
  const s = f?.data[def.symbol];
  if (!f || !s) return null;
  return { key, symbol: def.symbol, name: def.name, points: withLatest(s.points, s.time, s.price), status: statusOf([f]) };
}

/* ───────────────────────────── Precious metals (silver · platinum · palladium) ───────────────────────────── */

/**
 * 금·은·백금·팔라듐 시세 + 원화 환산(g/돈/kg) + 금은비. Silver falls back to the gold-api.com spot price
 * (no history) when the Yahoo batch lacks SI=F. Metals that are missing (e.g. PL=F/PA=F not yet in the
 * bundled snapshot) are listed in `missing` — pages hide those blocks with a note. Null only without USD/KRW.
 */
export async function getMetalsData(): Promise<MetalsData | null> {
  "use cache";
  cacheLife("minutes");
  const [core, spotAg, er] = await Promise.all([safe(C.sparkCore()), safe(C.spotMetal("XAG")), safe(C.erApiUsd())]);
  const S = core?.data ?? {};
  let usdkrw = toQuote(S["KRW=X"], "usdkrw", "원/달러 환율", "KRW");
  if (!usdkrw && er) {
    usdkrw = { key: "usdkrw", symbol: "USDKRW", name: "원/달러 환율", price: er.data.rates.KRW, change: 0, changePct: 0, currency: "KRW", time: er.data.time };
  }
  let silver = toQuote(S["SI=F"], "silver", "국제 은", "USD");
  const usedSpot = !silver && Boolean(spotAg);
  if (!silver && spotAg) {
    silver = { key: "silver", symbol: "XAG", name: "국제 은", price: spotAg.data.priceUsd, change: 0, changePct: 0, currency: "USD", time: spotAg.data.time };
  }
  const usedEr = !S["KRW=X"] && Boolean(er);
  return assembleMetals({
    usdkrw,
    quotes: {
      gold: toQuote(S["GC=F"], "gold", "국제 금", "USD"),
      silver,
      platinum: toQuote(S["PL=F"], "platinum", "국제 백금", "USD"),
      palladium: toQuote(S["PA=F"], "palladium", "국제 팔라듐", "USD"),
    },
    status: statusOf([core, ...(usedSpot ? [spotAg] : []), ...(usedEr ? [er] : [])]),
  });
}
