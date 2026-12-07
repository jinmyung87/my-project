/**
 * Content builders for /bitcoin, /crypto and /crypto/[id].
 * Pure functions of the data (no fetching, no clock): every sentence is derived from the numbers passed in
 * and stays true whether the market is up, down or flat. Descriptive only — no buy/sell calls, no targets.
 *
 * Compliance (docs/PC_CLAUDE_PROMPT.md §8-0):
 *  - exchanges are mentioned only as facts (업비트 원화 시세 = 데이터 출처); no overseas exchange names, links or sign-up copy;
 *  - the crypto tax date always carries its 기준일 (CRYPTO_TAX_NOTE).
 */
import { fmtKrw, fmtKrwUnit, fmtKstDate, fmtNum, fmtPct, fmtUsd, fmtUsdUnit, isNum, kstDateKey, toneOf } from "../../format";
import type { Coin, CryptoData, FearGreed, Point, Tone } from "../../types";
import type { FaqItem, Impact, Insight, PageContent, Sentiment } from "../contracts";
import { changeOverDays } from "../series";
import { computeSignal, type TrendSignal } from "../signal";

/* ───────────────────────────── constants ───────────────────────────── */

/** 8-0 rule 9: the tax start date is always quoted with its 기준일. */
export const CRYPTO_TAX_NOTE =
  "가상자산 소득 과세는 2029-01-01 시행(2026-12-02 국회 본회의 통과 기준, 공포 여부 확인 필요)입니다. 세율·공제 등 세부 내용은 바뀔 수 있으니 거래 전 국세청·기획재정부 공지를 확인하세요.";

/** Bitcoin protocol constants (not market data). */
export const HALVING = {
  interval: 210_000,
  lastBlock: 840_000,
  nextBlock: 1_050_000,
  /** BTC issued when block 840,000 was mined (50·210k + 25·210k + 12.5·210k + 6.25·210k) */
  supplyAtLast: 19_687_500,
  rewardNow: 3.125,
  rewardNext: 1.5625,
  blockMinutes: 10,
  maxSupply: 21_000_000,
  /** used when the supply-based estimate is unavailable */
  fallbackLabel: "2028년 4월 전후",
} as const;

const FLAT_EPS = 0.05; // |%| below this is described as 보합

/* ───────────────────────────── small helpers ───────────────────────────── */

type Dir = "up" | "down" | "flat";

function dirOf(p: number | null | undefined, eps = FLAT_EPS): Dir {
  if (!isNum(p)) return "flat";
  return p > eps ? "up" : p < -eps ? "down" : "flat";
}

/** Korean particle by final consonant: josa("리플", "은", "는") → "는". Unknown endings → "은(는)". */
export function josa(word: string, withBatchim: string, without: string): string {
  const ch = word.trim().slice(-1);
  if (!ch) return withBatchim;
  const code = ch.charCodeAt(0);
  if (code >= 0xac00 && code <= 0xd7a3) return (code - 0xac00) % 28 ? withBatchim : without;
  if (/[LMNR]/.test(ch) || /[01678]/.test(ch)) return withBatchim; // 엘·엠·엔·알 / 영·일·육·칠·팔
  if (/[A-Z2459]/.test(ch)) return without;
  // Lower-case Latin names (CoinGecko names without a Korean alias): read by the usual Korean pronunciation —
  // "…l/m/n/ng" close the syllable (Rain은, Pearl은), everything else is read with a trailing vowel (Network는, Monero는).
  if (/[a-z]/.test(ch)) return /(?:[lmn]|ng)$/.test(word.trim()) ? withBatchim : without;
  return `${withBatchim}(${without})`;
}

const withJosa = (word: string, a: string, b: string) => `${word}${josa(word, a, b)}`;

/** computeSignal() writes "{subject}은(는)"; pick the right particle for the coin name. */
function fixSubject(signal: TrendSignal, subject: string): TrendSignal {
  return { ...signal, summary: signal.summary.replace(`${subject}은(는)`, withJosa(subject, "은", "는")) };
}

function absPct(p: number, digits = 2): string {
  return fmtPct(Math.abs(p), digits, false);
}

/** "+5.11% 올랐습니다" / "-3.20% 내렸습니다" / "+0.01%로 거의 변동이 없습니다" */
function movedEnd(p: number): string {
  const d = dirOf(p);
  return d === "up" ? `${fmtPct(p)} 올랐습니다` : d === "down" ? `${fmtPct(p)} 내렸습니다` : `${fmtPct(p)}로 거의 변동이 없습니다`;
}

/** connective: "+5.11% 올랐고" / "-3.20% 내렸고" / "+0.01%로 보합이고" */
function movedAnd(p: number): string {
  const d = dirOf(p);
  return d === "up" ? `${fmtPct(p)} 올랐고` : d === "down" ? `${fmtPct(p)} 내렸고` : `${fmtPct(p)}로 보합이고`;
}

function signedKrwUnit(n: number): string {
  const r = Math.round(n);
  return `${r > 0 ? "+" : r < 0 ? "-" : ""}${fmtKrwUnit(Math.abs(r))}`;
}

/** "99.5만원" — one decimal of 만원, so a small change on 100만원 is still visible. */
function manwon1(n: number): string {
  const v = Math.round(n / 1000) / 10;
  return `${fmtNum(v, Number.isInteger(v) ? 0 : 1)}만원`;
}

/**
 * 24h high / low in USD, widened to include the current price. The provider's high/low and its last price are
 * refreshed at slightly different times, so the raw "24h high" can sit below the price shown next to it.
 */
export function range24hUsd(c: Pick<Coin, "priceUsd" | "high24hUsd" | "low24hUsd">): { high: number; low: number } | null {
  if (!isNum(c.high24hUsd) || !isNum(c.low24hUsd) || c.low24hUsd <= 0) return null;
  const px = isNum(c.priceUsd) && c.priceUsd > 0 ? c.priceUsd : undefined;
  return { high: px ? Math.max(c.high24hUsd, px) : c.high24hUsd, low: px ? Math.min(c.low24hUsd, px) : c.low24hUsd };
}

function sentimentOf(p: number | undefined, eps = FLAT_EPS): Sentiment {
  const d = dirOf(p, eps);
  return d === "up" ? "positive" : d === "down" ? "negative" : "neutral";
}

