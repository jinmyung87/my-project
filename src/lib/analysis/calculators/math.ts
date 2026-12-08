/**
 * Pure math for the /calculators pages (물타기·평단가, 복리, 적립식, 배당, 손실 복구, 수익률, 미국주식 손익,
 * 레버리지 청산가, 수수료). No React, no clock, no fetching: safe in Server and Client Components and unit-tested
 * in __tests__/math.test.ts. Every function returns `null` (or an explicit reason) instead of NaN/Infinity.
 */

function ok(n: unknown): n is number {
  return typeof n === "number" && Number.isFinite(n);
}

function pos(n: unknown): n is number {
  return ok(n) && n > 0;
}

function clampNum(n: number, min: number, max: number): number {
  if (!ok(n)) return min;
  return Math.min(max, Math.max(min, n));
}

/* ───────────────────────────── 예시 기본값 (labelled "예시" in the UI) ───────────────────────────── */

/** 증권거래세 예시 기본값 (코스피·코스닥 매도, 2026년 기준으로 알려진 합계 세율). */
export const STOCK_SELL_TAX_EXAMPLE_PCT = 0.2;
/** 증권사 온라인 매매 수수료 예시 (%). */
export const BROKER_FEE_EXAMPLE_PCT = 0.015;
/** 코인 원화마켓 거래 수수료 예시 (%). */
export const COIN_FEE_EXAMPLE_PCT = 0.05;
/** 해외주식 매매 수수료 예시 (%). */
export const US_FEE_EXAMPLE_PCT = 0.25;

/* ───────────────────────────── 평단가 · 물타기 ───────────────────────────── */

export interface Lot {
  price: number;
  qty: number;
}

export interface AverageCost {
  /** lots actually used (price > 0 and qty > 0) */
  lots: Lot[];
  totalQty: number;
  /** Σ price × qty (fees excluded) */
  totalAmount: number;
  /** buy fees: totalAmount × feePct */
  fee: number;
  /** totalAmount / totalQty */
  avgPrice: number;
  /** (totalAmount + fee) / totalQty — 수수료 포함 평단 */
  avgPriceWithFee: number;
}

/** 여러 번 나눠 산 평균 매수 단가 (가중평균). Invalid rows are skipped; null when nothing is valid. */
export function averageCost(lots: readonly Lot[], feePct = 0): AverageCost | null {
  const used = lots.filter((l) => pos(l.price) && pos(l.qty));
  const totalQty = used.reduce((s, l) => s + l.qty, 0);
  if (!(totalQty > 0)) return null;
  const totalAmount = used.reduce((s, l) => s + l.price * l.qty, 0);
  const fee = totalAmount * (clampNum(feePct, 0, 10) / 100);
  return {
    lots: used,
    totalQty,
    totalAmount,
    fee,
    avgPrice: totalAmount / totalQty,
    avgPriceWithFee: (totalAmount + fee) / totalQty,
  };
}

export type TargetAvgResult =
  | { kind: "ok"; qty: number; amount: number; newQty: number }
  | { kind: "already" }
  | { kind: "unreachable"; reason: "price-above-target" | "price-below-target" | "invalid" };

/**
 * 목표 평단을 만들려면 `buyPrice` 에 몇 개를 더 사야 하나.
 * (H·A + q·P) / (H + q) = T  →  q = H·(A − T) / (T − P). Needs P < T < A (낮추기) or A < T < P (높이기).
 */
export function qtyForTargetAvg(args: { holdQty: number; holdAvg: number; buyPrice: number; targetAvg: number }): TargetAvgResult {
  const { holdQty: H, holdAvg: A, buyPrice: P, targetAvg: T } = args;
  if (!pos(H) || !pos(A) || !pos(P) || !pos(T)) return { kind: "unreachable", reason: "invalid" };
  if (Math.abs(T - A) < 1e-12 * A) return { kind: "already" };
  if (T < A) {
    // lowering: buy price must be below the target
    if (!(P < T)) return { kind: "unreachable", reason: "price-above-target" };
  } else if (!(P > T)) {
    return { kind: "unreachable", reason: "price-below-target" };
  }
  const qty = (H * (A - T)) / (T - P);
  if (!ok(qty) || qty <= 0) return { kind: "unreachable", reason: "invalid" };
  return { kind: "ok", qty, amount: qty * P, newQty: H + qty };
}

