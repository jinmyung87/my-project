/**
 * "금액별 환산" programmatic pages:
 *   /exchange/<slug>/<amount>      외화 → 원화 (예: /exchange/usd/100 = "100달러 한국돈")
 *   /exchange/<slug>/krw-<amount>  원화 → 외화 (예: /exchange/usd/krw-500000 = "50만원 달러로")
 *   /gold/<weight>                  무게·순도별 금 가격 (예: /gold/don-3, /gold/18k-don-1, /gold/gram-100)
 *
 * Pure functions of the data passed in (no fetching, no clock). Every sentence uses live numbers and stays
 * true for any market direction. Bank cash/wire rates and retail gold prices are estimates and are always
 * labelled 추정. Descriptive only: never advice to exchange/buy/sell now or to wait.
 */
import { GOLD_PURITIES, exchangeQuote, fxDigits, goldEstimate, toExchangeRates, type GoldPurity } from "@/components/tools/calc";
import { CURRENCIES, DON_GRAMS } from "../../data/universe";
import { fmtKstDate, fmtNum, fmtPct, isNum } from "../../format";
import type { CurrencyDef, FxData, FxRate, GoldData } from "../../types";
import type { FaqItem, Insight } from "../contracts";
import { currencyProfile, dirOf, fmtRate, josa, periodChanges, valueBefore, type CurrencyProfile } from "./fx";

/** 제도 관련 문장(직구 면세 한도, 외화 휴대 신고 기준)을 확인한 기준일. 제도가 바뀌면 함께 갱신한다. */
export const CONVERT_RULES_AS_OF = "2026-12-07";

/* ───────────────────────────── amount lists ───────────────────────────── */

/**
 * Foreign amounts people actually search ("100달러 한국돈", "1000엔 원화", "100만동 한국돈"):
 * travel cash denominations, 직구 prices, 송금·유학비 sizes. Ascending, integers only.
 */
export const FX_AMOUNTS: Record<string, readonly number[]> = {
  USD: [1, 5, 10, 20, 50, 100, 200, 300, 500, 1000, 2000, 3000, 5000, 10000],
  JPY: [100, 500, 1000, 2000, 3000, 5000, 10000, 20000, 30000, 50000, 100000, 200000, 300000, 500000, 1000000],
  EUR: [1, 5, 10, 20, 50, 100, 200, 300, 500, 1000, 2000, 5000, 10000],
  CNY: [1, 10, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 100000],
  GBP: [1, 10, 20, 50, 100, 500, 1000, 5000],
  HKD: [1, 10, 100, 500, 1000, 5000, 10000],
  TWD: [1, 100, 500, 1000, 2000, 5000, 10000, 100000],
  THB: [1, 100, 500, 1000, 2000, 5000, 10000, 20000, 100000],
  VND: [10000, 50000, 100000, 200000, 500000, 1000000, 2000000, 5000000, 10000000, 100000000],
  PHP: [1, 100, 500, 1000, 5000, 10000, 100000],
  AUD: [1, 10, 50, 100, 500, 1000, 5000, 10000],
  CAD: [1, 10, 50, 100, 500, 1000, 5000, 10000],
  CHF: [1, 10, 100, 1000],
  SGD: [1, 10, 50, 100, 500, 1000, 5000],
};

const KRW_MAIN = [100000, 300000, 500000, 1000000, 2000000, 3000000, 5000000, 10000000];
const KRW_TRAVEL = [100000, 300000, 500000, 1000000, 2000000, 3000000];

/** Won amounts for "50만원 달러", "100만원 엔화" (원화 → 외화). */
export const KRW_AMOUNTS: Record<string, readonly number[]> = {
  USD: [10000, 50000, ...KRW_MAIN, 100000000],
  JPY: [10000, 50000, ...KRW_MAIN],
  EUR: KRW_MAIN,
  CNY: KRW_TRAVEL,
  GBP: KRW_TRAVEL,
  HKD: KRW_TRAVEL,
  TWD: KRW_TRAVEL,
  THB: KRW_TRAVEL,
  VND: KRW_TRAVEL,
  PHP: KRW_TRAVEL,
  AUD: KRW_TRAVEL,
  CAD: KRW_TRAVEL,
  SGD: KRW_TRAVEL,
};

export type AmountKind = "fx" | "krw";

export interface FxAmountTarget {
  kind: AmountKind;
  def: CurrencyDef;
  /** foreign amount (kind "fx") or won amount (kind "krw") */
  amount: number;
}

export function amountsFor(code: string, kind: AmountKind): readonly number[] {
  return (kind === "fx" ? FX_AMOUNTS : KRW_AMOUNTS)[code] ?? [];
}

/** URL segment: "100" (외화 → 원화) or "krw-500000" (원화 → 외화). */
export function amountSlug(kind: AmountKind, amount: number): string {
  return kind === "krw" ? `krw-${amount}` : String(amount);
}

export function amountPath(def: CurrencyDef, kind: AmountKind, amount: number): string {
  return `/exchange/${def.slug}/${amountSlug(kind, amount)}`;
}

/**
 * Strict parser: only the canonical slugs listed above resolve (no leading zeros, commas, decimals,
 * upper-case currency slugs or unlisted amounts), so every page has exactly one URL.
 */
export function parseAmountSlug(currencySlug: string, slug: string): FxAmountTarget | null {
  const def = CURRENCIES.find((c) => c.slug === currencySlug);
  if (!def) return null;
  const m = /^(krw-)?([1-9]\d{0,11})$/.exec(slug);
  if (!m) return null;
  const kind: AmountKind = m[1] ? "krw" : "fx";
  const amount = Number(m[2]);
  if (!amountsFor(def.code, kind).includes(amount)) return null;
  return { kind, def, amount };
}

/** Every { currency, amount } pair — for generateStaticParams. */
export function fxAmountParams(): Array<{ currency: string; amount: string }> {
  const out: Array<{ currency: string; amount: string }> = [];
  for (const def of CURRENCIES) {
    for (const kind of ["fx", "krw"] as AmountKind[]) {
      for (const a of amountsFor(def.code, kind)) out.push({ currency: def.slug, amount: amountSlug(kind, a) });
    }
  }
  return out;
}

/* ───────────────────────────── number words ───────────────────────────── */

/** Search-style number: 1000 → "1000", 10000 → "1만", 1,000,000 → "100만", 1e8 → "1억", 1500 → "1500". */
export function koNum(n: number): string {
  if (n >= 1e8 && n % 1e8 === 0) return `${n / 1e8}억`;
  if (n >= 1e4 && n % 1e4 === 0) return `${n / 1e4}만`;
  return String(n);
}

/** "100달러", "1000엔", "100만동", "1만달러" — the phrase people type. */
export function fxLabel(def: CurrencyDef, amount: number): string {
  return `${koNum(amount)}${currencyProfile(def).noun}`;
}

/** "50만원", "1000만원", "1억원" */
export function krwLabel(amount: number): string {
  return `${koNum(amount)}원`;
}

/** 원 단위 반올림: 139,420원 */
export function won(n: number): string {
  return `${fmtNum(Math.round(n))}원`;
}

