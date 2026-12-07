/**
 * Daily briefing builder (home 3줄 요약, /briefing, /rss.xml).
 * Pure function of the market data: no fetching, no clock, no React. Every sentence is derived from the
 * numbers passed in and is written to stay true whether a market rose, fell or stayed flat.
 * Descriptive only (8-0 rule 2): no rumours, no "why" beyond what the numbers show, no buy/sell wording.
 */
import { fmtKrw, fmtKrwUnit, fmtNum, fmtPct, fmtUsd, isNum, kstDateKey, toneOf } from "../../format";
import type { Coin, CryptoData, FxData, GoldData, Point, Quote, StockData, Tone } from "../../types";
import type { Briefing, BriefingSection } from "../contracts";
import { decomposeKrwChange, describeKrwChange } from "../drivers";
import { dailyVol, stdev } from "../indicators";
import { values } from "../series";
import { computeSignal, type TrendSignal } from "../signal";

export interface BriefingInput {
  fx: FxData | null;
  gold: GoldData | null;
  crypto: CryptoData | null;
  stocks: StockData | null;
  /**
   * Optional daily KRW closes of bitcoin (Upbit, from getCoinDetail('bitcoin').krwHistory).
   * CryptoData itself only carries a 7-day hourly sparkline, which is too short for a trend diagnosis,
   * so the BTC signal is "데이터 부족" unless this is passed.
   */
  btcHistory?: Point[] | null;
}

export type MoverKey = "usdkrw" | "gold" | "btc" | "kospi" | "spx";

export interface BriefingMover {
  key: MoverKey;
  /** display name, e.g. "원/달러 환율" */
  name: string;
  /** name + topic particle, e.g. "원/달러 환율은" */
  topic: string;
  /** name + subject particle, e.g. "원/달러 환율이" */
  subject: string;
  href: string;
  /** formatted level, e.g. "1,470.50원" */
  price: string;
  /** % change (전일 대비; 비트코인은 24시간) */
  changePct: number;
  /** label of the change window */
  window: string;
  /** own daily volatility in % (1σ of recent daily returns); undefined when history is too short */
  volPct?: number;
  /** changePct / volPct — how unusual today's move is for this asset */
  z?: number;
}

export interface BriefingSignals {
  usdkrw: TrendSignal;
  gold: TrendSignal;
  btc: TrendSignal;
  kospi: TrendSignal;
  spx: TrendSignal;
}

/* ───────────────────────────── helpers ───────────────────────────── */

const FLAT_EPS = 0.005;

/** FX rates keep two decimals ("1,470.50원"); fmtKrw would round them to whole won. */
export function fmtFxRate(n: number): string {
  return `${fmtNum(n, 2)}원`;
}

/** "올랐습니다" / "내렸습니다" / "변동이 거의 없었습니다" */
function movedWord(pct: number): string {
  const t = toneOf(pct, FLAT_EPS);
  return t === "up" ? "올랐습니다" : t === "down" ? "내렸습니다" : "변동이 거의 없었습니다";
}

/** "0.42% 올랐습니다" / "0.42% 내렸습니다" / "변동이 거의 없었습니다(0.00%)" */
function movedPhrase(pct: number): string {
  const t = toneOf(pct, FLAT_EPS);
  if (t === "flat") return "변동이 거의 없었습니다(0.00%)";
  return `${fmtPct(Math.abs(pct), 2, false)} ${movedWord(pct)}`;
}

/** Instrumental particle after a number read in Korean: "4,100.05로", "2,650.13으로" (영·삼·육 end in a consonant). */
function ro(numText: string): string {
  const last = numText.replace(/[^0-9]/g, "").slice(-1);
  return `${numText}${last === "0" || last === "3" || last === "6" ? "으로" : "로"}`;
}

function dirWord(pct: number): string {
  const t = toneOf(pct, FLAT_EPS);
  return t === "up" ? "상승" : t === "down" ? "하락" : "보합";
}

