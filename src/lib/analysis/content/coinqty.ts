/**
 * "수량별 코인 가격" programmatic pages:
 *   /crypto/<id>/qty-<amount>   e.g. /crypto/bitcoin/qty-0.1 = "비트코인 0.1개 가격", /crypto/ripple/qty-10000 = "리플 1만개 가격"
 *
 * Only curated (coin, amount) pairs resolve — the slug must be the canonical `String(amount)` (no leading zeros,
 * trailing zeros, commas, exponents), so every page has exactly one URL. Pure functions of the data passed in
 * (no fetching, no clock). Past values are estimates from USD % changes and are labelled 추정.
 * Descriptive only: never advice to buy/sell or to wait.
 */
import type { MetadataRoute } from "next";
import { COIN_NAME_KO } from "../../data/universe";
import { fmtKrw, fmtKstDate, fmtNum, fmtPct, fmtUsd, isNum } from "../../format";
import { absoluteUrl } from "../../seo";
import type { Coin } from "../../types";
import type { FaqItem, Insight } from "../contracts";
import { koNum } from "./convert";
import { josa } from "./fx";

/* ───────────────────────────── curated amounts ───────────────────────────── */

export interface QtyCoinDef {
  id: string;
  symbol: string;
  /** ascending */
  amounts: readonly number[];
}

/** Popular Upbit KRW-listed coins × the quantities people search ("0.1 비트코인", "리플 1만개", "시바이누 1억개"). */
export const COIN_QTY: readonly QtyCoinDef[] = [
  { id: "bitcoin", symbol: "BTC", amounts: [0.001, 0.005, 0.01, 0.05, 0.1, 0.2, 0.5, 1, 2, 10] },
  { id: "ethereum", symbol: "ETH", amounts: [0.01, 0.05, 0.1, 0.5, 1, 2, 5, 10, 32] },
  { id: "ripple", symbol: "XRP", amounts: [10, 100, 500, 1000, 5000, 10000, 50000, 100000] },
  { id: "solana", symbol: "SOL", amounts: [0.1, 0.5, 1, 5, 10, 100] },
  { id: "dogecoin", symbol: "DOGE", amounts: [100, 1000, 5000, 10000, 100000] },
  { id: "cardano", symbol: "ADA", amounts: [100, 1000, 10000] },
  { id: "tron", symbol: "TRX", amounts: [100, 1000, 10000] },
  { id: "shiba-inu", symbol: "SHIB", amounts: [1000000, 10000000, 100000000, 1000000000] },
  { id: "pepe", symbol: "PEPE", amounts: [1000000, 10000000, 100000000, 1000000000] },
  { id: "stellar", symbol: "XLM", amounts: [100, 1000, 10000] },
  { id: "chainlink", symbol: "LINK", amounts: [1, 10, 100] },
  { id: "sui", symbol: "SUI", amounts: [1, 10, 100, 1000] },
  { id: "avalanche-2", symbol: "AVAX", amounts: [1, 10, 100] },
  { id: "hedera-hashgraph", symbol: "HBAR", amounts: [100, 1000, 10000] },
  { id: "ethereum-classic", symbol: "ETC", amounts: [1, 10, 100] },
  { id: "bitcoin-cash", symbol: "BCH", amounts: [0.1, 1, 10] },
  { id: "polkadot", symbol: "DOT", amounts: [1, 10, 100] },
];

const BY_ID = new Map(COIN_QTY.map((d) => [d.id, d]));

export function qtyCoinDef(id: string): QtyCoinDef | undefined {
  return BY_ID.get(id);
}

export function hasCoinQty(id: string): boolean {
  return BY_ID.has(id);
}

/** Korean search name of a curated coin ("비트코인"). */
export function qtyCoinName(def: QtyCoinDef): string {
  return COIN_NAME_KO[def.symbol] ?? def.symbol;
}

