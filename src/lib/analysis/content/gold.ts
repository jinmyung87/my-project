/**
 * Content builder for /gold. Pure functions of the data passed in (no fetching, no clock).
 * Every sentence uses live numbers and has explicit branches for 상승 / 하락 / 보합.
 * Retail (살 때·팔 때) figures are estimates from the data layer and are always labelled 추정.
 */
import { GOLD_PURITIES, goldEstimate, type GoldPurity } from "@/components/tools/calc";
import { DON_GRAMS, GOLD_RETAIL, TROY_OZ_GRAMS } from "../../data/universe";
import { fmtKrw, fmtKstDate, fmtNum, fmtPct, fmtUsd, isNum } from "../../format";
import type { GoldData, Point, Quote } from "../../types";
import type { FaqItem, Impact, Insight, PageContent } from "../contracts";
import { decomposeKrwChange, describeCorrelation, describeKrwChange, returnCorrelation, type KrwChangeDecomposition } from "../drivers";
import { changeOverDays } from "../series";
import { computeSignal, type TrendSignal } from "../signal";
import { computeRangeMeter, dirOf, moveNoun, moveSentence, periodChanges, valueBefore, type PeriodChanges, type RangeMeter } from "./fx";

/* ───────────────────────────── helpers ───────────────────────────── */

/** 원 단위 반올림: 612,345원 */
function won(n: number): string {
  return `${fmtNum(Math.round(n))}원`;
}

/** 추정 범위는 천원 단위로 반올림해 과도한 정밀도를 피한다: 612,000원 */
function wonK(n: number): string {
  return `${fmtNum(Math.round(n / 1000) * 1000)}원`;
}

function rangeK(low: number, high: number): string {
  return `${wonK(low)}~${wonK(high)}`;
}

function signedWon(n: number): string {
  const v = Math.round(n);
  return `${v > 0 ? "+" : v < 0 ? "-" : ""}${fmtNum(Math.abs(v))}원`;
}

/** Keep daily points for the last `keepDays` and every `step`-th point before that (smaller client payload). */
export function thinHistory(points: Point[], keepDays = 730, step = 3): Point[] {
  if (points.length < 2) return points;
  const from = points[points.length - 1][0] - keepDays * 86400;
  const out: Point[] = [];
  let i = 0;
  for (const p of points) {
    if (p[0] >= from || i % step === 0) out.push(p);
    i++;
  }
  return out;
}

/* ───────────────────────────── inputs / view ───────────────────────────── */

export interface GoldContentInput {
  gold: GoldData;
  /** 달러인덱스 (FxData.dxy) */
  dxy?: Quote | null;
  /** 미 국채 10년물 금리 (FxData.us10y) */
  us10y?: Quote | null;
  /** VIX (StockData.macro.vix) */
  vix?: Quote | null;
  /** ~10 years of international gold USD/oz daily closes (getLongHistory('gold')) */
  long?: Point[] | null;
}

export interface GoldDecomposition extends KrwChangeDecomposition {
  /** 1돈 가격 변동 (KRW) */
  totalKrw: number;
  /** 국제 금값 효과 (KRW per 돈) */
  assetKrw: number;
  /** 환율 효과 (KRW per 돈) */
  fxKrw: number;
  /** 교차효과 (KRW per 돈): 두 효과가 겹친 부분. assetKrw + fxKrw + crossKrw === totalKrw */
  crossKrw: number;
  headline: string;
  /** "1돈 환산가 -1.20% = 국제 금값 -0.80% + 환율 -0.40%" */
  formula: string;
  body: string;
}