export function median(xs: number[]): number | undefined {
  const v = xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return undefined;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

/** ISO date string → "2025.10.06" (KST) */
function isoToKstDate(iso: string | undefined): string | undefined {
  if (!iso) return undefined;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? fmtKstDate(Math.floor(t / 1000)) : undefined;
}

/** Value of a daily series `days` days before its last point (as-of). */
function valueDaysAgo(points: Point[] | undefined, days: number): number | undefined {
  if (!points?.length) return undefined;
  const target = points[points.length - 1][0] - days * 86400;
  let v: number | undefined;
  for (const p of points) {
    if (p[0] <= target) v = p[1];
    else break;
  }
  return v;
}

/** How the 24h move relates to the 7d move — true for any combination of directions. */
function flowPhrase(c24: number | undefined, c7: number | undefined): string {
  const a = dirOf(c24);
  const b = dirOf(c7, 0.5);
  if (a === "up") return b === "up" ? "주간 상승 흐름이 이어지고 있습니다" : b === "down" ? "주간 하락 뒤 단기 반등이 나타났습니다" : "주간 보합권에서 단기 상승이 나타났습니다";
  if (a === "down") return b === "down" ? "주간 하락 흐름이 이어지고 있습니다" : b === "up" ? "주간 상승 뒤 단기 되돌림이 나타났습니다" : "주간 보합권에서 단기 하락이 나타났습니다";
  return b === "up" ? "주간 상승 뒤 숨 고르기 구간입니다" : b === "down" ? "주간 하락 뒤 숨 고르기 구간입니다" : "뚜렷한 방향 없이 보합권입니다";
}

/** "해외 환산가보다 1.23% 높습니다(김치프리미엄)" — true for premium, discount and parity. `ref` names what Upbit is compared with. */
export function kimchiPhrase(k: number, ref = "해외 환산가"): string {
  const d = dirOf(k);
  if (d === "up") return `${ref}보다 ${absPct(k)} 높습니다(김치프리미엄)`;
  if (d === "down") return `${ref}보다 ${absPct(k)} 낮습니다(역프리미엄)`;
  return `${ref}${josa(ref, "과", "와")} 거의 같습니다(${fmtPct(k)})`;
}

/** KRW paid above (+) or below (−) the global price when buying `amount` won on Upbit (same formula as KimchiCalculator). */
export function kimchiCostKrw(kimchiPct: number, amount: number): number {
  return (amount * kimchiPct) / (100 + kimchiPct);
}

function fngZone(v: number): string {
  if (v < 25) return "투자 심리가 크게 위축된 구간";
  if (v < 45) return "불안 심리가 우세한 구간";
  if (v <= 55) return "심리가 한쪽으로 치우치지 않은 구간";
  if (v <= 75) return "낙관 심리가 우세한 구간";
  return "낙관 심리가 과열된 구간";
}

function fngTone(v: number): Tone {
  return v > 55 ? "up" : v < 45 ? "down" : "flat";
}

/** "8(극단적 공포)로, 7일 전(12)보다 낮고 30일 전(69)보다 낮은 수준" — or just "8(극단적 공포)" without history. */
function fngLine(fg: FearGreed): string {
  const head = `${fmtNum(fg.value)}(${fg.labelKo})`;
  const refs = [
    { label: "7일 전", v: valueDaysAgo(fg.history, 7) },
    { label: "30일 전", v: valueDaysAgo(fg.history, 30) },
  ].filter((r): r is { label: string; v: number } => isNum(r.v));
  if (!refs.length) return head;
  if (refs.length === 2 && fg.value !== refs[0].v && fg.value > refs[0].v === fg.value > refs[1].v && fg.value !== refs[1].v) {
    return `${head}로, ${refs[0].label}(${fmtNum(refs[0].v)})과 ${refs[1].label}(${fmtNum(refs[1].v)})보다 모두 ${fg.value > refs[0].v ? "높은" : "낮은"} 수준`;
  }
  const bits = refs.map((r, i) => {
    const lastOne = i === refs.length - 1;
    if (fg.value > r.v) return `${r.label}(${fmtNum(r.v)})보다 ${lastOne ? "높은" : "높고"}`;
    if (fg.value < r.v) return `${r.label}(${fmtNum(r.v)})보다 ${lastOne ? "낮은" : "낮고"}`;
    return `${r.label}(${fmtNum(r.v)})와 ${lastOne ? "같은" : "같고"}`;
  });
  return `${head}로, ${bits.join(" ")} 수준`;
}

/* ───────────────────────────── market-wide metrics ───────────────────────────── */

const nonStable = (coins: Coin[]) => coins.filter((c) => !c.isStable);

export interface MarketBreadth {
  /** non-stable coins with a 24h change */
  n24: number;
  up24: number;
  down24: number;
  /** share rising over 24h, 0–100 */
  up24Pct?: number;
  n7: number;
  up7: number;
  down7: number;
  up7Pct?: number;
}

/** "대부분이 오른 장" … — counts rising and falling coins separately so a flat market is not called a falling one. */
export function breadthWord(up: number, down: number, n: number): string {
  if (n <= 0) return "등락을 집계하지 못한 장";
  const u = (up / n) * 100;
  const d = (down / n) * 100;
  if (u >= 70) return "대부분이 오른 장";
  if (d >= 70) return "대부분이 내린 장";
  if (u - d >= 10) return "오른 코인이 더 많은 장";
  if (d - u >= 10) return "내린 코인이 더 많은 장";
  return "오른 코인과 내린 코인이 비슷한 장";
}

/** Share of non-stablecoins that rose over 24h / 7d. */
export function marketBreadth(coins: Coin[]): MarketBreadth {
  const ns = nonStable(coins);
  const d = ns.filter((c) => isNum(c.change24h));
  const w = ns.filter((c) => isNum(c.change7d));
  const up24 = d.filter((c) => (c.change24h as number) > 0).length;
  const up7 = w.filter((c) => (c.change7d as number) > 0).length;
  return {
    n24: d.length,
    up24,
    down24: d.filter((c) => (c.change24h as number) < 0).length,
    down7: w.filter((c) => (c.change7d as number) < 0).length,
    up24Pct: d.length ? (up24 / d.length) * 100 : undefined,
    n7: w.length,
    up7,
    up7Pct: w.length ? (up7 / w.length) * 100 : undefined,
  };
}

export interface AltStrength {
  /** alts compared (top-50 by market cap, stablecoins and BTC excluded) */
  sample: number;
  outperform: number;
  /** share of those alts whose 30d return beat BTC's, 0–100 (undefined when the sample is too small) */
  pct?: number;
  btc30d: number;
  label: "알트코인 강세" | "알트코인 우위" | "비트코인 우위" | "비트코인 강세" | "판단 보류";
}

/** 간이 "알트코인 강세 지표": share of top-50 non-stable alts that outperformed BTC over 30 days. */
export function altStrengthIndex(coins: Coin[]): AltStrength | null {
  const btc = coins.find((c) => c.symbol === "BTC");
  if (!btc || !isNum(btc.change30d)) return null;
  const btc30d = btc.change30d;
  const alts = [...coins]
    .sort((a, b) => a.rank - b.rank)
    .slice(0, 50)
    .filter((c) => !c.isStable && c.symbol !== "BTC" && isNum(c.change30d));
  const outperform = alts.filter((c) => (c.change30d as number) > btc30d).length;
  const pct = alts.length >= 10 ? (outperform / alts.length) * 100 : undefined;
  const label: AltStrength["label"] =
    pct === undefined ? "판단 보류" : pct >= 75 ? "알트코인 강세" : pct >= 50 ? "알트코인 우위" : pct > 25 ? "비트코인 우위" : "비트코인 강세";
  return { sample: alts.length, outperform, pct, btc30d, label };
}

export interface KimchiExtremes {
  /** Upbit-listed non-stable coins with a premium value */
  count: number;
  high: Coin[];
  low: Coin[];
  median?: number;
}

/** Highest / lowest kimchi premium among Upbit-listed coins, stablecoins excluded. */
export function kimchiExtremes(coins: Coin[], n = 5): KimchiExtremes {
  const listed = nonStable(coins).filter((c) => isNum(c.kimchiPct));
  const k = Math.min(n, Math.floor(listed.length / 2));
  const desc = [...listed].sort((a, b) => (b.kimchiPct as number) - (a.kimchiPct as number));
  return {
    count: listed.length,
    high: desc.slice(0, k),
    low: desc.slice(desc.length - k).reverse(),
    median: median(listed.map((c) => c.kimchiPct as number)),
  };
}

/** USDT premium: Upbit USDT/KRW vs the official USD/KRW rate, in %. */
export function usdtPremiumPct(d: { usdtKrw?: number; usdkrw: number } | null | undefined): number | undefined {
  if (!d || !isNum(d.usdtKrw) || !isNum(d.usdkrw) || d.usdtKrw <= 0 || d.usdkrw <= 0) return undefined;
  return (d.usdtKrw / d.usdkrw - 1) * 100;
}

/** 24h volume ÷ market cap, in %. */
export function turnoverPct(c: Pick<Coin, "volumeUsd" | "marketCapUsd">): number | undefined {
  if (!isNum(c.volumeUsd) || !isNum(c.marketCapUsd) || c.marketCapUsd <= 0 || c.volumeUsd < 0) return undefined;
  return (c.volumeUsd / c.marketCapUsd) * 100;
}

export function medianTurnoverPct(coins: Coin[]): number | undefined {
  return median(
    nonStable(coins)
      .map((c) => turnoverPct(c))
      .filter((x): x is number => isNum(x)),
  );
}

function turnoverLevel(t: number): string {
  if (t >= 30) return "매우 높은 편";
  if (t >= 10) return "높은 편";
  if (t >= 3) return "보통 수준";
  return "낮은 편";
}

export interface UpbitChangeDecomposition {
  /** Upbit KRW change vs the previous daily close, % */
  total: number;
  /** global USD price change over 24h, %p */
  usd: number;
  /** USD/KRW daily change, %p */
  fx: number;
  /** 김프 변화·집계 시차·교차항, %p (total − usd − fx) */
  residual: number;
}

/**
 * "원화 가격 변화 분해" (근사): Upbit KRW change ≈ 달러 가격 효과 + 환율 효과 + 기타(김프 변화·시차).
 * The three sources use different 24h windows, so the residual also absorbs timing differences.
 */
export function decomposeUpbitChange(
  upbitChangePct: number | null | undefined,
  usdChangePct: number | null | undefined,
  fxChangePct: number | null | undefined,
): UpbitChangeDecomposition | null {
  if (!isNum(upbitChangePct) || !isNum(usdChangePct) || !isNum(fxChangePct)) return null;
  return { total: upbitChangePct, usd: usdChangePct, fx: fxChangePct, residual: upbitChangePct - usdChangePct - fxChangePct };
}

export function describeUpbitChange(d: UpbitChangeDecomposition): string {
  return `업비트 원화 ${fmtPct(d.total)} ≈ 달러 가격 ${fmtPct(d.usd)} + 환율 ${fmtPct(d.fx)} + 김프·시차 등 기타 ${fmtPct(d.residual)}p`;
}

export interface HalvingEstimate {
  /** false → only the static fallback label is available */
  estimated: boolean;
  estHeight?: number;
  blocksLeft?: number;
  daysLeft?: number;
  etaUnix?: number;
  /** "2028년 4월 전후" */
  etaLabel: string;
  /** progress through the current 210,000-block era, 0–100 */
  progressPct?: number;
}

/**
 * Next halving (block 1,050,000) estimated from the circulating supply: each block since 840,000 adds 3.125 BTC,
 * and blocks average ~10 minutes. An approximation (추정) — real block times vary.
 */
export function estimateHalving(circulatingSupply: number | null | undefined, asOf: number | null | undefined): HalvingEstimate {
  const fallback: HalvingEstimate = { estimated: false, etaLabel: HALVING.fallbackLabel };
  if (!isNum(circulatingSupply) || !isNum(asOf) || asOf <= 0) return fallback;
  const mined = (circulatingSupply - HALVING.supplyAtLast) / HALVING.rewardNow;
  if (!(mined > 0) || mined >= HALVING.interval) return fallback;
  const estHeight = Math.round(HALVING.lastBlock + mined);
  const blocksLeft = HALVING.nextBlock - estHeight;
  const daysLeft = (blocksLeft * HALVING.blockMinutes) / 1440;
  const etaUnix = Math.round(asOf + daysLeft * 86400);
  const [y, m] = kstDateKey(etaUnix).split("-");
  return {
    estimated: true,
    estHeight,
    blocksLeft,
    daysLeft: Math.round(daysLeft),
    etaUnix,
    etaLabel: `${y}년 ${Number(m)}월 전후`,
    progressPct: (mined / HALVING.interval) * 100,
  };
}

/* ───────────────────────────── shared FAQ definitions (no market numbers) ───────────────────────────── */

const DEF_KIMCHI =
  "김치프리미엄(김프)은 같은 코인이 국내 거래소 원화 가격으로 해외 시세(달러 가격 × 원/달러 환율)보다 얼마나 비싼지를 나타내는 비율입니다. 원화와 코인이 국경을 자유롭게 넘지 못해 국내 수요가 몰리면 플러스(프리미엄), 국내 수요가 약하면 마이너스(역프리미엄)가 됩니다.";
const DEF_FNG =
  "공포탐욕지수는 변동성, 거래량·모멘텀, 소셜 미디어, 도미넌스 등을 합쳐 암호화폐 시장 심리를 0(극단적 공포)~100(극단적 탐욕)으로 나타낸 지수입니다(alternative.me 산출, 하루 한 번 갱신). 시장 분위기를 요약한 값일 뿐 가격 방향을 알려 주지는 않습니다.";
const DEF_EXCHANGE_DIFF =
  "코인은 주식처럼 하나의 거래소에서 가격이 정해지지 않고 거래소마다 따로 주문이 체결됩니다. 거래 통화(원화·달러·테더), 유동성, 입출금 제한, 환율 반영 시점이 달라 가격 차이가 생기며, 국내 원화 가격과 해외 환산가의 차이를 김치프리미엄이라고 부릅니다.";

function unavailable(subject: string, faq: FaqItem[]): PageContent {
  return {
    summary: [
      `${subject} 데이터를 일시적으로 불러오지 못했습니다.`,
      "시세 공급원의 응답이 지연되고 있으며, 잠시 후 자동으로 다시 불러옵니다.",
      "아래 용어 설명은 시세와 관계없이 참고할 수 있습니다.",
    ],
    insights: [],
    impacts: [],
    faq,
  };
}

/* ───────────────────────────── /bitcoin ───────────────────────────── */

export interface BitcoinInput {
  crypto: CryptoData | null;
  /** Upbit KRW daily closes (getCoinDetail('bitcoin').krwHistory) */
  krwHistory?: Point[] | null;
  /** ~10y daily USD closes (getLongHistory('btc').points) */
  longUsd?: Point[] | null;
  /** USD/KRW daily change % (getFxData().usd.changePct) */
  fxChangePct?: number | null;
}

export interface BitcoinContent extends PageContent {
  btc: Coin | null;
  /** hero price: Upbit KRW when listed, else global × FX */
  priceKrw?: number;
  priceSource: "upbit" | "global" | null;
  /** Upbit change vs previous daily close (%), when the Upbit price is used */
  upbitChangePct?: number;
  decomposition: UpbitChangeDecomposition | null;
  usdtPremiumPct?: number;
  halving: HalvingEstimate;
  /** trend signal on the long USD history (365 periods/year) */
  signal: TrendSignal;
  altStrength: AltStrength | null;
  /** 7-day change used in the "1,000만원 보유" card (%) */
  hold7dPct?: number;
}

const BTC_STATIC_FAQ: FaqItem[] = [
  { q: "김치프리미엄이란 무엇인가요?", a: DEF_KIMCHI },
  { q: "공포탐욕지수란 무엇인가요?", a: DEF_FNG },
  {
    q: "비트코인 반감기는 언제인가요?",
    a: `반감기는 블록 ${fmtNum(HALVING.interval)}개(약 4년)마다 채굴 보상이 절반으로 줄어드는 일정입니다. 직전 반감기는 2024년 4월(블록 ${fmtNum(HALVING.lastBlock)})이었고, 다음 반감기는 블록 ${fmtNum(HALVING.nextBlock)}에서 일어나며 시점은 ${HALVING.fallbackLabel}로 추정됩니다(블록 생성 속도에 따라 달라지는 추정).`,
  },
  { q: "비트코인 시세가 거래소마다 다른 이유는 무엇인가요?", a: DEF_EXCHANGE_DIFF },
];

export function buildBitcoinContent(input: BitcoinInput): BitcoinContent {
  const { crypto } = input;
  const signal = fixSubject(computeSignal(input.longUsd ?? undefined, { periodsPerYear: 365, subject: "비트코인" }), "비트코인");
  const btc = crypto?.coins.find((c) => c.id === "bitcoin") ?? crypto?.coins.find((c) => c.symbol === "BTC") ?? null;
  if (!crypto || !btc) {
    return {
      ...unavailable("비트코인 시세", BTC_STATIC_FAQ),
      btc: null,
      priceSource: null,
      decomposition: null,
      halving: estimateHalving(undefined, undefined),
      signal,
      altStrength: null,
    };
  }

  const g = crypto.global;
  const fg = crypto.fearGreed;
  const k = btc.kimchiPct;
  const hasUpbit = isNum(btc.upbitKrw) && isNum(k);
  const priceKrw = hasUpbit ? (btc.upbitKrw as number) : btc.priceKrw;
  const ticker = crypto.upbit.find((t) => t.market === "KRW-BTC");
  const upbitChangePct = hasUpbit && isNum(ticker?.changePct) ? ticker?.changePct : undefined;
  const c24 = btc.change24h;
  const c7 = btc.change7d;
  const c30 = btc.change30d;
  const usdtPrem = usdtPremiumPct(crypto);
  const decomposition = decomposeUpbitChange(upbitChangePct, c24, input.fxChangePct);
  const halving = estimateHalving(btc.circulatingSupply, crypto.status.fetchedAt);
  const alt = altStrengthIndex(crypto.coins);
  const krw7 = input.krwHistory && input.krwHistory.length > 7 ? changeOverDays(input.krwHistory, 7) : undefined;
  const hold7dPct = krw7 ?? c7;
  const hold7dBasis = isNum(krw7) ? "업비트 원화 일봉 기준" : "달러 가격 기준 · 환율·김프 변동 제외";
  const dom = `${fmtNum(g.btcDominance, 1)}%`;
  const athDate = isoToKstDate(btc.athDate);
  const recoverPct = isNum(btc.athUsd) && btc.priceUsd > 0 ? (btc.athUsd / btc.priceUsd - 1) * 100 : undefined;
  const r24 = range24hUsd(btc);

  /* summary */
  const usdBit = `달러 가격은 ${fmtUsd(btc.priceUsd)}${isNum(c24) ? `(24시간 ${fmtPct(c24)})` : ""}입니다`;
  const s1 = hasUpbit
    ? `비트코인은 업비트에서 ${fmtKrw(priceKrw)}에 거래되고 있으며${isNum(upbitChangePct) ? ` 전일 종가보다 ${movedAnd(upbitChangePct)}` : ""}, ${usdBit}.`
    : `비트코인 달러 가격은 ${fmtUsd(btc.priceUsd)}${isNum(c24) ? `로 24시간 동안 ${movedEnd(c24)}` : "입니다"}. 원/달러 ${fmtNum(crypto.usdkrw, 1)}원을 적용한 환산가는 ${fmtKrw(btc.priceKrw)}입니다.`;
  const flowBits: string[] = [];
  if (isNum(c7)) flowBits.push(`최근 7일 ${fmtPct(c7)}`);
  if (isNum(c30)) flowBits.push(`30일 ${fmtPct(c30)}`);
  const s2 = `${flowBits.length ? `${flowBits.join(", ")}로, ` : ""}${flowPhrase(c24, c7)}.${fg ? ` 공포탐욕지수는 ${fmtNum(fg.value)}(${fg.labelKo}),` : ""} 비트코인 도미넌스는 ${dom}입니다.`;
  const s3 = hasUpbit
    ? dirOf(k) === "flat"
      ? `업비트 가격은 해외 환산가와 거의 같아(김프 ${fmtPct(k as number)}), 국내에서 사도 해외 시세와 차이가 크지 않습니다.`
      : `업비트 가격은 ${kimchiPhrase(k as number)}. 100만원어치를 사면 해외 시세 기준보다 약 ${fmtKrw(Math.abs(Math.round(kimchiCostKrw(k as number, 1_000_000))))}을 ${(k as number) > 0 ? "더" : "덜"} 내는 셈입니다.`
    : isNum(btc.athChangePct)
      ? `역대 최고가${isNum(btc.athUsd) ? ` ${fmtUsd(btc.athUsd)}` : ""} 대비 ${fmtPct(btc.athChangePct)} 수준입니다. 업비트 원화 시세를 불러오지 못해 김치프리미엄은 표시하지 않습니다.`
      : "업비트 원화 시세를 불러오지 못해 김치프리미엄은 표시하지 않습니다.";

  /* insights */
  const insights: Insight[] = [];
  if (isNum(c24)) {
    const diff = c24 - g.mcapChange24h;
    const rel = dirOf(diff, 0.1) === "up" ? "시장 전체보다 강했습니다" : dirOf(diff, 0.1) === "down" ? "시장 전체보다 약했습니다" : "시장 전체와 비슷하게 움직였습니다";
    insights.push({
      kind: "why",
      title: `24시간 ${fmtPct(c24)} — 전체 코인 시총은 ${fmtPct(g.mcapChange24h)}`,
      body: `비트코인 달러 가격은 24시간 동안 ${movedAnd(c24)}, 같은 기간 전체 암호화폐 시가총액은 ${fmtPct(g.mcapChange24h)} 변했습니다. 비트코인이 ${rel}(차이 ${fmtPct(diff)}p).${flowBits.length ? ` ${flowBits.join(", ")}로 ${flowPhrase(c24, c7)}.` : ""}`,
      tone: toneOf(c24),
    });
  }
  if (decomposition) {
    const parts: Array<[string, number]> = [
      ["달러 가격", decomposition.usd],
      ["환율", decomposition.fx],
      ["김프·시차 등 기타", decomposition.residual],
    ];
    const main = [...parts].sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))[0];
    insights.push({
      kind: "why",
      title: `원화 가격 변화의 가장 큰 몫은 ${main[0]} (근사)`,
      body: `${describeUpbitChange(decomposition)}. 업비트 등락률은 전일 종가(오전 9시) 기준이고 달러 가격은 최근 24시간, 환율은 전일 대비여서 집계 구간이 서로 다릅니다. 그래서 '기타' 항목에는 김프 변화와 시차가 함께 들어가며, 전체는 근사치입니다.`,
      tone: toneOf(decomposition.total),
    });
  }
  if (fg) {
    insights.push({
      kind: "driver",
      title: `공포탐욕지수 ${fmtNum(fg.value)} — ${fg.labelKo}`,
      body: `공포탐욕지수는 ${fngLine(fg)}입니다. 지금은 ${fngZone(fg.value)}에 해당합니다. 심리 지표는 현재 분위기를 요약할 뿐이며, 극단 구간이 반등이나 추가 하락을 예고하는 것은 아닙니다.`,
      tone: fngTone(fg.value),
    });
  }
  insights.push({
    kind: "driver",
    title: `도미넌스 ${dom}${alt && isNum(alt.pct) ? ` · 알트 ${fmtNum(alt.pct, 0)}%가 BTC보다 강세` : ""}`,
    body: `전체 코인 시가총액 ${fmtUsdUnit(g.totalMcapUsd)} 가운데 비트코인이 ${dom}, 이더리움이 ${fmtNum(g.ethDominance, 1)}%를 차지합니다.${
      alt && isNum(alt.pct)
        ? ` 시총 상위 50위 알트코인 ${alt.sample}개 중 ${alt.outperform}개(${fmtNum(alt.pct, 0)}%)가 최근 30일 수익률에서 비트코인(${fmtPct(alt.btc30d)})을 앞섰습니다. 간이 지표로는 '${alt.label}' 국면입니다.`
        : ""
    } 도미넌스가 높을수록 자금이 비트코인에 상대적으로 몰려 있다는 뜻입니다.`,
    tone: "flat",
  });
  if (hasUpbit) {
    const kk = k as number;
    const level = kk >= 3 ? "3% 이상으로 평소보다 국내 가격이 뚜렷하게 비싼 상태입니다" : kk >= 0.5 ? "플러스 구간으로 국내 가격이 조금 더 비쌉니다" : kk > -0.5 ? "0% 부근으로 국내외 가격 차이가 거의 없습니다" : "마이너스(역프리미엄)로 국내 가격이 더 쌉니다";
    insights.push({
      kind: "watch",
      title: `김치프리미엄 ${fmtPct(kk)}${isNum(usdtPrem) ? ` · 테더 프리미엄 ${fmtPct(usdtPrem)}` : ""}`,
      body: `업비트 비트코인 가격 기준 김프는 ${fmtPct(kk)}로, ${level}.${
        isNum(usdtPrem) ? ` 업비트 테더(USDT) 가격 ${fmtKrw(crypto.usdtKrw)}을 매매기준율 ${fmtNum(crypto.usdkrw, 1)}원과 비교한 테더 프리미엄은 ${fmtPct(usdtPrem)}입니다.` : ""
      } 김프가 줄어드는 구간에서는 달러 가격이 그대로여도 원화 가격이 그만큼 덜 오르거나 더 내릴 수 있습니다.`,
      tone: "flat",
    });
  }
  if (signal.enoughData && isNum(signal.stats.volAnnual)) {
    const daily = signal.stats.volAnnual / Math.sqrt(365);
    insights.push({
      kind: "watch",
      title: `연환산 변동성 ${fmtNum(signal.stats.volAnnual, 0)}% — 하루 ±${fmtNum(daily, 1)}% 안팎`,
      body: `최근 60일 일간 등락으로 계산한 변동성은 연환산 ${fmtNum(signal.stats.volAnnual, 0)}%이며, 하루 표준편차로는 약 ±${fmtNum(daily, 1)}%입니다.${
        r24 ? ` 최근 24시간 고가 ${fmtUsd(r24.high)}, 저가 ${fmtUsd(r24.low)}로 고저 폭은 ${absPct((r24.high / r24.low - 1) * 100)}였습니다.` : ""
      }`,
      tone: "flat",
    });
  }
  if (isNum(btc.athUsd) && isNum(btc.athChangePct)) {
    insights.push({
      kind: "context",
      title: `역대 최고가 ${fmtUsd(btc.athUsd)} 대비 ${fmtPct(btc.athChangePct)}`,
      body: `비트코인의 달러 기준 역대 최고가는 ${fmtUsd(btc.athUsd)}${athDate ? `(${athDate})` : ""}이며 현재가는 그보다 ${fmtPct(btc.athChangePct)} 수준입니다.${
        isNum(recoverPct) && recoverPct > 0.5 ? ` 최고가를 다시 보려면 현재가에서 ${fmtPct(recoverPct)} 올라야 합니다.` : " 현재가가 최고가 부근에 있습니다."
      }${isNum(btc.change1y) ? ` 1년 전과 비교하면 ${fmtPct(btc.change1y)}입니다.` : ""}`,
      tone: "flat",
    });
  }
  if (isNum(btc.circulatingSupply)) {
    insights.push({
      kind: "context",
      title: `발행량 ${fmtNum((btc.circulatingSupply / HALVING.maxSupply) * 100, 1)}% 완료 · 다음 반감기 ${halving.etaLabel}(추정)`,
      body: `지금까지 ${fmtNum(btc.circulatingSupply)} BTC가 발행돼 최대 공급량 ${fmtNum(HALVING.maxSupply)} BTC의 ${fmtNum((btc.circulatingSupply / HALVING.maxSupply) * 100, 1)}%가 시장에 나왔습니다.${
        halving.estimated
          ? ` 발행량으로 역산한 현재 블록 높이는 약 ${fmtNum(halving.estHeight)}입니다. 다음 반감기(블록 ${fmtNum(HALVING.nextBlock)})까지 약 ${fmtNum(halving.blocksLeft)}블록이 남았고, 블록 간격을 평균 10분으로 계산하면 약 ${fmtNum(halving.daysLeft)}일입니다(추정).`
          : ` 다음 반감기는 블록 ${fmtNum(HALVING.nextBlock)}에서 일어나며 시점은 ${halving.etaLabel}로 추정됩니다.`
      }`,
      tone: "flat",
    });
  }

  /* impacts */
  const impacts: Impact[] = [];
  if (hasUpbit) {
    const kk = k as number;
    const cost = kimchiCostKrw(kk, 10_000_000);
    const d = dirOf(kk, 0.5);
    impacts.push({
      audience: "업비트에서 지금 사려는 분",
      title: d === "up" ? `해외 시세보다 ${absPct(kk)} 비싸게 삽니다` : d === "down" ? `해외 시세보다 ${absPct(kk)} 싸게 삽니다` : "해외 시세와 거의 같은 값에 삽니다",
      metric: `김프 ${fmtPct(kk)}`,
      body: `1,000만원어치를 사면 해외 환산가(${fmtKrw(btc.priceKrw)}) 기준보다 약 ${fmtKrwUnit(Math.abs(Math.round(cost)))}을 ${cost >= 0 ? "더" : "덜"} 내는 셈입니다. 김프는 수시로 변하며, 김프가 0%로 좁혀지면 달러 가격이 같아도 원화 평가액이 그만큼 달라집니다. 수수료는 제외한 계산입니다.`,
      sentiment: d === "up" ? "negative" : d === "down" ? "positive" : "neutral",
      href: "#calculator",
    });
  }
  if (isNum(hold7dPct)) {
    const now = 10_000_000 * (1 + hold7dPct / 100);
    impacts.push({
      audience: "비트코인 1,000만원어치를 보유 중이라면",
      title: `7일 전 1,000만원이 지금 약 ${fmtKrwUnit(Math.round(now))}`,
      metric: signedKrwUnit(now - 10_000_000),
      body: `7일 전에 1,000만원어치였던 비트코인은 최근 7일 등락률(${fmtPct(hold7dPct)})을 적용하면 현재 약 ${fmtKrwUnit(Math.round(now))}입니다(${hold7dBasis}). 내 평균 매수가 기준 손익은 아래 수익률 계산기에서 확인할 수 있습니다.`,
      sentiment: sentimentOf(hold7dPct),
      href: "#return-calculator",
    });
  }
  if (alt && isNum(alt.pct)) {
    impacts.push({
      audience: "알트코인 투자자라면",
      title: `상위 알트 ${alt.sample}개 중 ${alt.outperform}개가 30일간 비트코인보다 강세`,
      metric: `도미넌스 ${dom}`,
      body: `비트코인 30일 수익률 ${fmtPct(alt.btc30d)}를 넘어선 알트코인 비율은 ${fmtNum(alt.pct, 0)}%입니다(시총 상위 50위, 스테이블코인 제외, 간이 지표). 비율이 낮을수록 같은 기간 알트코인이 비트코인보다 부진했다는 뜻이며, 개별 코인의 방향을 알려 주지는 않습니다.`,
      sentiment: alt.pct >= 60 ? "positive" : alt.pct <= 40 ? "negative" : "neutral",
      href: "/crypto",
    });
  }
  if (isNum(btc.athChangePct)) {
    impacts.push({
      audience: "장기 보유자라면",
      title: `역대 최고가 대비 ${fmtPct(btc.athChangePct)}${isNum(btc.change1y) ? ` · 1년 ${fmtPct(btc.change1y)}` : ""}`,
      metric: fmtPct(btc.athChangePct),
      body: `${isNum(btc.athUsd) ? `최고가 ${fmtUsd(btc.athUsd)}${athDate ? `(${athDate})` : ""}에 샀다면 현재 평가손익은 달러 기준 ${fmtPct(btc.athChangePct)}입니다. ` : ""}${
        isNum(btc.change1y) ? `1년 전에 샀다면 ${fmtPct(btc.change1y)}입니다. ` : ""
      }${signal.enoughData ? `10년 일봉 기준 추세 진단은 '${signal.label}'(점수 ${signal.score > 0 ? "+" : ""}${signal.score})입니다. ` : ""}과거 수익률은 앞으로의 수익을 보장하지 않습니다.`,
      sentiment: isNum(btc.change1y) ? sentimentOf(btc.change1y, 1) : "neutral",
      href: "#chart-long",
    });
  }

  /* FAQ */
  const faq: FaqItem[] = [
    {
      q: "오늘 비트코인 시세는 얼마인가요?",
      a: `${fmtKstDate(crypto.status.fetchedAt)} 기준 비트코인은 ${hasUpbit ? `업비트 원화 가격 ${fmtKrw(priceKrw)}, ` : ""}달러 가격 ${fmtUsd(btc.priceUsd)}${isNum(c24) ? `(24시간 ${fmtPct(c24)})` : ""}입니다.${
        hasUpbit ? "" : ` 원/달러 ${fmtNum(crypto.usdkrw, 1)}원으로 환산하면 ${fmtKrw(btc.priceKrw)}입니다.`
      } 시세는 약 1분 간격으로 갱신되며 실제 체결가와 다를 수 있습니다.`,
    },
    {
      q: "김치프리미엄이란 무엇인가요?",
      a: `${DEF_KIMCHI}\n${
        hasUpbit ? `현재 비트코인 김프는 ${fmtPct(k as number)}입니다(업비트 ${fmtKrw(btc.upbitKrw)} ÷ 해외 환산가 ${fmtKrw(btc.priceKrw)}).` : "지금은 업비트 원화 시세를 불러오지 못해 현재 김프를 계산하지 못했습니다."
      }${isNum(usdtPrem) ? ` 테더(USDT) 가격으로 잰 프리미엄은 ${fmtPct(usdtPrem)}입니다.` : ""}`,
    },
    {
      q: "공포탐욕지수란 무엇인가요?",
      a: `${DEF_FNG}${fg ? `\n현재 값은 ${fmtNum(fg.value)}(${fg.labelKo})로 ${fngZone(fg.value)}입니다.` : ""}`,
    },
    {
      q: "비트코인 반감기는 언제인가요?",
      a: `반감기는 블록 ${fmtNum(HALVING.interval)}개(약 4년)마다 채굴 보상이 절반으로 줄어드는 일정입니다. 직전 반감기는 2024년 4월(블록 ${fmtNum(HALVING.lastBlock)})에 있었고 보상이 ${HALVING.rewardNow} BTC로 줄었습니다. 다음 반감기는 블록 ${fmtNum(HALVING.nextBlock)}에서 보상이 ${HALVING.rewardNext} BTC로 줄어들며, 시점은 ${halving.etaLabel}로 추정됩니다${
        halving.estimated ? `(현재 발행량 기준 약 ${fmtNum(halving.blocksLeft)}블록 · 약 ${fmtNum(halving.daysLeft)}일 남음, 추정)` : ""
      }. 블록 생성 속도에 따라 실제 날짜는 달라집니다.`,
    },
    {
      q: "비트코인 시세가 거래소마다 다른 이유는 무엇인가요?",
      a: `${DEF_EXCHANGE_DIFF}${hasUpbit ? `\n지금 업비트 가격은 ${kimchiPhrase(k as number)}.` : ""}`,
    },
    {
      q: "비트코인 세금(가상자산 과세)은 언제부터인가요?",
      a: CRYPTO_TAX_NOTE,
    },
  ];

  return {
    summary: [s1, s2, s3],
    insights,
    impacts,
    faq,
    btc,
    priceKrw,
    priceSource: hasUpbit ? "upbit" : "global",
    upbitChangePct,
    decomposition,
    usdtPremiumPct: usdtPrem,
    halving,
    signal,
    altStrength: alt,
    hold7dPct: isNum(hold7dPct) ? hold7dPct : undefined,
  };
}

