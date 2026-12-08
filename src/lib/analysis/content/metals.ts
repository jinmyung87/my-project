/**
 * 귀금속(은·백금·팔라듐) 페이지 콘텐츠:
 *   /precious-metals            귀금속 시세 한눈에 (금·은·백금·팔라듐)
 *   /silver, /silver/<weight>   은시세와 무게별 은 가격 (don-1, don-10, gram-100, kg-1)
 *   /platinum, /palladium       백금·팔라듐 시세
 *
 * Pure functions of the data passed in (no fetching, no clock). Every sentence uses live numbers and stays
 * true for any market direction. Retail (실버바·백금바) ranges are estimates and are always labelled 추정.
 * Descriptive only: never advice to buy/sell now or to wait.
 */
import { DON_GRAMS, PGM_RETAIL, SILVER_RETAIL, TROY_OZ_GRAMS } from "../../data/universe";
import { fmtKstDate, fmtNum, fmtPct, fmtUsd, isNum } from "../../format";
import type { DataStatus, Point, Quote } from "../../types";
import type { FaqItem, Impact, Insight, PageContent } from "../contracts";
import { combineAsOf, sliceDays, withLatest } from "../series";
import { computeSignal, type TrendSignal } from "../signal";
import { computeRangeMeter, dirOf, fmtRate, josa, moveSentence, periodChanges, valueBefore, type PeriodChanges, type RangeMeter } from "./fx";

/* ───────────────────────────── definitions ───────────────────────────── */

export type MetalKey = "gold" | "silver" | "platinum" | "palladium";
export type PgmKey = "platinum" | "palladium";

export interface RetailMultipliers {
  buyLow: number;
  buyHigh: number;
  sellLow: number;
  sellHigh: number;
}

export interface MetalDef {
  key: MetalKey;
  /** "은" */
  name: string;
  /** "국제 은" */
  intlName: string;
  /** Yahoo symbol, e.g. "SI=F" */
  symbol: string;
  /** "COMEX 은 선물 최근월물" */
  market: string;
  /** "은값" — subject word for signals */
  subject: string;
  path: string;
  /** 실물(바) 추정 배수 */
  retail: RetailMultipliers;
}

export const METAL_ORDER: MetalKey[] = ["gold", "silver", "platinum", "palladium"];

export const METAL_DEFS: Record<MetalKey, MetalDef> = {
  gold: { key: "gold", name: "금", intlName: "국제 금", symbol: "GC=F", market: "COMEX 금 선물 최근월물", subject: "금값", path: "/gold", retail: { buyLow: 1.13, buyHigh: 1.19, sellLow: 0.92, sellHigh: 0.99 } },
  silver: { key: "silver", name: "은", intlName: "국제 은", symbol: "SI=F", market: "COMEX 은 선물 최근월물", subject: "은값", path: "/silver", retail: SILVER_RETAIL },
  platinum: { key: "platinum", name: "백금", intlName: "국제 백금", symbol: "PL=F", market: "NYMEX 백금 선물 최근월물", subject: "백금 가격", path: "/platinum", retail: PGM_RETAIL },
  palladium: { key: "palladium", name: "팔라듐", intlName: "국제 팔라듐", symbol: "PA=F", market: "NYMEX 팔라듐 선물 최근월물", subject: "팔라듐 가격", path: "/palladium", retail: PGM_RETAIL },
};

/** 같은 무게 금 페이지 (교차 링크) */
const GOLD_COUNTERPART: Record<string, string> = { "don-1": "/gold/don-1", "don-10": "/gold/don-10", "gram-100": "/gold/gram-100", "kg-1": "/gold/kg-1" };

/* ───────────────────────────── data assembly ───────────────────────────── */

export interface MetalQuote {
  key: MetalKey;
  name: string;
  symbol: string;
  /** USD per troy ounce */
  usd: number;
  usdChange: number;
  /** daily % change of the USD price */
  usdChangePct: number;
  time: number;
  /** USD/oz daily closes, oldest first (empty when only a spot price is available) */
  usdHistory: Point[];
  krwPerGram: number;
  krwPerDon: number;
  krwPerKg: number;
  krwPerOz: number;
  /** daily % change of the KRW conversion (metal × FX) */
  krwChangePct: number;
  /** KRW per gram history (metal × FX), oldest first */
  gramHistory: Point[];
  /** true when the quote came from a spot feed without history/change */
  spotOnly: boolean;
}

export interface MetalsData {
  usdkrw: Quote;
  metals: Partial<Record<MetalKey, MetalQuote>>;
  /** metals whose data is unavailable (block hidden with a note) */
  missing: MetalKey[];
  /** 금 1온스로 살 수 있는 은 온스 */
  goldSilverRatio?: number;
  /** daily gold/silver ratio history */
  ratioHistory: Point[];
  status: DataStatus;
}

export interface AssembleInput {
  usdkrw: Quote | undefined;
  quotes: Partial<Record<MetalKey, Quote | undefined>>;
  status: DataStatus;
}

export function krwPerGramOf(usdPerOz: number, usdkrw: number): number {
  return (usdPerOz * usdkrw) / TROY_OZ_GRAMS;
}

function metalQuote(key: MetalKey, q: Quote, fx: Quote): MetalQuote | undefined {
  if (!isNum(q.price) || q.price <= 0 || !isNum(fx.price) || fx.price <= 0) return undefined;
  const krwPerGram = krwPerGramOf(q.price, fx.price);
  const usdHistory = (q.history ?? []).filter((p) => isNum(p[1]) && p[1] > 0);
  const fxHist = fx.history ?? [];
  const gramHistory =
    usdHistory.length > 1 && fxHist.length > 1
      ? withLatest(
          combineAsOf(usdHistory, fxHist, (m, r) => krwPerGramOf(m, r)),
          Math.max(q.time, fx.time),
          krwPerGram,
        )
      : usdHistory.length > 1
        ? usdHistory.map(([t, v]) => [t, krwPerGramOf(v, fx.price)] as Point)
        : [];
  const usdChangePct = isNum(q.changePct) ? q.changePct : 0;
  const fxChangePct = isNum(fx.changePct) ? fx.changePct : 0;
  return {
    key,
    name: METAL_DEFS[key].intlName,
    symbol: q.symbol,
    usd: q.price,
    usdChange: isNum(q.change) ? q.change : 0,
    usdChangePct,
    time: q.time,
    usdHistory,
    krwPerGram,
    krwPerDon: krwPerGram * DON_GRAMS,
    krwPerKg: krwPerGram * 1000,
    krwPerOz: krwPerGram * TROY_OZ_GRAMS,
    krwChangePct: ((1 + usdChangePct / 100) * (1 + fxChangePct / 100) - 1) * 100,
    gramHistory,
    spotOnly: usdHistory.length < 2,
  };
}

/** Builds MetalsData from plain quotes. Returns null only when the exchange rate is missing. */
export function assembleMetals(input: AssembleInput): MetalsData | null {
  const fx = input.usdkrw;
  if (!fx || !isNum(fx.price) || fx.price <= 0) return null;
  const metals: Partial<Record<MetalKey, MetalQuote>> = {};
  const missing: MetalKey[] = [];
  for (const key of METAL_ORDER) {
    const q = input.quotes[key];
    const m = q ? metalQuote(key, q, fx) : undefined;
    if (m) metals[key] = m;
    else missing.push(key);
  }
  const g = metals.gold;
  const s = metals.silver;
  const goldSilverRatio = g && s ? g.usd / s.usd : undefined;
  const ratioHistory =
    g && s && g.usdHistory.length > 1 && s.usdHistory.length > 1
      ? withLatest(
          combineAsOf(g.usdHistory, s.usdHistory, (a, b) => a / b),
          Math.max(g.time, s.time),
          g.usd / s.usd,
        )
      : [];
  return { usdkrw: fx, metals, missing, goldSilverRatio, ratioHistory, status: input.status };
}

