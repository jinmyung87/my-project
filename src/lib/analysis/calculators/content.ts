/**
 * Server-rendered copy for each /calculators/<slug> page: intro, 계산식, 예시 (computed with the same math as the
 * calculators, so the numbers always match), FAQ and extra disclaimer lines. Pure functions, unit-tested.
 * Example inputs are fixed illustrations ("예시"), not market data.
 */
import { fmtNum, fmtPct } from "@/lib/format";
import type { FaqItem } from "@/lib/analysis/contracts";
import type { CalculatorSlug } from "./index";
import {
  DIVIDEND_TAX_PCT,
  FINANCIAL_INCOME_THRESHOLD,
  RECOVERY_TABLE_LOSSES,
  US_CGT_DEDUCTION,
  US_CGT_PCT,
  averageCost,
  compoundGrowth,
  dcaGrowth,
  dividendIncome,
  doublingYears,
  investmentForMonthlyDividend,
  leverageLiquidation,
  monthlyForTarget,
  moveToBreakEvenPct,
  qtyForTargetAvg,
  recoveryNeededPct,
  tradeProfit,
  tradingFees,
  usStockTrade,
  yearsToRecover,
  BROKER_FEE_EXAMPLE_PCT,
  COIN_FEE_EXAMPLE_PCT,
  STOCK_SELL_TAX_EXAMPLE_PCT,
  US_FEE_EXAMPLE_PCT,
} from "./math";

export { BROKER_FEE_EXAMPLE_PCT, COIN_FEE_EXAMPLE_PCT, STOCK_SELL_TAX_EXAMPLE_PCT, US_FEE_EXAMPLE_PCT };


/** 세법 기준 시점 (세율 문구에 함께 표기). */
export const TAX_BASIS = "2026년 기준";
export interface FormulaItem {
  label: string;
  expr: string;
  note?: string;
}

export interface WorkedExample {
  title: string;
  /** input lines */
  given: string[];
  /** calculation / result lines */
  steps: string[];
  /** one-line takeaway */
  result: string;
}

export interface CalculatorContent {
  intro: string[];
  formulas: FormulaItem[];
  examples: WorkedExample[];
  faq: FaqItem[];
  /** extra Disclaimer lines */
  disclaimer: string[];
}

/* ───────────────────────────── helpers ───────────────────────────── */

/** 1,234원 (rounded) */
export function won(n: number): string {
  return `${fmtNum(Math.round(n))}원`;
}

/** "+1,234원" / "-1,234원" */
export function signedWon(n: number): string {
  const v = Math.round(n);
  return `${v > 0 ? "+" : v < 0 ? "-" : ""}${fmtNum(Math.abs(v))}원`;
}

function usd(n: number, digits = 2): string {
  return `${n < 0 ? "-" : ""}$${fmtNum(Math.abs(n), digits)}`;
}

/** "약 1,234만원" style for big amounts (만원 단위 반올림). */
export function manWon(n: number): string {
  const man = Math.round(n / 1e4);
  if (Math.abs(man) >= 1e4) {
    const eok = Math.floor(Math.abs(man) / 1e4);
    const rest = Math.abs(man) % 1e4;
    return `${n < 0 ? "-" : ""}${fmtNum(eok)}억${rest ? ` ${fmtNum(rest)}만` : ""}원`;
  }
  return `${fmtNum(man)}만원`;
}

function pct(n: number, digits = 2): string {
  return fmtPct(n, digits, false);
}

const NO_ADVICE = "계산 결과는 입력값을 그대로 계산한 참고용 수치이며 특정 자산의 매수·매도를 권유하지 않습니다.";

/* ───────────────────────────── builders ───────────────────────────── */

function averagingDown(): CalculatorContent {
  const ex1 = averageCost([
    { price: 70_000, qty: 10 },
    { price: 56_000, qty: 10 },
  ])!;
  const ex1Move = moveToBreakEvenPct(56_000, ex1.avgPrice)!;
  const ex2 = qtyForTargetAvg({ holdQty: 20, holdAvg: 50_000, buyPrice: 40_000, targetAvg: 45_000 });
  const ex2Qty = ex2.kind === "ok" ? ex2.qty : 0;
  const ex3 = averageCost([
    { price: 100_000_000, qty: 0.01 },
    { price: 80_000_000, qty: 0.01 },
    { price: 60_000_000, qty: 0.02 },
  ])!;
  return {
    intro: [
      "물타기는 이미 가진 종목을 더 낮은 가격에 추가로 사서 평균 매수 단가(평단가)를 낮추는 것을 말합니다. 평단이 낮아지면 본전까지 필요한 상승폭은 줄지만, 투자 금액과 한 종목에 몰린 위험은 그만큼 커집니다.",
      "이 계산기는 지금 보유한 수량·평단에 추가 매수 여러 건을 더해 새 평단가를 계산하고, 원하는 목표 평단을 만들려면 현재 가격에서 몇 주(개)를 더 사야 하는지 거꾸로 계산합니다.",
    ],
    formulas: [
      { label: "새 평단가", expr: "(보유 수량 × 기존 평단 + Σ 추가 매수가 × 추가 수량) ÷ (보유 수량 + Σ 추가 수량)" },
      { label: "목표 평단에 필요한 수량", expr: "보유 수량 × (기존 평단 − 목표 평단) ÷ (목표 평단 − 추가 매수가)", note: "추가 매수가가 목표 평단보다 낮아야 평단을 그 값까지 낮출 수 있습니다." },
      { label: "본전까지 필요한 상승률", expr: "(새 평단 ÷ 현재가 − 1) × 100" },
    ],
    examples: [
      {
        title: "예시 1. 7만원에 10주, 5만6천원에 10주 더",
        given: ["보유: 10주 · 평단 70,000원", "추가 매수: 56,000원 × 10주"],
        steps: [
          `새 평단 = (70,000 × 10 + 56,000 × 10) ÷ 20 = ${won(ex1.avgPrice)}`,
          `총 매수 금액 ${won(ex1.totalAmount)} · 보유 ${fmtNum(ex1.totalQty)}주`,
        ],
        result: `현재가 56,000원 기준 본전까지 필요한 상승률이 +25.00%에서 +${pct(ex1Move)}로 줄어듭니다.`,
      },
      {
        title: "예시 2. 목표 평단 45,000원 만들기",
        given: ["보유: 20주 · 평단 50,000원", "추가 매수가: 40,000원 · 목표 평단: 45,000원"],
        steps: [`필요 수량 = 20 × (50,000 − 45,000) ÷ (45,000 − 40,000) = ${fmtNum(ex2Qty)}주`, `필요 금액 = ${fmtNum(ex2Qty)}주 × 40,000원 = ${won(ex2Qty * 40_000)}`],
        result: `평단을 5,000원 낮추려면 ${won(ex2Qty * 40_000)}이 더 들어가고 보유 수량은 ${fmtNum(20 + ex2Qty)}주로 늘어납니다.`,
      },
      {
        title: "예시 3. 코인 세 번 나눠 사기",
        given: ["1억원에 0.01개, 8,000만원에 0.01개, 6,000만원에 0.02개"],
        steps: [`평단 = (100만 + 80만 + 120만) ÷ 0.04개 = ${won(ex3.avgPrice)}`],
        result: `총 ${won(ex3.totalAmount)}을 넣어 평단이 ${won(ex3.avgPrice)}이 되었습니다.`,
      },
    ],
    faq: [
      {
        q: "물타기를 하면 손실이 줄어드나요?",
        a: "아닙니다. 평단가가 낮아져 본전까지 필요한 상승률은 줄지만, 이미 난 평가손실 금액은 그대로이고 추가로 넣은 돈만큼 같은 종목에 대한 위험이 커집니다. 가격이 더 내려가면 손실 금액도 더 커집니다.",
      },
      {
        q: "목표 평단이 계산되지 않는다고 나오는 이유는?",
        a: "추가 매수가가 목표 평단보다 같거나 높으면 아무리 많이 사도 평단이 목표까지 내려가지 않습니다. 새 평단은 항상 기존 평단과 추가 매수가 사이에 있기 때문입니다. 목표 평단을 추가 매수가보다 높게 잡아 보세요.",
      },
      {
        q: "불타기(높은 가격에 추가 매수)도 계산되나요?",
        a: "네. 추가 매수가를 기존 평단보다 높게 넣으면 평단이 올라가는 결과가 나오고, 목표 평단을 기존 평단보다 높게 잡으면 그 평단이 되는 수량을 계산합니다.",
      },
      {
        q: "수수료도 반영되나요?",
        a: "수수료율을 넣으면 매수 금액에 수수료를 더한 '수수료 포함 평단'을 함께 보여 줍니다. 증권사 앱의 평단은 수수료 포함 여부가 회사마다 달라 조금 다를 수 있습니다.",
      },
      {
        q: "입력한 숫자는 저장되나요?",
        a: "서버에 저장하지 않습니다. 입력값은 주소(URL) 뒤에만 붙어 '공유' 버튼으로 같은 계산을 다른 사람에게 보낼 수 있습니다.",
      },
    ],
    disclaimer: [NO_ADVICE, "물타기는 손실 위험을 줄이는 방법이 아니며, 추가 매수 여부는 본인의 판단과 책임입니다."],
  };
}

