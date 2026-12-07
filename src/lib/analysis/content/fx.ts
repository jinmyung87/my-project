/**
 * Content builders for /exchange and /exchange/[currency].
 * Pure functions of FxData (no fetching, no clock): every sentence is derived from the numbers passed in
 * and has an explicit branch for 상승 / 하락 / 보합. Descriptive only — never advice to exchange now or wait.
 */
import { exchangeQuote, fxDigits, toExchangeRates } from "@/components/tools/calc";
import { fmtKstDate, fmtNum, fmtPct, fmtUsd, isNum } from "../../format";
import type { CurrencyDef, FxData, FxRate, Point, Quote } from "../../types";
import type { FaqItem, Impact, Insight, PageContent, Sentiment } from "../contracts";
import { decomposeKrwChange, describeCorrelation, returnCorrelation } from "../drivers";
import { annualVol, percentileRank, rangePosition } from "../indicators";
import { changeOverDays, sliceDays, values } from "../series";
import { computeSignal, type TrendSignal } from "../signal";

/* ───────────────────────────── wording helpers ───────────────────────────── */

/** below this absolute % move a change is described as 보합 */
export const FLAT_PCT = 0.05;

export type Dir = "up" | "down" | "flat";

export function dirOf(pct: number | null | undefined, eps = FLAT_PCT): Dir {
  if (!isNum(pct)) return "flat";
  return pct > eps ? "up" : pct < -eps ? "down" : "flat";
}

const DIGIT_BATCHIM = [true, true, false, true, false, false, true, true, true, false]; // 영 일 이 삼 사 오 육 칠 팔 구

function hasBatchim(word: string): boolean {
  const s = word.replace(/[\s)\]"'%]+$/g, "");
  const ch = s.charCodeAt(s.length - 1);
  if (ch >= 0xac00 && ch <= 0xd7a3) return (ch - 0xac00) % 28 !== 0;
  if (ch >= 48 && ch <= 57) return DIGIT_BATCHIM[ch - 48];
  return false;
}

/** 조사 붙이기: josa("엔화", "은/는") → "엔화는", josa("금값", "이/가") → "금값이" */
export function josa(word: string, pair: "은/는" | "이/가" | "을/를" | "과/와" | "으로/로"): string {
  const [withB, withoutB] = pair.split("/");
  if (pair === "으로/로") {
    const s = word.replace(/[\s)\]"'%]+$/g, "");
    const ch = s.charCodeAt(s.length - 1);
    // ㄹ 받침(종성 8)은 "로": 달러로, 1(일)로
    if (ch >= 0xac00 && ch <= 0xd7a3 && (ch - 0xac00) % 28 === 8) return `${word}로`;
    if (ch === 49 || ch === 55 || ch === 56) return `${word}로`; // 일·칠·팔
  }
  return `${word}${hasBatchim(word) ? withB : withoutB}`;
}

/** "0.35% 올랐습니다" / "0.35% 내렸습니다" / "거의 변동이 없습니다" */
export function moveSentence(pct: number | null | undefined, digits = 2): string {
  const d = dirOf(pct);
  if (d === "flat") return "거의 변동이 없습니다";
  return `${fmtPct(Math.abs(pct as number), digits, false)} ${d === "up" ? "올랐습니다" : "내렸습니다"}`;
}

/** 전일 대비 문장 꼬리: "3.20원(+0.23%) 올랐습니다" / "거의 변동이 없습니다" */
export function dayMove(change: number | null | undefined, pct: number | null | undefined): string {
  const d = dirOf(pct);
  if (d === "flat" || !isNum(change)) return d === "flat" ? "거의 변동이 없습니다" : moveSentence(pct);
  return `${fmtRate(Math.abs(change))}(${fmtPct(pct)}) ${d === "up" ? "올랐습니다" : "내렸습니다"}`;
}

/** "올랐고" 류 연결형이 아닌 명사형: "상승" / "하락" / "보합" */
export function moveNoun(pct: number | null | undefined): string {
  const d = dirOf(pct);
  return d === "up" ? "상승" : d === "down" ? "하락" : "보합";
}

/** 원 단위 반올림한 금액: 12,345원 */
function won(n: number): string {
  return `${fmtNum(Math.round(n))}원`;
}

/** 원화 환율 표기: 100원 미만은 소수 둘째 자리까지 (예: 5.31원), 그 이상은 소수 둘째 자리 고정 */
export function fmtRate(n: number | null | undefined): string {
  return isNum(n) ? `${fmtNum(n, 2)}원` : "-";
}

/* ───────────────────────────── currency profiles ───────────────────────────── */

export type CurrencyFocus = "invest" | "travel" | "remit";

export interface CurrencyProfile {
  code: string;
  /** 검색어에 쓰이는 짧은 이름: "엔화", "달러", "유로" */
  short: string;
  /** 금액 뒤에 붙는 단위: "엔", "달러" */
  noun: string;
  /** 고시 단위: "100엔", "1달러" */
  unitLabel: string;
  /** 여행·송금 대상 지역 이름 */
  place: string;
  focus: CurrencyFocus;
  /** 여행 경비 예시(원) */
  travelKrw: number;
  /** 카드 결제 예시(외화) */
  cardAmount: number;
  /** 송금·보유 예시(외화) */
  remitAmount: number;
  /** 통화의 구조적 특징 (시세 숫자 아님) */
  background: string;
}

type ProfileSeed = Omit<CurrencyProfile, "code" | "unitLabel">;

/** 통화 배경 설명(제도·달러인덱스 비중·페그 범위 등)을 정리한 기준일. 내용이 바뀌면 함께 갱신한다. */
export const FX_PROFILE_AS_OF = "2026-12-07";

