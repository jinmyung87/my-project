/**
 * Pure math + input helpers for the calculators in src/components/tools.
 * No React, no clock, no fetching, so it is safe to import from Server Components (the `to*` mappers below
 * are meant to be called in pages) and it is unit-tested in __tests__/calc.test.ts.
 */
import { fmtMoney, fmtNum, fmtSig, isNum } from "@/lib/format";
import type { Coin, FxRate } from "@/lib/types";

/**
 * 1돈 = 3.75g (same value as DON_GRAMS in src/lib/data/universe.ts — a unit test keeps them equal).
 * Defined here so client bundles do not pull in the whole universe module.
 */
export const DON_GRAMS = 3.75;

export function clamp(n: number, min: number, max: number): number {
  if (!isNum(n)) return min;
  return Math.min(max, Math.max(min, n));
}

/* ───────────────────────────── Display helpers (wrap src/lib/format.ts) ───────────────────────────── */

function trimZeros(s: string): string {
  return s.includes(".") ? s.replace(/\.?0+$/, "") : s;
}

/** fmtNum with trailing zeros trimmed: 2.8125 (2) → "2.81", 3 → "3". */
export function fmtTrim(n: number, digits = 2): string {
  return isNum(n) ? trimZeros(fmtNum(n, digits)) : "-";
}

/** Coin / share quantity, 6 significant digits, zeros trimmed: 0.0156970 → "0.015697", 14858.72 → "14,858.7". */
export function fmtQty(n: number): string {
  if (!isNum(n)) return "-";
  if (Math.abs(n) >= 1e6) return fmtNum(n, 0);
  return trimZeros(fmtSig(n, 6));
}

/** Money with an explicit "+" for gains: +12,300원 / -$45.10 (KRW rounded to 원). */
export function fmtSignedMoney(n: number, currency: string): string {
  if (!isNum(n)) return "-";
  const v = currency === "KRW" ? Math.round(n) : n;
  return `${v > 0 ? "+" : ""}${fmtMoney(v === 0 ? 0 : v, currency)}`;
}

/** Round to `sig` significant digits: 70,077,700 → 70,000,000 (sig 2). Used for friendly example inputs. */
export function roundSig(n: number, sig = 2): number {
  if (!isNum(n) || n === 0) return 0;
  const p = Math.pow(10, Math.floor(Math.log10(Math.abs(n))) - sig + 1);
  return Number((Math.round(n / p) * p).toPrecision(12));
}

/* ───────────────────────────── Amount inputs ───────────────────────────── */

/** Integer digits accepted in an amount field (keeps values inside double precision). */
const MAX_INT_DIGITS = 15;

function sanitize(raw: string, maxDecimals: number) {
  const cleaned = raw.replace(/[^\d.]/g, "");
  const dotAt = cleaned.indexOf(".");
  const dot = dotAt !== -1 && maxDecimals > 0;
  let int = dotAt === -1 ? cleaned : cleaned.slice(0, dotAt);
  const frac = dotAt === -1 ? "" : cleaned.slice(dotAt + 1).replace(/\./g, "").slice(0, Math.max(0, maxDecimals));
  int = int.replace(/^0+(?=\d)/, "").slice(0, MAX_INT_DIGITS);
  if (dot && int === "") int = "0";
  return { int, frac: dot ? frac : "", dot };
}

/**
 * Live-format what the user typed: keeps digits and one decimal point, groups thousands.
 * "1000000" → "1,000,000", "1234.567" (2) → "1,234.56", "." → "0.", "007" → "7", "1,000원" → "1,000".
 */
export function formatAmountInput(raw: string, maxDecimals = 0): string {
  const { int, frac, dot } = sanitize(raw, maxDecimals);
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return dot ? `${grouped}.${frac}` : grouped;
}