function averagePrice(): CalculatorContent {
  const ex1 = averageCost([
    { price: 50_000, qty: 10 },
    { price: 48_000, qty: 20 },
    { price: 52_000, qty: 5 },
  ])!;
  const ex2 = averageCost(
    [
      { price: 30_000, qty: 100 },
      { price: 27_000, qty: 50 },
    ],
    BROKER_FEE_EXAMPLE_PCT,
  )!;
  const ex3 = averageCost([
    { price: 180, qty: 3 },
    { price: 165, qty: 2 },
  ])!;
  return {
    intro: [
      "평단가(평균 매수 단가)는 여러 번 나눠 산 가격을 수량으로 가중평균한 값입니다. 단순히 가격을 더해 횟수로 나누면 틀립니다. 많이 산 가격일수록 평단에 더 크게 반영되기 때문입니다.",
      "매수한 가격과 수량을 줄마다 입력하면 평단가, 총 수량, 총 매수 금액과 수수료 포함 평단을 계산합니다. 원화 주식·코인뿐 아니라 달러로 산 미국주식도 같은 방식으로 쓸 수 있습니다.",
    ],
    formulas: [
      { label: "평단가", expr: "Σ(매수가 × 수량) ÷ Σ수량" },
      { label: "수수료 포함 평단", expr: "(Σ(매수가 × 수량) × (1 + 수수료율)) ÷ Σ수량" },
    ],
    examples: [
      {
        title: "예시 1. 세 번 나눠 산 주식",
        given: ["50,000원 × 10주", "48,000원 × 20주", "52,000원 × 5주"],
        steps: [`총 매수 금액 = ${won(ex1.totalAmount)} · 총 ${fmtNum(ex1.totalQty)}주`, `평단 = ${won(ex1.totalAmount)} ÷ ${fmtNum(ex1.totalQty)}주 = ${won(ex1.avgPrice)}`],
        result: `단순 평균(50,000원)이 아니라 많이 산 48,000원 쪽으로 기운 ${won(ex1.avgPrice)}이 평단입니다.`,
      },
      {
        title: `예시 2. 수수료 ${fmtNum(BROKER_FEE_EXAMPLE_PCT, 3)}% 포함`,
        given: ["30,000원 × 100주", "27,000원 × 50주", `수수료율 ${fmtNum(BROKER_FEE_EXAMPLE_PCT, 3)}% (예시)`],
        steps: [`평단 = ${won(ex2.avgPrice)}`, `수수료 ${won(ex2.fee)} 포함 평단 = ${fmtNum(ex2.avgPriceWithFee, 2)}원`],
        result: "온라인 매매 수수료는 작아서 평단 차이는 몇 원 수준입니다.",
      },
      {
        title: "예시 3. 달러로 산 미국주식",
        given: ["$180 × 3주", "$165 × 2주"],
        steps: [`평단 = ($540 + $330) ÷ 5주 = ${usd(ex3.avgPrice)}`],
        result: "달러 평단은 환율과 무관합니다. 원화 손익은 미국주식 손익 계산기에서 환율과 함께 확인하세요.",
      },
    ],
    faq: [
      {
        q: "평단가는 왜 단순 평균과 다른가요?",
        a: "평단가는 산 수량만큼 가중치를 줘서 평균을 냅니다. 10주를 1만원에, 90주를 2만원에 샀다면 단순 평균은 1만5천원이지만 실제 평단은 1만9천원입니다.",
      },
      {
        q: "일부를 팔면 평단가가 바뀌나요?",
        a: "국내 증권사 대부분은 이동평균법을 써서 일부를 팔아도 남은 주식의 평단은 그대로입니다. 판 수량만큼 줄인 뒤 남은 수량을 입력하면 됩니다.",
      },
      {
        q: "코인 거래소의 평단과 다르게 나와요.",
        a: "거래소마다 수수료 포함 여부, 입금(외부 전송) 수량 처리 방식이 다릅니다. 수수료율을 넣어 '수수료 포함 평단'과 비교해 보세요.",
      },
      {
        q: "물타기 계산기와 무엇이 다른가요?",
        a: "평단가 계산기는 이미 한 매수 기록을 정리하는 용도이고, 물타기 계산기는 기존 보유분에 추가 매수를 더했을 때와 목표 평단에 필요한 수량을 계산하는 용도입니다.",
      },
    ],
    disclaimer: [NO_ADVICE],
  };
}