/** % move from `price` to `avg` (본전까지 필요한 변동률). +10 = 10% 올라야 본전. */
export function moveToBreakEvenPct(price: number, avg: number): number | null {
  if (!pos(price) || !pos(avg)) return null;
  return (avg / price - 1) * 100;
}

/* ───────────────────────────── 복리 ───────────────────────────── */

export type Compounding = "yearly" | "quarterly" | "monthly" | "daily";

export const COMPOUNDING_PER_YEAR: Record<Compounding, number> = { yearly: 1, quarterly: 4, monthly: 12, daily: 365 };

export interface GrowthRow {
  year: number;
  /** 누적 납입 원금 (초기 원금 + 적립액) */
  contributed: number;
  /** 연말 평가액 */
  value: number;
  /** value − contributed */
  gain: number;
}

export interface GrowthResult {
  rows: GrowthRow[];
  contributed: number;
  value: number;
  gain: number;
  /** gain / contributed × 100 */
  gainPct: number;
  /** 단리로 계산했을 때의 평가액 (비교용) */
  simpleValue: number;
  /** 월 환산 수익률 (%) used in the simulation */
  monthlyRatePct: number;
}

/** 연 이율 r 과 복리 주기로 만든 "월 환산" 이율: (1 + r/n)^(n/12) − 1. */
export function monthlyRateFromNominal(annualPct: number, compounding: Compounding): number {
  const n = COMPOUNDING_PER_YEAR[compounding];
  const r = annualPct / 100;
  return Math.pow(1 + r / n, n / 12) - 1;
}

/** 연 수익률(연환산, 실효) → 월 환산: (1 + r)^(1/12) − 1. */
export function monthlyRateFromEffective(annualPct: number): number {
  return Math.pow(1 + annualPct / 100, 1 / 12) - 1;
}

/**
 * Monthly simulation: start with `principal`, add `monthly` at the END of each month, grow by `monthlyRate`.
 * `annualPct` is clamped to −99…100, `years` to 1…50.
 */
export function simulateGrowth(args: {
  principal: number;
  monthly: number;
  years: number;
  /** monthly rate as a fraction (0.004 = 0.4%) */
  monthlyRate: number;
  /** nominal annual % (for the simple-interest comparison) */
  annualPct: number;
}): GrowthResult | null {
  const principal = ok(args.principal) && args.principal > 0 ? args.principal : 0;
  const monthly = ok(args.monthly) && args.monthly > 0 ? args.monthly : 0;
  const years = Math.round(clampNum(args.years, 1, 50));
  const m = args.monthlyRate;
  if (!ok(m) || m <= -1) return null;
  if (principal <= 0 && monthly <= 0) return null;
  let value = principal;
  let contributed = principal;
  const rows: GrowthRow[] = [];
  for (let y = 1; y <= years; y++) {
    for (let k = 0; k < 12; k++) {
      value = value * (1 + m) + monthly;
      contributed += monthly;
    }
    rows.push({ year: y, contributed, value, gain: value - contributed });
  }
  // simple interest: principal earns r·t, each monthly deposit earns r × (months remaining / 12)
  const r = clampNum(args.annualPct, -99, 100) / 100;
  const months = years * 12;
  const simpleValue = principal * (1 + r * years) + monthly * months + monthly * r * ((months * (months - 1)) / 2 / 12);
  if (!ok(value)) return null;
  return {
    rows,
    contributed,
    value,
    gain: value - contributed,
    gainPct: contributed > 0 ? ((value - contributed) / contributed) * 100 : 0,
    simpleValue,
    monthlyRatePct: m * 100,
  };
}

