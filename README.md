# my-project

- **`bid/`: 입찰알리미 (메인 서비스).** 나라장터 입찰공고를 검색하고, 맞춤 공고를 매일 메일로 받는 유료 알림 서비스입니다. → [bid/README.md](bid/README.md)
- `site/`, `worker/`, `products/`: 이전 시도(인건비 계산기). 무료 대체재가 많아 보류했습니다.

---

## (보류) 사장님 인건비 계산기

검색 유입 → 무료 계산기(광고 수익) → **PRO 1년 이용권 결제(PayApp)** → 결제 통보를 받으면 **이용권 자동 발급** → 임금명세서·엑셀 다운로드까지 사람 손 없이 돌아가는 구조입니다.

```
site/            정적 페이지 (Cloudflare 정적 자산으로 배포)
  index.html     무료 인건비 계산기 (검색 유입·광고)
  juhu.html      무료 주휴수당 계산기 (검색 유입·광고)
  pro.html       PRO: 결제 → 이용권 → 직원 무제한 계산·임금명세서 인쇄/PDF·엑셀 다운로드
  terms.html     이용약관·환불정책·개인정보처리방침 (PG 심사 필수)
  config.js      사업자 정보·애드센스 ID  ← 배포 전에 채울 것
  calc.js        계산 로직 (엑셀과 원 단위까지 일치하는지 검증 완료)
worker/          Cloudflare Worker: 주문 생성·PayApp 결제통보·이용권 검증·엑셀 다운로드
products/        엑셀 원본 생성 스크립트
docs/            시장 조사·마케팅 계획
```

## 운영비
Cloudflare Workers와 KV 무료 플랜으로 운영합니다(하루 요청 10만 건, KV 쓰기 1천 건까지). 도메인 비용만 연 1~2만원 듭니다.
결제 수수료는 PayApp 요율을 따릅니다.

## 배포 순서 (처음 한 번)

### 1. PayApp 가입과 연동 정보 확인
- PayApp 판매자로 가입합니다. 사업자 등록이 필요한지는 PayApp 고객센터에서 확인하세요.
- 판매자 사이트의 연동 정보 메뉴에서 **아이디(userid), 연동 KEY(linkkey), 연동 VALUE(linkval)** 를 확인합니다.

### 2. Cloudflare 배포 (본인 PC에서, Node.js 설치 필요)
```bash
cd worker
npm install
npx wrangler login                       # 브라우저에서 Cloudflare 로그인 (무료 가입)
npx wrangler kv namespace create KV      # 출력된 id를 wrangler.toml 의 REPLACE_WITH_KV_NAMESPACE_ID 에 붙여넣기
npx wrangler secret put PAYAPP_USERID    # 1단계 값 입력
npx wrangler secret put PAYAPP_LINKKEY
npx wrangler secret put PAYAPP_LINKVAL
npx wrangler deploy                      # https://insa-calc.<계정>.workers.dev 로 바로 열림
```

### 3. 도메인 연결 (선택이지만 권장)
- 도메인을 하나 사서 Cloudflare 대시보드의 Workers → insa-calc → Settings → Domains 에서 연결합니다.
- `wrangler.toml` 의 `[vars]` 에 `SITE_URL = "https://내도메인"` 을 추가하고 다시 배포합니다.
- `site/robots.txt` 와 `site/sitemap.xml` 의 `YOUR-DOMAIN` 을 바꿉니다.

### 4. 사이트 정보 입력
- `site/config.js` 에 상호, 대표자, 사업자번호, 통신판매업 번호, 연락처를 입력합니다. PG 심사와 전자상거래법상 필수 항목입니다.
- 금액을 바꾸려면 `wrangler.toml` 의 `PRICE` 와 `config.js` 의 `proPrice` 를 같이 바꿉니다.

### 5. 실결제 테스트
- 직접 1건 결제해서 이용권이 발급되는지 확인합니다.
- PayApp 판매자 사이트에서 결제를 취소하고, 이용권이 자동으로 무효 처리되는지도 확인합니다.

### 6. 검색 등록과 광고
- 구글 서치콘솔과 네이버 서치어드바이저에 사이트를 등록하고 sitemap.xml 을 제출합니다.
- 방문자가 생기면 구글 애드센스를 신청합니다. 승인되면 `config.js` 의 `adsenseClient`, `adsenseSlot` 를 입력하고 `site/ads.txt` 를 추가합니다.

## 로컬 테스트
```bash
cd worker && cp .dev.vars.example .dev.vars   # PAYAPP_MOCK=1: 가짜 결제창 사용
npx wrangler dev                              # http://127.0.0.1:8787
npm test                                      # 결제→발급→명세서→다운로드→위조통보 차단→환불 회수 E2E
```

## 자동 처리 규칙
| 상황 | 처리 |
|---|---|
| 결제 완료 (pay_state=4) | 이용권 발급, 결제 기록 보관 |
| 같은 결제 통보가 다시 옴 | 무시 (이용권 중복 발급 없음) |
| 승인 취소·환불 (9, 64) | 이용권 자동 무효화 |
| 연동 KEY/VALUE 불일치 | 403 거부 (위조 통보 차단) |
| 결제 금액 불일치 | 발급하지 않음 |
| 미결제 주문 | 7일 후 자동 삭제 |