function profitRate(): CalculatorContent {
  const ex1 = tradeProfit({ buyPrice: 50_000, sellPrice: 56_000, qty: 30, buyFeePct: BROKER_FEE_EXAMPLE_PCT, sellFeePct: BROKER_FEE_EXAMPLE_PCT, sellTaxPct: STOCK_SELL_TAX_EXAMPLE_PCT })!;
  const ex2 = tradeProfit({ buyPrice: 10_000, sellPrice: 10_020, qty: 100, buyFeePct: BROKER_FEE_EXAMPLE_PCT, sellFeePct: BROKER_FEE_EXAMPLE_PCT, sellTaxPct: STOCK_SELL_TAX_EXAMPLE_PCT })!;
  const ex3 = tradeProfit({ buyPrice: 3_000, sellPrice: 2_700, qty: 1000, buyFeePct: COIN_FEE_EXAMPLE_PCT, sellFeePct: COIN_FEE_EXAMPLE_PCT })!;
  return {
    intro: [
      "수익률은 '얼마나 올랐나'가 아니라 '수수료와 세금을 빼고 실제로 얼마가 남았나'로 봐야 정확합니다. 매수가·매도가·수량에 매매 수수료와 매도 시 세금(증권거래세)을 넣으면 손에 남는 수익금과 수익률을 계산합니다.",
      "수수료와 세금을 반영한 본전 매도가도 함께 보여 주므로, 조금 오른 가격에 팔았을 때 실제로는 손해인지 바로 확인할 수 있습니다.",
    ],
    formulas: [
      { label: "수익금", expr: "매도 금액 − 매도 수수료 − 매도 세금 − 매수 금액 − 매수 수수료" },
      { label: "수익률", expr: "수익금 ÷ (매수 금액 + 매수 수수료) × 100" },
      { label: "본전 매도가", expr: "매수가 × (1 + 매수 수수료율) ÷ (1 − 매도 수수료율 − 매도 세율)" },
    ],
    examples: [
      {
        title: "예시 1. 5만원에 30주 사서 5만6천원에 매도",
        given: ["매수 50,000원 · 매도 56,000원 · 30주", `수수료 ${fmtNum(BROKER_FEE_EXAMPLE_PCT, 3)}% · 매도 세율 ${fmtNum(STOCK_SELL_TAX_EXAMPLE_PCT, 2)}% (예시)`],
        steps: [`가격 변동 +${pct(ex1.pricePct)} · 비용 합계 ${won(ex1.totalCost)}`, `수익금 = ${signedWon(ex1.profit)}`],
        result: `실제 수익률은 +${pct(ex1.profitPct)}로 가격 변동률보다 조금 낮습니다.`,
      },
      {
        title: "예시 2. 0.2% 오른 가격에 팔면?",
        given: ["매수 10,000원 · 매도 10,020원 · 100주", "같은 수수료·세율"],
        steps: [`본전 매도가 = ${fmtNum(ex2.breakEvenPrice, 1)}원`, `수익금 = ${signedWon(ex2.profit)}`],
        result: `가격은 올랐지만 비용 때문에 수익률은 ${fmtPct(ex2.profitPct)}입니다.`,
      },
      {
        title: "예시 3. 코인 손실 거래",
        given: ["매수 3,000원 · 매도 2,700원 · 1,000개", `거래 수수료 ${fmtNum(COIN_FEE_EXAMPLE_PCT, 2)}% (예시)`],
        steps: [`수익금 = ${signedWon(ex3.profit)}`],
        result: `가격 −10%에 수수료가 더해져 수익률은 ${fmtPct(ex3.profitPct)}입니다.`,
      },
    ],
    faq: [
      {
        q: "증권거래세는 얼마인가요?",
        a: `국내 상장주식은 팔 때만 매도 금액에 증권거래세(코스피는 농어촌특별세 포함)가 붙습니다. 계산기의 기본값 ${fmtNum(STOCK_SELL_TAX_EXAMPLE_PCT, 2)}%는 ${TAX_BASIS}으로 알려진 코스피·코스닥 세율을 넣은 예시이며, 세율은 해마다 바뀌어 왔으니 거래 전 증권사 안내와 국세청 고시를 확인하세요. ETF 등은 세율이 다를 수 있습니다.`,
      },
      {
        q: "국내 주식 매매 차익에도 세금이 있나요?",
        a: "일반 개인 투자자의 국내 상장주식 매매 차익에는 원칙적으로 양도소득세가 없고, 대주주 요건에 해당하면 과세됩니다. 해외주식은 연 250만원 공제 후 22% 양도소득세가 있어 미국주식 손익 계산기에서 따로 추정합니다.",
      },
      {
        q: "코인 수익에도 세금이 있나요?",
        a: "가상자산 소득 과세는 2029-01-01 시행 예정입니다(2026-12-02 국회 본회의 통과 기준, 공포 여부 확인 필요). 이 계산기는 코인 세금을 계산하지 않으니 매도 세율을 0으로 두세요.",
      },
      {
        q: "수익률과 가격 변동률은 왜 다른가요?",
        a: "가격 변동률은 매도가 ÷ 매수가 − 1이고, 수익률은 수수료와 세금을 뺀 실제 수익금을 매수 비용으로 나눈 값입니다. 자주 사고팔수록 둘의 차이가 커집니다.",
      },
    ],
    disclaimer: [NO_ADVICE, "세율·수수료 기본값은 예시이며 실제 비용은 증권사·거래소와 상품에 따라 다릅니다."],
  };
}

