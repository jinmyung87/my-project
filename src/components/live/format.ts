/**
 * Pure helpers shared by the ticker, the tab title and the alert engine (no React, no clock).
 */
import type { ChartAssetId, CoreChartAssetId } from "@/lib/analysis/chart/contracts";
import { arrowOf, fmtNum, fmtPct, fmtPrice, isNum } from "@/lib/format";
import type { LiveQuote, LiveTa, QuotesPayload } from "./types";

/** KRW: exchange rates keep 2 decimals (1,312.48), larger prices are whole won, tiny coin prices use 4 significant digits. */
function krw(p: number): string {
  if (Math.abs(p) >= 100 && Math.abs(p) < 10_000 && !Number.isInteger(p)) return fmtNum(p, 2);
  return fmtPrice(p, "KRW");
}

/** "64,325,000원" · "$47,412" · "5,223.94" · "3.33%" · "6" */
export function fmtLive(q: Pick<LiveQuote, "p" | "cur">): string {
  if (!isNum(q.p)) return "-";
  switch (q.cur) {
    case "KRW":
      return `${krw(q.p)}원`;
    case "USD":
      return `$${fmtPrice(q.p, "USD")}`;
    case "pt":
      return fmtNum(q.p, 2);
    case "%":
      return fmtPct(q.p, 2);
    default:
      return fmtNum(q.p, 0);
  }
}

/** Compact for the tab title: "₩64,325,000" · "$3,774.50" · "5,223.94" */
export function fmtTitlePrice(q: Pick<LiveQuote, "p" | "cur">): string {
  if (!isNum(q.p)) return "-";
  if (q.cur === "KRW") return `₩${krw(q.p)}`;
  if (q.cur === "USD") return `$${fmtPrice(q.p, "USD")}`;
  return fmtLive(q);
}

/** "▲1.29%" / "▼0.42%" / "−0.00%" (no sign, the arrow carries it) */
export function fmtArrowPct(c: number | undefined): string {
  if (!isNum(c)) return "";
  return `${arrowOf(c)}${fmtPct(Math.abs(c), 2, false)}`;
}

/** A level in the analysis units: "$58,460" · "1,320.00원" · "5,033" */
export function fmtLevelTa(n: number, ta: Pick<LiveTa, "cur" | "d">): string {
  const s = fmtNum(n, Number.isInteger(n) ? 0 : Math.min(ta.d, 2));
  return ta.cur === "KRW" ? `${s}원` : ta.cur === "USD" ? `$${s}` : s;
}

/** "$58,460~$58,900" / "2,232,000~2,242,000원" */
export function fmtBandTa(band: [number, number], ta: Pick<LiveTa, "cur" | "d">): string {
  const lo = Math.min(band[0], band[1]);
  const hi = Math.max(band[0], band[1]);
  const d = Number.isInteger(lo) && Number.isInteger(hi) ? 0 : Math.min(ta.d, 2);
  const a = fmtNum(lo, d);
  const b = fmtNum(hi, d);
  if (ta.cur === "KRW") return `${a}~${b}원`;
  if (ta.cur === "USD") return `$${a}~$${b}`;
  return `${a}~${b}`;
}

/* ───────────────────────────── route → asset ───────────────────────────── */

export interface RouteAsset {
  /** quote key in QuotesPayload.q */
  key: string;
  /** label used in the tab title; `null` → use the quote name + " 시세" */
  label: string | null;
}

/** /analysis/<id> → quote key holding the live price shown to users (KRW for BTC; Upbit KRW for coins). */
const ANALYSIS_QUOTE: Record<CoreChartAssetId, string> = {
  bitcoin: "coin:bitcoin",
  ethereum: "coin:ethereum",
  ripple: "coin:ripple",
  gold: "gold:intl",
  usdkrw: "fx:usd",
  kospi: "index:kospi",
  kosdaq: "index:kosdaq",
  spx: "index:spx",
  nasdaq: "index:nasdaq",
};

const SLUG_RE = /^[a-z0-9-]{1,64}$/;

/** /analysis/<id> → live quote key: core assets from the table, other ids are coins (coin:<id>). */
export function analysisQuoteKey(id: string): string {
  return (ANALYSIS_QUOTE as Record<string, string>)[id] ?? `coin:${id}`;
}

/**
 * Which live quote a market page is about (for the tab-title ticker). null = not a market page.
 * /bitcoin · /crypto/[id] · /gold · /exchange · /exchange/[slug] · /stocks · /analysis/[asset]
 */
export function assetForPath(pathname: string | null | undefined): RouteAsset | null {
  if (!pathname) return null;
  const path = pathname.split(/[?#]/)[0].replace(/\/+$/, "") || "/";
  const parts = path.split("/").filter(Boolean);
  if (parts.length === 1) {
    switch (parts[0]) {
      case "bitcoin":
        return { key: "coin:bitcoin", label: "비트코인 시세" };
      case "gold":
        return { key: "gold", label: "금시세" };
      case "exchange":
        return { key: "fx:usd", label: "달러 환율" };
      case "stocks":
        return { key: "index:kospi", label: "코스피" };
    }
    return null;
  }
  if (parts.length === 2) {
    const [hub, rawId] = parts;
    let id: string;
    try {
      id = decodeURIComponent(rawId).toLowerCase();
    } catch {
      return null;
    }
    if (!SLUG_RE.test(id)) return null;
    if (hub === "crypto") return { key: `coin:${id}`, label: id === "bitcoin" ? "비트코인 시세" : null };
    if (hub === "exchange") return { key: `fx:${id}`, label: id === "usd" ? "달러 환율" : null };
    if (hub === "analysis") return { key: analysisQuoteKey(id), label: null };
  }
  return null;
}

/** "₩64,325,000 ▲1.29% · 비트코인 시세 | 시세나침반" — null when the payload has no quote for the page. */
export function tickerTitle(pathname: string, data: QuotesPayload | null, siteName: string): string | null {
  const asset = assetForPath(pathname);
  if (!asset || !data) return null;
  const q = data.q[asset.key];
  if (!q || !isNum(q.p)) return null;
  let label = asset.label;
  if (!label) {
    const parts = pathname.split("/").filter(Boolean);
    if (parts[0] === "analysis") label = `${data.ta[parts[1]]?.n ?? q.n} 차트 분석`;
    else if (parts[0] === "exchange") label = `${q.n} 환율`;
    else label = `${q.n} 시세`;
  }
  const change = fmtArrowPct(q.c);
  return `${fmtTitlePrice(q)}${change ? ` ${change}` : ""} · ${label} | ${siteName}`;
}

/**
 * WatchButton id → alert target ("알림 받기" next to ☆ 관심 추가).
 * gold · fx:usd · coin:<id> · index:<key> · analysis:<asset>
 */
export function alertTargetForWatchId(id: string): { key: string; ta?: ChartAssetId } | null {
  if (id.startsWith("analysis:")) {
    const a = id.slice("analysis:".length);
    return SLUG_RE.test(a) ? { key: analysisQuoteKey(a), ta: a } : null;
  }
  if (id === "gold") return { key: "gold", ta: "gold" };
  if (id === "fx:usd") return { key: "fx:usd", ta: "usdkrw" };
  if (/^coin:[a-z0-9-]{1,64}$/.test(id)) return { key: id, ta: id.slice(5) }; // top coins also have a chart analysis
  if (id === "index:kospi") return { key: "index:kospi", ta: "kospi" };
  if (/^(fx|coin|index):[a-z0-9-]{1,64}$/.test(id)) return { key: id };
  return null;
}
