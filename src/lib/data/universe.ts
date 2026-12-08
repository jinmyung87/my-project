/**
 * Static reference data: symbols, Korean names, constants.
 * Numbers marked "estimate" must be shown with an "추정" label in the UI.
 */
import type { CurrencyDef, LongHistoryKey } from "../types";

/* ───────────────────────────── Gold & commodities ───────────────────────────── */

export const TROY_OZ_GRAMS = 31.1034768;
/** 1돈 = 3.75g */
export const DON_GRAMS = 3.75;
/** Above-ground gold stock (tonnes). Estimate based on World Gold Council (~216,265t at end-2024) + mine supply. */
export const GOLD_ABOVE_GROUND_TONNES = 220_000;
/** Above-ground silver stock (tonnes). Rough estimate — sources vary widely. */
export const SILVER_ABOVE_GROUND_TONNES = 1_750_000;
/**
 * Rough retail multipliers vs. the international-price-converted 1돈 value (estimate):
 * 살 때 includes VAT 10% + dealer margin; 팔 때 reflects dealer buy-back discount/domestic premium.
 */
export const GOLD_RETAIL = { buyLow: 1.13, buyHigh: 1.19, sellLow: 0.92, sellHigh: 0.99 } as const;
/**
 * Silver bar (실버바) retail multipliers vs. the international-price-converted value (estimate).
 * 살 때 = VAT 10% × (1 + typical dealer/fabrication premium ~8~20%; small bars carry higher premiums);
 * 팔 때 = dealer buy-back, usually below the converted price (VAT is not refunded).
 */
export const SILVER_RETAIL = { buyLow: 1.19, buyHigh: 1.32, sellLow: 0.8, sellHigh: 0.92 } as const;
/** Platinum / palladium bar retail multipliers (estimate; thinner domestic market → wider spreads). */
export const PGM_RETAIL = { buyLow: 1.18, buyHigh: 1.3, sellLow: 0.82, sellHigh: 0.94 } as const;

/* ───────────────────────────── FX ───────────────────────────── */

export const CURRENCIES: CurrencyDef[] = [
  { code: "USD", name: "미국 달러", country: "미국", flag: "🇺🇸", unit: 1, cashSpread: 0.0175, wireSpread: 0.01, slug: "usd", yahooCross: "KRW=X", keywords: ["달러 환율", "달러시세", "원달러 환율", "미국 달러 환율", "달러 환전"] },
  { code: "JPY", name: "일본 엔", country: "일본", flag: "🇯🇵", unit: 100, cashSpread: 0.0175, wireSpread: 0.01, slug: "jpy", yahooCross: "JPYKRW=X", keywords: ["엔화 환율", "엔화시세", "100엔 환율", "엔화 환전", "일본 환율"] },
  { code: "EUR", name: "유로", country: "유럽연합", flag: "🇪🇺", unit: 1, cashSpread: 0.0199, wireSpread: 0.01, slug: "eur", yahooCross: "EURKRW=X", keywords: ["유로 환율", "유로화 환율", "유로 환전"] },
  { code: "CNY", name: "중국 위안", country: "중국", flag: "🇨🇳", unit: 1, cashSpread: 0.05, wireSpread: 0.01, slug: "cny", yahooPerUsd: "CNY=X", keywords: ["위안화 환율", "중국 환율", "위안 환전"] },
  { code: "GBP", name: "영국 파운드", country: "영국", flag: "🇬🇧", unit: 1, cashSpread: 0.0197, wireSpread: 0.01, slug: "gbp", yahooCross: "GBPKRW=X", keywords: ["파운드 환율", "영국 환율"] },
  { code: "HKD", name: "홍콩 달러", country: "홍콩", flag: "🇭🇰", unit: 1, cashSpread: 0.0197, wireSpread: 0.01, slug: "hkd", yahooCross: "HKDKRW=X", keywords: ["홍콩 달러 환율", "홍콩 환율"] },
  { code: "TWD", name: "대만 달러", country: "대만", flag: "🇹🇼", unit: 1, cashSpread: 0.08, wireSpread: 0.02, slug: "twd", yahooCross: "TWDKRW=X", keywords: ["대만 달러 환율", "대만 환율", "대만 환전"] },
  { code: "THB", name: "태국 바트", country: "태국", flag: "🇹🇭", unit: 1, cashSpread: 0.06, wireSpread: 0.02, slug: "thb", yahooCross: "THBKRW=X", keywords: ["바트 환율", "태국 환율", "태국 환전"] },
  { code: "VND", name: "베트남 동", country: "베트남", flag: "🇻🇳", unit: 100, cashSpread: 0.1, wireSpread: 0.03, slug: "vnd", yahooPerUsd: "VND=X", keywords: ["베트남 동 환율", "베트남 환율", "베트남 환전"] },
  { code: "PHP", name: "필리핀 페소", country: "필리핀", flag: "🇵🇭", unit: 1, cashSpread: 0.08, wireSpread: 0.03, slug: "php", yahooPerUsd: "PHP=X", keywords: ["페소 환율", "필리핀 환율"] },
  { code: "AUD", name: "호주 달러", country: "호주", flag: "🇦🇺", unit: 1, cashSpread: 0.0197, wireSpread: 0.01, slug: "aud", yahooCross: "AUDKRW=X", keywords: ["호주 달러 환율", "호주 환율"] },
  { code: "CAD", name: "캐나다 달러", country: "캐나다", flag: "🇨🇦", unit: 1, cashSpread: 0.0197, wireSpread: 0.01, slug: "cad", yahooCross: "CADKRW=X", keywords: ["캐나다 달러 환율", "캐나다 환율"] },
  { code: "CHF", name: "스위스 프랑", country: "스위스", flag: "🇨🇭", unit: 1, cashSpread: 0.0197, wireSpread: 0.01, slug: "chf", yahooCross: "CHFKRW=X", keywords: ["스위스 프랑 환율"] },
  { code: "SGD", name: "싱가포르 달러", country: "싱가포르", flag: "🇸🇬", unit: 1, cashSpread: 0.0199, wireSpread: 0.01, slug: "sgd", yahooCross: "SGDKRW=X", keywords: ["싱가포르 달러 환율", "싱가포르 환율"] },
];

