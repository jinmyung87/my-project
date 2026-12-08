/**
 * Asset registry for /history (과거 시세) and /what-if (그때 투자했더라면?). Pure data — no fetching.
 * Every asset is backed by one LONG_HISTORY series (~10y Yahoo daily closes); USD-priced assets are
 * converted to KRW with the USD/KRW close of the same KST day (or the latest one before it).
 */
import type { LongHistoryKey } from "../../types";

export type HistoryAssetId = "gold" | "bitcoin" | "usd" | "kospi" | "sp500" | "nasdaq" | "ethereum" | "jpy" | "silver";

/**
 * How the display series is derived from the raw Yahoo series.
 *  - don:      USD/oz × USD/KRW ÷ 31.1034768 × 3.75 → 원/돈 (국제 시세 환산, 부가세·프리미엄 제외)
 *  - usdToKrw: USD × USD/KRW → 원
 *  - krw:      already KRW (USD/KRW)
 *  - jpy100:   KRW per JPY × 100 → 100엔당 원
 *  - index:    index points as-is (KOSPI in KRW terms; S&P 500·나스닥 in USD terms)
 */
export type HistoryKind = "don" | "usdToKrw" | "krw" | "jpy100" | "index";

export type HistoryGroup = "commodity" | "crypto" | "fx" | "index";

export interface HistoryAssetDef {
  id: HistoryAssetId;
  longKey: LongHistoryKey;
  kind: HistoryKind;
  group: HistoryGroup;
  /** short Korean name used in sentences: "금", "비트코인", "달러", "코스피" */
  name: string;
  /** price noun for titles: "금시세", "비트코인 가격", "달러 환율", "코스피 지수" */
  priceName: string;
  /** "1돈", "1BTC", "1달러", "100엔" or "" for indices */
  unitName: string;
  /** "/돈" etc. appended to formatted values ("" for none) */
  suffix: string;
  /** "KRW" for won values, "pt" for index points */
  currency: "KRW" | "pt";
  /** USD-priced underlying (shown as a second column) */
  usd?: { label: string; suffix: string };
  /** true when what-if valuation in KRW also needs USD/KRW (USD-priced assets and US indices) */
  needsFx: boolean;
  /** verb phrase for what-if titles: "비트코인에 투자했다면", "달러로 바꿔 뒀다면" */
  investPhrase: string;
  /** related live market page */
  marketHref: string;
  marketLabel: string;
  /** data note shown on the pages */
  note: string;
  /** extra search keywords */
  keywords: string[];
}