/* ───────────────────────────── shared helpers ───────────────────────────── */

export function won(n: number): string {
  return `${fmtNum(Math.round(n))}원`;
}

/** 추정 범위는 천원 단위(큰 금액은 만원 단위, 작은 금액은 10원 단위)로 반올림해 과도한 정밀도를 피한다. */
export function wonRound(n: number): string {
  const step = n >= 10_000_000 ? 10_000 : n >= 100_000 ? 1_000 : n >= 10_000 ? 100 : 10;
  return `${fmtNum(Math.round(n / step) * step)}원`;
}

export function rangeText(lo: number, hi: number): string {
  return `${wonRound(lo)}~${wonRound(hi)}`;
}

function signedWon(n: number): string {
  const v = Math.round(n);
  return `${v > 0 ? "+" : v < 0 ? "-" : ""}${fmtNum(Math.abs(v))}원`;
}

/** 조사 for labels ending in latin units: "은 1kg" is read "킬로그램", "은 100g" "그램". */
export function mj(word: string, pair: "은/는" | "이/가" | "을/를" | "과/와" | "으로/로"): string {
  const read = word.replace(/kg$/i, "킬로그램").replace(/g$/i, "그램");
  return `${word}${josa(read, pair).slice(read.length)}`;
}

export interface RetailRange {
  buyLow: number;
  buyHigh: number;
  sellLow: number;
  sellHigh: number;
}

/** 국제시세 환산가 → 살 때·팔 때 추정 범위 */
export function retailRange(value: number, mult: RetailMultipliers): RetailRange {
  return { buyLow: value * mult.buyLow, buyHigh: value * mult.buyHigh, sellLow: value * mult.sellLow, sellHigh: value * mult.sellHigh };
}

function mid(r: RetailRange): { buy: number; sell: number } {
  return { buy: (r.buyLow + r.buyHigh) / 2, sell: (r.sellLow + r.sellHigh) / 2 };
}

/** 그램 표기: 3.75g, 37.5g, 100g, 1kg */
export function gramsText(g: number): string {
  if (g >= 1000 && g % 1000 === 0) return `${g / 1000}kg`;
  return `${fmtNum(g, g < 10 ? 3 : 2).replace(/\.?0+$/, "")}g`;
}

/** Annualized volatility (%) of daily returns over the last `days` days; undefined with < 60 points. */
export function annualVol(history: Point[], days = 365): number | undefined {
  const s = sliceDays(history, days);
  if (s.length < 60) return undefined;
  const r: number[] = [];
  for (let i = 1; i < s.length; i++) if (s[i - 1][1] > 0) r.push(Math.log(s[i][1] / s[i - 1][1]));
  if (r.length < 30) return undefined;
  const m = r.reduce((a, b) => a + b, 0) / r.length;
  const v = r.reduce((a, b) => a + (b - m) ** 2, 0) / (r.length - 1);
  return Math.sqrt(v) * Math.sqrt(252) * 100;
}

export interface WeightRow {
  key: string;
  label: string;
  grams: number;
  intl: number;
  retail: RetailRange;
  href?: string;
}

/** Standard weight table for a metal. */
export function metalWeightRows(m: MetalQuote, mult: RetailMultipliers, weights: Array<{ key: string; label: string; grams: number; href?: string }>): WeightRow[] {
  return weights.map((w) => {
    const intl = m.krwPerGram * w.grams;
    return { key: w.key, label: w.label, grams: w.grams, intl, retail: retailRange(intl, mult), href: w.href };
  });
}

function dayWord(pct: number): string {
  const d = dirOf(pct);
  return d === "flat" ? "거의 변동이 없습니다" : `${fmtPct(Math.abs(pct), 2, false)} ${d === "up" ? "올랐습니다" : "내렸습니다"}`;
}

/** "국제 은값 효과가 더 컸습니다" — which leg dominated today's KRW move. */
function driverSentence(metalWord: string, m: MetalQuote, fx: Quote): string {
  const a = m.usdChangePct;
  const b = isNum(fx.changePct) ? fx.changePct : 0;
  const da = dirOf(a);
  const db = dirOf(b);
  if (m.spotOnly && a === 0) return `${josa(metalWord, "은/는")} 현물 시세만 받아 전일 대비 변동을 계산하지 못했습니다.`;
  if (da === "flat" && db === "flat") return `${metalWord}(${fmtPct(a)})${josa(metalWord, "과/와").slice(metalWord.length)} 원/달러 환율(${fmtPct(b)}) 모두 큰 변화가 없었습니다.`;
  const lead = Math.abs(a) >= Math.abs(b) ? `${metalWord} 변동` : "환율 변동";
  const same = da !== "flat" && db !== "flat" && da === db;
  const opp = da !== "flat" && db !== "flat" && da !== db;
  const rate = fmtRate(fx.price);
  return `${metalWord} ${fmtPct(a)}(온스당 ${fmtUsd(m.usd)}), 원/달러 환율 ${fmtPct(b)}(${rate})${josa(rate, "으로/로").slice(rate.length)} ${same ? "두 요인이 같은 방향으로 움직였고" : opp ? "두 요인이 서로 반대로 움직였고" : "한쪽만 움직였고"} ${josa(lead, "이/가")} 더 크게 작용했습니다.`;
}

/* ───────────────────────────── silver hub ───────────────────────────── */

export const SILVER_TABLE_WEIGHTS = [
  { key: "g1", label: "1g", grams: 1 },
  { key: "don1", label: "1돈 (3.75g)", grams: DON_GRAMS, href: "/silver/don-1" },
  { key: "don10", label: "10돈 (37.5g)", grams: DON_GRAMS * 10, href: "/silver/don-10" },
  { key: "oz", label: "1트로이온스 (31.1g)", grams: TROY_OZ_GRAMS },
  { key: "g100", label: "100g", grams: 100, href: "/silver/gram-100" },
  { key: "kg1", label: "1kg (실버바)", grams: 1000, href: "/silver/kg-1" },
];

export interface RatioStats {
  now: number;
  avg: number;
  high: number;
  low: number;
  highAt: number;
  lowAt: number;
  /** % change of the ratio over ~1 year */
  change1y?: number;
}

export function ratioStats(d: MetalsData): RatioStats | null {
  if (!isNum(d.goldSilverRatio)) return null;
  const year = sliceDays(d.ratioHistory, 365);
  if (year.length < 30) return null;
  let hi = year[0];
  let lo = year[0];
  let sum = 0;
  for (const p of year) {
    if (p[1] > hi[1]) hi = p;
    if (p[1] < lo[1]) lo = p;
    sum += p[1];
  }
  return { now: d.goldSilverRatio, avg: sum / year.length, high: hi[1], low: lo[1], highAt: hi[0], lowAt: lo[0], change1y: periodChanges(d.ratioHistory).d365 };
}

export interface MetalView {
  m: MetalQuote;
  def: MetalDef;
  /** 1돈 KRW history */
  donHistory: Point[];
  signal: TrendSignal;
  meter: RangeMeter | null;
  periods: PeriodChanges;
  vol?: number;
  goldVol?: number;
  asOf: number;
}