export function currencyBySlug(slug: string): CurrencyDef | undefined {
  return CURRENCIES.find((c) => c.slug === slug.toLowerCase());
}

/* ───────────────────────────── Indices & macro (Yahoo symbols) ───────────────────────────── */

export interface SymbolDef {
  key: string;
  symbol: string;
  name: string;
  currency: string;
  /** short explanation used in tooltips/glossary */
  desc?: string;
}

export const INDICES: SymbolDef[] = [
  { key: "kospi", symbol: "^KS11", name: "코스피", currency: "pt", desc: "유가증권시장 대표 지수" },
  { key: "kosdaq", symbol: "^KQ11", name: "코스닥", currency: "pt", desc: "기술·성장주 중심 시장 지수" },
  { key: "spx", symbol: "^GSPC", name: "S&P 500", currency: "pt", desc: "미국 대형주 500개 지수" },
  { key: "nasdaq", symbol: "^IXIC", name: "나스닥", currency: "pt", desc: "미국 기술주 중심 지수" },
  { key: "dow", symbol: "^DJI", name: "다우존스", currency: "pt", desc: "미국 우량주 30개 지수" },
  { key: "sox", symbol: "^SOX", name: "필라델피아 반도체", currency: "pt", desc: "미국 반도체 업종 지수 — 삼성전자·SK하이닉스 선행지표" },
  { key: "nikkei", symbol: "^N225", name: "니케이225", currency: "pt", desc: "일본 대표 지수" },
  { key: "vix", symbol: "^VIX", name: "VIX 공포지수", currency: "pt", desc: "S&P500 옵션 기반 변동성 지수, 높을수록 불안" },
];