const PROFILE_SEEDS: Record<string, ProfileSeed> = {
  USD: {
    short: "달러",
    noun: "달러",
    place: "미국",
    focus: "invest",
    travelKrw: 1_000_000,
    cardAmount: 100,
    remitAmount: 1_000,
    background:
      "달러는 국제 결제와 외환보유액에서 비중이 가장 큰 기축통화입니다. 엔·유로 등 다른 통화의 원화 환율도 원/달러 환율을 거쳐 계산되는 재정환율이어서, 원/달러가 움직이면 대부분의 통화 환율이 함께 움직입니다.",
  },
  JPY: {
    short: "엔화",
    noun: "엔",
    place: "일본",
    focus: "travel",
    travelKrw: 500_000,
    cardAmount: 10_000,
    remitAmount: 100_000,
    background:
      "엔화는 100엔 단위로 고시됩니다. 원/엔 환율은 원/달러 환율을 달러/엔 환율로 나눈 재정환율이어서, 달러가 원화와 엔화에 대해 동시에 강해지면 원/엔 환율은 거의 움직이지 않을 수도 있습니다.",
  },
  EUR: {
    short: "유로",
    noun: "유로",
    place: "유럽",
    focus: "travel",
    travelKrw: 1_000_000,
    cardAmount: 100,
    remitAmount: 1_000,
    background:
      "유로는 달러인덱스 구성 통화 가운데 비중이 가장 큰(약 57.6%) 통화입니다. 그래서 유로가 달러 대비 강해지면 달러인덱스가 내려가는 구조입니다.",
  },
  CNY: {
    short: "위안화",
    noun: "위안",
    place: "중국",
    focus: "travel",
    travelKrw: 500_000,
    cardAmount: 1_000,
    remitAmount: 10_000,
    background:
      "위안화는 중국인민은행이 매일 기준환율을 고시하는 관리변동환율제 통화입니다. 이 페이지의 값은 역내 위안(CNY) 기준이며 역외 위안(CNH) 시세와는 조금 다를 수 있습니다.",
  },
  GBP: {
    short: "파운드",
    noun: "파운드",
    place: "영국",
    focus: "remit",
    travelKrw: 1_000_000,
    cardAmount: 100,
    remitAmount: 1_000,
    background:
      "파운드는 달러인덱스 구성 통화(비중 약 11.9%)입니다. 주요 통화 가운데 1단위 가격이 높은 편이어서 같은 비율로 움직여도 원화 금액 차이가 크게 느껴집니다.",
  },
  HKD: {
    short: "홍콩 달러",
    noun: "홍콩달러",
    place: "홍콩",
    focus: "travel",
    travelKrw: 500_000,
    cardAmount: 1_000,
    remitAmount: 10_000,
    background:
      "홍콩 달러는 미국 달러에 연동된 페그제(1달러당 7.75~7.85홍콩달러 범위)로 운영됩니다. 그래서 원화 대비 환율이 원/달러 환율과 거의 같은 방향으로 움직입니다.",
  },
  TWD: {
    short: "대만 달러",
    noun: "대만달러",
    place: "대만",
    focus: "travel",
    travelKrw: 500_000,
    cardAmount: 3_000,
    remitAmount: 30_000,
    background:
      "대만 달러의 정식 명칭은 신 대만 달러(TWD, NT$)입니다. 국내 은행의 현찰 스프레드가 달러·엔·유로보다 큰 편이어서 매매기준율과 실제 환전 금액의 차이가 주요 통화보다 크게 납니다.",
  },
  THB: {
    short: "바트",
    noun: "바트",
    place: "태국",
    focus: "travel",
    travelKrw: 500_000,
    cardAmount: 3_000,
    remitAmount: 30_000,
    background:
      "태국 바트(THB)는 1바트가 100사땅인 통화입니다. 국내 은행의 현찰 스프레드가 달러·엔·유로보다 큰 편이어서 매매기준율과 실제 환전 금액의 차이가 주요 통화보다 크게 납니다.",
  },
  VND: {
    short: "베트남 동",
    noun: "동",
    place: "베트남",
    focus: "travel",
    travelKrw: 500_000,
    cardAmount: 1_000_000,
    remitAmount: 20_000_000,
    background:
      "베트남 동은 100동 단위로 고시됩니다. 국내 은행의 현찰 스프레드가 주요 통화보다 훨씬 커서 매매기준율과 현찰 가격의 차이가 큰 통화입니다.",
  },
  PHP: {
    short: "페소",
    noun: "페소",
    place: "필리핀",
    focus: "travel",
    travelKrw: 500_000,
    cardAmount: 5_000,
    remitAmount: 50_000,
    background:
      "필리핀 페소(PHP)는 1페소가 100센타보인 통화입니다. 국내 은행의 현찰 스프레드가 달러·엔·유로보다 큰 편이어서 매매기준율과 실제 환전 금액의 차이가 주요 통화보다 크게 납니다.",
  },
  AUD: {
    short: "호주 달러",
    noun: "호주달러",
    place: "호주",
    focus: "remit",
    travelKrw: 1_000_000,
    cardAmount: 100,
    remitAmount: 1_000,
    background:
      "호주 달러는 철광석·석탄 등 원자재 수출 비중이 큰 호주 경제의 특성 때문에 원자재 가격과 세계 경기에 민감한 통화로 분류됩니다.",
  },
  CAD: {
    short: "캐나다 달러",
    noun: "캐나다달러",
    place: "캐나다",
    focus: "remit",
    travelKrw: 1_000_000,
    cardAmount: 100,
    remitAmount: 1_000,
    background:
      "캐나다 달러는 달러인덱스 구성 통화(비중 약 9.1%)입니다. 캐나다의 원유 수출 비중이 커서 국제 유가와 함께 언급되는 일이 많습니다.",
  },
  CHF: {
    short: "스위스 프랑",
    noun: "프랑",
    place: "스위스",
    focus: "travel",
    travelKrw: 1_000_000,
    cardAmount: 100,
    remitAmount: 1_000,
    background:
      "스위스 프랑은 달러·엔화와 함께 안전통화로 분류됩니다. 금융시장 불안이 커질 때 수요가 늘어나는 경향이 있는 통화로 알려져 있습니다.",
  },
  SGD: {
    short: "싱가포르 달러",
    noun: "싱가포르달러",
    place: "싱가포르",
    focus: "travel",
    travelKrw: 1_000_000,
    cardAmount: 100,
    remitAmount: 1_000,
    background:
      "싱가포르 달러는 싱가포르통화청(MAS)이 기준금리 대신 통화바스켓 대비 환율 범위를 관리하는 방식으로 운영됩니다.",
  },
};

export function currencyProfile(def: CurrencyDef): CurrencyProfile {
  const seed: ProfileSeed = PROFILE_SEEDS[def.code] ?? {
    short: def.name,
    noun: def.name,
    place: def.country,
    focus: "travel",
    travelKrw: 500_000,
    cardAmount: 100 * def.unit,
    remitAmount: 1_000 * def.unit,
    background: `${def.name}의 원화 환율은 원/달러 환율과 해당 통화의 달러 대비 환율을 곱해 계산하는 재정환율입니다.`,
  };
  return { ...seed, code: def.code, unitLabel: `${fmtNum(def.unit)}${seed.noun}` };
}

/**
 * H1: "오늘 엔화 환율 (100엔)" / "오늘 유로 환율".
 * USD is different on purpose: /exchange owns the "달러 환율" query, so /exchange/usd targets the
 * 환전·환산 intent ("100달러 얼마", "달러 환전 계산") to avoid two pages competing for one keyword.
 */
export function currencyH1(def: CurrencyDef): string {
  const p = currencyProfile(def);
  if (def.code === "USD") return "달러 환전·환산표 (미국 달러 환율)";
  return `오늘 ${p.short} 환율${def.unit !== 1 ? ` (${p.unitLabel})` : ""}`;
}

/** Foreign amount with its unit: "$689.50", "52,300엔", "612.30유로" */
export function fmtFx(amount: number | null | undefined, def: CurrencyDef): string {
  if (!isNum(amount)) return "-";
  if (def.code === "USD") return fmtUsd(amount);
  return `${fmtNum(amount, fxDigits(def.code))}${currencyProfile(def).noun}`;
}

/** fmtFx + "로/으로" chosen by how the amount is read aloud ("$689.50" is read "…달러"). */
function fxRo(amount: number, def: CurrencyDef): string {
  const text = fmtFx(amount, def);
  return `${text}${josa(currencyProfile(def).noun, "으로/로").slice(currencyProfile(def).noun.length)}`;
}

/* ───────────────────────────── numbers shared by content and pages ───────────────────────────── */

export interface PeriodChanges {
  d7?: number;
  d30?: number;
  d90?: number;
  d365?: number;
}

/** % change over calendar days, from the series' own last point (as-of). */
export function periodChanges(history: Point[] | undefined): PeriodChanges {
  const h = history ?? [];
  if (h.length < 2) return {};
  const spanDays = (h[h.length - 1][0] - h[0][0]) / 86400;
  const lastV = h[h.length - 1][1];
  const pick = (days: number) => {
    const c = changeOverDays(h, days);
    if (c !== undefined) return c;
    // A "1년" feed usually starts a few days short of 365 days back, so there is no point at or before
    // the target day. When the history covers ≥ 97% of the horizon, compare with its first point.
    return spanDays >= days * 0.97 && h[0][1] > 0 ? (lastV / h[0][1] - 1) * 100 : undefined;
  };
  return { d7: pick(7), d30: pick(30), d90: pick(90), d365: pick(365) };
}

/** Value implied `pct` % ago: price / (1 + pct/100). */
export function valueBefore(price: number, pct: number | undefined): number | undefined {
  if (!isNum(pct) || pct <= -100) return undefined;
  return price / (1 + pct / 100);
}

export type RangeZone = "top" | "upper" | "middle" | "lower" | "bottom";

