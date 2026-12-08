/**
 * Heatmap tile builders: data → plain, serializable tiles (+ precomputed treemap layouts for a phone-sized and a
 * desktop-sized box). Pure: no React, no fetching, no clock. The client renderer only toggles the color period.
 */
import { fmtKrw, fmtKrwUnit, fmtMoney, fmtPct, fmtUsd, fmtUsdUnit, isNum } from "../../format";
import type { AssetCap, Coin, StockQuote } from "../../types";
import { isPeggedOrDerivative } from "./altseason";
import { squarify, toPercent, type Rect } from "./treemap";

export type HeatPeriod = "1d" | "24h" | "7d" | "30d";

export const HEAT_PERIOD_LABEL: Record<HeatPeriod, string> = { "1d": "전일 대비", "24h": "24시간", "7d": "7일", "30d": "30일" };

export interface HeatTile {
  key: string;
  /** Korean display name */
  name: string;
  /** short label for small tiles (ticker / symbol); falls back to name */
  short: string;
  href: string;
  /** size weight (market cap, any single currency per map) */
  weight: number;
  changes: Partial<Record<HeatPeriod, number | null>>;
  priceText: string;
  capText: string;
  /** market cap is an estimate */
  estimated?: boolean;
}

/** What fits inside a tile at a given pixel size. */
export type LabelLevel = "full" | "name" | "short" | "none";

export interface PlacedTile extends HeatTile {
  /** percent rects: m = phone box, d = desktop box */
  m: Rect;
  d: Rect;
  mLabel: LabelLevel;
  dLabel: LabelLevel;
  /** name font size (px) per box */
  mFont: number;
  dFont: number;
  /** tooltip / accessible description */
  title: string;
}

/** Nominal pixel boxes the layouts are computed for (the HTML keeps the same aspect ratio and scales). */
export const HEAT_BOX = {
  mobile: { w: 360, h: 480 },
  desktop: { w: 960, h: 520 },
  compactMobile: { w: 360, h: 300 },
  compactDesktop: { w: 960, h: 360 },
} as const;

export function labelLevel(wPx: number, hPx: number, text: string, short = text): LabelLevel {
  const len = Math.max(2, [...text].length);
  const font = labelFont(wPx, hPx);
  if (wPx >= Math.max(56, len * font * 0.95 + 6) && hPx >= 44) return "full";
  if (wPx >= Math.max(44, len * 11 + 6) && hPx >= 26) return "name";
  if (wPx >= Math.max(28, [...short].length * 7 + 6) && hPx >= 18) return "short";
  return "none";
}

export function labelFont(wPx: number, hPx: number): number {
  const f = Math.min(wPx / 6, hPx / 3.4);
  return Math.round(Math.max(11, Math.min(26, f)));
}

function tileTitle(t: HeatTile, periods: readonly HeatPeriod[]): string {
  const ch = periods
    .map((p) => (isNum(t.changes[p]) ? `${HEAT_PERIOD_LABEL[p]} ${fmtPct(t.changes[p] as number)}` : null))
    .filter(Boolean)
    .join(" · ");
  return [t.short && t.short !== t.name ? `${t.name} (${t.short})` : t.name, `가격 ${t.priceText}`, ch, `시가총액 ${t.capText}${t.estimated ? " (추정)" : ""}`].filter(Boolean).join(" · ");
}

/** Lay tiles out for both boxes. Tiles without a positive weight are dropped. Order: weight desc. */
export function placeTiles(
  tiles: readonly HeatTile[],
  periods: readonly HeatPeriod[],
  boxes: { mobile: { w: number; h: number }; desktop: { w: number; h: number } } = HEAT_BOX,
): PlacedTile[] {
  const list = tiles.filter((t) => isNum(t.weight) && t.weight > 0).sort((a, b) => b.weight - a.weight);
  const weights = list.map((t) => t.weight);
  const mr = squarify(weights, boxes.mobile.w, boxes.mobile.h);
  const dr = squarify(weights, boxes.desktop.w, boxes.desktop.h);
  return list.map((t, i) => {
    const m = mr[i];
    const d = dr[i];
    return {
      ...t,
      m: toPercent(m, boxes.mobile.w, boxes.mobile.h),
      d: toPercent(d, boxes.desktop.w, boxes.desktop.h),
      mLabel: labelLevel(m.w, m.h, t.name, t.short),
      dLabel: labelLevel(d.w, d.h, t.name, t.short),
      mFont: labelFont(m.w, m.h),
      dFont: labelFont(d.w, d.h),
      title: tileTitle(t, periods),
    };
  });
}

/* ───────────────────────────── per-market builders ───────────────────────────── */

/** /bitcoin has its own page; every other coin lives at /crypto/<id>. */
export function coinHref(id: string): string {
  return id === "bitcoin" ? "/bitcoin" : `/crypto/${id}`;
}

/** Optional resolver for individual stock pages (e.g. `/stocks/<ticker>`); return null to fall back to /stocks. */
export type StockHrefResolver = (q: { market: "KR" | "US"; symbol: string }) => string | null | undefined;

const defaultStockHref = () => "/stocks";

