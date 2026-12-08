# 입찰알리미: 나라장터 입찰공고 검색 + 맞춤 알림 (메인 서비스)

## 왜 이 아이템인가
- **돈을 낼 이유:** 나라장터 조달기업은 63만 개입니다(2025년 기준). 공고 하나를 놓치면 수천만 원짜리 계약을 놓칩니다. 같은 기능의 크몽 서비스가 30일 19,000원에 팔리고, 큰 업체(인포21C 등)는 유료로 운영 중입니다.
- **자주 들어올 이유:** 공고가 매일 수백~수천 건 올라옵니다. 업체는 매일 확인해야 합니다.
- **원가 0원:** 공공데이터포털 API(무료), Cloudflare(무료), 메일 발송 Resend(월 3,000통 무료)로 돌아갑니다.

## 수익 구조
| 무엇 | 누구 | 수익 |
|---|---|---|
| 공고 검색 + 공고별 상세 페이지 (자동 생성, 검색엔진 노출) | 매일 검색하는 업체 | 애드센스 광고 |
| 맞춤 이메일 알림: 매일 아침 7시 + 마감 48시간 전 | 바쁜 업체 | **7일 무료 → 30일 9,900원 (PayApp)** |

## 자동으로 돌아가는 것
- **매시 7분:** 물품·용역·공사 공고와 참가가능지역·면허제한을 수집합니다(API 하루 약 150회, 한도 1,000회).
- **매일 07:00 (한국 시간):** 구독자별로 조건(키워드·제외어·금액·소재지)에 맞는 새 공고와 마감 임박 공고를 메일로 보냅니다.
  - 소재지가 부산인 회사에는 "서울 업체만 참가 가능" 공고를 보내지 않습니다.
- **만료 3일 전:** 연장 안내 메일을 보냅니다.
- **결제:** PayApp 결제 완료 통보가 오면 이용 기간을 자동으로 30일 늘립니다. 환불되면 자동으로 차감합니다.
  - 조작된 통보는 거부하고, 같은 통보가 두 번 와도 한 번만 반영합니다.
- 공고마다 `/bid/공고번호` 페이지가 생기고 sitemap에 자동으로 등록됩니다. 검색 유입이 쌓이는 구조입니다.
- 검색 유입용 고정 주소도 자동으로 생깁니다: `/kind/용역`, `/region/부산`, `/k/청소`(업종 키워드, `src/pages.js` 의 `SEED_KEYWORDS`), `/c/분류명`.
- **매일 아침 발송 뒤 정리:** 마감 180일 지난 공고, 30일 지난 발송 기록, 확인 안 된 신청(7일), 미결제 주문의 휴대폰 번호(30일)를 지웁니다.

## 안전장치
- 이메일 확인과 수신 중단은 링크를 여는 것만으로는 실행되지 않고, 페이지의 버튼을 눌러야 실행됩니다(메일 보안 프로그램이 링크를 미리 열어도 안전).
- 무료 체험은 이메일당 한 번입니다. 수신 중단 후 다시 신청해도 체험이 다시 생기지 않습니다(이메일 원문 대신 복원할 수 없는 값만 1년 보관).
- 같은 주소로 확인 메일은 하루 3통까지만 나갑니다.
- 환불된 주문에 결제완료 통보가 늦게 다시 와도 기간이 늘지 않습니다.
- 정정 공고가 나오면 이전 차수는 목록·알림에서 빠지고, 취소 공고는 표시합니다.
- 메일 발송이 실패한 구독자는 다음 발송 때 같은 공고를 다시 받습니다.
- `BIZ_INFO`(사업자 정보)를 채우기 전에는 실제 결제 요청도, 알림 신청(이메일 주소 수집)도 받지 않습니다. 약관·개인정보처리방침에 운영자와 연락처가 비어 있는 상태로 개인정보를 받지 않기 위해서입니다(신청하면 '준비 중' 안내가 나옵니다. 내 PC 테스트 모드는 예외).
- `TRIAL_SALT`(임의의 긴 문자열)를 `wrangler secret put TRIAL_SALT` 로 넣어 두세요. 요청 횟수 제한과 방문 집계에서 IP 주소를 되돌릴 수 없게 바꾸는 데 씁니다. 없으면 `PAYAPP_LINKVAL` 을 쓰고, 둘 다 없으면 실행 중에만 쓰는 임의값을 써서 방문자 수가 실제보다 많게 세어지고 요청 횟수 제한이 느슨해집니다. `SITE_URL` 이 비어 있으면 아침 메일을 보내지 않습니다.
- 테스트 결제창(`/__mock/*`)은 내 PC(127.0.0.1)에서만 열립니다.