export interface RangeMeter {
  /** 0 (1년 최저) – 100 (1년 최고): where the last value sits inside the 1-year low–high range */
  position: number;
  /** share (%) of the last year's daily values that are below the last value */
  percentile: number;
  high: number;
  low: number;
  /** unix seconds of the 1-year high / low */
  highAt: number;
  lowAt: number;
  /** number of daily points used */
  samples: number;
  zone: RangeZone;
  /** "상단 18%" / "하단 12%" / "최고치" / "최저치" */
  band: string;
  /** "최근 1년 범위 중 상단 18% 위치" / "최근 1년 최고치" */
  where: string;
  /** "최근 1년 범위 중 상단 18% 위치 — 1년 중 비싼 편" */
  headline: string;
  /** one descriptive sentence with the high/low numbers */
  detail: string;
}

const ZONE_TEXT: Record<RangeZone, string> = {
  top: "1년 중 비싼 편",
  upper: "1년 범위의 중간보다 높은 편",
  middle: "1년 범위의 중간대",
  lower: "1년 범위의 중간보다 낮은 편",
  bottom: "1년 중 싼 편",
};

export function zoneOf(position: number): RangeZone {
  if (position >= 80) return "top";
  if (position >= 60) return "upper";
  if (position > 40) return "middle";
  if (position > 20) return "lower";
  return "bottom";
}

/**
 * "환전 타이밍 미터": where today's rate sits within its last-1-year range. Purely descriptive.
 * Returns null when there is less than ~3 months of history (e.g. the rate came from the daily fallback feed).
 */
export function computeRangeMeter(history: Point[] | undefined, fmt: (n: number) => string = fmtRate): RangeMeter | null {
  const year = sliceDays(history ?? [], 365).filter((p) => isNum(p[1]) && p[1] > 0);
  if (year.length < 60) return null;
  const v = values(year);
  const price = v[v.length - 1];
  const position = rangePosition(v, v.length);
  const percentile = percentileRank(v, price);
  if (position === undefined || percentile === undefined) return null;
  let hi = year[0];
  let lo = year[0];
  for (const p of year) {
    if (p[1] > hi[1]) hi = p;
    if (p[1] < lo[1]) lo = p;
  }
  const zone = zoneOf(position);
  const rounded = Math.round(position);
  const band = rounded >= 100 ? "최고치" : rounded <= 0 ? "최저치" : rounded >= 50 ? `상단 ${100 - rounded}%` : `하단 ${rounded}%`;
  const where = band === "최고치" || band === "최저치" ? `최근 1년 ${band}` : `최근 1년 범위 중 ${band} 위치`;
  return {
    position,
    percentile,
    high: hi[1],
    low: lo[1],
    highAt: hi[0],
    lowAt: lo[0],
    samples: year.length,
    zone,
    band,
    where,
    headline: `${where} — ${ZONE_TEXT[zone]}`,
    detail:
      band === "최저치"
        ? `현재 ${fmt(price)}은 최근 1년 일별 값 가운데 가장 낮습니다. 최근 1년 최고는 ${fmt(hi[1])}(${fmtKstDate(hi[0])})이었습니다.`
        : band === "최고치"
          ? `현재 ${fmt(price)}은 최근 1년 일별 값 가운데 가장 높습니다. 최근 1년 최저는 ${fmt(lo[1])}(${fmtKstDate(lo[0])})이었습니다.`
          : `최근 1년 최저 ${fmt(lo[1])}(${fmtKstDate(lo[0])})과 최고 ${fmt(hi[1])}(${fmtKstDate(hi[0])}) 사이에서 현재 ${fmt(price)}은 아래에서 ${fmtNum(position, 0)}% 지점입니다. 최근 1년 일별 값의 ${fmtNum(percentile, 0)}%가 지금보다 낮았습니다.`,
  };
}

export interface UsdDecomposition {
  /** 원/달러 전일 대비 % */
  total: number;
  /** 달러인덱스 전일 대비 % — "달러 자체" 요인 */
  dollar: number;
  /** total − dollar (%p) — 원화 고유 요인 (+: 원화가 달러 강세분보다 더 약했다) */
  won: number;
  dominant: "dollar" | "won" | "offset" | "flat";
  headline: string;
  body: string;
}

/**
 * Split today's USD/KRW move into "달러 자체 강세·약세" (달러인덱스 변동) and "원화 고유 요인" (the rest).
 * A simple difference, labelled as an approximation: the dollar index has no KRW in it and closes at a
 * different time.
 */
export function decomposeUsdKrw(usdChangePct: number | undefined, dxyChangePct: number | undefined): UsdDecomposition | null {
  if (!isNum(usdChangePct) || !isNum(dxyChangePct)) return null;
  const total = usdChangePct;
  const dollar = dxyChangePct;
  const wonPart = total - dollar;
  const dT = dirOf(total);
  const dD = dirOf(dollar);
  const dW = dirOf(wonPart);
  let dominant: UsdDecomposition["dominant"];
  let headline: string;
  if (dT === "flat" && dD === "flat") {
    dominant = "flat";
    headline = "달러도 원화도 큰 움직임이 없었습니다";
  } else if (dD !== "flat" && dW !== "flat" && dD !== dW) {
    dominant = "offset";
    headline =
      dD === "up" ? "달러 강세를 원화 강세가 일부 상쇄했습니다" : "달러 약세를 원화 약세가 일부 상쇄했습니다";
  } else if (Math.abs(dollar) >= Math.abs(wonPart)) {
    dominant = "dollar";
    headline = dD === "up" ? "달러 자체 강세의 영향이 더 컸습니다" : "달러 자체 약세의 영향이 더 컸습니다";
  } else {
    dominant = "won";
    headline = dW === "up" ? "원화 고유의 약세 요인이 더 컸습니다" : "원화 고유의 강세 요인이 더 컸습니다";
  }
  const body =
    `원/달러 환율 ${fmtPct(total)} = 달러 자체 요인(달러인덱스) ${fmtPct(dollar)} + 원화 고유 요인 ${fmtPct(wonPart)}p. ` +
    (dD === "flat"
      ? "달러인덱스는 거의 움직이지 않아, 오늘 변동은 대부분 원화 쪽 요인으로 볼 수 있습니다."
      : dW === "flat"
        ? `원화 고유 요인은 거의 없어, 오늘 변동은 주요 통화 대비 달러 ${dD === "up" ? "강세" : "약세"}와 비슷한 크기입니다.`
        : dD === dW
          ? `주요 통화 대비 달러가 ${dD === "up" ? "강했고" : "약했고"}, 원화는 그보다 ${dW === "up" ? "더 약했습니다" : "더 강했습니다"}.`
          : `주요 통화 대비 달러는 ${dD === "up" ? "강했지만" : "약했지만"} 원화는 반대로 ${dW === "up" ? "약세" : "강세"} 쪽으로 움직였습니다.`) +
    " 달러인덱스에는 원화가 들어 있지 않고 집계 시각도 달라 단순 차이로 본 근사입니다.";
  return { total, dollar, won: wonPart, dominant, headline, body };
}

export interface CrossDecomposition {
  /** 통화의 원화 환율 전일 대비 % */
  total: number;
  /** 통화의 달러 대비 변동 % */
  cross: number;
  /** 원/달러 변동 % */
  usd: number;
  /** interaction, %p */
  inter: number;
  headline: string;
  body: string;
}

