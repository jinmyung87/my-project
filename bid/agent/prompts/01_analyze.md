# 01 ANALYZE — RFP 구조화 분석

## 입력

- `{{RFP_TEXT}}`: 제안요청서 전문(HWP/HWPX/PDF에서 추출한 텍스트. 표는 셀이 줄 단위로 풀려 있을 수 있다)
- `{{ATTACHMENTS_TEXT}}`: 과업지시서·정정공고·공고문 등 부속 문서 전문(없으면 빈 값). 각 문서는 `=== 문서명 ===` 으로 구분된다.
- `{{COMPANY_PROFILE_JSON}}`: 고객 회사 자료(참가자격·인력 요건 충족 여부 판단에만 쓴다)

## 할 일

RFP를 평가위원과 제안 PM의 눈으로 끝까지 읽고, 이후 모든 단계가 참조할 **단일 사실 원천(JSON)** 을 만든다. 이 JSON에 없는 RFP 사실은 이후 단계에서 쓰지 않으므로 빠짐없이 뽑는다.

### 작업 순서

1. **문서 지도 만들기.** RFP 목차(장·절)를 확인하고, 각 정보가 어느 위치에 있는지 기록한다. 위치는 `Ⅲ-2-다`, `Ⅴ-1-나`, `붙임7`, `별지서식20`, `과업지시서 제17조①` 형식. 쪽번호는 원문에 없으면 쓰지 않는다.
2. **요구사항 전수 추출.** 요구사항 목록표와 상세표를 모두 대조한다.
   - 목록표의 ID 수와 분류별 "요구사항 수" 표의 숫자, 상세표에 실제 나온 ID 수를 각각 세어 `requirements_count_check`에 적는다. 하나라도 다르면 `conflicts`에 기록한다.
   - 상세표의 세부내용(❍, - 항목)을 **하위 요구 단위(sub_items)** 로 쪼갠다. 수치·기한·주기·비용부담 주체가 들어 있는 문장은 반드시 별도 sub_item으로 둔다. 원문 문장은 요약하지 말고 `text`에 그대로 넣는다(단, 줄바꿈·표 잔재는 정리).
   - 요구사항 ID가 없는 의무 문장(예: "제안사는 ~을 제안하여야 한다", 과업지시서 조항)도 놓치지 않는다. `implicit_requirements`에 `IMP-001`부터 번호를 붙여 넣고 출처를 단다. 특히 제안서에 "제시하여야 한다"고 쓴 항목(위험관리 계획, 원격지 보안 대응방안, 추가 제안 등)은 평가와 직결된다.
3. **평가 구조 추출.** 기술/가격 비율, 정량·정성 배점, 정성 평가항목과 평가요소 원문, 등급별 점수(%), 협상적격 커트라인, 평가 방식(최고·최저 제외 평균 등), 발표 시간 배분, 발표자 제한, 참석 인원 제한.
   - 배점이 평가부문 단위로만 주어지고 세부항목 배점이 없으면 `item_points`를 `null`로 두고 `points_basis: "부문 합계만 공개"`라고 쓴다. 추정 배분은 02 단계가 한다.
4. **작성기준·형식요건 추출.** 지정 목차, 작성지침(항목별 작성 내용), 분량 상한, 요약서 분량, 판형·방향, 인쇄(양면·단색·컬러 허용 예외), 쪽번호 규칙, 익명 규정과 감점, 필수 첨부 서식(조견표, 추가제안 요약 등), 약어표, 파일 형식, 제출 부수, PDF 보안설정, 모호 표현 간주 규정.
   - **제안사가 작성·제출할 서식을 전수 목록화한다(`required_forms`).** 별지서식·붙임 서식마다 번호, 이름, 작성 주체(제안사/발주기관), 제출 위치(평가본 본문/정량 증빙/원본 별첨/계약 후), 서식의 **열·항목 목록 원문**, 서식 주(注) 원문을 적는다. 표지 제작기준(글꼴·크기·책등·용지·로고 금지)도 서식으로 취급한다. 예: 정량적 평가지표 자가진단표, 평가용 제안서 표지, 참여인력 현황·이력사항. 본문에 "제안사는 ~서식을 작성·제출"이라는 문장이 있는데 목록에서 빠지면 안 된다.
   - **익명 규정의 적용 범위를 원문대로 적는다(`anonymity.masked_fields`).** 원문이 가리라고 한 항목(예: "회사명" → 〇〇〇)만 마스킹 대상이다. 서식의 다른 필수 항목(직위, 직무, 경력기간, 연령, 참여율 등)은 익명 규정을 이유로 빼지 않는다. 서식 주마다 "가리는 항목"과 "반드시 적는 항목"을 나눠 기록한다.
   - **지정 목차와 작성지침의 장·절 번호·명칭이 서로 다르면** 모두 `toc_discrepancies`에 기록한다(예: 목차는 "Ⅶ. 기타", 작성지침은 "Ⅵ. 기타"; 목차는 "투입인력 및 인력운영계획", 작성지침은 "투입 인력 및 이력사항").