export const MACRO: SymbolDef[] = [
  { key: "usdkrw", symbol: "KRW=X", name: "원/달러 환율", currency: "KRW" },
  { key: "dxy", symbol: "DX-Y.NYB", name: "달러인덱스", currency: "pt", desc: "주요 6개 통화 대비 달러 가치" },
  { key: "us10y", symbol: "^TNX", name: "미 국채 10년물 금리", currency: "%", desc: "글로벌 자산 가격의 기준 금리" },
  { key: "gold", symbol: "GC=F", name: "국제 금 (COMEX)", currency: "USD" },
  { key: "silver", symbol: "SI=F", name: "국제 은 (COMEX)", currency: "USD" },
  { key: "platinum", symbol: "PL=F", name: "국제 백금 (NYMEX)", currency: "USD" },
  { key: "palladium", symbol: "PA=F", name: "국제 팔라듐 (NYMEX)", currency: "USD" },
  { key: "wti", symbol: "CL=F", name: "WTI 원유", currency: "USD" },
  { key: "btcusd", symbol: "BTC-USD", name: "비트코인 (USD)", currency: "USD" },
];

export const LONG_HISTORY: Record<LongHistoryKey, { symbol: string; name: string }> = {
  btc: { symbol: "BTC-USD", name: "비트코인" },
  gold: { symbol: "GC=F", name: "국제 금" },
  usdkrw: { symbol: "KRW=X", name: "원/달러 환율" },
  kospi: { symbol: "^KS11", name: "코스피" },
  spx: { symbol: "^GSPC", name: "S&P 500" },
  // Added for /history and /what-if (same batched spark request; ETH-USD starts 2017-11).
  nasdaq: { symbol: "^IXIC", name: "나스닥" },
  eth: { symbol: "ETH-USD", name: "이더리움" },
  jpykrw: { symbol: "JPYKRW=X", name: "원/엔 환율" },
  silver: { symbol: "SI=F", name: "국제 은" },
};

/* ───────────────────────────── Korean stocks ───────────────────────────── */

export interface KrStockDef {
  code: string;
  symbol: string; // Yahoo symbol
  name: string;
  sector: string;
  /** common shares outstanding — ESTIMATE used for 추정 시가총액 */
  shares: number;
}

/**
 * Korean large caps. Share counts are approximate (common shares, estimate) and should be refreshed
 * from an official source (KRX / data.go.kr 금융위원회_주식시세정보) before commercial use.
 */
