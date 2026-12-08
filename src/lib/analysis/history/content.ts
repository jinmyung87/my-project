/**
 * Text builders for /history and /what-if. Pure functions of the data: every sentence is derived from
 * the series (dates, highs, lows, changes), so each page says something different. No advice wording.
 */
import type { FaqItem } from "../contracts";
import { fmtKrw, fmtKrwUnit, fmtNum, fmtPct, isNum } from "../../format";
import type { Point } from "../../types";
import { HISTORY_ASSETS, WHAT_IF_AMOUNT, type HistoryAssetDef, type HistoryAssetId } from "./assets";
import {
  cagr,
  highLow,
  kstYmd,
  maxDrawdown,
  monthlyStats,
  pointsOfYear,
  simulate,
  dayOfYmd,
  yearlyStats,
  type PeriodStat,
  type Simulation,
} from "./stats";

const DIGIT_BATCHIM = [true, true, false, true, false, false, true, true, true, false]; // 영 일 이 삼 사 오 육 칠 팔 구

function lastChar(word: string): number {
  const s = word.replace(/[\s)\]"']+$/g, "");
  return s.charCodeAt(s.length - 1);
}

/** 조사: josa("금시세", "은/는") → "금시세는", josa("달러", "으로/로") → "달러로" */
export function josa(word: string, pair: "은/는" | "이/가" | "을/를" | "과/와" | "으로/로"): string {
  const [withB, withoutB] = pair.split("/");
  const ch = lastChar(word);
  const hangul = ch >= 0xac00 && ch <= 0xd7a3;
  let batchim = hangul ? (ch - 0xac00) % 28 !== 0 : ch >= 48 && ch <= 57 ? DIGIT_BATCHIM[ch - 48] : false;
  if (pair === "으로/로" && ((hangul && (ch - 0xac00) % 28 === 8) || ch === 49 || ch === 55 || ch === 56)) batchim = false; // ㄹ 받침
  return `${word}${batchim ? withB : withoutB}`;
}

export const PAST_NOT_FUTURE = "과거 수익률은 미래 수익을 보장하지 않습니다.";
export const NOT_ADVICE = "과거 데이터로 계산한 참고 정보이며 투자 권유가 아닙니다.";

/* ───────────────────────────── Formatting ───────────────────────────── */

/** Value in the asset's display unit: "512,340원/돈", "1,312.78원", "2,456.12pt" */
export function fmtValue(def: HistoryAssetDef, v: number | null | undefined): string {
  if (!isNum(v)) return "-";
  if (def.currency === "pt") return `${fmtNum(v, 2)}pt`;
  if (def.kind === "krw" || def.kind === "jpy100") return `${fmtNum(v, 2)}원${def.suffix}`;
  return `${fmtKrw(v)}${def.suffix}`;
}

/** Same as fmtValue but without the unit suffix (tables with a unit caption). */
export function fmtValueShort(def: HistoryAssetDef, v: number | null | undefined): string {
  if (!isNum(v)) return "-";
  if (def.currency === "pt" || def.kind === "krw" || def.kind === "jpy100") return fmtNum(v, 2);
  return fmtNum(Math.round(v));
}

/** Unit caption for tables: "원/돈", "원", "원/100엔", "pt" */
export function unitCaption(def: HistoryAssetDef): string {
  return def.currency === "pt" ? "pt" : `원${def.suffix}`;
}

/** "2020년 8월 7일" (KST) */
export function fmtDateKo(t: number): string {
  const { y, m, d } = kstYmd(t);
  return `${y}년 ${m}월 ${d}일`;
}

/** "8월 7일" */
export function fmtMonthDayKo(t: number): string {
  const { m, d } = kstYmd(t);
  return `${m}월 ${d}일`;
}

function moved(pct: number, up = "올랐습니다", down = "내렸습니다", flat = "거의 그대로였습니다"): string {
  if (Math.abs(pct) < 0.05) return flat;
  return `${fmtPct(Math.abs(pct), 1, false)} ${pct > 0 ? up : down}`;
}