export function buildMetalView(d: MetalsData, key: MetalKey): MetalView | null {
  const m = d.metals[key];
  if (!m) return null;
  const def = METAL_DEFS[key];
  const donHistory = m.gramHistory.map(([t, v]) => [t, v * DON_GRAMS] as Point);
  const g = d.metals.gold;
  return {
    m,
    def,
    donHistory,
    signal: computeSignal(donHistory, { subject: def.subject }),
    meter: computeRangeMeter(donHistory, won),
    periods: periodChanges(donHistory),
    vol: annualVol(m.usdHistory),
    goldVol: g && key !== "gold" ? annualVol(g.usdHistory) : undefined,
    asOf: Math.max(m.time, d.usdkrw.time) || d.status.fetchedAt,
  };
}

function volInsight(v: MetalView, why: string): Insight | null {
  if (!isNum(v.vol) || !isNum(v.goldVol) || v.goldVol <= 0) return null;
  const k = v.vol / v.goldVol;
  return {
    kind: "context",
    tone: "flat",
    title: `${v.def.name}의 1년 변동성은 금의 약 ${fmtNum(k, 1)}배`,
    body: `최근 1년 일간 수익률 기준 연율화 변동성은 ${v.def.name} ${fmtNum(v.vol, 1)}%, 금 ${fmtNum(v.goldVol, 1)}%입니다(달러 기준). ${why} 변동성이 크다는 것은 오르내림의 폭이 크다는 뜻이며 방향을 알려 주지 않습니다.`,
  };
}

function trendInsight(v: MetalView): Insight | null {
  if (!v.signal.enoughData && !v.meter) return null;
  const bits: string[] = [];
  if (v.meter) bits.push(v.meter.detail);
  if (v.signal.enoughData) bits.push(`추세 진단은 '${v.signal.label}'(점수 ${v.signal.score > 0 ? "+" : ""}${v.signal.score})입니다.`);
  if (isNum(v.periods.d30)) bits.push(`1돈 환산가는 한 달 전보다 ${moveSentence(v.periods.d30)}.`);
  return {
    kind: "watch",
    title: v.meter ? `${v.def.name} 1돈 환산가는 ${v.meter.where}` : `${v.def.subject} 추세 진단: ${v.signal.label}`,
    body: `${bits.join(" ")} 과거 범위 안의 위치를 설명한 것이며 앞으로의 방향을 뜻하지 않습니다.`,
    tone: v.signal.tone,
  };
}

function monthAgoDiff(value: number, pct: number | undefined): number | undefined {
  const before = valueBefore(value, pct);
  return isNum(before) ? value - before : undefined;
}