/** 오늘 1돈 환산가 변동 = 국제 금값 효과 + 환율 효과. */
export function goldDecomposition(gold: GoldData): GoldDecomposition {
  const a = isNum(gold.intl.changePct) ? gold.intl.changePct : 0;
  const f = isNum(gold.usdkrw.changePct) ? gold.usdkrw.changePct : 0;
  const d = decomposeKrwChange(a, f);
  const prev = gold.krwPerDon / (1 + d.total / 100);
  const assetKrw = (prev * a) / 100;
  const fxKrw = (prev * f) / 100;
  const crossKrw = (prev * a * f) / 10_000;
  const dA = dirOf(a);
  const dF = dirOf(f);
  let headline: string;
  if (dA === "flat" && dF === "flat") headline = "국제 금값과 환율 모두 큰 변동이 없었습니다";
  else if (dA !== "flat" && dF !== "flat" && dA !== dF) {
    headline =
      Math.abs(a) >= Math.abs(f)
        ? `국제 금값 ${moveNoun(a)}분을 환율 ${moveNoun(f)}이 일부 상쇄했습니다`
        : `환율 ${moveNoun(f)}이 국제 금값 ${moveNoun(a)}보다 크게 작용했습니다`;
  } else if (Math.abs(a) >= Math.abs(f)) headline = `국제 금값 ${moveNoun(a)}의 영향이 더 컸습니다`;
  else headline = `원/달러 환율 ${moveNoun(f)}의 영향이 더 컸습니다`;
  const formula = describeKrwChange(d, { total: "1돈 환산가", asset: "국제 금값", fx: "환율" });
  const body =
    `${formula}. 1돈 기준으로 국제 금값 효과 ${signedWon(assetKrw)}, 환율 효과 ${signedWon(fxKrw)}` +
    (Math.abs(crossKrw) >= 0.5 ? `, 두 효과가 겹친 교차효과 ${signedWon(crossKrw)}` : "") +
    `을 더해 합계 ${signedWon(gold.krwPerDon - prev)}입니다. ` +
    "국내 환산가는 국제 금값(달러)에 원/달러 환율을 곱해 계산하므로, 국제 금값이 그대로여도 환율이 움직이면 원화 가격이 달라집니다.";
  return { ...d, totalKrw: gold.krwPerDon - prev, assetKrw, fxKrw, crossKrw, headline, formula, body };
}

export interface GoldDriverRow {
  key: "dxy" | "us10y" | "vix" | "corr";
  label: string;
  value: string;
  /** daily change in % (dxy, vix) or %p (us10y); undefined for the correlation row */
  change?: number;
  changeText?: string;
  note: string;
}

function vixLevel(v: number): string {
  if (v >= 30) return "30 이상으로 시장 불안이 큰 구간";
  if (v >= 20) return "20~30으로 평소보다 경계감이 높은 구간";
  return "20 미만으로 비교적 안정된 구간";
}

/** 금값과 함께 보는 지표들의 현재 값 (살아 있는 숫자 + 일반적인 관계 설명). */
export function goldDrivers(input: GoldContentInput): GoldDriverRow[] {
  const { gold, dxy, us10y, vix } = input;
  const rows: GoldDriverRow[] = [];
  if (dxy) {
    rows.push({
      key: "dxy",
      label: "달러인덱스",
      value: fmtNum(dxy.price, 2),
      change: dxy.changePct,
      changeText: fmtPct(dxy.changePct),
      note: `오늘 ${moveSentence(dxy.changePct)}. 금은 달러로 거래돼 달러가 강해지면 다른 통화 보유자에게 비싸지는 구조입니다.`,
    });
  }
  if (us10y) {
    const d = dirOf(us10y.change, 0.005);
    rows.push({
      key: "us10y",
      label: "미 국채 10년물 금리",
      value: `${fmtNum(us10y.price, 2)}%`,
      change: us10y.change,
      changeText: `${us10y.change > 0.005 ? "+" : us10y.change < -0.005 ? "-" : ""}${fmtNum(Math.abs(us10y.change), 2)}%p`,
      note: `오늘 ${d === "flat" ? "거의 변동이 없습니다" : `${fmtNum(Math.abs(us10y.change), 2)}%p ${d === "up" ? "올랐습니다" : "내렸습니다"}`}. 금은 이자가 없어 금리가 높을수록 보유 기회비용이 커지는 자산으로 설명됩니다.`,
    });
  }
  if (vix) {
    rows.push({
      key: "vix",
      label: "VIX 공포지수",
      value: fmtNum(vix.price, 2),
      change: vix.changePct,
      changeText: fmtPct(vix.changePct),
      note: `현재 ${vixLevel(vix.price)}입니다. 주식시장 불안이 커질 때 안전자산 수요가 함께 언급됩니다.`,
    });
  }
  const corr = dxy?.history && gold.intl.history ? returnCorrelation(gold.intl.history, dxy.history, 60) : undefined;
  if (isNum(corr)) {
    rows.push({
      key: "corr",
      label: "금·달러인덱스 60일 상관",
      value: fmtNum(corr, 2),
      note: `${describeCorrelation(corr)}. ${
        corr <= -0.2
          ? "최근 60일은 달러가 오른 날 금이 내린 경우가 더 많았습니다."
          : corr >= 0.2
            ? "최근 60일은 통상적인 역방향 관계와 달리 달러와 금이 같은 방향으로 움직인 날이 더 많았습니다."
            : "최근 60일은 달러와 금의 일간 움직임에 뚜렷한 관계가 없었습니다."
      } 상관은 인과를 뜻하지 않습니다.`,
    });
  }
  return rows;
}