export const HISTORY_ASSETS: HistoryAssetDef[] = [
  {
    id: "gold",
    longKey: "gold",
    kind: "don",
    group: "commodity",
    name: "금",
    priceName: "금시세",
    unitName: "1돈(3.75g)",
    suffix: "/돈",
    currency: "KRW",
    usd: { label: "국제 금 (달러/온스)", suffix: "/oz" },
    needsFx: true,
    investPhrase: "금에 투자했다면",
    marketHref: "/gold",
    marketLabel: "오늘 금시세",
    note: "금 1돈 가격은 국제 금 선물(COMEX, 달러/온스) 종가에 같은 날 원/달러 환율을 곱해 1돈(3.75g)으로 환산한 값입니다. 부가세·매장 수수료·국내 프리미엄이 빠져 있어 실제 매입·매도가와 다릅니다(추정).",
    keywords: ["과거 금시세", "금값 역대 최고가", "연도별 금값", "금 1돈 가격 추이"],
  },
  {
    id: "bitcoin",
    longKey: "btc",
    kind: "usdToKrw",
    group: "crypto",
    name: "비트코인",
    priceName: "비트코인 가격",
    unitName: "1BTC",
    suffix: "",
    currency: "KRW",
    usd: { label: "비트코인 (달러)", suffix: "" },
    needsFx: true,
    investPhrase: "비트코인에 투자했다면",
    marketHref: "/bitcoin",
    marketLabel: "비트코인 시세",
    note: "비트코인 원화 가격은 글로벌 달러 가격(BTC-USD) 종가에 같은 날 원/달러 환율을 곱한 환산값입니다. 국내 거래소 원화 가격과는 김치 프리미엄만큼 차이가 날 수 있습니다(추정).",
    keywords: ["비트코인 과거 가격", "비트코인 역대 최고가", "연도별 비트코인 가격", "비트코인 시세 추이"],
  },
  {
    id: "usd",
    longKey: "usdkrw",
    kind: "krw",
    group: "fx",
    name: "달러",
    priceName: "달러 환율",
    unitName: "1달러",
    suffix: "",
    currency: "KRW",
    needsFx: false,
    investPhrase: "달러로 바꿔 뒀다면",
    marketHref: "/exchange/usd",
    marketLabel: "달러 환율",
    note: "원/달러 환율은 국제 외환시장 종가(KRW=X) 기준입니다. 은행 고시 매매기준율·현찰 살 때 환율과는 조금 다르며, 환전 수수료는 반영하지 않았습니다.",
    keywords: ["과거 환율", "연도별 환율", "원달러 환율 추이", "환율 역대 최고"],
  },
  {
    id: "jpy",
    longKey: "jpykrw",
    kind: "jpy100",
    group: "fx",
    name: "엔화",
    priceName: "엔화 환율",
    unitName: "100엔",
    suffix: "/100엔",
    currency: "KRW",
    needsFx: false,
    investPhrase: "엔화로 바꿔 뒀다면",
    marketHref: "/exchange/jpy",
    marketLabel: "엔화 환율",
    note: "엔화 환율은 국제 외환시장의 원/엔 종가(JPYKRW=X)를 100엔 기준으로 바꾼 값입니다. 은행 고시 환율·환전 수수료와는 차이가 있습니다.",
    keywords: ["과거 엔화 환율", "연도별 엔화 환율", "엔화 환율 추이", "100엔 환율 역대"],
  },
  {
    id: "kospi",
    longKey: "kospi",
    kind: "index",
    group: "index",
    name: "코스피",
    priceName: "코스피 지수",
    unitName: "",
    suffix: "",
    currency: "pt",
    needsFx: false,
    investPhrase: "코스피 지수에 투자했다면",
    marketHref: "/stocks",
    marketLabel: "주식 시세",
    note: "코스피는 배당을 뺀 가격 지수(종가) 기준입니다. 지수를 그대로 따라가는 가상의 투자로 계산했으며 배당·보수·세금·거래 비용은 반영하지 않았습니다.",
    keywords: ["코스피 과거 지수", "코스피 역대 최고치", "연도별 코스피", "코스피 추이"],
  },
  {
    id: "sp500",
    longKey: "spx",
    kind: "index",
    group: "index",
    name: "S&P 500",
    priceName: "S&P 500 지수",
    unitName: "",
    suffix: "",
    currency: "pt",
    needsFx: true,
    investPhrase: "S&P 500에 투자했다면",
    marketHref: "/stocks",
    marketLabel: "주식 시세",
    note: "S&P 500은 배당을 뺀 가격 지수(달러 기준 종가)입니다. 원화 수익률은 같은 날 원/달러 환율로 환산했으며 배당·보수·세금·환전 비용은 반영하지 않았습니다.",
    keywords: ["S&P500 과거 지수", "S&P500 역대 최고치", "연도별 S&P500", "미국 주식 수익률"],
  },
  {
    id: "nasdaq",
    longKey: "nasdaq",
    kind: "index",
    group: "index",
    name: "나스닥",
    priceName: "나스닥 지수",
    unitName: "",
    suffix: "",
    currency: "pt",
    needsFx: true,
    investPhrase: "나스닥에 투자했다면",
    marketHref: "/stocks",
    marketLabel: "주식 시세",
    note: "나스닥 종합지수는 배당을 뺀 가격 지수(달러 기준 종가)입니다. 원화 수익률은 같은 날 원/달러 환율로 환산했으며 배당·보수·세금·환전 비용은 반영하지 않았습니다.",
    keywords: ["나스닥 과거 지수", "나스닥 역대 최고치", "연도별 나스닥", "나스닥 수익률"],
  },
  {
    id: "ethereum",
    longKey: "eth",
    kind: "usdToKrw",
    group: "crypto",
    name: "이더리움",
    priceName: "이더리움 가격",
    unitName: "1ETH",
    suffix: "",
    currency: "KRW",
    usd: { label: "이더리움 (달러)", suffix: "" },
    needsFx: true,
    investPhrase: "이더리움에 투자했다면",
    marketHref: "/crypto/ethereum",
    marketLabel: "이더리움 시세",
    note: "이더리움 원화 가격은 글로벌 달러 가격(ETH-USD) 종가에 같은 날 원/달러 환율을 곱한 환산값입니다. 국내 거래소 원화 가격과는 차이가 날 수 있습니다(추정).",
    keywords: ["이더리움 과거 가격", "이더리움 역대 최고가", "연도별 이더리움 가격"],
  },
  {
    id: "silver",
    longKey: "silver",
    kind: "don",
    group: "commodity",
    name: "은",
    priceName: "은시세",
    unitName: "1돈(3.75g)",
    suffix: "/돈",
    currency: "KRW",
    usd: { label: "국제 은 (달러/온스)", suffix: "/oz" },
    needsFx: true,
    investPhrase: "은에 투자했다면",
    marketHref: "/silver",
    marketLabel: "오늘 은시세",
    note: "은 1돈 가격은 국제 은 선물(COMEX, 달러/온스) 종가에 같은 날 원/달러 환율을 곱해 1돈(3.75g)으로 환산한 값입니다. 부가세·매장 수수료가 빠진 추정치입니다.",
    keywords: ["과거 은시세", "은값 역대 최고가", "연도별 은값"],
  },
];