export function buildSilverContent(d: MetalsData, v: MetalView | null = buildMetalView(d, "silver")): PageContent | null {
  if (!v) return null;
  const m = v.m;
  const fx = d.usdkrw;
  const date = fmtKstDate(v.asOf);
  const dToday = dirOf(m.krwChangePct);
  const kg = m.krwPerKg;
  const kgR = retailRange(kg, SILVER_RETAIL);
  const donR = retailRange(m.krwPerDon, SILVER_RETAIL);
  const rs = ratioStats(d);
  const g = d.metals.gold;
  const dayTail = m.spotOnly ? "전일 대비 변동은 계산하지 못했습니다." : `전일 대비 ${dayWord(m.krwChangePct)}.`;

  const summary: [string, string, string] = [
    `${date} 기준 은 1돈(${DON_GRAMS}g)의 국제시세 환산가는 ${won(m.krwPerDon)}, 1g ${won(m.krwPerGram)}, 1kg ${won(kg)}으로 ${dayTail}`,
    driverSentence("국제 은값", m, fx),
    `실버바 1kg을 살 때는 약 ${rangeText(kgR.buyLow, kgR.buyHigh)}, 팔 때는 약 ${rangeText(kgR.sellLow, kgR.sellHigh)}으로 추정됩니다(부가세 10%·통상 프리미엄 반영, 업체마다 다름).`,
  ];

  const insights: Insight[] = [
    {
      kind: "why",
      tone: m.spotOnly ? "flat" : dToday,
      title: m.spotOnly ? `국제 은 온스당 ${fmtUsd(m.usd)}` : `국제 은 ${fmtPct(m.usdChangePct)} · 원화 환산 ${fmtPct(m.krwChangePct)}`,
      body: `국내 은 환산가는 국제 은값(달러/트로이온스)×원/달러 환율÷${fmtNum(TROY_OZ_GRAMS, 2)}g으로 계산합니다. ${driverSentence("국제 은값", m, fx)}`,
    },
  ];
  const t = trendInsight(v);
  if (t) insights.push(t);
  if (rs) {
    insights.push({
      kind: "context",
      tone: "flat",
      title: `금은비 ${fmtNum(rs.now, 1)} — 최근 1년 범위 ${fmtNum(rs.low, 1)}~${fmtNum(rs.high, 1)}`,
      body: `금 1온스 가격으로 은 ${fmtNum(rs.now, 1)}온스를 살 수 있다는 뜻입니다. 최근 1년 평균은 ${fmtNum(rs.avg, 1)}이고, 최저는 ${fmtKstDate(rs.lowAt)}의 ${fmtNum(rs.low, 1)}, 최고는 ${fmtKstDate(rs.highAt)}의 ${fmtNum(rs.high, 1)}입니다. 지금은 ${rs.now > rs.avg * 1.005 ? "1년 평균보다 높아 금 대비 은이 상대적으로 싼 쪽입니다" : rs.now < rs.avg * 0.995 ? "1년 평균보다 낮아 금 대비 은이 상대적으로 비싼 쪽입니다" : "1년 평균과 비슷한 수준입니다"}. 비율만으로 앞으로의 방향을 알 수는 없습니다.`,
    });
  } else if (isNum(d.goldSilverRatio)) {
    insights.push({
      kind: "context",
      tone: "flat",
      title: `금은비 ${fmtNum(d.goldSilverRatio, 1)}`,
      body: `금 1온스 가격으로 은 ${fmtNum(d.goldSilverRatio, 1)}온스를 살 수 있다는 뜻입니다. 비율 이력을 불러오지 못해 과거와의 비교는 생략합니다.`,
    });
  }
  const vi = volInsight(v, "은은 태양광 패널·전자 부품 같은 산업 수요 비중이 커서 경기 기대에도 민감하게 움직이는 편입니다.");
  if (vi) insights.push(vi);

  const m1 = v.periods.d30;
  const flatMonth = dirOf(m1) === "flat";
  const kgDiff = monthAgoDiff(kg, m1);
  const kgBuyMid = mid(kgR).buy;
  const fxPer1 = kg * 0.01;
  const impacts: Impact[] = [
    {
      audience: "실버바를 살 계획이라면",
      title: `실버바 1kg 살 때 예상 ${rangeText(kgR.buyLow, kgR.buyHigh)}`,
      metric: isNum(kgDiff) && !flatMonth ? `환산가 한 달 새 ${signedWon(kgDiff)}` : `중간값 약 ${wonRound(kgBuyMid)}`,
      body: `국제시세 환산가 ${won(kg)}에 부가가치세 10%와 제조·유통 프리미엄을 더한 추정 범위(환산가의 ${fmtNum(SILVER_RETAIL.buyLow * 100, 0)}~${fmtNum(SILVER_RETAIL.buyHigh * 100, 0)}%)입니다. 작은 바·주화일수록 g당 프리미엄이 커지는 경우가 많습니다.${isNum(m1) ? ` 1kg 환산가는 한 달 전보다 ${moveSentence(m1)}.` : ""}`,
      sentiment: !isNum(kgDiff) || flatMonth ? "neutral" : kgDiff > 0 ? "negative" : "positive",
      href: "/silver/kg-1",
    },
    {
      audience: "은수저·은반지를 팔 계획이라면",
      title: `은 1돈 팔 때 예상 ${rangeText(donR.sellLow, donR.sellHigh)} (순은 기준)`,
      metric: `1돈 환산 ${won(m.krwPerDon)}`,
      body: `순은(999) 기준 매입 추정 범위입니다. 은수저·은반지는 대개 순도 92.5%(925, 스털링 실버)여서 은 함량이 적고, 세공품은 매입 공제가 커 실제 매입가는 이보다 낮을 수 있습니다. 살 때 낸 부가세는 되팔 때 돌려받지 못합니다.`,
      sentiment: "neutral",
      href: "/silver/don-1",
    },
    {
      audience: "환율 영향이 궁금하다면",
      title: `원/달러 환율 1% 변동 시 은 1kg 환산가 약 ${wonRound(fxPer1)} 변동`,
      metric: `오늘 환율 ${fmtPct(isNum(fx.changePct) ? fx.changePct : 0)}`,
      body: `은 환산가는 국제 은값과 환율을 곱한 값이어서 국제 은값이 그대로여도 환율이 1% 오르면 1kg 기준 약 ${wonRound(fxPer1)} 오르고, 내리면 그만큼 내려갑니다.`,
      sentiment: "neutral",
      href: "/exchange/usd",
    },
  ];
  if (g) {
    impacts.push({
      audience: "금과 은을 비교한다면",
      title: `금 1돈 값으로 은 약 ${fmtNum(g.krwPerDon / m.krwPerDon, 1)}돈`,
      metric: `금 1돈 ${won(g.krwPerDon)}`,
      body: `같은 무게라면 금이 은보다 약 ${fmtNum(g.usd / m.usd, 1)}배 비쌉니다(국제시세 환산). 은은 같은 금액이면 부피·무게가 커서 보관 공간과 운반을 함께 고려하게 됩니다. 비교 정보일 뿐 특정 자산을 권유하지 않습니다.`,
      sentiment: "neutral",
      href: "/gold",
    });
  }

  const faq: FaqItem[] = [
    {
      q: "오늘 은 1돈 가격은 얼마인가요?",
      a: `${date} 기준 국제 은값(온스당 ${fmtUsd(m.usd)})과 원/달러 환율(${fmtRate(fx.price)})로 환산한 순은 1돈(${DON_GRAMS}g)은 약 ${won(m.krwPerDon)}, 1g은 약 ${won(m.krwPerGram)}입니다. 부가세·프리미엄·수수료가 빠진 값이어서 매장 고시가와 다릅니다.`,
    },
    {
      q: "실버바 1kg은 얼마인가요?",
      a: `국제시세 환산가는 약 ${won(kg)}입니다. 살 때는 부가세 10%와 프리미엄이 더해져 약 ${rangeText(kgR.buyLow, kgR.buyHigh)}, 팔 때는 매입 공제가 빠져 약 ${rangeText(kgR.sellLow, kgR.sellHigh)}으로 추정됩니다. 제조사·판매처·수량에 따라 차이가 큽니다.`,
    },
    {
      q: "은을 살 때도 부가세가 붙나요?",
      a: "실물 은(실버바·주화·은제품)을 국내에서 살 때는 부가가치세 10%가 붙습니다. 살 때 낸 부가세는 되팔 때 돌려받지 못해, 살 때와 팔 때 가격 차이가 금보다 큰 편입니다. 세법과 판매 조건은 바뀔 수 있으니 거래 전 판매처 안내를 확인하세요.",
    },
    {
      q: "금은비(금은 비율)란 무엇인가요?",
      a: isNum(d.goldSilverRatio)
        ? `금 가격을 은 가격으로 나눈 값으로, 금 1온스로 은 몇 온스를 살 수 있는지를 뜻합니다. 지금은 ${fmtNum(d.goldSilverRatio, 1)}입니다(국제 금 ${g ? fmtUsd(g.usd) : "-"} ÷ 국제 은 ${fmtUsd(m.usd)}).${rs ? ` 최근 1년 범위는 ${fmtNum(rs.low, 1)}~${fmtNum(rs.high, 1)}, 평균 ${fmtNum(rs.avg, 1)}입니다.` : ""} 비율이 높을수록 금 대비 은이 상대적으로 싸게 거래된다는 뜻이지만, 비율이 평균으로 돌아온다는 보장은 없습니다.`
        : "금 가격을 은 가격으로 나눈 값으로, 금 1온스로 은 몇 온스를 살 수 있는지를 뜻합니다. 지금은 금 시세를 불러오지 못해 계산하지 못했습니다.",
    },
    {
      q: "은값은 왜 금값보다 크게 움직이나요?",
      a: `은은 귀금속이면서 태양광·전자·의료 등 산업용 수요가 큰 금속이어서 경기 전망에 따라 수요 기대가 크게 바뀝니다. 시장 규모도 금보다 작아 같은 자금 이동에도 가격이 크게 움직이는 편입니다.${isNum(v.vol) && isNum(v.goldVol) ? ` 최근 1년 연율화 변동성은 은 ${fmtNum(v.vol, 1)}%, 금 ${fmtNum(v.goldVol, 1)}%였습니다.` : ""}`,
    },
    {
      q: "은 1돈은 몇 그램인가요?",
      a: `1돈은 ${DON_GRAMS}g으로 금과 같습니다. 10돈(1냥)은 37.5g, 1트로이온스는 ${fmtNum(TROY_OZ_GRAMS, 2)}g, 1kg은 약 ${fmtNum(1000 / DON_GRAMS, 1)}돈입니다.`,
    },
  ];
  return { summary, insights, impacts, faq };
}

export function silverMetaLead(d: MetalsData): string | null {
  const s = d.metals.silver;
  if (!s) return null;
  const date = fmtKstDate(Math.max(s.time, d.usdkrw.time) || d.status.fetchedAt);
  return `${date} 은 1돈 국제시세 환산 ${won(s.krwPerDon)}${s.spotOnly ? "" : `(${fmtPct(s.krwChangePct)})`}, 1g ${won(s.krwPerGram)}, 1kg ${won(s.krwPerKg)}. 국제 은 온스당 ${fmtUsd(s.usd)}.`;
}

/* ───────────────────────────── silver weights ───────────────────────────── */

export type SilverScene = "don" | "nyang" | "bar100" | "bar1kg";

export interface SilverWeightDef {
  slug: string;
  grams: number;
  /** "은 1돈" */
  label: string;
  /** "1돈 · 3.75g" */
  weightText: string;
  scene: SilverScene;
  keywords: string[];
}