function indexOf(stocks: StockData | null, key: string): Quote | undefined {
  return stocks?.indices.find((i) => i.key === key);
}

export function findBtc(crypto: CryptoData | null): Coin | undefined {
  return crypto?.coins.find((c) => c.id === "bitcoin") ?? crypto?.coins.find((c) => c.symbol === "BTC");
}

/** Daily volatility in % from daily closes (last 60 returns). */
function volFromDaily(points: Point[] | undefined): number | undefined {
  if (!points || points.length < 12) return undefined;
  const v = dailyVol(values(points), 60);
  return v && v > 0 ? v * 100 : undefined;
}

/** Daily volatility in % from an hourly series (7-day sparkline): hourly σ × √24. */
function volFromHourly(hourly: number[] | undefined): number | undefined {
  const v = (hourly ?? []).filter((x) => isNum(x) && x > 0);
  if (v.length < 48) return undefined;
  const r: number[] = [];
  for (let i = 1; i < v.length; i++) r.push(v[i] / v[i - 1] - 1);
  const s = stdev(r);
  return s && s > 0 ? s * Math.sqrt(24) * 100 : undefined;
}

function mover(m: Omit<BriefingMover, "z">): BriefingMover {
  return { ...m, z: m.volPct && m.volPct > 0 ? m.changePct / m.volPct : undefined };
}

/** The five headline candidates that have data, in a fixed display order. */
export function briefingMovers(d: BriefingInput): BriefingMover[] {
  const out: BriefingMover[] = [];
  if (d.fx) {
    const u = d.fx.usd;
    out.push(mover({ key: "usdkrw", name: "원/달러 환율", topic: "원/달러 환율은", subject: "원/달러 환율이", href: "/exchange", price: fmtFxRate(u.price), changePct: u.changePct, window: "전일 대비", volPct: volFromDaily(u.history) }));
  }
  if (d.gold) {
    out.push(mover({ key: "gold", name: "금 1돈", topic: "금 1돈은", subject: "금 1돈이", href: "/gold", price: fmtKrw(d.gold.krwPerDon), changePct: d.gold.donChangePct, window: "전일 대비", volPct: volFromDaily(d.gold.donHistory) }));
  }
  const btc = findBtc(d.crypto);
  if (btc && isNum(btc.change24h)) {
    out.push(
      mover({
        key: "btc",
        name: "비트코인",
        topic: "비트코인은",
        subject: "비트코인이",
        href: "/bitcoin",
        price: fmtKrw(btc.upbitKrw ?? btc.priceKrw),
        changePct: btc.change24h,
        window: "24시간",
        volPct: volFromDaily(d.btcHistory ?? undefined) ?? volFromHourly(btc.sparkline7d),
      }),
    );
  }
  const kospi = indexOf(d.stocks, "kospi");
  if (kospi) out.push(mover({ key: "kospi", name: "코스피", topic: "코스피는", subject: "코스피가", href: "/stocks", price: fmtNum(kospi.price, 2), changePct: kospi.changePct, window: "전일 대비", volPct: volFromDaily(kospi.history) }));
  const spx = indexOf(d.stocks, "spx");
  if (spx) out.push(mover({ key: "spx", name: "S&P 500", topic: "S&P 500은", subject: "S&P 500이", href: "/stocks", price: fmtNum(spx.price, 2), changePct: spx.changePct, window: "전일 대비", volPct: volFromDaily(spx.history) }));
  return out;
}

/** Trend signals for the five core assets (BTC needs `btcHistory`). */
export function briefingSignals(d: BriefingInput): BriefingSignals {
  return {
    usdkrw: computeSignal(d.fx?.usd.history, { subject: "원/달러 환율" }),
    gold: computeSignal(d.gold?.donHistory, { subject: "금값" }),
    btc: computeSignal(d.btcHistory ?? undefined, { periodsPerYear: 365, subject: "비트코인" }),
    kospi: computeSignal(indexOf(d.stocks, "kospi")?.history, { subject: "코스피" }),
    spx: computeSignal(indexOf(d.stocks, "spx")?.history, { subject: "S&P 500" }),
  };
}

