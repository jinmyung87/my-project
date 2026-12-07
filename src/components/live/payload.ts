/**
 * Pure builder for GET /api/quotes. No Next.js imports, no clock — unit-tested in __tests__/payload.test.ts.
 * Input = the results of the existing cached getters (any of them may be null).
 */
import type { ChartAnalysis, CoreChartAssetId, PriceZone } from "@/lib/analysis/chart/contracts";
import type { CryptoData, FxData, GoldData, StockData } from "@/lib/types";
import { QUOTES_VERSION, type LiveQuote, type LiveTa, type QuotesPayload } from "./types";

export interface QuotesInput {
  fx: FxData | null;
  gold: GoldData | null;
  crypto: CryptoData | null;
  stocks: StockData | null;
  analyses: ChartAnalysis[];
}

/** how many Upbit-listed coins (by market cap) are included */
export const LIVE_COIN_LIMIT = 30;

const fin = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);

/** Round to keep the JSON small: ≥1000 → 0–2 decimals depending on size, small values → 4 significant digits. */
export function roundPrice(n: number): number {
  if (!fin(n)) return n;
  const abs = Math.abs(n);
  if (abs >= 1000) return Math.round(n * 100) / 100;
  if (abs === 0) return 0;
  const digits = Math.max(2, 4 - Math.floor(Math.log10(abs)) - 1);
  const p = 10 ** Math.min(digits, 10);
  return Math.round(n * p) / p;
}

const pct = (n: number | undefined) => (fin(n) ? Math.round(n * 100) / 100 : undefined);

function put(q: Record<string, LiveQuote>, key: string, v: LiveQuote | null) {
  if (!v || !fin(v.p)) return;
  const clean: LiveQuote = { ...v, p: roundPrice(v.p) };
  for (const k of Object.keys(clean) as Array<keyof LiveQuote>) if (clean[k] === undefined) delete clean[k];
  q[key] = clean;
}

/** Core chart asset → quote key + field whose units match the analysis series (zones). Other ids are coins (Upbit KRW). */
export const TA_SOURCE: Record<CoreChartAssetId, { key: string; field: "p" | "u" }> = {
  bitcoin: { key: "coin:bitcoin", field: "u" }, // analysis uses BTC-USD
  ethereum: { key: "coin:ethereum", field: "p" }, // Upbit KRW
  ripple: { key: "coin:ripple", field: "p" },
  gold: { key: "gold:intl", field: "p" }, // USD/oz
  usdkrw: { key: "fx:usd", field: "p" },
  kospi: { key: "index:kospi", field: "p" },
  kosdaq: { key: "index:kosdaq", field: "p" },
  spx: { key: "index:spx", field: "p" },
  nasdaq: { key: "index:nasdaq", field: "p" },
};

/** Live price source for an analysis id: core table, else the coin's Upbit KRW price (or USD price for USD series). */
export function taSource(id: string, currency: string): { key: string; field: "p" | "u" } {
  const core = (TA_SOURCE as Record<string, { key: string; field: "p" | "u" }>)[id];
  if (core) return core;
  return { key: `coin:${id}`, field: currency === "USD" ? "u" : "p" };
}

/** Nearest zone of a kind relative to `price` (by distance to the band, 0 when inside). */
export function nearestBand(zones: PriceZone[], kind: PriceZone["kind"], price: number): [number, number] | undefined {
  let best: PriceZone | undefined;
  let bestD = Infinity;
  for (const z of zones) {
    if (z.kind !== kind) continue;
    const d = price < z.low ? z.low - price : price > z.high ? price - z.high : 0;
    if (d < bestD) {
      bestD = d;
      best = z;
    }
  }
  return best ? [roundPrice(best.low), roundPrice(best.high)] : undefined;
}

