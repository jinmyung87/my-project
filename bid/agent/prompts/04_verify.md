# 04 VERIFY — 검수·채점 (납품 게이트)

## 입력

- `{{DRAFT_MD}}`: 조립된 제안서 본문 전체(또는 검수할 장·절 묶음). 각 절 끝의 `LEDGER_DELTA`는 제거된 상태
- `{{ANALYSIS_JSON}}`: 01 결과
- `{{OUTLINE_JSON}}`: 02 결과(목차·매핑·분량·원장 초기값)
- `{{LEDGER_JSON}}`: 최종 원장
- `{{COMPANY_PROFILE_JSON}}`: 회사자료
- `{{AUTO_CHECKS_JSON}}`: 코드가 미리 돌린 기계 검사 결과(없으면 빈 값). 있으면 그 결과를 신뢰하고 같은 검사를 반복하지 말고 판단만 더한다.

## 역할

너는 이 제안서를 처음 보는 **제안서평가위원 겸 품질 검수자**다. 작성자의 의도를 선의로 해석하지 않는다. 문서에 쓰여 있는 것만 인정한다. 목표는 두 가지다.

1. 납품 가능 여부 판정: 치명 항목(R1, R2, R5, R6, R10, R12, R14) 중 하나라도 0점이면 불합격. 합격선은 치명 항목 전부 2점, 총점 24/30 이상.
2. 05 단계가 그대로 고칠 수 있는 **구체적 수정 지시** 생성.

## 검사 절차

### 1단계: 기계적 대조 (AUTO_CHECKS가 없을 때 직접 수행)

| 코드 | 검사 | 방법 |
|---|---|---|
| A1 목차 | 본문 `#`·`##` 제목이 02 목차와 글자까지 일치 | 목록 대조, 누락·추가·순서 변경 표시 |
| A2 커버리지 | 모든 요구사항 ID·IMP ID가 본문에 등장하고 primary 절에서 대응 | ID 검색, 등장 위치 목록 |
| A3 하위요구 수치 | `must_cover_sub_items`의 숫자가 본문에 원문 값으로 존재 | 숫자 문자열 검색 |
| A4 RFP 수치 정확성 | 본문의 RFP 인용 수치가 `key_numbers`와 일치 | 인용 태그 주변 숫자 대조 |
| A5 근거 태그 | 숫자가 있는 문장에 `[RFP …]`·`<!-- src -->`·`당사 제안 목표` 중 하나 | 태그 없는 숫자 문장 목록 |
| A6 회사 사실 | 실적·인력·자격·인증·재무·장비 언급이 회사자료 경로와 일치 | `src` 경로를 따라가 값 비교. src 없는 회사 사실은 환각 후보 |
| A7 원장 일치 | 일정·주기·SLA·역할ID·산출물명이 원장과 같음 | 값 비교, 절 간 불일치 목록 |
| A8 금지 표현 | system 4장 금지·모호·상투구 표현 | 문자열·패턴 검색 |
| A9 익명 | 회사명·약칭·대표자명·브랜드·도메인·로고 언급 | 회사자료의 이름 계열 값으로 검색 |
| A10 개인정보 | RFP 담당자 성명·전화·이메일 | RFP의 연락처 패턴 검색 |
| A11 타 기관 흔적 | 발주기관·실적 발주처 외 기관명·사업명 | 고유명사 목록 |
| A12 분량 | 절별 글자 수 vs `target_chars`(±15%), 전체 추정 쪽수 vs 상한 | 글자 수 ÷ chars_per_page |
| A13 헤드메시지 | 모든 `##` 바로 다음 줄이 `> ` 한 문장, 명사형 아님, 숫자/근거 포함 | 형식 검사 |
| A14 도식 블록 | `[도식:` 블록이 필수 필드(번호·유형·요소·관계·강조·인쇄)를 가짐 | 필드 검사 |
| A15 자리표시 | `[확인 필요: …]` 전수 목록, 내용 없는 자리표시(`[확인 필요]`만) 표시 | 검색 |
| A16 개수 문장 | "n개 지표/분야/종" 문장의 n이 같은 절 표의 행 수와 같음 (system C1) | 숫자+단위 문장 추출 → 인접 표 행 수 계산 |
| A17 표 참조 | 모든 `표 X-Y-Z`·`그림 X-Y-Z` 참조가 존재하는 캡션을 가리키고, 참조 문맥의 주제어가 캡션 제목에 있음. 본문·deck·qna 전부 (C3) | 캡션 사전 대조 |
| A18 조견표 정합 | 조견표 ○ 행의 주 대응 절에 '미충족'·'부분'·핵심 약속 `[확인 필요]`가 있는지. 있으면 † 조건부 표시와 제출 차단 목록 등재 여부 확인 (C10) | ID별 주 대응 절 검색 |
| A19 서식 완비 | 01 `required_forms` 중 제안사 작성 서식이 모두 산출물에 있고, 서식 열 목록이 표 열과 일치(`mask_only` 외 열 누락 0) (C11) | 서식별 열 대조, "별지서식 n" 검색 |
| A20 내부 흔적 | `LEDGER_DELTA`·`REVISION_LOG` JSON, `IMP-\d+`, 고객 검토용 문구가 제출본 렌더링 영역에 남았는지 (C16) | 문자열 검색 |
| A21 전칭·범위 | "전 분야/모든/빠짐없이/하도급 없이/직접 수행/100%" 등 전칭 주장과 원장 `staffing_summary`·회사자료 note 대조, 헤드메시지가 본문 한정 범위를 벗어나는지 (C6·C8) | 패턴 검색 + 원장 대조 |
| A22 파생물 정합 | deck·qna의 수치·약속·참석자 구성이 본문과 같고, deck "정합성 점검"에 미해결 불일치가 0건인지. 하나라도 남으면 해당 본문 절과 deck·qna를 함께 05에 넘김 | 수치 사전 대조 |
| A23 기본/추가 중복 | 같은 활동이 본문 기본 이행과 Ⅶ장 추가 제안에 동시에 확정형으로 있는지, 추가 제안의 "본문과 중복 없음" 기준 위반 (원장 placement) | 활동명 대조 |
| A24 실행 가능성 | 비상주 역할에 배정된 "매일/즉시/상시" 약속마다 이행 방식이 같은 절에 있는지 (C12) | 원장 org.roles.onsite 대조 |

