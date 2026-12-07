/**
 * /stocks content builder — pure functions of StockData (no fetching, no clock).
 * Every sentence is derived from the data and is written to stay true when markets go up, down or flat.
 * Descriptive only: no buy/sell calls, no target prices. Nothing here is premium-gated (자본시장법 제101조 대응:
 * 주식·지수 관련 정보는 전부 무료 설명 정보로 제공).
 */
import { fmtKrw, fmtKrwUnit, fmtKstDateTime, fmtNum, fmtPct, isNum, toneOf } from "../../format";
import type { Point, Quote, StockData, StockQuote, Tone } from "../../types";
import type { FaqItem, Impact, Insight, PageContent, Sentiment } from "../contracts";
import { decomposeKrwChange, describeCorrelation, describeKrwChange, returnCorrelation } from "../drivers";
import { annualVol, maxDrawdown } from "../indicators";
import { changeOverDays, dayIndex, values } from "../series";
import { computeSignal, type TrendSignal } from "../signal";

/* ───────────────────────────── small text helpers ───────────────────────────── */

const DIGIT_HAS_BATCHIM = [true, true, false, true, false, false, true, true, true, false]; // 영 일 이 삼 사 오 육 칠 팔 구

/**
 * Korean particle picker: josa("코스피", "은/는") → "코스피는", josa("삼성전자", "이/가") → "삼성전자가".
 * Words ending in Latin letters or symbols get the neutral "은(는)" form.
 */
export function josa(word: string, pair: "은/는" | "이/가" | "을/를" | "과/와"): string {
  const [withBatchim, without] = pair.split("/");
  const w = word.trim();
  const ch = w.charCodeAt(w.length - 1);
  if (ch >= 0xac00 && ch <= 0xd7a3) return `${word}${(ch - 0xac00) % 28 !== 0 ? withBatchim : without}`;
  if (ch >= 48 && ch <= 57) return `${word}${DIGIT_HAS_BATCHIM[ch - 48] ? withBatchim : without}`;
  return `${word}${withBatchim}(${without})`;
}

/** "올랐습니다" / "내렸습니다" / "보합이었습니다" by direction. */
export function pick<T>(pct: number | null | undefined, up: T, down: T, flat: T): T {
  const t = toneOf(pct);
  return t === "up" ? up : t === "down" ? down : flat;
}

/** "1.20% 올랐습니다." / "0.80% 내렸습니다." / "변동이 거의 없었습니다(보합)." — ends the sentence */
function moved(pct: number): string {
  return pick(pct, `${fmtPct(Math.abs(pct), 2, false)} 올랐습니다.`, `${fmtPct(Math.abs(pct), 2, false)} 내렸습니다.`, "변동이 거의 없었습니다(보합).");
}

function sentimentOf(pct: number | null | undefined, eps = 0.05): Sentiment {
  if (!isNum(pct)) return "neutral";
  return pct > eps ? "positive" : pct < -eps ? "negative" : "neutral";
}

const pt = (n: number) => fmtNum(n, 2);
/** "2,650.12포인트" — use before particles (로/이며) so the particle never depends on the last digit */
const ptW = (n: number) => `${fmtNum(n, 2)}포인트`;

function avg(xs: number[]): number | undefined {
  return xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : undefined;
}

/* ───────────────────────────── index helpers ───────────────────────────── */

export function indexByKey(stocks: StockData | null | undefined, key: string): Quote | undefined {
  return stocks?.indices.find((i) => i.key === key);
}

/**
 * For each point of `base`, the latest `lead` value from a STRICTLY earlier UTC day.
 * Used to pair a Korean session with the US session that closed before it opened
 * (KOSPI on day D reacts to the US close of day D−1).
 */
export function laggedSeries(base: Point[], lead: Point[]): Point[] {
  const out: Point[] = [];
  let j = 0;
  let lastLead: number | undefined;
  for (const [t, v] of base) {
    if (!Number.isFinite(t) || !Number.isFinite(v)) continue;
    const d = dayIndex(t);
    while (j < lead.length && dayIndex(lead[j][0]) < d) {
      if (Number.isFinite(lead[j][1]) && lead[j][1] > 0) lastLead = lead[j][1];
      j++;
    }
    if (lastLead !== undefined) out.push([t, lastLead]);
  }
  return out;
}

/** Correlation of "전날 밤 미국 지수 등락" with "다음 날 국내 지수 등락" over the last `days` sessions. */
export function overnightCorrelation(kr: Point[] | undefined, us: Point[] | undefined, days = 60): number | undefined {
  if (!kr?.length || !us?.length) return undefined;
  return returnCorrelation(kr, laggedSeries(kr, us), days);
}