## 배포 (처음 한 번, 약 30분)
1. **공공데이터포털(data.go.kr) 가입**
   - "조달청_나라장터 입찰공고정보서비스"를 활용신청합니다(자동 승인).
   - 마이페이지에서 일반 인증키(Encoding)를 복사합니다.
2. **resend.com 가입**
   - 도메인을 인증하고 API 키를 발급받습니다.
3. **PayApp 판매자 가입**
   - 연동 정보 3개를 확인합니다: userid, linkkey, linkval.
   - 사업자 등록이 필요한지는 PayApp에 확인하세요.
4. **Cloudflare 배포** (본인 PC, Node.js 필요)
   ```bash
   cd bid && npm install
   npx wrangler login
   npx wrangler d1 create bid-alert                 # 출력된 database_id 를 wrangler.toml 에 붙여넣기
   npm run db:remote                                # 테이블 생성
   npx wrangler secret put G2B_SERVICE_KEY          # 1번 인증키
   npx wrangler secret put RESEND_API_KEY           # 2번 키
   npx wrangler secret put PAYAPP_USERID            # 3번 값들
   npx wrangler secret put PAYAPP_LINKKEY
   npx wrangler secret put PAYAPP_LINKVAL
   npx wrangler deploy
   ```
5. **wrangler.toml 수정 후 다시 배포**
   - `SITE_URL`(내 도메인), `MAIL_FROM` 을 채웁니다.
   - `BIZ_INFO`(사업자 정보)는 주소·전화가 저장소에 남지 않도록 비밀값으로 넣습니다: 대시보드 → Workers & Pages → bid-alert → Settings → Variables and Secrets → Add, Secret 체크. 값 형식은 `상호|대표|사업자등록번호|통신판매업신고번호|이메일|전화|주소` (신고 전이면 그 칸을 비워 `||`). `TRIAL_SALT`(임의의 긴 문자열)도 같은 방법으로 넣습니다. 이 값은 나중에 바꾸면 무료 체험 기록이 초기화되므로 한 번 정하면 그대로 둡니다.
   - 그 다음 `npx wrangler deploy` 를 다시 실행합니다.
6. **배포 후 확인**
   - Cloudflare 대시보드 → Workers → bid-alert → Triggers 에서 cron을 한 번 실행해 공고가 들어오는지 봅니다.
   - 본인 이메일로 알림을 신청하고, 1건 결제한 뒤 취소해 봅니다.
