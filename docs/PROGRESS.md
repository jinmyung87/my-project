# 진행판 (PROGRESS)

클라우드 Claude Code 세션과 PC Claude Code 세션이 함께 보는 진행 상황판입니다.
- 상태 표기: [x] 완료 · [~] 진행 중 · [ ] 대기
- 각 마일스톤의 상세 스펙과 동기화 규칙은 docs/PC_CLAUDE_PROMPT.md(PC용 통합 지시서)에 있습니다.
- 새 세션은 이 파일과 지시서 3장(동기화)부터 읽습니다. 한 마일스톤은 한쪽(cloud 또는 pc)만 만듭니다.

마지막 갱신: 2026-12-07 21:20 KST (pc)

| ID | 마일스톤 | 상태 | 담당 | 메모 |
|---|---|---|---|---|
| M0 | 기반: 데이터 계층·스냅샷·분석 코어(series/indicators/signal/contracts)·레이아웃·기본 컴포넌트 | [x] | cloud | 커밋 c2e33ba, a77655a |
| M1 | 전략 문서 docs/STRATEGY.md (+ research 03 법·규제, 04 유입·유닛이코노믹스) | [x] | pc | docs/STRATEGY.md 완성(리뷰 반영 내역 포함), 커밋 3b5c881 |
| M2 | 분석 코어: analogs.ts, drivers.ts, /api/premium/analogs, vitest 설정·테스트 | [x] | cloud | 커밋 22dafe8, 테스트 99+개 통과 |
| M3 | UI 키트: ui/market/premium/monetization/retention 컴포넌트, /api/subscribe, Analytics, layout 연결, components/README.md | [x] | cloud | 카탈로그: src/components/README.md |
| M4 | 계산기: 환전·금·김프·수익률 (src/components/tools) | [x] | cloud | 카탈로그: src/components/tools/README.md |
| M5 | /gold, /exchange, /exchange/[currency] | [x] | pc | 구현 완료(tsc·eslint·vitest 238개 통과). 남은 이슈는 아래 메모 |
| M6 | /bitcoin, /crypto, /crypto/[id] | [x] | pc | 구현 완료(tsc·eslint·vitest 238개 통과). 남은 이슈는 아래 메모 |
| M7 | /stocks, /market-cap, /trending | [x] | pc | 구현 완료(tsc·eslint·vitest 238개 통과). 남은 이슈는 아래 메모 |
| M8 | 홈(/), /briefing, /rss.xml, OG 이미지 | [x] | pc | 구현 완료(tsc·eslint·vitest 238개 통과). 남은 이슈는 아래 메모 |
| M9 | /premium, /about, /terms, /privacy, /disclaimer, sitemap·robots·manifest·아이콘·에러 페이지 | [x] | pc | 구현 완료(tsc·eslint·vitest 238개 통과). 남은 이슈는 아래 메모 |
| M10 | 통합 검증 (tsc·eslint·vitest·실데이터/오프라인 빌드·서버 점검·링크 점검) | [x] | pc | 오프라인·실데이터 빌드 성공, 전 라우트 200, OG·API·링크 점검 통과(커밋 283e989, 2e7f459) |
| M11 | 다관점 리뷰·수정 (정확성·계산·SEO·UX/모바일·준법 문구) | [x] | pc | 3개 영역 리뷰·수정(커밋 f1cd395, 1096679, 350f8cf, 60b79df). 손계산 검증, JSON-LD, 대비·포커스·44px, 구독 API 보안, 보안 헤더 |
| M12 | README·.env.example·docs/DATA_SOURCES.md·마무리 | [x] | pc | README·.env.example·DATA_SOURCES 작성, 스냅샷 갱신, 오프라인·실데이터 빌드와 서버 점검 통과 |