/** 통화/원 변동 = 통화의 달러 대비 변동 + 원/달러 변동 (재정환율 분해). */
export function decomposeCross(rate: FxRate, usd: FxRate): CrossDecomposition | null {
  if (rate.code === "USD" || !isNum(rate.changePct) || !isNum(usd.changePct)) return null;
  const p = currencyProfile(rate.def);
  const cross = ((1 + rate.changePct / 100) / (1 + usd.changePct / 100) - 1) * 100;
  const d = decomposeKrwChange(cross, usd.changePct);
  const dC = dirOf(cross);
  const dU = dirOf(usd.changePct);
  const dT = dirOf(d.total);
  let headline: string;
  if (dC === "flat" && dU === "flat") headline = `${josa(p.short, "과/와")} 원/달러 모두 큰 변동이 없었습니다`;
  else if (dC !== "flat" && dU !== "flat" && dC !== dU) {
    headline = `${p.short}의 달러 대비 ${dC === "up" ? "강세" : "약세"}와 원/달러 ${dU === "up" ? "상승" : "하락"}이 서로 상쇄됐습니다`;
  } else if (Math.abs(cross) >= Math.abs(usd.changePct)) {
    headline = `${p.short} 자체의 ${dC === "up" ? "강세" : "약세"} 영향이 더 컸습니다`;
  } else {
    headline = `원/달러 ${dU === "up" ? "상승" : "하락"} 영향이 더 컸습니다`;
  }
  const body =
    `${p.short}/원 ${fmtPct(d.total)} = ${p.short}의 달러 대비 변동 ${fmtPct(cross)} + 원/달러 환율 ${fmtPct(usd.changePct)}` +
    (Math.abs(d.cross) >= 0.005 ? ` + 교차효과 ${fmtPct(d.cross)}p` : "") +
    `. ${p.short}의 원화 환율은 두 환율을 곱해 계산하는 재정환율이어서, ` +
    (dT === "flat"
      ? "두 요인이 작거나 서로 상쇄되면 오늘처럼 거의 움직이지 않습니다."
      : `오늘 ${moveNoun(d.total)}분을 이렇게 둘로 나눠 볼 수 있습니다.`);
  return { total: d.total, cross, usd: usd.changePct, inter: d.cross, headline, body };
}

/** How many units of the currency one US dollar buys (e.g. 달러/엔 156.3). */
export function perUsd(rate: FxRate, usd: FxRate): number | undefined {
  if (!(rate.price > 0) || !(usd.price > 0)) return undefined;
  return (usd.price / rate.price) * rate.unit;
}

/* ───────────────────────────── scenario numbers ───────────────────────────── */

interface Scenario {
  now: number;
  then?: number;
  diff?: number;
}

/** Foreign cash received for `krw` at 현찰 살 때 (우대 없음), today vs `pct` ago. */
function cashBuyScenario(rate: FxRate, krw: number, pct: number | undefined): Scenario {
  const now = (krw / rate.cashBuy) * rate.unit;
  const before = valueBefore(rate.price, pct);
  if (before === undefined) return { now };
  const then = (krw / (before * (1 + rate.def.cashSpread))) * rate.unit;
  return { now, then, diff: now - then };
}

/** KRW for a foreign amount at `mult` × 매매기준율, today vs `pct` ago. */
function krwScenario(rate: FxRate, amount: number, mult: number, pct: number | undefined): Scenario {
  const now = (amount / rate.unit) * rate.price * mult;
  const before = valueBefore(rate.price, pct);
  if (before === undefined) return { now };
  const then = (amount / rate.unit) * before * mult;
  return { now, then, diff: now - then };
}

function sentimentOf(diff: number | undefined, goodWhenPositive: boolean, tolerance: number): Sentiment {
  if (!isNum(diff) || Math.abs(diff) <= tolerance) return "neutral";
  return diff > 0 === goodWhenPositive ? "positive" : "negative";
}

function manwon(krw: number): string {
  return krw % 10_000 === 0 ? `${fmtNum(krw / 10_000)}만원` : won(krw);
}

function vsMonth(diffText: string, diff: number | undefined, more: string, less: string): string {
  if (!isNum(diff)) return "";
  if (Math.abs(diff) < 1e-9) return " — 한 달 전과 같습니다";
  return ` — 한 달 전보다 ${diffText} ${diff > 0 ? more : less}`;
}

/* ───────────────────────────── per-currency impacts / faq ───────────────────────────── */

function travelImpact(rate: FxRate, p: CurrencyProfile, m1: number | undefined, href: string): Impact {
  const s = cashBuyScenario(rate, p.travelKrw, m1);
  const flat = dirOf(m1) === "flat";
  const diffText = isNum(s.diff) ? fmtFx(Math.abs(s.diff), rate.def) : "";
  const tail = flat && isNum(s.diff) ? " — 한 달 전과 거의 같습니다" : vsMonth(diffText, s.diff, "많이 받습니다", "적게 받습니다");
  return {
    audience: `${p.place} 여행·환전 예정이라면`,
    title: `${manwon(p.travelKrw)} 환전 시 약 ${fmtFx(s.now, rate.def)}${tail}`,
    metric: isNum(s.diff) && !flat ? `${s.diff > 0 ? "+" : "-"}${diffText}` : fmtFx(s.now, rate.def),
    body:
      `현찰 살 때 ${fmtRate(rate.cashBuy)}(${p.unitLabel}당, 우대 없음·추정) 기준입니다. ` +
      (isNum(m1)
        ? `매매기준율은 한 달 전보다 ${moveSentence(m1)}. `
        : "한 달 전과 비교할 가격 이력이 없어 오늘 값만 표시합니다. ") +
      `은행 현찰 스프레드 ${fmtPct(rate.def.cashSpread * 100, 2, false)}는 통상 수준을 가정한 값이며, 환율 우대를 받으면 실제 수령액은 이보다 많습니다.`,
    sentiment: flat ? "neutral" : sentimentOf(s.diff, true, 0),
    href,
  };
}

function cardImpact(rate: FxRate, p: CurrencyProfile, m1: number | undefined, href: string): Impact {
  const s = krwScenario(rate, p.cardAmount, 1, m1);
  const flat = dirOf(m1) === "flat";
  const amountText = fmtFx(p.cardAmount, rate.def);
  const tail = flat && isNum(s.diff) ? " — 한 달 전과 거의 같습니다" : vsMonth(won(Math.abs(s.diff ?? 0)), s.diff, "더 듭니다", "덜 듭니다");
  return {
    audience: rate.code === "USD" ? "해외직구·해외 구독 결제" : `${p.place} 현지 카드 결제·직구`,
    title: `${amountText} 결제 시 약 ${won(s.now)}${tail}`,
    metric: isNum(s.diff) && !flat ? `${s.diff > 0 ? "+" : "-"}${won(Math.abs(s.diff))}` : won(s.now),
    body: `매매기준율 ${fmtRate(rate.price)}(${p.unitLabel}당)으로 환산한 금액입니다. 실제 카드 청구액에는 국제 브랜드 수수료와 카드사 해외이용 수수료가 더해지고, 결제일이 아니라 전표 매입일 환율이 적용됩니다.`,
    sentiment: flat ? "neutral" : sentimentOf(s.diff, false, 0),
    href,
  };
}

function remitImpact(rate: FxRate, p: CurrencyProfile, m1: number | undefined, href: string): Impact {
  const mult = 1 + rate.def.wireSpread;
  const s = krwScenario(rate, p.remitAmount, mult, m1);
  const flat = dirOf(m1) === "flat";
  const amountText = fmtFx(p.remitAmount, rate.def);
  const tail = flat && isNum(s.diff) ? " — 한 달 전과 거의 같습니다" : vsMonth(won(Math.abs(s.diff ?? 0)), s.diff, "더 필요합니다", "덜 필요합니다");
  return {
    audience: `${p.place} 유학·해외 송금`,
    title: `${amountText} 송금 시 약 ${won(s.now)}${tail}`,
    metric: isNum(s.diff) && !flat ? `${s.diff > 0 ? "+" : "-"}${won(Math.abs(s.diff))}` : won(s.now),
    body: `송금 보낼 때 환율 ${fmtRate(rate.wireSend)}(${p.unitLabel}당, 스프레드 ${fmtPct(rate.def.wireSpread * 100, 2, false)} 가정·추정) 기준입니다. 송금 수수료·전신료·중계은행 수수료는 포함하지 않았습니다.`,
    sentiment: flat ? "neutral" : sentimentOf(s.diff, false, 0),
    href,
  };
}