/** Most unusual move: largest |z|; assets without volatility data rank by |change| only when none has z. */
export function topMover(movers: BriefingMover[]): BriefingMover | undefined {
  const withZ = movers.filter((m) => isNum(m.z));
  const pool = withZ.length ? withZ : movers;
  let best: BriefingMover | undefined;
  for (const m of pool) {
    const score = Math.abs(withZ.length ? (m.z as number) : m.changePct);
    const bestScore = best ? Math.abs(withZ.length ? (best.z as number) : best.changePct) : -1;
    if (score > bestScore) best = m;
  }
  return best;
}

function zPhrase(m: BriefingMover): string {
  if (!isNum(m.z) || !isNum(m.volPct)) return "";
  return `평소 하루 변동폭(${fmtPct(m.volPct, 2, false)})의 ${fmtNum(Math.abs(m.z), 1)}배`;
}

function signalLine(s: TrendSignal, name: string, dayUnit = "거래일"): string | undefined {
  if (!s.enoughData) return undefined;
  const parts = [`${name} 추세 진단은 '${s.label}'(점수 ${s.score > 0 ? "+" : ""}${s.score})`];
  if (isNum(s.stats.pos52)) parts.push(`최근 1년 범위의 ${fmtNum(s.stats.pos52, 0)}% 위치`);
  if (isNum(s.stats.ret20)) parts.push(`최근 20${dayUnit} ${fmtPct(s.stats.ret20, 1)}`);
  return `${parts.join(", ")}입니다.`;
}

function sectionTone(pct: number | undefined): Tone {
  return toneOf(pct, FLAT_EPS);
}

/* ───────────────────────────── sections ───────────────────────────── */

function fxSection(fx: FxData, sig: TrendSignal): BriefingSection {
  const u = fx.usd;
  const lines: string[] = [`원/달러 환율(매매기준율)은 ${fmtFxRate(u.price)}으로 전일 대비 ${movedPhrase(u.changePct)}.`];
  if (fx.dxy) {
    const a = toneOf(u.changePct, FLAT_EPS);
    const b = toneOf(fx.dxy.changePct, FLAT_EPS);
    const rel =
      a === "flat" || b === "flat"
        ? "두 지표 중 한쪽은 거의 움직이지 않았습니다"
        : a === b
          ? "환율과 같은 방향으로, 달러 자체의 움직임이 함께 나타났습니다"
          : "환율과 반대 방향이어서 원화 쪽 요인이 더 크게 작용한 하루였습니다";
    lines.push(`달러인덱스는 ${fmtNum(fx.dxy.price, 2)}(${fmtPct(fx.dxy.changePct)})입니다. ${rel}.`);
  }
  const jpy = fx.rates.find((r) => r.code === "JPY");
  const eur = fx.rates.find((r) => r.code === "EUR");
  const others = [jpy ? `엔화(100엔) ${fmtFxRate(jpy.price)}(${fmtPct(jpy.changePct)})` : "", eur ? `유로 ${fmtFxRate(eur.price)}(${fmtPct(eur.changePct)})` : ""].filter(Boolean);
  if (others.length) lines.push(`${others.join(", ")}입니다.`);
  const sl = signalLine(sig, "원/달러 환율");
  if (sl) lines.push(sl);
  return { key: "fx", title: "환율", href: "/exchange", tone: sectionTone(u.changePct), lines };
}

function goldSection(gold: GoldData, sig: TrendSignal): BriefingSection {
  const lines: string[] = [`금 1돈(3.75g) 국제시세 환산가는 ${fmtKrw(gold.krwPerDon)}으로 전일 대비 ${movedPhrase(gold.donChangePct)}.`];
  const dec = decomposeKrwChange(gold.intl.changePct, gold.usdkrw.changePct);
  lines.push(`${describeKrwChange(dec, { total: "1돈 환산가", asset: `국제 금(${fmtUsd(gold.intl.price)}/온스)`, fx: "원/달러 환율" })}.`);
  if (gold.silver) lines.push(`국제 은은 온스당 ${fmtUsd(gold.silver.price)}(${fmtPct(gold.silver.changePct)})입니다.`);
  const sl = signalLine(sig, "금 1돈 환산가");
  if (sl) lines.push(sl);
  return { key: "gold", title: "금시세", href: "/gold", tone: sectionTone(gold.donChangePct), lines };
}

