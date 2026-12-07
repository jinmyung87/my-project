/**
 * /market-cap content builder — pure functions of MarketCapData.
 * All comparisons (순위, 배수, 비중) are computed from the data; estimates are always labeled "추정".
 */
import { GOLD_ABOVE_GROUND_TONNES, SILVER_ABOVE_GROUND_TONNES } from "../../data/universe";
import { fmtKrw, fmtKrwUnit, fmtNum, fmtPct, fmtUsd, fmtUsdUnit, isNum, toneOf } from "../../format";
import type { AssetCap, MarketCapData } from "../../types";
import type { FaqItem, Impact, Insight, PageContent, Sentiment } from "../contracts";
import { josa } from "./stocks";

export interface CountryMeta {
  flag: string;
  name: string;
}

const COUNTRIES: Record<string, CountryMeta> = {
  US: { flag: "🇺🇸", name: "미국" },
  KR: { flag: "🇰🇷", name: "한국" },
  TW: { flag: "🇹🇼", name: "대만" },
  SA: { flag: "🇸🇦", name: "사우디" },
  CN: { flag: "🇨🇳", name: "중국" },
  JP: { flag: "🇯🇵", name: "일본" },
  Global: { flag: "🌐", name: "글로벌" },
};

export function countryMeta(code: string | undefined): CountryMeta {
  return (code && COUNTRIES[code]) || { flag: "🌐", name: code ?? "글로벌" };
}

export const KIND_LABEL: Record<AssetCap["kind"], string> = { commodity: "원자재", crypto: "코인", stock: "기업" };

/** "5,026.2조원(3.5조 달러)" */
export function capText(a: Pick<AssetCap, "marketCapKrw" | "marketCapUsd">): string {
  return `${fmtKrwUnit(a.marketCapKrw)}(${fmtUsdUnit(a.marketCapUsd)})`;
}

/** 1-based rank of `key` in the world list, undefined when it is outside the list. */
export function worldRank(data: MarketCapData | null | undefined, key: string): number | undefined {
  const i = data?.world.findIndex((a) => a.key === key) ?? -1;
  return i >= 0 ? i + 1 : undefined;
}

/** "2.3배" when a ≥ b, otherwise "43% 수준". */
export function ratioText(a: number, b: number): string {
  if (!(b > 0) || !Number.isFinite(a)) return "-";
  const r = a / b;
  const pct = r * 100;
  return r >= 1 ? `${fmtNum(r, 1)}배` : `${fmtNum(pct, pct < 1 ? 2 : pct < 10 ? 1 : 0)}% 수준`;
}

function sum(list: AssetCap[], pickKrw = true): number {
  return list.reduce((s, a) => s + (pickKrw ? a.marketCapKrw : a.marketCapUsd), 0);
}

function sentimentOf(pct: number | undefined): Sentiment {
  if (!isNum(pct)) return "neutral";
  return pct > 0.05 ? "positive" : pct < -0.05 ? "negative" : "neutral";
}

export interface CapFacts {
  top?: AssetCap;
  second?: AssetCap;
  gold?: AssetCap;
  silver?: AssetCap;
  btc?: AssetCap;
  btcRank?: number;
  topCompany?: AssetCap;
  krTop?: AssetCap;
  krSecond?: AssetCap;
  krTopRank?: number;
  apple?: AssetCap;
  cryptoTotalUsd: number;
  cryptoTotalKrw: number;
  cryptoCount: number;
  krTotalKrw: number;
  usTop5Krw: number;
  up: number;
  down: number;
  flat: number;
  best?: AssetCap;
  worst?: AssetCap;
  counts: { stockUs: number; stockOther: number; stockKr: number; crypto: number; commodity: number };
}

