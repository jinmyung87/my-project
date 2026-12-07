/** Small deterministic fixtures for the content-builder tests (shapes match src/lib/types.ts). */
import { CURRENCIES, DON_GRAMS, GOLD_RETAIL, TROY_OZ_GRAMS } from "../../../data/universe";
import type { DataStatus, FxData, FxRate, GoldData, Point, Quote } from "../../../types";

export const DAY = 86400;
/** 2026-12-07 00:00 UTC */
export const T_END = Date.UTC(2026, 11, 7) / 1000;

/** `n` daily points ending at T_END: gentle wave around a linear path from `start` to `end`. */
export function series(n: number, start: number, end: number, wave = 0.004): Point[] {
  return Array.from({ length: n }, (_, i) => {
    const base = start + ((end - start) * i) / Math.max(1, n - 1);
    const v = i === n - 1 ? end : base * (1 + wave * Math.sin(i * 1.3));
    return [T_END - (n - 1 - i) * DAY, v] as Point;
  });
}

export const STATUS: DataStatus = { source: "테스트", fetchedAt: T_END, stale: false };

export function quote(key: string, name: string, price: number, changePct: number, currency: string, history?: Point[]): Quote {
  const prev = price / (1 + changePct / 100);
  return { key, symbol: key.toUpperCase(), name, price, change: price - prev, changePct, currency, time: T_END, history };
}

export function fxRate(code: string, price: number, changePct: number, history?: Point[]): FxRate {
  const def = CURRENCIES.find((c) => c.code === code);
  if (!def) throw new Error(`unknown currency ${code}`);
  const q = quote(code.toLowerCase(), `${def.name} (${code})`, price, changePct, "KRW", history);
  return {
    ...q,
    code,
    unit: def.unit,
    cashBuy: price * (1 + def.cashSpread),
    cashSell: price * (1 - def.cashSpread),
    wireSend: price * (1 + def.wireSpread),
    wireReceive: price * (1 - def.wireSpread),
    def,
  };
}

export type Scenario = "up" | "down" | "flat";

const CHG: Record<Scenario, number> = { up: 0.8, down: -0.8, flat: 0 };
/** where the 1-year series started relative to today's value */
const START: Record<Scenario, number> = { up: 0.9, down: 1.1, flat: 1 };

export function makeFx(s: Scenario, opts: { dxyChangePct?: number | null; withHistory?: boolean } = {}): FxData {
  const withHistory = opts.withHistory ?? true;
  const h = (end: number) => (withHistory ? series(300, end * START[s], end, s === "flat" ? 0 : 0.004) : undefined);
  const usd = fxRate("USD", 1400, CHG[s], h(1400));
  const rates = [
    usd,
    fxRate("JPY", 930, CHG[s] * 1.5, h(930)),
    fxRate("EUR", 1620, CHG[s] * 0.5, h(1620)),
    fxRate("THB", 43.2, -CHG[s], h(43.2)),
    // daily fallback feed: no history, no change
    fxRate("VND", 5.31, 0, undefined),
  ];
  const dxyChg = opts.dxyChangePct === undefined ? CHG[s] / 2 : opts.dxyChangePct;
  return {
    usd,
    rates,
    dxy: dxyChg === null ? undefined : quote("dxy", "달러인덱스", 104.2, dxyChg, "pt", withHistory ? series(300, 104.2 * START[s], 104.2) : undefined),
    us10y: quote("us10y", "미 국채 10년물 금리", 4.25, CHG[s], "%", undefined),
    status: STATUS,
  };
}

export function makeGold(s: Scenario, opts: { fxChangePct?: number; withHistory?: boolean; silver?: boolean } = {}): GoldData {
  const withHistory = opts.withHistory ?? true;
  const intlPrice = 2650;
  const fxPrice = 1400;
  const intl = quote("gold", "국제 금", intlPrice, CHG[s], "USD", withHistory ? series(300, intlPrice * START[s], intlPrice, s === "flat" ? 0 : 0.004) : undefined);
  const usdkrw = quote("usdkrw", "원/달러 환율", fxPrice, opts.fxChangePct ?? CHG[s] / 2, "KRW", withHistory ? series(300, fxPrice, fxPrice, 0) : undefined);
  const krwPerGram = (intlPrice * fxPrice) / TROY_OZ_GRAMS;
  const krwPerDon = krwPerGram * DON_GRAMS;
  const donHistory: Point[] = (intl.history ?? []).map(([t, v]) => [t, ((v * fxPrice) / TROY_OZ_GRAMS) * DON_GRAMS]);
  return {
    intl,
    silver: opts.silver === false ? undefined : quote("silver", "국제 은", 31.5, CHG[s], "USD"),
    usdkrw,
    krwPerGram,
    krwPerDon,
    donChangePct: ((1 + intl.changePct / 100) * (1 + usdkrw.changePct / 100) - 1) * 100,
    donHistory,
    retail: {
      buyLow: krwPerDon * GOLD_RETAIL.buyLow,
      buyHigh: krwPerDon * GOLD_RETAIL.buyHigh,
      sellLow: krwPerDon * GOLD_RETAIL.sellLow,
      sellHigh: krwPerDon * GOLD_RETAIL.sellHigh,
    },
    status: STATUS,
  };
}

/** Phrases that must never appear in generated copy (advice / promises). */
export const BANNED = [/매수하세요|매도하세요|사세요|파세요|지금 사야|지금 팔아야|지금이 기회|추천 종목|목표가|수익 보장|반드시 오|무조건/];

export function allText(c: { summary: string[]; insights: { title: string; body: string }[]; impacts: { audience: string; title: string; body: string; metric?: string }[]; faq: { q: string; a: string }[] }): string {
  return [
    ...c.summary,
    ...c.insights.flatMap((i) => [i.title, i.body]),
    ...c.impacts.flatMap((i) => [i.audience, i.title, i.body, i.metric ?? ""]),
    ...c.faq.flatMap((f) => [f.q, f.a]),
  ].join("\n");
}