export const SILVER_WEIGHTS: SilverWeightDef[] = [
  { slug: "don-1", grams: DON_GRAMS, label: "은 1돈", weightText: `${DON_GRAMS}g`, scene: "don", keywords: ["은 1돈 가격", "은 한돈 가격", "은 1돈 시세", "순은 1돈", "은수저 가격"] },
  { slug: "don-10", grams: DON_GRAMS * 10, label: "은 10돈", weightText: "1냥 · 37.5g", scene: "nyang", keywords: ["은 10돈 가격", "은 1냥 가격", "은 37.5g 가격", "은 10돈 시세"] },
  { slug: "gram-100", grams: 100, label: "은 100g", weightText: "약 26.67돈", scene: "bar100", keywords: ["은 100g 가격", "실버바 100g 가격", "은 100그램 시세"] },
  { slug: "kg-1", grams: 1000, label: "은 1kg", weightText: "약 266.67돈 · 32.15트로이온스", scene: "bar1kg", keywords: ["은 1kg 가격", "실버바 1kg 가격", "실버바 가격", "은 1킬로 가격", "은괴 1kg"] },
];

/** Parses a /silver/<slug> segment; undefined for unknown slugs (→ 404). */
export function silverWeightBySlug(slug: string): SilverWeightDef | undefined {
  const s = slug.trim().toLowerCase();
  return SILVER_WEIGHTS.find((w) => w.slug === s);
}

export function silverWeightPath(w: SilverWeightDef): string {
  return `/silver/${w.slug}`;
}

export interface CompareRow {
  label: string;
  value: number;
  diff: number;
  pct: number;
}

export interface SilverWeightView {
  w: SilverWeightDef;
  intl: number;
  retail: RetailRange;
  compare: CompareRow[];
  /** same weight of gold (international conversion), when gold is available */
  goldValue?: number;
  goldHref?: string;
  /** sterling (92.5%) silver content value */
  sterling: number;
  asOf: number;
}

export function buildSilverWeightView(d: MetalsData, w: SilverWeightDef): SilverWeightView | null {
  const s = d.metals.silver;
  if (!s) return null;
  const intl = s.krwPerGram * w.grams;
  const compare: CompareRow[] = [];
  const add = (label: string, pct: number | undefined) => {
    const then = valueBefore(intl, pct);
    if (!isNum(then) || !isNum(pct)) return;
    compare.push({ label, value: then, diff: intl - then, pct });
  };
  if (!s.spotOnly) add("전일", s.krwChangePct);
  const pc = periodChanges(s.gramHistory);
  add("1개월 전", pc.d30);
  add("1년 전", pc.d365);
  const g = d.metals.gold;
  return {
    w,
    intl,
    retail: retailRange(intl, SILVER_RETAIL),
    compare,
    goldValue: g ? g.krwPerGram * w.grams : undefined,
    goldHref: GOLD_COUNTERPART[w.slug],
    sterling: intl * 0.925,
    asOf: Math.max(s.time, d.usdkrw.time) || d.status.fetchedAt,
  };
}

export function silverWeightH1(w: SilverWeightDef, v: SilverWeightView | null): string {
  const head = w.scene === "bar1kg" ? "은 1kg·실버바 1kg 가격 오늘" : `${w.label} 가격 오늘`;
  return v ? `${head} — 국제시세 환산 ${won(v.intl)}` : head;
}

export function silverWeightTitle(w: SilverWeightDef, v: SilverWeightView | null): string {
  const name = w.scene === "bar1kg" ? "은 1kg(실버바 1kg)" : w.label;
  if (!v) return `${name} 가격 — 오늘 국제시세 환산과 살 때·팔 때 시세`;
  return `${name} 가격 — 오늘 국제시세 환산 약 ${won(v.intl)} (살 때 ${wonRound(v.retail.buyLow)}~·추정)`;
}

export function silverWeightDescription(w: SilverWeightDef, v: SilverWeightView | null): string {
  if (!v) return `${w.label}(${w.weightText})의 국제시세 환산 가격과 살 때·팔 때 추정 범위, 같은 무게 금과의 비교를 제공합니다.`;
  return `${fmtKstDate(v.asOf)} 기준 ${mj(w.label, "은/는")} 국제시세 환산 약 ${won(v.intl)}(${w.weightText}). 살 때 약 ${rangeText(v.retail.buyLow, v.retail.buyHigh)}, 팔 때 약 ${rangeText(v.retail.sellLow, v.retail.sellHigh)}(추정)과 전일·1개월·1년 전 비교.`;
}

export interface SilverWeightContent {
  summary: [string, string, string];
  notes: Insight[];
  faq: FaqItem[];
}

function silverSceneNote(v: SilverWeightView, s: MetalQuote): Insight {
  const w = v.w;
  const r = v.retail;
  const gap = mid(r).buy - mid(r).sell;
  switch (w.scene) {
    case "don":
      return {
        kind: "context",
        tone: "flat",
        title: "은수저·은반지는 대개 925(스털링 실버)",
        body: `은 1돈(${DON_GRAMS}g) 순은의 국제시세 환산가는 ${won(v.intl)}입니다. 은수저·은반지·은목걸이는 순도 92.5%(925)인 경우가 많아 같은 1돈이라도 은 함량 가치는 약 ${won(v.sterling)}이고, 세공품은 살 때 공임이 붙고 팔 때 공제가 커서 실제 거래 금액과 환산가의 차이가 큽니다.`,
      };
    case "nyang":
      return {
        kind: "context",
        tone: "flat",
        title: "10돈 = 1냥 = 37.5g",
        body: `전통 단위로 10돈은 1냥이고 무게는 37.5g입니다. 은 1냥의 국제시세 환산가는 약 ${won(v.intl)}이며, 은 1돈 환산가(${won(s.krwPerDon)})의 10배입니다. 은 주화(1온스 ≈ ${fmtNum(TROY_OZ_GRAMS, 1)}g)는 이보다 조금 가볍습니다.`,
      };
    case "bar100":
      return {
        kind: "context",
        tone: "flat",
        title: "100g 실버바는 g당 프리미엄이 큰 편",
        body: `${mj(w.label, "은/는")} 소액으로 살 수 있는 실버바 단위입니다. 제조·포장 비용이 무게와 상관없이 들기 때문에 1kg 바보다 g당 프리미엄이 큰 경우가 많습니다. 오늘 추정으로 살 때와 팔 때 중간값 차이는 약 ${wonRound(gap)}이며, 이 차이를 넘는 가격 변동이 있어야 실물 거래 비용을 메울 수 있습니다(추정).`,
      };
    case "bar1kg":
      return {
        kind: "context",
        tone: "flat",
        title: "실버바 1kg, 부가세와 매입 공제를 함께 보세요",
        body: `실버바 1kg의 국제시세 환산가는 약 ${won(v.intl)}입니다. 살 때 부가가치세 10%와 프리미엄이 붙고 팔 때 매입 공제가 빠져, 오늘 추정으로 살 때·팔 때 중간값 차이는 약 ${wonRound(gap)}(살 때 중간값의 ${fmtNum((gap / mid(r).buy) * 100, 0)}%)입니다. 1kg 바는 부피가 커서 보관 장소도 함께 고려하게 됩니다.`,
      };
  }
}