/** 외화 금액: "357.14달러", "53,764엔", "1,000,000동" (USD도 기호 대신 '달러'를 붙여 조사가 자연스럽게) */
export function fxAmt(n: number, def: CurrencyDef): string {
  return `${fmtNum(n, fxDigits(def.code))}${currencyProfile(def).noun}`;
}

/** "357.14달러였고" / "53,764엔이었고" */
function wasThen(word: string): string {
  return josa(word, "이/가").endsWith("이") ? `${word}이었고` : `${word}였고`;
}

/** 조사 for gold labels ending in latin units: "금 1kg" is read "킬로그램", "금 100g" "그램". */
export function gj(word: string, pair: "은/는" | "이/가" | "을/를" | "과/와" | "으로/로"): string {
  const read = word.replace(/kg$/i, "킬로그램").replace(/g$/i, "그램");
  return `${word}${josa(read, pair).slice(read.length)}`;
}

function signedWon(n: number): string {
  const v = Math.round(n);
  return `${v > 0 ? "+" : v < 0 ? "-" : ""}${fmtNum(Math.abs(v))}원`;
}

/* ───────────────────────────── FX amount view ───────────────────────────── */

export interface CompareRow {
  /** "전일" | "1주 전" | "1개월 전" */
  label: string;
  /** rate then (KRW per unit) */
  rate: number;
  /** KRW value of the foreign amount then (kind fx) or foreign amount the won bought then (kind krw) */
  value: number;
  /** today − then (same unit as value) */
  diff: number;
  /** rate change since then (%) */
  pct: number;
}

export interface AmountRow {
  amount: number;
  label: string;
  path: string;
  /** KRW value (kind fx) or foreign amount (kind krw) at 매매기준율 */
  value: number;
  current: boolean;
}

export interface OtherCurrencyRow {
  def: CurrencyDef;
  label: string;
  path: string;
  /** KRW (kind fx) or foreign amount (kind krw); undefined when the rate is missing */
  value?: number;
}

export interface FxAmountView {
  target: FxAmountTarget;
  p: CurrencyProfile;
  rate: FxRate;
  /** "100달러" or "50만원" */
  label: string;
  /** foreign units of the quote (amount / unit) — kind fx only */
  units: number;
  /** kind fx: KRW values. kind krw: foreign amounts. */
  base: number;
  cashBuy: number;
  cashSell: number;
  wireSend: number;
  wireReceive: number;
  pref50: number;
  pref90: number;
  /** KRW value of the trade at 매매기준율 (kind fx: = base, kind krw: = amount) */
  krwValue: number;
  /** that value in USD (for the 1만 달러 휴대 신고 rule) */
  usdValue?: number;
  hasHistory: boolean;
  compare: CompareRow[];
  rows: AmountRow[];
  others: OtherCurrencyRow[];
  asOf: number;
}

function prevRate(rate: FxRate): number | undefined {
  if ((rate.history?.length ?? 0) < 2 || !isNum(rate.changePct)) return undefined;
  return valueBefore(rate.price, rate.changePct);
}

export function buildFxAmountView(fx: FxData, rate: FxRate, target: FxAmountTarget): FxAmountView {
  const { def, kind, amount } = target;
  const p = currencyProfile(def);
  const unit = rate.unit > 0 ? rate.unit : def.unit;
  const units = amount / unit;
  const ex = toExchangeRates([rate])[0];
  const q = (pref: number) =>
    ex ? exchangeQuote({ rate: ex, mode: "cashBuy", preferencePct: pref, amount, amountSide: kind === "fx" ? "fx" : "krw" }) : null;
  const pick = (pref: number) => {
    const r = q(pref);
    return r ? (kind === "fx" ? r.krw : r.fx) : NaN;
  };

  const toValue = (r: number) => (kind === "fx" ? units * r : (amount / r) * unit);
  const base = toValue(rate.price);
  const hasHistory = (rate.history?.length ?? 0) > 1;

  const compare: CompareRow[] = [];
  const add = (label: string, then: number | undefined) => {
    if (!isNum(then) || then <= 0) return;
    const value = toValue(then);
    compare.push({ label, rate: then, value, diff: base - value, pct: (rate.price / then - 1) * 100 });
  };
  add("전일", prevRate(rate));
  if (hasHistory) {
    const pc = periodChanges(rate.history);
    add("1주 전", valueBefore(rate.price, pc.d7));
    add("1개월 전", valueBefore(rate.price, pc.d30));
  }

  const rows: AmountRow[] = amountsFor(def.code, kind).map((a) => ({
    amount: a,
    label: kind === "fx" ? fxLabel(def, a) : krwLabel(a),
    path: amountPath(def, kind, a),
    value: kind === "fx" ? (a / unit) * rate.price : (a / rate.price) * unit,
    current: a === amount,
  }));

  const others: OtherCurrencyRow[] = CURRENCIES.filter((c) => c.code !== def.code && amountsFor(c.code, kind).includes(amount)).map((c) => {
    const r = fx.rates.find((x) => x.code === c.code);
    const value = r && r.price > 0 ? (kind === "fx" ? (amount / r.unit) * r.price : (amount / r.price) * r.unit) : undefined;
    return { def: c, label: kind === "fx" ? fxLabel(c, amount) : `${krwLabel(amount)} → ${currencyProfile(c).short}`, path: amountPath(c, kind, amount), value };
  });

  const krwValue = kind === "fx" ? base : amount;
  return {
    target,
    p,
    rate,
    label: kind === "fx" ? fxLabel(def, amount) : krwLabel(amount),
    units,
    base,
    cashBuy: toValue(rate.cashBuy),
    cashSell: toValue(rate.cashSell),
    wireSend: toValue(rate.wireSend),
    wireReceive: toValue(rate.wireReceive),
    pref50: pick(50),
    pref90: pick(90),
    krwValue,
    usdValue: fx.usd.price > 0 ? krwValue / fx.usd.price : undefined,
    hasHistory,
    compare,
    rows,
    others,
    asOf: rate.time || fx.status.fetchedAt,
  };
}

/* ───────────────────────────── FX amount text ───────────────────────────── */

/** H1 — the exact search phrase first. */
export function fxAmountH1(target: FxAmountTarget): string {
  const p = currencyProfile(target.def);
  if (target.kind === "fx") return `${fxLabel(target.def, target.amount)} 한국돈 얼마? — 오늘 원화 환산`;
  return `${krwLabel(target.amount)} ${josa(p.short, "으로/로")} 얼마? — 오늘 ${p.short} 환산`;
}

/** <title> without brand: keyword first, live numbers after. */
export function fxAmountTitle(v: FxAmountView | null, target: FxAmountTarget): string {
  const { def, kind, amount } = target;
  const p = currencyProfile(def);
  if (kind === "fx") {
    const head = `${fxLabel(def, amount)} 한국돈`;
    return v ? `${head} — 오늘 환율로 약 ${won(v.base)} (현찰 살 때 ${won(v.cashBuy)}·추정)` : `${head} — 오늘 환율로 원화 환산`;
  }
  const head = `${krwLabel(amount)} ${p.short} 환전`;
  return v ? `${head} — 오늘 환율로 약 ${fxAmt(v.base, def)} (현찰 살 때 ${fxAmt(v.cashBuy, def)}·추정)` : `${head} — 오늘 환율로 환산`;
}