/**
 * Daily closes with the live quote folded in as the latest point: replaces the last close when it is from the same
 * (UTC) day, appends otherwise. Keeps "현재 대비" figures consistent with the price shown in the hero — the long
 * history can end one session (or, offline, several) before the quote.
 */
export function seriesWithQuote(points: Point[] | null | undefined, quote: Pick<Quote, "price" | "time"> | null | undefined): Point[] {
  const pts = points ?? [];
  if (!quote || !isNum(quote.price) || !(quote.price > 0) || !isNum(quote.time) || !pts.length) return pts;
  const last = pts[pts.length - 1];
  if (quote.time < last[0] && dayIndex(quote.time) !== dayIndex(last[0])) return pts; // quote older than the history
  const live: Point = [Math.max(quote.time, last[0]), quote.price];
  return dayIndex(quote.time) === dayIndex(last[0]) ? [...pts.slice(0, -1), live] : [...pts, live];
}

/** computeSignal() writes "{subject}은(는)"; use the right particle where it can be decided. */
function fixSubject(signal: TrendSignal, subject: string): TrendSignal {
  return { ...signal, summary: signal.summary.replace(`${subject}은(는)`, josa(subject, "은/는")) };
}

export interface VixRegime {
  label: "낮은 변동성" | "평균 수준" | "경계 구간" | "공포 구간";
  note: string;
}

/** Conventional VIX zones (descriptive rule of thumb, not a forecast). */
export function vixRegime(v: number): VixRegime {
  if (v >= 30) return { label: "공포 구간", note: "30 이상 — 시장이 큰 폭의 등락을 예상하는 구간" };
  if (v >= 20) return { label: "경계 구간", note: "20~30 — 평소보다 불안 심리가 높은 구간" };
  if (v >= 15) return { label: "평균 수준", note: "15~20 — 장기 평균 부근" };
  return { label: "낮은 변동성", note: "15 미만 — 시장이 안정적이라고 보는 구간" };
}

export interface ProfileItem {
  label: string;
  value: string;
  sub?: string;
  tone?: Tone;
}

export interface IndexProfile {
  name: string;
  signal: TrendSignal;
  items: ProfileItem[];
  /** one descriptive paragraph built from the numbers above */
  sentence: string;
}

function positionWord(pos: number): string {
  if (pos >= 80) return "상단·고점 부근";
  if (pos >= 60) return "중상단";
  if (pos > 40) return "중간";
  if (pos > 20) return "중하단";
  return "하단·저점 부근";
}

/**
 * Free descriptive profile of an index: 52주 위치, 추세 진단, 변동성, 기간 수익률, (장기 이력이 있으면) 최대 낙폭.
 * `points` = daily closes oldest first (1 year or 10 years).
 */