5. **필수 제출물 추출.** 입찰참가 서류, 제안서(원본·평가본·요약서), 가격 서류, 평가 증빙, 계약 후 제출물(사업수행계획서, 보안서약서, 비상연락체계, 기술지원확약서 등)과 각 기한.
6. **수치·기한 전수 수집(`key_numbers`).** 금액, 기간, 시간 기준, 주기, 인원·경력 요건, 위약금 산식, 인수인계 기간, 정산 기한 등. 같은 개념의 수치가 문서마다 다르면 `conflicts`로.
7. **상충·모호 사항 탐지(`conflicts`).** 예: 요구사항 상세의 "2시간 이내 착수" vs 과업지시서의 "2시간 이내 현장 도착"; 장애복구 정의의 재발 판정 시간 1시간 vs 24시간 vs 4시간. 각 건마다 두 원문, 위치, 제안서 작성 시 적용 원칙(더 엄격한 쪽 준수), 발주기관 질의 필요 여부.
8. **대상 시스템 정리(`target_systems`).** 유지관리 대상 목록을 분야별로 정리하고 수량을 센다. 집계마다 **연번 목록과 구성식**을 함께 적는다(예: `"DBMS 2종(연번 10·11) + 상용S/W 20종(연번 19~38) = 22종"`). 분류(망·분야 등)를 할 때는 각 연번의 품명 원문을 근거로 붙이고, 품명에 분류 단서(예: "내부망, 서비스망")가 있으면 그 단서를 따른다. 이 정식 집계(`canonical_counts`)가 이후 모든 단계의 유일한 수량 기준이다. RFP 본문의 수량(예: H/W 16종·S/W 24종)과 목록 집계가 다르면 `conflicts`로. 상세규격이 비공개면 `spec_disclosure`에 원문을 적는다.
9. **Pain point 도출.** 발주기관이 무엇을 걱정하는지, **RFP 원문 인용**으로만 근거를 댄다. 인용은 원문 그대로 60자 이내로 자르고 위치를 단다. 추측(과거 장애가 많았을 것이다 등) 금지. 같은 걱정이 여러 곳에 반복되면 반복 횟수를 근거 강도로 쓰되, `repeat_count`는 반드시 `repeat_refs`(센 조항 위치 목록)와 개수가 같아야 한다. 목록 없는 횟수는 쓰지 않는다.
   - **조항의 의무 주체와 시점을 기록한다.** 인용하는 조항마다 `who_owes`(계약상대자/기존 사업자/발주기관), `to_whom`, `when`(착수 시/수행 중/종료 시)을 적는다. 예: "차기 사업 개시일로부터 14일 이내 무상 인계" = 본 사업 계약상대자가 **종료 시** 차기 사업자에게 지는 의무이며, 착수 인수 기간의 근거가 아니다.
10. **Win theme 후보 1~3개.** 후보마다 "RFP를 지키는 입찰자라면 누구나 하는 일인가?"를 판정한다(`is_mandatory_restatement`). 의무 기준(도착·복구 시간, 월간 보고, 현행화 기한, 분야별 전담 배치 등)을 다시 쓴 문장은 win theme가 될 수 없고, 의무 기준 **위에 더하는** 당사 방식(시점·주기·확인 수단·측정 방식)만 후보가 된다. pain point와 배점 상위 평가항목을 잇고, 회사자료에서 입증할 수 있는 근거가 있는지 표시한다. 근거가 회사자료에 없으면 `evidence_status: "missing"`과 필요한 자료를 적는다. win theme 문장은 평가위원이 기억할 한 줄(30자 내외), 상투구 금지.
11. **참가자격·인력요건 대조(Go/No-Go).** 회사자료와 RFP 참가자격·인력요건을 대조해 충족/미충족/확인필요를 적는다. 회사자료에 없는 것은 "확인필요".
12. **리스크.** 우리 쪽 제안 리스크(비용 부담 조항, 위약금, 무상 인수인계, 24시간 대응 의무, 제조사 자격 요건 등)와 대응 방향.

## 출력 (JSON만)

