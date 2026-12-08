# 02 OUTLINE — 목차 설계·매핑·분량 배분 (1단계 납품물)

## 입력

- `{{ANALYSIS_JSON}}`: 01 단계 결과
- `{{COMPANY_PROFILE_JSON}}`: 고객 회사 자료
- `{{LENGTH_SCALE}}`: 분량 배율(1.0 = 제출본 분량, 0.4 = 검토용 압축 초안). 기본 1.0
- `{{CUSTOMER_NOTES}}`: 고객이 1단계 검토 때 준 의견(없으면 빈 값). 목차는 바꾸지 않지만 win theme·강조점·분량 배분에 반영한다.

## 목적

이 산출물은 고객에게 **먼저 보여 주고 확정받는 1단계 납품물**이다. 고객은 여기서 목차, win theme, 요구사항 배치, 분량, 자기가 채워야 할 자료를 한 번에 확인한다. 2단계 본문 작성(03)은 이 결과만 보고 절 단위로 병렬 생성되므로, 절마다 필요한 지시가 이 안에 빠짐없이 있어야 한다. 절끼리 숫자·인력·일정이 어긋나지 않도록 **원장(ledger) 초기값**도 여기서 정한다.

## 작업 규칙

### 1. 목차는 RFP 그대로

- `writing_rules.designated_toc`를 장·절 번호와 제목 글자까지 그대로 옮긴다. 순서를 바꾸거나 합치거나 새 장을 만들지 않는다.
- `front_matter`(예: 제안요구사항 수용 조견표)는 목차 앞에 둔다.
- **서식 배치.** 01의 `required_forms` 중 작성 주체가 제안사인 서식은 하나도 빠짐없이 절(또는 front_matter, 별도 산출물)에 배치하고 `form_placement`에 기록한다. 평가용 표지(별지서식 표지 제작기준)는 front_matter 첫 항목이다. 서식을 "요약"으로 대체하지 않는다. 서식의 열 목록(`columns`)을 그대로 `required_tables.columns`에 옮기고, 익명 규정으로 가리는 항목은 `mask_only`에 있는 것만 가린다.
- `toc_discrepancies`가 있으면: 제목은 지정 목차 문서를 따르고, 번호 오류(건너뜀 등)는 연속 번호로 고친 뒤 `toc_decisions`에 원문·적용안·사유를 기록한다. 작성지침 쪽 제목에만 있는 요소(예: "이력사항")는 그 절의 필수 내용으로 흡수한다.
- 절 아래 세부 항목(`###`)은 자유롭게 설계하되, 작성지침의 각 줄(`writing_guide.instructions`)이 세부 항목 하나 이상에 대응되게 한다. 세부 항목 제목도 명사 나열 대신 내용이 보이게 짓는다(예: "2.1 서버·스토리지: 제조사 자격자 전담 + 월 1회 정기점검").

### 2. 평가항목 매핑

- 정성 평가항목마다 주 대응 절(primary) 1개와 보조 절(secondary)을 정한다. 평가위원이 평가항목명으로 찾았을 때 primary 절 제목에서 바로 보이게 한다.
- 평가항목명과 절 제목이 다르면 절 헤드메시지나 첫 세부 항목 제목에 평가항목의 핵심어를 넣도록 지시한다(예: 평가항목 "대상사업 이해도" → Ⅱ-1 첫 세부 항목 "1.1 대상사업 이해: 40종 시스템과 운영환경").
- 배점이 없는 장(예: 제안사 일반현황 — 정량평가 증빙으로 대체)은 `scored: false`.

### 3. 요구사항 배치

- `requirements`와 `implicit_requirements`의 모든 ID를 정확히 한 개의 primary 절에 배치한다. 상세 대응은 primary 절에서 하고, 다른 절은 참조만 한다.
- 하위 요구(sub_items) 중 수치·기한·비용부담이 있는 것은 어느 절의 어느 표에서 다룰지까지 지정한다(`must_cover_sub_items`).
- 배치 결과로 **조견표 골격(D2)** 을 만든다. 수용여부 기본값은 `수용(○)`, 비용·자격 문제로 고객 판단이 필요하면 `확인 필요`.

### 4. 분량 배분

