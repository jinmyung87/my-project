/**
 * Content for /heatmap ("코인·주식 시장 히트맵") and /crypto/altseason ("알트코인 시즌 지수 · 비트코인 도미넌스").
 * Pure functions of the data (no fetching, no clock). Every sentence uses live numbers and has branches for
 * 상승 / 하락 / 보합. Descriptive only — no buy/sell calls, no forecasts.
 */
import type { MetadataRoute } from "next";
import { absoluteUrl } from "../../seo";
import { fmtNum, fmtPct, isNum } from "../../format";
import type { FaqItem, Insight } from "../contracts";
import { ALTSEASON_DAYS, ALTSEASON_HIGH, ALTSEASON_LOW, ALTSEASON_TOP, altSeasonLabel, type AltSeasonResult } from "../heatmap/altseason";
import { breadth, weightedChange, type HeatPeriod, type HeatTile } from "../heatmap/tiles";
import { josa } from "./fx";

export const HEATMAP_PATH = "/heatmap";
export const ALTSEASON_PATH = "/crypto/altseason";

/** Internal links for nav / related blocks owned by the main agent. */
export const HEATMAP_LINKS = [
  { href: HEATMAP_PATH, label: "코인·주식 시장 히트맵", desc: "시가총액 크기와 등락률 색으로 보는 시장 지도" },
  { href: ALTSEASON_PATH, label: "알트코인 시즌 지수", desc: "비트코인 도미넌스와 30일 기준 알트코인 성과 비교" },
] as const;

/** Sitemap entries for the two pages this module owns. `lastModified` = data time (unix seconds) when known. */
export function heatmapSitemapEntries(lastModifiedSec?: number): MetadataRoute.Sitemap {
  const lm = isNum(lastModifiedSec) ? new Date(lastModifiedSec * 1000) : undefined;
  return [
    { url: absoluteUrl(HEATMAP_PATH), changeFrequency: "hourly", priority: 0.7, ...(lm ? { lastModified: lm } : {}) },
    { url: absoluteUrl(ALTSEASON_PATH), changeFrequency: "daily", priority: 0.6, ...(lm ? { lastModified: lm } : {}) },
  ];
}

const pct = (n: number, d = 2) => fmtPct(n, d);
const absPct = (n: number, d = 2) => fmtPct(Math.abs(n), d, false);

function moveWord(v: number | null | undefined, eps = 0.05): string {
  if (!isNum(v) || Math.abs(v) < eps) return "보합권";
  return v > 0 ? `${absPct(v)} 상승` : `${absPct(v)} 하락`;
}

function extreme(tiles: readonly HeatTile[], period: HeatPeriod, dir: "max" | "min"): HeatTile | null {
  let best: HeatTile | null = null;
  for (const t of tiles) {
    const v = t.changes[period];
    if (!isNum(v)) continue;
    const b = best?.changes[period] as number | undefined;
    if (!best || (dir === "max" ? v > (b as number) : v < (b as number))) best = t;
  }
  return best;
}

/** "상승 31 · 하락 17 · 보합 2" */
export function breadthText(tiles: readonly HeatTile[], period: HeatPeriod): string {
  const b = breadth(tiles, period);
  return `상승 ${b.up} · 하락 ${b.down}${b.flat ? ` · 보합 ${b.flat}` : ""}`;
}

function breadthSentence(label: string, tiles: readonly HeatTile[], period: HeatPeriod, periodWord: string, noun = "종목"): string | null {
  const b = breadth(tiles, period);
  if (!b.total) return null;
  const w = weightedChange(tiles, period);
  const side = b.up > b.down ? `오른 ${noun}이 더 많았고` : b.up < b.down ? `내린 ${noun}이 더 많았고` : `오른 ${noun}과 내린 ${noun} 수가 같았고`;
  return `${label} ${b.total}개 중 ${b.up}개가 오르고 ${b.down}개가 내려 ${side}, 시가총액 가중 평균은 ${periodWord} ${moveWord(w)}입니다.`;
}

export interface HeatmapSections {
  coins: HeatTile[];
  kr: HeatTile[];
  us: HeatTile[];
  world: HeatTile[];
}

export interface HeatmapContent {
  summary: [string, string, string];
  insights: Insight[];
  faq: FaqItem[];
}

