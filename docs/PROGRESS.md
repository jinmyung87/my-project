# 진행판 (PROGRESS)

클라우드 Claude Code 세션과 PC Claude Code 세션이 함께 보는 진행 상황판입니다.
- 상태 표기: [x] 완료 · [~] 진행 중 · [ ] 대기
- 각 마일스톤의 상세 스펙은 docs/PC_CLAUDE_PROMPT.md(PC용 통합 지시서)에 있습니다.
- 새 세션은 이 파일부터 읽고, 첫 번째 미완료 항목에서 이어갑니다.

마지막 갱신: 2026-12-06 (cloud)

| ID | 마일스톤 | 상태 | 담당 | 메모 |
|---|---|---|---|---|
| M0 | 기반: 데이터 계층·스냅샷·분석 코어(series/indicators/signal/contracts)·레이아웃·기본 컴포넌트 | [x] | cloud | 커밋 c2e33ba, a77655a |
| M1 | 전략 문서 docs/STRATEGY.md (+ research 03 법·규제, 04 유입·유닛이코노믹스) | [~] | cloud | 리서치 01·02 완료, 03·04 작성 중 → 초안 → 3관점 비판 → 수정 |
| M2 | 분석 코어: analogs.ts, drivers.ts, /api/premium/analogs, vitest 설정·테스트 | [x] | cloud | 테스트 99+개 통과 |
| M3 | UI 키트: ui/market/premium/monetization/retention 컴포넌트, /api/subscribe, Analytics, layout 연결, components/README.md | [x] | cloud | 카탈로그: src/components/README.md |
| M4 | 계산기: 환전·금·김프·수익률 (src/components/tools) | [x] | cloud | 카탈로그: src/components/tools/README.md |
| M5 | /gold, /exchange, /exchange/[currency] | [~] | cloud | 페이지 워크플로 실행 중 |
| M6 | /bitcoin, /crypto, /crypto/[id] | [~] | cloud | 페이지 워크플로 실행 중 |
| M7 | /stocks, /market-cap, /trending | [~] | cloud | 페이지 워크플로 실행 중 |
| M8 | 홈(/), /briefing, /rss.xml, OG 이미지 | [~] | cloud | 페이지 워크플로 실행 중 |
| M9 | /premium, /about, /terms, /privacy, /disclaimer, sitemap·robots·manifest·아이콘·에러 페이지 | [~] | cloud | 페이지 워크플로 실행 중 |
| M10 | 통합 검증 (tsc·eslint·vitest·실데이터/오프라인 빌드·서버 점검·링크 점검) | [ ] | | |
| M11 | 다관점 리뷰·수정 (정확성·계산·SEO·UX/모바일·준법 문구) | [ ] | | |
| M12 | README·.env.example·docs/DATA_SOURCES.md·마무리 | [ ] | | |

## 메모
- 클라우드 세션은 브랜치 `ccr-f514baed-k2at71` 에, PC 세션은 브랜치 `pc-work` 에 커밋합니다.
- PC 쪽은 `git fetch origin` 후 `git show origin/ccr-f514baed-k2at71:docs/PROGRESS.md` 로 이 표를 확인해서, 이미 끝난 마일스톤은 merge 로 가져옵니다.
