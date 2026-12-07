/**
 * Data-source register shown on /about (#data-sources) and /disclaimer (#data).
 * Cadence values mirror the cacheLife() settings in src/lib/data/cached.ts — update both together.
 */
export interface DataSourceInfo {
  name: string;
  /** attribution text required/recommended by the provider */
  attribution?: string;
  provides: string;
  cadence: string;
  note: string;
}

export const DATA_SOURCES: DataSourceInfo[] = [
  {
    name: "Yahoo Finance",
    provides: "주가지수, 국내·미국 주식, 국제 금·은 선물, 원/달러 등 주요 환율, 달러인덱스, 미 국채 금리, 10년 일별 장기 시세",
    cadence: "약 1분 캐시 (급등락 순위 약 5분, 10년 장기 시세 약 1시간)",
    note: "실시간 체결가가 아니며 거래소에 따라 지연된 값일 수 있습니다(지연 폭은 거래소별로 다름). 휴장일에는 직전 거래일 값이 표시됩니다.",
  },
  {
    name: "CoinGecko",
    attribution: "Data by CoinGecko",
    provides: "코인 시가총액 상위 100개 글로벌 시세, 전체 시가총액·도미넌스, 인기 검색 코인",
    cadence: "약 1분 캐시 (전체 시장·인기 검색 약 5분)",
    note: "여러 거래소 가격을 가중 평균한 값이라 개별 거래소 가격과 다릅니다.",
  },
  {
    name: "업비트 Open API",
    provides: "원화 마켓 현재가·거래대금, 일봉, 유의 종목 표시",
    cadence: "약 1분 캐시 (일봉 약 5~10분, 마켓 목록 약 1시간)",
    note: "업비트 원화 마켓 기준이며 다른 국내 거래소 가격과 다를 수 있습니다.",
  },
  {
    name: "Alternative.me",
    attribution: "Crypto Fear & Greed Index",
    provides: "가상자산 공포·탐욕 지수",
    cadence: "하루 1회 갱신되는 지수 (약 1시간 캐시)",
    note: "비트코인 중심의 심리 지표이며 가격 예측 지표가 아닙니다.",
  },
  {
    name: "ExchangeRate-API",
    attribution: "Rates By Exchange Rate API",
    provides: "일부 통화의 기준 환율 (Yahoo Finance 값이 없을 때의 보조 소스)",
    cadence: "제공처가 하루 1회 갱신 (약 1시간 캐시)",
    note: "하루 단위 값이므로 장중 변동이 반영되지 않습니다. 은행 고시 환율과 다릅니다.",
  },
  {
    name: "gold-api.com",
    provides: "국제 금·은 현물 가격 (선물 시세의 보조 소스)",
    cadence: "약 1분 캐시",
    note: "국제 현물 기준이며 국내 금은방·KRX 금시장 가격과 다릅니다.",
  },
];
