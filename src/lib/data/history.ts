/**
 * Cached loaders for /history (과거 시세) and /what-if (투자 수익률 시뮬레이터), plus sitemap helpers.
 * Everything derives from getLongHistory() (one batched Yahoo spark request, ~10 years of daily closes).
 */
import type { MetadataRoute } from "next";
import { cacheLife } from "next/cache";
import { HISTORY_ASSETS, historyAsset, historyPath, whatIfPath, type HistoryAssetId } from "../analysis/history/assets";
import { buildAssetSeries, type AssetSeries } from "../analysis/history/build";
import { availableYears, startableYears } from "../analysis/history/stats";
import { absoluteUrl } from "../seo";
import type { DataStatus } from "../types";
import { getLongHistory } from "./market";

export interface HistorySeries extends AssetSeries {
  id: HistoryAssetId;
  /** years with a year page (≥ 40 closes over ≥ 60 days) */
  years: number[];
  /** years whose data begin in early January (what-if pages) */
  whatIfYears: number[];
  status: DataStatus;
}

async function safe<T>(p: Promise<T>): Promise<T | null> {
  try {
    return await p;
  } catch {
    return null;
  }
}

/** Series of one asset, or null when its data (or the USD/KRW series it needs) are unavailable. */
export async function getHistorySeries(id: string): Promise<HistorySeries | null> {
  "use cache";
  cacheLife("hours");
  const def = historyAsset(id);
  if (!def) return null;
  const [raw, fx] = await Promise.all([safe(getLongHistory(def.longKey)), def.needsFx ? safe(getLongHistory("usdkrw")) : Promise.resolve(null)]);
  if (!raw) return null;
  const s = buildAssetSeries(def, raw.points, fx?.points);
  if (!s) return null;
  const stale = raw.status.stale || Boolean(fx?.status.stale);
  return {
    id: def.id,
    ...s,
    years: availableYears(s.display),
    whatIfYears: startableYears(s.krw),
    status: { ...raw.status, stale, fetchedAt: Math.max(raw.status.fetchedAt, fx?.status.fetchedAt ?? 0) },
  };
}

/** All assets that have data, in registry order. */
export async function getAllHistorySeries(): Promise<HistorySeries[]> {
  "use cache";
  cacheLife("hours");
  const all = await Promise.all(HISTORY_ASSETS.map((a) => getHistorySeries(a.id)));
  return all.filter((s): s is HistorySeries => Boolean(s));
}

/** Asset ids with data (falls back to the registry so generateStaticParams never returns []). */
export async function getHistoryAssetIds(): Promise<HistoryAssetId[]> {
  const ids = (await getAllHistorySeries()).map((s) => s.id);
  return ids.length ? ids : ["gold"];
}

/** [{asset, year}] for every published year page (≥ 1 entry). */
export async function getHistoryYearParams(): Promise<Array<{ asset: string; year: string }>> {
  const out = (await getAllHistorySeries()).flatMap((s) => s.years.map((y) => ({ asset: s.id, year: String(y) })));
  return out.length ? out : [{ asset: "gold", year: "2020" }];
}

/** [{asset, year}] for every what-if page (≥ 1 entry). */
export async function getWhatIfParams(): Promise<Array<{ asset: string; year: string }>> {
  const out = (await getAllHistorySeries()).flatMap((s) => s.whatIfYears.map((y) => ({ asset: s.id, year: String(y) })));
  return out.length ? out : [{ asset: "bitcoin", year: "2020" }];
}

type Entry = MetadataRoute.Sitemap[number];
const dateOf = (sec: number | undefined) => (sec && Number.isFinite(sec) ? new Date(sec * 1000) : undefined);

function entry(path: string, at: Date | undefined, changeFrequency: Entry["changeFrequency"], priority: number): Entry {
  return { url: absoluteUrl(path), ...(at ? { lastModified: at } : {}), changeFrequency, priority };
}

/** /history, /history/<asset>, /history/<asset>/<year> — only entries with data. */
export async function historySitemapEntries(): Promise<MetadataRoute.Sitemap> {
  const all = await safe(getAllHistorySeries());
  if (!all?.length) return [];
  const latest = dateOf(Math.max(...all.map((s) => s.status.fetchedAt)));
  const out: MetadataRoute.Sitemap = [entry("/history", latest, "daily", 0.8)];
  for (const s of all) {
    const at = dateOf(s.status.fetchedAt);
    out.push(entry(historyPath(s.id), at, "daily", 0.7));
    const lastYear = s.years.at(-1);
    for (const y of s.years) out.push(entry(historyPath(s.id, y), y === lastYear ? at : undefined, y === lastYear ? "daily" : "monthly", 0.5));
  }
  return out;
}

/** /what-if and /what-if/<asset>/<year> — only entries with data. */
export async function whatIfSitemapEntries(): Promise<MetadataRoute.Sitemap> {
  const all = await safe(getAllHistorySeries());
  if (!all?.length) return [];
  const latest = dateOf(Math.max(...all.map((s) => s.status.fetchedAt)));
  const out: MetadataRoute.Sitemap = [entry("/what-if", latest, "daily", 0.8)];
  for (const s of all) {
    const at = dateOf(s.status.fetchedAt);
    for (const y of s.whatIfYears) out.push(entry(whatIfPath(s.id, y), at, "daily", 0.5));
  }
  return out;
}

export { HISTORY_LINKS } from "../analysis/history/assets";