/** Everything the page and the text need, computed once. */
export function capFacts(data: MarketCapData | null | undefined): CapFacts {
  const world = data?.world ?? [];
  const kr = data?.kr ?? [];
  const us = data?.us ?? [];
  const crypto = data?.crypto ?? [];
  let up = 0;
  let down = 0;
  let flat = 0;
  let best: AssetCap | undefined;
  let worst: AssetCap | undefined;
  const counts = { stockUs: 0, stockOther: 0, stockKr: 0, crypto: 0, commodity: 0 };
  for (const a of world) {
    const t = toneOf(a.changePct);
    if (t === "up") up++;
    else if (t === "down") down++;
    else flat++;
    if (!best || a.changePct > best.changePct) best = a;
    if (!worst || a.changePct < worst.changePct) worst = a;
    if (a.kind === "crypto") counts.crypto++;
    else if (a.kind === "commodity") counts.commodity++;
    else if (a.country === "US") counts.stockUs++;
    else if (a.country === "KR") counts.stockKr++;
    else counts.stockOther++;
  }
  const btc = crypto.find((c) => c.symbol === "BTC") ?? world.find((a) => a.key === "coin:bitcoin");
  const krTop = kr[0];
  return {
    top: world[0],
    second: world[1],
    gold: world.find((a) => a.key === "gold"),
    silver: world.find((a) => a.key === "silver"),
    btc,
    btcRank: btc ? worldRank(data, btc.key) : undefined,
    topCompany: world.find((a) => a.kind === "stock"),
    krTop,
    krSecond: kr[1],
    krTopRank: krTop ? worldRank(data, krTop.key) : undefined,
    apple: us.find((a) => a.symbol === "AAPL"),
    cryptoTotalUsd: sum(crypto, false),
    cryptoTotalKrw: sum(crypto),
    cryptoCount: crypto.length,
    krTotalKrw: sum(kr),
    usTop5Krw: sum(us.slice(0, 5)),
    up,
    down,
    flat,
    best,
    worst,
    counts,
  };
}

const est = (a: AssetCap | undefined) => (a?.estimated ? "(추정)" : "");

const FALLBACK_SUMMARY: [string, string, string] = [
  "시가총액 순위 데이터를 지금 불러오지 못했습니다. 잠시 뒤 다시 확인해 주세요.",
  "세계 자산·미국 기업·한국 기업·코인 순위는 데이터가 복구되면 자동으로 다시 표시됩니다.",
  "아래 자주 묻는 질문에서 시가총액 계산 방법과 추정 기준은 계속 확인할 수 있습니다.",
];