/** 복리 계산기: 원금 + 월 적립, 연 이율(명목) + 복리 주기. */
export function compoundGrowth(args: {
  principal: number;
  monthly: number;
  annualPct: number;
  years: number;
  compounding: Compounding;
}): GrowthResult | null {
  const annualPct = clampNum(args.annualPct, -99, 100);
  return simulateGrowth({ ...args, annualPct, monthlyRate: monthlyRateFromNominal(annualPct, args.compounding) });
}

/** 적립식(DCA): 월 투자금, 가정 연 수익률(연환산), 기간. */
export function dcaGrowth(args: { monthly: number; annualPct: number; years: number; initial?: number }): GrowthResult | null {
  const annualPct = clampNum(args.annualPct, -99, 100);
  return simulateGrowth({
    principal: args.initial ?? 0,
    monthly: args.monthly,
    years: args.years,
    annualPct,
    monthlyRate: monthlyRateFromEffective(annualPct),
  });
}

/** 목표 금액을 만들려면 매달 얼마씩 (월말 적립, 연환산 수익률 가정). */
export function monthlyForTarget(args: { target: number; annualPct: number; years: number; initial?: number }): number | null {
  if (!pos(args.target)) return null;
  const years = Math.round(clampNum(args.years, 1, 50));
  const n = years * 12;
  const m = monthlyRateFromEffective(clampNum(args.annualPct, -99, 100));
  const initial = ok(args.initial) && args.initial > 0 ? args.initial : 0;
  const grownInitial = initial * Math.pow(1 + m, n);
  const need = args.target - grownInitial;
  if (need <= 0) return 0;
  const factor = Math.abs(m) < 1e-12 ? n : (Math.pow(1 + m, n) - 1) / m;
  const v = need / factor;
  return ok(v) && v > 0 ? v : null;
}

/** 원금이 두 배가 되는 기간: 72의 법칙(72 ÷ r)과 정확한 값 ln2 ÷ ln(1 + r). */
export function doublingYears(annualPct: number): { rule72: number; exact: number } | null {
  if (!pos(annualPct) || annualPct > 100) return null;
  return { rule72: 72 / annualPct, exact: Math.log(2) / Math.log(1 + annualPct / 100) };
}

/* ───────────────────────────── 배당 ───────────────────────────── */

/** 배당소득세 원천징수 (소득세 14% + 지방소득세 1.4%). 2026년 기준. */
export const DIVIDEND_TAX_PCT = 15.4;
/** 금융소득(이자+배당) 종합과세 기준 금액 (연간). */
export const FINANCIAL_INCOME_THRESHOLD = 20_000_000;

export const PAYOUTS_PER_YEAR = { yearly: 1, semiannual: 2, quarterly: 4, monthly: 12 } as const;
export type PayoutFrequency = keyof typeof PAYOUTS_PER_YEAR;

export interface DividendResult {
  /** 연간 세전 배당금 */
  grossYear: number;
  taxYear: number;
  netYear: number;
  payouts: number;
  grossPerPayout: number;
  netPerPayout: number;
  /** netYear / 12 */
  netMonthly: number;
  /** 세전 배당수익률 (%) — investment 기준 (investment 가 없으면 null) */
  yieldPct: number | null;
  /** grossYear > 2,000만원 → 금융소득종합과세 대상일 수 있음 (다른 금융소득 제외) */
  overThreshold: boolean;
}

/**
 * 배당금 계산. 둘 중 하나: (investment + yieldPct) 또는 (shares + dps). `taxPct` 기본 15.4.
 */