/** "1,234.5" → 1234.5; "" / "." / letters only → NaN. */
export function parseAmount(raw: string): number {
  const { int, frac } = sanitize(raw, 12);
  if (int === "" && frac === "") return NaN;
  const n = Number(`${int || "0"}.${frac || "0"}`);
  return Number.isFinite(n) ? n : NaN;
}

/** Number → input text with grouping and at most `maxDecimals` decimals (trailing zeros dropped). */
export function amountToInput(n: number, maxDecimals = 0): string {
  if (!isNum(n) || n < 0) return "";
  const fixed = n.toFixed(Math.min(Math.max(0, maxDecimals), 12));
  const trimmed = fixed.includes(".") ? fixed.replace(/\.?0+$/, "") : fixed;
  return formatAmountInput(trimmed, maxDecimals);
}

/**
 * Caret position in `formatted` that keeps the caret after the same digit it followed in `raw`
 * (so typing in the middle of "1,000,000" does not jump the caret to the end).
 */
export function mapCaret(raw: string, caret: number, formatted: string): number {
  const significant = raw.slice(0, Math.max(0, caret)).replace(/[^\d.]/g, "").length;
  if (significant === 0) return 0;
  let seen = 0;
  for (let i = 0; i < formatted.length; i++) {
    if (/[\d.]/.test(formatted[i])) seen++;
    if (seen >= significant) return i + 1;
  }
  return formatted.length;
}

/* ───────────────────────────── FX (환전) ───────────────────────────── */

export type ExchangeMode = "cashBuy" | "cashSell" | "wireSend";
export type AmountSide = "krw" | "fx";

export const EXCHANGE_MODES: Record<
  ExchangeMode,
  { label: string; hint: string; spread: "cash" | "wire"; side: 1 | -1; from: AmountSide }
> = {
  cashBuy: { label: "현찰 살 때", hint: "원화 → 외화", spread: "cash", side: 1, from: "krw" },
  cashSell: { label: "현찰 팔 때", hint: "외화 → 원화", spread: "cash", side: -1, from: "fx" },
  wireSend: { label: "송금 보낼 때", hint: "원화 → 해외", spread: "wire", side: 1, from: "krw" },
};

/** Plain-data currency row for <ExchangeCalculator> (see toExchangeRates). */
export interface ExchangeRateInput {
  code: string;
  /** Korean name without code, e.g. "미국 달러" */
  name: string;
  flag: string;
  /** quote unit: `price` is KRW per `unit` units (100 for JPY/VND/IDR) */
  unit: number;
  /** 매매기준율, KRW per `unit` units */
  price: number;
  /** typical bank cash spread (fraction, 0.0175 = 1.75%) */
  cashSpread: number;
  /** typical bank wire spread (fraction) */
  wireSpread: number;
}

/** FxData.rates → light props for <ExchangeCalculator> (drops histories so the client payload stays small). */
export function toExchangeRates(rates: FxRate[]): ExchangeRateInput[] {
  return rates
    .filter((r) => isNum(r.price) && r.price > 0 && r.unit > 0)
    .map((r) => ({
      code: r.code,
      name: r.def.name,
      flag: r.def.flag,
      unit: r.unit,
      price: r.price,
      cashSpread: r.def.cashSpread,
      wireSpread: r.def.wireSpread,
    }));
}

/** Currencies quoted without minor units in practice. */
const ZERO_DECIMAL_FX = new Set(["JPY", "VND", "IDR", "KRW"]);

/** Decimals for showing / typing a foreign-currency amount. */
export function fxDigits(code: string): number {
  return ZERO_DECIMAL_FX.has(code) ? 0 : 2;
}

/** rate = base × (1 ± spread × (1 − 우대율)); side +1 = 고객이 살 때/보낼 때, −1 = 팔 때. */
export function preferentialRate(base: number, spread: number, preferencePct: number, side: 1 | -1): number {
  const p = clamp(preferencePct, 0, 100) / 100;
  return base * (1 + side * Math.max(0, spread) * (1 - p));
}