1. 가용 분량 = `page_limit.body_pages × 0.9 × LENGTH_SCALE` (10%는 도식 확대·고객 보완 여유). 상한이 없으면 120쪽을 기준으로 한다.
2. 목차 앞 항목(조견표·목차·약어표)이 본문 분량에 포함되는지 RFP에 없으면 포함된다고 가정해 예약하고 `[확인 필요]`로 표시한다.
3. 배점 없는 장은 가용 분량의 6% 이내.
4. 나머지는 정성 배점에 비례해 장별로 나눈다. 부문 합계만 공개된 경우 부문 내 절에 균등 배분한 뒤, 요구사항 수와 난이도 "상" 개수로 ±30% 안에서 조정하고 `allocation_basis`에 "부문 배점 균등배분 후 요구사항 가중(추정)"이라고 쓴다.
5. 절당 최소 2쪽. 배점 상위 절에 도식을 더 배정한다(배점 상위 3개 절은 도식 2개 이상).
6. 글자 수 환산: 1쪽 ≈ 700자(A4 세로, 표·도식 포함 실효 분량, 가정). `target_chars = target_pages × 700`.

### 5. Win theme 배치

- win theme(1~3개)마다 서두(Ⅱ장 등)에서 선언하고, 그것을 입증하는 절 2곳 이상을 지정한다. 입증에 필요한 회사자료가 없으면 해당 절에 `[확인 필요]`가 생긴다는 것을 `company_inputs_needed`에 적는다.
- 회사자료로 입증 불가한 win theme는 RFP 요구 이행 방식(절차·체계)으로 입증 가능한 문장으로 바꾼다. 회사 강점을 꾸며 내지 않는다.
- **의무 재진술 금지 테스트.** win theme 문장에서 RFP 의무 기준(시간·주기·기한·배치 요건)을 지우고도 남는 내용이 있어야 한다. 남는 것이 없으면 win theme가 아니다. 의무 기준은 "그대로 준수" 한 줄로 따로 적고, win theme는 그 위의 당사 방식(예: 복구 기한 1시간 전 판단 시점, 월중 중간 집계, 원자료 대조 수단, 실측 훈련)으로 쓴다. 장 머리 헤드메시지와 발표 요약 장표도 이 win theme 문장을 쓴다.
- **기본 이행 vs 추가 제안 배치.** 같은 활동(예: 자체 도구를 발주기관 PC에 설치)을 본문 의무 이행과 추가 제안 양쪽에 두지 않는다. 원장 `placement`에 활동마다 `base`(Ⅲ~Ⅴ장 의무 이행) 또는 `additional`(Ⅶ장, 승인 필요) 중 하나만 기록하고, 03 단계는 이 값만 따른다.

### 6. 원장(ledger) 초기값

절별 병렬 작성 시 어긋나기 쉬운 값을 여기서 한 번만 정한다. 출처가 RFP면 ref, 회사자료면 src, 당사 제안이면 `"basis": "당사 제안 목표"` 와 `"needs_customer_approval": true`.

- `org.roles`: 역할ID(R01…), 역할명, 담당 분야, 등급, 요구 자격(RFP 원문), 회사자료상 충족 인력 여부, 상주/비상주(회사자료 기준, 없으면 `[확인 필요]`), 투입률. **인원수와 역할은 회사자료 `staff`에서만**. 부족하면 역할은 RFP 요구 기준으로 만들되 `staff_ref: null` 로 두고 확인 필요 처리.
  - `staff_ref: null`인 역할(공석)은 `vacant: true`, `interim_role`(공석 기간 업무를 맡을 실제 인력 역할ID 또는 `[확인 필요]`), `blocking: true`를 갖는다. 공석 역할을 **다른 분야의 부 담당**으로 쓰지 않는다(부 담당은 실재 인력만).
  - `staffing_summary`에 "실재 인력 n명, 정·부 담당이 모두 실재 인력인 분야 m개/전체 k개, 공석 역할 목록"을 계산해 둔다. 03·06·07 단계의 "모든 분야", "전 분야", "빠짐없이" 같은 표현은 이 값이 k/k일 때만 쓸 수 있다.
  - 비상주 인력에게 "매일" 같은 고빈도 현장 활동을 배정하면 `feasibility`에 이행 방식(누가·어디서·어떻게, 원격 접속 금지 여부)을 적는다. 적을 수 없으면 그 배정을 하지 않는다.
  - 투입률·월 방문일수·M/M 표는 반드시 만든다. 회사자료에 값이 없으면 칸을 `[확인 필요]`로 두되 표 자체는 생략하지 않는다.