/** moved() + "." */
const movedS = (pct: number) => `${moved(pct)}.`;

function higherLower(pct: number): string {
  if (Math.abs(pct) < 0.05) return "비슷한 수준입니다.";
  return `${fmtPct(Math.abs(pct), 1, false)} ${pct > 0 ? "높습니다" : "낮습니다"}.`;
}

/* ───────────────────────────── Asset page (/history/<asset>) ───────────────────────────── */

export interface AssetHistoryContent {
  h1: string;
  title: string;
  description: string;
  summary: [string, string, string];
  years: PeriodStat[];
  high: { t: number; v: number };
  low: { t: number; v: number };
  latest: { t: number; v: number };
  fromHighPct: number;
  totalPct: number;
  cagrPct?: number;
  upYears: number;
  bestYear?: PeriodStat;
  worstYear?: PeriodStat;
  facts: string[];
  faq: FaqItem[];
}

export function buildAssetHistoryContent(def: HistoryAssetDef, display: Point[], publishedYears: number[]): AssetHistoryContent | null {
  const hl = highLow(display);
  if (!hl || display.length < 2) return null;
  const pub = new Set(publishedYears);
  const years = yearlyStats(display).filter((s) => pub.has(s.key));
  const first = display[0];
  const last = display[display.length - 1];
  const latest = { t: last[0], v: last[1] };
  const fromHighPct = (last[1] / hl.high.v - 1) * 100;
  const totalPct = (last[1] / first[1] - 1) * 100;
  const spanYears = (last[0] - first[0]) / (365.25 * 86400);
  const cagrPct = cagr(first[1], last[1], spanYears);
  const withYoY = years.filter((y) => isNum(y.periodChangePct));
  const full = withYoY.filter((y) => y.last.t !== last[0]); // completed years only (the current year is partial)
  const ranked = [...(full.length ? full : withYoY)].sort((a, b) => b.periodChangePct! - a.periodChangePct!);
  const bestYear = ranked[0];
  const worstYear = ranked.length > 1 ? ranked[ranked.length - 1] : undefined;
  const upYears = withYoY.filter((y) => (y.periodChangePct ?? 0) > 0).length;
  const firstYear = years[0]?.key ?? kstYmd(first[0]).y;
  const since = `${fmtDateKo(first[0])} 이후`;
  const pn = def.priceName;

  const h1 = `${pn} 과거 시세 — 역대 최고가·연도별 추이`;
  const title = `${pn} 과거 시세 · 역대 최고가 · 연도별 ${def.currency === "pt" ? "지수" : "가격"} (${firstYear}~${kstYmd(last[0]).y})`;
  const description = `${pn} 역대 최고가는 ${fmtDateKo(hl.high.t)} ${fmtValue(def, hl.high.v)}, 최저가는 ${fmtDateKo(hl.low.t)} ${fmtValue(def, hl.low.v)}입니다. ${firstYear}년부터 연도별 평균·고가·저가·연간 등락률과 장기 차트를 한눈에 봅니다.`;

  const athLine = fromHighPct > -0.5
    ? `${fmtDateKo(latest.t)} ${josa(fmtValue(def, latest.v), "으로/로")} 데이터 기간 최고가 부근에 있습니다.`
    : `${fmtDateKo(latest.t)} ${josa(fmtValue(def, latest.v), "으로/로")} 최고가보다 ${fmtPct(Math.abs(fromHighPct), 1, false)} 낮습니다.`;

  const summary: [string, string, string] = [
    `${since} ${josa(pn, "은/는")} ${fmtDateKo(hl.high.t)} ${josa(fmtValue(def, hl.high.v), "으로/로")} 가장 높았고, ${fmtDateKo(hl.low.t)} ${josa(fmtValue(def, hl.low.v), "으로/로")} 가장 낮았습니다.`,
    bestYear
      ? `연간 등락률이 가장 컸던 해는 ${bestYear.key}년(${fmtPct(bestYear.periodChangePct, 1)})${worstYear && worstYear.key !== bestYear.key ? `, 가장 부진했던 해는 ${worstYear.key}년(${fmtPct(worstYear.periodChangePct, 1)})` : ""}입니다.`
      : `데이터는 ${fmtDateKo(first[0])}부터 시작합니다.`,
    `현재 ${athLine}`,
  ];

  const facts: string[] = [];
  facts.push(`${fmtDateKo(first[0])} ${fmtValue(def, first[1])}에서 ${fmtDateKo(last[0])} ${fmtValue(def, last[1])}까지 ${movedS(totalPct)}${isNum(cagrPct) ? ` 연평균으로는 ${fmtPct(cagrPct, 1)}입니다.` : ""}`);
  if (withYoY.length) facts.push(`전년 말 대비 연간 등락률을 비교할 수 있는 ${withYoY.length}개 연도 중 ${upYears}개 연도는 올랐고 ${withYoY.length - upYears}개 연도는 내렸습니다.`);
  const widest = [...years].sort((a, b) => b.rangePct - a.rangePct)[0];
  if (widest) facts.push(`한 해 안에서 고가와 저가 차이가 가장 컸던 해는 ${widest.key}년으로, 저가 ${fmtValue(def, widest.low.v)}에서 고가 ${fmtValue(def, widest.high.v)}까지 ${fmtPct(widest.rangePct, 1, false)} 벌어졌습니다.`);
  const mdd = maxDrawdown(display);
  if (mdd && mdd.pct < -1) {
    facts.push(
      `데이터 기간의 최대 낙폭은 ${fmtDateKo(mdd.peak.t)} 고점에서 ${fmtDateKo(mdd.trough.t)} 저점까지 ${fmtPct(mdd.pct, 1)}였고, ${mdd.recovered ? `${fmtDateKo(mdd.recovered.t)}에 이전 고점을 회복했습니다.` : "아직 그 고점을 회복하지 못했습니다."}`,
    );
  }

  const faq: FaqItem[] = [
    {
      q: `${pn} 역대 최고가는 언제였나요?`,
      a: `${since} 일별 종가 기준 최고가는 ${fmtDateKo(hl.high.t)}의 ${fmtValue(def, hl.high.v)}입니다. ${fromHighPct > -0.5 ? "최근 종가가 이 최고가 부근입니다." : `최근 종가(${fmtDateKo(latest.t)}) ${josa(fmtValue(def, latest.v), "은/는")} 최고가보다 ${fmtPct(Math.abs(fromHighPct), 1, false)} 낮습니다.`}`,
    },
    {
      q: `${pn} 역대 최저가는 얼마였나요?`,
      a: `같은 기간 최저가는 ${fmtDateKo(hl.low.t)}의 ${fmtValue(def, hl.low.v)}이고, 최근 종가는 그보다 ${fmtPct((last[1] / hl.low.v - 1) * 100, 1, false)} 높습니다.`,
    },
    {
      q: `특정 날짜의 ${pn}는 어떻게 찾나요?`,
      a: `과거 시세 조회 도구에서 자산과 날짜를 고르면 그날의 종가(휴장일이면 직전 거래일 종가)와 현재 대비 변동률을 보여 줍니다. 연도별 페이지에서는 월별 평균·고가·저가를 볼 수 있습니다.`,
    },
    { q: "데이터 기준은 무엇인가요?", a: def.note },
  ];
  return { h1, title, description, summary, years, high: hl.high, low: hl.low, latest, fromHighPct, totalPct, cagrPct, upYears, bestYear, worstYear, facts, faq };
}