/** URL segment: "qty-0.1", "qty-10000". */
export function qtySlug(amount: number): string {
  return `qty-${String(amount)}`;
}

export function qtyPath(id: string, amount: number): string {
  return `/crypto/${id}/${qtySlug(amount)}`;
}

export interface QtyTarget {
  def: QtyCoinDef;
  amount: number;
}

/** Strict parser: canonical slug of a curated amount for a curated coin, else null. */
export function parseQtySlug(id: string, slug: string): QtyTarget | null {
  const def = BY_ID.get(id);
  if (!def) return null;
  const m = /^qty-((?:0|[1-9]\d{0,11})(?:\.\d{1,8})?)$/.exec(slug);
  if (!m) return null;
  const amount = Number(m[1]);
  if (!Number.isFinite(amount) || amount <= 0 || String(amount) !== m[1]) return null;
  if (!def.amounts.includes(amount)) return null;
  return { def, amount };
}

/** Every { id, qty } pair — for generateStaticParams. */
export function coinQtyParams(): Array<{ id: string; qty: string }> {
  return COIN_QTY.flatMap((d) => d.amounts.map((a) => ({ id: d.id, qty: qtySlug(a) })));
}

/** Sitemap entries for all qty pages. `lastModifiedSec` = data time (unix seconds) when known. */
export function coinQtySitemapEntries(lastModifiedSec?: number): MetadataRoute.Sitemap {
  const lm = isNum(lastModifiedSec) ? new Date(lastModifiedSec * 1000) : undefined;
  return coinQtyParams().map((p) => ({
    url: absoluteUrl(`/crypto/${p.id}/${p.qty}`),
    changeFrequency: "hourly" as const,
    priority: 0.5,
    ...(lm ? { lastModified: lm } : {}),
  }));
}

/** Link list for a coin page's "수량별 환산" grid (empty for coins without qty pages). */
export function coinQtyLinks(id: string): Array<{ href: string; label: string; amount: number }> {
  const def = BY_ID.get(id);
  if (!def) return [];
  const name = qtyCoinName(def);
  return def.amounts.map((a) => ({ href: qtyPath(id, a), label: `${name} ${qtyText(a)}`, amount: a }));
}

/* ───────────────────────────── wording ───────────────────────────── */

/** "0.1개", "1개", "1000개", "1만개", "100만개", "1억개", "10억개" */
export function qtyText(amount: number): string {
  if (Number.isInteger(amount)) return `${koNum(amount)}개`;
  return `${String(amount)}개`;
}

/** "비트코인 0.1개" */
export function qtyLabel(def: QtyCoinDef, amount: number): string {
  return `${qtyCoinName(def)} ${qtyText(amount)}`;
}

/** Won amount in words, 만원 precision above 1만원: 135,204,000 → "1억 3,520만원"; 8,450 → "8,450원". */
export function krwWords(n: number): string {
  if (!isNum(n)) return "-";
  const v = Math.round(Math.abs(n));
  const sign = n < 0 ? "-" : "";
  if (v < 10000) return `${sign}${fmtNum(v)}원`;
  const eok = Math.floor(v / 1e8);
  const man = Math.round((v % 1e8) / 1e4);
  // rounding 9,999.6만 → carry into 억
  const e = man === 10000 ? eok + 1 : eok;
  const m = man === 10000 ? 0 : man;
  if (e > 0) return `${sign}${fmtNum(e)}억${m ? ` ${fmtNum(m)}만` : ""}원`;
  return `${sign}${fmtNum(m)}만원`;
}

/** Exact won rounded: 135,204,321원 (below 100원 keeps 2 decimals). */
export function wonExact(n: number): string {
  if (!isNum(n)) return "-";
  return Math.abs(n) >= 100 ? `${fmtNum(Math.round(n))}원` : `${fmtNum(n, 2)}원`;
}

