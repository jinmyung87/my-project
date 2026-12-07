/**
 * /trending content builder — pure functions of TrendingData.
 *
 * Compliance (리서치 03, 8-0 규칙 2): this page shows DATA ONLY. Every "왜 핫한가" reason is a number that is
 * already in the data (등락률, 거래대금, 순위, 52주 위치, 거래소 유의종목 지정). No news, no rumours, no guesses about
 * who is buying, and no wording that reads as a solicitation. `BANNED_PHRASES` is enforced by the unit tests.
 */
import { fmtKoUnit, fmtKrw, fmtKrwUnit, fmtNum, fmtPct, isNum, toneOf } from "../../format";
import type { Coin, FearGreed, StockQuote, TrendingCoin, TrendingData, UpbitTicker } from "../../types";
import type { FaqItem, Impact, Insight, PageContent } from "../contracts";

/** Minimum 24h KRW volume for the Upbit gainers/losers lists (applied in the data layer). */
export const UPBIT_MIN_VOLUME_KRW = 1e9;

/** Wording that must never appear in generated text on /trending. */
export const BANNED_PHRASES = ["호재", "악재", "작전", "세력", "지금 사야", "놓치면", "추천 종목", "매수 추천", "대박", "급등 예상", "오를 것"];

const SEP = " · ";

/** "12.3%" / "0.03%" / "0.01% 미만" — small ratios keep two decimals instead of collapsing to "0.0%". */
export function fmtSharePct(pct: number): string {
  if (!isNum(pct) || pct < 0) return "-";
  if (pct >= 0.1 || pct === 0) return `${fmtNum(pct, 1)}%`;
  return pct < 0.005 ? "0.01% 미만" : `${fmtNum(pct, 2)}%`;
}

/** Share volume: "2.6억주" / "4,189만주" / "8,150주" (억 keeps one decimal — fmtKoUnit rounds 억 to integers). */
export function fmtShares(n: number): string {
  if (!isNum(n) || n < 0) return "-";
  return n >= 1e8 ? `${fmtNum(n / 1e8, 1)}억주` : `${fmtKoUnit(n)}주`;
}

export interface UpbitReasonCtx {
  /** 1-based rank by 24h KRW volume among all Upbit KRW markets (shown when ≤ 15) */
  volumeRank?: number;
  /** global market cap converted to KRW, when the coin is in the top-100 list */
  mcapKrw?: number;
}

/** "52주 최고가 부근" / "52주 최저가 부근" / "52주 고점 대비 -43.2%" */
export function rangeTag(price: number, high52?: number, low52?: number): string | undefined {
  if (!isNum(price) || price <= 0) return undefined;
  if (isNum(high52) && high52 > 0 && price >= high52 * 0.97) return "52주 최고가 부근";
  if (isNum(low52) && low52 > 0 && price <= low52 * 1.03) return "52주 최저가 부근";
  if (isNum(high52) && high52 > 0) return `52주 고점 대비 ${fmtPct((price / high52 - 1) * 100, 1)}`;
  return undefined;
}

/** e.g. "전일 대비 +26.70% · 거래대금 379억원 · 업비트 거래대금 3위 · 시총 대비 거래대금 12.3% · 업비트 유의종목" */
export function upbitReason(t: UpbitTicker, ctx: UpbitReasonCtx = {}): string {
  const parts: string[] = [`전일 대비 ${fmtPct(t.changePct)}`, `거래대금 ${fmtKrwUnit(t.volumeKrw24h)}`];
  if (isNum(ctx.volumeRank) && ctx.volumeRank >= 1 && ctx.volumeRank <= 15) parts.push(`업비트 거래대금 ${ctx.volumeRank}위`);
  if (isNum(ctx.mcapKrw) && ctx.mcapKrw > 0) parts.push(`시총 대비 거래대금 ${fmtSharePct((t.volumeKrw24h / ctx.mcapKrw) * 100)}`);
  const r = rangeTag(t.price, t.high52, t.low52);
  if (r) parts.push(r);
  if (t.warning) parts.push("업비트 유의종목");
  return parts.join(SEP);
}