export function fxAmountDescription(v: FxAmountView | null, target: FxAmountTarget): string {
  const { def, kind, amount } = target;
  const p = currencyProfile(def);
  if (!v) {
    return kind === "fx"
      ? `${josa(fxLabel(def, amount), "을/를")} 원화로 환산한 금액과 현찰 살 때·팔 때 추정 금액, 우대율별 환전 금액을 계산합니다.`
      : `${krwLabel(amount)}으로 받을 수 있는 ${p.short} 금액과 현찰·송금 추정 환율, 우대율별 환전 금액을 계산합니다.`;
  }
  const date = fmtKstDate(v.asOf);
  if (kind === "fx") {
    return `${date} 기준 ${josa(v.label, "은/는")} 약 ${won(v.base)}(매매기준율 ${v.p.unitLabel} ${fmtRate(v.rate.price)}). 현찰 살 때 약 ${won(v.cashBuy)}, 팔 때 약 ${won(v.cashSell)}(추정)과 우대율별 금액, 전일·1개월 전 비교.`;
  }
  return `${date} 기준 ${krwLabel(amount)}은 매매기준율로 약 ${fxAmt(v.base, def)}(${v.p.unitLabel} ${fmtRate(v.rate.price)}). 현찰로 사면 약 ${fxAmt(v.cashBuy, def)}, 우대 90%면 약 ${fxAmt(v.pref90, def)}(추정).`;
}

export function fxAmountKeywords(target: FxAmountTarget): string[] {
  const { def, kind, amount } = target;
  const p = currencyProfile(def);
  if (kind === "fx") {
    const l = fxLabel(def, amount);
    const plain = `${amount}${p.noun}`;
    const out = [`${l} 한국돈`, `${l} 원화`, `${l} 얼마`, `${l} 환율`, `${l} 한화`];
    if (plain !== l) out.push(`${plain} 한국돈`, `${fmtNum(amount)}${p.noun}`);
    out.push(`${p.short} 환전`);
    return out;
  }
  const l = krwLabel(amount);
  return [`${l} ${p.short}`, `${l} ${p.short} 환전`, `${l} ${josa(p.short, "으로/로")}`, `${l} ${p.noun}`, `원화 ${p.short} 환산`];
}

export interface FxAmountContent {
  summary: [string, string, string];
  notes: Insight[];
  faq: FaqItem[];
}

const SMALL_KRW = 30_000;
const LARGE_KRW = 3_000_000;

function cashCostPct(def: CurrencyDef): string {
  return fmtPct(def.cashSpread * 100, 2, false);
}

function dayLine(v: FxAmountView): string {
  const day = v.compare.find((c) => c.label === "전일");
  const { kind } = v.target;
  if (!day) {
    return `${josa(v.p.short, "은/는")} 일별 이력을 불러오지 못해 전일 비교 없이 오늘 매매기준율로만 환산했습니다.`;
  }
  const d = dirOf(day.pct);
  if (d === "flat") {
    return kind === "fx"
      ? `전일과 비교해 ${v.p.short} 환율 변동이 ${fmtPct(day.pct)}에 그쳐 같은 ${v.label}의 원화 금액 차이는 ${signedWon(day.diff)}입니다.`
      : `전일과 비교해 ${v.p.short} 환율 변동이 ${fmtPct(day.pct)}에 그쳐 ${krwLabel(v.target.amount)}으로 바꿀 수 있는 금액도 거의 같습니다.`;
  }
  const up = d === "up";
  if (kind === "fx") {
    return `전일보다 ${v.p.short} 환율이 ${fmtPct(Math.abs(day.pct), 2, false)} ${up ? "올라" : "내려"} 같은 ${v.label}의 원화 가치가 ${won(Math.abs(day.diff))} ${up ? "늘었습니다" : "줄었습니다"}.`;
  }
  return `전일보다 ${v.p.short} 환율이 ${fmtPct(Math.abs(day.pct), 2, false)} ${up ? "올라" : "내려"} 같은 ${krwLabel(v.target.amount)}으로 바꾸는 ${v.p.short}가 ${fxAmt(Math.abs(day.diff), v.target.def)} ${up ? "줄었습니다" : "늘었습니다"}.`;
}

function formulaNote(v: FxAmountView): Insight {
  const { def, kind, amount } = v.target;
  const p = v.p;
  const r = fmtRate(v.rate.price);
  if (kind === "krw") {
    return {
      kind: "context",
      tone: "flat",
      title: `${krwLabel(amount)}을 ${josa(p.short, "으로/로")} 바꾸는 계산식`,
      body:
        def.unit === 1
          ? `원화 금액을 1${p.noun} 환율로 나누면 됩니다: ${fmtNum(amount)}원 ÷ ${r} = 약 ${fxAmt(v.base, def)}. 은행에서 실제로 사는 금액은 매매기준율이 아니라 현찰 살 때 환율(추정 ${fmtRate(v.rate.cashBuy)})로 나누므로 약 ${fxAmt(v.cashBuy, def)}입니다.`
          : `${josa(p.short, "은/는")} ${p.unitLabel} 단위로 고시되므로 원화 금액을 고시 환율로 나눈 뒤 ${fmtNum(def.unit)}을 곱합니다: ${fmtNum(amount)}원 ÷ ${r} × ${fmtNum(def.unit)} = 약 ${fxAmt(v.base, def)}. 현찰 살 때 환율(추정 ${fmtRate(v.rate.cashBuy)})을 쓰면 약 ${fxAmt(v.cashBuy, def)}입니다.`,
    };
  }
  let body: string;
  if (def.unit !== 1 && amount === def.unit) {
    body = `${josa(p.short, "은/는")} ${p.unitLabel} 단위로 고시됩니다. 그래서 '${v.label} 한국돈'은 고시된 매매기준율 ${r} 그 자체이고, 은행 앱이나 뉴스에 나오는 '${p.short} 환율' 숫자가 곧 ${v.label}의 원화 값입니다.`;
  } else if (def.unit !== 1) {
    const mult = amount / def.unit;
    body = `${josa(p.short, "은/는")} ${p.unitLabel} 단위로 고시되므로 고시 환율에 ${josa(fmtNum(mult, mult < 1 ? 2 : 0), "을/를")} 곱합니다: ${r} × ${fmtNum(mult, mult < 1 ? 2 : 0)} = 약 ${won(v.base)}. ${josa(`1${p.noun}`, "으로/로")} 따지면 ${fmtNum(v.rate.price / def.unit, v.rate.price / def.unit < 1 ? 4 : 2)}원입니다.`;
  } else {
    body = `1${p.noun} 환율에 금액을 곱하면 됩니다: ${r} × ${fmtNum(amount)} = 약 ${won(v.base)}. 반대로 1만원은 약 ${fxAmt(10000 / v.rate.price, def)}에 해당합니다.`;
  }
  return { kind: "context", tone: "flat", title: `${v.label} 원화 환산 계산식`, body };
}