export function buildIndexProfile(name: string, points: Point[] | null | undefined, subject = name): IndexProfile {
  const pts = points ?? [];
  const signal = fixSubject(computeSignal(pts, { subject }), subject);
  const s = signal.stats;
  const v = values(pts);
  const items: ProfileItem[] = [];
  if (!signal.enoughData) {
    return { name, signal, items, sentence: `${name}의 위치와 변동성을 계산하기에 가격 이력이 부족합니다.` };
  }

  if (isNum(s.pos52)) {
    items.push({ label: "52주 범위 내 위치", value: `${s.pos52.toFixed(0)}%`, sub: "0% = 1년 최저, 100% = 1년 최고" });
  }
  if (isNum(s.high52) && isNum(s.fromHigh52)) {
    items.push({ label: "52주 최고", value: pt(s.high52), sub: `현재 ${fmtPct(s.fromHigh52, 1)}`, tone: toneOf(s.fromHigh52) });
  }
  if (isNum(s.low52) && isNum(s.price) && s.low52 > 0) {
    const fromLow = (s.price / s.low52 - 1) * 100;
    items.push({ label: "52주 최저", value: pt(s.low52), sub: `현재 ${fmtPct(fromLow, 1)}`, tone: toneOf(fromLow) });
  }
  const dailyPct = isNum(s.volAnnual) ? s.volAnnual / Math.sqrt(252) : undefined;
  if (isNum(s.volAnnual) && isNum(dailyPct)) {
    items.push({ label: "변동성 (60거래일, 연환산)", value: `${s.volAnnual.toFixed(1)}%`, sub: `하루 기준 약 ±${dailyPct.toFixed(2)}%` });
  }
  if (isNum(s.ret20)) items.push({ label: "최근 20거래일", value: fmtPct(s.ret20), tone: toneOf(s.ret20) });
  if (isNum(s.ret60)) items.push({ label: "최근 60거래일", value: fmtPct(s.ret60), tone: toneOf(s.ret60) });
  if (isNum(s.ret250) && v.length > 200) items.push({ label: "최근 1년", value: fmtPct(s.ret250), tone: toneOf(s.ret250) });
  const years = pts.length > 1 ? (pts[pts.length - 1][0] - pts[0][0]) / (365.25 * 86400) : 0;
  const mdd = years >= 3 ? maxDrawdown(v) : undefined;
  if (isNum(mdd)) {
    items.push({ label: `최대 낙폭 (최근 ${Math.round(years)}년)`, value: fmtPct(mdd * 100, 1), sub: "고점 대비 가장 깊었던 하락", tone: toneOf(mdd) });
  }

  const parts: string[] = [];
  if (isNum(s.pos52) && isNum(s.fromHigh52)) {
    parts.push(
      `${josa(name, "은/는")} 최근 1년 범위의 ${s.pos52.toFixed(0)}% 지점(${positionWord(s.pos52)})에 있으며, 1년 최고치보다 ${fmtPct(Math.abs(s.fromHigh52), 1, false)} 낮습니다.`,
    );
  }
  if (isNum(s.volAnnual) && isNum(dailyPct)) {
    const volYear = annualVol(v, 250, 252);
    let cmp = "";
    if (isNum(volYear) && volYear > 0 && v.length > 200) {
      const ratio = s.volAnnual / volYear;
      cmp =
        ratio >= 1.15
          ? ` 최근 1년 평균(${volYear.toFixed(1)}%)보다 높아 요즘 등락이 평소보다 큰 편입니다.`
          : ratio <= 0.85
            ? ` 최근 1년 평균(${volYear.toFixed(1)}%)보다 낮아 요즘 등락이 평소보다 작은 편입니다.`
            : ` 최근 1년 평균(${volYear.toFixed(1)}%)과 비슷한 수준입니다.`;
    }
    parts.push(`최근 60거래일 변동성은 연환산 ${s.volAnnual.toFixed(1)}%로, 하루 ±${dailyPct.toFixed(2)}% 안팎의 등락이 통계적으로 흔한 수준입니다.${cmp}`);
  }
  parts.push(`추세 진단은 '${signal.label}'(점수 ${signal.score > 0 ? "+" : ""}${signal.score})입니다.`);
  return { name, signal, items, sentence: parts.join(" ") };
}

/* ───────────────────────────── KR universe stats ───────────────────────────── */

export interface KrBreadth {
  total: number;
  up: number;
  down: number;
  flat: number;
  /** sectors with ≥ 2 tracked names, sorted by average change desc */
  sectors: Array<{ sector: string; avg: number; n: number }>;
  totalCapKrw: number;
}

export function krBreadth(kr: StockQuote[]): KrBreadth {
  let up = 0;
  let down = 0;
  let flat = 0;
  const bySector = new Map<string, number[]>();
  let totalCapKrw = 0;
  for (const s of kr) {
    const t = toneOf(s.changePct);
    if (t === "up") up++;
    else if (t === "down") down++;
    else flat++;
    totalCapKrw += s.marketCapKrw ?? 0;
    if (s.sector && isNum(s.changePct)) bySector.set(s.sector, [...(bySector.get(s.sector) ?? []), s.changePct]);
  }
  const sectors = Array.from(bySector.entries())
    .filter(([, xs]) => xs.length >= 2)
    .map(([sector, xs]) => ({ sector, avg: avg(xs) as number, n: xs.length }))
    .sort((a, b) => b.avg - a.avg);
  return { total: kr.length, up, down, flat, sectors, totalCapKrw };
}

const SEMI_CODES = ["005930", "000660"]; // 삼성전자, SK하이닉스
const FINANCE_SECTORS = new Set(["금융", "보험"]);

/* ───────────────────────────── FAQ (static definitions + live numbers) ───────────────────────────── */

const FALLBACK_SUMMARY: [string, string, string] = [
  "주식 시세 데이터를 지금 불러오지 못했습니다. 잠시 뒤 다시 확인해 주세요.",
  "코스피·코스닥·미국 지수와 환율·금리·변동성 지표는 데이터가 복구되면 자동으로 다시 표시됩니다.",
  "아래 자주 묻는 질문에서 지수와 지표의 의미는 계속 확인할 수 있습니다.",
];

export interface StocksContentExtra {
  /** ~10y daily closes; used for the trend score when available (falls back to the 1y history) */
  kospiLong?: Point[] | null;
  spxLong?: Point[] | null;
}

