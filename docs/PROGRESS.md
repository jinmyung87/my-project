# 진행판 (PROGRESS)

클라우드 Claude Code 세션과 PC Claude Code 세션이 함께 보는 진행 상황판입니다.
- 상태 표기: [x] 완료 · [~] 진행 중 · [ ] 대기
- 각 마일스톤의 상세 스펙과 동기화 규칙은 docs/PC_CLAUDE_PROMPT.md(PC용 통합 지시서)에 있습니다.
- 새 세션은 이 파일과 지시서 3장(동기화)부터 읽습니다. 한 마일스톤은 한쪽(cloud 또는 pc)만 만듭니다.

마지막 갱신: 2026-12-07 10:13 KST (cloud)

| ID | 마일스톤 | 상태 | 담당 | 메모 |
|---|---|---|---|---|
| M0 | 기반: 데이터 계층·스냅샷·분석 코어(series/indicators/signal/contracts)·레이아웃·기본 컴포넌트 | [x] | cloud | 커밋 c2e33ba, a77655a |
| M1 | 전략 문서 docs/STRATEGY.md (+ research 03 법·규제, 04 유입·유닛이코노믹스) | [~] | cloud | 리서치 01~04 완료(docs/research/). STRATEGY.md 초안 → 3관점 비판 → 수정 진행 예정 |
| M2 | 분석 코어: analogs.ts, drivers.ts, /api/premium/analogs, vitest 설정·테스트 | [x] | cloud | 커밋 22dafe8, 테스트 99+개 통과 |
| M3 | UI 키트: ui/market/premium/monetization/retention 컴포넌트, /api/subscribe, Analytics, layout 연결, components/README.md | [x] | cloud | 카탈로그: src/components/README.md |
| M4 | 계산기: 환전·금·김프·수익률 (src/components/tools) | [x] | cloud | 카탈로그: src/components/tools/README.md |
| M5 | /gold, /exchange, /exchange/[currency] | [~] | cloud | 페이지 워크플로 실행 중(2026-12-07 10:04 KST 재시작) |
| M6 | /bitcoin, /crypto, /crypto/[id] | [~] | cloud | 페이지 워크플로 실행 중(2026-12-07 10:04 KST 재시작) |
| M7 | /stocks, /market-cap, /trending | [~] | cloud | 페이지 워크플로 실행 중(2026-12-07 10:04 KST 재시작) |
| M8 | 홈(/), /briefing, /rss.xml, OG 이미지 | [~] | cloud | 페이지 워크플로 실행 중(2026-12-07 10:04 KST 재시작) |
| M9 | /premium, /about, /terms, /privacy, /disclaimer, sitemap·robots·manifest·아이콘·에러 페이지 | [~] | cloud | 페이지 워크플로 실행 중(2026-12-07 10:04 KST 재시작) |
| M10 | 통합 검증 (tsc·eslint·vitest·실데이터/오프라인 빌드·서버 점검·링크 점검) | [ ] | cloud 예정 | |
| M11 | 다관점 리뷰·수정 (정확성·계산·SEO·UX/모바일·준법 문구) | [ ] | cloud 예정 | |
| M12 | README·.env.example·docs/DATA_SOURCES.md·마무리 | [ ] | cloud 예정 | |

## 메모
- 클라우드 세션은 브랜치 `ccr-f514baed-k2at71` 에, PC 세션은 브랜치 `pc-work` 에 커밋합니다.
- PC 쪽은 `git fetch origin` 후 `git show origin/ccr-f514baed-k2at71:docs/PROGRESS.md` 로 이 표를 확인해서, 이미 끝난 마일스톤은 merge 로 가져옵니다(지시서 3장).
- 클라우드가 [~] 로 잡은 항목은 PC 가 만들지 않습니다. PC 가 이어받으려면 사용자가 클라우드 세션에 '지금까지 작업을 커밋·푸시하고 멈춰'라고 지시한 뒤 담당을 pc 로 바꿉니다.
- 작업이 끊기면: supertrader 폴더에서 Claude Code 를 열고 'docs/PC_CLAUDE_PROMPT.md 를 읽고 docs/PROGRESS.md 기준으로 이어서 진행해'.