function sizeNote(v: FxAmountView): Insight {
  const { def, kind } = v.target;
  const p = v.p;
  const k = v.krwValue;
  if (kind === "fx") {
    const round = v.cashBuy - v.cashSell;
    if (k < SMALL_KRW) {
      return {
        kind: "watch",
        tone: "flat",
        title: `${v.label} 같은 소액은 지폐·동전 여부를 확인`,
        body: `${v.label}의 원화 가치는 약 ${won(k)}으로 작은 금액입니다. 은행 현찰 환전은 보통 지폐 단위로 이뤄지고, 외화 동전은 취급하지 않거나 지폐보다 낮은 가격에 사들이는 곳이 많습니다. 현찰로 샀다가 다시 팔면 살 때·팔 때 차이로 약 ${won(round)}(${fmtPct((round / v.cashBuy) * 100, 1, false)})가 빠집니다(추정).`,
      };
    }
    if (k < LARGE_KRW) {
      return {
        kind: "context",
        tone: "flat",
        title: `${v.label} 환전, 우대율에 따라 달라지는 금액`,
        body: `${josa(v.label, "을/를")} 현찰로 살 때 우대가 없으면 약 ${won(v.cashBuy)}, 우대 50%면 약 ${won(v.pref50)}, 우대 90%면 약 ${won(v.pref90)}이 듭니다(추정). 우대 90%는 우대 없음보다 약 ${won(v.cashBuy - v.pref90)} 적게 냅니다. ${p.place} 여행 경비라면 카드 결제(카드사 환율·해외 결제 수수료 별도)와 함께 비교해 볼 수 있습니다.`,
      };
    }
    return {
      kind: "context",
      tone: "flat",
      title: `${v.label}처럼 큰 금액은 현찰과 송금 환율 차이도 커집니다`,
      body: `${josa(v.label, "을/를")} 현찰로 사면 약 ${won(v.cashBuy)}, 해외로 송금하면 약 ${won(v.wireSend)}이 필요해 차이가 약 ${won(v.cashBuy - v.wireSend)}입니다(추정, 우대 없음). 유학비·해외 결제처럼 현금이 필요 없는 돈에는 송금 환율이 적용되고, 송금에는 별도의 송금 수수료와 전신료가 붙을 수 있습니다.`,
    };
  }
  // KRW → foreign
  if (k < SMALL_KRW * 4) {
    return {
      kind: "watch",
      tone: "flat",
      title: `${krwLabel(v.target.amount)}으로 바꿀 때는 지폐 단위로 맞춰집니다`,
      body: `${krwLabel(v.target.amount)}은 현찰 살 때 환율(추정)로 약 ${fxAmt(v.cashBuy, def)}입니다. 은행은 보통 지폐 단위로만 외화를 내주므로 남는 금액은 원화로 돌려받거나 금액을 지폐 단위에 맞춰 신청하게 됩니다.`,
    };
  }
  if (k < LARGE_KRW) {
    return {
      kind: "context",
      tone: "flat",
      title: `${krwLabel(v.target.amount)} 환전, 우대율별로 받는 ${p.short}`,
      body: `${krwLabel(v.target.amount)}으로 ${josa(p.short, "을/를")} 현찰로 사면 우대가 없을 때 약 ${fxAmt(v.cashBuy, def)}, 우대 50%면 약 ${fxAmt(v.pref50, def)}, 우대 90%면 약 ${josa(fxAmt(v.pref90, def), "을/를")} 받습니다(추정). 우대 90%와 우대 없음의 차이는 약 ${fxAmt(v.pref90 - v.cashBuy, def)}입니다.`,
    };
  }
  return {
    kind: "context",
    tone: "flat",
    title: `${krwLabel(v.target.amount)} 이상은 송금 환율과도 비교`,
    body: `${krwLabel(v.target.amount)}을 현찰로 바꾸면 약 ${fxAmt(v.cashBuy, def)}, 송금 보낼 때 환율(추정)로는 약 ${josa(fxAmt(v.wireSend, def), "으로/로")} 송금 쪽이 약 ${fxAmt(v.wireSend - v.cashBuy, def)} 많습니다. 송금에는 별도의 송금 수수료와 전신료가 붙을 수 있습니다.`,
  };
}

function extraNotes(v: FxAmountView, usdCashSpread: number): Insight[] {
  const { def, kind, amount } = v.target;
  const p = v.p;
  const out: Insight[] = [];

  // 외화 휴대 신고 (미화 1만 달러 상당 초과)
  if (isNum(v.usdValue) && v.usdValue > 10_000) {
    out.push({
      kind: "watch",
      tone: "flat",
      title: "미화 1만 달러 상당을 넘으면 휴대 반출입 신고 대상",
      body: `${josa(v.label, "은/는")} 미화로 약 ${fmtNum(v.usdValue, 0)}달러 상당입니다. 미화 1만 달러 상당액을 넘는 외화·원화 등을 가지고 출국하거나 입국할 때는 세관에 신고해야 합니다(${CONVERT_RULES_AS_OF} 기준, 관세청 안내 확인).`,
    });
  }

  // 직구 면세 한도 (USD 소액)
  if (def.code === "USD" && kind === "fx" && amount >= 50 && amount <= 300) {
    out.push({
      kind: "context",
      tone: "flat",
      title: `해외 직구 ${v.label}, 면세 한도와 카드 결제액`,
      body: `개인이 쓰려고 들여오는 소액 물품은 물품가격이 150달러(미국발은 200달러) 이하이면 관세·부가세가 면제되는 것이 일반적입니다(${CONVERT_RULES_AS_OF} 기준, 품목·통관 방식에 따라 다름). ${v.label} 결제액은 카드사 환율과 해외 결제 수수료가 더해져 매매기준율 환산액 ${won(v.base)}과 다르게 청구됩니다.`,
    });
  }

  // 환전 경로 비용 (스프레드가 큰 통화)
  if (def.cashSpread >= 0.05 && def.code !== "USD") {
    const directCost = kind === "fx" ? v.units * v.rate.price * def.cashSpread : v.target.amount - v.target.amount / (1 + def.cashSpread);
    const krw = v.krwValue;
    const usdCost = krw * usdCashSpread;
    out.push({
      kind: "watch",
      tone: "flat",
      title: `${josa(p.short, "은/는")} 환전 경로에 따라 비용 차이가 큽니다`,
      body: `국내 은행의 ${p.short} 현찰 스프레드는 통상 ${cashCostPct(def)} 수준으로 가정되어 달러(${fmtPct(usdCashSpread * 100, 2, false)})보다 큽니다. 국내 구간만 비교하면 ${v.label} 규모를 ${josa(p.short, "으로/로")} 직접 살 때 스프레드 비용은 약 ${won(directCost)}, 같은 원화 가치의 달러를 살 때는 약 ${won(usdCost)}입니다(추정). 달러로 바꿔 ${p.place} 현지에서 다시 환전하는 경로는 현지 환전 수수료가 더해지므로 두 경로를 함께 비교해 볼 수 있습니다.`,
    });
  }

  if (def.code === "CNY") {
    out.push({ kind: "context", tone: "flat", title: "역내 위안(CNY) 기준 환산", body: p.background });
  } else if (def.code === "HKD") {
    out.push({ kind: "context", tone: "flat", title: "홍콩 달러는 미국 달러 연동", body: p.background });
  }
  return out;
}