function usStockProfit(): CalculatorContent {
  const ex1 = usStockTrade({ buyPrice: 150, sellPrice: 180, qty: 50, buyFx: 1_350, sellFx: 1_450, feePct: US_FEE_EXAMPLE_PCT })!;
  const ex2 = usStockTrade({ buyPrice: 200, sellPrice: 200, qty: 20, buyFx: 1_450, sellFx: 1_350, feePct: US_FEE_EXAMPLE_PCT })!;
  const ex3 = usStockTrade({ buyPrice: 100, sellPrice: 140, qty: 300, buyFx: 1_400, sellFx: 1_400, feePct: US_FEE_EXAMPLE_PCT })!;
  return {
    intro: [
      "미국주식은 주가와 환율이 함께 움직여 달러 수익률과 원화 수익률이 다릅니다. 매수·매도 가격(달러)과 그때의 원/달러 환율을 넣으면 원화 손익을 주가 효과와 환율 효과로 나눠 보여 줍니다.",
      `해외주식 매매 차익은 1년 동안의 손익을 합쳐 기본공제 ${manWon(US_CGT_DEDUCTION)}을 뺀 금액에 ${US_CGT_PCT}%(양도소득세 20% + 지방소득세 2%)가 과세됩니다(${TAX_BASIS}). 이 계산기는 그 세금을 단순 추정합니다.`,
    ],
    formulas: [
      { label: "원화 매수 비용", expr: "매수가 × 수량 × (1 + 수수료율) × 매수 환율" },
      { label: "원화 매도 대금", expr: "매도가 × 수량 × (1 − 수수료율) × 매도 환율" },
      { label: "주가 효과", expr: "달러 손익 × 매수 환율" },
      { label: "환율 효과", expr: "달러 매도 대금 × (매도 환율 − 매수 환율)" },
      { label: "양도소득세(추정)", expr: `max(0, 연간 원화 양도차익 − ${fmtNum(US_CGT_DEDUCTION)}원) × ${US_CGT_PCT}%` },
    ],
    examples: [
      {
        title: "예시 1. 주가도 오르고 환율도 오른 경우",
        given: ["$150 → $180, 50주", "환율 1,350원 → 1,450원", `수수료 ${fmtNum(US_FEE_EXAMPLE_PCT, 2)}% (예시)`],
        steps: [
          `달러 손익 ${usd(ex1.usdProfit)} (${fmtPct(ex1.usdProfitPct)})`,
          `원화 손익 ${signedWon(ex1.krwProfit)} = 주가 효과 ${signedWon(ex1.priceEffectKrw)} + 환율 효과 ${signedWon(ex1.fxEffectKrw)}`,
          `양도소득세 추정 ${won(ex1.taxEstimate)} (과세 대상 ${won(ex1.taxableGain)})`,
        ],
        result: `세후 원화 손익 추정 ${signedWon(ex1.netAfterTaxKrw)} · 원화 수익률 ${fmtPct(ex1.krwProfitPct)}`,
      },
      {
        title: "예시 2. 주가는 그대로, 환율만 내린 경우",
        given: ["$200 → $200, 20주", "환율 1,450원 → 1,350원"],
        steps: [`달러 손익 ${usd(ex2.usdProfit)} (수수료만큼 손실)`, `원화 손익 ${signedWon(ex2.krwProfit)} · 환율 효과 ${signedWon(ex2.fxEffectKrw)}`],
        result: "주가가 제자리여도 환율이 내리면 원화로는 손실이 납니다.",
      },
      {
        title: "예시 3. 공제 250만원을 넘는 수익",
        given: ["$100 → $140, 300주", "환율 1,400원 고정"],
        steps: [`원화 양도차익 ${won(ex3.krwProfit)} − 공제 ${won(US_CGT_DEDUCTION)} = ${won(ex3.taxableGain)}`, `× ${US_CGT_PCT}% = 세금 추정 ${won(ex3.taxEstimate)}`],
        result: `세후 원화 손익 추정 ${signedWon(ex3.netAfterTaxKrw)}`,
      },
    ],
    faq: [
      {
        q: "해외주식 양도소득세는 언제, 어떻게 내나요?",
        a: `1월 1일~12월 31일에 판 해외주식의 손익을 모두 합쳐 기본공제 ${manWon(US_CGT_DEDUCTION)}을 뺀 금액에 ${US_CGT_PCT}%를 다음 해 5월에 신고·납부합니다(${TAX_BASIS}). 증권사 신고 대행 서비스를 쓰는 경우가 많습니다. 세법은 바뀔 수 있으니 국세청 안내를 확인하세요.`,
      },
      {
        q: "손실 난 종목도 합산되나요?",
        a: "같은 해에 실현한 해외주식 손실은 이익과 합산(손익 통산)됩니다. '올해 다른 해외주식 손익' 칸에 이미 실현한 손익을 넣으면 합산 기준으로 세금을 추정합니다.",
      },
      {
        q: "실제 신고 금액과 왜 다를 수 있나요?",
        a: "실제 양도차익은 매수·매도 결제일의 기준환율로 계산하고, 필요경비 인정 범위와 증권사 환전 수수료 처리도 다릅니다. 이 계산기는 입력한 환율로 단순 추정한 값입니다.",
      },
      {
        q: "환차익만 있어도 세금이 붙나요?",
        a: "해외주식 양도차익은 원화로 환산해 계산하므로 주가가 그대로여도 환율이 올라 생긴 차익은 양도차익에 포함됩니다. 반대로 환율 하락으로 생긴 손실도 반영됩니다.",
      },
      {
        q: "배당금 세금도 계산되나요?",
        a: "아니요. 미국주식 배당은 현지에서 15%가 원천징수되며 배당금 계산기에서 세율을 바꿔 계산할 수 있습니다.",
      },
    ],
    disclaimer: [NO_ADVICE, `양도소득세는 ${TAX_BASIS} 세율·공제로 단순 추정한 값이며 실제 신고액과 다를 수 있습니다. 국세청 안내를 확인하세요.`],
  };
}

