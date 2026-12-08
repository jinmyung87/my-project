/**
 * /stocks/<ticker> content builder — pure functions of the stock data (no fetching, no clock).
 * Descriptive only: no buy/sell calls, no target prices, no forecasts. Every sentence is conditional on the data
 * (up / down / flat / missing) and uses live numbers. 주식 정보는 전부 무료 설명 정보 (자본시장법 제101조 대응).
 */
import { fmtKrw, fmtKrwUnit, fmtKstDate, fmtMoney, fmtPct, fmtUsd, fmtUsdUnit, isNum, toneOf } from "../../format";
import type { Point, Tone } from "../../types";
import type { FaqItem, Impact, Insight, PageContent } from "../contracts";
import { decomposeKrwChange } from "../drivers";
import { computeSignal, topic, type TrendSignal } from "../signal";

const DAY = 86400;

/* ───────────────────────────── particles ───────────────────────────── */

/** Latin-ending words whose Korean reading ends without a final consonant despite the letter rule. */
const NO_BATCHIM_WORDS = new Set(["NAVER"]);

function hasBatchim(word: string): boolean | undefined {
  const w = word.trim().replace(/[\s)\]"'’.]+$/, "");
  if (NO_BATCHIM_WORDS.has(w.toUpperCase())) return false;
  const ch = w.slice(-1);
  if (!ch) return undefined;
  const code = ch.charCodeAt(0);
  if (code >= 0xac00 && code <= 0xd7a3) return (code - 0xac00) % 28 !== 0;
  if (/[0-9]/.test(ch)) return "013678".includes(ch);
  if (/[a-z]/i.test(ch)) return "lmnr".includes(ch.toLowerCase());
  return undefined;
}

/**
 * Korean particle that never falls back to the "은(는)" form for Hangul, digits or Latin letters:
 * particle("삼성전자", "은/는") → "삼성전자는", particle("SK하이닉스", "이/가") → "SK하이닉스가", particle("AMD", "은/는") → "AMD는".
 * For "으로/로", a final ㄹ takes "로".
 */
export function particle(word: string, pair: "은/는" | "이/가" | "을/를" | "과/와" | "으로/로"): string {
  const [withB, without] = pair.split("/");
  const b = hasBatchim(word);
  if (b === undefined) return `${word}${without}`; // symbol endings: pick the no-batchim form rather than "은(는)"
  if (pair === "으로/로" && b) {
    const w = word.trim().replace(/[\s)\]"'’.]+$/, "");
    const code = w.charCodeAt(w.length - 1);
    if (code >= 0xac00 && code <= 0xd7a3 && (code - 0xac00) % 28 === 8) return `${word}로`; // ㄹ 받침
    if (/[l178]$/i.test(w)) return `${word}로`; // ㄹ 받침: …l, 일·칠·팔
  }
  return `${word}${b ? withB : without}`;
}

/* ───────────────────────────── numeric helpers ───────────────────────────── */

/**
 * % change from the close `days` calendar days before the last point. When the series starts slightly after the
 * target (a "1y" range begins ~365 days back), the first point is used if it is within `tolDays` of the target.
 */
export function returnOverDays(points: Point[], days: number, tolDays = 10): number | undefined {
  if (points.length < 2) return undefined;
  const end = points[points.length - 1];
  const target = end[0] - days * DAY;
  let base: number | undefined;
  for (const p of points) {
    if (p[0] <= target) base = p[1];
    else break;
  }
  if (base === undefined && points[0][0] - target <= tolDays * DAY && points[0][0] < end[0]) base = points[0][1];
  if (base === undefined || !(base > 0) || !isNum(end[1])) return undefined;
  const r = (end[1] / base - 1) * 100;
  return isNum(r) ? r : undefined;
}

export interface PeriodReturn {
  key: "1w" | "1m" | "3m" | "1y";
  label: string;
  days: number;
  pct?: number;
}

export const PERIODS: ReadonlyArray<Omit<PeriodReturn, "pct">> = [
  { key: "1w", label: "1주", days: 7 },
  { key: "1m", label: "1개월", days: 30 },
  { key: "3m", label: "3개월", days: 91 },
  { key: "1y", label: "1년", days: 365 },
];