/** e.g. "검색 순위 1위 · 24시간 +5.11% · 시총 136위" */
export function trendingCoinReason(c: TrendingCoin, index: number): string {
  const parts: string[] = [`검색 순위 ${index + 1}위`];
  if (isNum(c.change24h)) parts.push(`24시간 ${fmtPct(c.change24h)}`);
  if (isNum(c.rank)) parts.push(`시총 ${c.rank}위`);
  return parts.join(SEP);
}

/** e.g. "하루 +23.89% · 시총 4.7조원 · 거래량 231만주 · 52주 최고가 부근" (KR: "추정 시총 …" + 업종) */
export function stockReason(s: StockQuote): string {
  const parts: string[] = [`하루 ${fmtPct(s.changePct)}`];
  if (isNum(s.marketCapKrw) && s.marketCapKrw > 0) parts.push(`${s.mcapEstimated ? "추정 시총" : "시총"} ${fmtKrwUnit(s.marketCapKrw)}`);
  if (isNum(s.volume) && s.volume > 0) parts.push(`거래량 ${fmtShares(s.volume)}`);
  const r = rangeTag(s.price, s.high52, s.low52);
  if (r) parts.push(r);
  if (s.market === "KR" && s.sector) parts.push(`업종 ${s.sector}`);
  return parts.join(SEP);
}

export interface FearGreedContext {
  value: number;
  labelKo: string;
  /** value 7 days earlier, when the history covers it */
  weekAgo?: number;
  text: string;
}

/** Descriptive context for the crypto Fear & Greed index (no directional call). */
export function fearGreedContext(fg: FearGreed | null | undefined): FearGreedContext | null {
  if (!fg || !isNum(fg.value)) return null;
  const hist = fg.history ?? [];
  let weekAgo: number | undefined;
  if (hist.length >= 2) {
    const end = hist[hist.length - 1];
    const target = end[0] - 7 * 86400;
    for (const p of hist) {
      if (p[0] <= target) weekAgo = p[1];
      else break;
    }
  }
  const parts = [`코인 공포·탐욕 지수는 현재 ${fg.value}, '${fg.labelKo}' 구간입니다(0 = 극단적 공포, 100 = 극단적 탐욕).`];
  if (isNum(weekAgo)) {
    const d = fg.value - weekAgo;
    parts.push(d === 0 ? `7일 전(${weekAgo})과 같습니다.` : `7일 전(${weekAgo})보다 ${Math.abs(d)}포인트 ${d > 0 ? "높아졌습니다" : "낮아졌습니다"}.`);
  }
  if (hist.length >= 20) {
    const vals = hist.slice(-30).map((p) => p[1]);
    parts.push(`최근 30일 범위는 ${Math.min(...vals, fg.value)}~${Math.max(...vals, fg.value)}입니다.`);
  }
  parts.push("이 지수는 변동성·거래량·시장 점유율 등으로 만든 심리 지표로, 가격 방향을 알려 주지는 않습니다.");
  return { value: fg.value, labelKo: fg.labelKo, weekAgo, text: parts.join(" ") };
}

function avg(xs: number[]): number | undefined {
  return xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : undefined;
}