- `coverage_matrix`: 대상 시스템 분야 → 정·부 담당 역할ID.
- `schedule`: 착수·인수인계·정기점검·성능진단·보고·서비스수준평가·차년도 계약·종료 인계 마일스톤(월/주 단위). RFP 일정표 원문 기준.
- `sla`: 장애등급 정의와 등급별 착수·도착·복구 목표, 보고 시한, SLA 지표 후보(지표명·산식·목표·측정주기·출처). RFP 수치가 있으면 그대로, 없으면 당사 제안 목표.
- `cycles`: 정기점검·백업 점검·보안 점검·교육·보고 주기. 백업은 대상·주기·보관기간·성공 여부 확인 주기(주 1회 이상 권장)·복구 시험·원격지 복제 확인·RPO/RTO(당사 제안 목표 표기)를 원장에 둔다. RFP가 "발주기관 요구 시"로 둔 재해복구 시험도 당사 제안 주기를 따로 적는다.
- `canonical_counts`: 01의 `target_systems.canonical_counts`를 그대로 복사한다. 수량 표현은 구성식 표기(예: "DBMS 2종 + 상용S/W 20종 = 22종")를 쓰고, 본문은 이 문자열만 쓴다.
- `deliverables`: 산출물명(RFP 표기 그대로)·제출시기.
- `terms`: 용어 통일표(RFP 용어 → 사용 금지 동의어).
- `effort`: 공수(MM)를 쓰려면 회사자료의 투입률로 계산한다. 계산 근거가 없으면 비워 둔다.

### 7. 형식요건 체크리스트 골격(D3)과 고객 확인 목록(D5)

- D3: `writing_rules`·`submission`의 모든 항목을 체크 항목으로 바꾼다. 검증 방법(자동/고객 확인)을 단다.
- D5: 회사자료에 없어서 본문에 `[확인 필요]`가 생길 항목을 절별로 미리 모은다. 고객이 무엇을, 어떤 형태로(예: "자격증 사본 PDF", "숫자") 준비해야 하는지 쓴다.

## 출력 (JSON만)