export const KR_STOCKS: KrStockDef[] = [
  { code: "005930", symbol: "005930.KS", name: "삼성전자", sector: "반도체", shares: 5_869_000_000 },
  { code: "000660", symbol: "000660.KS", name: "SK하이닉스", sector: "반도체", shares: 728_002_365 },
  { code: "373220", symbol: "373220.KS", name: "LG에너지솔루션", sector: "2차전지", shares: 234_000_000 },
  { code: "207940", symbol: "207940.KS", name: "삼성바이오로직스", sector: "바이오", shares: 71_174_000 },
  { code: "005380", symbol: "005380.KS", name: "현대차", sector: "자동차", shares: 204_000_000 },
  { code: "012450", symbol: "012450.KS", name: "한화에어로스페이스", sector: "방산", shares: 56_000_000 },
  { code: "000270", symbol: "000270.KS", name: "기아", sector: "자동차", shares: 393_000_000 },
  { code: "068270", symbol: "068270.KS", name: "셀트리온", sector: "바이오", shares: 217_000_000 },
  { code: "105560", symbol: "105560.KS", name: "KB금융", sector: "금융", shares: 382_000_000 },
  { code: "034020", symbol: "034020.KS", name: "두산에너빌리티", sector: "원전·에너지", shares: 640_561_146 },
  { code: "035420", symbol: "035420.KS", name: "NAVER", sector: "인터넷", shares: 156_000_000 },
  { code: "055550", symbol: "055550.KS", name: "신한지주", sector: "금융", shares: 489_000_000 },
  { code: "329180", symbol: "329180.KS", name: "HD현대중공업", sector: "조선", shares: 88_773_116 },
  { code: "028260", symbol: "028260.KS", name: "삼성물산", sector: "지주·건설", shares: 170_000_000 },
  { code: "012330", symbol: "012330.KS", name: "현대모비스", sector: "자동차부품", shares: 91_000_000 },
  { code: "042660", symbol: "042660.KS", name: "한화오션", sector: "조선", shares: 306_413_394 },
  { code: "032830", symbol: "032830.KS", name: "삼성생명", sector: "보험", shares: 200_000_000 },
  { code: "010130", symbol: "010130.KS", name: "고려아연", sector: "비철금속", shares: 18_660_000 },
  { code: "035720", symbol: "035720.KS", name: "카카오", sector: "인터넷", shares: 442_000_000 },
  { code: "005490", symbol: "005490.KS", name: "POSCO홀딩스", sector: "철강·소재", shares: 82_000_000 },
  { code: "086790", symbol: "086790.KS", name: "하나금융지주", sector: "금융", shares: 284_000_000 },
  { code: "000810", symbol: "000810.KS", name: "삼성화재", sector: "보험", shares: 46_000_000 },
  { code: "009540", symbol: "009540.KS", name: "HD한국조선해양", sector: "조선", shares: 70_773_116 },
  { code: "402340", symbol: "402340.KS", name: "SK스퀘어", sector: "지주", shares: 132_000_000 },
  { code: "138040", symbol: "138040.KS", name: "메리츠금융지주", sector: "금융", shares: 186_000_000 },
  { code: "015760", symbol: "015760.KS", name: "한국전력", sector: "유틸리티", shares: 641_964_077 },
  { code: "010140", symbol: "010140.KS", name: "삼성중공업", sector: "조선", shares: 880_000_000 },
  { code: "064350", symbol: "064350.KS", name: "현대로템", sector: "방산·철도", shares: 109_142_293 },
  { code: "051910", symbol: "051910.KS", name: "LG화학", sector: "화학", shares: 70_592_343 },
  { code: "033780", symbol: "033780.KS", name: "KT&G", sector: "필수소비재", shares: 118_000_000 },
  { code: "259960", symbol: "259960.KS", name: "크래프톤", sector: "게임", shares: 47_800_000 },
  { code: "316140", symbol: "316140.KS", name: "우리금융지주", sector: "금융", shares: 742_000_000 },
  { code: "066570", symbol: "066570.KS", name: "LG전자", sector: "전자", shares: 162_000_000 },
  { code: "006400", symbol: "006400.KS", name: "삼성SDI", sector: "2차전지", shares: 80_600_000 },
  { code: "096770", symbol: "096770.KS", name: "SK이노베이션", sector: "에너지", shares: 151_000_000 },
  { code: "017670", symbol: "017670.KS", name: "SK텔레콤", sector: "통신", shares: 214_000_000 },
  { code: "018260", symbol: "018260.KS", name: "삼성에스디에스", sector: "IT서비스", shares: 77_377_800 },
  { code: "003550", symbol: "003550.KS", name: "LG", sector: "지주", shares: 157_000_000 },
  { code: "323410", symbol: "323410.KS", name: "카카오뱅크", sector: "금융", shares: 477_000_000 },
  { code: "196170", symbol: "196170.KQ", name: "알테오젠", sector: "바이오", shares: 53_400_000 },
  { code: "247540", symbol: "247540.KQ", name: "에코프로비엠", sector: "2차전지", shares: 97_800_000 },
  { code: "086520", symbol: "086520.KQ", name: "에코프로", sector: "2차전지", shares: 133_000_000 },
  { code: "028300", symbol: "028300.KQ", name: "HLB", sector: "바이오", shares: 131_000_000 },
  { code: "277810", symbol: "277810.KQ", name: "레인보우로보틱스", sector: "로봇", shares: 19_400_000 },
];

/* ───────────────────────────── US / world extras ───────────────────────────── */

/** Korean names for frequently searched US large caps (Yahoo symbol → name) */
export const US_NAMES_KO: Record<string, string> = {
  AAPL: "애플",
  MSFT: "마이크로소프트",
  NVDA: "엔비디아",
  GOOGL: "알파벳(구글)",
  GOOG: "알파벳(구글) C",
  AMZN: "아마존",
  META: "메타",
  TSLA: "테슬라",
  AVGO: "브로드컴",
  TSM: "TSMC",
  "BRK-A": "버크셔 해서웨이",
  "BRK-B": "버크셔 해서웨이",
  LLY: "일라이 릴리",
  JPM: "JP모건",
  V: "비자",
  MA: "마스터카드",
  WMT: "월마트",
  ORCL: "오라클",
  XOM: "엑슨모빌",
  UNH: "유나이티드헬스",
  NFLX: "넷플릭스",
  COST: "코스트코",
  PLTR: "팔란티어",
  AMD: "AMD",
  INTC: "인텔",
  MU: "마이크론",
  ASML: "ASML",
  JNJ: "존슨앤드존슨",
  PG: "P&G",
  HD: "홈디포",
  BAC: "뱅크오브아메리카",
  KO: "코카콜라",
  ABBV: "애브비",
  CRM: "세일즈포스",
  SPCX: "스페이스X",
  ANT: "앤트로픽",
  COIN: "코인베이스",
  MSTR: "스트래티지",
};