/** Coin quantity with adaptive decimals: 0.0123 → "0.0123", 1234.5 → "1,234.5" */
export function fmtQty(n: number): string {
  if (!isNum(n)) return "-";
  if (n >= 1000) return fmtNum(n, 0);
  if (n >= 1) return fmtNum(n, 2).replace(/\.?0+$/, "");
  if (n >= 0.0001) return fmtNum(n, 6).replace(/\.?0+$/, "");
  return fmtNum(n, 10).replace(/\.?0+$/, "");
}

/** "10분의 1" for 0.1, "100분의 1" for 0.01, "2분의 1" for 0.5 … (null when not a simple fraction). */
export function fractionWords(amount: number): string | null {
  if (!(amount > 0 && amount < 1)) return null;
  const inv = 1 / amount;
  if (Math.abs(inv - Math.round(inv)) < 1e-9) return `${fmtNum(Math.round(inv))}분의 1`;
  return null;
}

/* ───────────────────────────── view ───────────────────────────── */

export interface QtyCompareRow {
  /** "24시간 전" | "7일 전" | "30일 전" | "1년 전" */
  label: string;
  /** coin USD % change over the period */
  pct: number;
  /** KRW value of the same quantity then (today's USD/KRW, 추정) */
  value: number;
  /** today − then */
  diff: number;
}

export interface QtyAmountRow {
  amount: number;
  label: string;
  path: string;
  value: number;
  current: boolean;
}

export interface QtyOtherRow {
  id: string;
  name: string;
  symbol: string;
  /** how many of that coin the same KRW buys */
  qty: number;
  href: string;
}

export interface CoinQtyView {
  target: QtyTarget;
  coin: Coin;
  name: string;
  label: string;
  listed: boolean;
  /** KRW per coin used for the main figure (Upbit when listed, else global × FX) */
  unitKrw: number;
  /** amount × Upbit KRW price (listed only) */
  upbitValue?: number;
  /** amount × USD price × USD/KRW */
  globalValue: number;
  usdValue: number;
  /** main figure (= upbitValue when listed, else globalValue) */
  value: number;
  /** upbitValue − globalValue */
  kimchiDiff?: number;
  kimchiPct?: number;
  compare: QtyCompareRow[];
  rows: QtyAmountRow[];
  others: QtyOtherRow[];
  /** amount ÷ circulating supply (%) */
  supplyPct?: number;
  /** quantity 100만원 buys */
  per1m: number;
  usdkrw: number;
  asOf: number;
}

export function buildCoinQtyView(target: QtyTarget, coin: Coin, coins: readonly Coin[], usdkrw: number, asOf: number): CoinQtyView {
  const { def, amount } = target;
  const name = qtyCoinName(def);
  const listed = isNum(coin.upbitKrw) && coin.upbitKrw > 0;
  const globalUnit = coin.priceUsd * usdkrw;
  const unitKrw = listed ? (coin.upbitKrw as number) : globalUnit;
  const globalValue = amount * globalUnit;
  const upbitValue = listed ? amount * (coin.upbitKrw as number) : undefined;
  const value = upbitValue ?? globalValue;

  const compare: QtyCompareRow[] = [];
  const add = (label: string, pct: number | undefined) => {
    if (!isNum(pct) || pct <= -100) return;
    const then = globalValue / (1 + pct / 100);
    compare.push({ label, pct, value: then, diff: globalValue - then });
  };
  add("24시간 전", coin.change24h);
  add("7일 전", coin.change7d);
  add("30일 전", coin.change30d);
  add("1년 전", coin.change1y);

  const rows: QtyAmountRow[] = def.amounts.map((a) => ({ amount: a, label: qtyLabel(def, a), path: qtyPath(def.id, a), value: a * unitKrw, current: a === amount }));

  const others: QtyOtherRow[] = [];
  for (const d of COIN_QTY) {
    if (d.id === def.id) continue;
    const c = coins.find((x) => x.id === d.id);
    const p = c ? (c.upbitKrw ?? c.priceUsd * usdkrw) : undefined;
    if (!c || !isNum(p) || p <= 0) continue;
    others.push({ id: d.id, name: qtyCoinName(d), symbol: d.symbol, qty: value / p, href: d.id === "bitcoin" ? "/bitcoin" : `/crypto/${d.id}` });
    if (others.length >= 8) break;
  }

  return {
    target,
    coin,
    name,
    label: qtyLabel(def, amount),
    listed,
    unitKrw,
    upbitValue,
    globalValue,
    usdValue: amount * coin.priceUsd,
    value,
    kimchiDiff: upbitValue !== undefined ? upbitValue - globalValue : undefined,
    kimchiPct: listed ? coin.kimchiPct : undefined,
    compare,
    rows,
    others,
    supplyPct: isNum(coin.circulatingSupply) && coin.circulatingSupply > 0 ? (amount / coin.circulatingSupply) * 100 : undefined,
    per1m: unitKrw > 0 ? 1_000_000 / unitKrw : NaN,
    usdkrw,
    asOf,
  };
}