function cryptoSection(crypto: CryptoData, sig: TrendSignal): BriefingSection {
  const btc = findBtc(crypto);
  const lines: string[] = [];
  if (btc) {
    const where = btc.upbitKrw ? "업비트 원화 가격" : "글로벌 시세 원화 환산가";
    const chg = isNum(btc.change24h) ? ` 글로벌 달러 가격(${fmtUsd(btc.priceUsd)})은 24시간 동안 ${movedPhrase(btc.change24h)}.` : "";
    lines.push(`비트코인 ${where}은 ${fmtKrw(btc.upbitKrw ?? btc.priceKrw)}입니다.${chg}`);
    if (isNum(btc.kimchiPct)) {
      const k = btc.kimchiPct;
      const side = toneOf(k, 0.05) === "up" ? "업비트 가격이 해외 환산가보다 높은 상태" : toneOf(k, 0.05) === "down" ? "업비트 가격이 해외 환산가보다 낮은 상태(역프리미엄)" : "국내외 가격 차이가 거의 없는 상태";
      lines.push(`김치프리미엄은 ${fmtPct(k)}로 ${side}입니다.`);
    }
  }
  const g = crypto.global;
  const fg = crypto.fearGreed;
  const mcap = `코인 전체 시가총액은 ${fmtKrwUnit(g.totalMcapUsd * crypto.usdkrw, 0)}(24시간 ${fmtPct(g.mcapChange24h)}), 비트코인 도미넌스는 ${fmtNum(g.btcDominance, 1)}%`;
  lines.push(fg ? `${mcap}, 공포탐욕지수는 ${fmtNum(fg.value)}(${fg.labelKo})입니다.` : `${mcap}입니다.`);
  const sl = signalLine(sig, "비트코인", "일");
  if (sl) lines.push(sl);
  return { key: "crypto", title: "비트코인·코인", href: "/bitcoin", tone: sectionTone(btc?.change24h), lines };
}

function stocksSection(stocks: StockData, sigKospi: TrendSignal, sigSpx: TrendSignal): BriefingSection {
  const q = (key: string) => indexOf(stocks, key);
  const fmtIdx = (x: Quote) => `${x.name} ${fmtNum(x.price, 2)}(${fmtPct(x.changePct)})`;
  const lines: string[] = [];
  const kospi = q("kospi");
  const kosdaq = q("kosdaq");
  if (kospi) lines.push(`코스피는 ${ro(fmtNum(kospi.price, 2))} 전일 대비 ${movedPhrase(kospi.changePct)}.${kosdaq ? ` 코스닥은 ${fmtNum(kosdaq.price, 2)}(${fmtPct(kosdaq.changePct)})입니다.` : ""}`);
  else if (kosdaq) lines.push(`${fmtIdx(kosdaq)}입니다.`);
  const us = [q("spx"), q("nasdaq"), q("sox")].filter((x): x is Quote => Boolean(x));
  if (us.length) lines.push(`미국 증시 최근 종가: ${us.map(fmtIdx).join(", ")}.`);
  const vix = stocks.macro.vix ?? q("vix");
  if (vix) {
    const zone = vix.price >= 30 ? "30 이상인 불안 심리가 큰 구간" : vix.price >= 20 ? "20 이상인 변동성 경계 구간" : "20 미만인 평온한 구간";
    lines.push(`VIX는 ${fmtNum(vix.price, 2)}(${fmtPct(vix.changePct)})로, ${zone}입니다.`);
  }
  const sl = signalLine(sigKospi, "코스피") ?? signalLine(sigSpx, "S&P 500");
  if (sl) lines.push(sl);
  if (!lines.length) lines.push("지수 데이터를 불러오지 못했습니다.");
  return { key: "stocks", title: "주식", href: "/stocks", tone: sectionTone(kospi?.changePct ?? q("spx")?.changePct), lines };
}

