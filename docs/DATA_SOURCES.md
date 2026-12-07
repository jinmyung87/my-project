# 데이터 출처와 라이선스 (DATA_SOURCES)

기준일: 2026-12-07. 코드 기준 위치: `src/lib/sources/*`(수집·정규화), `src/lib/data/cached.ts`(캐시·대체), `src/lib/data/market.ts`(페이지용 집계).

> **상용 오픈 전 필수:** 아래 무료·공개 엔드포인트 대부분은 상업적 재배포를 허용하지 않거나 조건이 불명확합니다. 광고·유료 멤버십으로 수익을 내기 전에 라이선스 데이터로 바꾸거나 각 제공처의 상업 이용 허락을 받아야 합니다.

## 1. 소스별 요약

| 소스 | 엔드포인트 | 쓰는 데이터 | 캐시(cacheLife) | 출처 표기 |
|---|---|---|---|---|
| Yahoo Finance | `query1/query2.finance.yahoo.com` (spark·chart·screener) | 주가지수, 국내·미국 주식, 금·은 선물, 주요 환율, 달러인덱스, 미 국채 금리, WTI, VIX, 10년 일봉 | 시세 `minutes`(약 1분) · 급등락 스크리너 약 5분 · 10년 장기 `hours` | 페이지 하단 출처 표기 |
| CoinGecko | `api.coingecko.com/api/v3` (markets·global·trending) | 코인 상위 100 시세·시총·거래대금, 전체 시총·도미넌스, 인기 검색 코인 | markets `minutes` · global·trending 약 5분 | **"Data by CoinGecko"** 표기 필요 |
| 업비트 Open API | `api.upbit.com/v1` (market/all·ticker·candles/days) | 원화마켓 현재가·거래대금, 일봉(최대 200일), 유의 종목 | 마켓 목록 `hours` · 티커 `minutes` · 일봉 약 5~10분 | 데이터 출처로만 서술(거래소 홍보 아님) |
| Alternative.me | `api.alternative.me/fng/` | 공포·탐욕 지수 90일 | `hours` | "Crypto Fear & Greed Index" 표기 |
| ExchangeRate-API | `open.er-api.com/v6/latest/USD` | Yahoo 에 없는 통화의 기준 환율(하루 1회 갱신) | `hours` | "Rates By Exchange Rate API" 표기 |
| gold-api.com | `api.gold-api.com/price/XAU`, `XAG` | 국제 금·은 현물(선물 시세 보조) | `minutes` | 페이지 하단 출처 표기 |

화면의 출처·갱신 주기 표는 `src/app/about/_lib/sources.ts` 에 있으며, cacheLife 를 바꾸면 그 파일도 함께 고칩니다.

## 2. 대체 데이터(스냅샷) 방식

- 모든 외부 호출은 `withFallback(key, fn)` 으로 감싸져 있습니다. 실패(타임아웃·4xx·5xx·429)하면 `src/lib/data/snapshot.json` 의 같은 키 값을 쓰고, 화면에 '지연 데이터' 배지가 뜹니다.
- 스냅샷에 키가 없으면 해당 블록만 "데이터를 불러오지 못했습니다" 안내로 바뀌고 페이지는 계속 렌더됩니다.
- `MARKET_DATA_OFFLINE=1` 이면 외부 호출 없이 스냅샷만 씁니다(오프라인 빌드·테스트).
- 스냅샷 갱신: `npm run snapshot` (`scripts/build-snapshot.ts`). 업비트 일봉은 용량 때문에 주요 코인 몇 개만 담깁니다.
- 업비트 일봉은 빌드 때 코인 100개 페이지가 동시에 요청해 429(요청 한도)가 날 수 있어, 429 에는 무작위 지연을 둔 재시도(최대 4회)를 합니다(`src/lib/sources/http.ts`).

## 3. 추정치 산식 (화면에 '추정' 표기)

| 항목 | 산식 | 상수 위치 |
|---|---|---|
| 금 1돈 국제시세 환산가 | 국제 금(USD/oz) × 원/달러 ÷ 31.1034768 × 3.75 | `TROY_OZ_GRAMS`, `DON_GRAMS` (`universe.ts`) |
| 금 살 때·팔 때 예상 범위 | 환산가 × (살 때 1.13~1.19, 팔 때 0.92~0.99) — 부가세 10%·매입 수수료 반영 추정 | `GOLD_RETAIL` |
| 금·은 시가총액 | 지상 재고 추정(금 약 220,000톤, 은 약 1,750,000톤) × 현물가 | `GOLD_ABOVE_GROUND_TONNES`, `SILVER_ABOVE_GROUND_TONNES` |
| 한국 기업 시가총액 | 상장주식수(보통주, 추정) × 현재가 | `KR_STOCKS[].shares` — 증자·소각 시 갱신 필요 |
| 은행 현찰 살 때·팔 때 | 매매기준율 × (1 ± 통상 스프레드) | `CURRENCIES[].cashSpread`·`wireSpread` (`universe.ts`) |
| 김치프리미엄 | 업비트 원화가 ÷ (글로벌 USD 가격 × 원/달러) − 1 | `market.ts` (kimchiPct) |

## 4. 상업적 이용 제한과 상용 전환 후보

| 현재 소스 | 문제 | 전환 후보 |
|---|---|---|
| Yahoo Finance (비공식 엔드포인트) | 공개 API 가 아니며 상업적 재배포 권리 없음 | 국내 주식·지수: **KRX 정보데이터시스템·코스콤** 시세 라이선스, **한국투자증권 KIS Developers** API(약관 확인). 해외 주식·지수·금리: 유료 시세 피드(예: Twelve Data, Polygon, Refinitiv 등) |
| CoinGecko 무료 API | 무료 플랜은 출처 표기 조건, 상업 이용·호출량 제한 | CoinGecko 유료 플랜 또는 다른 유료 코인 시세 피드 |
| 업비트 Open API | 시세의 상업적 표시·재배포 허용 범위 확인 필요 | 업비트(두나무)와 데이터 이용 협의 |
| ExchangeRate-API 무료 | 무료 플랜 약관(출처 표기·상업 이용) 확인 필요 | 서울외국환중개 고시 환율 이용 계약, 유료 FX 피드 |
| gold-api.com | 약관 확인 필요 | 유료 금·은 시세 피드, KRX 금시장 시세 라이선스 |
| data.go.kr 금융위원회 API(미사용) | 공공누리 제4유형(출처표시·상업적 이용금지·변경금지)이라 그대로는 상업 이용 불가 | — |

추가 주의:
- 저장소가 공개 상태라면 `src/lib/data/snapshot.json` 자체가 원천 데이터의 재배포가 될 수 있습니다. 상용 전에는 저장소를 비공개로 바꾸거나 스냅샷을 라이선스 데이터로 교체하세요.
- 계약 비용은 확인되지 않았습니다(docs/STRATEGY.md '미확인 항목'). 수익 모델에서 가장 큰 미지수입니다.
