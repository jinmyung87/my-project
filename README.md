# 시세나침반 (SiseCompass)

금시세 · 달러 환율 · 비트코인 · 코인 · 주식 · 시가총액 순위 · 급등 종목을 보여 주는 한국어 시세·분석 사이트입니다.
시세만 보여 주지 않고 모든 페이지가 세 질문에 숫자로 답합니다.

1. **왜 움직였나** — 예: 오늘 금 1돈 변화 = 국제 금값 효과 + 환율 효과
2. **어디로 향하나** — 추세 진단 점수(−100~100). 매수·매도 권유가 아닙니다.
3. **내게 어떤 영향인가** — 여행 환전 100만원, 돌반지 팔 때, 해외직구, 김치프리미엄 등

사업 전략은 [docs/STRATEGY.md](docs/STRATEGY.md), 데이터 출처·라이선스는 [docs/DATA_SOURCES.md](docs/DATA_SOURCES.md), 진행 상황은 [docs/PROGRESS.md](docs/PROGRESS.md) 에 있습니다.

## 페이지

| 경로 | 내용 |
|---|---|
| `/` | 오늘의 시세와 방향 (분야별 카드, 3줄 요약, 지금 핫한 TOP 5) |
| `/gold` | 오늘 금시세 — 1돈 환산가, 살 때·팔 때 예상 범위, 금 계산기 |
| `/exchange`, `/exchange/[통화]` | 달러 환율과 14개 통화(엔·유로·위안·동 등) — 현찰 살 때·팔 때, 환전 타이밍 미터, 환전 계산기 |
| `/bitcoin` | 비트코인 시세 — 원화·달러 가격, 김치프리미엄, 공포탐욕지수, 반감기 |
| `/crypto`, `/crypto/[id]` | 코인 시세 TOP 100과 코인별 페이지 |
| `/stocks` | 코스피·코스닥·나스닥·S&P500과 시총 상위 종목 |
| `/market-cap` | 세계 자산·미국·한국(추정)·코인 시가총액 순위 |
| `/trending` | 급등 코인·주식 (거래대금·검색 급상승, 숫자 근거만) |
| `/briefing` | 매일 시장 브리핑 (RSS: `/rss.xml`) |
| `/premium` | 프리미엄 멤버십 (결제 연동 전 — 7일 데모) |
| `/about`, `/terms`, `/privacy`, `/disclaimer` | 소개·방법론, 이용약관, 개인정보처리방침, 투자 유의·광고 고지 (법적 문서는 초안) |

검색엔진용: `/sitemap.xml`, `/robots.txt`, `/manifest.webmanifest`, 페이지별 OG 이미지.

## 로컬 실행

필요한 것: **Node.js 22.13 이상의 22.x, 24.x, 또는 26 이상**(23·25 같은 홀수 버전 불가), Git.

```bash
git clone <저장소 주소> sisecompass
cd sisecompass
npm ci
npm run dev        # http://localhost:3000
```

- Windows: 한글·공백이 없는 경로(예: `C:\dev`)를 권장하며, OneDrive 로 동기화되는 바탕 화면·문서 폴더는 피하세요(`EPERM`·`EBUSY` 오류 원인).
- PowerShell 에서 환경변수를 줄 때: `$env:MARKET_DATA_OFFLINE="1"; npm run build; Remove-Item Env:MARKET_DATA_OFFLINE`
- 운영 모드: `npm run build` 후 `npm run start`.
- 외부 API 가 실패해도 정상 동작합니다. `src/lib/data/snapshot.json` 의 대체 데이터가 쓰이고 화면에 '지연 데이터'가 표시됩니다.

### npm 스크립트

| 명령 | 설명 |
|---|---|
| `npm run dev` | 개발 서버 |
| `npm run build` / `npm run start` | 운영 빌드 / 운영 서버 |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript 검사 (먼저 `npx next typegen`) |
| `npm test` | Vitest 단위 테스트 |
| `npm run snapshot` | 대체 데이터(`snapshot.json`) 갱신 — 인터넷 필요 |

## 환경변수

`.env.example` 을 `.env.local` 로 복사해 채웁니다. 전체 목록과 설명은 [.env.example](.env.example) 에 있습니다.