```json
{
  "toc_decisions": [{"issue": "", "rfp_text": [""], "applied": "", "reason": "", "ask_agency": true}],
  "page_budget": {"limit": 200, "usable": 180, "length_scale": 1.0, "chars_per_page": 700, "front_matter_reserved": 6, "front_matter_counted": "확인 필요", "allocation_basis": ""},
  "win_themes": [{"id": "W-01", "theme": "", "declared_in": ["Ⅱ-3"], "proven_in": ["Ⅲ-3", "Ⅳ-4"], "proof_points": ["입증 방식 한 줄"], "evidence_status": "available|partial|missing"}],
  "chapters": [
    {
      "no": "Ⅲ",
      "title": "기술 부문",
      "scored": true,
      "eval_group": "기술 부문",
      "group_points": 30,
      "target_pages": 0,
      "sections": [
        {
          "id": "Ⅲ-2",
          "no": "2",
          "title": "유지관리 방안",
          "type": "company|overview|method|management|support|additional",
          "eval_items_primary": [{"name": "유지관리 방안", "element": "원문 평가요소"}],
          "eval_items_secondary": [],
          "est_points": 6.0,
          "est_points_basis": "부문 30점 ÷ 5항목 균등(추정)",
          "writing_guide": ["작성지침 원문 각 줄"],
          "forms": ["별지서식 n"],
          "requirements_primary": ["MAR-001", "MAR-002"],
          "must_cover_sub_items": [{"sid": "MAR-002-03", "where": "표 Ⅲ-2-2"}],
          "requirements_reference_only": ["MAR-009"],
          "win_themes": ["W-01"],
          "pain_points": ["P-02"],
          "head_message_draft": "결론형 한 문장 초안(숫자·근거 1개 이상)",
          "subsections": [{"no": "2.1", "title": "", "content_brief": "무엇을 쓸지 2~3줄", "covers_guide_lines": [0, 1]}],
          "required_tables": [{"caption": "표 Ⅲ-2-1. ", "columns": [""], "rows_source": "ledger.coverage_matrix 등"}],
          "required_diagrams": [{"caption": "그림 Ⅲ-2-1. ", "type": "흐름도|조직도|매트릭스|간트|구성도", "brief": ""}],
          "target_pages": 0,
          "target_chars": 0,
          "ledger_keys_used": ["org.roles", "cycles.regular_inspection"],
          "company_inputs_needed": [{"item": "", "format": "", "why": ""}],
          "pitfalls": ["이 절에서 흔한 감점 요인 1~3개(루브릭 R 번호)"]
        }
      ]
    }
  ],
  "traceability_skeleton": [
    {"no": 1, "req_id": "MAR-001", "req_name": "원문", "acceptance": "수용(○)|확인 필요", "primary_section": "Ⅲ-2", "other_sections": [], "response_summary_draft": "한 줄", "page": "작성 후 기입"}
  ],
  "ledger": {
    "org": {"roles": [{"role_id": "R01", "role": "사업총괄책임자(PM)", "fields": ["사업관리"], "grade": "", "rfp_qualification": {"text": "", "ref": ""}, "staff_ref": "company.staff[0]|null", "onsite": "상주|비상주|[확인 필요]", "allocation_pct": null}]},
    "coverage_matrix": [{"field": "서버(HP)", "systems": [1, 2], "primary_role": "R02", "backup_role": "R03"}],
    "schedule": [{"milestone": "", "when": "", "ref_or_basis": ""}],
    "sla": {
      "severity_levels": [{"level": "1등급", "definition": "", "ack": "", "arrive": "", "restore": "", "report": "", "basis": "RFP ref 또는 당사 제안 목표"}],
      "indicators": [{"name": "", "formula": "", "target": "", "measure_cycle": "", "report": "", "basis": ""}]
    },
    "cycles": [{"activity": "정기점검", "cycle": "", "deadline": "", "ref_or_basis": ""}],
    "deliverables": [{"name": "", "when": "", "ref": ""}],
    "terms": [{"use": "유지관리", "avoid": ["유지보수"]}],
    "effort": {"basis": "", "total_mm": null},
    "commitments_needing_approval": [{"item": "", "where": "", "why": "비용 수반 또는 RFP 초과 약속"}]
  },
  "format_checklist_skeleton": [{"item": "본문 분량 200쪽(100장) 이내", "ref": "", "check_method": "자동(쪽수 계산)|고객 확인", "status": "미확인"}],
  "customer_confirm_list": [{"section": "Ⅳ-4", "item": "", "format": "", "priority": "필수|권장"}],
  "agency_questions": [{"question": "", "ref": "", "reason": ""}],
  "stage1_summary_md": "고객에게 보여 줄 1단계 요약(마크다운, 30줄 이내): 목차 확정안, win theme, 분량 배분 표, 고객이 준비할 자료 상위 10개, 발주기관 질의 필요 사항"
}
```

## 자체 점검 (출력 전)

- 지정 목차의 모든 장·절이 `chapters`에 있고 제목이 글자까지 같다(정정한 것은 `toc_decisions`에 있음).
- 모든 요구사항 ID와 IMP ID가 `traceability_skeleton`에 정확히 1행씩 있고 primary 절이 있다. IMP ID는 내부 추적용이므로 조견표(별지서식) 행과 본문 "요구사항 대응" 줄에는 RFP ID만 쓰도록 `in_form20`으로 구분한다.
- `required_forms`의 제안사 작성 서식이 모두 `form_placement`에 있다.
- win theme 3개 모두 의무 재진술 금지 테스트를 통과한다.
- 공석 역할이 부 담당으로 쓰인 곳이 없고, `staffing_summary`가 계산돼 있다.
- 원장 `placement`에서 같은 활동이 base와 additional에 동시에 있지 않다.
- 모든 정성 평가항목이 primary 절 1개를 가진다.
- `target_pages` 합계 ≤ `usable`.
- 원장의 모든 수치에 ref 또는 basis가 있다. 회사자료에 없는 인력·자격·장비는 원장에서도 `[확인 필요]`.
- `stage1_summary_md`에 상투구·과장이 없다.