/* ───────────────────────────── Year page (/history/<asset>/<year>) ───────────────────────────── */

export interface YearContent {
  h1: string;
  title: string;
  description: string;
  stat: PeriodStat;
  prev?: PeriodStat;
  months: PeriodStat[];
  partial: boolean;
  latest: { t: number; v: number };
  vsTodayPct: number;
  avgRank: number;
  yearCount: number;
  summary: [string, string, string];
  facts: string[];
  faq: FaqItem[];
}

export function buildYearContent(def: HistoryAssetDef, display: Point[], year: number, publishedYears: number[]): YearContent | null {
  const pts = pointsOfYear(display, year);
  if (pts.length < 2) return null;
  const all = yearlyStats(display);
  const stat = all.find((s) => s.key === year);
  if (!stat) return null;
  const prev = all.find((s) => s.key === year - 1);
  const months = monthlyStats(display, year, prev?.last.v);
  const last = display[display.length - 1];
  const latest = { t: last[0], v: last[1] };
  const partial = kstYmd(stat.last.t).m < 12 || kstYmd(stat.first.t).m > 1;
  const isCurrent = stat.last.t === last[0];
  const vsTodayPct = (latest.v / stat.avg - 1) * 100;
  const pub = all.filter((s) => publishedYears.includes(s.key));
  const avgRank = [...pub].sort((a, b) => b.avg - a.avg).findIndex((s) => s.key === year) + 1;
  const pn = def.priceName;
  const yt = `${year}년 ${pn}`;

  const bestM = months.filter((m) => isNum(m.periodChangePct)).sort((a, b) => b.periodChangePct! - a.periodChangePct!);
  const upMonths = months.filter((m) => (m.periodChangePct ?? 0) > 0).length;
  const startLabel = kstYmd(stat.first.t).m === 1 ? "연초" : `${fmtMonthDayKo(stat.first.t)}`;
  const endLabel = isCurrent ? `${fmtMonthDayKo(stat.last.t)} 현재` : kstYmd(stat.last.t).m === 12 ? "연말" : fmtMonthDayKo(stat.last.t);

  const h1 = `${yt} — 월별 ${def.currency === "pt" ? "지수" : "시세"}·최고가·최저가`;
  const title = `${yt} 월별 평균·최고가·최저가${def.unitName ? ` (${def.unitName} 기준)` : ""}`;
  const description = `${josa(yt, "은/는")} ${startLabel} ${fmtValue(def, stat.first.v)}에서 ${endLabel} ${josa(fmtValue(def, stat.last.v), "으로/로")} ${fmtPct(stat.changePct, 1)} 움직였습니다. 연중 최고 ${fmtValue(def, stat.high.v)}(${fmtMonthDayKo(stat.high.t)}), 최저 ${fmtValue(def, stat.low.v)}(${fmtMonthDayKo(stat.low.t)}), 평균 ${fmtValue(def, stat.avg)}. 월별 표와 지금 시세 비교.`;

  const summary: [string, string, string] = [
    `${josa(yt, "은/는")} ${startLabel} ${fmtValue(def, stat.first.v)}에서 ${endLabel} ${josa(fmtValue(def, stat.last.v), "으로/로")} ${movedS(stat.changePct)}`,
    `연중 최고가는 ${fmtMonthDayKo(stat.high.t)} ${fmtValue(def, stat.high.v)}, 최저가는 ${fmtMonthDayKo(stat.low.t)} ${josa(fmtValue(def, stat.low.v), "으로/로")} 고저 차이가 ${fmtPct(stat.rangePct, 1, false)}였습니다.`,
    isCurrent
      ? `올해 평균은 ${fmtValue(def, stat.avg)}이고, 최근 종가는 평균보다 ${higherLower(vsTodayPct)}`
      : `지금(${fmtDateKo(latest.t)}) ${josa(fmtValue(def, latest.v), "은/는")} ${year}년 평균 ${fmtValue(def, stat.avg)}보다 ${higherLower(vsTodayPct)}`,
  ];

  const facts: string[] = [];
  if (prev && isNum(stat.periodChangePct)) {
    facts.push(`${year - 1}년 마지막 종가 ${josa(fmtValue(def, prev.last.v), "과/와")} 비교하면 ${year}년 ${isCurrent ? "최근 종가" : "마지막 종가"}는 ${movedS(stat.periodChangePct!)}`);
    const avgVsPrev = (stat.avg / prev.avg - 1) * 100;
    facts.push(`${year}년 평균은 ${year - 1}년 평균 ${fmtValue(def, prev.avg)}보다 ${higherLower(avgVsPrev)}`);
  }
  if (bestM.length >= 2) {
    const b = bestM[0];
    const w = bestM[bestM.length - 1];
    facts.push(`월간 기준으로 가장 많이 오른 달은 ${b.key}월(${fmtPct(b.periodChangePct, 1)}), 가장 많이 내린 달은 ${w.key}월(${fmtPct(w.periodChangePct, 1)})입니다. ${months.length}개월 중 ${upMonths}개월이 전월 말보다 올랐습니다.`);
  }
  if (avgRank > 0 && pub.length > 2) facts.push(`연평균 가격 기준으로 ${year}년은 데이터가 있는 ${pub.length}개 연도 중 ${avgRank}번째로 높은 해입니다.`);
  const dd = maxDrawdown(pts);
  if (dd && dd.pct < -1) facts.push(`연중 가장 큰 하락은 ${fmtMonthDayKo(dd.peak.t)} 고점에서 ${fmtMonthDayKo(dd.trough.t)}까지 ${fmtPct(dd.pct, 1)}였습니다.`);
  if (stat.first.t > dayOfYmd(year, 1, 15) * 86400) facts.push(`${year}년 데이터는 ${fmtDateKo(stat.first.t)}부터 있습니다(부분 연도).`);

  const faq: FaqItem[] = [
    {
      q: `${year}년 ${pn} 최고가는 얼마였나요?`,
      a: `${fmtDateKo(stat.high.t)} 종가 ${josa(fmtValue(def, stat.high.v), "이/가")} ${year}년 최고가입니다${isCurrent ? "(최근 종가까지 기준)" : ""}. 최저가는 ${fmtDateKo(stat.low.t)}의 ${fmtValue(def, stat.low.v)}입니다.`,
    },
    {
      q: `${year}년 ${pn} 평균은 얼마인가요?`,
      a: `${year}년 일별 종가 ${stat.count}개의 단순 평균은 ${fmtValue(def, stat.avg)}입니다. 월별 평균은 위 표에서 볼 수 있습니다.`,
    },
    {
      q: `${year}년과 비교하면 지금 ${def.name} 시세는 어떤가요?`,
      a: `${fmtDateKo(latest.t)} 종가 ${josa(fmtValue(def, latest.v), "은/는")} ${year}년 평균보다 ${higherLower(vsTodayPct)} ${year}년 최고가(${fmtValue(def, stat.high.v)})와 비교하면 ${fmtPct((latest.v / stat.high.v - 1) * 100, 1)}입니다.`,
    },
    { q: "데이터 기준은 무엇인가요?", a: def.note },
  ];

  return { h1, title, description, stat, prev, months, partial, latest, vsTodayPct, avgRank, yearCount: pub.length, summary, facts, faq };
}