export interface ExchangeQuote {
  /** KRW paid (살 때·송금) or received (팔 때) */
  krw: number;
  /** foreign amount received (살 때), sold (팔 때) or sent (송금) */
  fx: number;
  /** applied rate, KRW per `unit` units */
  rate: number;
  /** 매매기준율 */
  baseRate: number;
  /** applied rate with 0% 우대 */
  rateNoPref: number;
  /** spread before 우대 (fraction) */
  spread: number;
  /** spread actually paid after 우대 (fraction) */
  spreadApplied: number;
  /** KRW saved (살 때·송금) or additionally received (팔 때) vs 0% 우대, same foreign amount; ≥ 0 */
  savingsKrw: number;
  /** KRW given up vs 매매기준율 on this trade (the bank's margin); ≥ 0 */
  costKrw: number;
}

export function exchangeQuote(args: {
  rate: ExchangeRateInput;
  mode: ExchangeMode;
  preferencePct: number;
  amount: number;
  /** which side `amount` is in */
  amountSide: AmountSide;
}): ExchangeQuote | null {
  const { rate: r, mode, preferencePct, amount, amountSide } = args;
  if (!isNum(amount) || amount < 0 || !isNum(r.price) || r.price <= 0 || !isNum(r.unit) || r.unit <= 0) return null;
  const m = EXCHANGE_MODES[mode];
  const spread = Math.max(0, m.spread === "cash" ? r.cashSpread : r.wireSpread);
  const rate = preferentialRate(r.price, spread, preferencePct, m.side);
  const rateNoPref = preferentialRate(r.price, spread, 0, m.side);
  const fx = amountSide === "fx" ? amount : (amount / rate) * r.unit;
  const krw = amountSide === "krw" ? amount : (amount / r.unit) * rate;
  const units = fx / r.unit;
  return {
    krw,
    fx,
    rate,
    baseRate: r.price,
    rateNoPref,
    spread,
    spreadApplied: Math.abs(rate / r.price - 1),
    savingsKrw: units * Math.abs(rateNoPref - rate),
    costKrw: units * Math.abs(rate - r.price),
  };
}

/* ───────────────────────────── Gold (금) ───────────────────────────── */

export type GoldPurity = "24K" | "18K" | "14K";
export type WeightUnit = "don" | "g";

/**
 * `factor` = gold content relative to the 순금(24K, 99.9%) quote that Korean retail prices use as the base:
 * 18K = 75%, 14K = 58.5% (순도 각인 750 / 585).
 */
export const GOLD_PURITIES: Record<GoldPurity, { label: string; fineness: string; factor: number; mark: string }> = {
  "24K": { label: "24K 순금", fineness: "99.9%", factor: 1, mark: "999" },
  "18K": { label: "18K", fineness: "75%", factor: 0.75, mark: "750" },
  "14K": { label: "14K", fineness: "58.5%", factor: 0.585, mark: "585" },
};

export function toDon(weight: number, unit: WeightUnit): number {
  return unit === "don" ? weight : weight / DON_GRAMS;
}

export function convertWeight(weight: number, from: WeightUnit, to: WeightUnit): number {
  if (from === to) return weight;
  return from === "don" ? weight * DON_GRAMS : weight / DON_GRAMS;
}

/** KRW per 1돈 of 24K gold (already an estimate from the data layer). */
export interface GoldRetailRange {
  buyLow: number;
  buyHigh: number;
  sellLow: number;
  sellHigh: number;
}

export interface GoldEstimate {
  /** weight in 돈 / g */
  don: number;
  grams: number;
  factor: number;
  /** pure-gold equivalent weight (g) */
  fineGrams: number;
  /** 국제시세 환산 금 함량 가치 (KRW) */
  intlValue: number;
  sellLow: number;
  sellHigh: number;
  buyLow: number;
  buyHigh: number;
  /** buy midpoint − sell midpoint (KRW, ≥ 0 when retail is sane) */
  spreadKrw: number;
  /** that gap as % of the buy midpoint: "사서 바로 팔면 잃는 비율" */
  roundTripPct: number;
  /** retail ÷ 1돈 국제 환산가 — shown as the formula */
  mult: GoldRetailRange;
}