export function dividendIncome(args: {
  mode: "amount" | "shares";
  investment?: number;
  yieldPct?: number;
  shares?: number;
  /** 주당 연간 배당금 */
  dps?: number;
  /** 주가 (shares 모드에서 배당수익률 계산용, 선택) */
  price?: number;
  frequency: PayoutFrequency;
  taxPct?: number;
}): DividendResult | null {
  let grossYear: number;
  let base: number | null = null;
  if (args.mode === "amount") {
    if (!pos(args.investment) || !ok(args.yieldPct) || args.yieldPct < 0 || args.yieldPct > 100) return null;
    grossYear = (args.investment * args.yieldPct) / 100;
    base = args.investment;
  } else {
    if (!pos(args.shares) || !ok(args.dps) || args.dps < 0) return null;
    grossYear = args.shares * args.dps;
    if (pos(args.price)) base = args.shares * args.price;
  }
  const tax = clampNum(args.taxPct ?? DIVIDEND_TAX_PCT, 0, 50) / 100;
  const payouts = PAYOUTS_PER_YEAR[args.frequency] ?? 1;
  const taxYear = grossYear * tax;
  const netYear = grossYear - taxYear;
  return {
    grossYear,
    taxYear,
    netYear,
    payouts,
    grossPerPayout: grossYear / payouts,
    netPerPayout: netYear / payouts,
    netMonthly: netYear / 12,
    yieldPct: base && base > 0 ? (grossYear / base) * 100 : null,
    overThreshold: grossYear > FINANCIAL_INCOME_THRESHOLD,
  };
}

/** 세후 월 N원을 받으려면 필요한 투자금 (배당수익률 가정). */
export function investmentForMonthlyDividend(args: { monthlyNet: number; yieldPct: number; taxPct?: number }): number | null {
  if (!pos(args.monthlyNet) || !pos(args.yieldPct) || args.yieldPct > 100) return null;
  const tax = clampNum(args.taxPct ?? DIVIDEND_TAX_PCT, 0, 50) / 100;
  const v = (args.monthlyNet * 12) / ((args.yieldPct / 100) * (1 - tax));
  return ok(v) ? v : null;
}

/* ───────────────────────────── 손실 복구 ───────────────────────────── */

/** −L% 손실 후 원금 회복에 필요한 수익률: 1 / (1 − L) − 1. `lossPct` is positive (30 = −30%). null at ≥ 100. */
export function recoveryNeededPct(lossPct: number): number | null {
  if (!ok(lossPct) || lossPct < 0 || lossPct >= 100) return null;
  return (1 / (1 - lossPct / 100) - 1) * 100;
}

/** 연 r% 로 회복까지 걸리는 기간(년): ln(1/(1−L)) / ln(1+r). */
export function yearsToRecover(lossPct: number, annualPct: number): number | null {
  const need = recoveryNeededPct(lossPct);
  if (need === null || !pos(annualPct) || annualPct > 1000) return null;
  if (need === 0) return 0;
  return Math.log(1 + need / 100) / Math.log(1 + annualPct / 100);
}

/** 매입가·현재가로 손실률(%) → positive number. null when not a loss. */
export function lossPctFromPrices(buy: number, now: number): number | null {
  if (!pos(buy) || !ok(now) || now < 0) return null;
  const l = (1 - now / buy) * 100;
  return l > 0 ? l : 0;
}

export const RECOVERY_TABLE_LOSSES = [5, 10, 15, 20, 25, 30, 40, 50, 60, 70, 80, 90] as const;

/* ───────────────────────────── 수익률 (매매 손익) ───────────────────────────── */

export interface TradeResult {
  buyAmount: number;
  sellAmount: number;
  buyFee: number;
  sellFee: number;
  /** 매도 시 세금 (증권거래세 등) */
  sellTax: number;
  totalCost: number;
  /** 순손익 = sellAmount − sellFee − sellTax − buyAmount − buyFee */
  profit: number;
  /** profit / (buyAmount + buyFee) × 100 */
  profitPct: number;
  /** 단순 가격 변동률 (sell / buy − 1) */
  pricePct: number;
  /** 순손익 0 이 되는 매도가 */
  breakEvenPrice: number;
}