function compoundInterest(): CalculatorContent {
  const ex1 = compoundGrowth({ principal: 10_000_000, monthly: 0, annualPct: 5, years: 10, compounding: "yearly" })!;
  const ex2 = compoundGrowth({ principal: 0, monthly: 500_000, annualPct: 6, years: 20, compounding: "monthly" })!;
  const d = doublingYears(8)!;
  return {
    intro: [
      "복리는 이자에 다시 이자가 붙는 구조입니다. 기간이 길수록 원금보다 이자가 더 빠르게 불어나는 '눈덩이 효과'가 생깁니다.",
      "원금, 매달 추가하는 적립액, 연 수익률(이율), 기간과 복리 주기(연·분기·월·일)를 넣으면 연도별 납입 원금과 평가액, 이자를 표와 그래프로 보여 주고 같은 조건의 단리 결과와 비교합니다.",
    ],
    formulas: [
      { label: "월 환산 이율", expr: "(1 + 연 이율 ÷ 복리 횟수)^(복리 횟수 ÷ 12) − 1" },
      { label: "매달 평가액", expr: "전월 평가액 × (1 + 월 환산 이율) + 월 적립액", note: "적립액은 매달 말에 넣는다고 가정합니다." },
      { label: "72의 법칙", expr: "원금이 두 배가 되는 기간 ≈ 72 ÷ 연 수익률(%)" },
    ],
    examples: [
      {
        title: "예시 1. 1,000만원을 연 5% 연복리로 10년",
        given: ["원금 1,000만원 · 월 적립 0원", "연 5% · 연복리 · 10년"],
        steps: [`10년 뒤 ${won(ex1.value)} (이자 ${won(ex1.gain)})`, `같은 조건 단리 ${won(ex1.simpleValue)}`],
        result: `복리와 단리의 차이는 ${won(ex1.value - ex1.simpleValue)}입니다.`,
      },
      {
        title: "예시 2. 매달 50만원, 연 6% 월복리로 20년",
        given: ["원금 0원 · 월 적립 50만원", "연 6% · 월복리 · 20년"],
        steps: [`납입 원금 ${manWon(ex2.contributed)}`, `20년 뒤 평가액 ${manWon(ex2.value)}`],
        result: `이자가 ${manWon(ex2.gain)}으로 납입 원금의 ${fmtNum(ex2.gainPct, 1)}%입니다.`,
      },
      {
        title: "예시 3. 72의 법칙",
        given: ["연 8%"],
        steps: [`72 ÷ 8 = ${fmtNum(d.rule72, 1)}년`, `정확한 값 ln2 ÷ ln(1.08) = ${fmtNum(d.exact, 2)}년`],
        result: "연 8%가 유지된다고 가정하면 약 9년마다 두 배가 됩니다.",
      },
    ],
    faq: [
      {
        q: "월복리와 연복리는 얼마나 차이 나나요?",
        a: "같은 연 이율이라면 복리 횟수가 많을수록 조금 더 커집니다. 연 5%면 월복리의 실효 수익률은 약 5.12%입니다. 기간이 길수록 차이가 벌어집니다.",
      },
      {
        q: "적금 이자도 이 계산기로 계산되나요?",
        a: "은행 정기적금은 대부분 단리이고 이자에 15.4% 이자소득세가 붙습니다. 이 계산기는 세전 복리 결과이므로 적금 만기 금액과 다를 수 있습니다.",
      },
      {
        q: "주식이나 ETF 수익률을 넣어도 되나요?",
        a: "넣을 수는 있지만 주식·ETF 수익률은 해마다 달라 매년 같은 수익률을 가정한 결과는 실제와 다릅니다. 가정 수익률을 바꿔 가며 범위로 보세요. 적립식 투자 계산기도 함께 참고하세요.",
      },
      {
        q: "수익률을 음수로 넣을 수 있나요?",
        a: "네. 연 −5%처럼 넣으면 손실이 복리로 쌓이는 경우를 계산합니다.",
      },
    ],
    disclaimer: [NO_ADVICE, "가정한 수익률이 매년 유지된다고 계산한 결과이며 미래 수익을 보장하지 않습니다. 세금·수수료는 반영하지 않았습니다."],
  };
}

function dca(): CalculatorContent {
  const ex1 = dcaGrowth({ monthly: 300_000, annualPct: 7, years: 10 })!;
  const target = monthlyForTarget({ target: 100_000_000, annualPct: 6, years: 10 })!;
  const ex3a = dcaGrowth({ monthly: 500_000, annualPct: 5, years: 15 })!;
  const ex3b = dcaGrowth({ monthly: 500_000, annualPct: 8, years: 15 })!;
  return {
    intro: [
      "적립식 투자(DCA, 정액 분할 매수)는 가격과 상관없이 매달 같은 금액을 꾸준히 투자하는 방법입니다. 매수 시점을 고르지 않아도 되고, 가격이 낮을 때 더 많은 수량을 사게 됩니다.",
      "월 투자금과 기간, 가정 연 수익률로 미래 평가액을 계산하고, 목표 금액을 정하면 매달 얼마씩 모아야 하는지 거꾸로 계산합니다.",
    ],
    formulas: [
      { label: "월 환산 수익률", expr: "(1 + 연 수익률)^(1/12) − 1" },
      { label: "미래 평가액", expr: "월 투자금 × ((1 + 월 수익률)^개월 수 − 1) ÷ 월 수익률" },
      { label: "목표에 필요한 월 투자금", expr: "목표 금액 × 월 수익률 ÷ ((1 + 월 수익률)^개월 수 − 1)" },
    ],
    examples: [
      {
        title: "예시 1. 매달 30만원, 연 7% 가정, 10년",
        given: ["월 30만원 · 120개월", "연 7% 가정"],
        steps: [`납입 ${manWon(ex1.contributed)} → 평가액 ${manWon(ex1.value)}`],
        result: `수익 ${manWon(ex1.gain)} (납입 원금 대비 ${fmtNum(ex1.gainPct, 1)}%)`,
      },
      {
        title: "예시 2. 10년 뒤 1억원 만들기",
        given: ["목표 1억원 · 10년", "연 6% 가정"],
        steps: [`필요 월 투자금 ≈ ${won(Math.ceil(target / 1000) * 1000)}`],
        result: `수익률 0%라면 매달 ${won(100_000_000 / 120)}이 필요합니다.`,
      },
      {
        title: "예시 3. 가정 수익률에 따른 차이",
        given: ["월 50만원 · 15년"],
        steps: [`연 5% 가정: ${manWon(ex3a.value)}`, `연 8% 가정: ${manWon(ex3b.value)}`],
        result: `가정 수익률 3%p 차이가 15년 뒤 ${manWon(ex3b.value - ex3a.value)} 차이로 커집니다.`,
      },
    ],
    faq: [
      {
        q: "적립식 투자는 손실이 나지 않나요?",
        a: "아닙니다. 적립식은 매수 시점을 분산할 뿐 손실을 막아 주지 않습니다. 투자 기간 중 가격이 크게 내리면 평가액이 납입 원금보다 작을 수 있습니다.",
      },
      {
        q: "가정 수익률은 얼마로 넣어야 하나요?",
        a: "정답은 없습니다. 예금 금리 수준, 보수적인 값, 낙관적인 값처럼 여러 수익률로 바꿔 보며 범위를 확인하는 용도로 쓰세요. 과거 수익률이 미래에도 반복되지 않습니다.",
      },
      {
        q: "복리 계산기와 무엇이 다른가요?",
        a: "적립식 계산기는 주식·ETF처럼 연 수익률(연환산)을 가정하고 목표 금액 역산을 제공합니다. 복리 계산기는 예금·적금처럼 명목 이율과 복리 주기를 고를 수 있습니다.",
      },
      {
        q: "세금과 수수료는 반영되나요?",
        a: "반영하지 않았습니다. 펀드·ETF 보수, 매매 수수료, 배당소득세 등을 빼면 실제 금액은 더 작아집니다.",
      },
    ],
    disclaimer: [NO_ADVICE, "가정 수익률이 매년 일정하다고 계산한 결과이며 미래 수익을 보장하지 않습니다."],
  };
}