export interface GoldPurityRow {
  purity: GoldPurity;
  label: string;
  fineness: string;
  /** 국제시세 환산 금 함량 가치 (1돈) */
  intl: number;
  sellLow: number;
  sellHigh: number;
  buyLow: number;
  buyHigh: number;
}

/** 24K / 18K / 14K 1돈 기준 환산가와 살 때·팔 때 추정 범위. */
export function goldPurityRows(gold: GoldData): GoldPurityRow[] {
  const rows: GoldPurityRow[] = [];
  for (const purity of ["24K", "18K", "14K"] as GoldPurity[]) {
    const e = goldEstimate({ krwPerDon: gold.krwPerDon, retail: gold.retail, weight: 1, unit: "don", purity });
    if (!e) continue;
    rows.push({
      purity,
      label: GOLD_PURITIES[purity].label,
      fineness: GOLD_PURITIES[purity].fineness,
      intl: e.intlValue,
      sellLow: e.sellLow,
      sellHigh: e.sellHigh,
      buyLow: e.buyLow,
      buyHigh: e.buyHigh,
    });
  }
  return rows;
}

export interface LongGoldStats {
  years: number;
  high: number;
  highAt: number;
  /** % below the high of the period (≤ 0) */
  fromHigh: number;
  ret1y?: number;
  ret5y?: number;
  retAll?: number;
  first: number;
  firstAt: number;
}

/**
 * `current` (live USD/oz) replaces the last daily close when given, so "최고가 대비" matches the price
 * shown elsewhere on the page (the long series is refreshed less often than the quote).
 */
export function longGoldStats(long: Point[] | null | undefined, current?: number): LongGoldStats | null {
  const pts = (long ?? []).filter((p) => isNum(p[1]) && p[1] > 0);
  if (pts.length < 250) return null;
  const first = pts[0];
  const last = pts[pts.length - 1];
  let hi = first;
  for (const p of pts) if (p[1] > hi[1]) hi = p;
  const now = isNum(current) && current > 0 ? current : last[1];
  const years = (last[0] - first[0]) / (365.25 * 86400);
  return {
    years,
    high: hi[1],
    highAt: hi[0],
    fromHigh: Math.min(0, (now / hi[1] - 1) * 100),
    ret1y: changeOverDays(pts, 365),
    ret5y: years >= 5 ? changeOverDays(pts, 365 * 5) : undefined,
    retAll: (last[1] / first[1] - 1) * 100,
    first: first[1],
    firstAt: first[0],
  };
}

export interface GoldView {
  signal: TrendSignal;
  meter: RangeMeter | null;
  periods: PeriodChanges;
  decomposition: GoldDecomposition;
  drivers: GoldDriverRow[];
  purity: GoldPurityRow[];
  long: LongGoldStats | null;
  /** 금/은 가격 비율 (gold USD/oz ÷ silver USD/oz) */
  goldSilverRatio?: number;
}

export function buildGoldView(input: GoldContentInput): GoldView {
  const { gold } = input;
  return {
    signal: computeSignal(gold.donHistory, { subject: "금값" }),
    meter: computeRangeMeter(gold.donHistory, fmtKrw),
    periods: periodChanges(gold.donHistory),
    decomposition: goldDecomposition(gold),
    drivers: goldDrivers(input),
    purity: goldPurityRows(gold),
    long: longGoldStats(input.long, gold.intl.price),
    goldSilverRatio: gold.silver && gold.silver.price > 0 ? gold.intl.price / gold.silver.price : undefined,
  };
}

/* ───────────────────────────── 금 투자 방법 비교 (일반 정보) ───────────────────────────── */

/** 표 내용을 정리한 기준일. 세법·수수료가 바뀌면 이 표와 함께 갱신한다. */
export const GOLD_INVEST_AS_OF = "2026-12-07";

export interface GoldInvestMethod {
  key: "krx" | "bar" | "etf" | "banking";
  name: string;
  unit: string;
  cost: string;
  vat: string;
  tax: string;
  note: string;
}