function holderImpact(rate: FxRate, p: CurrencyProfile, m1: number | undefined, meter: RangeMeter | null, href: string): Impact {
  const mult = 1 - rate.def.cashSpread;
  const s = krwScenario(rate, p.remitAmount, mult, m1);
  const flat = dirOf(m1) === "flat";
  const amountText = fmtFx(p.remitAmount, rate.def);
  const tail = flat && isNum(s.diff) ? " — 한 달 전과 거의 같습니다" : vsMonth(won(Math.abs(s.diff ?? 0)), s.diff, "많습니다", "적습니다");
  return {
    audience: `${josa(p.short, "을/를")} 보유 중이라면`,
    title: `${amountText}의 원화 가치 약 ${won(s.now)}${tail}`,
    metric: isNum(s.diff) && !flat ? `${s.diff > 0 ? "+" : "-"}${won(Math.abs(s.diff))}` : won(s.now),
    body:
      `현찰 팔 때 ${fmtRate(rate.cashSell)}(${p.unitLabel}당, 우대 없음·추정) 기준 평가액입니다. ` +
      (meter ? `현재 환율은 ${meter.headline.replace(" — ", "로, ")}입니다. ` : "") +
      "환율 변동에 따라 원화 평가액은 늘 수도 줄 수도 있습니다.",
    sentiment: flat ? "neutral" : sentimentOf(s.diff, true, 0),
    href,
  };
}

function preferenceSaving(rate: FxRate, krw: number, pct: number): { fx: number; savingsKrw: number } | null {
  const input = toExchangeRates([rate])[0];
  if (!input) return null;
  const q = exchangeQuote({ rate: input, mode: "cashBuy", preferencePct: pct, amount: krw, amountSide: "krw" });
  return q ? { fx: q.fx, savingsKrw: q.savingsKrw } : null;
}

/** false when the rate came from the daily fallback feed (no history, change reported as 0). */
function hasDailyChange(rate: FxRate): boolean {
  return (rate.history?.length ?? 0) >= 2;
}

function todayAnswer(rate: FxRate, p: CurrencyProfile, asOf: number): string {
  return (
    `${fmtKstDate(asOf)} 기준 ${p.short} 매매기준율은 ${p.unitLabel}당 ${fmtRate(rate.price)}` +
    (hasDailyChange(rate) ? `으로, 전일 대비 ${dayMove(rate.change, rate.changePct)}. ` : "입니다(전일 대비 변동은 제공되지 않습니다). ") +
    `은행 현찰 살 때는 약 ${fmtRate(rate.cashBuy)}, 현찰 팔 때는 약 ${fmtRate(rate.cashSell)}, 송금 보낼 때는 약 ${fmtRate(rate.wireSend)}으로 추정됩니다. ` +
    "추정치는 통상적인 은행 스프레드를 적용한 값이라 은행·우대율에 따라 달라집니다."
  );
}

function spreadAnswer(rate: FxRate, p: CurrencyProfile): string {
  const gap = rate.cashBuy - rate.cashSell;
  return (
    `은행은 매매기준율에 스프레드(환전 수수료)를 더해 팔고, 빼서 삽니다. 현찰은 실물 지폐의 운송·보관·보험 비용이 들어 송금보다 스프레드가 큽니다. ` +
    `${p.short}에 통상 수준인 현찰 스프레드 ${fmtPct(rate.def.cashSpread * 100, 2, false)}를 적용하면 살 때 ${fmtRate(rate.cashBuy)}, 팔 때 ${fmtRate(rate.cashSell)}으로 ` +
    `${p.unitLabel}당 ${fmtRate(gap)} 차이가 납니다(추정). 같은 날 사서 바로 되팔면 약 ${fmtPct((gap / rate.cashBuy) * 100, 1, false)}를 잃는 셈입니다.`
  );
}

/* ───────────────────────────── /exchange/[currency] ───────────────────────────── */

export interface CurrencyView {
  profile: CurrencyProfile;
  signal: TrendSignal;
  meter: RangeMeter | null;
  periods: PeriodChanges;
  /** annualized volatility of the last 60 daily returns, % */
  vol?: number;
  /** units per 1 USD (non-USD only) */
  perUsd?: number;
  /** 60-day return correlation with USD/KRW (non-USD) or with the dollar index (USD) */
  corr?: number;
  cross: CrossDecomposition | null;
  usdSplit: UsdDecomposition | null;
}

/** Everything numeric a currency page shows — computed once and shared by the page and the content builder. */
export function buildCurrencyView(fx: FxData, rate: FxRate): CurrencyView {
  const profile = currencyProfile(rate.def);
  const isUsd = rate.code === "USD";
  const history = rate.history ?? [];
  return {
    profile,
    signal: computeSignal(history, { subject: isUsd ? "원/달러 환율" : `${profile.short} 환율` }),
    meter: computeRangeMeter(history),
    periods: periodChanges(history),
    vol: history.length > 20 ? annualVol(values(history), 60, 252) : undefined,
    perUsd: isUsd ? undefined : perUsd(rate, fx.usd),
    corr: isUsd
      ? fx.dxy?.history
        ? returnCorrelation(history, fx.dxy.history, 60)
        : undefined
      : returnCorrelation(history, fx.usd.history ?? [], 60),
    cross: isUsd ? null : decomposeCross(rate, fx.usd),
    usdSplit: isUsd ? decomposeUsdKrw(rate.changePct, fx.dxy?.changePct) : null,
  };
}

function dxyInsight(dxy: Quote, corr: number | undefined): Insight {
  return {
    kind: "driver",
    title: `달러인덱스 ${fmtNum(dxy.price, 2)} (${fmtPct(dxy.changePct)})`,
    body:
      `주요 6개 통화 대비 달러 가치인 달러인덱스는 오늘 ${moveSentence(dxy.changePct)}. ` +
      (isNum(corr)
        ? `최근 60일 원/달러 환율과의 일간 변동 상관계수는 ${fmtNum(corr, 2)}(${describeCorrelation(corr)})입니다. 상관은 함께 움직인 정도일 뿐 인과를 뜻하지 않습니다.`
        : "상관계수를 계산할 만큼 겹치는 가격 이력이 없습니다."),
    tone: dirOf(dxy.changePct),
  };
}

function us10yInsight(us10y: Quote): Insight {
  const d10 = dirOf(us10y.change, 0.005);
  return {
    kind: "driver",
    title: `미 국채 10년물 금리 ${fmtNum(us10y.price, 2)}%`,
    body: `전일 대비 ${d10 === "flat" ? "거의 변동이 없습니다" : `${fmtNum(Math.abs(us10y.change), 2)}%p ${d10 === "up" ? "올랐습니다" : "내렸습니다"}`}. 미국 금리는 달러 자산의 이자 수준을 나타내 달러 수요와 함께 언급되는 지표입니다.`,
    tone: d10,
  };
}

function periodLine(periods: PeriodChanges): string | null {
  const parts: string[] = [];
  if (isNum(periods.d7)) parts.push(`1주 ${fmtPct(periods.d7)}`);
  if (isNum(periods.d30)) parts.push(`1개월 ${fmtPct(periods.d30)}`);
  if (isNum(periods.d90)) parts.push(`3개월 ${fmtPct(periods.d90)}`);
  if (isNum(periods.d365)) parts.push(`1년 ${fmtPct(periods.d365)}`);
  return parts.length ? parts.join(", ") : null;
}