export function buildHeatmapContent(s: HeatmapSections, btcDominance?: number | null): HeatmapContent {
  const coinLine = breadthSentence("코인 시가총액 상위", s.coins, "24h", "24시간", "코인") ?? "코인 데이터를 불러오지 못해 코인 히트맵은 비어 있습니다.";
  const stockBits = [breadthSentence("국내 시총 상위", s.kr, "1d", "전일 대비"), breadthSentence("미국 시총 상위", s.us, "1d", "전일 대비")].filter(Boolean) as string[];
  const stockLine = stockBits.length ? stockBits.join(" ") : "주식 데이터를 불러오지 못해 주식 히트맵은 비어 있습니다.";
  const big = s.coins[0];
  const meaning =
    big && isNum(btcDominance)
      ? `타일 크기는 시가총액이라 ${josa(big.name, "이/가")} 차지하는 면적이 가장 크며(비트코인 도미넌스 ${fmtNum(btcDominance, 1)}%), 큰 타일의 색이 전체 흐름을 좌우합니다.`
      : "타일 크기는 시가총액, 색은 등락률이라 큰 타일의 색이 시장 전체 흐름을 좌우합니다.";

  const insights: Insight[] = [];
  const top = extreme(s.coins, "24h", "max");
  const bottom = extreme(s.coins, "24h", "min");
  if (top && bottom && top !== bottom) {
    const tv = top.changes["24h"] as number;
    const bv = bottom.changes["24h"] as number;
    insights.push({
      kind: "why",
      title: `코인 24시간 등락 폭: ${top.name} ${pct(tv)} ~ ${bottom.name} ${pct(bv)}`,
      body: `시가총액 상위 코인 중 24시간 등락률이 가장 높은 코인은 ${top.name}(${pct(tv)}), 가장 낮은 코인은 ${bottom.name}(${pct(bv)})입니다. 두 코인의 차이는 ${fmtNum(tv - bv, 1)}%p입니다.`,
      tone: tv > 0 ? "up" : tv < 0 ? "down" : "flat",
    });
  }
  const w7 = weightedChange(s.coins, "7d");
  const w30 = weightedChange(s.coins, "30d");
  if (isNum(w7) && isNum(w30)) {
    insights.push({
      kind: "context",
      title: `코인 시장 7일 ${moveWord(w7)}, 30일 ${moveWord(w30)}`,
      body: `시가총액 가중 평균으로 보면 코인 상위권은 7일 ${moveWord(w7)}, 30일 ${moveWord(w30)}입니다. 기간 버튼으로 7일·30일 색을 바꾸면 단기 움직임과 한 달 흐름을 나눠 볼 수 있습니다. 7일 기준 ${breadthText(s.coins, "7d")}입니다.`,
      tone: w7 > 0.05 ? "up" : w7 < -0.05 ? "down" : "flat",
    });
  }
  for (const [label, tiles] of [
    ["국내 시총 상위", s.kr],
    ["미국 시총 상위", s.us],
  ] as const) {
    const hi = extreme(tiles, "1d", "max");
    const lo = extreme(tiles, "1d", "min");
    if (!hi || !lo || hi === lo) continue;
    const hv = hi.changes["1d"] as number;
    const lv = lo.changes["1d"] as number;
    insights.push({
      kind: "driver",
      title: `${label}: ${hi.name} ${pct(hv)}, ${lo.name} ${pct(lv)}`,
      body: `${label} 종목 중 전일 대비 등락률이 가장 높은 종목은 ${hi.name}(${pct(hv)}), 가장 낮은 종목은 ${lo.name}(${pct(lv)})입니다. ${breadthText(tiles, "1d")}입니다.`,
      tone: hv + lv > 0 ? "up" : hv + lv < 0 ? "down" : "flat",
    });
  }
  const w1 = s.world[0];
  if (w1) {
    const v = w1.changes["1d"];
    insights.push({
      kind: "context",
      title: `세계 자산 시가총액 1위는 ${w1.name}`,
      body: `금·은, 주요 기업, 코인을 함께 놓은 세계 자산 히트맵에서 가장 큰 타일은 ${w1.name}(시가총액 ${w1.capText}${w1.estimated ? ", 추정" : ""})이며 오늘 ${moveWord(v)}입니다. 금·은 시가총액은 지상 재고 추정치에 가격을 곱한 값입니다.`,
      tone: isNum(v) && v > 0.05 ? "up" : isNum(v) && v < -0.05 ? "down" : "flat",
    });
  }

  const faq: FaqItem[] = [
    {
      q: "히트맵은 어떻게 읽나요?",
      a: "사각형 하나가 코인이나 종목 하나입니다. 크기는 시가총액, 색은 등락률입니다. 빨간색은 상승, 파란색은 하락이며 색이 진할수록 등락 폭이 큽니다. 회색은 거의 변동이 없거나 데이터가 없는 경우입니다. 타일을 누르면 해당 시세 페이지로 이동합니다.",
    },
    {
      q: "색이 가장 진해지는 기준은 몇 %인가요?",
      a: "코인 24시간은 ±8%, 7일은 ±15%, 30일은 ±30%, 주식·세계 자산의 전일 대비는 ±3%에서 가장 진한 색이 됩니다. 그보다 큰 움직임은 같은 색으로 표시되므로 정확한 숫자는 타일 설명이나 해당 페이지에서 확인하세요.",
    },
    {
      q: "코인 히트맵에 테더(USDT) 같은 스테이블코인이 없는 이유는?",
      a: "스테이블코인, 달러·국채 연동 토큰, 금 연동 토큰, 래핑·스테이킹 토큰은 가격이 다른 자산을 따라가도록 설계돼 있어 시장 흐름을 보여 주지 않으므로 제외했습니다. 제외 후 시가총액 상위 50개를 표시합니다.",
    },
    {
      q: "국내 주식 시가총액은 정확한 값인가요?",
      a: "국내 종목 시가총액은 추정 상장주식수에 현재가를 곱한 추정치입니다. 실제 시가총액과 차이가 있을 수 있어 타일 설명에 '추정'으로 표시했습니다.",
    },
    {
      q: "얼마나 자주 갱신되나요?",
      a: "코인은 약 1분, 주식은 공급원 지연을 포함해 수 분 간격으로 다시 계산합니다. 주식은 장이 열리지 않은 시간에는 직전 거래일 기준 등락률이 표시됩니다. 페이지 하단의 기준 시각(KST)을 확인하세요.",
    },
    {
      q: "히트맵에서 빨간 타일이 많으면 사도 되나요?",
      a: `히트맵은 이미 일어난 가격 변화를 한눈에 보여 주는 도구일 뿐 앞으로의 방향을 알려 주지 않습니다. 매수·매도 판단의 근거로 쓰지 말고 개별 페이지의 추세 진단과 위험 요인을 함께 확인하세요.`,
    },
  ];

  return { summary: [coinLine, stockLine, meaning], insights, faq };
}