/* ───────────────────────────── What-if (/what-if/<asset>/<year>) ───────────────────────────── */

export interface WhatIfRow {
  id: HistoryAssetId;
  name: string;
  sim: Simulation;
}

/** First KST day of the year. */
export const yearStartDay = (year: number) => dayOfYmd(year, 1, 1);

/** Fixed 100만원 simulation from the first trading day of `year` to the latest close. */
export function simulateYear(krw: Point[], year: number, amount = WHAT_IF_AMOUNT): Simulation | null {
  const sim = simulate(krw, yearStartDay(year), amount);
  if (!sim || kstYmd(sim.start.t).y !== year) return null;
  return sim;
}

export interface WhatIfContent {
  h1: string;
  title: string;
  description: string;
  summary: [string, string, string];
  rank: number;
  facts: string[];
  faq: FaqItem[];
  ogLine: string;
}

/**
 * @param display start/end values in the display unit (index points for S&P 500·나스닥, whose `sim` is in
 *                KRW-converted terms); defaults to the simulation's own start/end.
 */
export function buildWhatIfContent(def: HistoryAssetDef, year: number, sim: Simulation, peers: WhatIfRow[], display?: { start: number; end: number }): WhatIfContent {
  const sorted = [...peers].sort((a, b) => b.sim.finalValue - a.sim.finalValue);
  const rank = sorted.findIndex((r) => r.id === def.id) + 1;
  const best = sorted[0];
  const worst = sorted[sorted.length - 1];
  const name = def.name;
  const asOf = fmtDateKo(sim.end.t);
  const gain = sim.profit >= 0;
  const h1 = `${year}년 ${name} 100만원, 지금 얼마?`;
  const title = `${year}년 ${name} 100만원 투자했다면 지금 얼마? 수익률 ${fmtPct(sim.returnPct, 1)}`;
  const description = `${fmtDateKo(sim.start.t)} ${josa(name, "을/를")} 100만원어치 샀다면 ${asOf} 기준 ${fmtKrwUnit(sim.finalValue)}(${fmtPct(sim.returnPct, 1)})입니다. 연평균 ${isNum(sim.cagrPct) ? fmtPct(sim.cagrPct, 1) : "-"}, 기간 중 최대 낙폭 ${fmtPct(sim.mdd.pct, 1)}. 같은 해 금·비트코인·코스피 등과 비교.`;

  const summary: [string, string, string] = [
    `${fmtDateKo(sim.start.t)} 첫 거래일에 ${investNoun(def)} ${asOf} 평가액은 ${fmtKrw(Math.round(sim.finalValue))}으로, ${gain ? `${fmtKrw(Math.round(sim.profit))} 늘었습니다` : `${fmtKrw(Math.round(-sim.profit))} 줄었습니다`}(${fmtPct(sim.returnPct, 1)}).`,
    isNum(sim.cagrPct)
      ? `${fmtNum(sim.years, 1)}년 동안 연평균 ${fmtPct(sim.cagrPct, 1)}이며, ${sim.mdd.pct < -0.05 ? `중간에 가장 크게 떨어졌을 때는 ${fmtDateKo(sim.mdd.trough.t)}로 직전 고점보다 ${fmtPct(Math.abs(sim.mdd.pct), 1, false)} 낮았습니다.` : "보유 중 직전 고점보다 의미 있게 떨어진 적이 없었습니다."}`
      : `기간이 1년이 안 돼 연평균 수익률은 계산하지 않았고, 중간 최대 낙폭은 ${fmtPct(sim.mdd.pct, 1)}였습니다.`,
    peers.length > 1
      ? rank === 1
        ? `같은 해 비교한 ${peers.length}개 자산 중 평가액이 가장 컸고, 2위는 ${sorted[1].name}(${fmtKrwUnit(sorted[1].sim.finalValue)}), 최하위는 ${worst.name}(${fmtKrwUnit(worst.sim.finalValue)})입니다.`
        : rank === peers.length
          ? `같은 해 비교한 ${peers.length}개 자산 중 평가액이 가장 작았고, 1위는 ${best.name}(${fmtKrwUnit(best.sim.finalValue)})입니다.`
          : `같은 해 비교한 ${peers.length}개 자산 중 ${rank}위이며, 1위는 ${best.name}(${fmtKrwUnit(best.sim.finalValue)}), 최하위는 ${worst.name}(${fmtKrwUnit(worst.sim.finalValue)})입니다.`
      : PAST_NOT_FUTURE,
  ];

  const facts: string[] = [];
  const dv = display ?? { start: sim.start.v, end: sim.end.v };
  const fxNote = def.needsFx ? ` 달러 기준 변동률은 ${fmtPct((dv.end / dv.start - 1) * 100, 1)}이고, 나머지 차이는 원/달러 환율 변화에서 왔습니다.` : "";
  facts.push(`${fmtDateKo(sim.start.t)} 종가 ${fmtValue(def, dv.start)}에 산 셈이고, ${asOf} 종가는 ${fmtValue(def, dv.end)}입니다.${def.currency === "pt" ? fxNote : ""}`);
  facts.push(`보유 기간 중 평가액이 가장 컸던 때는 ${fmtDateKo(sim.peakValue.t)}의 ${fmtKrwUnit(sim.peakValue.v)}이었습니다.`);
  if (sim.mdd.pct < -1) {
    facts.push(
      `최대 낙폭 구간은 ${fmtDateKo(sim.mdd.peak.t)} → ${fmtDateKo(sim.mdd.trough.t)}이며, 그때 평가액은 ${fmtKrwUnit((sim.amount / sim.start.v) * sim.mdd.peak.v)}에서 ${fmtKrwUnit((sim.amount / sim.start.v) * sim.mdd.trough.v)}까지 내려갔습니다. ${sim.mdd.recovered ? `${fmtDateKo(sim.mdd.recovered.t)}에 그 고점을 회복했습니다.` : "최근 종가까지 그 고점을 회복하지 못했습니다."}`,
    );
  }
  const below = sim.finalValue < sim.amount;
  if (below) facts.push(`최근 종가 기준으로는 원금 100만원보다 ${fmtKrw(Math.round(sim.amount - sim.finalValue))} 적습니다.`);

  const faq: FaqItem[] = [
    {
      q: `${year}년에 ${name} 100만원어치를 샀다면 지금 얼마인가요?`,
      a: `${fmtDateKo(sim.start.t)} 종가에 100만원을 넣고 ${asOf}까지 그대로 들고 있었다면 ${fmtKrw(Math.round(sim.finalValue))}입니다(수익률 ${fmtPct(sim.returnPct, 1)}). 수수료·세금은 빼지 않은 계산입니다.`,
    },
    {
      q: "중간에 가장 많이 잃었을 때는 언제였나요?",
      a: sim.mdd.pct < -0.05
        ? `${fmtDateKo(sim.mdd.peak.t)} 고점에서 ${fmtDateKo(sim.mdd.trough.t)}까지 ${fmtPct(sim.mdd.pct, 1)} 떨어진 구간이 가장 컸습니다. 장기 결과가 같아도 이런 하락을 견뎌야 했다는 뜻입니다.`
        : "보유 기간 동안 직전 고점보다 의미 있게 떨어진 구간이 없었습니다.",
    },
    {
      q: "환율과 배당은 반영했나요?",
      a: `${def.needsFx ? "달러로 거래되는 자산은 매일의 원/달러 환율로 원화 평가액을 계산해 환율 변동이 포함돼 있습니다. " : ""}${def.group === "index" ? "지수는 배당을 뺀 가격 지수라 실제 지수 펀드·ETF 수익률과 다릅니다. " : ""}수수료·세금·환전 비용은 반영하지 않았습니다.`,
    },
    { q: "이 결과로 앞으로의 수익을 알 수 있나요?", a: `아닙니다. ${PAST_NOT_FUTURE} 시작 시점을 몇 달만 바꿔도 결과가 크게 달라질 수 있습니다.` },
  ];

  const ogLine = `${fmtKrwUnit(sim.finalValue)} (${fmtPct(sim.returnPct, 1)})`;
  return { h1, title, description, summary, rank, facts, faq, ogLine };
}

function investNoun(def: HistoryAssetDef): string {
  if (def.group === "fx") return `100만원을 ${josa(def.name, "으로/로")} 바꿔 뒀다면`;
  return `100만원으로 ${josa(def.name, "을/를")} 샀다면`;
}

/** Other assets' simulations for the same start year (registry order), skipping ones without data. */
export function peerRows(series: Array<{ id: HistoryAssetId; krw: Point[] }>, year: number): WhatIfRow[] {
  const out: WhatIfRow[] = [];
  for (const s of series) {
    const def = HISTORY_ASSETS.find((a) => a.id === s.id);
    if (!def) continue;
    const sim = simulateYear(s.krw, year);
    if (sim) out.push({ id: s.id, name: def.name, sim });
  }
  return out;
}
