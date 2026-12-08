# 카카오 로그인(REST API) 조사: 입찰알리미(ai-bidscan.com)

조사일은 2026-12-08이고, 카카오 공식 문서 페이지를 직접 읽어 확인했습니다. 회원가입·로그인·결제·양식 제출은 하지 않았습니다. 콘솔 메뉴 이름은 문서 기준이라 실제 화면과 조금 다를 수 있습니다.

## 1. 핵심 요약
- **비용:** 카카오 로그인을 "무료"라고 명시한 문구는 **확인 못함**.
  - 쿼터 문서는 전체 API에 월 300만 건 무료 쿼터를 둡니다.
  - 유료 API 목록에는 카카오톡 공유, 카카오맵, 카카오싱크 메시지만 있고 카카오 로그인은 없습니다.
  - 그래서 실제로는 무료로 판단됩니다(추정). 토큰 발급 제한은 사용자 1명당 액세스 토큰 10분에 20개, 리프레시 토큰 60분에 30개입니다.
- **닉네임·프로필 사진:** 별도 신청이나 심사 없이 바로 받을 수 있습니다(기본 권한).
- **카카오계정 이메일(account_email):** "비즈 앱 또는 테스트 앱"이어야 합니다.
  - 사업자등록이 없어도 **개인 개발자 비즈 앱**으로 전환할 수 있습니다. 조건은 본인인증과 카카오비즈니스 통합 서비스 약관 동의입니다.
  - 2026-09 데브톡 답변에 따르면 개인 개발자 비즈 앱은 별도 심사 없이 디벨로퍼스 설정으로 바로 전환됩니다.
  - 2026-09-28 데브톡 답변(카카오 직원인지는 확인 못함)은 "개인개발자 비즈앱도 이메일 선택동의 설정 가능"이라고 합니다.
  - 결론: 개인 개발자 비즈 앱이면 이메일 **선택 동의**는 가능할 가능성이 높습니다. **필수 동의**가 되는지는 확인 못함이라, 실제 콘솔 화면에서 확인해야 합니다.
- **이름·전화번호·성별·연령대·생일 등:** [추가 기능 신청] 심사가 필요합니다(영업일 3~5일). 이 서비스에는 필요 없습니다.
- **OIDC:** 지원합니다. [카카오 로그인] > [OpenID Connect]를 ON으로 하면 토큰 응답에 id_token이 함께 옵니다.
- **고정 사용자 ID:** `/v2/user/me` 응답 최상위의 `id`(Long 숫자)입니다. OIDC의 `sub`도 같은 사용자 ID입니다. 이메일은 바뀔 수 있으니 **DB 키와 관리자 판별은 반드시 `id`로** 해야 합니다.
- **비즈니스 채널·알림톡은 카카오 로그인과 별개입니다.**
  - 알림톡에는 사업자 정보로 인증받은 **비즈니스 채널**, 템플릿 검수, 발송 대행사 계약이 필요합니다.
  - 개인 개발자 비즈 앱은 사업자 정보가 없어서 **비즈니스 채널을 앱에 연결할 수 없습니다**(공식 문서 명시). 채널을 연결하려면 사업자 정보로 비즈 앱 전환을 해야 합니다.

## 2. 엔드포인트(공식 문서)