export function buildSilverWeightContent(d: MetalsData, v: SilverWeightView): SilverWeightContent | null {
  const s = d.metals.silver;
  if (!s) return null;
  const w = v.w;
  const r = v.retail;
  const date = fmtKstDate(v.asOf);
  const day = v.compare.find((c) => c.label === "전일");
  const month = v.compare.find((c) => c.label === "1개월 전");
  const year = v.compare.find((c) => c.label === "1년 전");

  let dayLine: string;
  if (!day) dayLine = `전일 대비 변동은 계산하지 못했습니다. 국제 은 온스당 ${fmtUsd(s.usd)}, 원/달러 환율 ${fmtRate(d.usdkrw.price)}을 반영한 값입니다.`;
  else {
    const dd = dirOf(day.pct);
    dayLine =
      dd === "flat"
        ? `전일과 비교한 변동은 ${fmtPct(day.pct)}로 ${w.label} 기준 ${signedWon(day.diff)} 차이입니다. 국제 은값과 원/달러 환율 변동이 함께 반영된 값입니다.`
        : `전일보다 ${fmtPct(Math.abs(day.pct), 2, false)} ${dd === "up" ? "올라" : "내려"} ${w.label} 기준 ${won(Math.abs(day.diff))} ${dd === "up" ? "비싸졌습니다" : "싸졌습니다"}. 국제 은(온스당 ${fmtUsd(s.usd)})과 원/달러 환율(${fmtRate(d.usdkrw.price)})이 함께 반영됐습니다.`;
  }

  const summary: [string, string, string] = [
    `${date} 기준 ${w.label}(${w.weightText})${mj(w.label, "은/는").slice(w.label.length)} 국제시세 환산 약 ${won(v.intl)}입니다.`,
    dayLine,
    `${w.scene === "don" || w.scene === "nyang" ? "순은 실물로" : "실버바로"} 살 때는 약 ${rangeText(r.buyLow, r.buyHigh)}, 팔 때는 약 ${rangeText(r.sellLow, r.sellHigh)} 범위를 참고할 수 있습니다(추정, 부가세 10%·프리미엄 반영).`,
  ];

  const notes: Insight[] = [silverSceneNote(v, s)];
  if (month || year) {
    const parts = [month, year]
      .filter((c): c is CompareRow => Boolean(c))
      .map((c) => `${c.label} 약 ${won(c.value)}보다 ${dirOf(c.pct) === "flat" ? "거의 같은 수준" : `${won(Math.abs(c.diff))}(${fmtPct(c.pct)}) ${c.diff > 0 ? "높은 수준" : "낮은 수준"}`}`);
    notes.push({
      kind: "context",
      tone: "flat",
      title: `${w.label} 환산가, 기간별로 보면`,
      body: `지금 ${w.label} 환산가 ${won(v.intl)}은 ${parts.join(", ")}입니다. 지난 변동은 앞으로의 은값 방향을 뜻하지 않습니다.`,
    });
  }
  if (isNum(v.goldValue) && v.goldValue > 0) {
    notes.push({
      kind: "context",
      tone: "flat",
      title: `같은 무게 금은 약 ${won(v.goldValue)}`,
      body: `${w.label.replace(/^은 /, "")} 기준 순금의 국제시세 환산가는 약 ${won(v.goldValue)}으로 은의 약 ${fmtNum(v.goldValue / v.intl, 1)}배입니다(금은비). 금은 살 때·팔 때 차이가 은보다 작은 편이어서 같은 무게라도 거래 비용 구조가 다릅니다.`,
    });
  }

  const faq: FaqItem[] = [
    {
      q: `${w.label} 가격은 오늘 얼마인가요?`,
      a: `${date} 기준 국제 은값과 원/달러 환율로 환산한 ${w.label}(${w.weightText}) 가격은 약 ${won(v.intl)}입니다. 부가세·프리미엄·수수료가 빠진 값이어서 판매처 고시가와 다릅니다.`,
    },
    {
      q: `${mj(w.label, "을/를")} 사려면 얼마가 드나요?`,
      a: `부가가치세 10%와 통상 프리미엄을 더하면 약 ${rangeText(r.buyLow, r.buyHigh)}입니다(추정, 환산가의 ${fmtNum(SILVER_RETAIL.buyLow * 100, 0)}~${fmtNum(SILVER_RETAIL.buyHigh * 100, 0)}%). 제조사·판매처·수량에 따라 프리미엄이 다릅니다.`,
    },
    {
      q: `${mj(w.label, "을/를")} 팔면 얼마 받나요?`,
      a: `순은 기준으로 약 ${rangeText(r.sellLow, r.sellHigh)}을 참고할 수 있습니다(추정). 살 때 낸 부가세는 돌려받지 못하고, 925 은제품은 은 함량이 92.5%(약 ${won(v.sterling)} 상당)여서 매입가가 더 낮을 수 있습니다.`,
    },
    {
      q: w.scene === "don" || w.scene === "nyang" ? `${mj(w.label, "은/는")} 몇 그램인가요?` : `${mj(w.label, "은/는")} 몇 돈인가요?`,
      a: `1돈은 ${DON_GRAMS}g이므로 ${mj(w.label, "은/는")} ${gramsText(w.grams)}, ${fmtNum(w.grams / DON_GRAMS, 2).replace(/\.?0+$/, "")}돈이고 약 ${fmtNum(w.grams / TROY_OZ_GRAMS, 2)}트로이온스입니다.${w.scene === "nyang" ? " 10돈은 1냥과 같습니다." : ""}`,
    },
  ];
  if (month) {
    faq.push({
      q: `${w.label} 가격은 한 달 전과 비교해 어떤가요?`,
      a: `1개월 전 환산가는 약 ${won(month.value)}이었고 지금은 약 ${won(v.intl)}으로 ${dirOf(month.pct) === "flat" ? "거의 같습니다" : `${won(Math.abs(month.diff))}(${fmtPct(month.pct)}) ${month.diff > 0 ? "높습니다" : "낮습니다"}`}. 지난 변동은 앞으로의 은값 방향을 뜻하지 않습니다.`,
    });
  }
  return { summary, notes, faq };
}

/* ───────────────────────────── platinum / palladium ───────────────────────────── */

const PGM_INFO: Record<PgmKey, { use: string; jewelry: string; volWhy: string; supply: string }> = {
  platinum: {
    use: "디젤차 배기가스 촉매, 화학·석유 정제 촉매, 수소 연료전지, Pt950 등 보석",
    jewelry: "백금 반지는 보통 Pt950(백금 함량 95%)이나 Pt900(90%)으로 표시합니다. 흔히 '화이트골드'라고 부르는 제품은 금 합금이어서 백금과 다릅니다.",
    volWhy: "백금은 자동차 촉매 등 산업 수요 비중이 커서 경기와 자동차 생산 전망에 민감한 편입니다.",
    supply: "공급은 남아프리카공화국 비중이 큽니다.",
  },
  palladium: {
    use: "가솔린차 배기가스 촉매(수요의 대부분), 전자 부품, 치과용 합금",
    jewelry: "팔라듐은 화이트골드 합금 재료나 일부 보석에 쓰이지만, 국내 실물 거래는 금·은·백금보다 드물어 매입처를 찾기 어려울 수 있습니다.",
    volWhy: "팔라듐은 수요가 가솔린차 촉매에 몰려 있고 시장 규모가 작아 가격 변동이 큰 편입니다.",
    supply: "공급은 러시아와 남아프리카공화국 비중이 큽니다.",
  },
};