function trendInsight(subject: string, signal: TrendSignal, meter: RangeMeter | null, vol: number | undefined): Insight | null {
  if (!signal.enoughData && !meter) return null;
  const bits: string[] = [];
  if (meter) bits.push(meter.detail);
  if (signal.enoughData) bits.push(`추세 진단은 '${signal.label}'(점수 ${signal.score > 0 ? "+" : ""}${signal.score})입니다.`);
  if (isNum(vol)) bits.push(`최근 60거래일 변동성은 연환산 ${fmtPct(vol, 1, false)}입니다.`);
  return {
    kind: "watch",
    title: meter ? `${josa(subject, "은/는")} ${meter.where}` : `${subject} 추세 진단: ${signal.label}`,
    body: `${bits.join(" ")} 과거 범위 안의 위치를 설명한 것이며 앞으로의 방향을 뜻하지 않습니다.`,
    tone: signal.tone,
  };
}

export function buildCurrencyContent(fx: FxData, rate: FxRate, view: CurrencyView = buildCurrencyView(fx, rate)): PageContent {
  const p = view.profile;
  const isUsd = rate.code === "USD";
  const href = "#calculator";
  const m1 = view.periods.d30;
  const asOf = rate.time || fx.status.fetchedAt;
  const dToday = dirOf(rate.changePct);
  const hasHistory = (rate.history?.length ?? 0) >= 2;
  const travel = cashBuyScenario(rate, p.travelKrw, m1);

  /* summary */
  const line1 =
    `${fmtKstDate(asOf)} 기준 ${p.short} 매매기준율은 ${p.unitLabel}당 ${fmtRate(rate.price)}` +
    (isUsd ? `(100달러 ${won(100 * rate.price)})` : "") +
    (hasHistory ? `으로 전일 대비 ${dayMove(rate.change, rate.changePct)}.` : "입니다(전일 대비 변동은 제공되지 않습니다).");
  let line2: string;
  if (isUsd && view.usdSplit) line2 = `${view.usdSplit.headline}: 달러인덱스 ${fmtPct(view.usdSplit.dollar)}, 원화 고유 요인 ${fmtPct(view.usdSplit.won)}p.`;
  else if (!isUsd && view.cross) line2 = `${view.cross.headline}: ${p.short}의 달러 대비 변동 ${fmtPct(view.cross.cross)}, 원/달러 ${fmtPct(view.cross.usd)}.`;
  else if (view.meter) line2 = `${view.meter.headline}입니다.`;
  else line2 = hasHistory ? `최근 한 달 동안은 ${isNum(m1) ? moveSentence(m1) : "비교할 이력이 부족합니다"}.` : "이 통화는 하루 단위로 갱신되는 보조 시세를 쓰고 있어 전일 대비 변동과 차트가 제공되지 않습니다.";
  const line3 =
    `${manwon(p.travelKrw)}을 현찰로 바꾸면 약 ${fmtFx(travel.now, rate.def)}(우대 없음·추정)` +
    (isNum(travel.diff) && dirOf(m1) !== "flat"
      ? `으로, 한 달 전보다 ${fmtFx(Math.abs(travel.diff), rate.def)} ${travel.diff > 0 ? "많습니다" : "적습니다"}.`
      : isNum(travel.diff)
        ? "으로, 한 달 전과 거의 같습니다."
        : "입니다.");

  /* insights */
  const insights: Insight[] = [];
  if (isUsd && view.usdSplit) {
    insights.push({ kind: "why", title: view.usdSplit.headline, body: view.usdSplit.body, tone: dToday });
  } else if (view.cross) {
    insights.push({ kind: "why", title: view.cross.headline, body: view.cross.body, tone: dToday });
  }
  if (isUsd) {
    if (fx.dxy) insights.push(dxyInsight(fx.dxy, view.corr));
    if (fx.us10y) insights.push(us10yInsight(fx.us10y));
  } else if (isNum(view.perUsd)) {
    insights.push({
      kind: "driver",
      title: `달러 기준으로는 1달러 = ${fmtNum(view.perUsd, view.perUsd >= 100 ? 1 : 3)}${p.noun}`,
      body:
        `원/달러 환율 ${fmtRate(fx.usd.price)}과 ${p.short} 환율 ${fmtRate(rate.price)}(${p.unitLabel}당)으로 계산한 값입니다. ` +
        (isNum(view.corr)
          ? `최근 60일 ${p.short}/원과 원/달러 환율의 일간 변동 상관계수는 ${fmtNum(view.corr, 2)}(${describeCorrelation(view.corr)})입니다. ` +
            (view.corr >= 0.7
              ? "원/달러가 움직일 때 같은 방향으로 움직인 날이 많았다는 뜻입니다."
              : view.corr >= 0.2
                ? "원/달러와 같은 방향인 날이 더 많았지만 통화 자체 요인도 컸다는 뜻입니다."
                : "원/달러보다 통화 자체의 달러 대비 움직임이 더 크게 작용했다는 뜻입니다.")
          : "상관계수를 계산할 만큼 겹치는 가격 이력이 없습니다."),
      tone: "flat",
    });
  }
  const trend = trendInsight(`${p.short} 환율`, view.signal, view.meter, view.vol);
  if (trend) insights.push(trend);
  const periods = periodLine(view.periods);
  if (periods) {
    insights.push({
      kind: "context",
      title: `기간별 변화: ${periods}`,
      body:
        `${p.short}의 원화 환율 변화율입니다(달력일 기준). ` +
        (isNum(view.periods.d365)
          ? `1년 전 ${josa(p.unitLabel, "은/는")} 약 ${fmtRate(valueBefore(rate.price, view.periods.d365))}이었고 지금은 ${fmtRate(rate.price)}입니다. `
          : "") +
        `환율이 오르면 ${josa(p.short, "을/를")} 살 때 원화가 더 들고, 내리면 덜 듭니다.`,
      tone: "flat",
    });
  }
  insights.push({
    kind: "context",
    title: `${p.short} 환전 스프레드: 현찰 ${fmtPct(rate.def.cashSpread * 100, 2, false)}, 송금 ${fmtPct(rate.def.wireSpread * 100, 2, false)} (추정)`,
    body: `${p.background} 이 페이지의 현찰·송금 환율은 통상적인 은행 스프레드를 매매기준율에 적용한 추정치입니다. 통화 설명은 ${FX_PROFILE_AS_OF} 기준 일반 정보이며 제도와 은행 스프레드는 바뀔 수 있으니, 환전 전에 이용할 은행의 고시 환율을 확인하세요.`,
    tone: "flat",
  });

  /* impacts */
  const impacts: Impact[] = [travelImpact(rate, p, m1, href), cardImpact(rate, p, m1, href), remitImpact(rate, p, m1, href), holderImpact(rate, p, m1, view.meter, href)];
  if (p.focus === "remit") impacts.splice(0, 3, impacts[2], impacts[0], impacts[1]);

  /* faq */
  const pref = preferenceSaving(rate, p.travelKrw, 90);
  const faq: FaqItem[] = [
    isUsd
      ? {
          q: "100달러는 한국 돈으로 얼마인가요?",
          a:
            `${fmtKstDate(asOf)} 매매기준율 ${fmtRate(rate.price)} 기준으로 100달러는 ${won(100 * rate.price)}, 1,000달러는 ${won(1_000 * rate.price)}입니다. ` +
            `은행에서 현찰로 살 때는 100달러에 약 ${won(100 * rate.cashBuy)}, 현찰로 팔 때는 약 ${won(100 * rate.cashSell)}으로 추정됩니다(우대 없음). ` +
            "추정치는 통상적인 은행 스프레드를 적용한 값이라 은행·우대율에 따라 달라집니다.",
        }
      : { q: `오늘 ${p.short} 환율은 얼마인가요?`, a: todayAnswer(rate, p, asOf) },
    {
      q: `${manwon(p.travelKrw)}으로 ${josa(p.short, "을/를")} 얼마나 환전할 수 있나요?`,
      a:
        `현찰 살 때 환율 ${fmtRate(rate.cashBuy)}(우대 없음·추정)을 적용하면 약 ${fmtFx(travel.now, rate.def)}입니다. ` +
        (pref ? `환율 우대 90%를 받으면 약 ${fxRo(pref.fx, rate.def)}, 우대 없이 같은 외화를 살 때보다 약 ${won(pref.savingsKrw)}을 아끼는 셈입니다. ` : "") +
        "아래 환전 계산기에서 금액과 우대율을 바꿔 볼 수 있습니다. 실제 적용 환율은 은행·환전 방법에 따라 다릅니다.",
    },
    isUsd
      ? {
          q: "환율이 10원 움직이면 1,000달러의 원화 금액은 얼마나 달라지나요?",
          a:
            "원/달러 환율이 10원 오르거나 내리면 1,000달러의 원화 금액은 10,000원, 10,000달러는 100,000원 달라집니다. " +
            (hasHistory && dToday !== "flat" && isNum(rate.change)
              ? `오늘은 환율이 전일보다 ${fmtRate(Math.abs(rate.change))} ${dToday === "up" ? "올라" : "내려"} 1,000달러의 원화 금액이 약 ${won(Math.abs(rate.change) * 1_000)} ${dToday === "up" ? "늘었습니다" : "줄었습니다"}. `
              : "") +
            "보유 달러의 평가손익은 아래 평가손익 계산기에서 평균 매입 환율을 넣어 계산할 수 있습니다.",
        }
      : { q: `${p.short} 현찰 살 때와 팔 때 가격은 왜 다른가요?`, a: spreadAnswer(rate, p) },
    {
      q: `${p.short} 환율은 최근 1년 중 어느 수준인가요?`,
      a: view.meter
        ? `${view.meter.headline}입니다. ${view.meter.detail} 이는 지난 1년 범위 안에서의 위치를 설명한 것이며, 앞으로 오르거나 내린다는 뜻이 아닙니다.`
        : "이 통화는 현재 1년치 일별 가격 이력을 불러오지 못해 1년 범위 내 위치를 계산할 수 없습니다. 매매기준율과 추정 현찰 환율만 제공합니다.",
    },
    isUsd
      ? {
          q: "달러인덱스와 원/달러 환율은 어떻게 다른가요?",
          a:
            "달러인덱스는 유로·엔·파운드·캐나다 달러·스웨덴 크로나·스위스 프랑 6개 통화 대비 달러 가치이고, 원/달러 환율은 원화 대비 달러 가격입니다. 달러인덱스에는 원화가 들어 있지 않아 두 지표의 차이를 '원화 고유 요인'으로 볼 수 있습니다. " +
            (view.usdSplit
              ? `오늘은 원/달러 ${fmtPct(view.usdSplit.total)}, 달러인덱스 ${fmtPct(view.usdSplit.dollar)}로 그 차이는 ${fmtPct(view.usdSplit.won)}p입니다.`
              : "현재 달러인덱스 데이터를 불러오지 못해 오늘 수치는 표시하지 못합니다."),
        }
      : {
          q: `${p.short} 환율은 달러 환율과 어떻게 연결되나요?`,
          a:
            `${p.short}의 원화 환율은 원/달러 환율과 ${p.short}의 달러 대비 환율로 계산하는 재정환율입니다. ` +
            (isNum(view.perUsd)
              ? `지금은 1달러가 ${fmtRate(fx.usd.price)}이고 1달러에 ${fmtNum(view.perUsd, view.perUsd >= 100 ? 1 : 3)}${p.noun}인 상황이어서 ${josa(p.unitLabel, "은/는")} ${fmtRate(rate.price)}이 됩니다. `
              : "") +
            (view.cross
              ? `오늘 변동은 ${p.short}의 달러 대비 변동 ${fmtPct(view.cross.cross)}와 원/달러 변동 ${fmtPct(view.cross.usd)}로 나뉩니다.`
              : "두 환율 중 어느 쪽이 움직였는지에 따라 원화 환율의 방향이 정해집니다."),
        },
  ];

  return { summary: [line1, line2, line3], insights, impacts, faq };
}