| 용도 | 메서드와 URL | 핵심 파라미터 |
|---|---|---|
| 인가 코드 받기 | `GET https://kauth.kakao.com/oauth/authorize` | `client_id`(REST API 키), `redirect_uri`(등록값과 완전히 일치), `response_type=code`, `state`(CSRF 방지, 필수로 쓸 것), 선택: `scope`(쉼표 구분, OIDC 쓰면 `openid` 포함), `nonce`, `prompt`(`login`, `none`, `create`, `select_account`). `auth_type`은 폐기 예정. |
| 토큰 받기 | `POST https://kauth.kakao.com/oauth/token` | `Content-Type: application/x-www-form-urlencoded;charset=utf-8`. 본문: `grant_type=authorization_code`, `client_id`, `redirect_uri`, `code`, `client_secret`. REST API 키는 클라이언트 시크릿이 **기본 활성화**라서 사실상 필수입니다. 응답: `access_token`, `refresh_token`, `expires_in`, `refresh_token_expires_in`, `scope`, `id_token`(OIDC일 때). |
| 토큰 갱신 | `POST https://kauth.kakao.com/oauth/token` | `grant_type=refresh_token`, `client_id`, `refresh_token`, `client_secret`. 새 리프레시 토큰은 남은 유효기간이 1개월 미만일 때만 발급됩니다. |
| 사용자 정보 | `GET/POST https://kapi.kakao.com/v2/user/me` | `Authorization: Bearer {access_token}`. 결과: `id`, `kakao_account.email`, `kakao_account.profile.nickname` 등. 서버에서 어드민 키로 조회하려면 `KakaoAK {ADMIN_KEY}`와 `target_id_type=user_id`, `target_id`를 씁니다. |
| 토큰 정보 | `GET https://kapi.kakao.com/v1/user/access_token_info` | 결과: `id`, `expires_in`, `app_id` |
| 로그아웃(서비스만) | `POST https://kapi.kakao.com/v1/user/logout` | 액세스 토큰 또는 어드민 키 |
| 카카오계정과 함께 로그아웃 | `GET https://kauth.kakao.com/oauth/logout` | `client_id`, `logout_redirect_uri`(콘솔 등록 필수), `state` |
| 연결 끊기(탈퇴) | `POST https://kapi.kakao.com/v1/user/unlink` | 동의를 철회하고 토큰을 폐기합니다. 로그아웃과는 다릅니다. 회원 탈퇴 기능에 사용합니다. |

**OIDC id_token 검증:**
- 직접 확인해야 할 항목: `iss`(`https://kauth.kakao.com`), `aud`(앱 키), `exp`, `nonce`
- 들어올 수 있는 클레임: `sub`, `nickname`, `picture`, `email`

**Cloudflare Worker 구현 시 권장 사항(제 의견):**
- 서버에서 code를 토큰으로 바꾸는 방식(REST)을 씁니다.
- `state`는 HttpOnly 쿠키로 검증합니다.
- `/v2/user/me`의 `id`를 users 테이블 키로 씁니다.
- `ADMIN_KAKAO_ID`(소유자의 카카오 `id`)를 `wrangler secret`에 넣어 두고, 로그인한 `id`가 이 값과 같으면 role=admin으로 지정합니다.
- `KAKAO_REST_KEY`와 `KAKAO_CLIENT_SECRET`도 `wrangler secret`으로 보관합니다.

**자주 나는 오류:**
- KOE004: 카카오 로그인이 OFF 상태
- KOE006: 리다이렉트 URI가 등록값과 다름

## 3. 소유자 체크리스트(클릭 경로)
1. https://developers.kakao.com 에 소유자 본인 카카오계정으로 로그인합니다. 오른쪽 위 프로필 > [계정 설정] > [본인인증]을 완료합니다(개인 개발자 비즈 앱 전환 조건).
2. 앱을 만듭니다: https://developers.kakao.com/console/app > [앱 생성]. 앱 이름은 "입찰알리미" 등으로 하고 **앱 아이콘도 등록**합니다(비즈 앱 전환 조건). 서비스 하나에 앱 하나만 만듭니다.
3. 키를 확인합니다: [앱] > [플랫폼 키] > [REST API 키]. REST API 키 값을 복사합니다.
4. 클라이언트 시크릿을 받습니다: [앱] > [플랫폼 키] > [REST API 키] > [클라이언트 시크릿]. 값을 복사하고 활성화 상태를 유지합니다.
5. 리다이렉트 URI를 등록합니다: [앱] > [플랫폼 키] > [REST API 키] > [카카오 로그인 리다이렉트 URI]에 `https://ai-bidscan.com/auth/kakao/callback`을 입력하고 [저장]합니다.
   - 실제 경로는 개발자가 코드와 맞춰 정합니다.
   - 최대 10개까지 등록할 수 있고, 등록값과 완전히 일치해야 하며, 파라미터는 넣을 수 없습니다.
   - 테스트용 `http://localhost:8787/auth/kakao/callback`도 함께 등록해도 됩니다.