const BY_ID = new Map(HISTORY_ASSETS.map((a) => [a.id, a]));

export function historyAsset(id: string): HistoryAssetDef | undefined {
  return BY_ID.get(id as HistoryAssetId);
}

export const HISTORY_ASSET_IDS: HistoryAssetId[] = HISTORY_ASSETS.map((a) => a.id);

/** Fixed amount of the programmatic what-if pages. */
export const WHAT_IF_AMOUNT = 1_000_000;

export const historyPath = (id: string, year?: number) => (year ? `/history/${id}/${year}` : `/history/${id}`);
export const whatIfPath = (id: string, year: number) => `/what-if/${id}/${year}`;

/** "2020년 금시세", "2015년 달러 환율", "2017년 비트코인 가격" */
export function yearTitle(a: HistoryAssetDef, year: number): string {
  return `${year}년 ${a.priceName}`;
}

/** "2018년 비트코인 100만원, 지금 얼마?" */
export function whatIfTitle(a: HistoryAssetDef, year: number): string {
  return `${year}년 ${a.name} 100만원, 지금 얼마?`;
}

/**
 * Internal links for hubs and other pages (stable, data-independent).
 * `href`, `label`, `desc` match RelatedLinks' `extra` shape.
 */
export const HISTORY_LINKS: Array<{ href: string; label: string; desc: string }> = [
  { href: "/history", label: "과거 시세 조회", desc: "날짜별 금값·환율·비트코인·코스피 종가 찾기" },
  { href: "/what-if", label: "그때 투자했더라면?", desc: "과거 투자 수익률 시뮬레이터" },
  { href: "/history/gold", label: "금시세 과거 시세", desc: "금 1돈 역대 최고가·연도별 금값" },
  { href: "/history/usd", label: "달러 환율 과거 시세", desc: "연도별 원/달러 환율 평균·고점·저점" },
  { href: "/history/bitcoin", label: "비트코인 과거 가격", desc: "비트코인 역대 최고가와 연도별 등락률" },
  { href: "/history/kospi", label: "코스피 과거 지수", desc: "연도별 코스피 고점·저점·연간 등락률" },
];