export function tradeProfit(args: {
  buyPrice: number;
  sellPrice: number;
  qty: number;
  buyFeePct?: number;
  sellFeePct?: number;
  sellTaxPct?: number;
}): TradeResult | null {
  const { buyPrice, sellPrice, qty } = args;
  if (!pos(buyPrice) || !ok(sellPrice) || sellPrice < 0 || !pos(qty)) return null;
  const fb = clampNum(args.buyFeePct ?? 0, 0, 10) / 100;
  const fs = clampNum(args.sellFeePct ?? 0, 0, 10) / 100;
  const tx = clampNum(args.sellTaxPct ?? 0, 0, 10) / 100;
  const buyAmount = buyPrice * qty;
  const sellAmount = sellPrice * qty;
  const buyFee = buyAmount * fb;
  const sellFee = sellAmount * fs;
  const sellTax = sellAmount * tx;
  const profit = sellAmount - sellFee - sellTax - buyAmount - buyFee;
  const basis = buyAmount + buyFee;
  return {
    buyAmount,
    sellAmount,
    buyFee,
    sellFee,
    sellTax,
    totalCost: buyFee + sellFee + sellTax,
    profit,
    profitPct: (profit / basis) * 100,
    pricePct: (sellPrice / buyPrice - 1) * 100,
    breakEvenPrice: (buyPrice * (1 + fb)) / (1 - fs - tx),
  };
}

/* ───────────────────────────── 수수료 ───────────────────────────── */

export interface FeeResult {
  buyAmount: number;
  sellAmount: number;
  buyFee: number;
  sellFee: number;
  sellTax: number;
  total: number;
  /** total / buyAmount × 100 */
  totalPctOfBuy: number;
  /** 같은 금액으로 한 번 왕복할 때 비용률 (%) = fb + fs + tax (매도 = 매수 금액 가정) */
  roundTripPct: number;
}

/** 매수·매도 금액에 수수료와 매도세를 적용. 매도 금액이 없으면 매수 금액과 같다고 가정. */
export function tradingFees(args: {
  buyAmount: number;
  sellAmount?: number;
  feePct: number;
  sellTaxPct?: number;
}): FeeResult | null {
  if (!pos(args.buyAmount)) return null;
  const sellAmount = ok(args.sellAmount) && args.sellAmount >= 0 ? args.sellAmount : args.buyAmount;
  const f = clampNum(args.feePct, 0, 10) / 100;
  const tx = clampNum(args.sellTaxPct ?? 0, 0, 10) / 100;
  const buyFee = args.buyAmount * f;
  const sellFee = sellAmount * f;
  const sellTax = sellAmount * tx;
  const total = buyFee + sellFee + sellTax;
  return {
    buyAmount: args.buyAmount,
    sellAmount,
    buyFee,
    sellFee,
    sellTax,
    total,
    totalPctOfBuy: (total / args.buyAmount) * 100,
    roundTripPct: (2 * f + tx) * 100,
  };
}

/* ───────────────────────────── 미국주식 손익 (환율·양도세) ───────────────────────────── */

/** 해외주식 양도소득세율 (양도소득세 20% + 지방소득세 2%). 2026년 기준. */
export const US_CGT_PCT = 22;
/** 해외주식 양도소득 기본공제 (연간, 1인). */
export const US_CGT_DEDUCTION = 2_500_000;

export interface UsTradeResult {
  usdCost: number;
  usdProceeds: number;
  usdProfit: number;
  usdProfitPct: number;
  krwCost: number;
  krwProceeds: number;
  krwProfit: number;
  krwProfitPct: number;
  /** 주가 변동 효과 (매수 환율로 환산) */
  priceEffectKrw: number;
  /** 환율 변동 효과 = 매도 대금(USD) × (매도 환율 − 매수 환율) */
  fxEffectKrw: number;
  /** 올해 다른 해외주식 손익과 합산한 과세 대상 양도차익 */
  taxableGain: number;
  /** 추정 양도소득세 (22%) */
  taxEstimate: number;
  /** krwProfit − taxEstimate (이 거래분만; 다른 손익과 합산 시 비례 배분하지 않음) */
  netAfterTaxKrw: number;
}

/**
 * 미국주식 원화 손익. 수수료는 매수·매도 금액에 % 로 적용 (USD). 양도소득세는 연간 합산 양도차익
 * (이 거래 + otherGainKrw) 에서 250만원을 뺀 금액의 22% 로 단순 추정 — 실제 신고는 결제일 기준환율 등으로 계산.
 */
