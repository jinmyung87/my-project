/**
 * Trend diagnosis ("추세 진단") — a descriptive score of the CURRENT trend, not a forecast or advice.
 *
 * score ∈ [-100, 100] = 100 × Σ wᵢ·fᵢ, each factor fᵢ ∈ [-1, 1]:
 *   short  (25%) price vs 20-day MA, normalized by volatility
 *   mid    (25%) price vs 60-day MA
 *   long   (20%) price vs 200-day MA (120-day when history is short)
 *   momentum (15%) 20-day return, normalized by volatility
 *   alignment (15%) MA20 > MA60 > MA200 (정배열 +1) / reverse (역배열 −1)
 * RSI and 52-week position are reported as context, not scored.
 */
import type { Point, Tone } from "../types";
import { annualVol, clamp, dailyVol, pctReturn, rangePosition, rsi, sma } from "./indicators";
import { values as valuesOf } from "./series";

export interface SignalFactor {
  key: "short" | "mid" | "long" | "momentum" | "alignment" | "rsi" | "range";
  label: string;
  /** formatted value, e.g. "+3.2%" or "72" */
  value: string;
  /** contribution direction −1..1 (0 for context-only factors) */
  score: number;
  note: string;
}

export interface SignalStats {
  price?: number;
  rsi14?: number;
  ma20?: number;
  ma60?: number;
  ma200?: number;
  volAnnual?: number; // %
  ret5?: number; // %
  ret20?: number;
  ret60?: number;
  ret250?: number;
  /** position within the last-year range, 0 (low) – 100 (high) */
  pos52?: number;
  high52?: number;
  low52?: number;
  /** % below the 52-week high (negative number) */
  fromHigh52?: number;
}

export type SignalLabel = "강한 상승 추세" | "상승 우위" | "중립·횡보" | "하락 우위" | "강한 하락 추세" | "데이터 부족";

export interface TrendSignal {
  score: number;
  label: SignalLabel;
  tone: Tone;
  /** one or two Korean sentences */
  summary: string;
  factors: SignalFactor[];
  stats: SignalStats;
  enoughData: boolean;
}

export interface SignalOptions {
  /** 252 for stocks/FX/gold, 365 for crypto */
  periodsPerYear?: number;
  /** asset name used in the summary sentence, e.g. "금값" */
  subject?: string;
}

const fmtP = (x: number) => `${x > 0 ? "+" : ""}${x.toFixed(1)}%`;

export function labelOf(score: number): SignalLabel {
  if (score >= 50) return "강한 상승 추세";
  if (score >= 20) return "상승 우위";
  if (score > -20) return "중립·횡보";
  if (score > -50) return "하락 우위";
  return "강한 하락 추세";
}

export function toneOfScore(score: number): Tone {
  return score >= 20 ? "up" : score <= -20 ? "down" : "flat";
}