/** Top `limit` coins by market cap, stablecoins / pegged / wrapped tokens excluded. Weight = USD market cap. */
export function coinTiles(coins: readonly Coin[], usdkrw: number, limit = 50): HeatTile[] {
  return [...coins]
    .filter((c) => c.marketCapUsd > 0 && !isPeggedOrDerivative(c))
    .sort((a, b) => a.rank - b.rank)
    .slice(0, limit)
    .map((c) => ({
      key: `coin:${c.id}`,
      name: c.nameKo,
      short: c.symbol,
      href: coinHref(c.id),
      weight: c.marketCapUsd,
      changes: { "24h": c.change24h ?? null, "7d": c.change7d ?? null, "30d": c.change30d ?? null },
      priceText: isNum(c.upbitKrw) ? `${fmtKrw(c.upbitKrw)} (업비트)` : `${fmtKrw(c.priceKrw)} (${fmtUsd(c.priceUsd)})`,
      capText: isNum(usdkrw) && usdkrw > 0 ? fmtKrwUnit(c.marketCapUsd * usdkrw, 1) : fmtUsdUnit(c.marketCapUsd),
    }));
}

/** Korean large caps. Weight = (estimated) KRW market cap. */
export function krStockTiles(kr: readonly StockQuote[], limit = 30, stockHref: StockHrefResolver = defaultStockHref): HeatTile[] {
  return kr
    .filter((s) => isNum(s.marketCapKrw) && (s.marketCapKrw as number) > 0)
    .sort((a, b) => (b.marketCapKrw as number) - (a.marketCapKrw as number))
    .slice(0, limit)
    .map((s) => ({
      key: `kr:${s.key}`,
      name: s.name,
      short: s.name,
      href: stockHref({ market: "KR", symbol: s.key }) ?? "/stocks",
      weight: s.marketCapKrw as number,
      changes: { "1d": s.changePct },
      priceText: fmtKrw(s.price),
      capText: fmtKrwUnit(s.marketCapKrw, 1),
      estimated: s.mcapEstimated ?? true,
    }));
}

/** US largest caps. Weight = USD market cap. */
export function usStockTiles(us: readonly StockQuote[], usdkrw: number, limit = 30, stockHref: StockHrefResolver = defaultStockHref): HeatTile[] {
  return us
    .filter((s) => isNum(s.marketCap) && (s.marketCap as number) > 0)
    .sort((a, b) => (b.marketCap as number) - (a.marketCap as number))
    .slice(0, limit)
    .map((s) => ({
      key: `us:${s.symbol}`,
      name: s.name,
      short: s.symbol,
      href: stockHref({ market: "US", symbol: s.symbol }) ?? "/stocks",
      weight: s.marketCap as number,
      changes: { "1d": s.changePct },
      priceText: fmtMoney(s.price, s.currency || "USD"),
      capText: isNum(usdkrw) && usdkrw > 0 ? fmtKrwUnit((s.marketCap as number) * usdkrw, 1) : fmtUsdUnit(s.marketCap),
    }));
}

/** World ranking (금·은·코인·주식 together). Weight = USD market cap. */
export function worldTiles(world: readonly AssetCap[], limit = 40, stockHref: StockHrefResolver = defaultStockHref): HeatTile[] {
  return world
    .filter((a) => a.marketCapUsd > 0)
    .slice(0, limit)
    .map((a) => {
      let href = a.href ?? "/market-cap";
      if (a.kind === "crypto" && a.key.startsWith("coin:")) href = coinHref(a.key.slice(5));
      else if (a.kind === "stock" && a.key.startsWith("kr:")) href = stockHref({ market: "KR", symbol: a.key.slice(3) }) ?? "/stocks";
      else if (a.kind === "stock" && a.key.startsWith("us:")) href = stockHref({ market: "US", symbol: a.key.slice(3) }) ?? "/stocks";
      const short = a.kind === "crypto" || (a.kind === "stock" && a.country !== "KR" && a.symbol && !/\d/.test(a.symbol)) ? (a.symbol ?? a.name) : a.name;
      return {
        key: `world:${a.key}`,
        name: a.name,
        short,
        href,
        weight: a.marketCapUsd,
        changes: { "1d": a.changePct },
        priceText: fmtMoney(a.price, a.priceCurrency),
        capText: fmtKrwUnit(a.marketCapKrw, 1),
        estimated: a.estimated,
      };
    });
}

/** Count of up / down / flat tiles for a period (flat = |change| < 0.05%). */
export function breadth(tiles: readonly HeatTile[], period: HeatPeriod): { up: number; down: number; flat: number; total: number } {
  let up = 0;
  let down = 0;
  let flat = 0;
  for (const t of tiles) {
    const v = t.changes[period];
    if (!isNum(v)) continue;
    if (v >= 0.05) up++;
    else if (v <= -0.05) down++;
    else flat++;
  }
  return { up, down, flat, total: up + down + flat };
}

/** Market-cap-weighted average change for a period (tiles without that change are skipped). */
export function weightedChange(tiles: readonly HeatTile[], period: HeatPeriod): number | null {
  let sw = 0;
  let s = 0;
  for (const t of tiles) {
    const v = t.changes[period];
    if (!isNum(v) || !(t.weight > 0)) continue;
    sw += t.weight;
    s += t.weight * v;
  }
  return sw > 0 ? s / sw : null;
}