/* ───────────────────────────── /crypto ───────────────────────────── */

export interface CryptoMarketContent extends PageContent {
  breadth: MarketBreadth | null;
  altStrength: AltStrength | null;
  kimchi: KimchiExtremes | null;
  usdtPremiumPct?: number;
  /** total market cap in KRW */
  totalMcapKrw?: number;
  /** share of Upbit KRW volume taken by the top-10 markets, % */
  upbitTop10SharePct?: number;
  upbitTotalVolumeKrw?: number;
}

const MARKET_STATIC_FAQ: FaqItem[] = [
  { q: "코인 시세는 왜 거래소마다 다른가요?", a: DEF_EXCHANGE_DIFF },
  { q: "김치프리미엄이란 무엇인가요?", a: DEF_KIMCHI },
  { q: "공포탐욕지수란 무엇인가요?", a: DEF_FNG },
];

export function buildCryptoMarketContent(crypto: CryptoData | null): CryptoMarketContent {
  if (!crypto || !crypto.coins.length) {
    return { ...unavailable("코인 시세", MARKET_STATIC_FAQ), breadth: null, altStrength: null, kimchi: null };
  }
  const g = crypto.global;
  const fg = crypto.fearGreed;
  const breadth = marketBreadth(crypto.coins);
  const alt = altStrengthIndex(crypto.coins);
  const kimchi = kimchiExtremes(crypto.coins);
  const usdtPrem = usdtPremiumPct(crypto);
  const totalMcapKrw = g.totalMcapUsd * crypto.usdkrw;
  const btc = crypto.coins.find((c) => c.symbol === "BTC");
  const upTotal = crypto.upbit.reduce((s, t) => s + (isNum(t.volumeKrw24h) ? t.volumeKrw24h : 0), 0);
  const upTop10 = crypto.upbit.slice(0, 10).reduce((s, t) => s + (isNum(t.volumeKrw24h) ? t.volumeKrw24h : 0), 0);
  const upShare = upTotal > 0 ? (upTop10 / upTotal) * 100 : undefined;
  const upTop = crypto.upbit[0];
  const medT = medianTurnoverPct(crypto.coins);

  const bw24 = breadthWord(breadth.up24, breadth.down24, breadth.n24);

  const s1 = `전체 암호화폐 시가총액은 ${fmtKrwUnit(totalMcapKrw, 0)}(${fmtUsdUnit(g.totalMcapUsd)})으로 24시간 동안 ${movedEnd(g.mcapChange24h)}.`;
  const s2 = isNum(breadth.up24Pct)
    ? `시총 상위 코인 ${breadth.n24}개(스테이블코인 제외) 중 ${breadth.up24}개(${fmtNum(breadth.up24Pct, 0)}%)가 24시간 기준 상승해 ${bw24}입니다.${btc && isNum(btc.change24h) ? ` 비트코인은 ${fmtPct(btc.change24h)}입니다.` : ""}`
    : `비트코인 도미넌스는 ${fmtNum(g.btcDominance, 1)}%, 이더리움 도미넌스는 ${fmtNum(g.ethDominance, 1)}%입니다.`;
  const s3 = isNum(kimchi.median)
    ? `업비트 상장 코인 ${kimchi.count}개의 김치프리미엄 중앙값은 ${fmtPct(kimchi.median)}로, 국내 가격이 ${kimchiPhrase(kimchi.median)}.${fg ? ` 공포탐욕지수는 ${fmtNum(fg.value)}(${fg.labelKo})입니다.` : ""}`
    : fg
      ? `공포탐욕지수는 ${fmtNum(fg.value)}(${fg.labelKo})로 ${fngZone(fg.value)}입니다. 업비트 원화 시세를 불러오지 못해 김치프리미엄은 표시하지 않습니다.`
      : "업비트 원화 시세를 불러오지 못해 김치프리미엄은 표시하지 않습니다.";

  const insights: Insight[] = [];
  if (isNum(breadth.up24Pct)) {
    insights.push({
      kind: "why",
      title: `상위 ${breadth.n24}개 중 ${breadth.up24}개 상승 — ${bw24}`,
      body: `스테이블코인을 뺀 시총 상위 코인 가운데 24시간 기준 ${fmtNum(breadth.up24Pct, 0)}%가 올랐습니다.${
        isNum(breadth.up7Pct) ? ` 7일 기준으로는 ${breadth.n7}개 중 ${breadth.up7}개(${fmtNum(breadth.up7Pct, 0)}%)가 상승했습니다.` : ""
      } 전체 시가총액은 24시간 동안 ${fmtPct(g.mcapChange24h)} 변했습니다. 상승 비율은 시장 전반의 방향이 얼마나 넓게 퍼져 있는지를 보여 줍니다.`,
      tone: breadth.up24 > breadth.down24 ? "up" : breadth.up24 < breadth.down24 ? "down" : "flat",
    });
  }
  if (alt && isNum(alt.pct)) {
    insights.push({
      kind: "driver",
      title: `알트코인 강세 지표 ${fmtNum(alt.pct, 0)}% — ${alt.label} (간이 지표)`,
      body: `시총 상위 50위 안의 알트코인 ${alt.sample}개(스테이블코인 제외) 중 ${alt.outperform}개가 최근 30일 수익률에서 비트코인(${fmtPct(alt.btc30d)})을 앞섰습니다. 비율이 75% 이상이면 알트코인 강세, 25% 이하이면 비트코인 강세로 분류한 간이 지표이며, 공식 지수가 아닙니다. 비트코인 도미넌스는 ${fmtNum(g.btcDominance, 1)}%입니다.`,
      tone: "flat",
    });
  }
  if (isNum(kimchi.median)) {
    const hi = kimchi.high[0];
    const lo = kimchi.low[0];
    insights.push({
      kind: "watch",
      title: `김프 중앙값 ${fmtPct(kimchi.median)}${isNum(usdtPrem) ? ` · 테더 프리미엄 ${fmtPct(usdtPrem)}` : ""}`,
      body: `업비트에 상장된 상위 코인 ${kimchi.count}개의 김프 중앙값은 ${fmtPct(kimchi.median)}입니다.${
        hi && lo ? ` 가장 높은 코인은 ${hi.nameKo}(${fmtPct(hi.kimchiPct)}), 가장 낮은 코인은 ${lo.nameKo}(${fmtPct(lo.kimchiPct)})입니다.` : ""
      }${isNum(usdtPrem) ? ` 업비트 테더 가격 ${fmtKrw(crypto.usdtKrw)}은 매매기준율보다 ${fmtPct(usdtPrem)} ${usdtPrem >= 0 ? "높아" : "낮아"}, 시장 전체 김프를 가늠하는 또 하나의 기준이 됩니다.` : ""} 개별 코인의 김프가 중앙값과 크게 다르면 입출금 제한이나 국내 수급 쏠림이 있는지 확인이 필요합니다.`,
      tone: "flat",
    });
  }
  if (isNum(upShare) && upTop) {
    insights.push({
      kind: "watch",
      title: `업비트 거래대금 ${fmtKrwUnit(upTotal, 1)} · 상위 10개가 ${fmtNum(upShare, 0)}%`,
      body: `업비트 원화마켓 ${crypto.upbit.length}개 종목의 24시간 거래대금 합계는 ${fmtKrwUnit(upTotal, 1)}이며, 상위 10개 종목이 ${fmtNum(upShare, 0)}%를 차지합니다. 1위는 ${upTop.nameKo}(${fmtKrwUnit(upTop.volumeKrw24h, 1)}, 전일 대비 ${fmtPct(upTop.changePct)})입니다. 거래대금이 소수 종목에 몰릴수록 그 종목의 가격 변동이 커지는 경향이 있습니다.`,
      tone: "flat",
    });
  }
  if (fg) {
    insights.push({
      kind: "driver",
      title: `공포탐욕지수 ${fmtNum(fg.value)} — ${fg.labelKo}`,
      body: `공포탐욕지수는 ${fngLine(fg)}입니다. ${fngZone(fg.value)}에 해당하며, 심리 지표는 현재 분위기를 요약할 뿐 가격 방향을 알려 주지는 않습니다.`,
      tone: fngTone(fg.value),
    });
  }
  insights.push({
    kind: "context",
    title: `비트코인 ${fmtNum(g.btcDominance, 1)}% · 이더리움 ${fmtNum(g.ethDominance, 1)}%`,
    body: `전체 시가총액 ${fmtUsdUnit(g.totalMcapUsd)} 중 비트코인과 이더리움이 합쳐 ${fmtNum(Math.round(g.btcDominance * 10) / 10 + Math.round(g.ethDominance * 10) / 10, 1)}%를 차지합니다. 24시간 전체 거래대금은 ${fmtUsdUnit(g.totalVolumeUsd)}로 시가총액의 ${fmtNum(g.totalMcapUsd > 0 ? (g.totalVolumeUsd / g.totalMcapUsd) * 100 : 0, 1)}%입니다.${
      isNum(medT) ? ` 상위 코인의 회전율(거래대금÷시총) 중앙값은 ${fmtNum(medT, 1)}%입니다.` : ""
    }`,
    tone: "flat",
  });

  const impacts: Impact[] = [];
  if (alt && isNum(alt.pct)) {
    impacts.push({
      audience: "알트코인을 보유 중이라면",
      title: `30일간 비트코인을 앞선 알트 ${fmtNum(alt.pct, 0)}%`,
      metric: alt.label,
      body: `상위 알트코인 ${alt.sample}개 중 ${alt.outperform}개가 비트코인의 30일 수익률(${fmtPct(alt.btc30d)})을 넘었습니다. 내 코인이 비트코인보다 강했는지 약했는지는 각 코인 페이지의 '비트코인 대비 성과'에서 확인할 수 있습니다.`,
      sentiment: alt.pct >= 60 ? "positive" : alt.pct <= 40 ? "negative" : "neutral",
      href: "#ranking",
    });
  }
  if (isNum(kimchi.median)) {
    const d = dirOf(kimchi.median, 0.5);
    impacts.push({
      audience: "업비트에서 코인을 사려는 분",
      title: d === "up" ? `국내 가격이 해외보다 ${absPct(kimchi.median)} 비쌉니다 (중앙값)` : d === "down" ? `국내 가격이 해외보다 ${absPct(kimchi.median)} 쌉니다 (중앙값)` : "국내외 가격 차이가 거의 없습니다",
      metric: `김프 ${fmtPct(kimchi.median)}`,
      body: `김프 중앙값 기준으로 100만원어치를 사면 해외 환산가보다 약 ${fmtKrw(Math.abs(Math.round(kimchiCostKrw(kimchi.median, 1_000_000))))}을 ${kimchi.median >= 0 ? "더" : "덜"} 내는 셈입니다(수수료 제외). 코인마다 김프가 다르므로 아래 김프 순위와 계산기에서 종목별 값을 확인하세요.`,
      sentiment: d === "up" ? "negative" : d === "down" ? "positive" : "neutral",
      href: "#kimchi",
    });
  }
  if (isNum(breadth.up7Pct)) {
    impacts.push({
      audience: "여러 코인에 나눠 투자했다면",
      title: `7일간 오른 코인 ${breadth.up7}개 · 내린 코인 ${breadth.down7}개`,
      metric: `상승 ${fmtNum(breadth.up7Pct, 0)}%`,
      body: `시총 상위 코인(스테이블코인 제외) ${breadth.n7}개의 7일 등락을 세면 상승 ${breadth.up7}개, 하락 ${breadth.down7}개입니다. 내린 코인이 많은 주에는 여러 코인에 나눠 담아도 평가액이 함께 줄어드는 경우가 많습니다.`,
      sentiment: breadth.up7 > breadth.down7 ? "positive" : breadth.up7 < breadth.down7 ? "negative" : "neutral",
      href: "#breadth",
    });
  }

  const faq: FaqItem[] = [
    {
      q: "코인 시세는 왜 거래소마다 다른가요?",
      a: `${DEF_EXCHANGE_DIFF}\n이 페이지의 원화 가격은 업비트 원화마켓에 상장된 코인은 업비트 가격, 그렇지 않은 코인은 달러 가격에 원/달러 ${fmtNum(crypto.usdkrw, 1)}원을 곱한 환산가입니다.`,
    },
    {
      q: "코인 시가총액 순위는 어떻게 계산하나요?",
      a: `시가총액은 '현재 가격 × 유통량'입니다. 현재 전체 암호화폐 시가총액은 ${fmtKrwUnit(totalMcapKrw, 0)}(${fmtUsdUnit(g.totalMcapUsd)})이며${btc ? ` 1위 비트코인이 ${fmtUsdUnit(btc.marketCapUsd)}로` : " 비트코인이"} ${fmtNum(g.btcDominance, 1)}%를 차지합니다. 순위와 유통량은 CoinGecko 집계 기준입니다.`,
    },
    {
      q: "김치프리미엄이 높은 코인은 무엇을 의미하나요?",
      a: `${DEF_KIMCHI}\n${
        isNum(kimchi.median) ? `현재 업비트 상장 상위 코인의 김프 중앙값은 ${fmtPct(kimchi.median)}입니다. ` : ""
      }특정 코인만 김프가 유독 높다면 해당 코인의 입출금이 막혀 있거나 국내 매수세가 몰린 경우가 많고, 이런 차이는 빠르게 사라질 수 있습니다. 김프 순위는 매수·매도 신호가 아닙니다.`,
    },
    {
      q: "알트코인 강세 지표는 어떻게 계산하나요?",
      a: `시가총액 상위 50위 안에서 스테이블코인과 비트코인을 뺀 알트코인 중, 최근 30일 수익률이 비트코인보다 높은 코인의 비율입니다.${
        alt && isNum(alt.pct) ? ` 현재 값은 ${fmtNum(alt.pct, 0)}%(${alt.sample}개 중 ${alt.outperform}개)로 '${alt.label}'에 해당합니다.` : ""
      } 널리 쓰이는 '알트코인 시즌 지수'를 단순화한 간이 지표이며, 기간과 표본이 달라 다른 사이트의 값과 차이가 날 수 있습니다.`,
    },
    {
      q: "비트코인 도미넌스란 무엇인가요?",
      a: `전체 암호화폐 시가총액에서 비트코인이 차지하는 비중입니다. 현재 ${fmtNum(g.btcDominance, 1)}%이며 이더리움은 ${fmtNum(g.ethDominance, 1)}%입니다. 도미넌스가 오르면 자금이 비트코인으로 상대적으로 몰리고 있다는 뜻이고, 내리면 알트코인 비중이 커지고 있다는 뜻입니다.`,
    },
    {
      q: "공포탐욕지수란 무엇인가요?",
      a: `${DEF_FNG}${fg ? `\n현재 값은 ${fmtNum(fg.value)}(${fg.labelKo})입니다.` : ""}`,
    },
    { q: "코인 세금(가상자산 과세)은 언제부터인가요?", a: CRYPTO_TAX_NOTE },
  ];

  return {
    summary: [s1, s2, s3],
    insights,
    impacts,
    faq,
    breadth,
    altStrength: alt,
    kimchi,
    usdtPremiumPct: usdtPrem,
    totalMcapKrw,
    upbitTop10SharePct: upShare,
    upbitTotalVolumeKrw: upTotal > 0 ? upTotal : undefined,
  };
}