export function computeSignal(points: Point[] | undefined, opts: SignalOptions = {}): TrendSignal {
  const ppy = opts.periodsPerYear ?? 252;
  const subject = opts.subject ?? "가격";
  const v = valuesOf(points ?? []);
  const price = v.at(-1);

  if (!price || v.length < 30) {
    return {
      score: 0,
      label: "데이터 부족",
      tone: "flat",
      summary: "추세를 진단하기에 충분한 가격 이력이 없습니다.",
      factors: [],
      stats: { price },
      enoughData: false,
    };
  }

  const vol = dailyVol(v, 60) ?? dailyVol(v, 20) ?? 0.01;
  const ma20 = sma(v, 20);
  const ma60 = sma(v, 60);
  const ma200 = sma(v, 200) ?? sma(v, 120);
  const longLabel = v.length >= 200 ? "200일" : "120일";
  const ret20 = pctReturn(v, 20);

  const norm = (dist: number, n: number) => Math.tanh(dist / (Math.max(vol, 1e-4) * Math.sqrt(n)));
  const factors: SignalFactor[] = [];
  let total = 0;
  let wsum = 0;

  const add = (f: SignalFactor, w: number) => {
    factors.push(f);
    total += w * f.score;
    wsum += w;
  };

  if (ma20) {
    const d = price / ma20 - 1;
    const s = norm(d, 20);
    add({ key: "short", label: "20일 이동평균 대비", value: fmtP(d * 100), score: s, note: d >= 0 ? "단기 평균 위 — 단기 흐름 우위" : "단기 평균 아래 — 단기 흐름 약세" }, 0.25);
  }
  if (ma60) {
    const d = price / ma60 - 1;
    const s = norm(d, 60);
    add({ key: "mid", label: "60일 이동평균 대비", value: fmtP(d * 100), score: s, note: d >= 0 ? "중기 평균 위 — 중기 추세 상승 쪽" : "중기 평균 아래 — 중기 추세 하락 쪽" }, 0.25);
  }
  if (ma200) {
    const d = price / ma200 - 1;
    const s = norm(d, v.length >= 200 ? 200 : 120);
    add({ key: "long", label: `${longLabel} 이동평균 대비`, value: fmtP(d * 100), score: s, note: d >= 0 ? "장기 평균 위 — 큰 흐름은 상승 국면" : "장기 평균 아래 — 큰 흐름은 조정·하락 국면" }, 0.2);
  }
  if (ret20 !== undefined) {
    const s = norm(ret20 / 100, 20);
    add({ key: "momentum", label: "최근 20거래일 수익률", value: fmtP(ret20), score: s, note: ret20 >= 0 ? "최근 한 달 오름세" : "최근 한 달 내림세" }, 0.15);
  }
  if (ma20 && ma60 && ma200) {
    const up = ma20 > ma60 && ma60 > ma200;
    const down = ma20 < ma60 && ma60 < ma200;
    add(
      {
        key: "alignment",
        label: "이동평균 배열",
        value: up ? "정배열" : down ? "역배열" : "혼조",
        score: up ? 1 : down ? -1 : 0,
        note: up ? "단기>중기>장기 — 추세가 일관되게 위를 향함" : down ? "단기<중기<장기 — 추세가 일관되게 아래를 향함" : "평균선이 엇갈림 — 방향 전환 또는 횡보 구간",
      },
      0.15,
    );
  }

  const score = Math.round(clamp(wsum ? (total / wsum) * 100 : 0, -100, 100));
  const label = labelOf(score);
  const tone = toneOfScore(score);

  const r = rsi(v, 14);
  if (r !== undefined) {
    factors.push({
      key: "rsi",
      label: "RSI(14)",
      value: r.toFixed(0),
      score: 0,
      note: r >= 70 ? "70 이상 — 단기 과열 구간" : r <= 30 ? "30 이하 — 단기 과매도 구간" : "과열·과매도 아님",
    });
  }

  const last = v.slice(-Math.min(v.length, ppy));
  const high52 = Math.max(...last);
  const low52 = Math.min(...last);
  const pos52 = rangePosition(v, ppy);
  const fromHigh52 = (price / high52 - 1) * 100;
  if (pos52 !== undefined) {
    factors.push({
      key: "range",
      label: "1년 범위 내 위치",
      value: `${pos52.toFixed(0)}%`,
      score: 0,
      note: pos52 >= 80 ? "1년 고점 부근" : pos52 <= 20 ? "1년 저점 부근" : "1년 범위 중간대",
    });
  }

  const stats: SignalStats = {
    price,
    rsi14: r,
    ma20,
    ma60,
    ma200,
    volAnnual: annualVol(v, 60, ppy),
    ret5: pctReturn(v, 5),
    ret20,
    ret60: pctReturn(v, 60),
    ret250: pctReturn(v, Math.min(v.length - 1, ppy === 365 ? 365 : 250)),
    pos52,
    high52,
    low52,
    fromHigh52,
  };

  return { score, label, tone, summary: summarize(subject, score, label, stats), factors, stats, enoughData: true };
}

/** "금값" → "금값은", "S&P 500" → "S&P 500은", "Pi Network" → "Pi Network는" (topic particle by final sound). */
export function topic(word: string): string {
  const w = word.trim();
  const ch = w.replace(/[\s)\]"'’.]+$/, "").slice(-1);
  if (!ch) return `${w}은(는)`;
  const code = ch.charCodeAt(0);
  let batchim: boolean;
  if (code >= 0xac00 && code <= 0xd7a3) batchim = (code - 0xac00) % 28 !== 0;
  else if (/[0-9]/.test(ch)) batchim = "013678".includes(ch);
  else if (/[a-z]/i.test(ch)) batchim = "lmnr".includes(ch.toLowerCase());
  else return `${w}은(는)`;
  return `${w}${batchim ? "은" : "는"}`;
}

function summarize(subject: string, score: number, label: SignalLabel, s: SignalStats): string {
  const parts: string[] = [];
  const trend =
    label === "강한 상승 추세"
      ? `${topic(subject)} 단기·중기·장기 평균선 위에서 강한 상승 추세를 보이고 있습니다`
      : label === "상승 우위"
        ? `${topic(subject)} 평균선 대비 위쪽에 머물며 상승 우위 흐름입니다`
        : label === "중립·횡보"
          ? `${topic(subject)} 뚜렷한 방향 없이 평균선 부근에서 횡보하고 있습니다`
          : label === "하락 우위"
            ? `${topic(subject)} 평균선 아래에서 하락 우위 흐름입니다`
            : `${topic(subject)} 주요 평균선을 모두 밑도는 강한 하락 추세입니다`;
  parts.push(`${trend} (추세 점수 ${score > 0 ? "+" : ""}${score}).`);
  if (s.rsi14 !== undefined && s.rsi14 >= 70) parts.push(`RSI ${s.rsi14.toFixed(0)}로 단기 과열 구간이라 급등락에 유의할 필요가 있습니다.`);
  else if (s.rsi14 !== undefined && s.rsi14 <= 30) parts.push(`RSI ${s.rsi14.toFixed(0)}로 단기 과매도 구간입니다. 반등과 추가 하락이 모두 가능한 변동성 구간입니다.`);
  else if (s.fromHigh52 !== undefined && s.fromHigh52 > -3) parts.push("1년 최고가 부근에 있어 신고가 돌파 여부가 관심입니다.");
  else if (s.fromHigh52 !== undefined && s.fromHigh52 < -30) parts.push(`1년 고점 대비 ${Math.abs(s.fromHigh52).toFixed(0)}% 낮은 수준입니다.`);
  return parts.join(" ");
}