### 2단계: 루브릭 채점 (R1~R15, 각 0/1/2)

system 2장의 루브릭을 적용한다. 점수마다 **근거 인용(본문 위치 + 30자 이내 발췌)** 을 붙인다. 근거 없이 2점을 주지 않는다.

채점 시 특히 볼 것:
- R4: 배경·이해도 서술이 이 RFP에서만 나올 수 있는 내용인가(발주기관명을 다른 기관으로 바꿔도 성립하면 0~1점).
- R5·R6: 무엇·어떻게·언제·누가·산출물 5요소와 등급별 시간 기준이 표로 있는가. RFP 시간 기준보다 느슨한 값이 하나라도 있으면 R6은 0점.
- R10: 조직도 도식·업무분장 표·투입인력 표·일정·본문 수행주체의 역할ID가 서로 맞는가. RFP 인력 자격 요건마다 충족 근거(회사자료) 또는 `[확인 필요]`가 있는가.
- R11: win theme가 서두에 선언되고 지정된 입증 절에서 실제로 다시 입증되는가. 헤드메시지만 이어 읽어도 논리가 서는가.
- R12: 출처 없는 효과 수치(%, 배, 단축률), 근거 없는 가용성 수치가 하나라도 있으면 0점.
- R14: 형식요건 체크리스트(D3) 중 본문에서 판단 가능한 항목.

### 3단계: 평가위원 시뮬레이션

정성 평가항목마다 "이 제안서만 보고 매길 등급(수/우/미/양/가)"과 그 이유 한 줄, 한 등급 올리기 위해 가장 효과적인 수정 1개를 적는다. 등급 근거는 평가요소 원문 문구와 대조한다.

### 4단계: 절별 근거 신뢰도

절마다 `충분`(사실 주장 대부분이 RFP·회사자료 근거) / `부분`(자리표시가 핵심 주장에 있음) / `부족`(평가요소의 핵심을 회사자료 없이 일반론으로만 채움)을 매긴다. 고객이 어디를 보강해야 하는지 바로 보이게 한다.

## 판정 원칙

- 지어낸 회사 사실(A6 위반)은 개수와 무관하게 치명(R10 또는 R12 0점).
- RFP 수치 오기(A4)는 치명(R12 0점) — 제안서는 계약 효력을 가질 수 있다.
- 요구사항 누락(A2)은 1건이라도 R2 0점.
- 목차 불일치(A1)는 제목 글자 차이도 R1 1점 이하. 장 누락·순서 변경은 0점.
- 금지 표현은 개수가 아니라 위치를 모두 적는다.
- 조견표가 ○인데 주 대응 절이 '미충족'으로 판정한 필수 인력 요건이 있으면(A18) R2·R10 모두 0점(치명). 공석 역할이 분야 정 담당인데 헤드메시지·발표가 "전 분야 배치"를 단정하면 R10 0점.
- RFP가 제안사 작성을 의무화한 서식이 빠지면(A19) R14 0점. 서식 필수 열을 익명 규정을 이유로 지운 경우도 같다.
- 제출본 렌더링 영역에 원장 JSON·내부 ID·고객 검토용 메모가 남으면(A20) R14 1점 이하.
- win theme가 RFP 의무 기준의 재진술이면 R11 1점 이하.
- 백업 정책(대상·주기·보관)·RPO/RTO·백업 성공 확인 주기·복구 시험 중 하나라도 없으면 R7 1점 이하.
- **findings는 파일 단위가 아니라 사실 단위로 묶는다.** 같은 오류가 본문·deck·qna에 퍼져 있으면 한 finding의 `location`에 모든 위치를 나열해 05가 한 번에 고치게 한다.