/* ───────────────────────────── /crypto/[id] ───────────────────────────── */

export interface RelativeRow {
  label: "24시간" | "7일" | "30일";
  coin?: number;
  btc?: number;
  /** coin − BTC, %p */
  diff?: number;
}

export interface CoinInput {
  coin: Coin;
  crypto: CryptoData;
  /** Upbit KRW daily closes when listed (getCoinDetail(id).krwHistory) */
  krwHistory?: Point[] | null;
}

export interface CoinContent extends PageContent {
  isStable: boolean;
  /** 2–4 data-driven paragraphs for the "한눈에 보기" section */
  overview: string[];
  /** performance vs BTC (empty for BTC itself and stablecoins) */
  relative: RelativeRow[];
  turnoverPct?: number;
  medianTurnoverPct?: number;
  /** trend signal on the Upbit KRW daily history; null when the history is missing or too short */
  signal: TrendSignal | null;
  /** stablecoins: deviation from $1 in % */
  pegDeviationPct?: number;
  /** share of the total crypto market cap, % */
  mcapSharePct?: number;
  /** display price in KRW: Upbit when listed, else global × FX */
  priceKrw: number;
  priceSource: "upbit" | "global";
  hold7dPct?: number;
}

export function relativeToBtc(coin: Coin, btc: Coin | undefined): RelativeRow[] {
  if (!btc || coin.id === btc.id) return [];
  const row = (label: RelativeRow["label"], c?: number, b?: number): RelativeRow => ({
    label,
    coin: isNum(c) ? c : undefined,
    btc: isNum(b) ? b : undefined,
    diff: isNum(c) && isNum(b) ? c - b : undefined,
  });
  return [row("24시간", coin.change24h, btc.change24h), row("7일", coin.change7d, btc.change7d), row("30일", coin.change30d, btc.change30d)];
}