export function buildFxAmountContent(fx: FxData, v: FxAmountView): FxAmountContent {
  const { def, kind, amount } = v.target;
  const p = v.p;
  const date = fmtKstDate(v.asOf);
  const rateText = `${p.unitLabel} ${fmtRate(v.rate.price)}`;
  const usdSpread = fx.usd.def?.cashSpread ?? CURRENCIES[0].cashSpread;

  const summary: [string, string, string] =
    kind === "fx"
      ? [
          `${date} 기준 ${josa(v.label, "은/는")} 매매기준율(${rateText})로 환산하면 약 ${won(v.base)}입니다.`,
          dayLine(v),
          `은행에서 현찰로 살 때는 약 ${won(v.cashBuy)}, 팔 때는 약 ${won(v.cashSell)}(추정)으로 두 금액의 차이는 약 ${won(v.cashBuy - v.cashSell)}입니다.`,
        ]
      : [
          `${date} 기준 ${krwLabel(amount)}은 매매기준율(${rateText})로 약 ${fxAmt(v.base, def)}입니다.`,
          dayLine(v),
          `현찰로 살 때 환율(추정)을 적용하면 약 ${fxAmt(v.cashBuy, def)}, 우대 90%면 약 ${josa(fxAmt(v.pref90, def), "을/를")} 받습니다(추정).`,
        ];

  const notes: Insight[] = [formulaNote(v), sizeNote(v), ...extraNotes(v, usdSpread)];

  const month = v.compare.find((c) => c.label === "1개월 전");
  const faq: FaqItem[] = [];
  if (kind === "fx") {
    faq.push(
      {
        q: `${v.label} 한국돈으로 얼마인가요?`,
        a: `${date} 기준 매매기준율 ${rateText}로 환산하면 ${josa(v.label, "은/는")} 약 ${won(v.base)}입니다. 은행에서 현찰로 살 때는 약 ${won(v.cashBuy)}, 해외로 송금할 때는 약 ${won(v.wireSend)}이 필요합니다(추정, 우대 없음 기준).`,
      },
      {
        q: `${josa(v.label, "을/를")} 환전하려면 원화가 얼마나 필요한가요?`,
        a: `현찰 살 때 기준으로 우대가 없으면 약 ${won(v.cashBuy)}, 환율 우대 50%면 약 ${won(v.pref50)}, 우대 90%면 약 ${won(v.pref90)}입니다(추정). 우대율은 은행이 붙이는 스프레드(${p.short} 통상 ${cashCostPct(def)} 가정) 가운데 얼마를 깎아 주는지를 뜻합니다.`,
      },
      {
        q: `남은 ${josa(v.label, "을/를")} 원화로 바꾸면 얼마 받나요?`,
        a: `현찰 팔 때 환율(추정 ${fmtRate(v.rate.cashSell)})을 적용하면 약 ${won(v.cashSell)}을 받습니다. 동전은 지폐보다 낮은 가격에 매입하거나 받지 않는 은행이 많으니 지폐 기준으로 보세요.`,
      },
    );
    faq.push({
      q: `${v.label}의 원화 가치는 한 달 전과 비교해 어떤가요?`,
      a: month
        ? `1개월 전 환율 ${fmtRate(month.rate)}로는 약 ${won(month.value)}이었고, 지금은 약 ${won(v.base)}으로 ${dirOf(month.pct) === "flat" ? `거의 같습니다(${signedWon(month.diff)})` : `${won(Math.abs(month.diff))} ${month.diff > 0 ? "많습니다" : "적습니다"}`}. 지난 변동은 앞으로의 환율 방향을 뜻하지 않습니다.`
        : `${p.short}의 일별 환율 이력을 불러오지 못해 1개월 전 비교를 제공하지 못합니다. 오늘 매매기준율 기준 환산액은 약 ${won(v.base)}입니다.`,
    });
  } else {
    faq.push(
      {
        q: `${krwLabel(amount)}은 ${josa(p.short, "으로/로")} 얼마인가요?`,
        a: `${date} 기준 매매기준율 ${rateText}로 나누면 약 ${fxAmt(v.base, def)}입니다. 은행에서 현찰로 사면 약 ${fxAmt(v.cashBuy, def)}, 송금 보낼 때 환율로는 약 ${fxAmt(v.wireSend, def)}입니다(추정, 우대 없음 기준).`,
      },
      {
        q: `환율 우대를 받으면 ${krwLabel(amount)}으로 ${josa(p.short, "을/를")} 얼마나 더 받나요?`,
        a: `현찰 살 때 기준 우대가 없으면 약 ${fxAmt(v.cashBuy, def)}, 우대 50%면 약 ${fxAmt(v.pref50, def)}, 우대 90%면 약 ${fxAmt(v.pref90, def)}입니다(추정). 우대율은 은행 스프레드(${p.short} 통상 ${cashCostPct(def)} 가정)를 깎아 주는 비율입니다.`,
      },
      {
        q: `${krwLabel(amount)}으로 바꿀 수 있는 ${josa(p.short, "은/는")} 한 달 전과 비교해 어떤가요?`,
        a: month
          ? `1개월 전 환율 ${fmtRate(month.rate)}로는 약 ${wasThen(fxAmt(month.value, def))}, 지금은 약 ${josa(fxAmt(v.base, def), "으로/로")} ${dirOf(month.pct) === "flat" ? "거의 같습니다" : `${fxAmt(Math.abs(month.diff), def)} ${month.diff > 0 ? "많습니다" : "적습니다"}`}. 지난 변동은 앞으로의 환율 방향을 뜻하지 않습니다.`
          : `${p.short}의 일별 환율 이력을 불러오지 못해 1개월 전 비교를 제공하지 못합니다. 오늘 매매기준율 기준으로는 약 ${fxAmt(v.base, def)}입니다.`,
      },
    );
  }
  faq.push({
    q: "매매기준율과 현찰·송금 환율은 왜 다른가요?",
    a: `매매기준율은 은행 거래의 기준이 되는 중간 환율이고, 실제로 현찰을 사고팔거나 송금할 때는 여기에 은행 스프레드가 붙습니다. 이 페이지는 ${p.short}에 현찰 ${cashCostPct(def)}, 송금 ${fmtPct(def.wireSpread * 100, 2, false)}의 통상 스프레드를 가정한 추정치이며, 은행·환전 방법마다 실제 금액이 다릅니다.`,
  });

  return { summary, notes, faq };
}

/* ───────────────────────────── Gold weights ───────────────────────────── */

export type GoldScene = "ring" | "gift" | "nyang" | "gram" | "bar" | "jewelry";

export interface GoldWeightDef {
  slug: string;
  /** weight in 돈 */
  don: number;
  purity: GoldPurity;
  /** "금 3돈", "18K 금 1돈", "금 100g" */
  label: string;
  /** 무게 설명: "11.25g", "10돈 · 37.5g" */
  weightText: string;
  scene: GoldScene;
  keywords: string[];
}

const g = (don: number) => `${fmtNum(don * DON_GRAMS, don * DON_GRAMS < 10 ? 3 : 2).replace(/\.?0+$/, "")}g`;