export function periodReturns(points: Point[]): PeriodReturn[] {
  return PERIODS.map((p) => ({ ...p, pct: returnOverDays(points, p.days) }));
}

/** Position of `price` inside [low, high] as 0–100 (clamped); undefined when the range is unusable. */
export function position52(price: number | undefined, low: number | undefined, high: number | undefined): number | undefined {
  if (!isNum(price) || !isNum(low) || !isNum(high) || !(high > low) || !(low > 0)) return undefined;
  const p = ((price - low) / (high - low)) * 100;
  return Math.min(100, Math.max(0, p));
}

export function positionWord(pos: number): string {
  if (pos >= 90) return "최고가 부근";
  if (pos >= 65) return "상단";
  if (pos > 35) return "중간";
  if (pos > 10) return "하단";
  return "최저가 부근";
}

export interface RelativePerf {
  key: PeriodReturn["key"];
  label: string;
  stock?: number;
  index?: number;
  /** stock − index, %p */
  diff?: number;
}

export function relativePerformance(stock: Point[], index: Point[] | undefined): RelativePerf[] {
  return PERIODS.filter((p) => p.key !== "1w").map((p) => {
    const s = returnOverDays(stock, p.days);
    const i = index?.length ? returnOverDays(index, p.days) : undefined;
    return { key: p.key, label: p.label, stock: s, index: i, diff: isNum(s) && isNum(i) ? s - i : undefined };
  });
}

/* ───────────────────────────── builder ───────────────────────────── */

export interface StockPageInput {
  name: string;
  ticker: string;
  market: "KR" | "US";
  sector: string;
  currency: "KRW" | "USD";
  /** null when no quote at all */
  price?: number;
  change?: number;
  changePct?: number;
  /** unix seconds of the quote */
  time?: number;
  /** daily closes incl. the live quote */
  history: Point[];
  high52?: number;
  low52?: number;
  marketCapKrw?: number;
  marketCapUsd?: number;
  mcapEstimated?: boolean;
  usdkrw?: number;
  usdkrwChangePct?: number;
  index?: { name: string; changePct?: number; history: Point[] } | null;
  /** today's change of same-sector stocks (other names) */
  peers?: Array<{ name: string; changePct?: number }>;
}

export interface StockPageContent extends PageContent {
  hasData: boolean;
  h1: string;
  /** "186,100원" / "$130.87" */
  priceText: string;
  /** US only: "약 190,000원" */
  krwText?: string;
  periods: PeriodReturn[];
  pos52?: number;
  relative: RelativePerf[];
  signal: TrendSignal;
  /** sentence for the 52-week block */
  rangeSentence: string;
  /** sentence for the relative-performance block */
  relativeSentence: string;
}

function money(n: number | undefined, currency: "KRW" | "USD"): string {
  return currency === "KRW" ? fmtKrw(n) : fmtUsd(n);
}

/** "1.20% 올랐습니다" / "0.80% 내렸습니다" / "보합(0.00%)이었습니다" — no trailing period */
function movedPhrase(pct: number): string {
  const t = toneOf(pct, 0.005);
  if (t === "up") return `${fmtPct(Math.abs(pct), 2, false)} 올랐습니다`;
  if (t === "down") return `${fmtPct(Math.abs(pct), 2, false)} 내렸습니다`;
  return "보합(0.00%)이었습니다";
}

function pp(n: number): string {
  return `${Math.abs(n).toFixed(1)}%p`;
}

/** computeSignal() uses topic() whose Latin rule misreads a few names (NAVER) — rewrite with particle(). */
function fixSignalSubject(signal: TrendSignal, subject: string): TrendSignal {
  const wrong = topic(subject);
  const right = particle(subject, "은/는");
  return wrong === right ? signal : { ...signal, summary: signal.summary.split(wrong).join(right) };
}