| 분류 | 변수 | 비우면 |
|---|---|---|
| 사이트 | `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_CONTACT_EMAIL` | 예시 주소가 canonical·sitemap 에 들어감 (**운영 전 필수**) |
| 사업자 | `NEXT_PUBLIC_COMPANY_NAME`, `_CEO`, `_BIZNO`, `_MAILORDER`, `_ADDRESS` | "(입력 필요)" 표시 |
| 광고 | `NEXT_PUBLIC_ADSENSE_CLIENT`, `NEXT_PUBLIC_ADSENSE_SLOT_*`, `NEXT_PUBLIC_ADFIT_UNIT_*`, `NEXT_PUBLIC_SHOW_AD_PLACEHOLDERS` | 광고 자리표시 상자 |
| 제휴 | `NEXT_PUBLIC_AFF_{GOLD,FX,CRYPTO,STOCKS}_{URL,NAME,REVIEW_NO,BILLING}` | 제휴 카드 숨김·자리표시 |
| 분석·검색 등록 | `NEXT_PUBLIC_GA4_ID`, `NEXT_PUBLIC_NAVER_ANALYTICS_ID`, `NEXT_PUBLIC_NAVER_SITE_VERIFICATION`, `NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION` | 수집·인증 태그 없음 |
| 채널 | `NEXT_PUBLIC_KAKAO_CHANNEL_URL`, `NEXT_PUBLIC_TELEGRAM_URL` | 링크 숨김 |
| 서버 전용 | `NEWSLETTER_WEBHOOK_URL`, `NEWSLETTER_WEBHOOK_SECRET` | 구독 신청을 저장하지 않는 데모 모드 |
| 서버 전용 | `COINGECKO_DEMO_API_KEY` | 무료 한도로 호출 |
| 개발 | `MARKET_DATA_OFFLINE=1` | 외부 호출 없이 스냅샷만 사용 |

## 배포 (Vercel 권장)

Next.js 16 의 Cache Components(`'use cache'`, 약 1분 재검증)를 그대로 지원하는 Vercel 이 가장 간단합니다.

1. GitHub 저장소를 Vercel 에 Import → Framework 는 Next.js 자동 감지.
2. Project Settings → Environment Variables 에 `.env.example` 의 값을 등록(최소 `NEXT_PUBLIC_SITE_URL`).
3. Domains 에서 커스텀 도메인 연결 후 `NEXT_PUBLIC_SITE_URL` 을 그 주소로 맞추고 다시 배포.
4. Node 버전은 22.x 이상으로 둡니다.

## 검색엔진 등록

1. **네이버 서치어드바이저**(searchadvisor.naver.com): 사이트 등록 → HTML 태그 방식의 content 값을 `NEXT_PUBLIC_NAVER_SITE_VERIFICATION` 에 넣고 배포 → 소유 확인 → 요청 > 사이트맵 제출에 `https://<도메인>/sitemap.xml`, RSS 제출에 `https://<도메인>/rss.xml`.
2. **구글 서치콘솔**: URL 접두어 속성 추가 → HTML 태그 값을 `NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION` 에 → 확인 → Sitemaps 에 `sitemap.xml` 제출.
3. 등록 후 1~2주 동안 색인 현황과 수집 오류를 확인합니다.

## 데이터 지연·라이선스 주의

- 시세는 실시간 체결가가 아닙니다. 대부분 약 1분 캐시이며, 일부 환율은 하루 1회 갱신 값입니다.
- 지금 쓰는 무료·공개 엔드포인트는 상업적 이용 권리가 확인되지 않았습니다. **광고·유료 멤버십으로 수익을 내기 전에 라이선스 데이터로 바꿔야 합니다.** 후보와 상세는 [docs/DATA_SOURCES.md](docs/DATA_SOURCES.md).
- 모든 분석은 "추세 진단이며 투자 권유가 아닙니다". 유사투자자문업 신고 전에는 주식·ETF·지수 관련 유료 기능을 제공하지 않습니다.

## 폴더 구조

```
src/
  app/                    라우트 (페이지·OG 이미지·sitemap·robots·manifest·API)
    api/subscribe         뉴스레터 신청 API
    api/premium/analogs   프리미엄 유사 국면 통계 API (코인·환율·금만)
  components/
    market/ ui/ premium/ monetization/ retention/ layout/ seo/   UI 키트 (카탈로그: components/README.md)
    tools/                계산기 4종 (카탈로그: components/tools/README.md)
  lib/
    site.ts               브랜드·메뉴·요금제·광고 설정 (브랜드 문자열은 여기서만)
    format.ts             숫자·날짜 포맷 (조·억·만, %, KST)
    sources/              제공처별 수집·정규화 (Next 의존 없음)
    data/                 캐시 래퍼, 페이지용 집계, 대체 스냅샷, 종목·통화 유니버스
    analysis/             지표·추세 진단·유사 국면·원인 분해 (순수 함수, 테스트 있음)
    analysis/content/     페이지별 문장 생성기 (데이터로만 계산)
scripts/build-snapshot.ts 대체 데이터 생성
docs/                     전략·리서치·데이터 출처·진행판
```