export function buildPgmContent(d: MetalsData, key: PgmKey, v: MetalView | null = buildMetalView(d, key)): PageContent | null {
  if (!v) return null;
  const m = v.m;
  const def = v.def;
  const info = PGM_INFO[key];
  const fx = d.usdkrw;
  const date = fmtKstDate(v.asOf);
  const g = d.metals.gold;
  const donR = retailRange(m.krwPerDon, PGM_RETAIL);
  const gR = retailRange(m.krwPerGram * 10, PGM_RETAIL);
  const vsGold = g ? m.usd / g.usd : undefined;
  const dayTail = m.spotOnly ? "전일 대비 변동은 계산하지 못했습니다." : `전일 대비 ${dayWord(m.krwChangePct)}.`;
  const nameJ = josa(def.name, "은/는");

  const goldLine = isNum(vsGold)
    ? vsGold >= 1
      ? `지금 ${nameJ} 같은 무게 금보다 약 ${fmtNum(vsGold, 2)}배 비쌉니다(국제시세 기준).`
      : `지금 ${nameJ} 같은 무게 금 가격의 약 ${fmtNum(vsGold * 100, 0)}% 수준입니다(국제시세 기준, 금 1돈 ${won(g!.krwPerDon)}).`
    : `${def.name} 10g을 실물로 살 때는 약 ${rangeText(gR.buyLow, gR.buyHigh)}으로 추정됩니다.`;

  const summary: [string, string, string] = [
    `${date} 기준 ${def.name} 1g의 국제시세 환산가는 ${won(m.krwPerGram)}, 1돈(${DON_GRAMS}g)은 ${won(m.krwPerDon)}으로 ${dayTail}`,
    driverSentence(def.intlName, m, fx),
    goldLine,
  ];

  const insights: Insight[] = [
    {
      kind: "why",
      tone: m.spotOnly ? "flat" : dirOf(m.krwChangePct),
      title: m.spotOnly ? `${def.intlName} 온스당 ${fmtUsd(m.usd)}` : `${def.intlName} ${fmtPct(m.usdChangePct)} · 원화 환산 ${fmtPct(m.krwChangePct)}`,
      body: `국내 ${def.name} 환산가는 ${def.intlName} 가격(달러/트로이온스)×원/달러 환율÷${fmtNum(TROY_OZ_GRAMS, 2)}g으로 계산합니다. ${driverSentence(def.intlName, m, fx)}`,
    },
  ];
  const t = trendInsight(v);
  if (t) insights.push(t);
  insights.push({
    kind: "context",
    tone: "flat",
    title: `${josa(def.name, "은/는")} 어디에 쓰이나`,
    body: `주요 용도는 ${info.use}입니다. ${info.supply} 그래서 금처럼 안전자산 수요만으로 움직이기보다 자동차·산업 경기와 공급 차질 소식에 크게 반응하는 경우가 많습니다.`,
  });
  const vi = volInsight(v, info.volWhy);
  if (vi) insights.push(vi);

  const fxPer1 = m.krwPerDon * 0.01;
  const impacts: Impact[] = [
    {
      audience: `${def.name} 제품을 팔 계획이라면`,
      title: `${def.name} 1돈 팔 때 예상 ${rangeText(donR.sellLow, donR.sellHigh)} (순도 99.9% 기준)`,
      metric: `1돈 환산 ${won(m.krwPerDon)}`,
      body: `${info.jewelry} 순도가 낮을수록 함량만큼 환산가가 줄고(Pt950 1돈 함량 가치 약 ${won(m.krwPerDon * 0.95)}), 세공품은 매입 공제가 커서 실제 매입가는 추정 범위보다 낮을 수 있습니다.`,
      sentiment: "neutral",
    },
    {
      audience: `${def.name} 바를 살 계획이라면`,
      title: `${def.name} 10g 살 때 예상 ${rangeText(gR.buyLow, gR.buyHigh)}`,
      metric: `10g 환산 ${won(m.krwPerGram * 10)}`,
      body: `국제시세 환산가에 부가가치세 10%와 프리미엄을 더한 추정 범위(환산가의 ${fmtNum(PGM_RETAIL.buyLow * 100, 0)}~${fmtNum(PGM_RETAIL.buyHigh * 100, 0)}%)입니다. 국내 유통량이 적어 판매처에 따라 차이가 클 수 있습니다.${isNum(v.periods.d30) ? ` 1g 환산가는 한 달 전보다 ${moveSentence(v.periods.d30)}.` : ""}`,
      sentiment: !isNum(v.periods.d30) || dirOf(v.periods.d30) === "flat" ? "neutral" : v.periods.d30 > 0 ? "negative" : "positive",
    },
    {
      audience: "환율 영향이 궁금하다면",
      title: `원/달러 환율 1% 변동 시 ${def.name} 1돈 약 ${wonRound(fxPer1)} 변동`,
      metric: `오늘 환율 ${fmtPct(isNum(fx.changePct) ? fx.changePct : 0)}`,
      body: `${def.name} 환산가는 국제 가격과 환율을 곱한 값이어서 국제 가격이 그대로여도 환율이 1% 오르면 1돈 기준 약 ${wonRound(fxPer1)} 오릅니다.`,
      sentiment: "neutral",
      href: "/exchange/usd",
    },
  ];

  const faq: FaqItem[] = [
    {
      q: `오늘 ${def.name} 1g 가격은 얼마인가요?`,
      a: `${date} 기준 ${def.intlName}(온스당 ${fmtUsd(m.usd)})과 원/달러 환율(${fmtRate(fx.price)})로 환산한 ${def.name} 1g은 약 ${won(m.krwPerGram)}, 1돈(${DON_GRAMS}g)은 약 ${won(m.krwPerDon)}입니다. 부가세·프리미엄·수수료가 빠진 값입니다.`,
    },
    {
      q: `${nameJ} 금보다 비싼가요?`,
      a: isNum(vsGold)
        ? `지금 국제시세로는 ${def.name} 온스당 ${fmtUsd(m.usd)}, 금 ${fmtUsd(g!.usd)}로 ${vsGold >= 1 ? `${josa(def.name, "이/가")} 약 ${fmtNum(vsGold, 2)}배 비쌉니다` : `${josa(def.name, "이/가")} 금의 약 ${fmtNum(vsGold * 100, 0)}% 수준입니다`}. 두 금속의 가격 순위는 시기에 따라 바뀌어 왔습니다.`
        : `금 시세를 불러오지 못해 지금은 비교하지 못했습니다. ${def.name} 온스당 가격은 ${fmtUsd(m.usd)}입니다.`,
    },
    {
      q: `${josa(def.name, "을/를")} 실물로 살 때 부가세가 붙나요?`,
      a: `국내에서 ${def.name} 바·제품을 살 때는 부가가치세 10%가 붙고 되팔 때 돌려받지 못합니다. 그래서 오늘 추정으로 1돈을 사서 바로 팔면 살 때 중간값 ${wonRound(mid(donR).buy)}과 팔 때 중간값 ${wonRound(mid(donR).sell)}의 차이만큼 비용이 생깁니다(추정).`,
    },
    {
      q: `${def.name} 가격은 왜 움직이나요?`,
      a: `${def.intlName} 가격은 주요 용도(${info.use})의 수요 전망과 공급 여건에 크게 좌우됩니다. ${info.supply} 국내 환산가는 여기에 원/달러 환율이 곱해지므로 환율 변동도 함께 반영됩니다.`,
    },
  ];
  return { summary, insights, impacts, faq };
}

export function pgmMetaLead(d: MetalsData, key: PgmKey): string | null {
  const m = d.metals[key];
  if (!m) return null;
  const name = METAL_DEFS[key].name;
  const date = fmtKstDate(Math.max(m.time, d.usdkrw.time) || d.status.fetchedAt);
  return `${date} ${name} 1g 국제시세 환산 ${won(m.krwPerGram)}${m.spotOnly ? "" : `(${fmtPct(m.krwChangePct)})`}, 1돈 ${won(m.krwPerDon)}, 국제 ${name} 온스당 ${fmtUsd(m.usd)}.`;
}