export const GOLD_WEIGHTS: GoldWeightDef[] = [
  { slug: "don-half", don: 0.5, purity: "24K", label: "금 반돈", weightText: `반 돈 · ${g(0.5)}`, scene: "ring", keywords: ["금 반돈 가격", "금 반돈 시세", "반돈 돌반지 가격", "순금 반돈"] },
  { slug: "don-1", don: 1, purity: "24K", label: "금 1돈", weightText: `1돈 · ${g(1)}`, scene: "ring", keywords: ["금 1돈 가격", "금 한돈 가격", "순금 1돈 시세", "돌반지 1돈 가격"] },
  { slug: "don-2", don: 2, purity: "24K", label: "금 2돈", weightText: `2돈 · ${g(2)}`, scene: "gift", keywords: ["금 2돈 가격", "금 두돈 가격", "순금 2돈 시세"] },
  { slug: "don-3", don: 3, purity: "24K", label: "금 3돈", weightText: `3돈 · ${g(3)}`, scene: "gift", keywords: ["금 3돈 가격", "금 세돈 가격", "금 3돈 시세", "순금 3돈"] },
  { slug: "don-5", don: 5, purity: "24K", label: "금 5돈", weightText: `5돈 · ${g(5)}`, scene: "gift", keywords: ["금 5돈 가격", "금 다섯돈 가격", "금 5돈 시세", "순금 5돈 팔찌"] },
  { slug: "don-10", don: 10, purity: "24K", label: "금 10돈", weightText: `10돈(1냥) · ${g(10)}`, scene: "nyang", keywords: ["금 10돈 가격", "금 10돈 시세", "금 1냥 가격", "금 37.5g 가격", "순금 10돈"] },
  { slug: "gram-1", don: 1 / DON_GRAMS, purity: "24K", label: "금 1g", weightText: "1g · 약 0.27돈", scene: "gram", keywords: ["금 1g 가격", "금 1그램 가격", "금 1g 시세"] },
  { slug: "gram-10", don: 10 / DON_GRAMS, purity: "24K", label: "금 10g", weightText: "10g · 약 2.67돈", scene: "gram", keywords: ["금 10g 가격", "금 10그램 가격", "골드바 10g 가격"] },
  { slug: "gram-100", don: 100 / DON_GRAMS, purity: "24K", label: "금 100g", weightText: "100g · 약 26.67돈", scene: "bar", keywords: ["금 100g 가격", "골드바 100g 가격", "금 100그램 시세"] },
  { slug: "kg-1", don: 1000 / DON_GRAMS, purity: "24K", label: "금 1kg", weightText: "1kg · 약 266.67돈", scene: "bar", keywords: ["금 1kg 가격", "골드바 1kg 가격", "금 1킬로 가격"] },
  { slug: "18k-don-1", don: 1, purity: "18K", label: "18K 금 1돈", weightText: `1돈 · ${g(1)} · 금 함량 75%`, scene: "jewelry", keywords: ["18k 금 1돈 가격", "18k 금시세", "18k 한돈 가격", "18k 팔 때 가격"] },
  { slug: "18k-don-3", don: 3, purity: "18K", label: "18K 금 3돈", weightText: `3돈 · ${g(3)} · 금 함량 75%`, scene: "jewelry", keywords: ["18k 금 3돈 가격", "18k 3돈 시세", "18k 목걸이 가격"] },
  { slug: "14k-don-1", don: 1, purity: "14K", label: "14K 금 1돈", weightText: `1돈 · ${g(1)} · 금 함량 58.5%`, scene: "jewelry", keywords: ["14k 금 1돈 가격", "14k 금시세", "14k 한돈 가격", "14k 팔 때 가격"] },
  { slug: "14k-don-3", don: 3, purity: "14K", label: "14K 금 3돈", weightText: `3돈 · ${g(3)} · 금 함량 58.5%`, scene: "jewelry", keywords: ["14k 금 3돈 가격", "14k 3돈 시세", "14k 반지 가격"] },
];

export function goldWeightBySlug(slug: string): GoldWeightDef | undefined {
  return GOLD_WEIGHTS.find((w) => w.slug === slug);
}

export function goldWeightPath(w: GoldWeightDef): string {
  return `/gold/${w.slug}`;
}

export interface GoldCompareRow {
  label: string;
  value: number;
  diff: number;
  pct: number;
}

export interface GoldWeightView {
  w: GoldWeightDef;
  grams: number;
  /** 국제시세 환산 금 함량 가치 */
  intl: number;
  sellLow: number;
  sellHigh: number;
  buyLow: number;
  buyHigh: number;
  /** 24K/18K/14K values for the same weight */
  purity: Array<{ purity: GoldPurity; label: string; intl: number; sellLow: number; sellHigh: number; buyLow: number; buyHigh: number }>;
  compare: GoldCompareRow[];
  asOf: number;
}

export function buildGoldWeightView(gold: GoldData, w: GoldWeightDef): GoldWeightView | null {
  const est = goldEstimate({ krwPerDon: gold.krwPerDon, retail: gold.retail, weight: w.don, unit: "don", purity: w.purity });
  if (!est) return null;
  const purity = (["24K", "18K", "14K"] as GoldPurity[]).flatMap((pu) => {
    const e = goldEstimate({ krwPerDon: gold.krwPerDon, retail: gold.retail, weight: w.don, unit: "don", purity: pu });
    return e ? [{ purity: pu, label: GOLD_PURITIES[pu].label, intl: e.intlValue, sellLow: e.sellLow, sellHigh: e.sellHigh, buyLow: e.buyLow, buyHigh: e.buyHigh }] : [];
  });
  const compare: GoldCompareRow[] = [];
  const add = (label: string, pct: number | undefined) => {
    const then = valueBefore(est.intlValue, pct);
    if (!isNum(then) || !isNum(pct)) return;
    compare.push({ label, value: then, diff: est.intlValue - then, pct });
  };
  const hasHistory = gold.donHistory.length > 1;
  if (hasHistory) add("전일", gold.donChangePct);
  const pc = periodChanges(gold.donHistory);
  add("1개월 전", pc.d30);
  add("1년 전", pc.d365);
  return {
    w,
    grams: est.grams,
    intl: est.intlValue,
    sellLow: est.sellLow,
    sellHigh: est.sellHigh,
    buyLow: est.buyLow,
    buyHigh: est.buyHigh,
    purity,
    compare,
    asOf: gold.status.fetchedAt,
  };
}

/** 추정 범위는 천원 단위(큰 금액은 만원 단위)로 반올림해 과도한 정밀도를 피한다. */
export function wonRound(n: number): string {
  const step = n >= 10_000_000 ? 10_000 : 1_000;
  return `${fmtNum(Math.round(n / step) * step)}원`;
}

export function goldWeightH1(w: GoldWeightDef, v: GoldWeightView | null): string {
  const head = `${w.label} 가격 오늘`;
  if (!v) return head;
  return `${head} — ${w.purity === "24K" ? "국제시세 환산" : "금 함량 환산"} ${won(v.intl)}`;
}

export function goldWeightTitle(w: GoldWeightDef, v: GoldWeightView | null): string {
  if (!v) return `${w.label} 가격 — 오늘 국제시세 환산과 살 때·팔 때 시세`;
  return `${w.label} 가격 — 오늘 ${w.purity === "24K" ? "국제시세" : "금 함량"} 환산 약 ${won(v.intl)} (팔 때 ${wonRound(v.sellLow)}~·추정)`;
}