export function goldEstimate(args: {
  krwPerDon: number;
  retail: GoldRetailRange;
  weight: number;
  unit: WeightUnit;
  purity: GoldPurity;
}): GoldEstimate | null {
  const { krwPerDon, retail, weight, unit, purity } = args;
  if (!isNum(krwPerDon) || krwPerDon <= 0 || !isNum(weight) || weight < 0) return null;
  const factor = GOLD_PURITIES[purity].factor;
  const don = toDon(weight, unit);
  const k = don * factor;
  const buyMid = ((retail.buyLow + retail.buyHigh) / 2) * k;
  const sellMid = ((retail.sellLow + retail.sellHigh) / 2) * k;
  return {
    don,
    grams: don * DON_GRAMS,
    factor,
    fineGrams: don * DON_GRAMS * factor,
    intlValue: krwPerDon * k,
    sellLow: retail.sellLow * k,
    sellHigh: retail.sellHigh * k,
    buyLow: retail.buyLow * k,
    buyHigh: retail.buyHigh * k,
    spreadKrw: buyMid - sellMid,
    roundTripPct: buyMid > 0 ? ((buyMid - sellMid) / buyMid) * 100 : 0,
    mult: {
      buyLow: retail.buyLow / krwPerDon,
      buyHigh: retail.buyHigh / krwPerDon,
      sellLow: retail.sellLow / krwPerDon,
      sellHigh: retail.sellHigh / krwPerDon,
    },
  };
}

/* ───────────────────────────── Kimchi premium (김프) ───────────────────────────── */

/** Plain-data coin row for <KimchiCalculator> (see toKimchiCoins). */
export interface KimchiCoinInput {
  symbol: string;
  nameKo: string;
  /** global USD price × USD/KRW */
  globalKrw: number;
  /** Upbit KRW market price */
  upbitKrw: number;
}

/** CryptoData.coins → coins listed on Upbit, in market-cap order (stablecoins included: USDT 김프 is a useful proxy). */
export function toKimchiCoins(coins: Coin[], limit = 30): KimchiCoinInput[] {
  const out: KimchiCoinInput[] = [];
  for (const c of coins) {
    if (out.length >= limit) break;
    if (!isNum(c.upbitKrw) || c.upbitKrw <= 0 || !isNum(c.priceKrw) || c.priceKrw <= 0) continue;
    out.push({ symbol: c.symbol, nameKo: c.nameKo, globalKrw: c.priceKrw, upbitKrw: c.upbitKrw });
  }
  return out;
}

/** (Upbit ÷ global − 1) × 100 */
export function kimchiPremiumPct(upbitKrw: number, globalKrw: number): number {
  return (upbitKrw / globalKrw - 1) * 100;
}

export interface KimchiQuote {
  premiumPct: number;
  /** coins bought on Upbit with the amount */
  qtyUpbit: number;
  /** coins the same KRW buys at the global price */
  qtyGlobal: number;
  /** qtyGlobal − qtyUpbit (> 0: fewer coins on Upbit) */
  qtyDiff: number;
  /** what the Upbit coins are worth at the global price */
  globalValueKrw: number;
  /** amount − globalValueKrw: > 0 paying more than global (프리미엄), < 0 paying less (역프리미엄) */
  diffKrw: number;
}

export function kimchiQuote(coin: KimchiCoinInput, amountKrw: number): KimchiQuote | null {
  if (!isNum(amountKrw) || amountKrw < 0 || !(coin.upbitKrw > 0) || !(coin.globalKrw > 0)) return null;
  const qtyUpbit = amountKrw / coin.upbitKrw;
  const qtyGlobal = amountKrw / coin.globalKrw;
  const globalValueKrw = qtyUpbit * coin.globalKrw;
  return {
    premiumPct: kimchiPremiumPct(coin.upbitKrw, coin.globalKrw),
    qtyUpbit,
    qtyGlobal,
    qtyDiff: qtyGlobal - qtyUpbit,
    globalValueKrw,
    diffKrw: amountKrw - globalValueKrw,
  };
}