## 메모
- 클라우드 세션은 브랜치 `ccr-f514baed-k2at71` 에, PC 세션은 브랜치 `pc-work` 에 커밋합니다.
- PC 쪽은 `git fetch origin` 후 `git show origin/ccr-f514baed-k2at71:docs/PROGRESS.md` 로 이 표를 확인해서, 이미 끝난 마일스톤은 merge 로 가져옵니다(지시서 3장).
- 클라우드가 [~] 로 잡은 항목은 PC 가 만들지 않습니다. PC 가 이어받으려면 사용자가 클라우드 세션에 '지금까지 작업을 커밋·푸시하고 멈춰'라고 지시한 뒤 담당을 pc 로 바꿉니다.
- 작업이 끊기면: supertrader 폴더에서 Claude Code 를 열고 'docs/PC_CLAUDE_PROMPT.md 를 읽고 docs/PROGRESS.md 기준으로 이어서 진행해'.
- [pc 2026-12-07] PC 설치 확인: Node v24.18.0, npm ci 성공, typegen·tsc 오류 0, dev 서버 200 (경로 D:\클로드코워크\금융사이트\supertrader — 한글 경로지만 정상 동작).
- [pc 2026-12-07] 사용자 답변: ① (나) PC 가 이어받기 — 사용자가 클라우드 세션을 멈추고 푸시 완료를 알리면 merge 후 [x] 아닌 항목을 pc 로 바꾼다. ② git 신원 기본값(supertrader-pc / pc@localhost, 이 저장소에만). ③ Playwright 설치 안 함(묻지 않음, 기본값). ④ 끝나면 `git push -u origin pc-work`.
- [pc 2026-12-07] 브랜드명: '슈퍼트레이더'가 기존 자동매매 플랫폼과 겹친다는 사용자 지적. 사용자가 후보 중에서 새 이름을 고르면 src/lib/site.ts(SITE.name·englishName·url 기본값)와 문서의 브랜드 문자열을 바꾼다. 이어받기 merge 뒤에 적용.
- [pc 2026-12-07] 사용자 요청: 설치된 스킬을 디자인·기능 개선·자동화·마케팅에 적용. 계획 — M5~M9 페이지: frontend-design, copywriting, schema, programmatic-seo(/crypto/[id]·/exchange/[currency]), pricing·paywalls(/premium), signup·popups(SubscribeBox). M10: verification-before-completion, performance-optimization, security-and-hardening(/api/*). M1 전략 문서: marketing-plan, ads, content-strategy, analytics·conversion-tracking, emails, marketing-loops(자동화). M11 리뷰: seo-audit, ai-seo, web-design-guidelines, unslop, cro, copy-editing. 해당 없음(지금 단계): cold-email, sms, aso, events, prospecting, sales-enablement, revops 등. 스킬 지침이 지시서 8-0 준법 규칙과 다르면 준법 규칙 우선.
- [pc 2026-12-07] 새 이름 후보(공개 검색에서 동일 이름 서비스 미발견, 상표·도메인은 미확인): 시세나침반, 시세결, 무브노트, 흐름판, 시세온. 사용자 선택 대기.
- [pc 2026-12-07] 브랜드명 확정: **시세나침반**(영문 SiseCompass). 이어받기 merge 직후 src/lib/site.ts 의 SITE.name·englishName·url 기본값과 README·components/README·http.ts 의 브랜드 문자열을 바꾼다. 폴더명·package.json name·브랜치명은 그대로 둔다. 상표(키프리스 36·9·42류)·도메인 확인은 사용자 몫.
- [pc 2026-12-07] 사용자가 클라우드 세션을 삭제함(푸시 안 된 작업은 유실). 원격 213bcd7 기준으로 PC 가 M1·M5~M12 전부 이어받음. src/app 에는 임시 page.tsx 만 있어 M5~M9 는 새로 만든다(서브에이전트 병렬). 브랜드명 시세나침반 적용 완료.
- [pc 2026-12-07] M5~M9 구현 완료(서브에이전트 병렬). M10·M11 에서 처리할 이슈: (1) /api/premium/analogs 가 kospi·spx 를 유료로 제공 → 8-0 규칙 1 위반, 제거 필요. (2) PLANS.premium/pro 기능 목록의 미구현·주식 관련 문구 정리(STRATEGY 8장). (3) 제목·H1 의 '실시간' 표현(/crypto, /crypto/[id], /bitcoin, /trending) → 실제 갱신 주기와 맞추기. (4) /crypto/bitcoin canonical=/bitcoin 이므로 sitemap 에서 제외. (5) crypto.ts '조원로' 조사 버그. (6) 금 투자 비교표·통화 배경 설명 정적 사실은 출시 전 검증 필요(기준일 2026-12-07 표기). (7) manifest 192/512 PNG 아이콘 없음. (8) 키트 공백: PriceHero digits/라벨, josa 공용화, 법적 컴포넌트 — 동작에는 문제없어 보류.
- [pc 2026-12-07 15:35 KST] **사용량 한도로 중단.** M10 완료. M11 은 리뷰 에이전트 3개가 영역별로 파일을 고치던 중이라 작업 트리에 미완성 변경이 있을 수 있다(이 커밋은 WIP). 재개 시: (1) `git status` 로 남은 변경을 WIP 커밋, (2) `npx next typegen && npx tsc --noEmit -p . && npx eslint . && npx vitest run` 으로 상태 확인 후 깨진 곳부터 수정, (3) 지시서 10장 체크리스트로 M11 을 영역별로 마저 리뷰(계산 손검증, JSON-LD, 390px 모바일, 준법 문구, STRATEGY 8장 반영), (4) M10 검증 재실행, (5) M12: README.md(한국어)·.env.example(환경변수 목록은 `grep -rhoE "process\.env\.[A-Z0-9_]+" src`)·docs/DATA_SOURCES.md 작성, `npm run snapshot`, 오프라인 빌드, PROGRESS 전부 [x], `git push -u origin pc-work`(사용자 동의함). next.config.ts 보안 헤더는 M11 공용 리뷰어가 제안하면 반영.
- [pc 2026-12-07 21:20 KST] M0~M12 완료. 최종 검증: tsc 0, eslint 0, vitest 257 통과, 오프라인·실데이터 빌드 성공, 29개 경로·OG·API·보안 헤더·sitemap(127 URL)·내부 링크 점검 통과.
- 남은 일(사용자 결정·출시 전): 데이터 라이선스 계약, 사업자 정보·도메인(.env), 결제 연동, 유사투자자문업 신고 여부와 법적 문서 법률 검토, 금 투자 비교표 세법 원문 확인, 미국 시총 목록의 '앤트로픽(ANT)'·'스페이스X(SPCX)' 데이터 확인, /api/subscribe 요청 수 제한, manifest 192/512 PNG 아이콘.
- 다음 제안: 재방문 장치 실제 구현 — 조건 알림(환율·금·김프 임계값), 아침 브리핑 실제 발송(이메일·카카오), 내 자산 기준 손익, 이메일 링크 로그인. 데이터베이스·발송 서비스·정기 실행 작업 필요.
- [pc 2026-12-07 22:30 KST] 추가 기능 '차트 분석' 완료: 엔진(src/lib/analysis/chart — 스윙·BOS/CHoCH·지지저항·유동성·균형가/OTE·우위 점수), 커서 10개 자동 작도 애니메이션(src/components/analysis), /analysis 허브와 9개 자산 페이지·OG 이미지·'어제와 달라진 점', 홈·시세 페이지 축소판, 메뉴·sitemap·RSS·llms.txt. 검증: tsc·eslint 0, vitest 328 통과, 오프라인·실데이터 빌드 성공, 운영 모드 경로 점검 통과.
- 알려진 이슈: 운영 빌드에서 없는 slug(/analysis/nope, /crypto/nope, /exchange/nope)가 404 대신 200 + noindex 로 응답(부분 프리렌더 스트리밍 특성). 일봉 마지막 값이 장중 현재가라 '어제와 달라진 점'이 하루 중 바뀔 수 있음. ICT 요소는 종가 근사(FVG·오더블록 미포함 — 고가·저가 데이터 필요).
- [pc 2026-12-08 KST] 유입·재방문 개선(광고 수익 기준: 방문 수 × 방문당 페이지 × 재방문):
  - 금액별 환산 페이지 232개: /exchange/<통화>/<금액>(외화→원화 129), /exchange/<통화>/krw-<원>(원화→외화 89), /gold/<무게>(14: 반돈~1kg, 18K·14K). 허브 링크 그리드(/exchange, /exchange/<통화>, /gold). 계산기는 페이지 금액으로 미리 채움(ExchangeCalculator defaultFx).
  - 켜 두는 대시보드: /api/quotes(약 9KB, CDN 60초), 헤더 아래 실시간 시세 띠(60초 자동 갱신, 탭이 숨으면 멈춤), 시세 페이지 탭 제목에 가격 표시(/alerts 에서 끌 수 있음).
  - 브라우저 조건 알림(/alerts, '알림 받기' 버튼): 가격 위·아래, 등락률, 김프, 지지·저항 구간 진입, 우위 변화. OS 알림 클릭 시 해당 페이지로 이동. 탭이 열려 있을 때만 동작(서버 없음) — 화면에 그대로 안내.
  - 차트 분석 대상: 주요 9개 + 업비트 원화마켓 시총 상위 코인 20개(스테이블코인 제외). 허브 우위별 보기, '다음 분석 보기'·같은 우위 자산·시세 보기 링크, /crypto/<코인> 축소판. 데이터 부족 페이지는 noindex·sitemap 제외.
  - 업비트 429 대응: 일봉 요청을 프로세스당 160ms 간격으로 순차 실행, 실패·부족 결과는 수 시간 대신 수 분만 캐시. 실데이터 빌드에서 일봉 실패 0건.
  - 검증: tsc·eslint 0, vitest 405 통과, 오프라인·실데이터 빌드 성공(454 페이지), sitemap 389 URL, 운영 모드 경로·브라우저(시세 띠·탭 제목) 점검.
  - 남은 제안(계정·결정 필요): 브라우저를 닫아도 오는 웹 푸시(호스팅+작은 DB+정기 실행), 텔레그램·카카오 채널 자동 게시, 차트 분석 애니메이션 쇼츠 영상, 네이버 블로그 게시. /gold/don-1 과 /gold 가 '금 1돈 가격' 키워드를 함께 노림 — 검색 성과 보고 조정.
- [pc 2026-12-08 KST] 웹 푸시(브라우저를 닫아도 오는 조건 알림): src/lib/push(구독 주소 허용 목록·저장소(Upstash REST, 개발용 .data 파일)·확인 실행·발송), /api/push/{config,subscribe,unsubscribe,check}, sw.js push 처리, /alerts·알림 창의 '브라우저를 닫아도 받기' 토글, .github/workflows/push-check.yml(10분마다), 개인정보처리방침·README·.env.example 갱신, `npm run vapid`. 운영에서는 VAPID 키+Upstash 가 있어야 켜짐(없으면 토글 숨김). 검증: tsc·eslint 0, vitest 449 통과, 실데이터 빌드 성공(458), API 상태 코드 점검. 실제 브라우저 구독→수신은 사용자 확인 필요.
- [pc 2026-12-08 KST] 성장 계획서(PDF) 반영 — 검색 유입·재방문 확장(STRATEGY 8.1):
  - 투자 계산기 종합센터 /calculators + 10종(물타기·평단가·수익률·미국주식 손익·복리·적립식·배당·수수료·손실 복구·레버리지 청산가), 입력값 URL 공유.
  - 귀금속: /precious-metals, /silver(+don-1·don-10·gram-100·kg-1), /platinum, /palladium. Yahoo PL=F·PA=F 추가.
  - 과거 시세 /history(9개 자산, 연도별 89쪽)와 /what-if(자산×연도 89쪽, 공유용 OG 이미지), /api/history/<asset>. LONG_HISTORY 에 나스닥·이더리움·엔화·은 추가.
  - 경제 캘린더 /calendar(FOMC·CPI·PPI·고용·미국/한국 휴장일·금통위, 한국시간, 출처 표기, .ics 내려받기). KRX 2027 휴장일은 거래소 공고 전이라 '예정' 표시.
  - /heatmap(코인·한국·미국·세계 자산), /crypto/altseason(30일 기준 자체 계산), 코인 수량별 환산 77쪽(/crypto/<id>/qty-<수량>).
  - 개별 종목 /stocks/<코드·티커> 80쪽(국내 44·미국 36), 히트맵 타일·주식 표에서 연결.
  - 메뉴에 계산기·경제일정·과거시세, 홈에 다가오는 경제 일정·도구 모음, /crypto 에 코인 히트맵. 스냅샷 갱신(1.4MB, 종목 페이지 키 포함).
  - 검증: tsc·eslint 0, vitest 604 통과, 오프라인·실데이터 빌드 성공(980 페이지), sitemap 764 URL, 운영 모드 신규 경로 점검.
  - 출시 전 확인: 증권거래세 기본값 0.20%·고배당 분리과세 문구(계산기), 은·백금 소매 배율(추정), 캘린더 연 1회 갱신(src/lib/calendar/events.ts), 큰 페이지 HTML(/crypto 약 560KB, /heatmap 약 450KB) 경량화 검토.
  - 보류(데이터·키 필요): 은행별 환전 비교, 기름값(오피넷 키), 청산맵, 실적·공모주 일정, 지표 예상치·실제치.
