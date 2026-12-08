/**
 * 개별 종목 페이지(/stocks/<ticker>) 유니버스 — slug 파싱, 링크 헬퍼. Pure module (no Next imports), safe in tests,
 * Server and Client Components.
 *
 * - 국내: KR_STOCKS 전체, slug = 6자리 종목코드 (/stocks/005930)
 * - 미국: US_NAMES_KO 의 대형주(중복 클래스 GOOG·BRK-A 제외), slug = 소문자 티커 (/stocks/nvda, /stocks/brk-b)
 *
 * Other pages (heatmap, market-cap, trending…) should link with `stockHref(codeOrTicker)`; it returns undefined
 * for symbols without a page, so callers can fall back to plain text.
 */
import { KR_STOCKS, US_NAMES_KO } from "./universe";

export interface StockPageDef {
  /** URL slug: 6-digit code (KR) or lowercase ticker (US) */
  slug: string;
  market: "KR" | "US";
  /** Yahoo symbol: 005930.KS / NVDA / BRK-B */
  symbol: string;
  /** display ticker: 005930 / NVDA */
  ticker: string;
  /** Korean display name */
  name: string;
  sector: string;
  currency: "KRW" | "USD";
  /** KR: KOSPI | KOSDAQ; US: undefined (exchange varies) */
  exchange?: "KOSPI" | "KOSDAQ";
  /** estimated common shares (KR only) → 추정 시가총액 */
  shares?: number;
  /** watchlist id (convention from retention/watchlistStore): stock:005930 / stock:NVDA */
  watchId: string;
}

/** Korean sector labels for the US universe (used for "같은 업종 다른 종목"). */
const US_SECTORS: Record<string, string> = {
  AAPL: "빅테크",
  MSFT: "빅테크",
  GOOGL: "빅테크",
  AMZN: "빅테크",
  META: "빅테크",
  NVDA: "반도체",
  AVGO: "반도체",
  TSM: "반도체",
  AMD: "반도체",
  INTC: "반도체",
  MU: "반도체",
  ASML: "반도체",
  ORCL: "소프트웨어·AI",
  PLTR: "소프트웨어·AI",
  CRM: "소프트웨어·AI",
  ANT: "소프트웨어·AI",
  "BRK-B": "금융",
  JPM: "금융",
  BAC: "금융",
  V: "결제",
  MA: "결제",
  LLY: "헬스케어",
  UNH: "헬스케어",
  JNJ: "헬스케어",
  ABBV: "헬스케어",
  WMT: "소비재·유통",
  COST: "소비재·유통",
  HD: "소비재·유통",
  PG: "소비재·유통",
  KO: "소비재·유통",
  TSLA: "전기차",
  NFLX: "미디어",
  XOM: "에너지",
  SPCX: "우주항공",
  COIN: "가상자산 관련주",
  MSTR: "가상자산 관련주",
};

/** Share classes that duplicate another listing — no separate page. */
const US_EXCLUDED = new Set(["GOOG", "BRK-A"]);

export const KR_STOCK_PAGES: StockPageDef[] = KR_STOCKS.map((s) => ({
  slug: s.code,
  market: "KR" as const,
  symbol: s.symbol,
  ticker: s.code,
  name: s.name,
  sector: s.sector,
  currency: "KRW" as const,
  exchange: s.symbol.endsWith(".KQ") ? ("KOSDAQ" as const) : ("KOSPI" as const),
  shares: s.shares,
  watchId: `stock:${s.code}`,
}));

export const US_STOCK_PAGES: StockPageDef[] = Object.entries(US_NAMES_KO)
  .filter(([sym]) => !US_EXCLUDED.has(sym))
  .map(([sym, name]) => ({
    slug: sym.toLowerCase(),
    market: "US" as const,
    symbol: sym,
    ticker: sym,
    // "버크셔 해서웨이" is shared by both classes; the B share is the one people search for.
    name,
    sector: US_SECTORS[sym] ?? "미국 대형주",
    currency: "USD" as const,
    watchId: `stock:${sym}`,
  }));

export const STOCK_PAGES: StockPageDef[] = [...KR_STOCK_PAGES, ...US_STOCK_PAGES];

const BY_SLUG = new Map(STOCK_PAGES.map((d) => [d.slug, d]));
/** every accepted spelling (code, ticker, Yahoo symbol, slug) → def, upper-cased */
const BY_ALIAS = new Map<string, StockPageDef>();
for (const d of STOCK_PAGES) {
  for (const a of [d.slug, d.ticker, d.symbol]) BY_ALIAS.set(a.toUpperCase(), d);
}
// "BRK.B" / "BRK B" style spellings
for (const d of US_STOCK_PAGES) if (d.ticker.includes("-")) BY_ALIAS.set(d.ticker.replace("-", "."), d);

/** /stocks/<slug> */
export function stockPagePath(def: Pick<StockPageDef, "slug">): string {
  return `/stocks/${def.slug}`;
}

/**
 * Resolve a raw URL segment to a stock page.
 * - exact canonical slug → `{ def, canonical: true }`
 * - other accepted spellings (NVDA, 005930.KS, brk.b, URL-encoded) → `{ def, canonical: false }` (caller redirects)
 * - anything else → null (caller calls notFound()).
 */
export function parseStockSlug(raw: string | null | undefined): { def: StockPageDef; canonical: boolean } | null {
  if (typeof raw !== "string") return null;
  let s = raw;
  try {
    s = decodeURIComponent(raw);
  } catch {
    return null;
  }
  s = s.trim();
  if (!s || s.length > 12 || !/^[A-Za-z0-9.\-]+$/.test(s)) return null;
  const exact = BY_SLUG.get(s);
  if (exact) return { def: exact, canonical: true };
  const alias = BY_ALIAS.get(s.toUpperCase());
  return alias ? { def: alias, canonical: false } : null;
}

/**
 * Link to a stock page from any code/ticker/Yahoo symbol ("005930", "005930.KS", "NVDA", "nvda", "BRK-B").
 * Returns undefined when the stock has no page. Also accepts AssetCap-style keys ("kr:005930", "us:NVDA").
 */
export function stockHref(key: string | null | undefined): string | undefined {
  if (!key) return undefined;
  const k = key.replace(/^(kr|us|stock):/i, "");
  const hit = BY_ALIAS.get(k.toUpperCase());
  return hit ? stockPagePath(hit) : undefined;
}

export interface StockPageLink {
  href: string;
  /** "삼성전자 주가" */
  label: string;
  /** "005930 · 반도체" */
  desc: string;
  market: "KR" | "US";
  /** Korean name only */
  name: string;
  ticker: string;
}

/** Static link list (no prices) for hubs, footers and related-link blocks. Order: KR (universe order) then US. */
export const STOCK_PAGE_LINKS: StockPageLink[] = STOCK_PAGES.map((d) => ({
  href: stockPagePath(d),
  label: `${d.name} 주가`,
  desc: `${d.ticker === d.name ? "" : `${d.ticker} · `}${d.sector}`,
  market: d.market,
  name: d.name,
  ticker: d.ticker,
}));

/** Same-sector stocks of the same market (excluding itself). */
export function sectorPeers(def: StockPageDef): StockPageDef[] {
  return STOCK_PAGES.filter((d) => d.market === def.market && d.sector === def.sector && d.slug !== def.slug);
}