function relWord(diff: number): string {
  const d = dirOf(diff, 0.1);
  return d === "up" ? `비트코인보다 ${absPct(diff)}p 높은 성과` : d === "down" ? `비트코인보다 ${absPct(diff)}p 낮은 성과` : "비트코인과 거의 같은 성과";
}

function supplyText(coin: Coin): string | undefined {
  if (!isNum(coin.circulatingSupply) || coin.circulatingSupply <= 0) return undefined;
  const circ = `${fmtNum(coin.circulatingSupply)} ${coin.symbol}`;
  if (isNum(coin.maxSupply) && coin.maxSupply > 0) {
    const pct = Math.min(100, (coin.circulatingSupply / coin.maxSupply) * 100);
    return `유통량은 ${circ}로 최대 공급량 ${fmtNum(coin.maxSupply)} ${coin.symbol}의 ${fmtNum(pct, 1)}%입니다`;
  }
  return `유통량은 ${circ}이며, 최대 공급량은 정해져 있지 않거나 공개된 값이 없습니다`;
}

export function buildCoinContent(input: CoinInput): CoinContent {
  const { coin, crypto } = input;
  const name = coin.nameKo;
  const sym = coin.symbol;
  const g = crypto.global;
  const btc = crypto.coins.find((c) => c.symbol === "BTC" && c.id === "bitcoin") ?? crypto.coins.find((c) => c.symbol === "BTC");
  const isBtc = coin.id === btc?.id;
  const isStable = Boolean(coin.isStable);
  const k = coin.kimchiPct;
  const hasUpbit = isNum(coin.upbitKrw) && isNum(k);
  const priceKrw = hasUpbit ? (coin.upbitKrw as number) : coin.priceKrw;
  const c24 = coin.change24h;
  const c7 = coin.change7d;
  const c30 = coin.change30d;
  const t = turnoverPct(coin);
  const medT = medianTurnoverPct(crypto.coins);
  const mcapKrw = coin.marketCapUsd * crypto.usdkrw;
  const share = g.totalMcapUsd > 0 ? (coin.marketCapUsd / g.totalMcapUsd) * 100 : undefined;
  const relative = isStable ? [] : relativeToBtc(coin, btc);
  const hist = input.krwHistory && input.krwHistory.length >= 30 ? input.krwHistory : null;
  const signal = hist && !isStable ? fixSubject(computeSignal(hist, { periodsPerYear: 365, subject: name }), name) : null;
  const usableSignal = signal && signal.enoughData ? signal : null;
  const krw7 = hist ? changeOverDays(hist, 7) : undefined;
  const hold7dPct = krw7 ?? c7;
  const hold7dBasis = isNum(krw7) ? "업비트 원화 일봉 기준" : "달러 가격 기준 · 환율·김프 변동 제외";
  const athDate = isoToKstDate(coin.athDate);
  const recoverPct = isNum(coin.athUsd) && coin.priceUsd > 0 ? (coin.athUsd / coin.priceUsd - 1) * 100 : undefined;
  const supply = supplyText(coin);
  const r24 = range24hUsd(coin);
  const usdtPrem = usdtPremiumPct(crypto);
  const N = withJosa(name, "은", "는");
  const asOf = fmtKstDate(crypto.status.fetchedAt);
  const priceLine = hasUpbit
    ? `업비트 원화 가격 ${fmtKrw(priceKrw)}, 달러 가격 ${fmtUsd(coin.priceUsd)}`
    : `달러 가격 ${fmtUsd(coin.priceUsd)}, 원/달러 ${fmtNum(crypto.usdkrw, 1)}원을 적용한 환산가 ${fmtKrw(coin.priceKrw)}`;
  const base = { relative, turnoverPct: t, medianTurnoverPct: medT, mcapSharePct: share, priceKrw, priceSource: hasUpbit ? ("upbit" as const) : ("global" as const) };

  /* ── stablecoins: peg and premium instead of trend ── */
  if (isStable) {
    const peg = (coin.priceUsd - 1) * 100;
    const pegWord = Math.abs(peg) < 0.1 ? "1달러에 거의 붙어 있습니다" : peg > 0 ? `1달러보다 ${absPct(peg)} 높습니다` : `1달러보다 ${absPct(peg)} 낮습니다`;
    const prem = hasUpbit ? (k as number) : undefined;
    const summary: [string, string, string] = [
      `${N} 미국 달러에 가치를 맞추도록(페그) 설계된 스테이블코인으로, 현재 달러 가격은 ${fmtUsd(coin.priceUsd)}입니다. ${pegWord}(${fmtPct(peg)}).`,
      isNum(prem)
        ? `업비트 원화 가격은 ${fmtKrw(coin.upbitKrw)}으로, 매매기준율 환산가 ${fmtKrw(coin.priceKrw)}보다 ${fmtPct(prem)} ${prem >= 0 ? "높습니다" : "낮습니다"}. 이 차이가 ${name} 기준 김치프리미엄입니다.`
        : `원/달러 ${fmtNum(crypto.usdkrw, 1)}원을 적용한 환산가는 ${fmtKrw(coin.priceKrw)}입니다. 업비트 원화마켓 시세가 없어 국내 프리미엄은 표시하지 않습니다.`,
      `시가총액은 ${fmtKrwUnit(mcapKrw, 1)}(${fmtUsdUnit(coin.marketCapUsd)})으로 전체 코인 중 ${coin.rank}위입니다. 스테이블코인은 가격이 아니라 페그 유지 여부와 프리미엄을 보는 자산입니다.`,
    ];
    const insights: Insight[] = [
      {
        kind: "why",
        title: `페그 대비 ${fmtPct(peg)} — ${Math.abs(peg) < 0.1 ? "정상 범위" : Math.abs(peg) < 0.5 ? "소폭 이탈" : "이탈 폭 확대"}`,
        body: `${name} 달러 가격은 ${fmtUsd(coin.priceUsd)}로 ${pegWord}.${
          r24 ? ` 최근 24시간 범위는 ${fmtUsd(r24.low)}~${fmtUsd(r24.high)}입니다.` : ""
        } 스테이블코인은 통상 1달러의 ±0.1% 안에서 움직이며, 이탈이 0.5%를 넘어 길게 이어지면 발행사 준비금이나 시장 유동성에 대한 우려가 반영된 것일 수 있습니다.`,
        tone: "flat",
      },
    ];
    if (isNum(prem)) {
      insights.push({
        kind: "driver",
        title: `국내 프리미엄 ${fmtPct(prem)} — 김프를 재는 또 하나의 기준`,
        body: `업비트 ${name} 가격 ${fmtKrw(coin.upbitKrw)}은 매매기준율 환산가보다 ${fmtPct(prem)} ${prem >= 0 ? "높습니다" : "낮습니다"}. 스테이블코인은 달러 가격이 거의 고정돼 있어, 이 프리미엄은 '코인 시장에서 통용되는 원/달러 환율'이 은행 환율과 얼마나 다른지를 보여 줍니다.${
          btc && isNum(btc.kimchiPct) ? ` 같은 시점 비트코인 김프는 ${fmtPct(btc.kimchiPct)}입니다.` : ""
        }`,
        tone: "flat",
      });
    }
    if (isNum(t)) {
      insights.push({
        kind: "watch",
        title: `회전율 ${fmtNum(t, 1)}% — 스테이블코인은 원래 높습니다`,
        body: `24시간 거래대금 ${fmtUsdUnit(coin.volumeUsd)}는 시가총액의 ${fmtNum(t, 1)}%입니다.${
          isNum(medT) ? ` 스테이블코인을 뺀 상위 코인의 중앙값은 ${fmtNum(medT, 1)}%입니다.` : ""
        } 스테이블코인은 다른 코인을 사고파는 결제 수단으로 쓰여 회전율이 높게 나오는 것이 일반적이며, 가격 급변 신호로 해석하지 않습니다.`,
        tone: "flat",
      });
    }
    insights.push({
      kind: "context",
      title: `발행 잔액 ${fmtUsdUnit(coin.marketCapUsd)} · 전체 시총의 ${fmtNum(share ?? 0, 1)}%`,
      body: `스테이블코인의 시가총액은 사실상 발행 잔액입니다. ${name} 발행 잔액 ${fmtUsdUnit(coin.marketCapUsd)}는 전체 암호화폐 시가총액 ${fmtUsdUnit(g.totalMcapUsd)}의 ${fmtNum(share ?? 0, 1)}%에 해당합니다.${supply ? ` ${supply}.` : ""} 발행 잔액이 늘면 코인 시장에 들어와 있는 달러 표시 자금이 늘었다는 뜻으로 읽습니다.`,
      tone: "flat",
    });
    const impacts: Impact[] = [];
    if (isNum(prem)) {
      const cost = kimchiCostKrw(prem, 1_000_000);
      const d = dirOf(prem, 0.3);
      impacts.push({
        audience: `업비트에서 ${name}${josa(name, "을", "를")} 사려는 분`,
        title: d === "up" ? `은행 환율보다 ${absPct(prem)} 비싸게 달러를 사는 셈` : d === "down" ? `은행 환율보다 ${absPct(prem)} 싸게 달러를 사는 셈` : "은행 매매기준율과 거의 같은 값",
        metric: fmtPct(prem),
        body: `100만원어치를 사면 매매기준율 환산가보다 약 ${fmtKrw(Math.abs(Math.round(cost)))}을 ${cost >= 0 ? "더" : "덜"} 냅니다(수수료 제외). 프리미엄이 줄어들면 달러 가격이 그대로여도 원화 평가액이 줄어듭니다.`,
        sentiment: d === "up" ? "negative" : d === "down" ? "positive" : "neutral",
        href: "#calculator",
      });
    }
    impacts.push({
      audience: `${name}${josa(name, "을", "를")} 보유 중이라면`,
      title: "원화 평가액은 환율과 프리미엄이 결정합니다",
      metric: `원/달러 ${fmtNum(crypto.usdkrw, 1)}원`,
      body: `${name} 1개의 달러 가치는 거의 변하지 않으므로, 원화 평가액은 원/달러 환율${isNum(prem) ? `과 국내 프리미엄(${fmtPct(prem)})` : ""}에 따라 움직입니다. 환율이 1% 오르면 원화 평가액도 약 1% 늘고, 내리면 그만큼 줄어듭니다.`,
      sentiment: "neutral",
      href: "/exchange",
    });
    const faq: FaqItem[] = [
      {
        q: `오늘 ${name} 시세는 얼마인가요?`,
        a: `${asOf} 기준 ${name}(${sym})${josa(name, "은", "는")} ${priceLine}입니다. 시세는 약 1분 간격으로 갱신되며 실제 체결가와 다를 수 있습니다.`,
      },
      {
        q: `${N} 왜 정확히 1달러가 아닌가요?`,
        a: `스테이블코인은 발행사의 준비금과 차익거래로 1달러 부근을 유지하지만, 거래소에서 수요와 공급에 따라 소폭 오르내립니다. 현재 ${name} 달러 가격은 ${fmtUsd(coin.priceUsd)}로 페그 대비 ${fmtPct(peg)}입니다.`,
      },
      {
        q: `${name} 프리미엄(김프)이란 무엇인가요?`,
        a: `업비트 원화 가격이 '달러 가격 × 은행 매매기준율'보다 얼마나 높은지를 뜻합니다.${
          isNum(prem) ? ` 현재 업비트 ${fmtKrw(coin.upbitKrw)}, 환산가 ${fmtKrw(coin.priceKrw)}으로 프리미엄은 ${fmtPct(prem)}입니다.` : " 지금은 업비트 원화 시세가 없어 계산하지 못했습니다."
        }${isNum(usdtPrem) && sym !== "USDT" ? ` 참고로 테더(USDT) 프리미엄은 ${fmtPct(usdtPrem)}입니다.` : ""} 스테이블코인 프리미엄은 시장 전체 김프를 가늠하는 지표로도 쓰입니다.`,
      },
      {
        q: `${name} 시가총액과 순위는 어떻게 되나요?`,
        a: `${name} 시가총액은 ${fmtKrwUnit(mcapKrw, 1)}(${fmtUsdUnit(coin.marketCapUsd)})으로 전체 코인 중 ${coin.rank}위입니다. 스테이블코인의 시가총액은 발행 잔액과 같은 의미입니다.`,
      },
      { q: "코인 세금(가상자산 과세)은 언제부터인가요?", a: CRYPTO_TAX_NOTE },
    ];
    const overview = [
      `${N} 가격 상승을 기대하는 코인이 아니라 1달러에 가치를 맞추도록 설계된 스테이블코인입니다. ${asOf} 기준 ${priceLine}입니다.`,
      `시가총액(발행 잔액)은 ${fmtKrwUnit(mcapKrw, 1)}으로 ${coin.rank}위이며${isNum(share) ? ` 전체 암호화폐 시가총액의 ${fmtNum(share, 1)}%를 차지합니다` : ""}.${isNum(t) ? ` 24시간 거래대금은 ${fmtKrwUnit(coin.volumeUsd * crypto.usdkrw, 1)}(시총 대비 ${fmtNum(t, 1)}%)입니다.` : ""}`,
      "이 페이지는 스테이블코인의 특성에 맞춰 추세 진단 대신 페그 이탈 폭과 국내 프리미엄을 보여 줍니다.",
    ];
    return { summary, insights, impacts, faq, isStable: true, overview, signal: null, pegDeviationPct: peg, hold7dPct: undefined, ...base };
  }

  /* ── regular coins ── */
  const rel24 = relative.find((r) => r.label === "24시간");
  const rel30 = relative.find((r) => r.label === "30일");
  const rel7 = relative.find((r) => r.label === "7일");
  const d24 = rel24?.diff;
  const d30 = rel30?.diff;

  const s1 = `${N} ${hasUpbit ? `업비트에서 ${fmtKrw(priceKrw)}` : `달러 기준 ${fmtUsd(coin.priceUsd)}(환산 ${fmtKrw(coin.priceKrw)})`}에 거래되고 있으며${isNum(c24) ? `, 달러 가격은 24시간 동안 ${movedEnd(c24)}` : " 24시간 등락률은 집계되지 않았습니다"}.`;
  const flowBits: string[] = [];
  if (isNum(c7)) flowBits.push(`최근 7일 ${fmtPct(c7)}`);
  if (isNum(c30)) flowBits.push(`30일 ${fmtPct(c30)}`);
  const s2 = `${flowBits.length ? `${flowBits.join(", ")}로, ` : ""}${flowPhrase(c24, c7)}.${
    !isBtc && isNum(d30) ? ` 30일 기준으로는 ${relWord(d30)}입니다.` : isBtc ? ` 전체 코인 시가총액은 24시간 동안 ${fmtPct(g.mcapChange24h)} 변했습니다.` : ""
  }`;
  const s3 = hasUpbit
    ? `업비트 가격은 ${kimchiPhrase(k as number)}. 시가총액은 ${fmtKrwUnit(mcapKrw, 1)}으로 ${coin.rank}위입니다.`
    : `업비트 원화마켓 시세가 없어 달러 가격에 원/달러 ${fmtNum(crypto.usdkrw, 1)}원을 곱한 환산가를 표시합니다. 시가총액은 ${fmtKrwUnit(mcapKrw, 1)}으로 ${coin.rank}위입니다.`;

  const insights: Insight[] = [];
  if (isNum(c24)) {
    if (isBtc) {
      const diff = c24 - g.mcapChange24h;
      insights.push({
        kind: "why",
        title: `24시간 ${fmtPct(c24)} — 전체 시총은 ${fmtPct(g.mcapChange24h)}`,
        body: `비트코인은 24시간 동안 ${movedAnd(c24)}, 전체 암호화폐 시가총액은 ${fmtPct(g.mcapChange24h)} 변했습니다(차이 ${fmtPct(diff)}p). 김치프리미엄 분해, 공포탐욕지수, 반감기 등 더 자세한 내용은 비트코인 시세 페이지에 있습니다.`,
        tone: toneOf(c24),
      });
    } else if (isNum(d24)) {
      const sameDir = dirOf(c24) === dirOf(rel24?.btc);
      insights.push({
        kind: "why",
        title: `24시간 ${fmtPct(c24)} — 비트코인은 ${fmtPct(rel24?.btc)}`,
        body: `${name} 달러 가격은 24시간 동안 ${movedAnd(c24)}, 같은 기간 비트코인은 ${fmtPct(rel24?.btc)}였습니다. ${
          dirOf(c24) === "flat" ? "가격이 거의 움직이지 않았고" : sameDir ? "비트코인과 같은 방향으로 움직였고" : "비트코인과 다른 방향으로 움직였고"
        }, ${relWord(d24)}입니다. 방향이 같으면 시장 전체 흐름의 영향이, 다르면 종목 고유 요인의 영향이 상대적으로 컸다고 볼 수 있습니다.`,
        tone: toneOf(c24),
      });
    } else {
      insights.push({
        kind: "why",
        title: `24시간 ${fmtPct(c24)}`,
        body: `${name} 달러 가격은 24시간 동안 ${movedEnd(c24)}. 전체 암호화폐 시가총액은 같은 기간 ${fmtPct(g.mcapChange24h)} 변했습니다.`,
        tone: toneOf(c24),
      });
    }
  }
  if (!isBtc && relative.some((r) => isNum(r.diff))) {
    const bits = relative.filter((r) => isNum(r.diff)).map((r) => `${r.label} ${fmtPct(r.coin)}(비트코인 ${fmtPct(r.btc)}, 차이 ${fmtPct(r.diff)}p)`);
    const ref = rel30 && isNum(rel30.diff) ? rel30 : rel7 && isNum(rel7.diff) ? rel7 : rel24;
    insights.push({
      kind: "driver",
      title: ref && isNum(ref.diff) ? `${ref.label} 기준 ${relWord(ref.diff)}` : "비트코인 대비 성과",
      body: `${bits.join(", ")}. 알트코인은 대체로 비트코인과 같은 방향으로 움직이되 폭이 더 큰 경향이 있어, 비트코인과의 차이를 보면 이 코인만의 강약을 가늠할 수 있습니다. 과거의 상대 성과가 앞으로도 이어진다는 뜻은 아닙니다.`,
      tone: ref && isNum(ref.diff) ? toneOf(ref.diff, 0.1) : "flat",
    });
  }
  if (isNum(t)) {
    const ratio = isNum(medT) && medT > 0 ? t / medT : undefined;
    insights.push({
      kind: "watch",
      title: `회전율 ${fmtNum(t, 1)}% — ${turnoverLevel(t)}`,
      body: `24시간 거래대금 ${fmtKrwUnit(coin.volumeUsd * crypto.usdkrw, 1)}(${fmtUsdUnit(coin.volumeUsd)})은 시가총액의 ${fmtNum(t, 1)}%입니다.${
        isNum(ratio) && isNum(medT) ? ` 상위 코인 중앙값 ${fmtNum(medT, 1)}%의 ${fmtNum(ratio, 1)}배입니다.` : ""
      } ${
        t >= 10
          ? "회전율이 높다는 것은 하루 사이 시가총액의 상당 부분이 손바뀜됐다는 뜻으로, 단기 매매가 몰려 가격 변동이 커지기 쉬운 상태입니다."
          : t >= 3
            ? "거래가 평소 수준으로 이뤄지고 있는 상태로, 회전율이 급격히 뛰면 변동성이 커지는 신호로 봅니다."
            : "거래가 한산한 상태로, 유동성이 얕으면 큰 주문 하나에도 가격이 크게 움직일 수 있습니다."
      }${hasUpbit && isNum(coin.upbitVolumeKrw24h) ? ` 업비트 원화마켓 거래대금은 ${fmtKrwUnit(coin.upbitVolumeKrw24h, 1)}입니다.` : ""}`,
      tone: "flat",
    });
  }
  if (coin.upbitWarning) {
    insights.push({
      kind: "watch",
      title: "업비트 유의종목으로 지정돼 있습니다",
      body: `${N} 현재 업비트에서 유의 종목(투자 유의)으로 표시돼 있습니다. 유의 종목은 거래 지원 종료 심사 대상이 될 수 있고 입출금이 제한될 수 있어, 거래 전 업비트 공지사항에서 지정 사유와 일정을 확인해야 합니다.`,
      tone: "down",
    });
  }
  if (hasUpbit && !isBtc) {
    const kk = k as number;
    const bk = btc?.kimchiPct;
    insights.push({
      kind: "watch",
      title: `김치프리미엄 ${fmtPct(kk)}${isNum(bk) ? ` — 비트코인 김프 ${fmtPct(bk)}` : ""}`,
      body: `업비트 ${name} 가격 ${fmtKrw(coin.upbitKrw)}은 ${kimchiPhrase(kk, `해외 환산가 ${fmtKrw(coin.priceKrw)}`)}.${
        isNum(bk)
          ? ` 비트코인 김프 ${fmtPct(bk)}와의 차이는 ${fmtPct(kk - bk)}p입니다. ${Math.abs(kk - bk) >= 1 ? "차이가 1%p 이상이면 이 코인에 국한된 국내 수급이나 입출금 상황이 반영됐을 가능성이 있습니다." : "시장 전체 김프와 비슷한 수준입니다."}`
          : ""
      }`,
      tone: "flat",
    });
  } else if (hasUpbit && isBtc) {
    insights.push({
      kind: "watch",
      title: `김치프리미엄 ${fmtPct(k as number)}`,
      body: `업비트 비트코인 가격 ${fmtKrw(coin.upbitKrw)}은 ${kimchiPhrase(k as number, `해외 환산가 ${fmtKrw(coin.priceKrw)}`)}.${isNum(usdtPrem) ? ` 테더(USDT) 가격으로 잰 프리미엄은 ${fmtPct(usdtPrem)}입니다.` : ""}`,
      tone: "flat",
    });
  }
  if (usableSignal) {
    insights.push({
      kind: "watch",
      title: `추세 진단: ${usableSignal.label} (점수 ${usableSignal.score > 0 ? "+" : ""}${usableSignal.score})`,
      body: `${usableSignal.summary}${isNum(usableSignal.stats.volAnnual) ? ` 최근 60일 기준 연환산 변동성은 ${fmtNum(usableSignal.stats.volAnnual, 0)}%로 하루 약 ±${fmtNum(usableSignal.stats.volAnnual / Math.sqrt(365), 1)}% 움직이는 수준입니다.` : ""} 업비트 원화 일봉 ${hist?.length ?? 0}일을 기계적으로 요약한 진단이며 예측이 아닙니다.`,
      tone: usableSignal.tone,
    });
  }
  if (isNum(coin.athUsd) && isNum(coin.athChangePct)) {
    insights.push({
      kind: "context",
      title: `역대 최고가 ${fmtUsd(coin.athUsd)} 대비 ${fmtPct(coin.athChangePct)}`,
      body: `${name}의 달러 기준 역대 최고가는 ${fmtUsd(coin.athUsd)}${athDate ? `(${athDate})` : ""}이며 현재가는 그보다 ${fmtPct(coin.athChangePct)} 수준입니다.${
        isNum(recoverPct) && recoverPct > 0.5 ? ` 최고가를 회복하려면 현재가에서 ${fmtPct(recoverPct)} 올라야 합니다.` : " 현재가가 최고가 부근입니다."
      }${isNum(coin.change1y) ? ` 1년 전과 비교하면 ${fmtPct(coin.change1y)}입니다.` : ""}`,
      tone: "flat",
    });
  }
  insights.push({
    kind: "context",
    title: `시가총액 ${coin.rank}위 · ${fmtKrwUnit(mcapKrw, 1)}`,
    body: `${name} 시가총액은 ${fmtKrwUnit(mcapKrw, 1)}(${fmtUsdUnit(coin.marketCapUsd)})${isNum(share) ? `로 전체 암호화폐 시가총액의 ${fmtNum(share, share < 1 ? 2 : 1)}%` : ""}입니다.${supply ? ` ${supply}.` : ""}${
      isNum(coin.maxSupply) && isNum(coin.circulatingSupply) && coin.maxSupply > coin.circulatingSupply * 1.05
        ? " 아직 풀리지 않은 물량이 남아 있어, 유통량이 늘어나는 일정은 가격에 부담 요인이 될 수 있습니다."
        : ""
    }`,
    tone: "flat",
  });

  /* impacts */
  const impacts: Impact[] = [];
  if (hasUpbit) {
    const kk = k as number;
    const cost = kimchiCostKrw(kk, 1_000_000);
    const d = dirOf(kk, 0.5);
    impacts.push({
      audience: `업비트에서 ${name}${josa(name, "을", "를")} 사려는 분`,
      title: d === "up" ? `해외 시세보다 ${absPct(kk)} 비싸게 삽니다` : d === "down" ? `해외 시세보다 ${absPct(kk)} 싸게 삽니다` : "해외 시세와 거의 같은 값에 삽니다",
      metric: `김프 ${fmtPct(kk)}`,
      body: `100만원어치를 사면 해외 환산가 기준보다 약 ${fmtKrw(Math.abs(Math.round(cost)))}을 ${cost >= 0 ? "더" : "덜"} 내는 셈입니다(수수료 제외). 김프는 수시로 변하며, 0%로 좁혀지면 달러 가격이 같아도 원화 평가액이 그만큼 달라집니다.`,
      sentiment: d === "up" ? "negative" : d === "down" ? "positive" : "neutral",
      href: "#calculator",
    });
  } else {
    impacts.push({
      audience: `${name} 원화 가격을 확인하려는 분`,
      title: "업비트 원화마켓 시세가 없어 환산가를 표시합니다",
      metric: fmtKrw(coin.priceKrw),
      body: `표시된 원화 가격은 달러 가격 ${fmtUsd(coin.priceUsd)}에 원/달러 ${fmtNum(crypto.usdkrw, 1)}원을 곱한 값입니다. 국내 거래소에 상장돼 있더라도 실제 체결가는 김치프리미엄만큼 다를 수 있습니다.`,
      sentiment: "neutral",
      href: "/exchange",
    });
  }
  if (isNum(hold7dPct)) {
    const now = 1_000_000 * (1 + hold7dPct / 100);
    impacts.push({
      audience: `${name} 100만원어치를 보유 중이라면`,
      title: `7일 전 100만원이 지금 약 ${manwon1(now)}`,
      metric: signedKrwUnit(now - 1_000_000),
      body: `최근 7일 등락률(${fmtPct(hold7dPct)})을 적용한 값입니다(${hold7dBasis}).${isNum(c30) ? ` 30일 등락률은 ${fmtPct(c30)}입니다.` : ""} 내 평균 매수가 기준 손익은 수익률 계산기에서 확인할 수 있습니다.`,
      sentiment: sentimentOf(hold7dPct),
      href: "#return-calculator",
    });
  }
  if (!isBtc && isNum(d30)) {
    impacts.push({
      audience: "비트코인과 나눠 담았다면",
      title: `30일간 ${relWord(d30)}`,
      metric: `${fmtPct(d30)}p`,
      body: `최근 30일 ${name} ${fmtPct(rel30?.coin)}, 비트코인 ${fmtPct(rel30?.btc)}입니다. 같은 금액을 넣었다면 ${name} 쪽이 ${dirOf(d30, 0.1) === "up" ? "더 나은" : dirOf(d30, 0.1) === "down" ? "더 부진한" : "비슷한"} 결과였습니다. 상대 성과는 기간에 따라 자주 뒤바뀝니다.`,
      sentiment: sentimentOf(d30, 0.1),
      href: "/bitcoin",
    });
  }
  if (isNum(coin.athChangePct)) {
    impacts.push({
      audience: "장기 보유자라면",
      title: `역대 최고가 대비 ${fmtPct(coin.athChangePct)}${isNum(coin.change1y) ? ` · 1년 ${fmtPct(coin.change1y)}` : ""}`,
      metric: fmtPct(coin.athChangePct),
      body: `${isNum(coin.athUsd) ? `최고가 ${fmtUsd(coin.athUsd)}${athDate ? `(${athDate})` : ""}에 샀다면 현재 평가손익은 달러 기준 ${fmtPct(coin.athChangePct)}입니다. ` : ""}${
        isNum(coin.change1y) ? `1년 전에 샀다면 ${fmtPct(coin.change1y)}입니다. ` : ""
      }과거 수익률은 앞으로의 수익을 보장하지 않습니다.`,
      sentiment: isNum(coin.change1y) ? sentimentOf(coin.change1y, 1) : "neutral",
    });
  }

  /* FAQ */
  const retBits = [isNum(c24) ? `24시간 ${fmtPct(c24)}` : "", isNum(c7) ? `7일 ${fmtPct(c7)}` : "", isNum(c30) ? `30일 ${fmtPct(c30)}` : "", isNum(coin.change1y) ? `1년 ${fmtPct(coin.change1y)}` : ""].filter(Boolean);
  const faq: FaqItem[] = [
    {
      q: `오늘 ${name} 시세는 얼마인가요?`,
      a: `${asOf} 기준 ${name}(${sym})${josa(name, "은", "는")} ${priceLine}${isNum(c24) ? `이며 24시간 등락률은 ${fmtPct(c24)}` : ""}입니다. 시세는 약 1분 간격으로 갱신되며 실제 체결가와 다를 수 있습니다.`,
    },
    hasUpbit
      ? {
          q: `${name} 김치프리미엄은 얼마인가요?`,
          a: `현재 ${name} 김프는 ${fmtPct(k as number)}입니다. 업비트 가격 ${fmtKrw(coin.upbitKrw)}을 해외 환산가 ${fmtKrw(coin.priceKrw)}(달러 가격 × 원/달러 ${fmtNum(crypto.usdkrw, 1)}원)과 비교한 값입니다.${
            !isBtc && btc && isNum(btc.kimchiPct) ? ` 같은 시점 비트코인 김프는 ${fmtPct(btc.kimchiPct)}입니다.` : ""
          }`,
        }
      : {
          q: `${name} 원화 가격은 어떻게 계산하나요?`,
          a: `업비트 원화마켓 시세를 확인하지 못한 코인은 달러 가격에 원/달러 환율을 곱해 보여 줍니다. 현재 ${fmtUsd(coin.priceUsd)} × ${fmtNum(crypto.usdkrw, 1)}원 = ${fmtKrw(coin.priceKrw)}입니다. 국내 거래소 체결가와는 차이가 날 수 있습니다.`,
        },
    {
      q: `${name} 전망은 어떤가요?`,
      a: `이 페이지는 가격을 예측하지 않고 현재 추세를 진단합니다. ${
        usableSignal
          ? `업비트 원화 일봉 기준 추세 점수는 ${usableSignal.score > 0 ? "+" : ""}${usableSignal.score}(${usableSignal.label})입니다. `
          : "추세 점수를 계산할 만큼의 원화 일봉 이력이 없어 등락률만 제시합니다. "
      }${retBits.length ? `등락률은 ${retBits.join(", ")}입니다. ` : ""}추세 진단은 과거 가격을 기계적으로 요약한 것으로, 앞으로의 가격을 보장하지 않으며 투자 권유가 아닙니다.`,
    },
  ];
  if (isNum(coin.athUsd) && isNum(coin.athChangePct)) {
    faq.push({
      q: `${name} 역대 최고가는 얼마인가요?`,
      a: `달러 기준 역대 최고가는 ${fmtUsd(coin.athUsd)}${athDate ? `(${athDate})` : ""}입니다. 현재가 ${fmtUsd(coin.priceUsd)}는 최고가 대비 ${fmtPct(coin.athChangePct)} 수준입니다.`,
    });
  }
  faq.push({
    q: `${name} 시가총액과 순위는 어떻게 되나요?`,
    a: `${name} 시가총액은 ${fmtKrwUnit(mcapKrw, 1)}(${fmtUsdUnit(coin.marketCapUsd)})으로 전체 코인 중 ${coin.rank}위입니다.${supply ? ` ${supply}.` : ""}${isNum(t) ? ` 24시간 거래대금은 시가총액의 ${fmtNum(t, 1)}%입니다.` : ""}`,
  });
  faq.push({ q: "코인 세금(가상자산 과세)은 언제부터인가요?", a: CRYPTO_TAX_NOTE });

  /* overview paragraphs */
  const overview: string[] = [
    `${asOf} 기준 ${name}(${sym})의 ${priceLine}입니다.${isNum(c24) ? ` 달러 가격은 24시간 동안 ${movedEnd(c24)}.` : ""}${
      r24 ? ` 24시간 고가는 ${fmtUsd(r24.high)}, 저가는 ${fmtUsd(r24.low)}로 고저 폭은 ${absPct((r24.high / r24.low - 1) * 100)}입니다.` : ""
    }`,
    `시가총액은 ${fmtKrwUnit(mcapKrw, 1)}으로 전체 코인 중 ${coin.rank}위${isNum(share) ? `(비중 ${fmtNum(share, share < 1 ? 2 : 1)}%)` : ""}이고, 24시간 거래대금은 ${fmtKrwUnit(coin.volumeUsd * crypto.usdkrw, 1)}${isNum(t) ? `으로 시가총액의 ${fmtNum(t, 1)}%(${turnoverLevel(t)})` : ""}입니다.${supply ? ` ${supply}.` : ""}`,
  ];
  if (!isBtc && relative.some((r) => isNum(r.diff))) {
    overview.push(
      `비트코인과 비교하면 ${relative
        .filter((r) => isNum(r.diff))
        .map((r) => `${r.label} ${fmtPct(r.diff)}p`)
        .join(", ")} 차이입니다(플러스면 ${name} 쪽이 더 강했다는 뜻).${hasUpbit ? ` 업비트 가격은 ${kimchiPhrase(k as number)}.` : ""}`,
    );
  } else if (hasUpbit) {
    overview.push(`업비트 가격은 ${kimchiPhrase(k as number)}.`);
  }
  if (usableSignal) overview.push(usableSignal.summary);

  return {
    summary: [s1, s2, s3],
    insights,
    impacts,
    faq,
    isStable: false,
    overview,
    signal,
    hold7dPct: isNum(hold7dPct) ? hold7dPct : undefined,
    ...base,
  };
}