/* ───────────────────────────── titles ───────────────────────────── */

export function coinQtyH1(target: QtyTarget): string {
  return `${qtyLabel(target.def, target.amount)} 가격 — 오늘 원화로 얼마?`;
}

export function coinQtyTitle(v: CoinQtyView | null, target: QtyTarget): string {
  const l = qtyLabel(target.def, target.amount);
  return v ? `${l} 가격 ${krwWords(v.value)} — ${target.def.symbol} 원화 환산` : `${l} 가격 — ${target.def.symbol} 원화 환산`;
}

export function coinQtyDescription(v: CoinQtyView | null, target: QtyTarget): string {
  const l = qtyLabel(target.def, target.amount);
  if (!v) return `${josa(l, "은/는")} 원화로 얼마인지 업비트 가격과 글로벌 시세 환산으로 계산합니다.`;
  const bits = [`${fmtKstDate(v.asOf)} 기준 ${josa(l, "은/는")} ${v.listed ? "업비트 원화 가격으로" : "글로벌 시세 환산으로"} 약 ${krwWords(v.value)}`];
  if (v.listed && isNum(v.kimchiPct)) bits.push(`글로벌 환산 ${krwWords(v.globalValue)}(김프 ${fmtPct(v.kimchiPct)})`);
  const d1 = v.compare.find((c) => c.label === "24시간 전");
  if (d1) bits.push(`24시간 ${fmtPct(d1.pct)}`);
  return `${bits.join(", ")}. 7일·30일 전 같은 수량의 가치와 수량별 환산표를 함께 정리했습니다.`;
}

export function coinQtyKeywords(target: QtyTarget): string[] {
  const { def, amount } = target;
  const n = qtyCoinName(def);
  const q = qtyText(amount);
  const raw = Number.isInteger(amount) ? koNum(amount) : String(amount);
  return [`${n} ${q} 가격`, `${raw} ${n} 얼마`, `${n} ${q} 원화`, `${raw} ${def.symbol} 원화`, `${n} ${raw}개`, `${n} 시세`];
}

/* ───────────────────────────── content ───────────────────────────── */

export interface CoinQtyContent {
  summary: [string, string, string];
  notes: Insight[];
  faq: FaqItem[];
}

const signedWords = (n: number) => `${n > 0 ? "+" : n < 0 ? "-" : ""}${krwWords(Math.abs(n))}`;