function dividend(): CalculatorContent {
  const ex1 = dividendIncome({ mode: "amount", investment: 50_000_000, yieldPct: 4, frequency: "quarterly" })!;
  const ex2 = dividendIncome({ mode: "shares", shares: 300, dps: 3_600, price: 60_000, frequency: "yearly" })!;
  const need = investmentForMonthlyDividend({ monthlyNet: 1_000_000, yieldPct: 5 })!;
  return {
    intro: [
      "배당금 계산기는 투자금과 배당수익률, 또는 보유 주식 수와 주당 배당금으로 1년 동안 받을 배당금을 계산합니다. 배당 주기(연·반기·분기·월)를 고르면 한 번에 들어오는 금액과 월평균 금액도 보여 줍니다.",
      `국내에서 받는 배당은 배당소득세 ${fmtNum(DIVIDEND_TAX_PCT, 1)}%(소득세 14% + 지방소득세 1.4%)가 원천징수되고 나머지가 입금됩니다(${TAX_BASIS}). 월 N만원 배당을 받으려면 투자금이 얼마 필요한지도 거꾸로 계산합니다.`,
    ],
    formulas: [
      { label: "연 세전 배당금", expr: "투자금 × 배당수익률  또는  주식 수 × 주당 배당금" },
      { label: "세후 배당금", expr: `연 세전 배당금 × (1 − ${fmtNum(DIVIDEND_TAX_PCT, 1)}%)` },
      { label: "월 목표에 필요한 투자금", expr: "세후 월 배당 × 12 ÷ (배당수익률 × (1 − 세율))" },
    ],
    examples: [
      {
        title: "예시 1. 5,000만원, 배당수익률 4%, 분기 배당",
        given: ["투자금 5,000만원 · 연 4%", "분기 배당 · 세율 15.4%"],
        steps: [`연 세전 ${won(ex1.grossYear)} → 세금 ${won(ex1.taxYear)}`, `연 세후 ${won(ex1.netYear)} · 분기마다 ${won(ex1.netPerPayout)}`],
        result: `월평균 세후 배당은 ${won(ex1.netMonthly)}입니다.`,
      },
      {
        title: "예시 2. 300주 보유, 주당 배당금 3,600원",
        given: ["300주 · 주당 3,600원 · 주가 60,000원", "연 1회 배당"],
        steps: [`세전 ${won(ex2.grossYear)} (배당수익률 ${fmtNum(ex2.yieldPct ?? 0, 2)}%)`, `세후 ${won(ex2.netYear)}`],
        result: `월로 나누면 세후 ${won(ex2.netMonthly)}입니다.`,
      },
      {
        title: "예시 3. 세후 월 100만원 배당을 받으려면",
        given: ["목표: 세후 월 100만원", "배당수익률 5% 가정 · 세율 15.4%"],
        steps: [`필요 투자금 = 1,200만원 ÷ (5% × 84.6%) ≈ ${manWon(need)}`],
        result: `연 세전 배당이 ${manWon(need * 0.05)}으로 금융소득종합과세 기준(연 2,000만원)을 넘을 수 있습니다.`,
      },
    ],
    faq: [
      {
        q: "배당소득세 15.4%는 어떻게 떼나요?",
        a: `배당금이 지급될 때 증권사(지급 기관)가 소득세 14%와 지방소득세 1.4%를 미리 떼고(원천징수) 나머지를 입금합니다(${TAX_BASIS}). 연금저축·ISA 등 절세 계좌에서는 과세 방식이 다릅니다. 국세청 안내를 확인하세요.`,
      },
      {
        q: "금융소득종합과세는 언제 해당되나요?",
        a: `이자와 배당을 합친 금융소득이 한 해 ${manWon(FINANCIAL_INCOME_THRESHOLD)}을 넘으면 넘는 부분은 다른 소득과 합산해 종합소득세율로 과세됩니다(${TAX_BASIS}). 계산기는 이 배당만으로 2,000만원을 넘는지 표시하며, 예금 이자 등 다른 금융소득은 직접 더해 보셔야 합니다. 2026년부터 일정 요건을 갖춘 고배당 기업 배당에 분리과세를 고를 수 있는 제도도 생겼으니 해당 여부는 국세청 확인이 필요합니다.`,
      },
      {
        q: "미국주식 배당의 세금은요?",
        a: "미국 주식·ETF 배당은 미국에서 15%가 원천징수됩니다. 세율 칸을 15로 바꿔 계산하세요. 금융소득종합과세 대상 여부를 판단할 때는 해외 배당도 포함됩니다.",
      },
      {
        q: "월배당 ETF는 매달 같은 금액을 주나요?",
        a: "아닙니다. 분배금은 기초자산의 배당·이자 수입과 운용사 결정에 따라 매달 달라질 수 있고, 줄거나 중단될 수도 있습니다. 계산 결과는 입력한 배당수익률이 1년 내내 유지된다는 가정입니다.",
      },
      {
        q: "배당수익률은 어디서 보나요?",
        a: "배당수익률 = 주당 배당금 ÷ 주가입니다. 과거 1년 배당 기준이 대부분이라 앞으로 받을 배당과 다를 수 있습니다.",
      },
    ],
    disclaimer: [
      NO_ADVICE,
      `세율·과세 기준은 ${TAX_BASIS}이며 개인 상황과 계좌 종류에 따라 달라질 수 있습니다. 국세청 안내를 확인하세요.`,
      "배당금은 회사·운용사 결정에 따라 줄거나 중단될 수 있습니다.",
    ],
  };
}