export function buildStocksContent(stocks: StockData | null | undefined, extra: StocksContentExtra = {}): PageContent {
  const kospi = indexByKey(stocks, "kospi");
  const kosdaq = indexByKey(stocks, "kosdaq");
  const spx = indexByKey(stocks, "spx");
  const nasdaq = indexByKey(stocks, "nasdaq");
  const sox = indexByKey(stocks, "sox");
  const vix = stocks?.macro.vix ?? indexByKey(stocks, "vix");
  const usdkrw = stocks?.macro.usdkrw;
  const us10y = stocks?.macro.us10y;
  const dxy = stocks?.macro.dxy;
  const kr = stocks?.kr ?? [];
  const breadth = krBreadth(kr);

  const kospiSeries = seriesWithQuote(extra.kospiLong?.length ? extra.kospiLong : kospi?.history, kospi);
  const spxSeries = seriesWithQuote(extra.spxLong?.length ? extra.spxLong : spx?.history, spx);
  const kospiSig = computeSignal(kospiSeries, { subject: "코스피" });
  const spxSig = computeSignal(spxSeries, { subject: "S&P 500" });

  const soxCorr = overnightCorrelation(kospi?.history, sox?.history, 60);
  const fxCorr = kospi?.history && usdkrw?.history ? returnCorrelation(kospi.history, usdkrw.history, 60) : undefined;
  /** true when the latest US session closed before the latest KOSPI print */
  const usBefore = kospi && sox ? sox.time < kospi.time : undefined;
  const usWhen = usBefore === false ? "코스피 마감 뒤 열린 미국 장에서" : "직전 미국 장에서";

  const semis = SEMI_CODES.map((c) => kr.find((s) => s.key === c)).filter((s): s is StockQuote => Boolean(s));
  const semiCap = semis.reduce((s, x) => s + (x.marketCapKrw ?? 0), 0);
  const semiShare = breadth.totalCapKrw > 0 && semis.length === SEMI_CODES.length ? (semiCap / breadth.totalCapKrw) * 100 : undefined;

  const usKrwDay = spx && usdkrw ? decomposeKrwChange(spx.changePct, usdkrw.changePct) : undefined;

  /* ── summary ── */
  let summary: [string, string, string] = FALLBACK_SUMMARY;
  if (stocks && (kospi || spx)) {
    const quotes = [kospi, kosdaq, spx, nasdaq].filter((q): q is Quote => Boolean(q)).map((q) => `${q.name} ${pt(q.price)}(${fmtPct(q.changePct)})`);
    let krTail = "";
    if (kospi && kosdaq) {
      const a = toneOf(kospi.changePct);
      const b = toneOf(kosdaq.changePct);
      krTail =
        a === "up" && b === "up"
          ? " 국내 양대 지수가 함께 올랐습니다."
          : a === "down" && b === "down"
            ? " 국내 양대 지수가 함께 내렸습니다."
            : a === "flat" && b === "flat"
              ? " 국내 양대 지수 모두 보합권입니다."
              : " 코스피와 코스닥의 방향이 엇갈렸습니다.";
    }
    const line1 = `${quotes.join(", ")}.${krTail}`;

    const drivers: string[] = [];
    if (sox) drivers.push(`필라델피아 반도체 ${fmtPct(sox.changePct)}`);
    if (usdkrw) drivers.push(`원/달러 환율 ${fmtKrw(usdkrw.price)}(${fmtPct(usdkrw.changePct)})`);
    if (vix) drivers.push(`VIX ${pt(vix.price)}(${vixRegime(vix.price).label})`);
    if (us10y) drivers.push(`미 10년물 금리 ${fmtNum(us10y.price, 2)}%`);
    let relation = "";
    if (kospi && sox && usBefore) {
      const a = toneOf(kospi.changePct);
      const b = toneOf(sox.changePct);
      relation = a === "flat" || b === "flat" ? "" : a === b ? " 코스피는 직전 미국 반도체 지수와 같은 방향으로 움직였습니다." : " 코스피는 직전 미국 반도체 지수와 반대 방향으로 움직였습니다.";
    }
    const line2 = drivers.length ? `함께 볼 지표: ${drivers.join(", ")}.${relation}` : "환율·금리·변동성 지표는 지금 불러오지 못했습니다.";

    const diag: string[] = [];
    if (kospiSig.enoughData) diag.push(`코스피 '${kospiSig.label}'(${kospiSig.score > 0 ? "+" : ""}${kospiSig.score})`);
    if (spxSig.enoughData) diag.push(`S&P 500 '${spxSig.label}'(${spxSig.score > 0 ? "+" : ""}${spxSig.score})`);
    const line3 = [
      diag.length ? `추세 진단은 ${diag.join(", ")}입니다.` : "",
      usKrwDay ? `미국 주식을 원화로 보면 S&P 500 기준 하루 ${fmtPct(usKrwDay.total)}(지수 ${fmtPct(usKrwDay.asset)}, 환율 ${fmtPct(usKrwDay.fx)})입니다.` : "",
    ]
      .filter(Boolean)
      .join(" ");
    summary = [line1, line2, line3 || "추세 진단에 필요한 가격 이력이 부족합니다."];
  }

  /* ── insights ── */
  const insights: Insight[] = [];
  if (kospi) {
    const body: string[] = [`코스피는 ${ptW(kospi.price)}로 전일보다 ${moved(kospi.changePct)}`];
    if (sox) {
      body.push(`${usWhen} 필라델피아 반도체 지수(SOX)는 ${ptW(sox.price)}로 전일보다 ${moved(sox.changePct)}`);
      if (usBefore === false) body.push("이 움직임은 다음 국내 거래일에 시장이 참고하는 변수입니다.");
    }
    if (isNum(semiShare)) body.push(`삼성전자와 SK하이닉스는 이 페이지가 추적하는 국내 대형주 ${breadth.total}개 추정 시가총액 합계의 ${semiShare.toFixed(1)}%를 차지해, 반도체 업황 지표가 지수에 미치는 영향이 큰 구조입니다.`);
    if (isNum(soxCorr)) body.push(`최근 60거래일 동안 '전날 밤 SOX 등락'과 '다음 날 코스피 등락'의 상관계수는 ${soxCorr.toFixed(2)}(${describeCorrelation(soxCorr)})입니다. 상관관계는 함께 움직인 정도를 뜻할 뿐 원인을 증명하지는 않습니다.`);
    insights.push({
      kind: "why",
      title: `코스피 ${fmtPct(kospi.changePct)}${sox ? ` · 미국 반도체 지수 ${fmtPct(sox.changePct)}` : ""}`,
      body: body.join(" "),
      tone: toneOf(kospi.changePct),
    });
  }
  if (usdkrw) {
    const body: string[] = [`원/달러 환율은 ${fmtKrw(usdkrw.price)}으로 전일보다 ${moved(usdkrw.changePct)}`];
    if (dxy) body.push(`달러인덱스는 ${pt(dxy.price)}(${fmtPct(dxy.changePct)})입니다.`);
    body.push("일반적으로 환율 상승(원화 약세)은 외국인 투자자에게 환차손 요인이라 국내 증시 수급에 부담으로, 환율 하락은 그 반대로 거론되는 경향이 있습니다. 다만 늘 그렇게 움직이는 것은 아닙니다.");
    if (isNum(fxCorr)) body.push(`최근 60일 코스피와 원/달러 환율의 일간 등락 상관계수는 ${fxCorr.toFixed(2)}(${describeCorrelation(fxCorr)})입니다.`);
    insights.push({ kind: "driver", title: `원/달러 환율 ${fmtKrw(usdkrw.price)} (${fmtPct(usdkrw.changePct)})`, body: body.join(" "), tone: "flat" });
  }
  if (us10y) {
    const ch = us10y.change;
    const chText = Math.abs(ch) < 0.005 ? "전일과 같은 수준입니다" : `전일보다 ${Math.abs(ch).toFixed(2)}%p ${ch > 0 ? "올랐습니다" : "내렸습니다"}`;
    const body = [`미국 국채 10년물 금리는 ${fmtNum(us10y.price, 2)}%로 ${chText}.`, "금리가 오르면 미래 이익의 현재가치가 낮아져 성장주·기술주 평가에 부담이 되고, 내리면 반대로 작용하는 경향이 있습니다."];
    if (nasdaq) body.push(`같은 날 나스닥은 ${fmtPct(nasdaq.changePct)}였습니다.`);
    insights.push({ kind: "driver", title: `미 10년물 금리 ${fmtNum(us10y.price, 2)}%`, body: body.join(" "), tone: "flat" });
  }
  if (vix) {
    const r = vixRegime(vix.price);
    const daily = vix.price / Math.sqrt(252);
    insights.push({
      kind: "watch",
      title: `VIX ${pt(vix.price)} — ${r.label}`,
      body: `VIX(변동성 지수)는 현재 ${pt(vix.price)}, 전일보다 ${moved(vix.changePct)} '${r.label}'(${r.note})에 해당합니다. 이 수치는 옵션 시장이 앞으로 30일간 S&P 500의 연환산 변동성을 약 ${vix.price.toFixed(1)}%, 하루 기준 약 ±${daily.toFixed(2)}%로 가격에 반영하고 있다는 뜻입니다.`,
      tone: "flat",
    });
  }
  if (breadth.total >= 5) {
    const body = [`추적 중인 국내 대형주 ${breadth.total}개 가운데 ${breadth.up}개가 오르고 ${breadth.down}개가 내렸으며 ${breadth.flat}개는 보합입니다.`];
    const top = breadth.sectors[0];
    const bottom = breadth.sectors[breadth.sectors.length - 1];
    if (top && bottom && top !== bottom) {
      body.push(`2개 종목 이상인 업종 중 평균 등락률이 가장 높은 곳은 ${top.sector}(${fmtPct(top.avg)}, ${top.n}개), 가장 낮은 곳은 ${bottom.sector}(${fmtPct(bottom.avg)}, ${bottom.n}개)입니다.`);
    }
    body.push("전체 상장 종목이 아니라 시가총액 상위 대형주만 집계한 수치입니다.");
    insights.push({
      kind: "watch",
      title: `대형주 ${breadth.total}개 중 상승 ${breadth.up} · 하락 ${breadth.down}`,
      body: body.join(" "),
      tone: breadth.up > breadth.down ? "up" : breadth.down > breadth.up ? "down" : "flat",
    });
  }
  if (kospiSig.enoughData && isNum(kospiSig.stats.pos52) && isNum(kospiSig.stats.fromHigh52)) {
    const s = kospiSig.stats;
    const body = [`코스피는 최근 1년 범위(${pt(s.low52 as number)}~${pt(s.high52 as number)})의 ${(s.pos52 as number).toFixed(0)}% 지점에 있고, 1년 최고치보다 ${fmtPct(Math.abs(s.fromHigh52 as number), 1, false)} 낮습니다.`];
    if (isNum(s.ret20)) body.push(`최근 20거래일 수익률은 ${fmtPct(s.ret20)}입니다.`);
    if (spxSig.enoughData && isNum(spxSig.stats.pos52)) body.push(`S&P 500은 같은 기준으로 ${spxSig.stats.pos52.toFixed(0)}% 지점입니다.`);
    insights.push({ kind: "context", title: `코스피 52주 범위의 ${(s.pos52 as number).toFixed(0)}% 지점`, body: body.join(" "), tone: kospiSig.tone });
  }

  /* ── impacts ── */
  const impacts: Impact[] = [];
  if (kospi) {
    const r20 = kospiSig.stats.ret20;
    const kq20 = kosdaq?.history ? computeSignal(kosdaq.history).stats.ret20 : undefined;
    if (isNum(r20)) {
      impacts.push({
        audience: "국내 주식에 투자 중이라면",
        title: `코스피 최근 20거래일 ${fmtPct(r20)}`,
        metric: fmtPct(r20),
        body: `20거래일 전 코스피와 똑같이 움직이는 자산에 1,000만원이 있었다면 지금 약 ${fmtKrwUnit(Math.round(1e7 * (1 + r20 / 100)))}입니다(단순 계산, 배당·수수료·세금 제외).${isNum(kq20) ? ` 같은 기간 코스닥은 ${fmtPct(kq20)}였습니다.` : ""} 개별 종목은 지수와 다르게 움직일 수 있습니다.`,
        sentiment: sentimentOf(r20),
        href: "#kr-stocks",
      });
    } else {
      impacts.push({
        audience: "국내 주식에 투자 중이라면",
        title: `코스피 하루 ${fmtPct(kospi.changePct)}`,
        metric: fmtPct(kospi.changePct),
        body: `코스피는 ${ptW(kospi.price)}로 전일보다 ${moved(kospi.changePct)} 개별 종목은 지수와 다르게 움직일 수 있습니다.`,
        sentiment: sentimentOf(kospi.changePct),
        href: "#kr-stocks",
      });
    }
  }
  if (spx && usdkrw && usKrwDay) {
    const body: string[] = [
      `${describeKrwChange(usKrwDay, { total: "원화 환산", asset: "S&P 500", fx: "환율" })}.`,
      `달러로는 ${fmtPct(usKrwDay.asset)}였지만 원/달러 환율이 ${fmtPct(usKrwDay.fx)} 움직여, 원화로 본 평가액 변화는 ${fmtPct(usKrwDay.total)}입니다.`,
    ];
    const spx30 = spx.history ? changeOverDays(spx.history, 30) : undefined;
    const fx30 = usdkrw.history ? changeOverDays(usdkrw.history, 30) : undefined;
    if (isNum(spx30) && isNum(fx30)) {
      const m = decomposeKrwChange(spx30, fx30);
      body.push(`최근 30일로 보면 지수 ${fmtPct(m.asset)}, 환율 ${fmtPct(m.fx)}로 원화 환산 ${fmtPct(m.total)}입니다.`);
    }
    body.push("각 시장 종가 기준의 단순 합성(추정)이며 환전 수수료와 세금은 반영하지 않았습니다.");
    impacts.push({
      audience: "미국 주식에 투자 중이라면",
      title: `S&P 500 원화 환산 하루 ${fmtPct(usKrwDay.total)}`,
      metric: fmtPct(usKrwDay.total),
      body: body.join(" "),
      sentiment: sentimentOf(usKrwDay.total),
      href: "/exchange",
    });
  }
  if (semis.length) {
    const semiAvg = avg(semis.map((s) => s.changePct));
    const body: string[] = [semis.map((s) => `${s.name} ${fmtKrw(s.price)}(${fmtPct(s.changePct)})`).join(", ") + "."];
    if (isNum(semiShare)) body.push(`두 종목은 추적 대상 대형주 ${breadth.total}개 추정 시총 합계의 ${semiShare.toFixed(1)}%입니다.`);
    if (sox) body.push(`${usWhen} 필라델피아 반도체 지수는 ${fmtPct(sox.changePct)}였습니다.`);
    if (isNum(soxCorr)) body.push(`최근 60거래일 전날 밤 SOX와 다음 날 코스피의 상관계수는 ${soxCorr.toFixed(2)}입니다.`);
    impacts.push({
      audience: "반도체 비중이 높은 포트폴리오라면",
      title: semis.map((s) => `${s.name} ${fmtPct(s.changePct)}`).join(" · "),
      metric: sox ? `SOX ${fmtPct(sox.changePct)}` : undefined,
      body: body.join(" "),
      sentiment: sentimentOf(semiAvg),
      href: "#kr-stocks",
    });
  }
  const fin = kr.filter((s) => s.sector && FINANCE_SECTORS.has(s.sector));
  if (fin.length >= 2) {
    const finAvg = avg(fin.map((s) => s.changePct)) as number;
    const body: string[] = [`추적 중인 금융·보험 대형주 ${fin.length}개의 평균 등락률은 ${fmtPct(finAvg)}입니다.`];
    if (kospi) {
      const gap = finAvg - kospi.changePct;
      body.push(Math.abs(gap) < 0.05 ? `코스피(${fmtPct(kospi.changePct)})와 거의 같은 폭입니다.` : `코스피(${fmtPct(kospi.changePct)})보다 ${Math.abs(gap).toFixed(2)}%p ${gap > 0 ? "높습니다" : "낮습니다"}.`);
    }
    if (us10y) body.push(`미 10년물 금리는 ${fmtNum(us10y.price, 2)}%입니다. 금리 수준은 일반적으로 은행·보험의 이자 마진과 배당주의 상대 매력에 영향을 주는 변수로 거론됩니다.`);
    body.push("배당수익률 데이터는 이 페이지에서 제공하지 않습니다.");
    impacts.push({
      audience: "금융·배당주 비중이 높다면",
      title: `금융·보험 대형주 ${fin.length}개 평균 ${fmtPct(finAvg)}`,
      metric: fmtPct(finAvg),
      body: body.join(" "),
      sentiment: sentimentOf(finAvg),
      href: "#kr-stocks",
    });
  }

  /* ── FAQ ── */
  const faq: FaqItem[] = [];
  const live = (s: string | false | undefined) => (s ? `\n${s}` : "");
  faq.push({
    q: "오늘 코스피 지수는 얼마인가요?",
    a: kospi
      ? `${fmtKstDateTime(kospi.time)}(KST) 기준 코스피는 ${ptW(kospi.price)}로 전일보다 ${moved(kospi.changePct)}${kosdaq ? ` 코스닥은 ${pt(kosdaq.price)}(${fmtPct(kosdaq.changePct)})입니다.` : ""}\n시세는 지연될 수 있으며 실제 거래 가격과 다를 수 있습니다.`
      : "지금은 코스피 시세를 불러오지 못했습니다. 잠시 뒤 다시 확인해 주세요. 시세는 지연될 수 있으며 실제 거래 가격과 다를 수 있습니다.",
  });
  faq.push({
    q: "코스피와 코스닥은 어떻게 다른가요?",
    a: `코스피는 유가증권시장에 상장된 기업 전체의 시가총액을 지수화한 것으로 대형주 비중이 높고, 코스닥은 기술·성장 기업 중심의 코스닥시장 지수입니다. 두 지수는 구성 업종이 달라 같은 날에도 방향이 엇갈릴 수 있습니다.${live(kospi && kosdaq && `현재 코스피 ${fmtPct(kospi.changePct)}, 코스닥 ${fmtPct(kosdaq.changePct)}입니다.`)}`,
  });
  faq.push({
    q: "필라델피아 반도체 지수는 코스피와 무슨 관계인가요?",
    a: `필라델피아 반도체 지수(SOX)는 미국에 상장된 주요 반도체 기업 주가를 모은 지수입니다. 국내 증시는 반도체 대형주의 비중이 높아, 미국 장이 끝난 뒤 열리는 국내 장에서 참고 지표로 자주 쓰입니다.${live(isNum(semiShare) && `이 페이지가 추적하는 국내 대형주 ${breadth.total}개 추정 시총 합계에서 삼성전자와 SK하이닉스의 비중은 ${semiShare.toFixed(1)}%입니다.`)}${live(isNum(soxCorr) && `최근 60거래일 전날 밤 SOX 등락과 다음 날 코스피 등락의 상관계수는 ${soxCorr.toFixed(2)}(${describeCorrelation(soxCorr)})입니다. 상관관계가 인과관계를 뜻하지는 않습니다.`)}`,
  });
  faq.push({
    q: "환율이 오르면 주가는 어떻게 되나요?",
    a: `정해진 답은 없습니다. 일반적으로 원/달러 환율 상승(원화 약세)은 외국인 투자자의 환차손 부담을 키워 국내 증시에 부담으로 거론되지만, 수출 기업의 원화 환산 매출에는 유리하게 작용할 수 있어 업종마다 영향이 다릅니다.${live(usdkrw && `현재 원/달러 환율은 ${fmtKrw(usdkrw.price)}(${fmtPct(usdkrw.changePct)})입니다.`)}${live(isNum(fxCorr) && `최근 60일 코스피와 환율의 일간 등락 상관계수는 ${fxCorr.toFixed(2)}(${describeCorrelation(fxCorr)})입니다.`)}`,
  });
  faq.push({
    q: "VIX(공포지수)는 무엇이고 지금 몇인가요?",
    a: `VIX는 S&P 500 옵션 가격으로 계산한 향후 30일 예상 변동성 지수입니다. 통상 15 미만은 안정, 20 이상은 불안 심리 확대, 30 이상은 공포 구간으로 해석합니다. 방향이 아니라 등락 폭에 대한 지표입니다.${live(vix && `현재 VIX ${pt(vix.price)} — '${vixRegime(vix.price).label}'에 해당합니다.`)}`,
  });
  faq.push({
    q: "국내 기업 시가총액은 어떻게 계산했나요?",
    a: `이 페이지의 국내 기업 시가총액은 '상장주식수(추정) × 현재가'로 계산한 추정치입니다. 자사주 소각, 유상증자, 우선주 포함 여부에 따라 거래소 공식 수치와 차이가 날 수 있어 '추정'으로 표기합니다.${live(kr[0] && `현재 추정 시총 1위는 ${kr[0].name}(${fmtKrwUnit(kr[0].marketCapKrw)})입니다.`)}`,
  });
  faq.push({
    q: "미국 주식 수익률을 원화로 보면 왜 달라지나요?",
    a: `미국 주식의 원화 평가액은 '달러 주가 × 원/달러 환율'이라, 주가가 그대로여도 환율이 움직이면 원화 수익률이 달라집니다. 원화 수익률 ≈ 주가 변동률 + 환율 변동률(+ 두 값의 곱)입니다.${live(usKrwDay && `예를 들어 오늘 S&P 500은 ${fmtPct(usKrwDay.asset)}, 환율은 ${fmtPct(usKrwDay.fx)} 움직여 원화 환산 변화는 ${fmtPct(usKrwDay.total)}입니다(각 시장 종가 기준 단순 합성, 추정).`)}`,
  });
  faq.push({
    q: "추세 진단 점수는 무엇인가요? 투자 추천인가요?",
    a: `추천이 아닙니다. 추세 진단 점수(−100~+100)는 현재 가격이 20일·60일·200일 이동평균보다 얼마나 위·아래에 있는지, 최근 20거래일 수익률, 이동평균 배열을 규칙에 따라 합산한 값으로, 지금까지의 흐름을 설명할 뿐 앞으로의 방향을 예측하거나 매수·매도를 권유하지 않습니다.${live(kospiSig.enoughData && `현재 코스피는 '${kospiSig.label}'(${kospiSig.score > 0 ? "+" : ""}${kospiSig.score})${spxSig.enoughData ? `, S&P 500은 '${spxSig.label}'(${spxSig.score > 0 ? "+" : ""}${spxSig.score})` : ""}입니다.`)}`,
  });

  return { summary, insights, impacts, faq };
}