/* ───────────────────────────── /exchange (달러 중심 허브) ───────────────────────────── */

export interface FxHubView {
  signal: TrendSignal;
  meter: RangeMeter | null;
  periods: PeriodChanges;
  vol?: number;
  usdSplit: UsdDecomposition | null;
  /** 60-day return correlation USD/KRW vs dollar index */
  dxyCorr?: number;
  /** currencies with the largest / smallest KRW move today (non-USD, with a real daily change) */
  strongest?: FxRate;
  weakest?: FxRate;
}

export function buildFxHubView(fx: FxData): FxHubView {
  const history = fx.usd.history ?? [];
  const movers = fx.rates.filter((r) => r.code !== "USD" && (r.history?.length ?? 0) > 1 && isNum(r.changePct));
  const sorted = [...movers].sort((a, b) => b.changePct - a.changePct);
  return {
    signal: computeSignal(history, { subject: "원/달러 환율" }),
    meter: computeRangeMeter(history),
    periods: periodChanges(history),
    vol: history.length > 20 ? annualVol(values(history), 60, 252) : undefined,
    usdSplit: decomposeUsdKrw(fx.usd.changePct, fx.dxy?.changePct),
    dxyCorr: fx.dxy?.history ? returnCorrelation(history, fx.dxy.history, 60) : undefined,
    strongest: sorted[0],
    weakest: sorted.length > 1 ? sorted[sorted.length - 1] : undefined,
  };
}

/** How the day looked across currencies, from the largest and smallest KRW moves (보합은 방향으로 치지 않는다). */
export function breadthSentence(maxPct: number, minPct: number): string {
  const hi = dirOf(maxPct);
  const lo = dirOf(minPct);
  if (hi === "flat" && lo === "flat") return "모든 통화가 원화 대비 거의 움직이지 않은 날입니다.";
  if (lo === "up") return "모든 통화가 원화 대비 올라 원화가 전반적으로 약했던 날입니다.";
  if (hi === "down") return "모든 통화가 원화 대비 내려 원화가 전반적으로 강했던 날입니다.";
  if (hi === "flat") return "오른 통화 없이 보합이거나 내려, 원화가 대체로 강했던 날입니다.";
  if (lo === "flat") return "내린 통화 없이 보합이거나 올라, 원화가 대체로 약했던 날입니다.";
  return "통화마다 방향이 엇갈려 원화 요인보다 각 통화 자체의 움직임이 더 드러난 날입니다.";
}

function tradeImpact(usd: FxRate, periods: PeriodChanges): Impact {
  const y = periods.d365;
  const m = periods.d30;
  const ref = isNum(y) ? y : m;
  const label = isNum(y) ? "1년 전" : "한 달 전";
  const d = dirOf(ref);
  const per1000 = isNum(ref) ? 1_000 * (usd.price - (valueBefore(usd.price, ref) ?? usd.price)) : undefined;
  return {
    audience: "수출 기업·수입 물가",
    title: !isNum(ref)
      ? `원/달러 ${fmtRate(usd.price)} — 비교할 이력이 부족합니다`
      : d === "flat"
        ? `원/달러 환율은 ${label}과 거의 같은 수준입니다`
        : `원/달러 환율은 ${label}보다 ${fmtPct(Math.abs(ref), 1, false)} ${d === "up" ? "높습니다" : "낮습니다"}`,
    metric: isNum(ref) ? fmtPct(ref, 1) : undefined,
    body:
      (isNum(per1000) && d !== "flat"
        ? `같은 1,000달러가 원화로는 ${label}보다 ${won(Math.abs(per1000))} ${per1000 > 0 ? "많습니다" : "적습니다"}. `
        : "") +
      "환율이 오르면 달러로 대금을 받는 수출 기업의 원화 매출은 늘고, 원유·곡물처럼 달러로 결제하는 수입품의 원화 가격 부담은 커집니다. 환율이 내리면 반대입니다. 실제 영향은 기업의 환헤지와 결제 통화 구성에 따라 다릅니다.",
    sentiment: "neutral",
    href: "/stocks",
  };
}