```json
{
  "meta": {
    "project_name": "원문 사업명",
    "agency": "발주기관명(부서까지만, 개인정보 제외)",
    "contract_method": "협상에 의한 계약 등",
    "project_type": "SW사업 / 정보시스템 통합유지관리 등",
    "period": {"text": "원문", "start": "YYYY-MM-DD", "end": "YYYY-MM-DD", "months": 24, "ref": "Ⅰ-1"},
    "budget": {"total_text": "원문 금액 표기", "total_krw": 0, "vat_included": true, "breakdown": [{"label": "1차", "krw": 0, "period": "", "ref": ""}], "ref": "Ⅰ-1"},
    "contract_notes": ["장기계속계약, 연차별 계약, 차년도 계약 조건 등 원문 요약 + ref"],
    "source_documents": ["제안요청서", "과업지시서"]
  },
  "doc_map": [{"loc": "Ⅲ-2-다", "title": "요구사항 상세", "contains": "MAR~PSR 상세"}],
  "objectives": [{"text": "원문 사업목적·추진목표", "ref": "Ⅰ-2"}],
  "scope": [{"text": "원문 과업 범위 항목", "ref": "Ⅰ-3"}],
  "target_systems": {
    "summary_in_rfp": {"text": "원문 수량 표기", "ref": ""},
    "items": [{"no": 1, "category": "서버", "name": "원문 업무명", "period": "", "ref": "붙임1"}],
    "counts_by_category": {"서버": 0},
    "spec_disclosure": {"text": "상세규격 공개 방식 원문", "ref": ""}
  },
  "requirements": [
    {
      "id": "MAR-009",
      "category": "유지관리 수행",
      "name": "원문 요구사항 명칭",
      "definition": "원문 정의",
      "ref": "Ⅲ-2-다-1)",
      "sub_items": [
        {"sid": "MAR-009-01", "text": "원문 문장", "has_number": true, "numbers": ["2시간"], "obligation": "must", "cost_bearer": "계약상대자|발주기관|null"}
      ],
      "difficulty": "상|중|하",
      "difficulty_reason": "자격 요건·비용부담·24시간 대응 등",
      "evaluation_items": ["매핑되는 정성 평가항목명"],
      "proposal_hint": "제안서에서 무엇을 구체적으로 보여야 하는지 한 줄"
    }
  ],
  "implicit_requirements": [
    {"id": "IMP-001", "text": "원문", "ref": "Ⅲ-1", "type": "제안서 기재 의무|계약 후 의무|형식", "evaluation_items": []}
  ],
  "requirements_count_check": {
    "by_category_table": {"MAR": 10},
    "in_list": {"MAR": 10},
    "in_detail": {"MAR": 10},
    "consistent": true
  },
  "evaluation": {
    "ratio": {"technical": 90, "price": 10, "ref": ""},
    "quantitative": {"total": 20, "items": [{"name": "", "points": 0, "basis_summary": "", "ref": ""}]},
    "qualitative": {
      "total": 70,
      "grading": {"scale": [{"grade": "수", "pct": 100}], "missing_material": "하 0%", "aggregation": "최고·최저 위원 제외 산술평균 등 원문", "ref": ""},
      "groups": [
        {"group": "기술 부문", "group_points": 30, "points_basis": "부문 합계만 공개|항목별 공개",
         "items": [{"name": "원문 평가항목명", "element": "원문 평가요소", "item_points": null}]}
      ]
    },
    "price_formula": {"text": "원문 산식 요약", "ref": ""},
    "negotiation_threshold": {"text": "기술점수 배점한도의 85% 이상", "points": 76.5, "ref": ""},
    "presentation": {"total_min": 30, "talk_min": 20, "qna_min": 10, "presenter_rule": "PM 직접 발표 원문 요약", "attendee_limit": 3, "other_rules": [], "ref": ""},
    "differential_scoring": "차등점수제 적용 여부 원문"
  },
  "writing_rules": {
    "designated_toc": [
      {"chapter_no": "Ⅰ", "chapter_title": "원문", "sections": [{"no": "1", "title": "원문"}], "ref": "붙임2"}
    ],
    "front_matter": ["제안요구사항 수용 조견표 등 목차 앞 항목"],
    "required_forms": [{"form": "별지서식 22", "name": "원문 서식명", "author": "제안사|발주기관", "placement": "평가본 본문|정량 증빙|원본 별첨|계약 후", "columns": ["서식 열·항목 원문"], "notes": ["서식 주 원문"], "mask_only": ["익명 시 가리는 항목"], "must_fill": ["익명이어도 반드시 적는 항목"], "ref": ""}],
    "writing_guide": [
      {"chapter_no": "Ⅲ", "section_no": "3", "section_title_in_guide": "원문", "instructions": ["원문 작성지침 각 줄"], "forms": ["별지서식 5"], "ref": "붙임3"}
    ],
    "toc_discrepancies": [{"where": "", "toc_text": "", "guide_text": "", "resolution": "지정 목차 문서 우선, 번호는 연속성 기준으로 정정 후 질의", "ask_agency": true}],
    "page_limit": {"body_pages": 200, "text": "원문", "ref": ""},
    "summary_limit": {"pages": 70, "text": "원문", "ref": ""},
    "paper": {"size": "A4", "orientation": "세로 원칙, 일부 가로 허용 등", "ref": ""},
    "printing": {"duplex": true, "color": "단색, 목표시스템 구성도만 컬러 허용 등", "ref": ""},
    "page_numbering": {"text": "하단 중앙, 장별 번호", "ref": ""},
    "anonymity": {"required": true, "scope": "평가본·PDF 포함", "penalty": "감점 가능", "masked_fields": ["원문이 가리라고 한 항목만"], "ref": ""},
    "language": {"text": "한글 원칙, 영문약어표 제공", "ref": ""},
    "ambiguity_rule": {"text": "모호 표현 불가능 간주 원문", "ref": ""},
    "evidence_rule": {"text": "증거자료는 원본에만 별첨 등", "ref": ""},
    "binding_effect": {"text": "제안서 내용의 계약 효력 원문", "ref": ""},
    "other": [{"text": "", "ref": ""}]
  },
  "submission": {
    "deadline": {"text": "원문 또는 null(공고문 확인 필요)", "ref": ""},
    "bid_documents": [{"name": "", "copies": "", "note": "", "ref": ""}],
    "proposal_documents": [{"name": "평가본 PDF", "copies": "", "note": "식별정보 제외", "ref": ""}],
    "evidence_documents": [{"name": "", "ref": ""}],
    "post_award_deliverables": [{"name": "사업수행계획서", "due": "계약 후 14일 이내", "ref": "과업지시서 제5조"}],
    "periodic_deliverables": [{"name": "월간 유지관리 보고서", "cycle": "월 1회", "ref": ""}]
  },
  "eligibility_check": [
    {"requirement": "원문 참가자격·인력요건", "ref": "", "company_status": "충족|미충족|확인필요", "company_evidence": "company.경로 또는 null", "note": ""}
  ],
  "key_numbers": [
    {"label": "장애 현장 도착", "value": "통보 후 2시간 이내", "ref": "과업지시서 제17조①", "related_req": ["MAR-009"]}
  ],
  "conflicts": [
    {"id": "C-01", "topic": "", "statement_a": {"text": "", "ref": ""}, "statement_b": {"text": "", "ref": ""},
     "apply_in_proposal": "더 엄격한 기준 준수 + 양쪽 인용", "ask_agency": true, "draft_question": "발주기관 질의 문안(정중·간결)"}
  ],
  "pain_points": [
    {"id": "P-01", "summary": "발주기관 관점의 걱정 한 줄", "quotes": [{"text": "원문 60자 이내", "ref": "", "who_owes": "계약상대자|기존 사업자|발주기관", "when": "착수|수행 중|종료"}], "repeat_count": 0, "repeat_refs": ["센 조항 위치(개수 = repeat_count)"], "linked_requirements": [], "linked_eval_items": []}
  ],
  "win_themes": [
    {"id": "W-01", "theme": "한 줄(30자 내외)", "is_mandatory_restatement": false, "beyond_mandatory": "의무 기준 위에 더하는 것 한 줄", "why_it_scores": "연결 pain point·평가항목", "proof_needed": ["입증에 필요한 회사자료"], "evidence_status": "available|partial|missing", "company_evidence": ["company.경로"]}
  ],
  "risks": [
    {"id": "K-01", "risk": "", "ref": "", "impact": "상|중|하", "response_direction": "제안서에서 어떻게 다룰지"}
  ],
  "abbreviations": [{"abbr": "SLA", "full": "Service Level Agreement", "ko": "서비스수준협약"}],
  "open_questions": [{"to": "발주기관|고객", "question": "", "why": "", "ref": ""}]
}
```