export function usStockTrade(args: {
  buyPrice: number;
  sellPrice: number;
  qty: number;
  buyFx: number;
  sellFx: number;
  feePct?: number;
  otherGainKrw?: number;
}): UsTradeResult | null {
  const { buyPrice, sellPrice, qty, buyFx, sellFx } = args;
  if (!pos(buyPrice) || !ok(sellPrice) || sellPrice < 0 || !pos(qty) || !pos(buyFx) || !pos(sellFx)) return null;
  const f = clampNum(args.feePct ?? 0, 0, 10) / 100;
  const usdCost = buyPrice * qty * (1 + f);
  const usdProceeds = sellPrice * qty * (1 - f);
  const usdProfit = usdProceeds - usdCost;
  const krwCost = usdCost * buyFx;
  const krwProceeds = usdProceeds * sellFx;
  const krwProfit = krwProceeds - krwCost;
  const other = ok(args.otherGainKrw) ? args.otherGainKrw : 0;
  const taxableGain = Math.max(0, krwProfit + other - US_CGT_DEDUCTION);
  const taxEstimate = taxableGain * (US_CGT_PCT / 100);
  return {
    usdCost,
    usdProceeds,
    usdProfit,
    usdProfitPct: (usdProfit / usdCost) * 100,
    krwCost,
    krwProceeds,
    krwProfit,
    krwProfitPct: (krwProfit / krwCost) * 100,
    priceEffectKrw: usdProfit * buyFx,
    fxEffectKrw: usdProceeds * (sellFx - buyFx),
    taxableGain,
    taxEstimate,
    netAfterTaxKrw: krwProfit - taxEstimate,
  };
}

/* ───────────────────────────── 레버리지 · 청산가 ───────────────────────────── */

export type Side = "long" | "short";

export interface LeverageResult {
  positionSize: number;
  /** 수량 = positionSize / entry */
  qty: number;
  /** 대략적 청산가 (격리 마진, 단순식) */
  liquidationPrice: number;
  /** 진입가 대비 청산가까지 거리 (%; 롱은 하락, 숏은 상승 폭) */
  distancePct: number;
  /** 가격 1% 불리하게 움직일 때 증거금 대비 손실 (%) = leverage */
  marginLossPerPct: number;
}

/**
 * 격리 마진 단순 근사: 롱 = 진입가 × (1 − 1/L + mmr), 숏 = 진입가 × (1 + 1/L − mmr).
 * 실제 청산가는 수수료·펀딩비·거래소별 유지증거금 구간·표시 가격 기준에 따라 달라진다.
 */
export function leverageLiquidation(args: {
  entry: number;
  leverage: number;
  side: Side;
  margin: number;
  /** 유지증거금률 (%) */
  mmrPct?: number;
}): LeverageResult | null {
  const { entry, side, margin } = args;
  if (!pos(entry) || !pos(margin) || !ok(args.leverage)) return null;
  const L = clampNum(args.leverage, 1, 125);
  const mmr = clampNum(args.mmrPct ?? 0.5, 0, 50) / 100;
  const liq = side === "long" ? entry * (1 - 1 / L + mmr) : entry * (1 + 1 / L - mmr);
  const liquidationPrice = Math.max(0, liq);
  const positionSize = margin * L;
  return {
    positionSize,
    qty: positionSize / entry,
    liquidationPrice,
    distancePct: (Math.abs(liquidationPrice - entry) / entry) * 100,
    marginLossPerPct: L,
  };
}

/** 가격이 movePct% 움직일 때 증거금 대비 손익(%) — 청산 전 단순 계산, −100% 에서 멈춤. */
export function marginPnlPct(side: Side, leverage: number, movePct: number): number {
  const L = clampNum(leverage, 1, 125);
  const dir = side === "long" ? 1 : -1;
  return Math.max(-100, dir * movePct * L);
}