7. **검색엔진 등록**
   - 구글 서치콘솔과 네이버 서치어드바이저에 사이트를 등록하고 `/sitemap.xml` 을 제출합니다.
   - 소유확인 메타태그의 content 값을 `wrangler.toml` 의 `NAVER_VERIFY`, `GOOGLE_VERIFY` 에 넣고 다시 배포하면 확인됩니다.
   - 방문자가 생기면 애드센스를 신청하고, 승인되면 `ADSENSE_CLIENT` 를 입력합니다.
   - **도메인을 새로 연결할 때의 순서:** (1) 새 도메인을 Worker 에 연결하고 그 주소에서 `/` 가 열리는지 확인 → (2) `SITE_URL` 을 새 도메인으로 바꿔 배포 → (3) `CANONICAL_HOST` 에 새 도메인(예: `ipchal.kr`)을 넣고 배포(이때부터 workers.dev 주소가 새 도메인으로 301) → (4) 그 다음에 네이버·구글 소유확인과 `/sitemap.xml` 제출, `INDEXNOW_KEY` 입력. (1) 확인 전에 (3)을 먼저 하지 마세요. 곧 바꿀 주소(workers.dev)는 검색엔진에 등록하지 않는 편이 좋습니다.
   - `/sitemap.xml` 은 목록 파일이고, 실제 주소는 `/sitemap-pages.xml`(고정 페이지)과 `/sitemap-bids-1.xml`…(공고 상세, 진행 중 + 마감 후 30일 이내)에 들어 있습니다. 서치어드바이저·서치콘솔에는 `/sitemap.xml` 하나만 제출하면 됩니다.
   - `INDEXNOW_KEY`: 넣기 전에 네이버 서치어드바이저 문서에서 IndexNow 수신 주소(`searchadvisor.naver.com/indexnow`)가 그대로인지 한 번 확인하세요. 전송 실패는 수집을 막지 않고 logs 에 `indexnow` 경고로만 남습니다.
8. **이미 배포한 적이 있다면** `npm run db:remote` 를 한 번 더 실행합니다(체험 기록 테이블과 색인이 추가됩니다. 기존 데이터는 그대로입니다).

## 알아둘 한계
- Cloudflare 무료 플랜은 실행 1회당 DB 쿼리·외부 요청 수와 CPU 시간에 제한이 있습니다. 공고가 많은 날의 첫 수집이나 구독자가 수십 명을 넘는 아침 발송은 제한에 걸릴 수 있으니, 유료 고객이 생기면 Workers Paid(월 5달러) 전환을 검토하세요. 현재 수치는 Cloudflare 문서에서 확인하세요.
- 환불은 PayApp의 전액 취소만 자동 반영됩니다(이용 기간에서 30일을 빼고 고객에게 취소 안내 메일 발송). 환불정책은 '남은 기간 일할 환불'이므로, PayApp에서 부분 취소를 한 경우에는 이용 기간을 직접 줄이고 고객에게 직접 안내해야 합니다. 부분 취소 통보는 자동으로 반영되지 않습니다.
  ```bash
  # 예: PayApp 결제번호 12345678 건에서 환불한 일수(23일)만큼 이용 기간을 줄인다
  npx wrangler d1 execute bid-alert --remote --command "UPDATE subs SET paid_until = strftime('%Y-%m-%dT%H:%M:%fZ', julianday(paid_until) - 23) WHERE id = (SELECT sub_id FROM orders WHERE mul_no = '12345678')"
  ```
- 결제 기록(주문)은 5년이 지나면 아침 정리 작업에서 삭제됩니다.
- sitemap은 최신 5,000건까지만 담습니다.

## 로컬 테스트
```bash
cd bid && cp .dev.vars.example .dev.vars   # 가짜 공고·가짜 메일·가짜 결제
npm run db:local   # DB 세 개(schema.sql, schema-hist.sql, schema-hist-bidders.sql)
npm run dev        # wrangler dev --test-scheduled --port 8788 --ip 127.0.0.1 --local-upstream 127.0.0.1:8788
npm test           # test/e2e.mjs 다음에 test/e2e-*.mjs (브라우저 불필요)
npm run test:unit  # node --test test/unit (node:sqlite 로 실제 스키마를 읽는 단위 테스트, 서버 불필요)
```
- `.dev.vars` 에 `SITE_URL=http://127.0.0.1:8788` 이 꼭 있어야 합니다. `*_MOCK` 이 켜져 있는데 SITE_URL 이 내 PC 주소가 아니면 모든 요청이 500 이 됩니다 (운영에 테스트 모드가 섞이는 사고 방지). 예전 `.dev.vars` 를 쓰고 있다면 `.dev.vars.example` 을 다시 복사하세요.
- `--local-upstream` 이 없으면 wrangler 가 요청 주소를 대표 도메인(ai-bidscan.com)으로 바꿔서, 내 PC 전용 가짜 결제·로그인 경로가 열리지 않습니다.