/* ───────────────────────────── hub ───────────────────────────── */

export interface MetalReturnRow {
  key: MetalKey;
  name: string;
  d30?: number;
  d365?: number;
  krwD365?: number;
}

/** 1개월·1년 수익률(달러 기준, 원화 환산 1년) from history. Metals without history are omitted. */
export function metalReturns(d: MetalsData): MetalReturnRow[] {
  return METAL_ORDER.flatMap((key) => {
    const m = d.metals[key];
    if (!m || m.usdHistory.length < 2) return [];
    const pu = periodChanges(m.usdHistory);
    const pk = periodChanges(m.gramHistory);
    if (!isNum(pu.d30) && !isNum(pu.d365)) return [];
    return [{ key, name: METAL_DEFS[key].name, d30: pu.d30, d365: pu.d365, krwD365: pk.d365 }];
  });
}

/** 금·은 1년 수익률 비교 문장 (둘 다 있을 때만). */
export function goldVsSilverLine(rows: MetalReturnRow[]): string | null {
  const g = rows.find((r) => r.key === "gold");
  const s = rows.find((r) => r.key === "silver");
  if (!g || !s || !isNum(g.d365) || !isNum(s.d365)) return null;
  const diff = s.d365 - g.d365;
  const lead =
    Math.abs(diff) < 0.5 ? "두 금속의 1년 수익률이 거의 같았습니다" : diff > 0 ? `은이 금보다 ${fmtNum(Math.abs(diff), 1)}%포인트 더 높았습니다` : `금이 은보다 ${fmtNum(Math.abs(diff), 1)}%포인트 더 높았습니다`;
  return `최근 1년 국제시세(달러) 기준 금 ${fmtPct(g.d365, 1)}, 은 ${fmtPct(s.d365, 1)}로 ${lead}.`;
}

export interface HubContent {
  summary: [string, string, string];
  faq: FaqItem[];
}

export function buildMetalsHubContent(d: MetalsData): HubContent {
  const avail = METAL_ORDER.filter((k) => d.metals[k]);
  const date = fmtKstDate(d.status.fetchedAt || d.usdkrw.time);
  const parts = avail.map((k) => {
    const m = d.metals[k]!;
    return `${METAL_DEFS[k].name} 1g ${won(m.krwPerGram)}`;
  });
  const movers = avail.filter((k) => !d.metals[k]!.spotOnly);
  let line2: string;
  if (movers.length) {
    const sorted = [...movers].sort((a, b) => d.metals[b]!.krwChangePct - d.metals[a]!.krwChangePct);
    const top = sorted[0];
    const bot = sorted[sorted.length - 1];
    const tm = d.metals[top]!;
    const bm = d.metals[bot]!;
    line2 =
      sorted.length === 1 || top === bot
        ? `원화 환산 전일 대비 ${METAL_DEFS[top].name} 변동률은 ${fmtPct(tm.krwChangePct)}입니다(원/달러 ${fmtRate(d.usdkrw.price)}).`
        : `원화 환산 전일 대비 변동률은 ${METAL_DEFS[top].name}(${fmtPct(tm.krwChangePct)})이 가장 높고 ${METAL_DEFS[bot].name}(${fmtPct(bm.krwChangePct)})이 가장 낮습니다(원/달러 ${fmtRate(d.usdkrw.price)}).`;
  } else line2 = `원/달러 환율 ${fmtRate(d.usdkrw.price)}을 적용했으며 전일 대비 변동은 계산하지 못했습니다.`;
  const gvs = goldVsSilverLine(metalReturns(d));
  const line3 =
    gvs ??
    (isNum(d.goldSilverRatio)
      ? `금은비는 ${fmtNum(d.goldSilverRatio, 1)}로, 금 1온스로 은 ${fmtNum(d.goldSilverRatio, 1)}온스를 살 수 있습니다.`
      : "실물 귀금속을 살 때는 부가세 10%가 붙고 팔 때 매입 공제가 빠지므로 환산가와 실제 거래 가격이 다릅니다.");
  const summary: [string, string, string] = [
    parts.length ? `${date} 기준 국제시세 환산가는 ${parts.join(", ")}입니다.` : `${date} 기준 귀금속 시세를 불러오지 못했습니다.`,
    line2,
    line3,
  ];
  const faq: FaqItem[] = [
    {
      q: "귀금속 시세는 어떻게 계산하나요?",
      a: `국제 시세(달러/트로이온스)에 원/달러 환율(지금 ${fmtRate(d.usdkrw.price)})을 곱하고 1트로이온스(${fmtNum(TROY_OZ_GRAMS, 2)}g)로 나눠 1g 가격을 구합니다. 1돈은 ${DON_GRAMS}g입니다. 부가세·프리미엄·수수료가 빠진 환산가여서 판매처 고시가와 다릅니다.`,
    },
    {
      q: "금·은·백금·팔라듐 중 무엇이 가장 비싼가요?",
      a: avail.length
        ? `지금 국제시세 1g 기준으로 ${[...avail]
            .sort((a, b) => d.metals[b]!.krwPerGram - d.metals[a]!.krwPerGram)
            .map((k) => `${METAL_DEFS[k].name} ${won(d.metals[k]!.krwPerGram)}`)
            .join(" > ")} 순입니다. 순위는 시기에 따라 바뀝니다.`
        : "지금은 시세를 불러오지 못해 비교하지 못했습니다.",
    },
    {
      q: "실물 귀금속을 살 때 세금이 붙나요?",
      a: "국내에서 금·은·백금 등 실물 귀금속을 살 때는 부가가치세 10%가 붙고 되팔 때 돌려받지 못합니다. KRX 금시장의 금현물처럼 장내에서 거래하면 부가세가 없지만 실물로 인출할 때 부가세가 붙습니다. 세법은 바뀔 수 있으니 거래 전 확인하세요.",
    },
  ];
  return { summary, faq };
}

/* ───────────────────────────── links & sitemap ───────────────────────────── */

export const METALS_LINKS: Array<{ href: string; label: string }> = [
  { href: "/precious-metals", label: "귀금속 시세 한눈에" },
  { href: "/gold", label: "오늘 금시세" },
  { href: "/silver", label: "오늘 은시세" },
  { href: "/platinum", label: "오늘 백금 시세" },
  { href: "/palladium", label: "팔라듐 시세" },
];

export function silverWeightLinks(): Array<{ href: string; label: string }> {
  return SILVER_WEIGHTS.map((w) => ({ href: silverWeightPath(w), label: w.scene === "bar1kg" ? "실버바 1kg 가격" : `${w.label} 가격` }));
}

export interface MetalsSitemapEntry {
  path: string;
  changeFrequency: "hourly" | "daily";
  priority: number;
}

/** Every URL added by the precious-metals pages (for src/app/sitemap.ts). */
export function metalsSitemapEntries(): MetalsSitemapEntry[] {
  return [
    { path: "/precious-metals", changeFrequency: "hourly", priority: 0.7 },
    { path: "/silver", changeFrequency: "hourly", priority: 0.8 },
    { path: "/platinum", changeFrequency: "hourly", priority: 0.6 },
    { path: "/palladium", changeFrequency: "hourly", priority: 0.6 },
    ...SILVER_WEIGHTS.map((w) => ({ path: silverWeightPath(w), changeFrequency: "hourly" as const, priority: w.scene === "bar1kg" || w.scene === "don" ? 0.7 : 0.6 })),
  ];
}