export function goldWeightDescription(w: GoldWeightDef, v: GoldWeightView | null): string {
  if (!v) return `${w.label}(${w.weightText})의 국제시세 환산 가격과 살 때·팔 때 추정 범위, 순도별 가격, 내 금 계산기를 제공합니다.`;
  return `${fmtKstDate(v.asOf)} 기준 ${gj(w.label, "은/는")} 국제시세 환산 약 ${won(v.intl)}(${w.weightText}). 팔 때 약 ${wonRound(v.sellLow)}~${wonRound(v.sellHigh)}, 살 때 약 ${wonRound(v.buyLow)}~${wonRound(v.buyHigh)}(추정)과 전일·1개월·1년 전 비교.`;
}

export interface GoldWeightContent {
  summary: [string, string, string];
  notes: Insight[];
  faq: FaqItem[];
}

function sceneNote(w: GoldWeightDef, v: GoldWeightView): Insight {
  const fineG = v.grams * GOLD_PURITIES[w.purity].factor;
  switch (w.scene) {
    case "ring":
      return {
        kind: "context",
        tone: "flat",
        title: w.don < 1 ? "반 돈 돌반지·작은 선물" : "돌반지는 보통 순금 1돈",
        body: `돌반지는 보통 순금 1돈(${DON_GRAMS}g)이나 반 돈(1.875g)으로 만듭니다. ${gj(w.label, "을/를")} 금은방에서 살 때는 국제시세 환산가 ${won(v.intl)}에 부가가치세 10%와 판매 마진이 더해져 약 ${wonRound(v.buyLow)}~${wonRound(v.buyHigh)}(추정)이고, 디자인에 따라 공임이 따로 붙을 수 있습니다. 선물받은 돌반지를 팔 때는 약 ${wonRound(v.sellLow)}~${wonRound(v.sellHigh)}(추정) 범위를 참고할 수 있습니다.`,
      };
    case "gift":
      return {
        kind: "context",
        tone: "flat",
        title: `${w.label}, 팔찌·목걸이·예물에서 자주 쓰는 무게`,
        body: `${w.label}(${w.weightText})은 순금 팔찌·목걸이·예물 반지에서 자주 쓰는 무게입니다. 같은 무게라도 제품으로 살 때는 공임이 더해지고, 팔 때는 매입 수수료가 빠지므로 살 때(약 ${wonRound(v.buyLow)}~${wonRound(v.buyHigh)})와 팔 때(약 ${wonRound(v.sellLow)}~${wonRound(v.sellHigh)})의 차이가 약 ${wonRound((v.buyLow + v.buyHigh) / 2 - (v.sellLow + v.sellHigh) / 2)}입니다(추정).`,
      };
    case "nyang":
      return {
        kind: "context",
        tone: "flat",
        title: "10돈 = 1냥 = 37.5g",
        body: `전통 단위로 10돈은 1냥이고 무게는 ${g(10)}입니다. 그래서 '금 1냥 가격'과 '금 10돈 가격'은 같은 값이며, 국제시세 환산으로 약 ${won(v.intl)}입니다. 37.5g 골드바도 같은 무게이지만 골드바는 제조사·판매처에 따라 붙는 비용이 다릅니다.`,
      };
    case "gram":
      return {
        kind: "context",
        tone: "flat",
        title: "g 단위로 보는 금값",
        body: `${gj(w.label, "은/는")} ${fmtNum(w.don, 2)}돈에 해당합니다. KRX 금시장은 1g 단위로 거래되고 골드뱅킹은 0.01g 단위로 적립하는 상품이 많아 g 단위 가격을 함께 보게 됩니다. 순금 1g의 국제시세 환산가는 약 ${won(v.intl / v.grams)}입니다.`,
      };
    case "bar":
      return {
        kind: "context",
        tone: "flat",
        title: `${w.label} 골드바, 부가세와 매입 공제를 함께 보세요`,
        body: `${gj(w.label, "은/는")} 골드바로 많이 거래되는 단위로, 국제시세 환산가는 약 ${won(v.intl)}(약 ${fmtNum(w.don, 2)}돈)입니다. 실물 골드바를 살 때는 부가가치세 10%가 붙고(KRX 금시장에서 실물로 인출할 때도 부가세 10%), 팔 때는 매입 공제가 빠지므로 살 때·팔 때 추정 범위의 차이가 약 ${wonRound((v.buyLow + v.buyHigh) / 2 - (v.sellLow + v.sellHigh) / 2)}입니다(추정).`,
      };
    case "jewelry":
      return {
        kind: "watch",
        tone: "flat",
        title: `${w.purity} ${w.don}돈의 순금 함량은 ${fmtNum(fineG, 2)}g`,
        body: `${w.purity}는 금 함량이 ${GOLD_PURITIES[w.purity].fineness}(각인 ${GOLD_PURITIES[w.purity].mark})여서 ${w.don}돈(${g(w.don)}) 가운데 순금은 약 ${fmtNum(fineG, 2)}g입니다. 이 페이지의 금액은 금 함량 가치만 환산한 값입니다. ${w.purity} 반지·목걸이를 살 때는 공임이 따로 붙고, 팔 때는 순금보다 큰 공제가 적용되는 경우가 많아 실제 금액은 추정 범위보다 낮을 수 있습니다.`,
      };
  }
}