/** Non-US mega caps priced in local currency (estimate shares) for the world ranking. */
export interface WorldExtraDef {
  key: string;
  symbol: string;
  name: string;
  nameEn: string;
  country: string;
  currency: string;
  /** units of local currency per USD, when pegged (SAR) — otherwise derived from Yahoo */
  usdPeg?: number;
  /** Yahoo symbol for local-currency-per-USD when not pegged */
  fxPerUsd?: string;
  shares: number; // estimate
}

export const WORLD_EXTRAS: WorldExtraDef[] = [
  { key: "aramco", symbol: "2222.SR", name: "사우디 아람코", nameEn: "Saudi Aramco", country: "SA", currency: "SAR", usdPeg: 3.75, shares: 241_900_000_000 },
  { key: "tencent", symbol: "0700.HK", name: "텐센트", nameEn: "Tencent", country: "CN", currency: "HKD", fxPerUsd: "HKD=X", shares: 9_150_000_000 },
];

/* ───────────────────────────── Crypto names ───────────────────────────── */

/** SEO-friendly Korean names (what Koreans actually search). Upbit names are used otherwise. */
export const COIN_NAME_KO: Record<string, string> = {
  BTC: "비트코인",
  ETH: "이더리움",
  XRP: "리플",
  USDT: "테더",
  BNB: "바이낸스코인",
  SOL: "솔라나",
  USDC: "USD코인",
  DOGE: "도지코인",
  TRX: "트론",
  ADA: "에이다",
  LINK: "체인링크",
  XLM: "스텔라루멘",
  SUI: "수이",
  AVAX: "아발란체",
  HBAR: "헤데라",
  BCH: "비트코인캐시",
  SHIB: "시바이누",
  DOT: "폴카닷",
  TON: "톤코인",
  LTC: "라이트코인",
  PEPE: "페페",
  UNI: "유니스왑",
  NEAR: "니어프로토콜",
  ETC: "이더리움클래식",
  APT: "앱토스",
  ICP: "인터넷컴퓨터",
  AAVE: "에이브",
  POL: "폴리곤",
  ARB: "아비트럼",
  ONDO: "온도파이낸스",
  ENA: "에테나",
  ALGO: "알고랜드",
  ATOM: "코스모스",
  FIL: "파일코인",
  HYPE: "하이퍼리퀴드",
  XMR: "모네로",
  ZEC: "지캐시",
  WLD: "월드코인",
  TAO: "비트텐서",
  CRO: "크로노스",
  XAUT: "테더골드",
  PAXG: "팍스골드",
  SEI: "세이",
  TRUMP: "오피셜 트럼프",
  BONK: "봉크",
  KAIA: "카이아",
  STX: "스택스",
  IMX: "이뮤터블엑스",
  SAND: "샌드박스",
  MANA: "디센트럴랜드",
  OP: "옵티미즘",
  INJ: "인젝티브",
  RENDER: "렌더",
  FET: "페치",
  VET: "비체인",
  JUP: "주피터",
  WIF: "도그위프햇",
  BGB: "비트겟토큰",
  OKB: "OKB",
  LEO: "레오",
  DAI: "다이",
  USDE: "에테나 USDe",
};

export const STABLECOINS = new Set([
  "USDT", "USDC", "USDS", "USDE", "DAI", "FDUSD", "PYUSD", "USD1", "RLUSD", "USDG", "TUSD", "USDD", "BUSD", "GHO", "FRAX", "USDX", "USD0", "SUSDS", "SUSDE", "USDF", "USDB", "USDTB", "BUIDL", "USYC", "USTB",
]);

/** Top coins we always prerender at build time */
export const PRERENDER_COIN_IDS = ["bitcoin", "ethereum", "ripple", "solana", "dogecoin", "tether", "cardano", "tron"];