export const GOLD_INVEST_METHODS: GoldInvestMethod[] = [
  {
    key: "krx",
    name: "KRX 금시장 금현물",
    unit: "1g 단위 (증권사 금현물 계좌)",
    cost: "증권사 매매 수수료(증권사별 상이, 통상 0.2~0.3% 안팎) + 일부 보관 수수료",
    vat: "장내 매매는 없음. 실물로 인출할 때 10% + 인출 비용",
    tax: "현행 세법상 매매차익 비과세(양도·배당소득세 없음)",
    note: "거래 시간은 주식시장과 같고, 가격은 국제 환산가와 차이(괴리)가 날 수 있습니다.",
  },
  {
    key: "bar",
    name: "골드바·실물 금",
    unit: "판매처별 중량(예: 3.75g·10g·100g·1kg)",
    cost: "살 때·팔 때 가격 차이(스프레드) + 제작·세공비",
    vat: "살 때 10% (팔 때 돌려받지 못함)",
    tax: "개인이 보유하던 금을 팔 때 매매차익에는 현행 세법상 과세 없음",
    note: "보관·분실 위험을 본인이 부담합니다. 산 직후 되팔면 부가세와 스프레드만큼 손실이 납니다.",
  },
  {
    key: "etf",
    name: "금 ETF (국내 상장)",
    unit: "1주 단위 (주식 계좌)",
    cost: "총보수(연 단위, 상품별 상이) + 증권사 매매 수수료",
    vat: "없음",
    tax: "매매차익에 배당소득세 15.4% 원천징수(금융소득종합과세 대상에 포함)",
    note: "환헤지 여부에 따라 환율 영향이 다릅니다. 연금·ISA 계좌에서는 과세 방식이 다릅니다.",
  },
  {
    key: "banking",
    name: "골드뱅킹 (금통장)",
    unit: "0.01g 단위 (은행 계좌)",
    cost: "살 때·팔 때 스프레드(은행별 상이, 통상 기준가격의 1% 안팎)",
    vat: "계좌 거래는 없음. 실물로 인출할 때 10%",
    tax: "매매차익에 배당소득세 15.4% 원천징수",
    note: "예금자보호 대상이 아닙니다.",
  },
];

/* ───────────────────────────── PageContent ───────────────────────────── */