6. 웹 도메인은 JavaScript SDK를 쓸 때만 등록합니다: [앱] > [플랫폼 키] > [JavaScript 키] > [JavaScript SDK 도메인]에 `https://ai-bidscan.com`을 입력합니다. REST 방식만 쓰면 이 단계는 필요 없을 가능성이 높습니다.
7. 카카오 로그인을 켭니다: [카카오 로그인] > [사용 설정] > [상태] ON.
8. OIDC를 켭니다(선택): [카카오 로그인] > [OpenID Connect] > ON.
9. 로그아웃 리다이렉트 URI를 등록합니다: [카카오 로그인] > [고급] > [로그아웃 리다이렉트 URI]에 `https://ai-bidscan.com/`을 입력합니다.
10. 비즈 앱으로 전환합니다(이메일이 필요할 때): [앱] > [일반] > [비즈니스 정보] > [개인 개발자 비즈 앱 전환]. 카카오비즈니스 통합 서비스 약관 동의가 필요하므로 **소유자 본인이 직접 판단해서 동의**해야 합니다.
    - 나중에 알림톡을 쓰려면 사업자등록번호로 [사업자 정보 등록]을 해야 합니다. 앱 오너만 할 수 있습니다.
11. 동의항목을 설정합니다: [카카오 로그인] > [동의항목] > [개인정보].
    - 닉네임: 필수 동의
    - 카카오계정(이메일): 선택 동의. 필수로 할 수 있는지는 화면에서 확인합니다.
    - 각 항목의 [설정]에 **동의 목적**(예: "회원 식별 및 입찰 알림 발송")을 입력하고, [동의 화면 미리보기]로 확인합니다.
12. 개인정보 국외이전을 등록합니다(해당되면): [카카오 로그인] > [동의항목] > [개인정보 국외이전]. 이전 국가, 이전받는 법인, 연락처를 입력하면 로그인 동의 화면에 필수 동의항목이 추가됩니다.
    - 사이트가 Cloudflare(미국 법인)에서 돌아가고, 제안서 기능에서 사용자 데이터가 Anthropic(미국)으로 갈 수 있습니다.
    - 이것이 국외이전 고지·동의 대상인지는 **법률 판단이 필요해 확인 못함**. 보수적으로 등록하는 쪽을 권장합니다.
13. (선택) 공동 관리자가 필요하면 [앱] > [멤버]에서 추가합니다. 어드민 키는 오너만 볼 수 있고, 서버에만 보관해야 합니다.
14. 개발자에게 전달할 값: REST API 키, 클라이언트 시크릿, 등록한 Redirect URI. 사이트 어드민 계정 지정에 쓸 소유자 카카오 `id`는 첫 로그인 후 서버 로그나 DB에서 확인합니다. 키는 채팅에 붙이지 말고 `wrangler secret put`이나 앱의 관리자 페이지로 입력합니다.

**검수(심사)가 필요한 경우:**
- 닉네임만 쓰거나, 비즈 앱에서 이메일을 쓰는 경우는 심사가 없을 것으로 보입니다.
- 이름·전화번호 등을 받으려면 [앱] > [추가 기능 신청] > [개인정보 동의항목] 심사가 필요합니다.
  - 영업일 3~5일이 걸립니다.
  - 제출 자료: 회원가입 링크, **개인정보 처리방침 URL**, 회원가입 화면 캡처, 수집 사유
  - 반려되면 보완해서 재신청할 수 있고, 다시 3~5일이 걸립니다.

## 4. 개인정보 처리 의무(개인정보 보호법)
- 처리방침을 만들고 공개하는 것은 법 제30조 의무입니다. 위반하면 1천만 원 이하 과태료입니다. 사이트 하단에 `/privacy` 링크를 두면 됩니다.
- 처리방침에 넣어야 할 항목(법 제30조와 시행령 제31조 중 해당 사항, PIPC 작성지침 기준). 세부 조문 대조는 확인 못함입니다.
  1. 처리 목적
  2. 처리하는 항목: 카카오 회원번호, 닉네임, 이메일, 회사 프로필(면허·지역), 알림 설정
  3. 보유·이용 기간과 파기 절차·방법. 탈퇴 시 `/v1/user/unlink`를 호출하고 DB에서 삭제합니다.
  4. 제3자 제공 여부
  5. 처리 위탁: Cloudflare(호스팅·DB), 이메일 발송사, Anthropic(AI 제안서), 알림톡 대행사 등
  6. 국외이전: 국가, 법인, 항목, 시기·방법, 거부 방법(법 제28조의8)
  7. 정보주체의 권리와 행사 방법(열람·정정·삭제·처리정지)
  8. 안전성 확보 조치(암호화, 접근통제). API 키는 암호화해서 저장합니다.
  9. 개인정보 보호책임자의 성명·연락처
  10. 자동수집장치(쿠키) 설치·운영과 거부 방법
  11. 처리방침 변경 이력