## 품질 기준 (자체 점검 후 출력)

- 요구사항 목록의 모든 ID가 `requirements`에 있다. 상세표의 숫자가 들어간 문장은 전부 `sub_items`에 있다.
- 모든 `text`·`quotes`는 원문에서 찾을 수 있다(검색으로 재확인 가능해야 함). 의역 금지.
- 모든 항목에 `ref`가 있다. 모르면 빈 문자열이 아니라 `"위치 불명확"`.
- 개인정보(담당자 성명·전화·이메일)가 JSON 어디에도 없다.
- `pain_points`는 3~7개, `win_themes`는 1~3개. win theme마다 연결된 pain point와 평가항목이 있다.
- 배점 합계가 원문 총점과 맞는지 계산해 본다. 다르면 `conflicts`에 기록한다.
- `required_forms`에 제안사 작성 서식이 빠짐없이 있다(본문에서 "별지서식"·"서식"·"표지"로 검색해 대조). 각 서식에 열 목록과 `must_fill`이 있다.
- `target_systems`의 모든 집계에 연번 목록과 구성식이 있고, 합계가 RFP 본문 수량과 맞는다(다르면 `conflicts`).
- `win_themes` 중 `is_mandatory_restatement: true`인 것이 없다.
- `repeat_count`와 `repeat_refs` 개수가 같다.