export function buildFxContent(fx: FxData, view: FxHubView = buildFxHubView(fx)): PageContent {
  const usd = fx.usd;
  const p = currencyProfile(usd.def);
  const m1 = view.periods.d30;
  const asOf = usd.time || fx.status.fetchedAt;
  const dToday = dirOf(usd.changePct);
  const href = "#calculator";
  const travel = cashBuyScenario(usd, p.travelKrw, m1);

  /* summary */
  const line1 =
    `${fmtKstDate(asOf)} 기준 원/달러 환율(매매기준율)은 1달러당 ${fmtRate(usd.price)}으로 전일 대비 ${dayMove(usd.change, usd.changePct)}.`;
  const line2 = view.usdSplit
    ? `${view.usdSplit.headline}: 달러인덱스 ${fmtPct(view.usdSplit.dollar)}, 원화 고유 요인 ${fmtPct(view.usdSplit.won)}p.`
    : isNum(m1)
      ? `최근 한 달 동안 원/달러 환율은 ${moveSentence(m1)}. (달러인덱스 데이터를 불러오지 못해 요인 분해는 생략)`
      : "달러인덱스와 가격 이력을 불러오지 못해 변동 요인 분해는 제공하지 못합니다.";
  const line3 =
    `100만원을 현찰로 바꾸면 약 ${fmtUsd(travel.now)}(우대 없음·추정)` +
    (isNum(travel.diff) && dirOf(m1) !== "flat"
      ? `으로, 한 달 전보다 ${fmtUsd(Math.abs(travel.diff))} ${travel.diff > 0 ? "많습니다" : "적습니다"}.`
      : isNum(travel.diff)
        ? "으로, 한 달 전과 거의 같습니다."
        : "입니다.");

  /* insights */
  const insights: Insight[] = [];
  if (view.usdSplit) insights.push({ kind: "why", title: view.usdSplit.headline, body: view.usdSplit.body, tone: dToday });
  if (fx.dxy) insights.push(dxyInsight(fx.dxy, view.dxyCorr));
  if (fx.us10y) insights.push(us10yInsight(fx.us10y));
  const trend = trendInsight("원/달러 환율", view.signal, view.meter, view.vol);
  if (trend) insights.push(trend);
  if (view.strongest && view.weakest && view.strongest.code !== view.weakest.code) {
    const s = view.strongest;
    const w = view.weakest;
    const sp = currencyProfile(s.def);
    const wp = currencyProfile(w.def);
    insights.push({
      kind: "context",
      title: `오늘 원화 대비: ${sp.short} ${fmtPct(s.changePct)} · ${wp.short} ${fmtPct(w.changePct)}`,
      body:
        `달러를 제외한 ${fx.rates.length - 1}개 통화 가운데 원화 대비 변동률이 가장 높은 통화는 ${sp.short}(${sp.unitLabel} ${fmtRate(s.price)}, ${fmtPct(s.changePct)}), ` +
        `가장 낮은 통화는 ${wp.short}(${wp.unitLabel} ${fmtRate(w.price)}, ${fmtPct(w.changePct)})입니다. ` +
        breadthSentence(s.changePct, w.changePct),
      tone: "flat",
    });
  }
  const periods = periodLine(view.periods);
  if (periods) {
    insights.push({
      kind: "context",
      title: `원/달러 기간별 변화: ${periods}`,
      body:
        (isNum(view.periods.d365) ? `1년 전 원/달러 환율은 약 ${fmtRate(valueBefore(usd.price, view.periods.d365))}이었고 지금은 ${fmtRate(usd.price)}입니다. ` : "") +
        "변화율은 달력일 기준이며, 환율이 오르면(원화 약세) 달러를 살 때 원화가 더 들고 내리면 덜 듭니다.",
      tone: "flat",
    });
  }

  /* impacts */
  const impacts: Impact[] = [
    { ...travelImpact(usd, p, m1, href), audience: "해외여행·환전 예정이라면" },
    cardImpact(usd, p, m1, href),
    { ...remitImpact(usd, p, m1, href), audience: "유학·해외 송금" },
    tradeImpact(usd, view.periods),
    { ...holderImpact(usd, p, m1, view.meter, "/exchange/usd"), audience: "달러 보유자·미국주식 투자자" },
  ];

  /* faq */
  const pref = preferenceSaving(usd, 1_000_000, 90);
  const card = krwScenario(usd, 100, 1, m1);
  const faq: FaqItem[] = [
    { q: "오늘 달러 환율은 얼마인가요?", a: todayAnswer(usd, p, asOf) },
    {
      q: "매매기준율이란 무엇인가요?",
      a:
        `매매기준율은 은행이 외화를 사고팔 때 기준으로 삼는 환율로, 살 때와 팔 때 환율의 중간값에 해당합니다. 현재 달러 매매기준율(시장 환율 기준)은 ${fmtRate(usd.price)}입니다. ` +
        `여기에 스프레드를 더하면 현찰 살 때(약 ${fmtRate(usd.cashBuy)}), 빼면 현찰 팔 때(약 ${fmtRate(usd.cashSell)}) 환율이 됩니다. ` +
        "은행마다 고시 시각과 회차가 달라 이 페이지의 값과 은행 고시 환율은 조금 다를 수 있습니다.",
    },
    { q: "달러 현찰 살 때 환율은 왜 매매기준율보다 비싼가요?", a: spreadAnswer(usd, p) },
    {
      q: "환율 우대란 무엇인가요?",
      a:
        "환율 우대는 은행이 붙이는 스프레드(환전 수수료)를 깎아 주는 비율입니다. 우대 90%는 스프레드의 90%를 면제하고 10%만 받는다는 뜻이며, 환율 자체를 90% 깎아 준다는 뜻이 아닙니다. " +
        (pref
          ? `현찰 스프레드 ${fmtPct(usd.def.cashSpread * 100, 2, false)} 기준으로 100만원을 환전할 때 우대 90%를 받으면 약 ${fmtUsd(pref.fx)}를 받아, 우대 없이 같은 달러를 살 때보다 약 ${won(pref.savingsKrw)}을 아끼는 셈입니다(추정).`
          : ""),
    },
    {
      q: "환율이 오르면 어떤 영향이 있나요?",
      a:
        "원/달러 환율이 오르면(원화 약세) 같은 달러를 사는 데 원화가 더 듭니다. 해외여행 경비, 해외직구, 유학 송금 부담이 커지고 수입 물가에 상승 압력이 생깁니다. 반대로 달러 예금·미국주식처럼 달러 자산을 가진 사람의 원화 평가액과 수출 기업의 원화 매출은 늘어납니다. " +
        `지금 환율(${fmtRate(usd.price)})로 100달러를 결제하면 약 ${won(card.now)}` +
        (isNum(card.diff) && dirOf(m1) !== "flat"
          ? `으로, 한 달 전보다 ${won(Math.abs(card.diff))} ${card.diff > 0 ? "더 듭니다" : "덜 듭니다"}(카드 수수료 제외).`
          : isNum(card.diff)
            ? "으로, 한 달 전과 거의 같습니다(카드 수수료 제외)."
            : "입니다(카드 수수료 제외)."),
    },
  ];

  return { summary: [line1, line2, line3], insights, impacts, faq };
}

/* ───────────────────────────── metadata helpers ───────────────────────────── */

/** "달러 환율 1,412.30원(+0.21%) · 12.07 기준 …" — numbers for <meta description>. */
export function fxMetaLead(rate: FxRate, asOf: number): string {
  const p = currencyProfile(rate.def);
  const date = fmtKstDate(asOf);
  return `${date} ${p.short} 환율 ${p.unitLabel} ${fmtRate(rate.price)}(${fmtPct(rate.changePct)}), 현찰 살 때 약 ${fmtRate(rate.cashBuy)}·팔 때 약 ${fmtRate(rate.cashSell)}(추정).`;
}