export function buildQuotesPayload({ fx, gold, crypto, stocks, analyses }: QuotesInput): QuotesPayload {
  const q: Record<string, LiveQuote> = {};
  const statuses = [fx?.status, gold?.status, crypto?.status, stocks?.status].filter((s): s is NonNullable<typeof s> => Boolean(s));

  /* FX */
  for (const r of fx?.rates ?? []) {
    const slug = r.def.slug;
    put(q, `fx:${slug}`, {
      n: r.code === "USD" ? "원/달러" : r.def.name,
      p: r.price,
      c: pct(r.changePct),
      cur: "KRW",
      sfx: r.unit !== 1 ? `(${r.unit}${r.code === "JPY" ? "엔" : ` ${r.code}`})` : undefined,
      href: slug === "usd" ? "/exchange" : `/exchange/${slug}`,
    });
  }
  if (!q["fx:usd"] && gold) put(q, "fx:usd", { n: "원/달러", p: gold.usdkrw.price, c: pct(gold.usdkrw.changePct), cur: "KRW", href: "/exchange" });

  /* Gold */
  if (gold) {
    put(q, "gold", { n: "금 1돈", p: gold.krwPerDon, c: pct(gold.donChangePct), cur: "KRW", sfx: "/돈", href: "/gold" });
    put(q, "gold:intl", { n: "국제 금", p: gold.intl.price, c: pct(gold.intl.changePct), cur: "USD", sfx: "/oz", href: "/gold" });
  }

  /* Crypto: Upbit-listed coins by market cap (Upbit 원화 가격 + Upbit 전일 대비 %) */
  if (crypto) {
    const upChange = new Map(crypto.upbit.map((t) => [t.symbol, t.changePct]));
    let n = 0;
    for (const c of crypto.coins) {
      if (n >= LIVE_COIN_LIMIT) break;
      if (c.isStable || !fin(c.upbitKrw)) continue;
      n++;
      put(q, `coin:${c.id}`, {
        n: c.nameKo,
        p: c.upbitKrw,
        c: pct(upChange.get(c.symbol) ?? c.change24h),
        cur: "KRW",
        u: roundPrice(c.priceUsd),
        k: pct(c.kimchiPct),
        href: c.id === "bitcoin" ? "/bitcoin" : `/crypto/${c.id}`,
      });
    }
    const btc = crypto.coins.find((c) => c.id === "bitcoin");
    if (btc && fin(btc.kimchiPct)) put(q, "kimchi:btc", { n: "BTC 김프", p: btc.kimchiPct, cur: "%", href: "/bitcoin" });
    if (crypto.fearGreed) put(q, "fng", { n: "공포탐욕", p: crypto.fearGreed.value, cur: "", l: crypto.fearGreed.labelKo, href: "/bitcoin" });
  }

  /* Indices */
  for (const key of ["kospi", "kosdaq", "spx", "nasdaq"]) {
    const i = stocks?.indices.find((x) => x.key === key);
    if (i) put(q, `index:${key}`, { n: i.name, p: i.price, c: pct(i.changePct), cur: "pt", href: "/stocks" });
  }

  /* Chart analysis */
  const ta: QuotesPayload["ta"] = {};
  for (const a of analyses) {
    if (a.insufficient) continue;
    const src = taSource(a.meta.id, a.meta.currency);
    const live = src ? q[src.key] : undefined;
    const pxRaw = live ? (src.field === "u" ? live.u : live.p) : undefined;
    const px = fin(pxRaw) ? pxRaw : fin(a.price) ? roundPrice(a.price) : null;
    const entry: LiveTa = {
      n: a.meta.name,
      b: a.bias.label,
      s: Math.round(a.bias.score),
      side: a.bias.side,
      px,
      cur: a.meta.currency,
      d: a.meta.digits,
    };
    const ref = px ?? a.price;
    const sup = nearestBand(a.zones, "support", ref);
    const res = nearestBand(a.zones, "resistance", ref);
    if (sup) entry.sup = sup;
    if (res) entry.res = res;
    ta[a.meta.id] = entry;
  }

  const times = statuses.map((s) => s.fetchedAt).filter((t) => fin(t) && t > 0);
  return {
    v: QUOTES_VERSION,
    asOf: times.length ? Math.max(...times) : 0,
    stale: statuses.some((s) => s.stale),
    q,
    ta,
  };
}