export function buildGoldWeightContent(gold: GoldData, v: GoldWeightView): GoldWeightContent {
  const w = v.w;
  const date = fmtKstDate(v.asOf);
  const day = v.compare.find((c) => c.label === "전일");
  const month = v.compare.find((c) => c.label === "1개월 전");
  const year = v.compare.find((c) => c.label === "1년 전");

  let dayLineText: string;
  if (!day) dayLineText = "금 가격 이력을 불러오지 못해 전일 비교 없이 오늘 환산가만 표시합니다.";
  else {
    const d = dirOf(day.pct);
    dayLineText =
      d === "flat"
        ? `전일과 비교한 변동은 ${fmtPct(day.pct)}로 ${w.label} 기준 ${signedWon(day.diff)} 차이입니다. 국제 금값과 원/달러 환율 변동이 함께 반영된 값입니다.`
        : `전일보다 ${fmtPct(Math.abs(day.pct), 2, false)} ${d === "up" ? "올라" : "내려"} ${w.label} 기준 ${won(Math.abs(day.diff))} ${d === "up" ? "비싸졌습니다" : "싸졌습니다"}. 국제 금값(온스당 ${fmtNum(gold.intl.price, 2)}달러)과 원/달러 환율(${fmtRate(gold.usdkrw.price)})이 함께 반영된 값입니다.`;
  }

  const summary: [string, string, string] = [
    `${date} 기준 ${w.label}(${w.weightText})${gj(w.label, "은/는").slice(w.label.length)} ${w.purity === "24K" ? "국제시세" : "금 함량"} 환산 약 ${won(v.intl)}입니다.`,
    dayLineText,
    `금은방에서 팔 때는 약 ${wonRound(v.sellLow)}~${wonRound(v.sellHigh)}, 살 때는 약 ${wonRound(v.buyLow)}~${wonRound(v.buyHigh)}(추정, 부가세·마진 반영) 범위를 참고할 수 있습니다.`,
  ];

  const notes: Insight[] = [sceneNote(w, v)];
  if (month || year) {
    const parts = [month, year]
      .filter((c): c is GoldCompareRow => Boolean(c))
      .map((c) => `${c.label} 약 ${won(c.value)}보다 ${dirOf(c.pct) === "flat" ? "거의 같은 수준" : `${won(Math.abs(c.diff))}(${fmtPct(c.pct)}) ${c.diff > 0 ? "높은 수준" : "낮은 수준"}`}`);
    notes.push({
      kind: "context",
      tone: "flat",
      title: `${w.label} 환산가, 기간별로 보면`,
      body: `지금 ${w.label} 환산가 ${won(v.intl)}은 ${parts.join(", ")}입니다. 지난 변동은 앞으로의 금값 방향을 뜻하지 않습니다.`,
    });
  }

  const faq: FaqItem[] = [
    {
      q: `${w.label} 가격은 오늘 얼마인가요?`,
      a: `${date} 기준 국제 금값과 원/달러 환율로 환산한 ${w.label}(${w.weightText}) 가격은 약 ${won(v.intl)}입니다. 부가세·공임·수수료가 빠진 값이어서 금은방 고시가와 다릅니다.`,
    },
    {
      q: `${gj(w.label, "을/를")} 팔면 얼마 받나요?`,
      a: `국제시세 환산가에서 매입 공제를 뺀 약 ${wonRound(v.sellLow)}~${wonRound(v.sellHigh)}을 참고할 수 있습니다(추정).${w.purity !== "24K" ? ` ${w.purity}는 순금보다 공제가 큰 경우가 많아 이보다 낮을 수 있습니다.` : ""} 매장마다 매입가가 다르니 여러 곳의 고시가를 확인하세요.`,
    },
    {
      q: `${gj(w.label, "을/를")} 사려면 얼마가 드나요?`,
      a: `부가가치세 10%와 판매 마진을 더하면 약 ${wonRound(v.buyLow)}~${wonRound(v.buyHigh)}입니다(추정). 반지·팔찌 같은 제품은 공임이 따로 붙습니다.`,
    },
    {
      q: `${gj(w.label, "은/는")} 몇 g인가요?`,
      a: `1돈은 ${DON_GRAMS}g이므로 ${gj(w.label, "은/는")} ${fmtNum(v.grams, v.grams < 10 ? 3 : 2).replace(/\.?0+$/, "")}g(${fmtNum(w.don, 2).replace(/\.?0+$/, "")}돈)입니다.${w.purity !== "24K" ? ` 이 가운데 순금 함량은 약 ${fmtNum(v.grams * GOLD_PURITIES[w.purity].factor, 2)}g입니다.` : ""}${w.scene === "nyang" ? " 10돈은 1냥과 같습니다." : ""}`,
    },
  ];
  if (month) {
    faq.push({
      q: `${w.label} 가격은 한 달 전과 비교해 어떤가요?`,
      a: `1개월 전 환산가는 약 ${won(month.value)}이었고 지금은 약 ${won(v.intl)}으로 ${dirOf(month.pct) === "flat" ? "거의 같습니다" : `${won(Math.abs(month.diff))}(${fmtPct(month.pct)}) ${month.diff > 0 ? "높습니다" : "낮습니다"}`}. 지난 변동은 앞으로의 금값 방향을 뜻하지 않습니다.`,
    });
  }
  return { summary, notes, faq };
}

/* ───────────────────────────── hubs & sitemap ───────────────────────────── */

export interface ConvertLink {
  href: string;
  label: string;
}

/** All amount pages of one currency, both directions (for /exchange/<slug> — every page ≤ 2 clicks from /exchange). */
export function currencyConvertLinks(def: CurrencyDef): { fx: ConvertLink[]; krw: ConvertLink[] } {
  const p = currencyProfile(def);
  return {
    fx: amountsFor(def.code, "fx").map((a) => ({ href: amountPath(def, "fx", a), label: `${fxLabel(def, a)} 한국돈` })),
    krw: amountsFor(def.code, "krw").map((a) => ({ href: amountPath(def, "krw", a), label: `${krwLabel(a)} ${p.short}` })),
  };
}

/** Curated high-volume amount pages for the /exchange hub. */
export const POPULAR_CONVERT: Array<{ code: string; kind: AmountKind; amount: number }> = [
  { code: "USD", kind: "fx", amount: 100 },
  { code: "USD", kind: "fx", amount: 1000 },
  { code: "JPY", kind: "fx", amount: 100 },
  { code: "JPY", kind: "fx", amount: 1000 },
  { code: "JPY", kind: "fx", amount: 10000 },
  { code: "EUR", kind: "fx", amount: 1 },
  { code: "EUR", kind: "fx", amount: 100 },
  { code: "CNY", kind: "fx", amount: 100 },
  { code: "VND", kind: "fx", amount: 1000000 },
  { code: "THB", kind: "fx", amount: 1000 },
  { code: "TWD", kind: "fx", amount: 1000 },
  { code: "PHP", kind: "fx", amount: 1000 },
  { code: "GBP", kind: "fx", amount: 100 },
  { code: "AUD", kind: "fx", amount: 100 },
  { code: "USD", kind: "krw", amount: 500000 },
  { code: "USD", kind: "krw", amount: 1000000 },
  { code: "JPY", kind: "krw", amount: 500000 },
  { code: "JPY", kind: "krw", amount: 1000000 },
  { code: "EUR", kind: "krw", amount: 1000000 },
  { code: "VND", kind: "krw", amount: 500000 },
];

export function popularConvertLinks(): ConvertLink[] {
  return POPULAR_CONVERT.flatMap(({ code, kind, amount }) => {
    const def = CURRENCIES.find((c) => c.code === code);
    if (!def || !amountsFor(code, kind).includes(amount)) return [];
    return [{ href: amountPath(def, kind, amount), label: kind === "fx" ? `${fxLabel(def, amount)} 한국돈` : `${krwLabel(amount)} ${currencyProfile(def).short}` }];
  });
}

export function goldWeightLinks(): ConvertLink[] {
  return GOLD_WEIGHTS.map((w) => ({ href: goldWeightPath(w), label: `${w.label} 가격` }));
}

export interface ConvertSitemapEntry {
  path: string;
  /** which data timestamp to use for lastModified */
  kind: "fx" | "gold";
  changeFrequency: "hourly" | "daily";
  priority: number;
}

/**
 * Every URL added by the 금액별 환산 pages (for src/app/sitemap.ts):
 * map each entry with `entry(e.path, e.kind === "gold" ? goldAt : fxAt, e.changeFrequency, e.priority)`.
 */
export function convertSitemapEntries(): ConvertSitemapEntry[] {
  const popular = new Set(popularConvertLinks().map((l) => l.href));
  const fxEntries: ConvertSitemapEntry[] = fxAmountParams().map(({ currency, amount }) => {
    const path = `/exchange/${currency}/${amount}`;
    return { path, kind: "fx", changeFrequency: "daily", priority: popular.has(path) ? 0.7 : 0.5 };
  });
  const goldEntries: ConvertSitemapEntry[] = GOLD_WEIGHTS.map((w) => ({
    path: goldWeightPath(w),
    kind: "gold",
    changeFrequency: "hourly",
    priority: w.purity === "24K" && w.scene !== "gram" ? 0.7 : 0.6,
  }));
  return [...fxEntries, ...goldEntries];
}