export function buildCoinQtyContent(v: CoinQtyView): CoinQtyContent {
  const { coin, label, name, target } = v;
  const sym = target.def.symbol;
  const amount = target.amount;
  const src = v.listed ? "업비트 원화마켓 가격" : "글로벌 달러 시세 × 원/달러 환율";

  const line1 = `${josa(label, "은/는")} ${src} 기준 약 ${krwWords(v.value)}(${wonExact(v.value)})입니다. 1개 가격은 ${fmtKrw(v.unitKrw)}입니다.`;
  const d1 = v.compare.find((c) => c.label === "24시간 전");
  const line2 = d1
    ? Math.abs(d1.pct) < 0.05
      ? `24시간 전과 비교하면 같은 수량의 가치가 거의 변하지 않았습니다(달러 기준 ${fmtPct(d1.pct)}).`
      : `24시간 전보다 ${name} 달러 가격이 ${fmtPct(Math.abs(d1.pct), 2, false)} ${d1.pct > 0 ? "올라" : "내려"} 같은 수량의 원화 가치가 약 ${krwWords(Math.abs(d1.diff))} ${d1.pct > 0 ? "늘었습니다" : "줄었습니다"}(추정).`
    : "24시간 등락률 데이터가 없어 전일 비교는 생략했습니다.";
  let line3: string;
  if (v.listed && isNum(v.kimchiDiff) && isNum(v.kimchiPct)) {
    line3 =
      Math.abs(v.kimchiPct) < 0.05
        ? `업비트 가격과 글로벌 환산 가격이 거의 같아 ${label} 기준 차이는 ${krwWords(Math.abs(v.kimchiDiff))} 수준입니다.`
        : `업비트에서는 글로벌 환산 가격보다 ${fmtPct(Math.abs(v.kimchiPct), 2, false)} ${v.kimchiPct > 0 ? "비싸" : "싸"} ${label} 기준 약 ${krwWords(Math.abs(v.kimchiDiff))} ${v.kimchiPct > 0 ? "더 내는" : "덜 내는"} 셈입니다(김치프리미엄).`;
  } else {
    line3 = `${josa(name, "은/는")} 업비트 원화 시세가 없어 달러 가격에 환율(${fmtNum(v.usdkrw, 2)}원)을 곱한 환산가로 계산했습니다.`;
  }

  const notes: Insight[] = [];
  // amount-specific framing
  const frac = fractionWords(amount);
  if (frac) {
    notes.push({
      kind: "context",
      title: `${label} = 1개의 ${frac}`,
      body: `코인은 소수점 단위로 나눠 살 수 있어 1개 가격(${fmtKrw(v.unitKrw)})의 ${frac}만큼인 ${josa(label, "은/는")} 약 ${krwWords(v.value)}입니다.${sym === "BTC" ? ` 비트코인의 최소 단위는 1억분의 1(1사토시)이라 ${josa(label, "은/는")} ${fmtNum(Math.round(amount * 1e8))}사토시입니다.` : ""}`,
      tone: "flat",
    });
  } else if (amount === 1) {
    notes.push({
      kind: "context",
      title: `${name} 1개 = ${krwWords(v.value)}`,
      body: `${name} 1개의 원화 가격은 ${fmtKrw(v.unitKrw)}입니다. 100만원으로는 약 ${fmtQty(v.per1m)}개를 살 수 있는 가격입니다(수수료 제외).`,
      tone: "flat",
    });
  } else {
    notes.push({
      kind: "context",
      title: `${label} = 1개 가격 × ${fmtNum(amount)}`,
      body: `1개 가격 ${fmtKrw(v.unitKrw)}에 ${josa(fmtNum(amount), "을/를")} 곱하면 약 ${krwWords(v.value)}입니다. 반대로 100만원으로는 약 ${fmtQty(v.per1m)}개를 살 수 있어, ${label}${v.value >= 1_000_000 ? `는 100만원의 약 ${fmtNum(v.value / 1_000_000, 1)}배` : `는 100만원의 약 ${fmtNum((v.value / 1_000_000) * 100, 1)}%`}에 해당합니다.`,
      tone: "flat",
    });
  }
  const d30 = v.compare.find((c) => c.label === "30일 전");
  const y1 = v.compare.find((c) => c.label === "1년 전");
  if (d30) {
    notes.push({
      kind: "why",
      title: `30일 전 같은 수량은 약 ${krwWords(d30.value)} (추정)`,
      body: `${name} 달러 가격의 30일 등락률(${fmtPct(d30.pct)})을 거꾸로 적용하면 30일 전 ${josa(label, "은/는")} 약 ${krwWords(d30.value)}이었을 것으로 추정됩니다. 지금과 차이는 ${signedWords(d30.diff)}입니다.${y1 ? ` 1년 전 기준으로는 약 ${krwWords(y1.value)}(${fmtPct(y1.pct)})입니다.` : ""} 환율 변동은 반영하지 않은 추정치입니다.`,
      tone: d30.pct > 0.05 ? "up" : d30.pct < -0.05 ? "down" : "flat",
    });
  }
  if (isNum(v.supplyPct)) {
    notes.push({
      kind: "context",
      title: `유통량 대비 ${label}의 비중`,
      body: `${name} 유통량은 약 ${fmtNum(coin.circulatingSupply)}개이므로 ${josa(label, "은/는")} 유통량의 ${v.supplyPct >= 0.0001 ? `${fmtNum(v.supplyPct, 4)}%` : "0.0001% 미만"}입니다.${isNum(coin.maxSupply) && coin.maxSupply > 0 ? ` 최대 공급량은 ${fmtNum(coin.maxSupply)}개로 정해져 있습니다.` : ""}`,
      tone: "flat",
    });
  }
  notes.push({
    kind: "watch",
    title: "실제 매수·매도 금액은 다를 수 있습니다",
    body: `표시 금액은 시세에 수량을 곱한 값입니다. 실제 거래에서는 거래소 수수료, 호가 차이(스프레드), 체결 시점의 가격 변동 때문에 금액이 달라질 수 있습니다. ${name} 가격은 24시간 거래되며 짧은 시간에도 크게 움직일 수 있습니다.`,
    tone: "flat",
  });

  const faq: FaqItem[] = [
    {
      q: `${josa(label, "은/는")} 한국 돈으로 얼마인가요?`,
      a: `${fmtKstDate(v.asOf)} 기준 ${josa(src, "으로/로")} 약 ${krwWords(v.value)}(${wonExact(v.value)})입니다. 달러로는 약 ${fmtUsd(v.usdValue)}입니다. 가격은 계속 바뀌므로 거래 전 거래소 현재가를 확인하세요.`,
    },
    {
      q: `업비트 가격과 글로벌 환산 가격은 왜 다른가요?`,
      a: v.listed && isNum(v.kimchiPct)
        ? `국내 거래소 가격은 국내 수요와 공급, 해외 송금 제한 등으로 해외 시세와 차이가 납니다. 지금 ${name} 차이(김치프리미엄)는 ${fmtPct(v.kimchiPct)}이며 ${label} 기준 ${krwWords(Math.abs(v.kimchiDiff ?? 0))}입니다.`
        : `${josa(name, "은/는")} 업비트 원화 시세가 없어 글로벌 달러 가격에 원/달러 환율을 곱한 환산가만 제공합니다.`,
    },
    {
      q: `100만원으로 ${name} 몇 개를 살 수 있나요?`,
      a: `1개 ${fmtKrw(v.unitKrw)} 기준으로 약 ${fmtQty(v.per1m)}개입니다(수수료 제외). 거래소마다 최소 주문 금액과 수수료가 다르므로 거래소 안내를 확인하세요.`,
    },
    {
      q: "과거 같은 수량의 가치는 어떻게 계산했나요?",
      a: "현재 글로벌 환산 금액을 각 기간의 달러 가격 등락률로 거꾸로 나눠 추정했습니다. 그 사이의 환율 변동과 국내 프리미엄 변화는 반영하지 않아 실제 당시 원화 가격과 다를 수 있습니다.",
    },
  ];

  return { summary: [line1, line2, line3], notes, faq };
}