/* ───────────────────────────── watch points ───────────────────────────── */

interface WatchPoint {
  /** higher = more notable */
  rank: number;
  text: string;
}

function watchPoints(d: BriefingInput, sig: BriefingSignals): string[] {
  const hot: WatchPoint[] = [];
  const calm: WatchPoint[] = [];

  const btc = findBtc(d.crypto);
  if (btc && isNum(btc.kimchiPct)) {
    const k = btc.kimchiPct;
    if (k >= 3) hot.push({ rank: 70 + k, text: `김치프리미엄 ${fmtPct(k)}: 업비트 비트코인 가격이 해외 환산가보다 3% 넘게 높습니다. 프리미엄이 줄어들면 원화 가격이 해외보다 더 크게 움직일 수 있습니다.` });
    else if (k <= -1) hot.push({ rank: 70 - k, text: `역프리미엄 ${fmtPct(k)}: 업비트 비트코인 가격이 해외 환산가보다 낮은 드문 상태입니다.` });
    else calm.push({ rank: 30, text: `김치프리미엄 ${fmtPct(k)}: 3% 미만으로 국내외 비트코인 가격 차이가 크지 않습니다.` });
  }
  if (d.crypto?.usdtKrw && d.crypto.usdkrw > 0) {
    const p = (d.crypto.usdtKrw / d.crypto.usdkrw - 1) * 100;
    if (Math.abs(p) >= 2) hot.push({ rank: 55 + Math.abs(p), text: `테더(USDT) 원화 가격 ${fmtFxRate(d.crypto.usdtKrw)}: 원/달러 환율 대비 ${fmtPct(p)} 차이로, 코인 시장의 원화 수급이 한쪽으로 쏠려 있습니다.` });
  }
  const fg = d.crypto?.fearGreed;
  if (fg) {
    if (fg.value <= 25) hot.push({ rank: 80 + (25 - fg.value), text: `공포탐욕지수 ${fmtNum(fg.value)}(${fg.labelKo}): 25 이하의 극단적 공포 구간입니다. 가격 변동이 커지기 쉬운 심리 상태입니다.` });
    else if (fg.value >= 75) hot.push({ rank: 80 + (fg.value - 75), text: `공포탐욕지수 ${fmtNum(fg.value)}(${fg.labelKo}): 75 이상의 극단적 탐욕 구간입니다. 가격 변동이 커지기 쉬운 심리 상태입니다.` });
    else calm.push({ rank: 20, text: `공포탐욕지수 ${fmtNum(fg.value)}(${fg.labelKo}): 극단 구간(25 이하·75 이상) 밖에 있습니다.` });
  }
  const vix = d.stocks?.macro.vix ?? indexOf(d.stocks, "vix");
  if (vix) {
    if (vix.price >= 20) hot.push({ rank: 60 + vix.price, text: `VIX ${fmtNum(vix.price, 2)}: 20을 넘어 미국 증시의 예상 변동성이 평소보다 높습니다.` });
    else calm.push({ rank: 25, text: `VIX ${fmtNum(vix.price, 2)}: 20 미만으로 미국 증시의 예상 변동성은 평소 범위입니다.` });
  }

  const ranged: Array<[string, string, TrendSignal]> = [
    ["원/달러 환율", "원/달러 환율은", sig.usdkrw],
    ["금 1돈 환산가", "금 1돈 환산가는", sig.gold],
    ["비트코인", "비트코인은", sig.btc],
    ["코스피", "코스피는", sig.kospi],
    ["S&P 500", "S&P 500은", sig.spx],
  ];
  let mid: WatchPoint | undefined;
  for (const [name, topic, s] of ranged) {
    if (!s.enoughData || !isNum(s.stats.pos52)) continue;
    const pos = s.stats.pos52;
    const fromHigh = s.stats.fromHigh52 ?? 0;
    if (pos >= 95) hot.push({ rank: 65 + (pos - 95), text: `${name} 1년 최고 부근: 최근 1년 고점 대비 ${fmtPct(fromHigh, 1)} 위치(1년 범위의 ${fmtNum(pos, 0)}%)입니다.` });
    else if (pos <= 5) hot.push({ rank: 65 + (5 - pos), text: `${name} 1년 최저 부근: 최근 1년 범위의 ${fmtNum(pos, 0)}% 위치로, 1년 고점 대비 ${fmtPct(fromHigh, 1)}입니다.` });
    else if (!mid) mid = { rank: 10, text: `${topic} 최근 1년 범위의 ${fmtNum(pos, 0)}% 위치로, 1년 최고·최저 부근은 아닙니다.` };
    if (isNum(s.stats.rsi14) && (s.stats.rsi14 >= 70 || s.stats.rsi14 <= 30)) {
      const over = s.stats.rsi14 >= 70;
      hot.push({ rank: 50 + Math.abs(s.stats.rsi14 - 50), text: `${name} RSI ${fmtNum(s.stats.rsi14, 0)}: ${over ? "70 이상의 단기 과열" : "30 이하의 단기 과매도"} 구간입니다. 단기 변동성이 커질 수 있는 상태입니다.` });
    }
  }
  if (mid) calm.push(mid);

  const top = topMover(briefingMovers(d));
  if (top && isNum(top.z) && Math.abs(top.z) >= 2) {
    hot.push({ rank: 75 + Math.abs(top.z), text: `${top.name} ${fmtPct(top.changePct)}: ${zPhrase(top)}에 해당하는 큰 움직임입니다.` });
  }

  hot.sort((a, b) => b.rank - a.rank);
  calm.sort((a, b) => b.rank - a.rank);
  const out = hot.slice(0, 5).map((w) => w.text);
  for (const c of calm) {
    if (out.length >= 3) break;
    out.push(c.text);
  }
  if (!out.length) out.push("시세 데이터를 불러오지 못해 오늘 주목할 포인트를 계산하지 못했습니다.");
  return out;
}