function tradingFee(): CalculatorContent {
  const ex1 = tradingFees({ buyAmount: 10_000_000, sellAmount: 10_500_000, feePct: BROKER_FEE_EXAMPLE_PCT, sellTaxPct: STOCK_SELL_TAX_EXAMPLE_PCT })!;
  const ex2 = tradingFees({ buyAmount: 5_000_000, feePct: COIN_FEE_EXAMPLE_PCT })!;
  const ex3 = tradingFees({ buyAmount: 3_000_000, feePct: BROKER_FEE_EXAMPLE_PCT, sellTaxPct: STOCK_SELL_TAX_EXAMPLE_PCT })!;
  return {
    intro: [
      "주식은 살 때와 팔 때 증권사 매매 수수료가, 팔 때는 증권거래세가 붙습니다. 코인은 거래소 수수료가 매수·매도 양쪽에 붙습니다. 한 번은 작아 보여도 자주 사고팔면 비용이 크게 쌓입니다.",
      "매수·매도 금액과 수수료율, 매도 세율을 넣으면 한 번 거래의 비용과 왕복 비용률, 같은 금액으로 한 달에 여러 번 거래할 때의 연간 비용을 계산합니다. 기본값은 모두 예시이므로 본인 증권사·거래소의 실제 요율로 바꿔 쓰세요.",
    ],
    formulas: [
      { label: "매수 수수료", expr: "매수 금액 × 수수료율" },
      { label: "매도 비용", expr: "매도 금액 × (수수료율 + 매도 세율)" },
      { label: "왕복 비용률", expr: "수수료율 × 2 + 매도 세율 (매도 금액 = 매수 금액일 때)" },
    ],
    examples: [
      {
        title: "예시 1. 주식 1,000만원 매수, 1,050만원 매도",
        given: [`수수료 ${fmtNum(BROKER_FEE_EXAMPLE_PCT, 3)}% · 매도 세율 ${fmtNum(STOCK_SELL_TAX_EXAMPLE_PCT, 2)}% (예시)`],
        steps: [`매수 수수료 ${won(ex1.buyFee)} · 매도 수수료 ${won(ex1.sellFee)}`, `증권거래세 ${won(ex1.sellTax)}`],
        result: `총 비용 ${won(ex1.total)} — 대부분이 거래세입니다.`,
      },
      {
        title: "예시 2. 코인 500만원 왕복",
        given: [`거래 수수료 ${fmtNum(COIN_FEE_EXAMPLE_PCT, 2)}% (예시)`],
        steps: [`매수 ${won(ex2.buyFee)} + 매도 ${won(ex2.sellFee)}`],
        result: `왕복 비용 ${won(ex2.total)} (${fmtNum(ex2.roundTripPct, 2)}%)`,
      },
      {
        title: "예시 3. 300만원으로 한 달 20번 왕복하면",
        given: ["주식 · 같은 수수료·세율 · 매도 = 매수 금액"],
        steps: [`1회 왕복 ${won(ex3.total)} × 20회 × 12개월`],
        result: `1년 비용 ${won(ex3.total * 20 * 12)} — 투자금 300만원보다 큽니다.`,
      },
    ],
    faq: [
      {
        q: "증권거래세는 얼마인가요?",
        a: `국내 상장주식을 팔 때 매도 금액에 붙습니다. 기본값 ${fmtNum(STOCK_SELL_TAX_EXAMPLE_PCT, 2)}%는 ${TAX_BASIS}으로 알려진 코스피(증권거래세+농어촌특별세)·코스닥 세율을 넣은 예시입니다. 세율은 연도별로 바뀌어 왔고 ETF·ETN 등은 다르니 거래 전 증권사 안내와 국세청 고시를 확인하세요.`,
      },
      {
        q: "증권사 수수료 0.015%는 정해진 값인가요?",
        a: "아닙니다. 증권사·계좌 유형·이벤트에 따라 다르고, 유관기관 제비용이 별도로 붙기도 합니다. 예시 값이므로 본인 증권사의 요율을 넣으세요.",
      },
      {
        q: "코인 수수료는 얼마인가요?",
        a: `거래소와 마켓, 이벤트에 따라 다릅니다. 기본값 ${fmtNum(COIN_FEE_EXAMPLE_PCT, 2)}%는 예시이며, 사용하는 거래소의 수수료 안내를 확인해 바꿔 넣으세요. 코인 매매에는 증권거래세가 없으므로 매도 세율을 0으로 둡니다.`,
      },
      {
        q: "해외주식 수수료는요?",
        a: "해외주식은 매매 수수료와 함께 환전 비용(환율 스프레드)이 듭니다. 미국주식 손익 계산기에서 수수료와 환율을 함께 계산할 수 있습니다.",
      },
    ],
    disclaimer: [NO_ADVICE, "수수료·세율 기본값은 예시이며 실제 요율은 증권사·거래소 안내와 국세청 고시를 확인하세요."],
  };
}

function lossRecovery(): CalculatorContent {
  const r30 = recoveryNeededPct(30)!;
  const r50 = recoveryNeededPct(50)!;
  const y = yearsToRecover(40, 8)!;
  const table = RECOVERY_TABLE_LOSSES.map((l) => `−${l}% → +${fmtNum(recoveryNeededPct(l)!, 1)}%`);
  return {
    intro: [
      "손실과 회복은 대칭이 아닙니다. 100만원이 −50% 손실로 50만원이 되면, 다시 100만원이 되려면 +50%가 아니라 +100%가 필요합니다. 손실이 클수록 회복에 필요한 수익률은 빠르게 커집니다.",
      "손실률(또는 매입가와 현재가)을 넣으면 원금 회복에 필요한 수익률과, 연 수익률을 가정했을 때 회복까지 걸리는 기간을 계산합니다. 손실률별 표도 함께 확인하세요.",
    ],
    formulas: [
      { label: "회복에 필요한 수익률", expr: "1 ÷ (1 − 손실률) − 1" },
      { label: "회복 기간(가정)", expr: "ln(1 + 필요 수익률) ÷ ln(1 + 연 수익률)" },
    ],
    examples: [
      {
        title: "예시 1. −30% 손실",
        given: ["1,000만원 → 700만원"],
        steps: [`필요 수익률 = 1 ÷ 0.7 − 1 = +${pct(r30)}`],
        result: `700만원이 300만원 늘어야 하므로 +${pct(r30)}가 필요합니다.`,
      },
      {
        title: "예시 2. −50% 손실",
        given: ["1,000만원 → 500만원"],
        steps: [`필요 수익률 = 1 ÷ 0.5 − 1 = +${pct(r50)}`],
        result: "반토막 난 자산은 두 배가 되어야 원금입니다.",
      },
      {
        title: "예시 3. −40%를 연 8% 가정으로 회복하면",
        given: ["손실 −40% · 연 8% 가정"],
        steps: [`필요 수익률 +${pct(recoveryNeededPct(40)!)}`, `기간 = ln(1.6667) ÷ ln(1.08) ≈ ${fmtNum(y, 1)}년`],
        result: "가정 수익률이 매년 유지된다는 전제의 단순 계산입니다.",
      },
    ],
    faq: [
      {
        q: "왜 −50% 손실에 +100%가 필요한가요?",
        a: "수익률은 줄어든 금액을 기준으로 계산되기 때문입니다. 50만원에서 100만원이 되려면 50만원이 늘어야 하고, 이는 50만원의 100%입니다.",
      },
      {
        q: "손실률별 필요한 수익률을 한눈에 보고 싶어요.",
        a: table.join(", "),
      },
      {
        q: "물타기를 하면 필요한 수익률이 줄어드나요?",
        a: "평단이 낮아져 본전까지 필요한 상승률은 줄지만, 투자 금액이 늘어 같은 하락에서 잃는 금액도 커집니다. 물타기 계산기에서 추가 매수 전후를 비교해 보세요.",
      },
      {
        q: "수수료와 세금도 반영되나요?",
        a: "반영하지 않은 순수 수익률 계산입니다. 실제로는 매매 비용만큼 조금 더 오른 가격이 필요합니다.",
      },
    ],
    disclaimer: [NO_ADVICE, "회복 기간은 가정 수익률이 매년 유지된다는 전제의 단순 계산이며 실제 회복을 보장하지 않습니다."],
  };
}