/* ───────────────────────────── Returns (평가손익) ───────────────────────────── */

export interface ReturnQuote {
  quantity: number;
  /** 매입금액 = 수량 × 평균가 (fees excluded) */
  invested: number;
  buyFee: number;
  /** 평가금액 = 수량 × 현재가 (fees excluded) */
  value: number;
  /** fee if sold now */
  sellFee: number;
  /** net P&L after buy + sell fees */
  pnl: number;
  /** pnl ÷ (invested + buyFee) × 100 */
  pnlPct: number;
  /** price at which net P&L = 0 */
  breakEvenPrice: number;
  /** % move from the current price to break-even (> 0: needs to rise) */
  breakEvenMovePct: number;
}

export function returnQuote(args: { currentPrice: number; avgPrice: number; quantity: number; feePct?: number }): ReturnQuote | null {
  const { currentPrice, avgPrice, quantity } = args;
  if (!isNum(currentPrice) || currentPrice <= 0 || !isNum(avgPrice) || avgPrice <= 0 || !isNum(quantity) || quantity < 0) return null;
  const f = clamp(args.feePct ?? 0, 0, 10) / 100;
  const invested = quantity * avgPrice;
  const buyFee = invested * f;
  const value = quantity * currentPrice;
  const sellFee = value * f;
  const pnl = value - sellFee - invested - buyFee;
  const basis = invested + buyFee;
  const breakEvenPrice = (avgPrice * (1 + f)) / (1 - f);
  return {
    quantity,
    invested,
    buyFee,
    value,
    sellFee,
    pnl,
    pnlPct: basis > 0 ? (pnl / basis) * 100 : 0,
    breakEvenPrice,
    breakEvenMovePct: (breakEvenPrice / currentPrice - 1) * 100,
  };
}

/** Rise needed to recover a loss: −50% → +100%. `lossPct` is negative (e.g. −20). */
export function recoveryPct(lossPct: number): number {
  if (!isNum(lossPct) || lossPct >= 0) return 0;
  if (lossPct <= -100) return Infinity;
  return (1 / (1 + lossPct / 100) - 1) * 100;
}

export interface FxSplit {
  /** KRW paid: (매입금액 + 수수료) × 매수 시 환율 */
  costKrw: number;
  /** KRW value if sold now: (평가금액 − 수수료) × 현재 환율 */
  valueKrw: number;
  pnlKrw: number;
  pnlKrwPct: number;
  /** USD P&L converted at the purchase FX rate (asset move only) */
  assetPnlKrw: number;
  /** revaluation of the position from the FX move */
  fxPnlKrw: number;
  /** (현재 환율 ÷ 매수 시 환율 − 1) × 100 */
  fxChangePct: number;
}

/** Splits a USD position's KRW P&L into "주가(자산) 효과" + "환율 효과" (환전 수수료 제외). */
export function fxSplit(q: ReturnQuote, fxBuy: number, fxNow: number): FxSplit | null {
  if (!isNum(fxBuy) || fxBuy <= 0 || !isNum(fxNow) || fxNow <= 0) return null;
  const cost = q.invested + q.buyFee;
  const net = q.value - q.sellFee;
  const costKrw = cost * fxBuy;
  const valueKrw = net * fxNow;
  return {
    costKrw,
    valueKrw,
    pnlKrw: valueKrw - costKrw,
    pnlKrwPct: costKrw > 0 ? ((valueKrw - costKrw) / costKrw) * 100 : 0,
    assetPnlKrw: (net - cost) * fxBuy,
    fxPnlKrw: net * (fxNow - fxBuy),
    fxChangePct: (fxNow / fxBuy - 1) * 100,
  };
}
