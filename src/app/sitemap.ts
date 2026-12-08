import type { MetadataRoute } from "next";
import { cacheLife } from "next/cache";
import { analysisSitemapEntries, getAllChartAnalyses } from "@/lib/data/chart-analysis";
import { getCryptoData, getFxData, getGoldData, getStockData } from "@/lib/data/market";
import { CURRENCIES, PRERENDER_COIN_IDS } from "@/lib/data/universe";
import { absoluteUrl } from "@/lib/seo";
import { convertSitemapEntries } from "@/lib/analysis/content/convert";
import { stockPageSitemapEntries } from "@/lib/data/stockPagesData";
import { calculatorSitemapEntries } from "@/lib/analysis/calculators";
import { metalsSitemapEntries } from "@/lib/analysis/content/metals";
import { calendarSitemapEntries } from "@/lib/calendar";
import { historySitemapEntries, whatIfSitemapEntries } from "@/lib/data/history";
import { heatmapSitemapEntries } from "@/lib/analysis/content/heatmap";
import { coinQtySitemapEntries } from "@/lib/analysis/content/coinqty";
import { LEGAL_UPDATED } from "./terms/_shared/legal";

type Entry = MetadataRoute.Sitemap[number];

/** unix seconds → Date; undefined when the data (and so its timestamp) is missing */
function dateOf(unixSec: number | undefined): Date | undefined {
  return unixSec && Number.isFinite(unixSec) ? new Date(unixSec * 1000) : undefined;
}

async function safe<T>(p: Promise<T | null>): Promise<T | null> {
  try {
    return await p;
  } catch {
    return null;
  }
}

/**
 * sitemap.xml — prerendered with Cache Components ('use cache'), regenerated about once an hour.
 * `lastModified` comes from the data timestamps (status.fetchedAt), never from the wall clock.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  "use cache";
  cacheLife("hours");

  const [fx, gold, crypto, stocks, analyses] = await Promise.all([
    safe(getFxData()),
    safe(getGoldData()),
    safe(getCryptoData()),
    safe(getStockData()),
    safe(getAllChartAnalyses()),
  ]);
  const analysisAt = new Map((analyses ?? []).map((a) => [a.meta.id, dateOf(a.asOf)]));
  const analysisTimes = [...analysisAt.values()].filter((d): d is Date => Boolean(d)).map((d) => d.getTime());
  const analysisHubAt = analysisTimes.length ? new Date(Math.max(...analysisTimes)) : undefined;

  const fxAt = dateOf(fx?.status.fetchedAt);
  const goldAt = dateOf(gold?.status.fetchedAt);
  const cryptoAt = dateOf(crypto?.status.fetchedAt);
  const stocksAt = dateOf(stocks?.status.fetchedAt);
  const times = [fxAt, goldAt, cryptoAt, stocksAt].filter((d): d is Date => Boolean(d)).map((d) => d.getTime());
  const latest = times.length ? new Date(Math.max(...times)) : undefined;
  const legalAt = new Date(`${LEGAL_UPDATED}T00:00:00+09:00`);

  const entry = (path: string, lastModified: Date | undefined, changeFrequency: Entry["changeFrequency"], priority: number): Entry => ({
    url: absoluteUrl(path),
    ...(lastModified ? { lastModified } : {}),
    changeFrequency,
    priority,
  });

  const coinIds = crypto?.coins.length ? crypto.coins.map((c) => c.id) : PRERENDER_COIN_IDS;
  const uniqueCoinIds = Array.from(new Set(coinIds))
    // /crypto/bitcoin declares /bitcoin as its canonical, so it stays out of the sitemap.
    .filter((id) => id !== "bitcoin" && /^[a-z0-9-_.]+$/i.test(id));

  return [
    entry("/", latest, "hourly", 1),
    entry("/gold", goldAt, "hourly", 0.9),
    entry("/exchange", fxAt, "hourly", 0.9),
    entry("/bitcoin", cryptoAt, "hourly", 0.9),
    entry("/crypto", cryptoAt, "hourly", 0.9),
    entry("/stocks", stocksAt, "hourly", 0.9),
    entry("/market-cap", latest, "daily", 0.8),
    entry("/trending", latest, "hourly", 0.8),
    entry("/briefing", latest, "daily", 0.8),
    entry("/analysis", analysisHubAt, "daily", 0.9),
    ...(await analysisSitemapEntries()),
    ...(await stockPageSitemapEntries()),
    ...(await historySitemapEntries()),
    ...(await whatIfSitemapEntries()),
    ...metalsSitemapEntries().map((e) => entry(e.path, goldAt, e.changeFrequency, e.priority)),
    ...calendarSitemapEntries().map((e) => entry(e.path, e.lastModified, e.changeFrequency, e.priority)),
    ...heatmapSitemapEntries(cryptoAt ? cryptoAt.getTime() / 1000 : undefined),
    ...coinQtySitemapEntries(cryptoAt ? cryptoAt.getTime() / 1000 : undefined),
    ...calculatorSitemapEntries().map((e) => entry(e.path, legalAt, e.changeFrequency, e.priority)),
    ...CURRENCIES.map((c) => entry(`/exchange/${c.slug}`, fxAt, "hourly", c.slug === "usd" || c.slug === "jpy" ? 0.8 : 0.7)),
    ...convertSitemapEntries().map((e) => entry(e.path, e.kind === "gold" ? goldAt : fxAt, e.changeFrequency, e.priority)),
    ...uniqueCoinIds.map((id, i) => entry(`/crypto/${id}`, cryptoAt, "hourly", i < 10 ? 0.7 : 0.5)),
    entry("/alerts", legalAt, "monthly", 0.5),
    entry("/premium", legalAt, "monthly", 0.5),
    entry("/about", legalAt, "monthly", 0.5),
    entry("/terms", legalAt, "yearly", 0.2),
    entry("/privacy", legalAt, "yearly", 0.2),
    entry("/disclaimer", legalAt, "yearly", 0.3),
  ];
}