function median(xs: number[]): number | undefined {
  if (!xs.length) return undefined;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

const coinName = (t: UpbitTicker) => `${t.nameKo}(${t.symbol})`;
const stockName = (s: StockQuote) => (s.market === "US" && s.name !== s.symbol ? `${s.name}(${s.symbol})` : s.name);

export interface TrendingExtra {
  /** top-100 coins (for market-cap based reasons); optional */
  coins?: Coin[] | null;
}

/** symbol → global market cap in KRW, for `upbitReason`'s turnover tag. */
export function mcapKrwBySymbol(coins: Coin[] | null | undefined): Map<string, number> {
  const m = new Map<string, number>();
  for (const c of coins ?? []) {
    if (c.priceUsd > 0 && c.marketCapUsd > 0 && c.priceKrw > 0) m.set(c.symbol, (c.marketCapUsd / c.priceUsd) * c.priceKrw);
  }
  return m;
}

const FALLBACK_SUMMARY: [string, string, string] = [
  "급등·거래대금 순위 데이터를 지금 불러오지 못했습니다. 잠시 뒤 다시 확인해 주세요.",
  "코인과 주식 순위는 데이터가 복구되면 자동으로 다시 표시됩니다.",
  "순위는 시세 데이터를 정렬한 결과이며 매수·매도 권유가 아닙니다.",
];

export function buildTrendingContent(data: TrendingData | null | undefined, extra: TrendingExtra = {}): PageContent {
  const vol = data?.upbitTopVolume ?? [];
  const gain = data?.upbitGainers ?? [];
  const lose = data?.upbitLosers ?? [];
  const usG = data?.usGainers ?? [];
  const usL = data?.usLosers ?? [];
  const usA = data?.usActives ?? [];
  const krM = data?.krMovers ?? [];
  const search = data?.cryptoTrending ?? [];
  const fg = fearGreedContext(data?.fearGreed);
  const mcaps = mcapKrwBySymbol(extra.coins);

  const gainAvg = avg(gain.map((t) => t.changePct));
  const loseAvg = avg(lose.map((t) => t.changePct));
  const volSum = vol.reduce((s, t) => s + t.volumeKrw24h, 0);
  const volUp = vol.filter((t) => toneOf(t.changePct) === "up").length;
  const volDown = vol.filter((t) => toneOf(t.changePct) === "down").length;
  const warned = new Map<string, UpbitTicker>();
  for (const t of [...vol, ...gain, ...lose]) if (t.warning) warned.set(t.market, t);

  /* ── summary ── */
  let summary: [string, string, string] = FALLBACK_SUMMARY;
  if (data && (vol.length || gain.length || usG.length || krM.length)) {
    const l1: string[] = [];
    if (vol[0]) l1.push(`업비트 24시간 거래대금 1위는 ${coinName(vol[0])}, 거래대금 ${fmtKrwUnit(vol[0].volumeKrw24h)}(전일 대비 ${fmtPct(vol[0].changePct)})입니다.`);
    if (gain[0]) l1.push(`거래대금 10억원 이상 종목 중 등락률 1위는 ${coinName(gain[0])} ${fmtPct(gain[0].changePct)}입니다.`);
    const l2: string[] = [];
    if (usG[0]) l2.push(`미국 증시 등락률 상위 1위는 ${stockName(usG[0])} ${fmtPct(usG[0].changePct)}${usL[0] ? `, 하위 1위는 ${stockName(usL[0])} ${fmtPct(usL[0].changePct)}` : ""}입니다.`);
    if (krM[0]) l2.push(`국내 대형주 중 변동 폭이 가장 큰 종목은 ${krM[0].name} ${fmtPct(krM[0].changePct)}입니다.`);
    const l3: string[] = [];
    if (isNum(gainAvg) && isNum(loseAvg)) l3.push(`업비트 등락률 상위 ${gain.length}개 평균은 ${fmtPct(gainAvg)}, 하위 ${lose.length}개 평균은 ${fmtPct(loseAvg)}로 같은 날에도 양쪽 폭이 큽니다.`);
    if (fg) l3.push(`공포·탐욕 지수는 ${fg.value}(${fg.labelKo})입니다.`);
    l3.push("순위는 데이터를 정렬한 결과이며 매수·매도 권유가 아닙니다.");
    summary = [l1.join(" ") || "코인 순위 데이터는 지금 불러오지 못했습니다.", l2.join(" ") || "주식 순위 데이터는 지금 불러오지 못했습니다.", l3.join(" ")];
  }

  /* ── insights ── */
  const insights: Insight[] = [];
  if (vol.length >= 3 && volSum > 0) {
    const s1 = (vol[0].volumeKrw24h / volSum) * 100;
    const s3 = ((vol[0].volumeKrw24h + vol[1].volumeKrw24h + vol[2].volumeKrw24h) / volSum) * 100;
    insights.push({
      kind: "why",
      title: `거래대금 상위 ${vol.length}개 중 1위가 ${fmtNum(s1, 1)}%`,
      body: `업비트 원화마켓 거래대금 상위 ${vol.length}개의 24시간 합계는 ${fmtKrwUnit(volSum)}입니다. 이 가운데 1위 ${coinName(vol[0])}의 비중이 ${fmtNum(s1, 1)}%, 상위 3개(${vol.slice(0, 3).map((t) => t.nameKo).join(", ")})의 비중이 ${fmtNum(s3, 1)}%입니다. 상위 ${vol.length}개 중 ${volUp}개가 전일보다 올랐고 ${volDown}개가 내렸습니다.`,
      tone: volUp > volDown ? "up" : volDown > volUp ? "down" : "flat",
    });
  }
  if (gain.length && lose.length && isNum(gainAvg) && isNum(loseAvg)) {
    insights.push({
      kind: "watch",
      title: `하루 등락 폭: 상위 평균 ${fmtPct(gainAvg)}, 하위 평균 ${fmtPct(loseAvg)}`,
      body: `거래대금 10억원 이상 업비트 종목 중 등락률 1위는 ${coinName(gain[0])} ${fmtPct(gain[0].changePct)}, 최하위는 ${coinName(lose[0])} ${fmtPct(lose[0].changePct)}입니다. 상위 ${gain.length}개 평균은 ${fmtPct(gainAvg)}, 하위 ${lose.length}개 평균은 ${fmtPct(loseAvg)}입니다. 등락률은 업비트 전일 종가(오전 9시 기준) 대비 수치이며, 하루 사이 이만큼 움직인 종목은 반대 방향으로도 비슷한 폭으로 움직일 수 있습니다.`,
      tone: "flat",
    });
  }
  if (warned.size > 0) {
    const names = Array.from(warned.values()).map(coinName);
    insights.push({
      kind: "watch",
      title: `순위 안 업비트 유의종목 ${warned.size}개`,
      body: `이 페이지의 업비트 순위(거래대금·등락률 상위·하위)에 거래소가 유의종목으로 지정한 종목이 ${warned.size}개 있습니다: ${names.join(", ")}. 유의종목은 거래소가 투자자 주의가 필요하다고 판단해 표시한 종목으로, 지정 사유와 거래지원 종료 여부는 거래소 공지에서 확인해야 합니다.`,
      tone: "flat",
    });
  }
  if (fg) {
    insights.push({ kind: "context", title: `공포·탐욕 지수 ${fg.value} — ${fg.labelKo}`, body: fg.text, tone: "flat" });
  }
  if (usG.length && usL.length) {
    const gAvg = avg(usG.map((s) => s.changePct)) as number;
    const lAvg = avg(usL.map((s) => s.changePct)) as number;
    const gCap = median(usG.map((s) => s.marketCapKrw).filter(isNum));
    const body = [`미국 증시 등락률 상위 ${usG.length}개의 평균은 ${fmtPct(gAvg)}, 하위 ${usL.length}개의 평균은 ${fmtPct(lAvg)}입니다.`];
    if (isNum(gCap)) body.push(`상위 종목들의 시가총액 중앙값은 ${fmtKrwUnit(gCap)}입니다. 시가총액이 작을수록 같은 금액의 거래에도 주가가 크게 움직이는 경향이 있습니다.`);
    if (usA[0]) body.push(`거래 활발 순위 1위는 ${stockName(usA[0])}${isNum(usA[0].volume) ? `(거래량 ${fmtShares(usA[0].volume)})` : ""}이며 등락률은 ${fmtPct(usA[0].changePct)}입니다.`);
    insights.push({ kind: "context", title: `미국 등락률 상위 평균 ${fmtPct(gAvg)} · 하위 평균 ${fmtPct(lAvg)}`, body: body.join(" "), tone: "flat" });
  }
  if (krM.length >= 3) {
    const up = krM.filter((s) => toneOf(s.changePct) === "up").length;
    const down = krM.filter((s) => toneOf(s.changePct) === "down").length;
    insights.push({
      kind: "context",
      title: `국내 대형주 변동 상위 ${krM.length}개: 상승 ${up} · 하락 ${down}`,
      body: `추적 중인 국내 대형주 가운데 하루 변동 폭이 큰 ${krM.length}개를 보면 ${up}개가 오르고 ${down}개가 내렸습니다. 변동 폭 1위는 ${krM[0].name}(${fmtPct(krM[0].changePct)}${krM[0].sector ? `, ${krM[0].sector}` : ""})입니다. 전체 상장 종목이 아닌 시가총액 상위 대형주만 대상으로 한 순위입니다.`,
      tone: "flat",
    });
  }
  if (search.length) {
    const top = search.slice(0, 3).map((c) => `${c.nameKo ?? c.name}(${c.symbol.toUpperCase()})`);
    insights.push({
      kind: "context",
      title: `검색 급상승 1위 ${search[0].nameKo ?? search[0].name}`,
      body: `CoinGecko 검색 급상승 상위는 ${top.join(", ")} 순입니다. 전 세계 이용자의 최근 24시간 검색을 집계한 순위로, 국내 검색량이나 가격 방향과는 별개입니다.${isNum(search[0].change24h) ? ` 1위 종목의 24시간 등락률은 ${fmtPct(search[0].change24h)}입니다.` : ""}`,
      tone: "flat",
    });
  }

  /* ── impacts (all neutral: this page describes volatility, it does not judge direction) ── */
  const impacts: Impact[] = [];
  if (gain[0] && lose[0] && isNum(gainAvg) && isNum(loseAvg)) {
    impacts.push({
      audience: "등락률 상위 코인을 보고 있다면",
      title: `같은 날 ${fmtPct(gain[0].changePct)}와 ${fmtPct(lose[0].changePct)}가 함께 나옵니다`,
      metric: `${fmtPct(loseAvg)} ~ ${fmtPct(gainAvg)}`,
      body: `오늘 업비트에서 등락률 상위 ${gain.length}개 평균은 ${fmtPct(gainAvg)}, 하위 ${lose.length}개 평균은 ${fmtPct(loseAvg)}입니다. 100만원으로 계산하면 하루 만에 상위 평균만큼 움직였을 때 ${fmtKrw(Math.round(1e6 * (1 + gainAvg / 100)))}, 하위 평균만큼 움직였을 때 ${fmtKrw(Math.round(1e6 * (1 + loseAvg / 100)))}이 됩니다(단순 계산, 수수료 제외). 이미 오른 뒤의 등락률은 이후 방향을 알려 주지 않습니다.`,
      sentiment: "neutral",
      href: "#upbit-movers",
    });
  }
  if (vol[0] && volSum > 0) {
    const m = mcaps.get(vol[0].symbol);
    impacts.push({
      audience: "거래대금 순위를 참고한다면",
      title: `1위 ${vol[0].nameKo} 24시간 ${fmtKrwUnit(vol[0].volumeKrw24h)}`,
      metric: fmtKrwUnit(vol[0].volumeKrw24h),
      body: `거래대금은 사고판 금액의 합계라 많이 올랐을 때도, 많이 내렸을 때도 커집니다. 1위 ${coinName(vol[0])}의 전일 대비 등락률은 ${fmtPct(vol[0].changePct)}입니다.${isNum(m) && m > 0 ? ` 업비트 24시간 거래대금은 이 코인 글로벌 시가총액(원화 환산)의 ${fmtSharePct((vol[0].volumeKrw24h / m) * 100)}입니다.` : ""} 거래대금이 큰 종목은 주문이 잘 체결되는 편이지만 가격 방향과는 별개입니다.`,
      sentiment: "neutral",
      href: "#upbit-volume",
    });
  }
  if (usG[0] && usL[0]) {
    impacts.push({
      audience: "미국 주식을 보고 있다면",
      title: `상위 1위 ${fmtPct(usG[0].changePct)}, 하위 1위 ${fmtPct(usL[0].changePct)}`,
      metric: `${fmtPct(usL[0].changePct)} ~ ${fmtPct(usG[0].changePct)}`,
      body: `등락률 상위 1위는 ${stockName(usG[0])}${isNum(usG[0].marketCapKrw) ? `(시총 ${fmtKrwUnit(usG[0].marketCapKrw)})` : ""}, 하위 1위는 ${stockName(usL[0])}${isNum(usL[0].marketCapKrw) ? `(시총 ${fmtKrwUnit(usL[0].marketCapKrw)})` : ""}입니다. 미국 주식은 가격 제한폭이 없어 하루 등락이 국내 주식(±30%)보다 클 수 있고, 원화 수익률에는 환율 변동이 더해집니다.`,
      sentiment: "neutral",
      href: "/stocks",
    });
  }
  if (krM[0]) {
    const upTop = krM.find((s) => toneOf(s.changePct) === "up");
    const downTop = krM.find((s) => toneOf(s.changePct) === "down");
    const bits = [upTop ? `상승 폭 1위 ${upTop.name} ${fmtPct(upTop.changePct)}` : "", downTop ? `하락 폭 1위 ${downTop.name} ${fmtPct(downTop.changePct)}` : ""].filter(Boolean);
    impacts.push({
      audience: "국내 대형주를 보유 중이라면",
      title: `변동 폭 1위 ${krM[0].name} ${fmtPct(krM[0].changePct)}`,
      metric: fmtPct(krM[0].changePct),
      body: `추적 중인 국내 대형주 가운데 ${bits.length ? `${bits.join(", ")}입니다` : "뚜렷하게 움직인 종목이 없습니다"}. 지수·환율·미국 반도체 지수와 함께 본 해설은 주식 시세 페이지에 있습니다.`,
      sentiment: "neutral",
      href: "/stocks",
    });
  }

  /* ── FAQ ── */
  const live = (s: string | false | undefined | null) => (s ? `\n${s}` : "");
  const faq: FaqItem[] = [
    {
      q: "급등 코인 순위는 어떤 기준으로 정하나요?",
      a: `업비트 원화마켓 종목 가운데 24시간 거래대금이 10억원 이상인 종목만 골라, 전일 종가(오전 9시 기준) 대비 등락률이 높은 순서와 낮은 순서로 10개씩 보여 줍니다. 사람이 고른 것이 아니라 시세 데이터를 정렬한 결과입니다.${live(gain[0] && `현재 1위는 ${coinName(gain[0])} ${fmtPct(gain[0].changePct)}(거래대금 ${fmtKrwUnit(gain[0].volumeKrw24h)})입니다.`)}`,
    },
    {
      q: "거래대금 10억원 미만 종목은 왜 제외하나요?",
      a: "거래가 적은 종목은 적은 금액의 주문만으로도 가격이 크게 움직여 등락률 순위가 왜곡되기 쉽고, 실제로 그 가격에 사고팔기도 어렵습니다. 그래서 24시간 거래대금 10억원을 최소 기준으로 두었습니다. 기준을 넘었다고 해서 안전하다는 뜻은 아닙니다.",
    },
    {
      q: "'왜 핫한가' 설명은 어떻게 만들어지나요?",
      a: "등락률, 거래대금, 거래대금 순위, 시가총액 대비 거래대금 비율, 52주 고점·저점 대비 위치, 거래소의 유의종목 지정 여부처럼 데이터에 있는 숫자만으로 규칙에 따라 자동 생성합니다. 뉴스·공시·소문은 반영하지 않으며, 가격이 움직인 이유를 추측하지 않습니다. 자동 생성 문장이라 오류가 있을 수 있습니다.",
    },
    {
      q: "코인 검색 급상승은 어떤 데이터인가요?",
      a: `CoinGecko가 집계하는 최근 24시간 검색 급상승 코인 목록입니다. 전 세계 이용자 기준이라 국내 검색량과 다를 수 있고, 많이 검색됐다는 사실만 보여 줄 뿐 가격이 오른다는 뜻은 아닙니다.${live(search[0] && `현재 1위는 ${search[0].nameKo ?? search[0].name}(${search[0].symbol.toUpperCase()})입니다.`)}`,
    },
    {
      q: "업비트 유의종목이란 무엇인가요?",
      a: `거래소가 프로젝트 상황, 유통량, 보안 문제 등을 이유로 투자자 주의가 필요하다고 판단해 표시한 종목입니다. 유의종목으로 지정된 뒤 거래지원이 종료(상장폐지)되는 경우도 있으므로 거래소 공지를 직접 확인해야 합니다.${live(warned.size > 0 && `현재 이 페이지의 업비트 순위 안에는 유의종목이 ${warned.size}개 있습니다.`)}`,
    },
    {
      q: "공포·탐욕 지수는 지금 몇인가요?",
      a: fg ? fg.text : "지금은 공포·탐욕 지수를 불러오지 못했습니다. 이 지수는 0(극단적 공포)~100(극단적 탐욕)으로 코인 시장 심리를 나타내는 지표이며, 가격 방향을 알려 주지는 않습니다.",
    },
    {
      q: "이 순위에 오른 종목은 사도 된다는 뜻인가요?",
      a: "아닙니다. 이 페이지는 등락률과 거래대금 데이터를 정렬해 보여 줄 뿐이며 어떤 종목의 매수·매도도 권유하지 않습니다. 하루에 크게 오른 종목은 변동성이 커서 짧은 시간에 큰 손실이 날 수 있습니다. 투자 판단과 그 결과에 대한 책임은 이용자 본인에게 있습니다.",
    },
  ];

  return { summary, insights, impacts, faq };
}