export function stockH1(input: Pick<StockPageInput, "name" | "ticker" | "market" | "currency" | "price" | "usdkrw">): string {
  const { name, ticker, market, price, usdkrw } = input;
  if (market === "KR") return isNum(price) ? `${name} 주가 — 오늘 ${fmtKrw(price)}` : `${name} 주가`;
  const label = name === ticker ? `${name} 주가` : `${name} 주가 (${ticker})`;
  if (!isNum(price)) return label;
  const krw = isNum(usdkrw) ? ` (원화 약 ${fmtKrw(price * usdkrw)})` : "";
  return `${label} — 오늘 ${fmtUsd(price)}${krw}`;
}

export function buildStockPageContent(input: StockPageInput): StockPageContent {
  const { name, ticker, market, currency, sector } = input;
  const subj = `${name} 주가`;
  const history = input.history ?? [];
  const signal = fixSignalSubject(computeSignal(history, { subject: subj }), subj);
  const periods = periodReturns(history);
  const relative = relativePerformance(history, input.index?.history);
  const h1 = stockH1(input);
  const price = input.price;
  const hasData = isNum(price) && price > 0;
  const priceText = hasData ? money(price, currency) : "-";
  const krwPrice = hasData && market === "US" && isNum(input.usdkrw) ? price * input.usdkrw : undefined;
  const krwText = isNum(krwPrice) ? `약 ${fmtKrw(krwPrice)}` : undefined;
  const pos52 = position52(price, input.low52, input.high52);
  const date = isNum(input.time) && input.time > 0 ? fmtKstDate(input.time) : undefined;
  const idxName = input.index?.name ?? (market === "KR" ? "코스피" : "나스닥");

  if (!hasData) {
    const faq: FaqItem[] = [
      {
        q: `${subj} 오늘 얼마인가요?`,
        a: `지금은 ${name}(${ticker}) 시세 데이터를 불러오지 못했습니다. 잠시 뒤 다시 확인해 주세요. 시세가 들어오면 현재가, 52주 최고·최저, 기간별 수익률과 추세 진단을 이 페이지에서 보여 드립니다.`,
      },
      {
        q: `${name} 주가 전망도 알려 주나요?`,
        a: "시세나침반은 주가 예측이나 목표 가격, 매수·매도 의견을 제공하지 않습니다. 지난 가격 흐름을 규칙으로 요약한 추세 진단과 52주 위치 같은 설명 정보만 보여 드립니다.",
      },
    ];
    return {
      hasData: false,
      h1,
      priceText,
      periods,
      relative,
      signal,
      rangeSentence: "52주 범위 데이터가 없습니다.",
      relativeSentence: "비교할 가격 이력이 없습니다.",
      summary: [
        `${name}(${ticker}) 시세 데이터를 지금은 불러오지 못했습니다.`,
        "데이터 제공처 연결이 일시적으로 끊겼을 수 있습니다.",
        "잠시 뒤 새로고침하거나 주식 시세 허브에서 다른 종목을 확인해 보세요.",
      ],
      insights: [],
      impacts: [],
      faq,
    };
  }

  const chg = isNum(input.changePct) ? input.changePct : 0;
  const ret1m = periods.find((p) => p.key === "1m")?.pct;
  const ret1y = periods.find((p) => p.key === "1y")?.pct;
  const rel1m = relative.find((r) => r.key === "1m");

  /* summary — 무슨 일 / 왜(맥락) / 내게 의미 */
  const line1 =
    `${particle(subj, "은/는")} ${date ? `${date} 기준 ` : ""}${particle(`${priceText}${krwText ? `(원화 ${krwText})` : ""}`, "으로/로")} ` +
    `전일보다 ${movedPhrase(chg)}.`;

  let line2: string;
  if (rel1m && isNum(rel1m.stock) && isNum(rel1m.index) && isNum(rel1m.diff)) {
    const cmp =
      Math.abs(rel1m.diff) < 0.5
        ? `${particle(idxName, "과/와")} 비슷한 흐름입니다(지수 ${fmtPct(rel1m.index, 1)})`
        : rel1m.diff > 0
          ? `${idxName} 지수(${fmtPct(rel1m.index, 1)})보다 ${pp(rel1m.diff)} 높은 성과입니다`
          : `${idxName} 지수(${fmtPct(rel1m.index, 1)})보다 ${pp(rel1m.diff)} 낮은 성과입니다`;
    line2 = `최근 1개월 수익률은 ${fmtPct(rel1m.stock, 1)}로 같은 기간 ${cmp}.`;
  } else if (isNum(ret1m)) {
    line2 = `최근 1개월 수익률은 ${fmtPct(ret1m, 1)}입니다.`;
  } else {
    line2 = isNum(input.index?.changePct)
      ? `같은 날 ${idxName} 지수는 ${fmtPct(input.index.changePct)} 움직였습니다.`
      : `${sector} 업종 종목으로, 기간 수익률을 계산할 가격 이력이 아직 부족합니다.`;
  }

  let line3: string;
  if (isNum(pos52)) {
    line3 = `52주 범위(${money(input.low52, currency)}~${money(input.high52, currency)})의 ${pos52.toFixed(0)}% 지점(${positionWord(pos52)})이며, 추세 진단은 '${signal.label}'입니다.`;
  } else {
    line3 = signal.enoughData ? `추세 진단은 '${signal.label}'(점수 ${signal.score > 0 ? "+" : ""}${signal.score})입니다.` : "가격 이력이 짧아 52주 위치와 추세 진단은 데이터가 쌓이면 표시됩니다.";
  }

  /* 52-week sentence */
  let rangeSentence = "52주 범위 데이터가 없습니다.";
  if (isNum(pos52) && isNum(input.high52) && isNum(input.low52) && isNum(price)) {
    const fromHigh = (price / input.high52 - 1) * 100;
    const fromLow = (price / input.low52 - 1) * 100;
    rangeSentence =
      `현재가 ${particle(priceText, "은/는")} 최근 52주 최저 ${money(input.low52, currency)}보다 ${fmtPct(Math.abs(fromLow), 1, false)} 높고, ` +
      `최고 ${money(input.high52, currency)}보다 ${fmtPct(Math.abs(fromHigh), 1, false)} 낮은 위치(범위의 ${pos52.toFixed(0)}%)입니다.`;
    if (Math.abs(fromHigh) < 0.05) rangeSentence = `현재가 ${particle(priceText, "은/는")} 최근 52주 최고가와 같은 수준입니다(최저 대비 ${fmtPct(fromLow, 1)}).`;
    else if (Math.abs(fromLow) < 0.05) rangeSentence = `현재가 ${particle(priceText, "은/는")} 최근 52주 최저가와 같은 수준입니다(최고 대비 ${fmtPct(fromHigh, 1)}).`;
  }

  /* relative sentence */
  const relParts = relative.filter((r) => isNum(r.diff)).map((r) => `${r.label} ${(r.diff as number) >= 0 ? "+" : "-"}${pp(r.diff as number)}`);
  const relativeSentence = relParts.length
    ? `${idxName} 지수 대비 초과·미달 수익률(종목 수익률 − 지수 수익률): ${relParts.join(", ")}. 지수와 비교한 과거 성과이며 앞으로의 성과를 뜻하지 않습니다.`
    : `${idxName} 지수와 비교할 수 있는 가격 이력이 부족합니다.`;

  /* insights */
  const insights: Insight[] = [];
  const idxChg = input.index?.changePct;
  if (isNum(idxChg)) {
    const gap = chg - idxChg;
    const tone: Tone = toneOf(chg, 0.005);
    const title =
      Math.abs(gap) < 0.3 ? `${idxName} 지수와 비슷하게 움직인 하루` : gap > 0 ? `${idxName} 지수보다 강했던 하루` : `${idxName} 지수보다 약했던 하루`;
    insights.push({
      kind: "why",
      title,
      body: `${particle(name, "은/는")} 전일 대비 ${fmtPct(chg)}, 같은 날 ${idxName} 지수는 ${fmtPct(idxChg)} 움직여 차이는 ${gap >= 0 ? "+" : "-"}${pp(gap)}입니다. 지수 대비 차이가 크면 시장 전체보다 종목·업종 고유 요인의 영향이 컸다는 뜻일 수 있습니다.`,
      tone,
    });
  }
  const peers = (input.peers ?? []).filter((p) => isNum(p.changePct));
  if (peers.length) {
    const avg = peers.reduce((s, p) => s + (p.changePct as number), 0) / peers.length;
    const ups = peers.filter((p) => toneOf(p.changePct) === "up").length;
    const downs = peers.filter((p) => toneOf(p.changePct) === "down").length;
    insights.push({
      kind: "driver",
      title: peers.length === 1 ? `같은 ${sector} 업종 ${peers[0].name} ${fmtPct(avg)}` : `같은 ${sector} 업종 ${peers.length}개 종목 평균 ${fmtPct(avg)}`,
      body: `이 사이트가 다루는 같은 업종 종목(${peers.slice(0, 4).map((p) => p.name).join(", ")}${peers.length > 4 ? " 등" : ""}) 가운데 오른 종목 ${ups}개, 내린 종목 ${downs}개입니다. ${name}의 오늘 등락(${fmtPct(chg)})은 업종 평균보다 ${chg - avg >= 0 ? "높습니다" : "낮습니다"}(${chg - avg >= 0 ? "+" : "-"}${pp(chg - avg)}).`,
      tone: toneOf(avg),
    });
  }
  const st = signal.stats;
  if (signal.enoughData && isNum(st.volAnnual)) {
    const daily = st.volAnnual / Math.sqrt(252);
    const rsiText = isNum(st.rsi14)
      ? st.rsi14 >= 70
        ? ` RSI(14)는 ${particle(st.rsi14.toFixed(0), "으로/로")} 단기 과열로 분류되는 구간입니다.`
        : st.rsi14 <= 30
          ? ` RSI(14)는 ${particle(st.rsi14.toFixed(0), "으로/로")} 단기 과매도로 분류되는 구간입니다.`
          : ` RSI(14)는 ${particle(st.rsi14.toFixed(0), "으로/로")} 과열·과매도 어느 쪽도 아닙니다.`
      : "";
    insights.push({
      kind: "watch",
      title: `변동성 연 ${st.volAnnual.toFixed(0)}% — 하루 ±${daily.toFixed(1)}% 안팎`,
      body: `최근 60거래일 가격 변동성은 연환산 ${st.volAnnual.toFixed(1)}%로, 하루 ±${daily.toFixed(2)}% 정도의 등락은 통계적으로 흔한 범위입니다.${rsiText}`,
      tone: "flat",
    });
  }
  if (isNum(ret1y)) {
    insights.push({
      kind: "context",
      title: `최근 1년 ${fmtPct(ret1y, 1)}`,
      body: `1년 전 종가와 비교하면 ${ret1y >= 0 ? `${fmtPct(ret1y, 1, false)} 오른` : `${fmtPct(Math.abs(ret1y), 1, false)} 내린`} 수준입니다. 배당은 반영하지 않은 가격 수익률입니다.`,
      tone: toneOf(ret1y),
    });
  }

  /* impacts — US only: 원화 기준 오늘 등락 */
  const impacts: Impact[] = [];
  if (market === "US" && isNum(input.usdkrwChangePct) && isNum(krwPrice)) {
    const d = decomposeKrwChange(chg, input.usdkrwChangePct);
    impacts.push({
      audience: "원화로 미국 주식을 보유했다면",
      title: `원화 기준 오늘 등락 ${fmtPct(d.total)}`,
      body: `달러 주가 ${fmtPct(chg)}와 원/달러 환율 ${fmtPct(input.usdkrwChangePct)}가 합쳐진 결과입니다. 1주를 원화로 환산하면 ${fmtKrw(krwPrice)}입니다(각 시장 종가 기준 단순 합성, 추정).`,
      metric: fmtPct(d.total),
      sentiment: d.total > 0.05 ? "positive" : d.total < -0.05 ? "negative" : "neutral",
      href: "/exchange/usd",
    });
  }

  /* FAQ with live numbers */
  const faq: FaqItem[] = [];
  faq.push({
    q: `${subj} 오늘 얼마인가요?`,
    a:
      `${date ? `${date} 기준 ` : ""}${name}(${ticker}) 주가는 ${priceText}${krwText ? `(원화 ${krwText})` : ""}입니다. 전일보다 ${movedPhrase(chg)}.` +
      (market === "KR" ? " 국내 주식 시세는 제공처 사정에 따라 지연될 수 있습니다." : " 미국 주식은 정규장 기준이며 시간외 거래 가격과 다를 수 있습니다."),
  });
  if (isNum(input.high52) && isNum(input.low52)) {
    faq.push({
      q: `${name} 52주 최고가와 최저가는 얼마인가요?`,
      a: `최근 52주 최고가는 ${money(input.high52, currency)}, 최저가는 ${money(input.low52, currency)}입니다. ${rangeSentence}`,
    });
  }
  const pr = periods.filter((p) => isNum(p.pct));
  if (pr.length) {
    faq.push({
      q: `${name} 최근 수익률은 어느 정도인가요?`,
      a: `종가 기준 가격 수익률은 ${pr.map((p) => `${p.label} ${fmtPct(p.pct, 1)}`).join(", ")}입니다. 배당과 세금·수수료는 반영하지 않았습니다.`,
    });
  }
  if (isNum(input.marketCapKrw)) {
    faq.push({
      q: `${name} 시가총액은 얼마인가요?`,
      a: input.mcapEstimated
        ? `상장주식수 추정치에 현재가를 곱한 추정 시가총액은 약 ${fmtKrwUnit(input.marketCapKrw)}입니다. 실제 상장주식수와 차이가 있을 수 있어 추정치로만 참고하세요.`
        : `시가총액은 약 ${fmtUsdUnit(input.marketCapUsd)}(원화 약 ${fmtKrwUnit(input.marketCapKrw)})입니다. 원화 금액은 현재 원/달러 환율로 환산한 값입니다.`,
    });
  }
  faq.push({
    q: `${name} 주가 전망은 어떤가요?`,
    a:
      `시세나침반은 주가 예측이나 목표 가격, 매수·매도 의견을 제공하지 않습니다. ` +
      (signal.enoughData
        ? `대신 지난 가격 흐름을 규칙으로 요약한 추세 진단은 현재 '${signal.label}'(점수 ${signal.score > 0 ? "+" : ""}${signal.score}, -100~+100)입니다. 이는 지금까지의 흐름에 대한 설명이며 앞으로의 방향을 뜻하지 않습니다.`
        : "가격 이력이 짧아 추세 진단도 아직 계산하지 않았습니다."),
  });
  if (market === "US" && isNum(krwPrice) && isNum(input.usdkrw)) {
    faq.push({
      q: `${name} 주식 1주는 원화로 얼마인가요?`,
      a: `${fmtUsd(price)} × 원/달러 환율 ${fmtKrw(input.usdkrw)} ≈ ${fmtKrw(krwPrice)}입니다. 실제 매수 시에는 증권사 환전 수수료(환율 우대에 따라 다름)가 더해집니다.`,
    });
  }

  return {
    hasData: true,
    h1,
    priceText,
    krwText,
    periods,
    pos52,
    relative,
    signal,
    rangeSentence,
    relativeSentence,
    summary: [line1, line2, line3],
    insights,
    impacts,
    faq,
  };
}

/** Meta description with the latest numbers. */
export function stockMetaDescription(input: StockPageInput, content: StockPageContent): string {
  const { name, ticker } = input;
  if (!content.hasData) return `${name}(${ticker}) 주가 현재가, 52주 최고·최저, 기간별 수익률과 추세 진단을 무료로 확인하세요.`;
  const bits: string[] = [];
  bits.push(`${isNum(input.time) && input.time > 0 ? `${fmtKstDate(input.time)} ` : ""}${name}(${ticker}) ${fmtMoney(input.price, input.currency)}${content.krwText ? `(원화 ${content.krwText})` : ""}, 전일 대비 ${fmtPct(input.changePct ?? 0)}`);
  if (isNum(content.pos52)) bits.push(`52주 범위의 ${content.pos52.toFixed(0)}% 위치`);
  const y = content.periods.find((p) => p.key === "1y")?.pct;
  if (isNum(y)) bits.push(`1년 ${fmtPct(y, 1)}`);
  return `${bits.join(", ")}. 기간별 수익률, 지수 대비 성과, 추세 진단을 데이터로 정리했습니다(투자 권유 아님).`;
}