export function buildGoldContent(input: GoldContentInput, view: GoldView = buildGoldView(input)): PageContent {
  const { gold } = input;
  const d = view.decomposition;
  const dToday = dirOf(gold.donChangePct);
  const r = gold.retail;
  const asOf = Math.max(gold.intl.time, gold.usdkrw.time) || gold.status.fetchedAt;
  const m1 = view.periods.d30;
  const monthAgo = valueBefore(gold.krwPerDon, m1);
  const sellMid = (r.sellLow + r.sellHigh) / 2;
  const buyMid = (r.buyLow + r.buyHigh) / 2;
  const sellRatio = sellMid / gold.krwPerDon;
  const buyRatio = buyMid / gold.krwPerDon;
  const sellDiff = monthAgo !== undefined ? (gold.krwPerDon - monthAgo) * sellRatio : undefined;
  const buyDiff = monthAgo !== undefined ? (gold.krwPerDon - monthAgo) * buyRatio : undefined;
  const flatMonth = dirOf(m1) === "flat";
  const roundTrip = buyMid > 0 ? ((buyMid - sellMid) / buyMid) * 100 : 0;

  /* summary */
  const line1 =
    `${fmtKstDate(asOf)} 기준 순금 1돈(${DON_GRAMS}g)의 국제시세 환산가는 ${won(gold.krwPerDon)}으로 전일 대비 ` +
    (dToday === "flat" ? "거의 변동이 없습니다." : `${won(Math.abs(d.totalKrw))}(${fmtPct(gold.donChangePct)}) ${dToday === "up" ? "올랐습니다" : "내렸습니다"}.`);
  const line2 = `${d.headline}: 국제 금값 ${fmtPct(d.asset)}(온스당 ${fmtUsd(gold.intl.price)}), 원/달러 환율 ${fmtPct(d.fx)}(${fmtNum(gold.usdkrw.price, 2)}원).`;
  const line3 = `1돈을 금은방에 팔면 약 ${rangeK(r.sellLow, r.sellHigh)}, 살 때는 약 ${rangeK(r.buyLow, r.buyHigh)}으로 추정됩니다(업체·공임에 따라 다름).`;

  /* insights */
  const insights: Insight[] = [{ kind: "why", title: d.headline, body: d.body, tone: dToday }];
  for (const row of view.drivers) {
    insights.push({
      kind: "driver",
      title: row.changeText ? `${row.label} ${row.value} (${row.changeText})` : `${row.label} ${row.value}`,
      body: row.note,
      tone: row.key === "corr" ? "flat" : dirOf(row.change, row.key === "us10y" ? 0.005 : undefined),
    });
  }
  if (view.signal.enoughData || view.meter) {
    const bits: string[] = [];
    if (view.meter) bits.push(view.meter.detail);
    if (view.signal.enoughData) bits.push(`추세 진단은 '${view.signal.label}'(점수 ${view.signal.score > 0 ? "+" : ""}${view.signal.score})입니다.`);
    if (isNum(m1)) bits.push(`1돈 환산가는 한 달 전보다 ${moveSentence(m1)}.`);
    insights.push({
      kind: "watch",
      title: view.meter ? `금 1돈 환산가는 ${view.meter.where}` : `금값 추세 진단: ${view.signal.label}`,
      body: `${bits.join(" ")} 과거 범위 안의 위치를 설명한 것이며 앞으로의 방향을 뜻하지 않습니다.`,
      tone: view.signal.tone,
    });
  }
  if (view.long) {
    const L = view.long;
    const atHigh = L.fromHigh > -0.5;
    insights.push({
      kind: "context",
      title: atHigh
        ? `국제 금값은 최근 ${fmtNum(L.years, 0)}년 최고가 부근입니다`
        : `국제 금값은 최근 ${fmtNum(L.years, 0)}년 최고가보다 ${fmtPct(Math.abs(L.fromHigh), 1, false)} 낮습니다`,
      body:
        `최근 약 ${fmtNum(L.years, 0)}년 일별 종가 기준 최고가는 온스당 ${fmtUsd(L.high)}(${fmtKstDate(L.highAt)})이고 현재는 ${fmtUsd(gold.intl.price)}입니다. ` +
        [isNum(L.ret1y) ? `1년 ${fmtPct(L.ret1y, 1)}` : null, isNum(L.ret5y) ? `5년 ${fmtPct(L.ret5y, 1)}` : null, isNum(L.retAll) ? `${fmtNum(L.years, 0)}년 ${fmtPct(L.retAll, 1)}` : null]
          .filter(Boolean)
          .join(", ") +
        " 변화(달러 기준, COMEX 선물)입니다. 과거 수익률은 앞으로의 수익을 뜻하지 않습니다.",
      tone: "flat",
    });
  }
  if (gold.silver && isNum(view.goldSilverRatio)) {
    insights.push({
      kind: "context",
      title: `은 온스당 ${fmtUsd(gold.silver.price)} (${fmtPct(gold.silver.changePct)}) · 금은비 ${fmtNum(view.goldSilverRatio, 1)}`,
      body: `국제 은 시세는 오늘 ${moveSentence(gold.silver.changePct)}. 금 1온스로 은 ${fmtNum(view.goldSilverRatio, 1)}온스를 살 수 있는 비율(금은비)이며, 원화로 환산한 은 1돈(${DON_GRAMS}g)은 약 ${won(((gold.silver.price * gold.usdkrw.price) / TROY_OZ_GRAMS) * DON_GRAMS)}입니다(국제시세 환산, 부가세·수수료 제외).`,
      tone: "flat",
    });
  }

  /* impacts */
  const monthTail = (diff: number | undefined, more: string, less: string) =>
    !isNum(diff) ? "" : flatMonth ? " — 한 달 전과 거의 같습니다" : ` — 한 달 전보다 약 ${wonK(Math.abs(diff))} ${diff > 0 ? more : less}`;
  const fxPer1pct = gold.krwPerDon * 0.01;
  const impacts: Impact[] = [
    {
      audience: "금을 팔 계획이라면 (돌반지·금반지)",
      title: `돌반지 1돈 팔 때 예상 ${rangeK(r.sellLow, r.sellHigh)}${monthTail(sellDiff, "높습니다", "낮습니다")}`,
      metric: isNum(sellDiff) && !flatMonth ? `${sellDiff > 0 ? "+" : "-"}${wonK(Math.abs(sellDiff))}` : rangeK(r.sellLow, r.sellHigh),
      body: `국제시세 환산가 ${won(gold.krwPerDon)}의 ${fmtNum(GOLD_RETAIL.sellLow * 100, 0)}~${fmtNum(GOLD_RETAIL.sellHigh * 100, 0)}%를 적용한 추정 범위입니다. 매입 업체는 정제·감정 비용과 마진을 빼고 사들이며, 제품 상태·보증서 유무에 따라 달라집니다. 두 곳 이상의 매입가를 비교하면 차이를 확인할 수 있습니다.`,
      sentiment: !isNum(sellDiff) || flatMonth ? "neutral" : sellDiff > 0 ? "positive" : "negative",
      href: "#calculator",
    },
    {
      audience: "금을 살 계획이라면 (돌 선물·예물)",
      title: `순금 1돈 살 때 예상 ${rangeK(r.buyLow, r.buyHigh)}${monthTail(buyDiff, "더 듭니다", "덜 듭니다")}`,
      metric: isNum(buyDiff) && !flatMonth ? `${buyDiff > 0 ? "+" : "-"}${wonK(Math.abs(buyDiff))}` : rangeK(r.buyLow, r.buyHigh),
      body: `국제시세 환산가에 부가세 10%와 판매 마진을 더한 추정 범위(환산가의 ${fmtNum(GOLD_RETAIL.buyLow * 100, 0)}~${fmtNum(GOLD_RETAIL.buyHigh * 100, 0)}%)입니다. 돌반지·예물은 여기에 세공비(공임)가 따로 붙습니다. 반 돈(1.875g) 환산가는 약 ${wonK(gold.krwPerDon / 2)}, 1g은 약 ${wonK(gold.krwPerGram)}입니다.`,
      sentiment: !isNum(buyDiff) || flatMonth ? "neutral" : buyDiff > 0 ? "negative" : "positive",
      href: "#calculator",
    },
    {
      audience: "금 투자자 (KRX 금시장·금은방)",
      title: `금은방에서 사서 바로 팔면 약 ${fmtPct(roundTrip, 0, false)} 차이 (추정)`,
      metric: `약 ${wonK(buyMid - sellMid)}/돈`,
      body: "실물 금은 살 때 부가세 10%와 판매 마진이 붙고 팔 때는 매입 할인이 적용돼, 살 때와 팔 때 가격 차이가 큽니다. KRX 금시장 금현물은 장내 매매에 부가세가 없고 증권사 수수료만 내지만, 실물로 인출하면 부가세 10%가 붙습니다. 방식별 비용과 세금은 아래 비교표에 정리했습니다(특정 상품 권유 아님).",
      sentiment: "neutral",
      href: "#invest-compare",
    },
    {
      audience: "환율 영향이 궁금하다면",
      title: `원/달러 환율 1% 변동 시 1돈 환산가 약 ${wonK(fxPer1pct)} 변동`,
      metric: `오늘 환율 효과 ${signedWon(d.fxKrw)}`,
      body:
        `국내 환산가는 국제 금값(달러)×원/달러 환율이어서 환율이 1% 오르면 국제 금값이 그대로여도 1돈이 약 ${wonK(fxPer1pct)} 오릅니다. ` +
        `오늘 1돈 변동 ${signedWon(d.totalKrw)} 가운데 환율 효과는 ${signedWon(d.fxKrw)}, 국제 금값 효과는 ${signedWon(d.assetKrw)}` +
        (Math.abs(d.crossKrw) >= 0.5 ? `, 교차효과는 ${signedWon(d.crossKrw)}입니다.` : "입니다."),
      sentiment: "neutral",
      href: "/exchange",
    },
  ];

  /* faq */
  const p18 = view.purity.find((x) => x.purity === "18K");
  const p14 = view.purity.find((x) => x.purity === "14K");
  const faq: FaqItem[] = [
    {
      q: "금 1돈은 몇 그램인가요?",
      a: `금 1돈은 ${DON_GRAMS}g입니다. 반 돈은 1.875g, 10돈은 37.5g이고 1냥은 10돈입니다. ${fmtKstDate(asOf)} 국제시세 환산 기준으로 순금 1g은 약 ${won(gold.krwPerGram)}, 1돈은 약 ${won(gold.krwPerDon)}입니다(부가세·수수료 제외).`,
    },
    {
      q: "오늘 금 1돈 가격은 얼마인가요?",
      a:
        `${fmtKstDate(asOf)} 기준 순금 1돈(${DON_GRAMS}g)의 국제시세 환산가는 ${won(gold.krwPerDon)}으로 전일 대비 ` +
        (dToday === "flat" ? "거의 변동이 없습니다. " : `${won(Math.abs(d.totalKrw))}(${fmtPct(gold.donChangePct)}) ${dToday === "up" ? "올랐습니다" : "내렸습니다"}. `) +
        `금은방에서 살 때는 약 ${rangeK(r.buyLow, r.buyHigh)}, 팔 때는 약 ${rangeK(r.sellLow, r.sellHigh)}으로 추정됩니다. 실제 가격은 한국금거래소 등 업체 고시가와 매장별 공임·매입 조건에 따라 다릅니다.`,
    },
    {
      q: "금 살 때와 팔 때 가격은 왜 차이가 나나요?",
      a:
        "살 때는 금값에 부가가치세 10%와 판매 마진(세공 제품은 공임 포함)이 더해지고, 팔 때는 매입 업체가 정제·감정 비용과 마진을 빼고 사들이기 때문입니다. 살 때 낸 부가세는 되팔 때 돌려받지 못합니다. " +
        `오늘 추정치로 1돈을 사서 바로 되팔면 살 때 중간값 ${wonK(buyMid)}과 팔 때 중간값 ${wonK(sellMid)}의 차이인 약 ${wonK(buyMid - sellMid)}(약 ${fmtPct(roundTrip, 0, false)})이 비용이 됩니다.`,
    },
    {
      q: "국제 금값과 국내 금값은 왜 다른가요?",
      a:
        `국제 금값은 달러로 표시되는 1트로이온스(${fmtNum(TROY_OZ_GRAMS, 2)}g) 가격이고, 국내 금값은 원화로 표시되는 1g·1돈 가격입니다. ` +
        `지금 국제 금 ${fmtUsd(gold.intl.price)}에 원/달러 환율 ${fmtNum(gold.usdkrw.price, 2)}원을 곱해 무게를 환산하면 1돈 ${won(gold.krwPerDon)}이 됩니다. ` +
        "실제 국내 시세(KRX 금시장, 금은방 고시가)는 여기에 국내 수급, 부가세, 유통 마진이 반영돼 환산가와 차이(괴리)가 납니다. 이 페이지는 국제시세 환산가를 기준으로 하며 KRX 금시장 가격은 제공하지 않습니다.",
    },
    {
      q: "금값과 환율은 어떤 관계인가요?",
      a:
        "국내 금값은 국제 금값(달러)×원/달러 환율이어서, 환율이 오르면 국제 금값이 그대로여도 원화 금값이 오르고 환율이 내리면 반대입니다. " +
        `오늘은 ${d.formula}로, ${d.headline}. ` +
        `환율이 1% 움직이면 1돈 환산가는 약 ${wonK(fxPer1pct)} 달라집니다.`,
    },
  ];
  if (p18 && p14) {
    faq.push({
      q: "18K·14K 금은 1돈에 얼마인가요?",
      a: `18K는 금 함량 75%, 14K는 58.5%입니다. 국제시세 환산 기준 금 함량 가치는 1돈당 18K 약 ${wonK(p18.intl)}, 14K 약 ${wonK(p14.intl)}이고, 팔 때 예상 범위는 18K ${rangeK(p18.sellLow, p18.sellHigh)}, 14K ${rangeK(p14.sellLow, p14.sellHigh)}입니다(추정). 18K·14K 제품은 매입 시 순금보다 공제 폭이 더 클 수 있고, 살 때는 공임이 따로 붙습니다.`,
    });
  }

  return { summary: [line1, line2, line3], insights, impacts, faq };
}

/** Lead sentence for <meta description>: latest numbers + date. */
export function goldMetaLead(gold: GoldData): string {
  const asOf = Math.max(gold.intl.time, gold.usdkrw.time) || gold.status.fetchedAt;
  return `${fmtKstDate(asOf)} 금 1돈 국제시세 환산 ${won(gold.krwPerDon)}(${fmtPct(gold.donChangePct)}), 국제 금 온스당 ${fmtUsd(gold.intl.price)}. 살 때 약 ${rangeK(gold.retail.buyLow, gold.retail.buyHigh)}, 팔 때 약 ${rangeK(gold.retail.sellLow, gold.retail.sellHigh)}(추정).`;
}