function leverage(): CalculatorContent {
  const ex1 = leverageLiquidation({ entry: 100_000_000, leverage: 10, side: "long", margin: 1_000_000, mmrPct: 0.5 })!;
  const ex2 = leverageLiquidation({ entry: 3_000_000, leverage: 20, side: "short", margin: 500_000, mmrPct: 0.5 })!;
  const ex3 = leverageLiquidation({ entry: 100_000_000, leverage: 50, side: "long", margin: 1_000_000, mmrPct: 0.5 })!;
  return {
    intro: [
      "레버리지는 증거금의 몇 배 규모로 포지션을 잡는 거래입니다. 가격이 불리하게 움직여 손실이 증거금에 가까워지면 포지션이 강제로 정리(청산)되고 증거금 대부분 또는 전부를 잃습니다.",
      "진입가, 배율, 롱·숏 방향, 증거금, 유지증거금률을 넣으면 격리 마진 기준 대략적 청산가와 진입가에서 청산가까지의 거리를 계산합니다. 실제 청산가는 거래 플랫폼마다 계산 방식이 달라 이 값과 다릅니다.",
    ],
    formulas: [
      { label: "롱 대략적 청산가", expr: "진입가 × (1 − 1 ÷ 배율 + 유지증거금률)" },
      { label: "숏 대략적 청산가", expr: "진입가 × (1 + 1 ÷ 배율 − 유지증거금률)" },
      { label: "증거금 손익률", expr: "가격 변동률 × 배율 (롱 기준, 숏은 부호 반대)" },
    ],
    examples: [
      {
        title: "예시 1. 10배 롱",
        given: ["진입가 1억원 · 증거금 100만원 · 10배", "유지증거금률 0.5% (예시)"],
        steps: [`포지션 규모 ${won(ex1.positionSize)}`, `대략적 청산가 ${won(ex1.liquidationPrice)}`],
        result: `가격이 약 ${pct(ex1.distancePct, 1)} 내리면 청산될 수 있습니다.`,
      },
      {
        title: "예시 2. 20배 숏",
        given: ["진입가 300만원 · 증거금 50만원 · 20배"],
        steps: [`대략적 청산가 ${won(ex2.liquidationPrice)}`],
        result: `가격이 약 ${pct(ex2.distancePct, 1)}만 올라도 청산될 수 있습니다.`,
      },
      {
        title: "예시 3. 50배 롱",
        given: ["진입가 1억원 · 50배"],
        steps: [`대략적 청산가 ${won(ex3.liquidationPrice)}`],
        result: `하루 변동폭보다 작은 약 ${pct(ex3.distancePct, 1)} 하락에도 증거금을 잃을 수 있습니다.`,
      },
    ],
    faq: [
      {
        q: "계산된 청산가와 실제 청산가가 왜 다른가요?",
        a: "실제 청산은 거래 플랫폼이 정한 표시 가격(마크 가격), 포지션 규모별 유지증거금 구간, 수수료와 펀딩비, 교차·격리 마진 여부에 따라 결정됩니다. 이 계산기는 단순화한 식으로 구한 대략적 추정치입니다.",
      },
      {
        q: "배율을 낮추면 안전한가요?",
        a: "배율이 낮을수록 청산가까지 거리가 멀어지지만 손실 위험이 사라지지는 않습니다. 레버리지 거래는 원금 전액을 잃을 수 있는 고위험 거래입니다.",
      },
      {
        q: "국내에서 코인 선물 거래가 가능한가요?",
        a: "국내 원화마켓 거래소는 코인 선물·레버리지 거래를 제공하지 않습니다. 해외 미신고 사업자 이용은 법적 보호를 받기 어렵고 위험이 큽니다. 이 계산기는 개념 이해를 위한 것이며 특정 플랫폼 이용을 안내하지 않습니다.",
      },
      {
        q: "유지증거금률은 얼마로 넣나요?",
        a: "플랫폼과 종목, 포지션 규모에 따라 다릅니다. 기본값 0.5%는 예시입니다.",
      },
    ],
    disclaimer: [
      "레버리지 거래는 원금 전액 손실 위험이 매우 큰 거래입니다. 이 계산기는 위험을 이해하기 위한 참고용이며 레버리지 거래를 권유하지 않습니다.",
      "청산가는 단순화한 식으로 계산한 추정치이며 실제 청산 가격과 다릅니다.",
    ],
  };
}

const BUILDERS: Record<CalculatorSlug, () => CalculatorContent> = {
  "averaging-down": averagingDown,
  "average-price": averagePrice,
  "profit-rate": profitRate,
  "us-stock-profit": usStockProfit,
  "compound-interest": compoundInterest,
  dca,
  dividend,
  "trading-fee": tradingFee,
  "loss-recovery": lossRecovery,
  "leverage-liquidation": leverage,
};

export function buildCalculatorContent(slug: CalculatorSlug): CalculatorContent {
  return BUILDERS[slug]();
}

/** Loss → needed gain table rows for the 손실 복구 page (server-rendered). */
export function recoveryTable(annualPct = 7): Array<{ loss: number; need: number; years: number | null }> {
  return RECOVERY_TABLE_LOSSES.map((loss) => ({ loss, need: recoveryNeededPct(loss)!, years: yearsToRecover(loss, annualPct) }));
}

/** Hub FAQ. */
export const HUB_FAQ: FaqItem[] = [
  {
    q: "계산기에 입력한 숫자는 저장되나요?",
    a: "서버로 보내거나 저장하지 않습니다. 모든 계산은 브라우저 안에서 이루어지고, 입력값은 주소(URL) 뒤에만 붙어 '공유' 버튼으로 같은 계산을 다른 사람에게 보낼 수 있습니다.",
  },
  {
    q: "계산 결과를 믿고 투자해도 되나요?",
    a: "계산기는 입력값을 공식대로 계산한 참고용 도구입니다. 수익률·세율 기본값과 가정은 예시이며, 특정 자산의 매수·매도를 권유하거나 수익을 보장하지 않습니다.",
  },
  {
    q: "세율은 언제 기준인가요?",
    a: `배당소득세 ${fmtNum(DIVIDEND_TAX_PCT, 1)}%, 해외주식 양도소득세 ${US_CGT_PCT}%(기본공제 ${manWon(US_CGT_DEDUCTION)}), 금융소득종합과세 기준 ${manWon(FINANCIAL_INCOME_THRESHOLD)}은 ${TAX_BASIS}입니다. 세법은 바뀔 수 있으니 신고 전 국세청 안내를 확인하세요.`,
  },
  {
    q: "현재 시세가 들어간 계산기는 어디 있나요?",
    a: "환전 계산기는 환율 페이지, 금 계산기는 금시세 페이지, 김프 계산기와 코인 평가손익 계산기는 비트코인 페이지에 있으며 그 시점의 시세로 미리 채워져 있습니다.",
  },
];
