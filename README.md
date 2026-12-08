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
| `npm run vapid` | 웹 푸시 VAPID 키와 `CRON_SECRET` 을 새로 만들어 화면에 출력 (파일에 쓰지 않음) |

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
| 웹 푸시 | `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `CRON_SECRET`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | '브라우저를 닫아도 받기' 옵션 숨김 (탭이 열려 있을 때만 알림) |
| 개발 | `MARKET_DATA_OFFLINE=1` | 외부 호출 없이 스냅샷만 사용 |

## 배포 (Vercel 권장)

Next.js 16 의 Cache Components(`'use cache'`, 약 1분 재검증)를 그대로 지원하는 Vercel 이 가장 간단합니다.

1. GitHub 저장소를 Vercel 에 Import → Framework 는 Next.js 자동 감지.
2. Project Settings → Environment Variables 에 `.env.example` 의 값을 등록(최소 `NEXT_PUBLIC_SITE_URL`).
3. Domains 에서 커스텀 도메인 연결 후 `NEXT_PUBLIC_SITE_URL` 을 그 주소로 맞추고 다시 배포.
4. Node 버전은 22.x 이상으로 둡니다.

## 웹 푸시 설정 (브라우저를 닫아도 받는 알림)

`/alerts` 의 조건 알림은 기본적으로 **사이트 탭이 열려 있을 때만** 옵니다. 아래를 설정하면 알림 화면에 **'브라우저를 닫아도 받기 (웹 푸시)'** 옵션이 나타나고, 켠 사용자는 브라우저를 닫아도 알림을 받습니다(알림을 누르면 해당 시세·분석 페이지로 이동). 서버가 약 10분마다 조건을 확인합니다. 설정이 하나라도 빠지면 옵션은 보이지 않습니다.

1. **키 만들기**: `npm run vapid` → 출력된 4줄(`NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `CRON_SECRET`)을 로컬은 `.env.local`, 운영은 Vercel → Project Settings → Environment Variables 에 넣습니다. `VAPID_SUBJECT` 는 실제 연락 가능한 `mailto:이메일` 로 바꾸세요. 키는 한 번 정하면 바꾸지 마세요(바꾸면 기존 구독이 무효가 되고, 사용자가 다음에 방문할 때 자동으로 다시 등록됩니다).
2. **Upstash 무료 DB 만들기**: upstash.com 가입 → Redis → Create Database(지역은 서울/도쿄 등 가까운 곳) → 상세 화면의 **REST API** 탭에서 `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` 을 복사해 Vercel 환경변수에 넣습니다. 운영(production)에서는 Upstash 가 없으면 웹 푸시가 꺼집니다. 개발 중(`npm run dev`)에는 비워 두면 `.data/push.json` 파일에 저장합니다(git 제외).
3. **CRON_SECRET**: 1번에서 출력된 값(16자 이상 무작위 문자열)을 그대로 씁니다. 따로 만들려면 `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`.
4. **GitHub 저장소 Secrets**: 저장소 → Settings → Secrets and variables → Actions → New repository secret 으로 `SITE_URL`(예: `https://내도메인`, 끝에 `/` 없이)과 `CRON_SECRET`(서버와 같은 값)을 등록합니다. `.github/workflows/push-check.yml` 이 10분마다 `/api/push/check` 를 호출합니다.
   - 예약 실행은 **기본 브랜치(main)에 이 파일이 있어야** 동작합니다. GitHub 사정으로 몇 분~수십 분 늦거나 가끔 건너뛸 수 있습니다. 공개 저장소는 60일간 활동이 없으면 예약 실행이 자동으로 멈추니 Actions 탭에서 다시 켜 주세요.
   - Vercel Hobby(무료)의 Cron 은 하루 1회만 가능해서 쓰지 않습니다. 더 정확한 주기가 필요하면 Upstash QStash(무료 한도 있음)의 스케줄로 같은 주소를 `Authorization: Bearer <CRON_SECRET>` 헤더와 함께 호출해도 됩니다.
5. **배포 후 확인**
   - `curl https://내도메인/api/push/config` → `{"enabled":true,"publicKey":"..."}` 이면 켜진 것입니다.
   - `curl -H "Authorization: Bearer <CRON_SECRET>" https://내도메인/api/push/check` → `{"ok":true,"subscriptions":…,"sent":…}`. 비밀값 없이 부르면 401.
   - GitHub → Actions → push-check → Run workflow 로 수동 실행해 초록색인지 봅니다.
   - 안드로이드 크롬(또는 PC 크롬·엣지·파이어폭스)에서 `/alerts` → '브라우저를 닫아도 받기' 켜기 → 곧 닿을 가격으로 알림 만들기 → 브라우저를 닫고 10~20분 기다립니다.

알아 둘 점: iPhone·iPad 는 사파리에서 '홈 화면에 추가'한 앱에서만(iOS 16.4 이상) 받을 수 있습니다. 확인 주기가 약 10분이라 탭을 열어 둘 때(약 1분)보다 늦고, 15분 안에 전달되지 못한 알림은 버려집니다. 대체(스냅샷) 데이터로는 알림을 보내지 않습니다. Upstash 무료 한도(월 명령 수)를 넘지 않도록 구독 수 상한(`PUSH_MAX_SUBSCRIPTIONS`, 기본 5000)이 있습니다. 구독 요청에 IP 당 요청 수 제한은 없으니 호스팅(Vercel Firewall 등)에서 걸어 두세요.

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