/* ───────────────────────────── alt season ───────────────────────────── */

export interface AltSeasonInput {
  alt: AltSeasonResult | null;
  btcDominance?: number | null;
  ethDominance?: number | null;
  /** total crypto market cap 24h change (%) */
  mcapChange24h?: number | null;
  /** BTC share inside the compared top list (non-stable), % */
  btcShareTop?: number | null;
}

export interface AltSeasonContent {
  summary: [string, string, string];
  insights: Insight[];
  faq: FaqItem[];
}

export function dominanceWord(d: number): string {
  if (d >= 60) return "60%를 넘는 높은 수준";
  if (d >= 50) return "절반을 넘는 수준";
  if (d >= 40) return "40%대";
  return "40%를 밑도는 낮은 수준";
}

export function buildAltSeasonContent(x: AltSeasonInput): AltSeasonContent {
  const { alt } = x;
  const dom = isNum(x.btcDominance) ? x.btcDominance : null;
  const line1 = alt
    ? `오늘 알트코인 시즌 지수(30일 기준)는 ${josa(String(alt.index), "으로/로")} '${altSeasonLabel(alt.phase)}'에 해당합니다. 비교한 알트코인 ${alt.total}개 중 ${alt.outperformers.length}개가 최근 ${ALTSEASON_DAYS}일 동안 비트코인(${pct(alt.btcChange30d)})보다 더 올랐거나 덜 내렸습니다.`
    : `${ALTSEASON_DAYS}일 등락률 데이터가 부족해 오늘은 알트코인 시즌 지수를 계산하지 못했습니다.`;
  const line2 =
    dom !== null
      ? `비트코인 도미넌스(전체 코인 시가총액 중 비트코인 비중)는 ${fmtNum(dom, 1)}%로 ${dominanceWord(dom)}입니다.${isNum(x.ethDominance) ? ` 이더리움 도미넌스는 ${fmtNum(x.ethDominance, 1)}%입니다.` : ""}`
      : "비트코인 도미넌스 데이터를 불러오지 못했습니다.";
  const line3 = alt
    ? alt.phase === "alt"
      ? "지난 한 달은 상위 알트코인 다수가 비트코인보다 나은 성과를 냈다는 뜻이며, 앞으로도 그럴지는 알 수 없습니다."
      : alt.phase === "btc"
        ? "지난 한 달은 비트코인이 상위 알트코인 대부분보다 나은 성과를 냈다는 뜻이며, 앞으로도 그럴지는 알 수 없습니다."
        : "지난 한 달은 비트코인과 알트코인 사이에 한쪽으로 뚜렷하게 쏠린 흐름이 없었다는 뜻입니다."
    : "지수 대신 도미넌스와 개별 코인 등락률을 참고하세요.";
  const summary: [string, string, string] = [line1, line2, line3];

  const insights: Insight[] = [];
  if (alt) {
    const best = alt.outperformers.slice(0, 3);
    if (best.length) {
      insights.push({
        kind: "why",
        title: `비트코인보다 강했던 코인: ${best.map((r) => r.nameKo).join(", ")}`,
        body: `최근 ${ALTSEASON_DAYS}일 비트코인 대비 성과 차이가 가장 큰 코인은 ${best.map((r) => `${r.nameKo}(${pct(r.change30d)}, ${fmtNum(r.diff, 1)}%p)`).join(", ")}입니다.`,
        tone: "up",
      });
    }
    const worst = alt.underperformers.slice(0, 3);
    if (worst.length) {
      insights.push({
        kind: "why",
        title: `비트코인보다 약했던 코인: ${worst.map((r) => r.nameKo).join(", ")}`,
        body: `같은 기간 비트코인 대비 성과가 가장 낮았던 코인은 ${worst.map((r) => `${r.nameKo}(${pct(r.change30d)}, ${fmtNum(r.diff, 1)}%p)`).join(", ")}입니다.`,
        tone: "down",
      });
    }
    if (isNum(alt.medianAlt30d)) {
      const gap = alt.medianAlt30d - alt.btcChange30d;
      insights.push({
        kind: "context",
        title: `알트코인 중앙값 ${pct(alt.medianAlt30d)} vs 비트코인 ${pct(alt.btcChange30d)}`,
        body: `비교 대상 ${alt.total}개 알트코인의 ${ALTSEASON_DAYS}일 등락률 중앙값은 ${pct(alt.medianAlt30d)}로 비트코인보다 ${Math.abs(gap) < 0.05 ? "거의 같습니다" : `${fmtNum(Math.abs(gap), 1)}%p ${gap > 0 ? "높습니다" : "낮습니다"}`}. 지수는 '이긴 코인 수'만 세므로 차이의 크기는 이 중앙값으로 함께 보는 것이 좋습니다.`,
        tone: "flat",
      });
    }
  }
  if (dom !== null) {
    insights.push({
      kind: "context",
      title: `비트코인 도미넌스 ${fmtNum(dom, 1)}%`,
      body: `도미넌스가 높다는 것은 코인 시장 자금이 비트코인에 몰려 있다는 뜻이고, 낮아지면 알트코인 비중이 커졌다는 뜻입니다.${isNum(x.btcShareTop) ? ` 스테이블코인을 뺀 시가총액 상위 코인만 놓고 보면 비트코인 비중은 ${fmtNum(x.btcShareTop, 1)}%입니다.` : ""}${isNum(x.mcapChange24h) ? ` 전체 코인 시가총액은 24시간 ${moveWord(x.mcapChange24h)}입니다.` : ""}`,
      tone: "flat",
    });
  }

  const faq: FaqItem[] = [
    {
      q: "알트코인 시즌 지수는 어떻게 계산하나요?",
      a: `알트코인 시즌 지수(30일 기준)는 비트코인, 스테이블코인, 달러·국채 연동 토큰, 금 연동 토큰, 래핑·스테이킹 토큰을 뺀 시가총액 상위 ${ALTSEASON_TOP}개 코인 중 최근 ${ALTSEASON_DAYS}일 달러 기준 등락률이 비트코인보다 높은 코인의 비율(0~100)입니다. 이 사이트가 직접 계산한 값입니다.`,
    },
    {
      q: "다른 사이트의 알트코인 시즌 지수와 숫자가 다른 이유는?",
      a: `널리 인용되는 지수는 보통 90일 성과를 비교합니다. 여기서는 데이터에 있는 ${ALTSEASON_DAYS}일 등락률을 쓰기 때문에 더 짧은 흐름을 반영하고, 제외 대상 코인 목록도 다를 수 있어 숫자가 다르게 나올 수 있습니다.`,
    },
    {
      q: `몇 이상이면 알트코인 시즌인가요?`,
      a: `흔히 쓰는 기준을 따라 ${ALTSEASON_HIGH} 이상은 '알트코인 시즌', ${ALTSEASON_LOW} 이하는 '비트코인 시즌', 그 사이는 중립 구간으로 표시합니다. 지난 기간의 성과를 분류한 것일 뿐 앞으로의 가격을 예측하지 않습니다.`,
    },
    {
      q: "비트코인 도미넌스란 무엇인가요?",
      a: `전체 암호화폐 시가총액에서 비트코인이 차지하는 비중입니다.${dom !== null ? ` 지금은 ${fmtNum(dom, 1)}%입니다.` : ""} 스테이블코인 시가총액이 커지면 비트코인 가격과 관계없이 도미넌스가 낮아질 수 있다는 점도 함께 고려해야 합니다.`,
    },
    {
      q: "알트코인 시즌이면 알트코인을 사야 하나요?",
      a: "이 지수는 지난 30일 동안 어느 쪽이 더 많이 올랐는지 보여 주는 설명용 지표이며 투자 권유가 아닙니다. 알트코인은 비트코인보다 변동성이 큰 경우가 많고 원금 손실 위험이 있습니다.",
    },
  ];

  return { summary, insights, faq };
}