export function buildMarketCapContent(data: MarketCapData | null | undefined): PageContent {
  const f = capFacts(data);
  const world = data?.world ?? [];
  const kr = data?.kr ?? [];
  const us = data?.us ?? [];

  /* ── summary ── */
  let summary: [string, string, string] = FALLBACK_SUMMARY;
  if (data && f.top) {
    const l1 = [`세계 자산 시가총액 1위는 ${f.top.name}${est(f.top)}, 규모는 ${capText(f.top)}입니다.`];
    if (f.topCompany && f.topCompany.key !== f.top.key) l1.push(`기업 중 1위는 ${f.topCompany.name}(${fmtKrwUnit(f.topCompany.marketCapKrw)})입니다.`);
    else if (f.second) l1.push(`2위는 ${f.second.name}(${fmtKrwUnit(f.second.marketCapKrw)})입니다.`);

    const l2: string[] = [`세계 상위 ${world.length}개 자산 중 오늘 ${f.up}개가 오르고 ${f.down}개가 내렸습니다.`];
    if (f.best && f.worst && f.best.key !== f.worst.key) l2.push(`등락률은 ${f.best.name} ${fmtPct(f.best.changePct)}가 가장 높고 ${f.worst.name} ${fmtPct(f.worst.changePct)}가 가장 낮습니다.`);

    const l3: string[] = [];
    if (f.btc) l3.push(f.btcRank ? `비트코인은 세계 ${f.btcRank}위(${fmtKrwUnit(f.btc.marketCapKrw)})` : `비트코인(${fmtKrwUnit(f.btc.marketCapKrw)})은 상위 ${world.length}위 밖`);
    if (f.krTop) l3.push(f.krTopRank ? `한국 1위 ${josa(f.krTop.name, "은/는")} 세계 ${f.krTopRank}위(추정)` : `한국 1위 ${f.krTop.name}(${fmtKrwUnit(f.krTop.marketCapKrw)}, 추정)은(는) 상위 ${world.length}위 밖`);
    summary = [l1.join(" "), l2.join(" "), `${l3.length ? `${l3.join(", ")}입니다. ` : ""}금·은과 한국 기업 시총은 추정치입니다.`];
  }

  /* ── insights ── */
  const insights: Insight[] = [];
  if (f.gold && f.topCompany) {
    insights.push({
      kind: "context",
      title: `금 시총은 1위 기업 ${f.topCompany.name}의 ${ratioText(f.gold.marketCapUsd, f.topCompany.marketCapUsd)}`,
      body: `금의 시가총액(추정)은 ${capText(f.gold)}로, 기업 시총 1위 ${f.topCompany.name}(${fmtKrwUnit(f.topCompany.marketCapKrw)})의 ${ratioText(f.gold.marketCapUsd, f.topCompany.marketCapUsd)}입니다. 금 시총은 지금까지 채굴된 지상 재고 약 ${fmtNum(GOLD_ABOVE_GROUND_TONNES)}톤(추정)에 국제 금 가격(${fmtUsd(f.gold.price)}/온스)을 곱한 값이라, 재고 추정치에 따라 달라집니다.`,
      tone: toneOf(f.gold.changePct),
    });
  }
  if (f.btc) {
    const above = f.btcRank && f.btcRank > 1 ? world[f.btcRank - 2] : undefined;
    const below = f.btcRank ? world[f.btcRank] : undefined;
    const body: string[] = [
      f.btcRank
        ? `비트코인 시가총액은 ${capText(f.btc)}로 세계 자산 ${f.btcRank}위입니다.`
        : `비트코인 시가총액은 ${capText(f.btc)}로 세계 상위 ${world.length}위 안에 들지 않습니다.`,
    ];
    if (above) body.push(`바로 위는 ${above.name}(${fmtKrwUnit(above.marketCapKrw)})${below ? `, 바로 아래는 ${below.name}(${fmtKrwUnit(below.marketCapKrw)})` : ""}입니다.`);
    if (f.gold) body.push(`금 시총(추정)과 비교하면 ${ratioText(f.btc.marketCapUsd, f.gold.marketCapUsd)}입니다.`);
    body.push(`24시간 등락률은 ${fmtPct(f.btc.changePct)}입니다.`);
    insights.push({
      kind: "context",
      title: f.btcRank ? `비트코인은 세계 자산 ${f.btcRank}위` : `비트코인은 세계 상위 ${world.length}위 밖`,
      body: body.join(" "),
      tone: toneOf(f.btc.changePct),
    });
  }
  if (f.krTop) {
    const last = world[world.length - 1];
    const body: string[] = [
      f.krTopRank
        ? `한국 시총 1위 ${f.krTop.name}의 추정 시가총액은 ${capText(f.krTop)}로 세계 자산 ${f.krTopRank}위입니다.`
        : `한국 시총 1위 ${f.krTop.name}의 추정 시가총액은 ${capText(f.krTop)}로, 세계 상위 ${world.length}위 밖입니다.${last ? ` ${world.length}위 ${last.name}(${fmtKrwUnit(last.marketCapKrw)})의 ${ratioText(f.krTop.marketCapKrw, last.marketCapKrw)}입니다.` : ""}`,
    ];
    if (f.topCompany && f.topCompany.key !== f.krTop.key) body.push(`세계 1위 기업 ${josa(f.topCompany.name, "과/와")} 비교하면 ${ratioText(f.krTop.marketCapUsd, f.topCompany.marketCapUsd)}입니다.`);
    if (f.krSecond) body.push(`국내 2위는 ${f.krSecond.name}(${fmtKrwUnit(f.krSecond.marketCapKrw)}, 추정)입니다.`);
    insights.push({
      kind: "context",
      title: f.krTopRank ? `${f.krTop.name}, 세계 자산 ${f.krTopRank}위 (추정)` : `${f.krTop.name}, 세계 상위 ${world.length}위 밖 (추정)`,
      body: body.join(" "),
      tone: toneOf(f.krTop.changePct),
    });
  }
  const cmp = f.apple ?? f.topCompany;
  if (f.cryptoCount > 0 && cmp) {
    insights.push({
      kind: "context",
      title: `코인 상위 ${f.cryptoCount}개 합계는 ${cmp.name}의 ${ratioText(f.cryptoTotalUsd, cmp.marketCapUsd)}`,
      body: `시가총액 상위 ${f.cryptoCount}개 코인의 합계는 ${fmtKrwUnit(f.cryptoTotalKrw)}(${fmtUsdUnit(f.cryptoTotalUsd)})로, ${cmp.name} 한 기업(${fmtKrwUnit(cmp.marketCapKrw)})의 ${ratioText(f.cryptoTotalUsd, cmp.marketCapUsd)}입니다.${f.btc && f.cryptoTotalUsd > 0 ? ` 이 합계에서 비트코인이 차지하는 비중은 ${fmtNum((f.btc.marketCapUsd / f.cryptoTotalUsd) * 100, 1)}%입니다(상위 ${f.cryptoCount}개 기준이라 전체 시장 기준 도미넌스와 조금 다릅니다).` : ""}`,
      tone: "flat",
    });
  }
  if (f.krTop && f.krSecond && f.krTotalKrw > 0) {
    const share = ((f.krTop.marketCapKrw + f.krSecond.marketCapKrw) / f.krTotalKrw) * 100;
    insights.push({
      kind: "watch",
      title: `국내 1·2위가 추적 대상 시총의 ${fmtNum(share, 1)}%`,
      body: `이 페이지가 추적하는 국내 대형주 ${kr.length}개의 추정 시가총액 합계는 ${fmtKrwUnit(f.krTotalKrw)}이고, 그중 ${f.krTop.name}·${f.krSecond.name} 두 종목이 ${fmtNum(share, 1)}%를 차지합니다. 상위 종목 비중이 클수록 지수 등락이 소수 종목에 좌우되는 정도가 커집니다. 전체 상장사가 아닌 추적 대상 기준 수치입니다.`,
      tone: "flat",
    });
  }
  if (world.length >= 5 && f.best && f.worst) {
    const c = f.counts;
    const mix = [`미국 기업 ${c.stockUs}개`, c.stockOther ? `그 외 해외 기업 ${c.stockOther}개` : "", c.stockKr ? `한국 기업 ${c.stockKr}개` : "", c.crypto ? `코인 ${c.crypto}개` : "", c.commodity ? `원자재 ${c.commodity}개` : ""].filter(Boolean);
    insights.push({
      kind: "why",
      title: `상위 ${world.length}개 중 상승 ${f.up} · 하락 ${f.down}`,
      body: `세계 상위 ${world.length}개 자산은 ${mix.join(", ")}로 구성돼 있습니다. 오늘 ${f.up}개가 오르고 ${f.down}개가 내렸으며 ${f.flat}개는 보합입니다.${f.best.key !== f.worst.key ? ` 등락률이 가장 높은 자산은 ${f.best.name}(${fmtPct(f.best.changePct)}), 가장 낮은 자산은 ${f.worst.name}(${fmtPct(f.worst.changePct)})입니다.` : ""} 순위는 가격과 환율이 움직일 때마다 바뀝니다.`,
      tone: f.up > f.down ? "up" : f.down > f.up ? "down" : "flat",
    });
  }

  /* ── impacts ── */
  const impacts: Impact[] = [];
  if (f.krTop && f.krSecond && f.krTotalKrw > 0) {
    const share = ((f.krTop.marketCapKrw + f.krSecond.marketCapKrw) / f.krTotalKrw) * 100;
    const avgCh = (f.krTop.changePct + f.krSecond.changePct) / 2;
    impacts.push({
      audience: "국내 지수형 상품(ETF·펀드)을 보유 중이라면",
      title: `${f.krTop.name}·${f.krSecond.name} 비중 ${fmtNum(share, 1)}% (추적 대상 기준)`,
      metric: `${fmtNum(share, 1)}%`,
      body: `시가총액 가중 지수는 시총이 큰 종목의 영향을 많이 받습니다. 오늘 등락률은 ${f.krTop.name} ${fmtPct(f.krTop.changePct)}, ${f.krSecond.name} ${fmtPct(f.krSecond.changePct)}입니다. 비중은 추적 대상 ${kr.length}개의 추정 시총 기준이라 실제 지수 내 비중과는 다릅니다.`,
      sentiment: sentimentOf(avgCh),
      href: "/stocks",
    });
  }
  if (us.length >= 5 && data) {
    const top5 = us.slice(0, 5);
    const avgCh = top5.reduce((s, a) => s + a.changePct, 0) / top5.length;
    impacts.push({
      audience: "미국 주식에 투자 중이라면",
      title: `미국 상위 5개 기업 합계 ${fmtKrwUnit(f.usTop5Krw)}`,
      metric: fmtPct(avgCh),
      body: `${top5.map((a) => a.name).join(", ")}의 시가총액 합계는 ${fmtKrwUnit(f.usTop5Krw)}${f.krTotalKrw > 0 ? `로, 국내 추적 대형주 ${kr.length}개 합계(추정)의 ${ratioText(f.usTop5Krw, f.krTotalKrw)}` : ""}입니다. 오늘 5개 종목의 평균 등락률은 ${fmtPct(avgCh)}입니다. 원화 환산 시총은 원/달러 환율 ${fmtKrw(data.usdkrw)} 기준이라 환율이 움직이면 함께 달라집니다.`,
      sentiment: sentimentOf(avgCh),
      href: "/stocks",
    });
  }
  if (f.gold) {
    impacts.push({
      audience: "금을 보유 중이거나 살 계획이라면",
      title: `국제 금 ${fmtUsd(f.gold.price)}/온스 (${fmtPct(f.gold.changePct)})`,
      metric: fmtPct(f.gold.changePct),
      body: `금은 추정 시가총액 ${fmtKrwUnit(f.gold.marketCapKrw)}으로 ${worldRank(data, "gold") ? `세계 자산 ${worldRank(data, "gold")}위` : "순위 집계 대상"}입니다.${f.silver ? ` 은(추정 ${fmtKrwUnit(f.silver.marketCapKrw)})의 ${ratioText(f.gold.marketCapUsd, f.silver.marketCapUsd)}입니다.` : ""} 순금 1돈 가격과 살 때·팔 때 추정가는 금시세 페이지에서 볼 수 있습니다.`,
      sentiment: sentimentOf(f.gold.changePct),
      href: "/gold",
    });
  }
  if (f.btc && f.cryptoTotalUsd > 0) {
    const share = (f.btc.marketCapUsd / f.cryptoTotalUsd) * 100;
    impacts.push({
      audience: "코인에 투자 중이라면",
      title: `비트코인이 상위 ${f.cryptoCount}개 코인 시총의 ${fmtNum(share, 1)}%`,
      metric: fmtPct(f.btc.changePct),
      body: `비트코인 시가총액은 ${fmtKrwUnit(f.btc.marketCapKrw)}으로 상위 ${f.cryptoCount}개 코인 합계(${fmtKrwUnit(f.cryptoTotalKrw)})의 ${fmtNum(share, 1)}%입니다. 비중이 큰 만큼 코인 시장 전체 시총은 비트코인 가격(24시간 ${fmtPct(f.btc.changePct)})에 크게 좌우됩니다.`,
      sentiment: sentimentOf(f.btc.changePct),
      href: "/bitcoin",
    });
  }

  /* ── FAQ ── */
  const live = (s: string | false | undefined | null) => (s ? `\n${s}` : "");
  const faq: FaqItem[] = [
    {
      q: "세계 시가총액 1위는 어디인가요?",
      a: f.top
        ? `현재 이 페이지 집계 기준 세계 자산 1위는 ${f.top.name}${est(f.top)}, 시가총액은 ${capText(f.top)}입니다.${f.topCompany && f.topCompany.key !== f.top.key ? ` 기업만 놓고 보면 1위는 ${f.topCompany.name}(${fmtKrwUnit(f.topCompany.marketCapKrw)})입니다.` : ""}\n순위는 주가·금값·코인 가격과 환율에 따라 수시로 바뀝니다. 비상장 기업과 이 페이지가 추적하지 않는 일부 해외 기업은 포함되지 않습니다.`
        : "지금은 순위 데이터를 불러오지 못했습니다. 순위는 주가·금값·코인 가격과 환율에 따라 수시로 바뀌므로 잠시 뒤 다시 확인해 주세요.",
    },
    {
      q: "코스피 시가총액 1위는 어디인가요?",
      a: f.krTop
        ? `현재 추정 시가총액 기준 국내 1위는 ${f.krTop.name}(${fmtKrwUnit(f.krTop.marketCapKrw)})${f.krSecond ? `, 2위는 ${f.krSecond.name}(${fmtKrwUnit(f.krSecond.marketCapKrw)})` : ""}입니다.\n'상장주식수(추정) × 현재가'로 계산한 추정치이며, 우선주 포함 여부 등 기준에 따라 한국거래소 공식 순위와 다를 수 있습니다.`
        : "지금은 국내 기업 시세를 불러오지 못했습니다. 이 페이지의 국내 순위는 '상장주식수(추정) × 현재가'로 계산한 추정치입니다.",
    },
    {
      q: "시가총액은 어떻게 계산하나요?",
      a: `시가총액 = 현재 주가 × 상장주식수입니다. 코인은 '현재 가격 × 유통량'으로 계산합니다. 원화 환산 값은 달러 시가총액에 원/달러 환율을 곱한 것입니다.${live(data && `현재 적용한 환율은 ${fmtKrw(data.usdkrw)}입니다.`)}\n이 페이지에서 한국 기업과 일부 해외 기업(아람코·텐센트)은 상장주식수 추정치를 사용하므로 '추정'으로 표기합니다.`,
    },
    {
      q: "금 시가총액은 어떻게 계산하나요?",
      a: `금은 회사가 아니므로 공식 시가총액이 없습니다. 이 페이지는 지금까지 채굴돼 지상에 존재하는 금의 양을 약 ${fmtNum(GOLD_ABOVE_GROUND_TONNES)}톤(추정)으로 보고 국제 금 가격을 곱해 계산합니다. 은도 같은 방식으로 지상 재고 약 ${fmtNum(SILVER_ABOVE_GROUND_TONNES)}톤(추정)을 적용합니다. 재고 추정치는 기관마다 달라 결과는 참고용입니다.${live(f.gold && `현재 계산값은 금 ${capText(f.gold)}${f.silver ? `, 은 ${capText(f.silver)}` : ""}입니다.`)}`,
    },
    {
      q: "비트코인은 세계 자산 중 몇 위인가요?",
      a: f.btc
        ? `${f.btcRank ? `현재 비트코인은 이 페이지 집계 기준 세계 자산 ${f.btcRank}위` : `현재 비트코인은 이 페이지 집계 기준 세계 상위 ${world.length}위 밖`}이며 시가총액은 ${capText(f.btc)}입니다.${f.gold ? ` 금 시총(추정)의 ${ratioText(f.btc.marketCapUsd, f.gold.marketCapUsd)}입니다.` : ""}\n비트코인 가격 변동이 커서 순위는 자주 바뀝니다.`
        : "지금은 코인 시세를 불러오지 못했습니다. 비트코인 순위는 가격 변동에 따라 자주 바뀝니다.",
    },
    {
      q: "순위에 빠진 자산이 있는 이유는 무엇인가요?",
      a: `이 순위는 금·은, 시가총액 상위 코인, 미국 상장 대형주, 국내 대형주 ${kr.length > 0 ? `${kr.length}개` : "일부"}, 그리고 일부 해외 대형주(아람코·텐센트)만 집계합니다. 비상장 기업, 채권·부동산 같은 자산군, 추적 대상이 아닌 해외 상장사는 포함하지 않습니다. 스테이블코인은 세계 자산 순위에서 제외하고 코인 순위에만 표시합니다.`,
    },
  ];

  return { summary, insights, impacts, faq };
}