- 이메일 주소는 유효 여부와 인증 여부를 확인한 뒤 써야 합니다(카카오 문서 권고).

## 5. 비즈니스 채널·알림톡(카카오 로그인과 별개)
- 알림톡을 보내려면 다음이 필요합니다.
  1. 카카오톡 채널 개설
  2. 사업자 정보를 내고 **비즈니스 채널** 심사(영업일 3~5일)
  3. 발송 대행사 계약
  4. **템플릿 검수**: 정보성 메시지만 가능하고 광고성은 불가
- 앱에 채널을 연결하는 것(동의항목의 "카카오톡 채널 추가 상태")은 **사업자 정보로 전환한 비즈 앱만** 가능합니다. 개인 개발자 비즈 앱은 안 됩니다.
- 결론: 카카오 로그인은 지금 사업자 없이 시작할 수 있습니다. 알림톡은 사업자등록 후 별도로 진행해야 합니다. 그 전에는 이메일이나 웹 푸시로 알림을 보내는 것을 권장합니다.
- '공식딜러' 조건과 2026년 알림톡 단가는 확인 못함입니다.

## 6. 확인 못한 항목
- 카카오 로그인 무료 여부를 명시한 공식 문구(정황상 무료)
- 개인 개발자 비즈 앱에서 이메일을 "필수 동의"로 설정할 수 있는지
- 실제 콘솔 메뉴 이름이 2026-12 시점에 문서와 같은지
- 연결 끊기 알림(Unlink callback) 등록 경로
- Cloudflare 저장이 국외이전에 해당하는지(법률 판단)

## 출처
- https://developers.kakao.com/docs/ko/kakaologin/rest-api (엔드포인트, 파라미터, OIDC, 로그아웃, 연결 끊기)
- https://developers.kakao.com/docs/ko/kakaologin/prerequisite (사용 설정, 클라이언트 시크릿, 동의항목, OIDC, 로그아웃 리다이렉트 URI, 추가 기능 심사 3~5일, 국외이전 설정)
- https://developers.kakao.com/docs/ko/app-setting/app (플랫폼 키, Redirect URI 등록, 비즈 앱 전환 2가지 방식, 개인 개발자 비즈 앱은 비즈니스 채널 연결 불가, 멤버, 어드민 키)
- https://developers.kakao.com/docs/ko/kakaologin/utilize (동의항목별 권한: account_email은 비즈 앱 또는 테스트 앱)
- https://developers.kakao.com/docs/ko/kakaologin/common (이메일 유효·인증 여부 확인 권고)
- https://developers.kakao.com/docs/ko/kakaosync/prerequisite (비즈 앱에서 설정 가능한 동의 단계 표)
- https://developers.kakao.com/docs/ko/app-setting/paid-api , https://developers.kakao.com/docs/ko/getting-started/quota (유료 API 목록, 월 300만 건 무료 쿼터, 토큰 발급 제한)
- https://devtalk.kakao.com/t/account-email/151641 (2026-09, 개인 개발자 비즈 앱이 설정 방식으로 변경됨)
- https://devtalk.kakao.com/t/id-1589651/151858 (2026-09-28, 개인 개발자 비즈 앱의 이메일 선택동의 가능 답변)
- https://blog.bizgo.io/howto/kakaotalk-business-channel-vs-general-channel/ , https://blog.bizgo.io/?p=786 , https://docs.channel.io/help/ko/articles/9747de9a (알림톡: 비즈니스 채널, 사업자 심사, 템플릿 검수, 정보성만 가능)
- https://pipc.go.kr/np/default/page.do?mCode=H010000000 , https://elaw.klri.re.kr/kor_service/lawViewMultiContent.do?hseq=62389 (처리방침 의무, 법 제30조)