폴더 경로가 아주 긴 Windows PC에서 DB 오류(SQLITE_CANTOPEN)가 나면 저장 위치를 짧은 경로로 지정합니다.
```bash
npm run db:local -- --persist-to C:/bidtmp
npm run dev -- --persist-to C:/bidtmp
set PERSIST=C:/bidtmp && npm test
```
운영 DB 에는 `schema*.sql` 을 다시 돌리지 않습니다. `npm run db:remote` 가 `migrations/` 만 적용합니다. `npm run deploy` 는 wrangler.toml 에 PLACEHOLDER(아직 만들지 않은 bid-hist·bid-hist-bidders·bid-files)가 남은 블록을 빼고 배포합니다. 그 기능만 꺼지고 /admin 에 상태가 보입니다. 자원을 만들어 값을 넣으면 다음 배포부터 켜집니다.

## 마케팅 (사장님이 할 일)
- **네이버 검색광고:** "나라장터 입찰정보", "입찰공고 알림", "조달청 입찰 알리미", "용역 입찰공고" 등. 랜딩은 `/alerts` 로 합니다.
  - 무료 체험 → 결제 전환율을 보고 키워드를 조정합니다.
- **업종별 카페·밴드:** 청소·방역·시설관리, CCTV·통신, 조경, 인테리어 등 입찰 많이 하는 업종 커뮤니티에 홍보합니다.
  - 예: "우리 업종 공고만 매일 아침 메일로 받는 법".
- 업종별 랜딩 링크를 쓰면 키워드가 미리 채워집니다. 예: `/alerts?q=청소`

## 매일 자동 점검
- **서비스 안에서:** 매일 아침 발송 뒤 지난 24시간 수치(매출, 신규 신청, 알림 받는 사람, 새 공고, 메일 실패, 오류)를 `daily` 테이블에 저장하고, `BIZ_INFO` 의 이메일로 "어제의 성과" 메일을 보냅니다. 오류는 `logs`, 방문자 검색어는 `searches` 에 쌓입니다.
- **Claude 예약 작업:** Claude 데스크톱 앱의 예약 작업(매일 08:35)이 위 기록을 읽어 오류를 고치고 작은 개선을 반영합니다. 검사(`npm test`)를 통과한 변경만 푸시·배포하고, 배포 후 사이트가 이상하면 직전 버전으로 되돌립니다. 조치 내용은 `ops/journal.md` 에 남습니다.
- **방문·전환 집계:** 쿠키와 외부 분석 도구 없이 `events` 테이블에 쌓습니다(IP 주소는 저장하지 않고, 날짜와 섞어 해시한 값으로 하루 단위 방문자만 구분). 봇 방문은 `crawls` 에 종류별 횟수만 남깁니다. 둘 다 90일 뒤 삭제됩니다. `daily` 기록에는 지난 7·28일 퍼널(`funnel_7d`, `funnel_28d`), 관찰 기간이 끝난 신청만으로 계산한 비율(`cohort_confirm`, `cohort_trial_paid`, `cohort_renewal`), 출처(`sources_28d`), 이탈(`churn`), 봇 방문(`crawl_7d`)이 함께 들어갑니다. 비율은 분모가 20 미만이면 `null`(운영자 메일에는 "자료 부족")입니다.
- **링크에 출처 표시:** 외부에 올리는 링크에는 `?utm_source=naver-blog&utm_medium=social&utm_campaign=2026-12-launch` 처럼 소문자·숫자·하이픈만 써서 붙입니다. 검색엔진·AI 유입은 표시 없이도 자동 분류됩니다. 이름·이메일 같은 개인정보는 넣지 않습니다.
- 예약 작업은 가격·환불정책 변경, 결제·환불, 유료 가입처럼 돈이 걸린 일은 하지 않고 보고만 합니다.
