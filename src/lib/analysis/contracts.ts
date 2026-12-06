/**
 * Shared content types produced by the analysis layer and rendered by UI components.
 * Content builders live in src/lib/analysis/content/*.ts (one module per page family).
 * Rules for ALL generated text: Korean, concrete numbers from the data, descriptive (not advice),
 * no guaranteed outcomes, no buy/sell calls, estimates labeled "추정".
 */
import type { Tone } from "../types";

export type InsightKind =
  | "why" // 왜 움직였나 (원인)
  | "driver" // 움직이는 요인 (교차자산)
  | "watch" // 주목할 점 / 리스크
  | "context"; // 배경 지식

export interface Insight {
  kind: InsightKind;
  /** headline ≤ ~40 chars, e.g. "달러 약세가 금값 하락 폭을 키웠다" */
  title: string;
  /** 1–3 sentences with concrete numbers */
  body: string;
  /** direction for color accents (up = red, down = blue) */
  tone: Tone;
}

export type Sentiment = "positive" | "negative" | "neutral";

/** "내게 미치는 영향" card — written from a specific reader's perspective. */
export interface Impact {
  /** who this is for, e.g. "해외여행·환전 예정이라면" */
  audience: string;
  /** concrete headline, e.g. "100만원 환전 시 지난달보다 2.3만원 덜 받습니다" */
  title: string;
  body: string;
  /** optional highlighted figure, e.g. "-23,400원" */
  metric?: string;
  /** good or bad FOR THAT AUDIENCE */
  sentiment: Sentiment;
  /** related tool or page */
  href?: string;
}

export interface FaqItem {
  q: string;
  a: string;
}

/** Everything a market page needs besides raw data. */
export interface PageContent {
  /** exactly 3 short lines: 무슨 일 / 왜 / 내게 의미 */
  summary: [string, string, string];
  insights: Insight[];
  impacts: Impact[];
  faq: FaqItem[];
}

/* ───────────── Premium: historical analogs ───────────── */

export interface AnalogHorizon {
  /** forward horizon in trading days (5, 20, 60) */
  days: number;
  samples: number;
  /** % */
  mean: number;
  median: number;
  /** share of samples with a positive forward return, 0–100 */
  winRate: number;
  p10: number;
  p90: number;
}

export interface AnalogResult {
  asset: string; // 'btc' | 'gold' | 'usdkrw' | 'kospi' | 'spx'
  assetName: string;
  /** unix seconds of the last data point */
  asOf: number;
  /** human-readable description of the matched state */
  conditions: string[];
  /** matched historical days after de-clustering */
  matches: number;
  horizons: AnalogHorizon[];
  /** unconditional stats over the same history, for comparison */
  baseline: AnalogHorizon[];
  /** most recent matched episodes: unix seconds + forward 20-day return % */
  episodes: Array<{ date: number; ret20?: number }>;
  /** years of history used */
  years: number;
  note: string;
}

/* ───────────── Daily briefing ───────────── */

export interface BriefingSection {
  key: "fx" | "gold" | "crypto" | "stocks";
  title: string;
  href: string;
  tone: Tone;
  lines: string[];
}

export interface Briefing {
  /** unix seconds of the data used */
  date: number;
  /** 'YYYY-MM-DD' in KST */
  dateKey: string;
  headline: string;
  summary: [string, string, string];
  sections: BriefingSection[];
  /** "오늘 주목할 포인트" */
  watch: string[];
}
