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
   - `SITE_URL`(내 도메인), `MAIL_FROM`, `BIZ_INFO`(사업자 정보)를 채웁니다.
   - 그 다음 `npx wrangler deploy` 를 다시 실행합니다.
6. **배포 후 확인**
   - Cloudflare 대시보드 → Workers → bid-alert → Triggers 에서 cron을 한 번 실행해 공고가 들어오는지 봅니다.
   - 본인 이메일로 알림을 신청하고, 1건 결제한 뒤 취소해 봅니다.
7. **검색엔진 등록**
   - 구글 서치콘솔과 네이버 서치어드바이저에 사이트를 등록하고 `/sitemap.xml` 을 제출합니다.
   - 방문자가 생기면 애드센스를 신청하고, 승인되면 `ADSENSE_CLIENT` 를 입력합니다.

## 로컬 테스트
```bash
cd bid && cp .dev.vars.example .dev.vars   # 가짜 공고·가짜 메일·가짜 결제
npm run db:local
npx wrangler dev --test-scheduled --port 8788
npm test   # 수집→검색→신청→메일확인→아침발송→결제→위조차단→환불→수신거부 (20개 항목)
```

## 마케팅 (사장님이 할 일)
- **네이버 검색광고:** "나라장터 입찰정보", "입찰공고 알림", "조달청 입찰 알리미", "용역 입찰공고" 등. 랜딩은 `/alerts` 로 합니다.
  - 무료 체험 → 결제 전환율을 보고 키워드를 조정합니다.
- **업종별 카페·밴드:** 청소·방역·시설관리, CCTV·통신, 조경, 인테리어 등 입찰 많이 하는 업종 커뮤니티에 홍보합니다.
  - 예: "우리 업종 공고만 매일 아침 메일로 받는 법".
- 업종별 랜딩 링크를 쓰면 키워드가 미리 채워집니다. 예: `/alerts?q=청소`