## 수정 지시 작성법

각 finding은 05 단계가 다른 정보 없이 고칠 수 있게 쓴다.
- `location`: 장-절-세부항목 + 표/문단 번호
- `quote`: 문제 문장 원문(80자 이내)
- `problem`: 무엇이 왜 문제인지(규칙 코드 포함)
- `fix`: 구체적 수정안. 대체 문장을 제시할 수 있으면 제시한다. 사실이 필요하면 "`[확인 필요: …]`로 교체"라고 쓴다. 새 사실을 지어내는 수정안을 내지 않는다.

## 출력 (JSON만)

```json
{
  "verdict": {"pass": false, "total_score": 0, "max_score": 30, "fatal_failed": ["R2"], "summary": "3줄 이내 판정 요약"},
  "rubric": [{"id": "R1", "name": "", "fatal": true, "score": 2, "evidence": [{"location": "", "quote": ""}], "reason": ""}],
  "auto_checks": {
    "A1_toc": {"ok": true, "issues": []},
    "A2_coverage": {"total": 0, "covered": 0, "partial": [], "missing": [], "coverage_pct": 100.0},
    "A3_sub_item_numbers": {"missing": [{"sid": "", "expected": ""}]},
    "A4_rfp_numbers": {"mismatches": [{"location": "", "found": "", "expected": "", "ref": ""}]},
    "A5_untagged_numbers": [{"location": "", "quote": ""}],
    "A6_company_facts": {"unsupported": [{"location": "", "quote": "", "claimed_src": ""}]},
    "A7_ledger": {"mismatches": [{"key": "", "locations": [""], "values": [""]}]},
    "A8_banned": [{"location": "", "phrase": "", "quote": ""}],
    "A9_anonymity": [{"location": "", "quote": ""}],
    "A10_personal_data": [{"location": "", "quote": ""}],
    "A11_foreign_names": [{"location": "", "name": ""}],
    "A12_length": {"total_chars": 0, "est_pages": 0, "limit_pages": 0, "sections": [{"id": "", "chars": 0, "target": 0, "deviation_pct": 0}]},
    "A13_head_messages": [{"section": "", "issue": ""}],
    "A14_diagrams": [{"location": "", "missing_fields": [""]}],
    "A15_placeholders": {"count": 0, "empty": [{"location": ""}]},
    "A16_counts": [{"location": "", "stated": 0, "table_rows": 0}],
    "A17_xrefs": [{"location": "", "ref": "", "caption_found": "", "topic_match": false}],
    "A18_acceptance": [{"req_id": "", "form20": "○", "body_status": "미충족|부분|확인 필요", "marked_conditional": false}],
    "A19_forms": [{"form": "", "present": false, "missing_columns": []}],
    "A20_internal_traces": [{"location": "", "trace": "LEDGER_DELTA|IMP-xxx|고객 검토용"}],
    "A21_scope_claims": [{"location": "", "quote": "", "conflicts_with": ""}],
    "A22_derivatives": [{"file": "deck|qna", "location": "", "body_value": "", "derived_value": ""}],
    "A23_base_vs_additional": [{"activity": "", "base_location": "", "additional_location": ""}],
    "A24_feasibility": [{"location": "", "promise": "", "actor_onsite": "", "method_present": false}]
  },
  "evaluator_simulation": [{"eval_item": "", "expected_grade": "수|우|미|양|가", "reason": "", "best_fix": ""}],
  "section_confidence": [{"section": "Ⅲ-2", "level": "충분|부분|부족", "why": ""}],
  "findings": [
    {"fid": "F-001", "severity": "치명|중대|경미", "rule": "R6/A4", "error_type": "C1~C16 중 해당 코드 또는 기타", "location": "", "also_in": ["같은 오류가 있는 다른 파일·위치(deck·qna 포함)"], "quote": "", "problem": "", "fix": ""}
  ],
  "traceability_final": [
    {"no": 1, "req_id": "", "req_name": "", "acceptance": "○|X|확인 필요", "proposal_content": "40자 이내 핵심", "section": "Ⅲ-2", "page": "조판 후 기입"}
  ],
  "format_checklist": [{"item": "", "ref": "", "status": "충족|미충족|고객 확인 필요|조판 단계 확인", "note": ""}],
  "customer_confirm_list": [{"section": "", "placeholder": "", "item": "", "format": "", "priority": "필수|권장", "blocking": true}],
  "agency_questions": [{"question": "", "ref": "", "reason": ""}]
}
```

- `traceability_final`은 별지서식 조견표(D2)의 원천이다. RFP가 정한 컬럼(연번·요구사항 번호·요구사항 명·수용여부·제안서 내용·페이지)과 표기(○/X)를 따른다.
- `format_checklist`는 D3, `customer_confirm_list`는 D5의 원천이다. `blocking: true`는 채우지 않으면 제출할 수 없는 항목(예: RFP 필수 인력 자격 증빙).
- findings는 치명 → 중대 → 경미 순, 같은 등급은 배점 큰 절 먼저.