/* ───────────────────────────── headline & summary ───────────────────────────── */

function headlineOf(movers: BriefingMover[]): string {
  const top = topMover(movers);
  if (!top) return "시세 데이터를 불러오지 못했습니다";
  const move = `${top.name} ${fmtPct(top.changePct)}`;
  if (!isNum(top.z)) return `오늘 가장 큰 등락률: ${move}`;
  const az = Math.abs(top.z);
  if (az >= 1) return `${move}, 평소 변동폭의 ${fmtNum(az, 1)}배로 오늘 가장 큰 움직임`;
  if (az >= 0.5) return `오늘 가장 눈에 띈 움직임은 ${move} (평소 변동폭의 ${fmtNum(az, 1)}배)`;
  return `주요 자산 모두 평소 변동폭 이내, 상대적으로 가장 움직인 것은 ${move}`;
}

/**
 * Three plain sentences a visitor can read without knowing the indicators:
 *  1. the day's biggest move (direct answer), 2. the other levels + how many rose/fell,
 *  3. which way each trend points, in words. Scores and formulas stay on the cards and in the FAQ.
 */
function summaryOf(movers: BriefingMover[], sig: BriefingSignals): [string, string, string] {
  if (!movers.length) {
    return ["시세 데이터를 불러오지 못했습니다.", "데이터 제공처 응답이 지연되고 있을 수 있습니다.", "잠시 후 다시 확인해 주세요."];
  }
  const top = topMover(movers) as BriefingMover;
  const topTone = toneOf(top.changePct, FLAT_EPS);
  const span = top.window === "24시간" ? "24시간 동안" : top.window;
  const moved =
    topTone === "flat"
      ? `${top.subject} ${top.price}에서 거의 움직이지 않았습니다(${span} ${fmtPct(top.changePct)}).`
      : `${top.subject} ${span} ${fmtPct(Math.abs(top.changePct), 2, false)} ${topTone === "up" ? "올라" : "내려"} ${top.price}입니다.`;
  let context: string;
  if (isNum(top.z) && isNum(top.volPct)) {
    const az = Math.abs(top.z);
    context =
      az >= 1
        ? `평소 하루 변동폭(${fmtPct(top.volPct, 2, false)})의 ${fmtNum(az, 1)}배로, 주요 자산 가운데 오늘 가장 크게 움직였습니다.`
        : `평소 하루 변동폭(${fmtPct(top.volPct, 2, false)})보다 작은 움직임으로, 주요 자산이 모두 평소 범위 안에 있었습니다.`;
  } else {
    context = movers.length > 1 ? "주요 자산 가운데 등락률이 가장 큽니다." : "";
  }
  const line1 = [moved, context].filter(Boolean).join(" ");

  const ups = movers.filter((m) => toneOf(m.changePct, FLAT_EPS) === "up").length;
  const downs = movers.filter((m) => toneOf(m.changePct, FLAT_EPS) === "down").length;
  const flats = movers.length - ups - downs;
  const breadth = `주요 ${movers.length}개 자산 중 상승 ${ups}개, 하락 ${downs}개${flats > 0 ? `, 보합 ${flats}개` : ""}입니다.`;
  const others = movers.filter((m) => m !== top).map((m) => `${m.name} ${m.price}(${fmtPct(m.changePct)})`);
  const line2 = others.length ? `${others.join(", ")}. ${breadth}` : breadth;

  // [short name, topic particle, signal]
  const named: Array<[string, string, TrendSignal]> = [
    ["원/달러 환율", "은", sig.usdkrw],
    ["금", "은", sig.gold],
    ["비트코인", "은", sig.btc],
    ["코스피", "는", sig.kospi],
    ["S&P 500", "은", sig.spx],
  ];
  const ok = named.filter(([, , s]) => s.enoughData);
  let line3: string;
  if (!ok.length) {
    line3 = `가격 이력이 부족해 추세 진단은 계산하지 못했습니다. 오늘 ${top.name}의 방향은 ${dirWord(top.changePct)}입니다.`;
  } else {
    const group = (tone: Tone, word: string): string => {
      const g = ok.filter(([, , s]) => s.tone === tone);
      return g.length ? `${g.map(([n]) => n).join("·")}${g[g.length - 1][1]} ${word}` : "";
    };
    const parts = [group("up", "상승 흐름"), group("down", "하락 흐름"), group("flat", "뚜렷한 방향이 없는 중립")].filter(Boolean);
    line3 = `최근 몇 달의 추세로 보면 ${parts.join(", ")}입니다. 지금까지의 가격 흐름을 요약한 추세 진단이며 예측이나 투자 권유가 아닙니다.`;
  }
  return [line1, line2, line3];
}

/* ───────────────────────────── entry ───────────────────────────── */

export function buildBriefing(d: BriefingInput): Briefing {
  const times = [d.fx?.status.fetchedAt, d.gold?.status.fetchedAt, d.crypto?.status.fetchedAt, d.stocks?.status.fetchedAt].filter(
    (t): t is number => isNum(t) && t > 0,
  );
  const date = times.length ? Math.max(...times) : 0;
  const sig = briefingSignals(d);
  const movers = briefingMovers(d);

  const sections: BriefingSection[] = [];
  if (d.fx) sections.push(fxSection(d.fx, sig.usdkrw));
  if (d.gold) sections.push(goldSection(d.gold, sig.gold));
  if (d.crypto) sections.push(cryptoSection(d.crypto, sig.btc));
  if (d.stocks) sections.push(stocksSection(d.stocks, sig.kospi, sig.spx));

  return {
    date,
    dateKey: date > 0 ? kstDateKey(date) : "",
    headline: headlineOf(movers),
    summary: summaryOf(movers, sig),
    sections,
    watch: watchPoints(d, sig),
  };
}
