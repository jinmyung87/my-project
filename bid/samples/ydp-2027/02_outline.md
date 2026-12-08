> ※ 본 문서는 가상 회사 예시 데이터로 작성한 샘플입니다. 실제 회사·인력·실적이 아닙니다.
## 1단계 확인본: 2027~2028년 영등포구 정보시스템 통합유지관리 용역
- 목차: 붙임2 그대로 6개 장 27개 절(§ 조견표 포함). 'Ⅶ. 기타' 장 번호는 붙임3(Ⅵ)과 달라 발주기관에 질의, 회신 전 붙임2 표기 유지.
- 평가항목 15개 모두 전담 절 1개 지정. 전략 및 방법론(10점)은 전용 장이 없어 Ⅱ-1(대상사업 이해도)·Ⅱ-2(추진전략 및 수행방법)가 받습니다.
- Win theme: W-01 통보 후 2시간 도착·6시간 복구를 시간표로 지킴 / W-02 SLA 월간 수치 보고로 2027 하반기 평가 대비 / W-03 40종 분야별 정·부 담당과 7일 내 기록.

| 장 | 정성 배점 | 배정 쪽수 |
|---|---|---|
| §. 목차 | - | 8 |
| Ⅰ. 제안사 일반현황 | - | 10 |
| Ⅱ. 제안개요 | 10 | 18 |
| Ⅲ. 기술 부문 | 30 | 76 |
| Ⅳ. 사업관리 부문 | 15 | 36 |
| Ⅴ. 사업지원 부문 | 10 | 19 |
| Ⅶ. 기타 | 5 | 9 |
| 합계(가용 180쪽) | 70 | 176 |

준비할 자료 상위 10개(필수):
1. [Ⅰ-3] P1 계약금액의 부가가치세 포함 여부 — 예/아니오 + 실적증명원 사본
2. [Ⅱ-2] 사업비 외 추가비용 발생 항목 유무와 금액 — 항목별 금액(원)
3. [Ⅲ-2] 현장 열람 결과: 서버·스토리지·스위치·백업장비 제조사·모델·OS 버전 — 목록 XLSX(열람 메모 기반)
4. [Ⅲ-2] 상용 보안 S/W·미들웨어 전담자(R11·R12) 지정 — 역할·등급·자격·경력
5. [Ⅲ-3] 출동 거점에서 영등포구청까지 이동시간(평일 주간·야간) — 분 단위
6. [Ⅲ-4] 대체 운영용 예비 서버·스위치 보유 여부와 사양 — 목록(장비 유형·사양·수량)
7. [Ⅲ-4] IBM 서버·스토리지·백업장비·SAN 스위치 부품 수급 경로 — 협약서 또는 견적 회신
8. [Ⅲ-4] 부품공급 협약서 사본(HP·Dell) — PDF
9. [Ⅳ-4] Dell 서버 담당(R04)의 제조사 자격 취득 계획 또는 자격 보유 대체인력 — 자격명·취득 예정일 또는 인력 이력
10. [Ⅳ-4] HPE·IBM 서버 자격의 정확한 명칭·등급 — 자격증 사본

발주기관 질의 18건: 2시간 착수/도착·6시간/4시간 복구 기준, 원격조치 허용 범위, 제조사 유지관리 계약 비용 포함 여부, 평가본 성명 기재, 원본·요약서 제출, 장 번호 등.

---

## 02 OUTLINE 전체(JSON, 03 단계 입력)

```json
{
 "_notice": "※ 본 문서는 가상 회사 예시 데이터로 작성한 샘플입니다. 실제 회사·인력·실적이 아닙니다.",
 "toc_decisions": [
  {
   "issue": "마지막 장 번호 불일치",
   "rfp_text": [
    "붙임2 제안서 목차: Ⅶ. 기타 / 1. 추가 제안사항",
    "붙임3 작성지침: Ⅵ. 기 타"
   ],
   "applied": "붙임2 표기 'Ⅶ. 기타 — 1. 추가 제안사항' 유지(Ⅵ 결번)",
   "reason": "평가위원은 붙임2 목차로 찾으며 RFP Ⅴ-1-나가 붙임2 준수를 요구. 연속 번호(Ⅵ) 정정은 발주기관 회신 시 장 번호만 교체(본문 영향 없음)",
   "ask_agency": true
  },
  {
   "issue": "Ⅳ-4 제목 불일치",
   "rfp_text": [
    "붙임2: 투입인력 및 인력운영계획",
    "붙임3: 투입 인력 및 이력사항"
   ],
   "applied": "제목은 붙임2, 이력사항(별지서식 6·7)은 4.1 세부 항목으로 흡수",
   "reason": "지정 목차 우선, 작성지침 요소 누락 방지",
   "ask_agency": false
  },
  {
   "issue": "Ⅳ-7 제목 불일치",
   "rfp_text": [
    "붙임2: 상호협력 및 기술지원 체계",
    "붙임3: 상호협력 관계"
   ],
   "applied": "제목은 붙임2, '분야별 전문업체 참여 및 상호협력 방안'을 7.1로",
   "reason": "지정 목차 우선",
   "ask_agency": false
  },
  {
   "issue": "Ⅰ-1·조견표 띄어쓰기",
   "rfp_text": [
    "붙임2: 일반 현황 / 제안요구사항 수용 조견표",
    "붙임3: 일반현황 / 제안요구사항수용조견표"
   ],
   "applied": "붙임2·별지서식 20 표기",
   "reason": "지정 목차 글자 그대로",
   "ask_agency": false
  },
  {
   "issue": "평가항목과 목차 대응 공백",
   "rfp_text": [
    "붙임7: '전략 및 방법론' 10점 — 전용 장 없음",
    "Ⅲ-7·Ⅳ-7·Ⅴ-2 — 직접 평가항목 없음"
   ],
   "applied": "'대상사업 이해도'→Ⅱ-1, '추진전략 및 수행방법'→Ⅱ-2를 primary로 두고 헤드메시지·첫 세부 항목에 평가항목명 명시. 무대응 절은 관련 평가항목 보조로 분량 최소화",
   "reason": "평가위원이 평가항목명으로 찾게 함(R1)",
   "ask_agency": false
  },
  {
   "issue": "영문 약어표 위치",
   "rfp_text": [
    "RFP Ⅴ-1-나: 사용된 영문약어는 약어표를 제공",
    "붙임2: 위치 미지정"
   ],
   "applied": "조견표 다음(목차 영역)에 1쪽 배치, 본문 분량 포함 가정",
   "reason": "목차 구조를 바꾸지 않으면서 요구 충족",
   "ask_agency": true
  }
 ],
 "page_budget": {
  "limit": 200,
  "usable": 180,
  "length_scale": 1.0,
  "chars_per_page": 700,
  "front_matter_reserved": 8,
  "front_matter_counted": "확인 필요(조견표·약어표가 본문 200쪽에 포함되는지 질의, 포함 가정으로 예약)",
  "allocated_total": 176,
  "slack": 4,
  "allocation_basis": "가용 180쪽(200×0.9) − 목차·조견표·약어표 8쪽 − 배점 없는 Ⅰ장 10쪽(가용의 5.6%) = 162쪽을 정성 70점에 비례(1점≈2.31쪽). 부문 합계만 공개되어 부문 내 평가항목 균등배분 후 요구사항 수·난이도 '상' 개수로 ±30% 안에서 조정(추정). 평가항목 없는 Ⅲ-7·Ⅳ-7·Ⅴ-2는 관련 평가항목 몫에서 2~3쪽 배정. 잔여 4쪽은 고객 보완 여유."
 },
 "win_themes": [
  {
   "id": "W-01",
   "theme": "통보 후 2시간 도착·6시간 복구를 시간표와 시점별 조치로 지킨다",
   "declared_in": [
    "Ⅱ-2",
    "Ⅱ-3"
   ],
   "proven_in": [
    "Ⅲ-3",
    "Ⅲ-4",
    "Ⅳ-7",
    "Ⅴ-3"
   ],
   "proof_points": [
    "장애 시간표(2·4·5·6시간 시점별 조치)와 위약금 구간 인용 — Ⅲ-3·Ⅲ-4",
    "예비부품 28개 보유·HP·Dell 4시간 공급 협약 — company.spare_parts",
    "P1 SLA 월평균 장애복구시간 2시간 40분(2025, 내부 집계) — company.projects[0].outcomes[0]"
   ],
   "evidence_status": "partial",
   "gaps": [
    "대체 운영용 예비장비",
    "IBM·스토리지·백업 부품 수급 경로",
    "출동 거점-구청 이동시간·당직 인원"
   ]
  },
  {
   "id": "W-02",
   "theme": "SLA를 매월 숫자로 보고해 2027년 하반기 서비스 수준 평가에 대비한다",
   "declared_in": [
    "Ⅱ-2",
    "Ⅱ-3"
   ],
   "proven_in": [
    "Ⅲ-5",
    "Ⅳ-2",
    "Ⅶ-1"
   ],
   "proof_points": [
    "SLA 지표 8개·산식·측정 데이터 표 — Ⅲ-5",
    "장애·작업 이력 관리 시스템의 접수번호·처리시간 자동 기록 — company.support_operations.monitoring_tools[1]",
    "월간 유지관리 보고서 SLA 장 목차 — Ⅳ-2"
   ],
   "evidence_status": "available",
   "gaps": [
    "SLA 보고서 양식 샘플(비식별)"
   ]
  },
  {
   "id": "W-03",
   "theme": "40종을 분야별 정·부 담당이 맡고 모든 변경을 7일 안에 기록으로 남긴다",
   "declared_in": [
    "Ⅱ-2",
    "Ⅲ-1"
   ],
   "proven_in": [
    "Ⅲ-2",
    "Ⅲ-6",
    "Ⅳ-3",
    "Ⅳ-4",
    "Ⅳ-8"
   ],
   "proof_points": [
    "coverage_matrix 11개 분야 정·부 담당 — Ⅲ-1·Ⅲ-2",
    "자원 변동 7일 이내 현행화·시스템 다이어리 — Ⅲ-6",
    "지자체 통합유지관리 P1·P2 연속 수행 — company.projects[0..1]"
   ],
   "evidence_status": "partial",
   "gaps": [
    "Dell 서버 담당 제조사 자격",
    "상용 보안 S/W·미들웨어 전담(R11·R12) 인력"
   ]
  }
 ],
 "chapters": [
  {
   "no": "§",
   "title": "목차",
   "scored": false,
   "eval_group": null,
   "group_points": null,
   "target_pages": 8,
   "sections": [
    {
     "id": "§-1",
     "no": "1",
     "title": "제안요구사항 수용 조견표",
     "type": "overview",
     "scored": false,
     "eval_items_primary": [],
     "eval_items_secondary": [],
     "est_points": 0.0,
     "est_points_basis": "배점 없음(형식요건·평가 탐색 도구)",
     "writing_guide": [
      "제안서 목차 작성",
      "별지서식을 이용하여 제안요구사항 수용 조견표 작성"
     ],
     "forms": [
      "별지서식 20"
     ],
     "requirements_primary": [
      "IMP-004",
      "IMP-018",
      "IMP-019",
      "IMP-020",
      "IMP-021",
      "IMP-022",
      "IMP-023",
      "IMP-024",
      "IMP-025",
      "IMP-026",
      "IMP-027",
      "IMP-028",
      "IMP-029",
      "IMP-030",
      "IMP-031",
      "IMP-032",
      "IMP-033",
      "IMP-034",
      "IMP-037",
      "IMP-038",
      "IMP-039",
      "IMP-040",
      "IMP-041"
     ],
     "must_cover_sub_items": [],
     "requirements_reference_only": [],
     "win_themes": [],
     "pain_points": [],
     "head_message_draft": "41개 요구사항 전부를 RFP 번호 순으로 수용(○) 표기하고 본문 쪽번호를 1:1로 연결합니다.",
     "subsections": [
      {
       "no": "§.1",
       "title": "목차: 붙임2 장·절 그대로, 절별 쪽번호",
       "content_brief": "장·절 번호와 제목은 붙임2 글자 그대로(Ⅶ 장 번호 포함, toc_decisions 참조). 장별 쪽번호 체계(예: Ⅲ-12)로 표기.",
       "covers_guide_lines": [
        0
       ]
      },
      {
       "no": "§.2",
       "title": "제안요구사항 수용 조견표: 41개 요구사항 × 별지서식 20",
       "content_brief": "별지서식 20 열(연번, 요구사항 번호, 요구사항 명, 수용여부 ○/X, 제안서 내용, 제안서 페이지)을 그대로 사용. 행은 traceability_skeleton 중 RFP ID 41건. IMP 행은 제출본에 넣지 않고 내부 추적용으로만 유지.",
       "covers_guide_lines": [
        1
       ]
      },
      {
       "no": "§.3",
       "title": "영문 약어표: 본문 사용 약어 전부",
       "content_brief": "01 분석 abbreviations 51건 중 본문 사용분만, 한글 풀이 병기 [RFP Ⅴ-1-나]. 위치는 조견표 다음(분량 산정 포함 여부 질의 중).",
       "covers_guide_lines": []
      }
     ],
     "required_tables": [
      {
       "caption": "표 §-1. 제안요구사항 수용 조견표",
       "columns": [
        "연번",
        "요구사항 번호",
        "요구사항 명",
        "수용여부",
        "제안서 내용",
        "제안서 페이지"
       ],
       "rows_source": "traceability_skeleton(in_form20=true 41행), 페이지는 04 검수 후 기입"
      },
      {
       "caption": "표 §-2. 영문 약어표",
       "columns": [
        "약어",
        "원어",
        "한글 풀이"
       ],
       "rows_source": "01 abbreviations 중 본문 사용 약어"
      }
     ],
     "required_diagrams": [],
     "target_pages": 0,
     "target_chars": 0,
     "ledger_keys_used": [
      "terms"
     ],
     "company_inputs_needed": [],
     "pitfalls": [
      "R2: 41건 중 누락 또는 '전 항목 수용' 한 줄 처리",
      "R14: 조견표 쪽번호와 본문 쪽번호 불일치",
      "R14: 수용여부를 ○/X 외 기호(△ 등)로 표기 — 별지서식 20 주는 ○ 또는 X만 허용"
     ],
     "front_matter": true,
     "front_matter_pages": {
      "목차": 2,
      "조견표": 5,
      "약어표": 1
     }
    }
   ]
  },
  {
   "no": "Ⅰ",
   "title": "제안사 일반현황",
   "scored": false,
   "eval_group": null,
   "group_points": null,
   "target_pages": 10,
   "sections": [
    {
     "id": "Ⅰ-1",
     "no": "1",
     "title": "일반 현황",
     "type": "company",
     "scored": true,
     "eval_items_primary": [],
     "eval_items_secondary": [],
     "est_points": 0.0,
     "est_points_basis": "배점 없음(정량평가 증빙으로 대체)",
     "writing_guide": [
      "제안사의 일반현황 및 주요연혁, 조직 및 인원 기술",
      "최근 3년간 자본금 및 부문별 매출액 등을 명료하게 제시"
     ],
     "forms": [
      "별지서식 1",
      "별지서식 2"
     ],
     "requirements_primary": [
      "IMP-035"
     ],
     "must_cover_sub_items": [],
     "requirements_reference_only": [],
     "win_themes": [],
     "pain_points": [],
     "head_message_draft": "설립 2012년, 기술인력 46명 중 공공사업본부 31명이 지자체 통합유지관리를 수행하는 조직입니다.",
     "subsections": [
      {
       "no": "1.1",
       "title": "일반현황·연혁: 별지서식 1, 회사명·대표자 OOO",
       "content_brief": "별지서식 1 항목만 기재. 회사명·대표자·주소·브랜드는 평가본에서 OOO [별지서식 1 주]. 연혁 4건 <!-- src: company.history -->",
       "covers_guide_lines": [
        0
       ]
      },
      {
       "no": "1.2",
       "title": "조직 및 인원: 4개 조직 58명(기술 46명)",
       "content_brief": "조직도와 조직별 인원 <!-- src: company.org_units -->. 본 사업 수행조직(Ⅳ-3)과의 연결만 한 줄로.",
       "covers_guide_lines": [
        0
       ]
      },
      {
       "no": "1.3",
       "title": "최근 3년 자본금·부문별 매출: 별지서식 2",
       "content_brief": "2023~2025 매출·영업이익·부채비율과 2025 부문별 매출(통합유지관리 6,913백만원) <!-- src: company.financials -->. 수치는 백만원 단위 원값 그대로.",
       "covers_guide_lines": [
        1
       ]
      }
     ],
     "required_tables": [
      {
       "caption": "표 Ⅰ-1-1. 제안사 일반현황(별지서식 1)",
       "columns": [
        "항목",
        "내용"
       ],
       "rows_source": "company.company, company.eligibility (평가본 식별정보 OOO)"
      },
      {
       "caption": "표 Ⅰ-1-2. 최근 3년 재무현황(별지서식 2)",
       "columns": [
        "연도",
        "자본금",
        "매출액",
        "영업이익",
        "당기순이익",
        "부채비율",
        "유동비율"
       ],
       "rows_source": "company.financials.years"
      },
      {
       "caption": "표 Ⅰ-1-3. 2025년 부문별 매출액",
       "columns": [
        "부문",
        "매출액(백만원)",
        "비중"
       ],
       "rows_source": "company.financials.revenue_by_area_2025 (비중은 계산식 병기)"
      }
     ],
     "required_diagrams": [
      {
       "caption": "그림 Ⅰ-1-1. 제안사 조직도",
       "type": "조직도",
       "brief": "4개 조직(공공사업본부·인프라기술팀·기술연구소·경영지원팀)과 인원. 회사명 표기 금지, 흑백"
      }
     ],
     "target_pages": 4,
     "target_chars": 2800,
     "ledger_keys_used": [],
     "company_inputs_needed": [
      {
       "item": "신용평가기관명",
       "format": "기관명 텍스트 + 등급확인서 PDF",
       "why": "별지서식 2·정량 경영상태 증빙(신용등급 BBB0 기관 미기재)"
      },
      {
       "item": "소프트웨어사업자 일반현황 관리 확인서의 업종 분야",
       "format": "확인서 사본",
       "why": "참가자격 '컴퓨터관련서비스사업' 일치 확인"
      }
     ],
     "pitfalls": [
      "R14: 평가본에 회사명·별칭(예시정보·YESI 등)·대표자 노출 — 감점",
      "R3: 회사 자랑이 4쪽을 넘김(배점 없음)",
      "R12: 재무 수치 반올림·합산 시 계산식 누락"
     ]
    },
    {
     "id": "Ⅰ-2",
     "no": "2",
     "title": "주요 사업내용",
     "type": "company",
     "scored": true,
     "eval_items_primary": [],
     "eval_items_secondary": [],
     "est_points": 0.0,
     "est_points_basis": "배점 없음",
     "writing_guide": [
      "제안사의 주요 사업내용을 분야별로 구분하여 제시"
     ],
     "forms": [],
     "requirements_primary": [],
     "must_cover_sub_items": [],
     "requirements_reference_only": [],
     "win_themes": [],
     "pain_points": [],
     "head_message_draft": "매출의 62%가 공공 정보시스템 통합유지관리이며 인프라 구축 23%, 응용 S/W 유지관리 15%가 이를 받칩니다.",
     "subsections": [
      {
       "no": "2.1",
       "title": "분야별 사업내용: 3개 분야와 매출 비중",
       "content_brief": "통합유지관리 62%·인프라 구축 23%·응용 S/W 유지관리 15% <!-- src: company.business_areas -->. 분야별로 본 사업 대상(H/W 16종, 상용 S/W 22종, 응용 S/W 2종)과 대응 관계만 표로.",
       "covers_guide_lines": [
        0
       ]
      },
      {
       "no": "2.2",
       "title": "유지관리 지원 기반: 헬프데스크·이력관리 도구",
       "content_brief": "헬프데스크 운영시간·채널, 통합 모니터링 도구, 장애·작업 이력 관리 시스템(기능명으로만) <!-- src: company.support_operations -->. 상세는 Ⅲ-5·Ⅲ-7 참조.",
       "covers_guide_lines": [
        0
       ]
      }
     ],
     "required_tables": [
      {
       "caption": "표 Ⅰ-2-1. 분야별 사업내용과 본 사업 대응",
       "columns": [
        "사업 분야",
        "매출 비중",
        "주요 내용",
        "본 사업 대응 대상"
       ],
       "rows_source": "company.business_areas + ANALYSIS.target_systems.counts_rollup"
      }
     ],
     "required_diagrams": [],
     "target_pages": 2,
     "target_chars": 1400,
     "ledger_keys_used": [],
     "company_inputs_needed": [],
     "pitfalls": [
      "R3: 2쪽 초과",
      "R15: '토털 솔루션' 같은 수식어 나열"
     ]
    },
    {
     "id": "Ⅰ-3",
     "no": "3",
     "title": "주요 사업실적",
     "type": "company",
     "scored": true,
     "eval_items_primary": [],
     "eval_items_secondary": [],
     "est_points": 0.0,
     "est_points_basis": "배점 없음(정량 '사업수행경험' 6점은 별지서식 3·실적증명으로 평가)",
     "writing_guide": [
      "최근 3년간 주요 사업실적(해당사업과 유사사업 위주)을 제시"
     ],
     "forms": [
      "별지서식 3"
     ],
     "requirements_primary": [],
     "must_cover_sub_items": [],
     "requirements_reference_only": [],
     "win_themes": [],
     "pain_points": [],
     "head_message_draft": "최근 3년 지자체 통합유지관리 2건을 포함한 유사실적 후보 3건을 별지서식 3으로 제시합니다(P3 범위 확인 중).",
     "subsections": [
      {
       "no": "3.1",
       "title": "최근 3년 주요 사업실적: 별지서식 3",
       "content_brief": "P1~P4를 별지서식 3 열로. 유사실적 정의(최근 3년 준공, 서버·DB·상용SW 통합유지관리, 1억원 이상 부가세 제외) [RFP 별지서식 3 주] 기준으로 정량 인정 여부 표시. 발주기관명은 회사자료 표기('가상 A광역시 B구' 등) 그대로.",
       "covers_guide_lines": [
        0
       ]
      },
      {
       "no": "3.2",
       "title": "본 사업과의 유사성: 대상·제조사·규모 비교",
       "content_brief": "P1·P2와 본 사업의 대상 구성(Oracle DBMS, 가상화, 원격지 백업, 통합메시지, 행정포털) 겹침을 매트릭스로 <!-- src: company.projects[].similarity_tags -->.",
       "covers_guide_lines": [
        0
       ]
      },
      {
       "no": "3.3",
       "title": "정량 실적 점수 추정과 증빙 상태",
       "content_brief": "단일 최대실적 P1 452,000,000원 ÷ 추정가격 444,038,182원(=488,442,000÷1.1, RFP Ⅰ-1에서 계산) = 101.8%(부가세 제외 금액일 때) 또는 92.5%(부가세 포함 금액일 때 452,000,000÷1.1 기준). 고객 확인 전까지 두 값 병기. P4는 1억원 미만으로 건수 제외.",
       "covers_guide_lines": [
        0
       ]
      }
     ],
     "required_tables": [
      {
       "caption": "표 Ⅰ-3-1. 최근 3년 주요 사업실적(별지서식 3)",
       "columns": [
        "사업명",
        "발주기관 유형",
        "기간",
        "금액(원)",
        "역할",
        "주요 범위",
        "정량 인정 여부"
       ],
       "rows_source": "company.projects[P1~P4]"
      },
      {
       "caption": "표 Ⅰ-3-2. 본 사업 대상과 수행실적 유사성",
       "columns": [
        "본 사업 대상군",
        "P1",
        "P2",
        "P3",
        "P4"
       ],
       "rows_source": "ANALYSIS.target_systems × company.projects[].scope"
      }
     ],
     "required_diagrams": [],
     "target_pages": 4,
     "target_chars": 2800,
     "ledger_keys_used": [],
     "company_inputs_needed": [
      {
       "item": "P1 계약금액의 부가가치세 포함 여부",
       "format": "예/아니오 + 실적증명원 사본",
       "why": "정량 '수행실적 금액' 3.0점/2.7점 구간 결정"
      },
      {
       "item": "P3 범위에 DBMS·상용 S/W 포함 여부",
       "format": "예/아니오 + 과업 범위 문서",
       "why": "유사사업 정의(서버·DB·상용SW 포함) 충족 판단"
      },
      {
       "item": "P2 준공일(2025-02-28) 기준 실적증명원 발급본",
       "format": "PDF",
       "why": "최근 3년 준공 인정 확인"
      }
     ],
     "pitfalls": [
      "R12: 실적 금액을 부가세 처리 확인 없이 정량 점수로 단정",
      "R10: 실적의 범위·성과를 회사자료보다 부풀림",
      "금지 4: 실적 외 문장에 다른 기관명 잔존"
     ]
    }
   ]
  },
  {
   "no": "Ⅱ",
   "title": "제안개요",
   "scored": true,
   "eval_group": "전략 및 방법론(Ⅲ-1 포함)",
   "group_points": 10,
   "target_pages": 18,
   "sections": [
    {
     "id": "Ⅱ-1",
     "no": "1",
     "title": "제안배경 및 목적",
     "type": "overview",
     "scored": true,
     "eval_items_primary": [
      {
       "name": "대상사업 이해도",
       "element": "사업 목적, 유지관리 대상 및 운영환경에 대한 이해 수준"
      }
     ],
     "eval_items_secondary": [],
     "est_points": 3.5,
     "est_points_basis": "전략 및 방법론 10점 중 '대상사업 이해도' 5점 추정분 일부(Ⅱ-1 3.5 + Ⅲ-1 1.5, 추정)",
     "writing_guide": [
      "제안요청 내용의 이해를 바탕으로 정보시스템의 안정적인 운영 및 서비스 연속성 확보 등 사업의 주요 목표를 제시"
     ],
     "forms": [],
     "requirements_primary": [],
     "must_cover_sub_items": [],
     "requirements_reference_only": [
      "MAR-001",
      "PMR-010"
     ],
     "win_themes": [
      "W-01",
      "W-02",
      "W-03"
     ],
     "pain_points": [
      "P-01",
      "P-02",
      "P-03",
      "P-04",
      "P-05",
      "P-06"
     ],
     "head_message_draft": "3개 망·40종 시스템을 2년간 통보 후 2시간 도착·6시간 복구 기준 안에서 운영하는 것이 본 사업의 목표입니다.",
     "subsections": [
      {
       "no": "1.1",
       "title": "대상사업 이해: 40종 시스템과 운영환경",
       "content_brief": "사업 개요(2027. 1. 1.~2028. 12. 31., 장기계속계약, 1차 241,046,000원·2차 247,396,000원) [RFP Ⅰ-1]. 대상 40종을 H/W 16·S/W 24로, 다시 행정망·외부망/서비스망·사설망·업무전용으로 묶어 표시 [RFP 붙임1]. 망 구분은 업무명 기준 분류임을 밝힘.",
       "covers_guide_lines": [
        0
       ]
      },
      {
       "no": "1.2",
       "title": "발주기관이 해결하려는 과제 6가지",
       "content_brief": "pain_points P-01~P-06을 RFP 원문 인용과 함께 표로. 각 과제가 어느 절에서 해결되는지 참조 번호 병기. 일반론 배경 문장 금지.",
       "covers_guide_lines": [
        0
       ]
      },
      {
       "no": "1.3",
       "title": "사업 목표: 서비스 연속성·수치 보고·자료 현행화",
       "content_brief": "RFP 추진목표 2개 [RFP Ⅱ-1]와 Ⅰ-2 사업목적을 측정 가능한 목표(2시간 도착, 6시간 복구, 월 1회 정기점검 3주차까지, 변동 7일 이내 현행화, 2027 하반기 서비스 수준 평가 대비)로 재정리.",
       "covers_guide_lines": [
        0
       ]
      }
     ],
     "required_tables": [
      {
       "caption": "표 Ⅱ-1-1. 유지관리 대상 40종 구성(망·분야별)",
       "columns": [
        "구분",
        "서버",
        "스토리지",
        "네트워크",
        "백업장비",
        "DBMS",
        "상용S/W",
        "응용S/W",
        "계"
       ],
       "rows_source": "ANALYSIS.target_systems.items, by_network_zone"
      },
      {
       "caption": "표 Ⅱ-1-2. 발주기관 과제와 제안 대응",
       "columns": [
        "과제(P)",
        "RFP 근거(원문 인용)",
        "당사 대응",
        "상세 절"
       ],
       "rows_source": "ANALYSIS.pain_points"
      },
      {
       "caption": "표 Ⅱ-1-3. 사업 목표와 측정 기준",
       "columns": [
        "목표",
        "측정 기준",
        "근거"
       ],
       "rows_source": "ledger.sla, ledger.cycles"
      }
     ],
     "required_diagrams": [
      {
       "caption": "그림 Ⅱ-1-1. 유지관리 대상 개념도",
       "type": "구성도",
       "brief": "3개 망 + 업무전용 시스템 그룹별 40종 배치(연번 표기). IP·호스트명·물리 구성 등 누출금지 정보 표기 금지. 목표시스템 개념도이므로 컬러 허용 [RFP Ⅴ-1-나]"
      }
     ],
     "target_pages": 6,
     "target_chars": 4200,
     "ledger_keys_used": [
      "schedule",
      "sla",
      "cycles"
     ],
     "company_inputs_needed": [],
     "pitfalls": [
      "R4: '정보화 환경 변화' 같은 일반론 배경으로 시작",
      "R12: 40종·16종·24종·금액 숫자를 원문과 다르게 표기",
      "보안: 구성도에 누출금지 대상정보(망 구성 상세) 노출"
     ]
    },
    {
     "id": "Ⅱ-2",
     "no": "2",
     "title": "추진전략 및 제안범위",
     "type": "overview",
     "scored": true,
     "eval_items_primary": [
      {
       "name": "추진전략 및 수행방법",
       "element": "사업 추진전략의 적정성, 유지관리 수행절차의 구체성 및 실현 가능성"
      }
     ],
     "eval_items_secondary": [
      {
       "name": "대상사업 이해도",
       "element": "사업 목적, 유지관리 대상 및 운영환경에 대한 이해 수준"
      }
     ],
     "est_points": 3.5,
     "est_points_basis": "전략 및 방법론 10점 중 '추진전략 및 수행방법' 5점 추정분 일부",
     "writing_guide": [
      "사업 추진전략 및 수행방향을 제시",
      "시스템별 특성, 운영환경 및 업무 중요도를 고려한 유지관리 추진방안과 업무범위를 제시"
     ],
     "forms": [],
     "requirements_primary": [
      "MAR-001",
      "IMP-001",
      "IMP-008"
     ],
     "must_cover_sub_items": [
      {
       "sid": "MAR-001-12",
       "where": "표 Ⅱ-2-2"
      },
      {
       "sid": "MAR-001-13",
       "where": "표 Ⅱ-2-2"
      },
      {
       "sid": "MAR-001-14",
       "where": "표 Ⅱ-2-2"
      },
      {
       "sid": "MAR-001-15",
       "where": "표 Ⅱ-2-3"
      },
      {
       "sid": "MAR-003-01",
       "where": "표 Ⅱ-2-2 각주(C-04)"
      }
     ],
     "requirements_reference_only": [
      "MAR-003",
      "MHR-001",
      "PMR-010"
     ],
     "win_themes": [
      "W-01",
      "W-02",
      "W-03"
     ],
     "pain_points": [
      "P-01",
      "P-02",
      "P-04",
      "P-05"
     ],
     "head_message_draft": "분야별 전담 11개 역할과 시간 관리형 장애 절차, 월간 SLA 보고 3가지 전략으로 40종 유지관리를 일원화합니다.",
     "subsections": [
      {
       "no": "2.1",
       "title": "추진전략: Win theme 3개와 실행 수단",
       "content_brief": "W-01~W-03을 전략으로 선언하고 각 전략의 실행 수단(절차·도구·역할)과 입증 절 번호를 표로. 'A를 넘어 B' 식 문구 금지.",
       "covers_guide_lines": [
        0
       ]
      },
      {
       "no": "2.2",
       "title": "유지관리 수행 방향: 시스템 중요도별 차등",
       "content_brief": "대민서비스(홈페이지·행정포털 등)·행정업무·내부관리 3단계 중요도 분류(당사 제안 분류, 착수 시 발주기관 확정)와 등급별 점검 깊이·장애 대응 보고 주기 차이.",
       "covers_guide_lines": [
        1
       ]
      },
      {
       "no": "2.3",
       "title": "제안범위: 유지관리 유형 × 대상 매트릭스",
       "content_brief": "완전·적응·수리 유지관리 정의 [RFP MAR-001]와 응용 S/W 2종(완전·적응·수리), 상용 S/W 22종(적응·수리), H/W 16종(장비·OS) 범위 매트릭스. MAR-003 '24종' 표기 차이 각주(C-04).",
       "covers_guide_lines": [
        1
       ]
      },
      {
       "no": "2.4",
       "title": "세부 추진계획과 사업비 외 추가비용",
       "content_brief": "착수→수행→서비스 수준 평가→완료 4단계 [RFP Ⅱ-4] 개요(상세 Ⅳ-1 참조). MAR-001-15에 따른 사업비 외 추가비용 명시 표: [확인 필요: 고객 가격 검토 — 추가비용 유무], 제조사 유지관리 계약 비용(C-13) 질의 중 표기.",
       "covers_guide_lines": [
        0,
        1
       ]
      }
     ],
     "required_tables": [
      {
       "caption": "표 Ⅱ-2-1. 추진전략과 입증 절",
       "columns": [
        "전략(W)",
        "실행 수단",
        "측정 지표",
        "입증 절"
       ],
       "rows_source": "win_themes"
      },
      {
       "caption": "표 Ⅱ-2-2. 유지관리 유형별 수행범위",
       "columns": [
        "대상",
        "수량",
        "완전유지관리",
        "적응유지관리",
        "수리유지관리",
        "근거"
       ],
       "rows_source": "MAR-001 sub_items, target_systems.counts_by_category"
      },
      {
       "caption": "표 Ⅱ-2-3. 사업비 외 추가비용 명시",
       "columns": [
        "항목",
        "발생 조건",
        "금액",
        "비고"
       ],
       "rows_source": "MAR-001-15, conflicts C-13 — 금액은 [확인 필요]"
      }
     ],
     "required_diagrams": [
      {
       "caption": "그림 Ⅱ-2-1. 추진전략 체계도",
       "type": "계층 조직도",
       "brief": "목표 2개 [RFP Ⅱ-1] → 전략 3개(W-01~03) → 실행 과제 9개(각 전략 3개) → 입증 절 번호. 흑백"
      },
      {
       "caption": "그림 Ⅱ-2-2. 단계별 추진 개요",
       "type": "간트",
       "brief": "2027 1Q~2028 4Q 분기 축에 착수·수행·서비스 수준 평가(2027 하반기)·차년도 계약·완료 [RFP Ⅱ-4]"
      }
     ],
     "target_pages": 7,
     "target_chars": 4900,
     "ledger_keys_used": [
      "org.roles",
      "coverage_matrix",
      "schedule"
     ],
     "company_inputs_needed": [
      {
       "item": "사업비 외 추가비용 발생 항목 유무와 금액",
       "format": "항목별 금액(원)",
       "why": "MAR-001-15 명시 의무"
      }
     ],
     "pitfalls": [
      "R1: 평가항목명 '추진전략 및 수행방법'이 헤드메시지·첫 세부항목에 없음",
      "R11: 전략을 10개 나열",
      "R13: '추진하고자 합니다' 등 의지 표현만 있고 수단 없음"
     ]
    },
    {
     "id": "Ⅱ-3",
     "no": "3",
     "title": "제안의 특징 및 장점",
     "type": "overview",
     "scored": true,
     "eval_items_primary": [],
     "eval_items_secondary": [
      {
       "name": "추진전략 및 수행방법",
       "element": "사업 추진전략의 적정성, 유지관리 수행절차의 구체성 및 실현 가능성"
      }
     ],
     "est_points": 1.0,
     "est_points_basis": "전략 및 방법론 10점 중 보조(추정)",
     "writing_guide": [
      "제안사가 제시하는 제안의 특징 및 장점 기술"
     ],
     "forms": [],
     "requirements_primary": [],
     "must_cover_sub_items": [],
     "requirements_reference_only": [
      "MAR-008",
      "PMR-010",
      "MHR-001"
     ],
     "win_themes": [
      "W-01",
      "W-02",
      "W-03"
     ],
     "pain_points": [
      "P-01",
      "P-02",
      "P-04"
     ],
     "head_message_draft": "지자체 통합유지관리 2건 연속 수행, 월간 SLA 자동 집계, 장비 제조사별 전담 배치가 본 제안의 장점입니다.",
     "subsections": [
      {
       "no": "3.1",
       "title": "특징 1: 시간 기준을 지키는 장애 대응 구조",
       "content_brief": "W-01 근거: P1 SLA 월평균 장애복구시간 2시간 40분(2025-01~12, 내부 집계) <!-- src: company.projects[0].outcomes[0] -->, 부품 총판 협약(HP·Dell 4시간 내 공급) <!-- src: company.spare_parts.supplier_agreements[0] -->. 대체장비 보유는 [확인 필요].",
       "covers_guide_lines": [
        0
       ]
      },
      {
       "no": "3.2",
       "title": "특징 2: 매월 숫자로 보고하는 SLA",
       "content_brief": "W-02 근거: 장애·작업 이력 관리 시스템(접수번호 발번·처리시간 기록·월간 SLA 집계) <!-- src: company.support_operations.monitoring_tools[1] -->.",
       "covers_guide_lines": [
        0
       ]
      },
      {
       "no": "3.3",
       "title": "특징 3: 분야별 전담과 지자체 연속 수행 경험",
       "content_brief": "W-03 근거: P1(2024~2025)·P2(2023~2025) <!-- src: company.projects[0..1] -->, 제조사 자격 보유 역할 목록(Ⅳ-4 참조). Dell 분야 자격 공백은 [확인 필요]로 남김.",
       "covers_guide_lines": [
        0
       ]
      }
     ],
     "required_tables": [
      {
       "caption": "표 Ⅱ-3-1. 제안의 특징과 근거",
       "columns": [
        "특징",
        "발주기관 효익",
        "근거(회사자료·RFP)",
        "상세 절"
       ],
       "rows_source": "win_themes.proof_points, company 근거 src"
      }
     ],
     "required_diagrams": [],
     "target_pages": 3,
     "target_chars": 2100,
     "ledger_keys_used": [
      "sla",
      "org.roles"
     ],
     "company_inputs_needed": [
      {
       "item": "SLA 월간 보고서 샘플(비식별)",
       "format": "PDF 2~3쪽",
       "why": "W-02 입증 자료"
      },
      {
       "item": "P1 장애복구시간 집계 근거 자료",
       "format": "집계표 XLSX",
       "why": "R12 근거 짝: 2시간 40분 수치"
      }
     ],
     "pitfalls": [
      "R12: '업계 최고' 등 근거 없는 우위 주장",
      "금지 3: 타사·전임 사업자 비교",
      "R11: Ⅱ-2와 같은 문장 반복"
     ]
    },
    {
     "id": "Ⅱ-4",
     "no": "4",
     "title": "기대효과",
     "type": "overview",
     "scored": true,
     "eval_items_primary": [],
     "eval_items_secondary": [
      {
       "name": "대상사업 이해도",
       "element": "사업 목적, 유지관리 대상 및 운영환경에 대한 이해 수준"
      }
     ],
     "est_points": 0.5,
     "est_points_basis": "전략 및 방법론 10점 중 보조(추정)",
     "writing_guide": [
      "본 사업 수행을 통해 기대되는 정보시스템 운영 안정성 향상, 장애 예방 및 복구 효율성 제고, 유지관리 업무 효율화 등의 효과를 제시"
     ],
     "forms": [],
     "requirements_primary": [],
     "must_cover_sub_items": [],
     "requirements_reference_only": [
      "PMR-010",
      "MAR-006"
     ],
     "win_themes": [
      "W-01",
      "W-02"
     ],
     "pain_points": [
      "P-01",
      "P-02",
      "P-05"
     ],
     "head_message_draft": "복구 기한 준수율·정기점검 기한 내 완료율 등 SLA 지표 8개를 월간 보고해 운영 안정성 개선을 수치로 확인하게 합니다.",
     "subsections": [
      {
       "no": "4.1",
       "title": "정량 기대효과: SLA 지표와 연결",
       "content_brief": "RFP 기대효과 3개 [RFP Ⅰ-4]와 작성지침 3개 효과(운영 안정성, 장애 예방·복구, 업무 효율화) [RFP 붙임3 Ⅱ-4]를 ledger.sla.indicators 지표로 측정하는 방식. 개선율 수치(%)는 쓰지 않음.",
       "covers_guide_lines": [
        0
       ]
      },
      {
       "no": "4.2",
       "title": "정성 기대효과: 담당자 변경에도 이어지는 운영",
       "content_brief": "자원현황 7일 내 현행화·시스템 다이어리·인수인계 자료로 업무 연속성 확보(Ⅲ-6, Ⅳ-8 참조).",
       "covers_guide_lines": [
        0
       ]
      }
     ],
     "required_tables": [
      {
       "caption": "표 Ⅱ-4-1. 기대효과와 측정 지표",
       "columns": [
        "기대효과(RFP 문구)",
        "측정 지표",
        "목표",
        "확인 시기"
       ],
       "rows_source": "ledger.sla.indicators"
      }
     ],
     "required_diagrams": [],
     "target_pages": 2,
     "target_chars": 1400,
     "ledger_keys_used": [
      "sla"
     ],
     "company_inputs_needed": [],
     "pitfalls": [
      "R12: '장애 40% 감소' 같은 출처 없는 효과 수치",
      "금지 7: '극대화', '한 단계 도약'"
     ]
    }
   ]
  },
  {
   "no": "Ⅲ",
   "title": "기술 부문",
   "scored": true,
   "eval_group": "기술 부문(Ⅲ-1은 전략 및 방법론)",
   "group_points": 30,
   "target_pages": 76,
   "sections": [
    {
     "id": "Ⅲ-1",
     "no": "1",
     "title": "유지관리 개요",
     "type": "method",
     "scored": true,
     "eval_items_primary": [],
     "eval_items_secondary": [
      {
       "name": "대상사업 이해도",
       "element": "사업 목적, 유지관리 대상 및 운영환경에 대한 이해 수준"
      },
      {
       "name": "추진전략 및 수행방법",
       "element": "사업 추진전략의 적정성, 유지관리 수행절차의 구체성 및 실현 가능성"
      }
     ],
     "est_points": 1.5,
     "est_points_basis": "전략 및 방법론 10점 중 보조(추정, 평가항목 직접 대응 없음)",
     "writing_guide": [
      "총괄적인 유지관리 방안 기술"
     ],
     "forms": [],
     "requirements_primary": [
      "IMP-005",
      "IMP-006"
     ],
     "must_cover_sub_items": [],
     "requirements_reference_only": [
      "MAR-001",
      "MAR-009",
      "MHR-001"
     ],
     "win_themes": [
      "W-01",
      "W-02",
      "W-03"
     ],
     "pain_points": [
      "P-01",
      "P-04",
      "P-05"
     ],
     "head_message_draft": "40종을 11개 분야로 나눠 역할별 정·부 담당을 지정하고 점검·장애·보고를 하나의 절차로 운영합니다.",
     "subsections": [
      {
       "no": "1.1",
       "title": "총괄 유지관리 체계: 분야 11개 × 정·부 담당",
       "content_brief": "ledger.coverage_matrix 전체를 1장 표로. 이후 Ⅲ-2~Ⅲ-6이 이 체계의 세부임을 연결.",
       "covers_guide_lines": [
        0
       ]
      },
      {
       "no": "1.2",
       "title": "유지관리 프로세스 전체 흐름",
       "content_brief": "예방점검→장애처리→복구→SLA 측정→자원 현행화→월간보고 순환 구조와 각 단계의 절 번호.",
       "covers_guide_lines": [
        0
       ]
      },
      {
       "no": "1.3",
       "title": "시스템 운용 원칙: 현장 출동 우선·승인된 원격조치",
       "content_brief": "외부에서 내부 시스템 원격 접속 금지 [RFP 붙임10 2-3-타] 원칙 아래 '원격조치'는 발주기관 승인 방식으로만 수행(C-07 질의 중). 전체 운용방안 [RFP Ⅴ-1-나].",
       "covers_guide_lines": [
        0
       ]
      }
     ],
     "required_tables": [
      {
       "caption": "표 Ⅲ-1-1. 분야별 유지관리 담당(정·부)",
       "columns": [
        "분야",
        "대상(붙임1 연번)",
        "정 담당",
        "부 담당",
        "협력사"
       ],
       "rows_source": "ledger.coverage_matrix"
      }
     ],
     "required_diagrams": [
      {
       "caption": "그림 Ⅲ-1-1. 통합유지관리 순환 체계도",
       "type": "순환도",
       "brief": "6단계 순환(예방점검·장애처리·복구·SLA 측정·자원 현행화·월간보고), 단계별 절 번호와 주기(월 1회·7일·익월 초) 라벨. 흑백"
      }
     ],
     "target_pages": 5,
     "target_chars": 3500,
     "ledger_keys_used": [
      "coverage_matrix",
      "org.roles",
      "cycles"
     ],
     "company_inputs_needed": [],
     "pitfalls": [
      "R1: Ⅲ-2와 내용 중복",
      "R5: 개요만 있고 주기·담당 없음",
      "보안: 원격 접속을 일상 수단처럼 서술 — 보안 위약금 대상"
     ]
    },
    {
     "id": "Ⅲ-2",
     "no": "2",
     "title": "유지관리 방안",
     "type": "method",
     "scored": true,
     "eval_items_primary": [
      {
       "name": "유지관리 방안",
       "element": "유지관리 수행방안의 적정성 및 전문성"
      }
     ],
     "eval_items_secondary": [
      {
       "name": "추진전략 및 수행방법",
       "element": "사업 추진전략의 적정성, 유지관리 수행절차의 구체성 및 실현 가능성"
      }
     ],
     "est_points": 6.0,
     "est_points_basis": "기술 부문 30점 ÷ 5항목 균등(추정)",
     "writing_guide": [
      "하드웨어 및 소프트웨어 세부 유지관리 방안 제시",
      "각 분야별 제안사 또는 협력사 수행 등 세부적으로 명시",
      "각 부분 및 장비별 특성을 고려한 최적의 유지관리 방안 제시"
     ],
     "forms": [],
     "requirements_primary": [
      "MAR-002",
      "MAR-003",
      "MAR-004",
      "IMP-013",
      "IMP-015",
      "IMP-055",
      "IMP-061"
     ],
     "must_cover_sub_items": [
      {
       "sid": "MAR-001-09",
       "where": "표 Ⅲ-2-2"
      },
      {
       "sid": "MAR-001-10",
       "where": "표 Ⅲ-2-2"
      },
      {
       "sid": "MAR-002-02",
       "where": "표 Ⅲ-2-2"
      },
      {
       "sid": "MAR-002-12",
       "where": "표 Ⅲ-2-2"
      },
      {
       "sid": "MAR-002-13",
       "where": "표 Ⅲ-2-2"
      },
      {
       "sid": "MAR-002-15",
       "where": "2.7"
      },
      {
       "sid": "MAR-002-20",
       "where": "2.7"
      },
      {
       "sid": "MAR-002-22",
       "where": "표 Ⅲ-2-2"
      },
      {
       "sid": "MAR-003-02",
       "where": "표 Ⅲ-2-3"
      },
      {
       "sid": "MAR-003-03",
       "where": "표 Ⅲ-2-3"
      },
      {
       "sid": "MAR-003-12",
       "where": "표 Ⅲ-2-3"
      },
      {
       "sid": "MAR-003-14",
       "where": "표 Ⅲ-2-3"
      },
      {
       "sid": "MAR-003-15",
       "where": "표 Ⅲ-2-3"
      },
      {
       "sid": "MAR-003-18",
       "where": "표 Ⅲ-2-3"
      },
      {
       "sid": "MAR-003-20",
       "where": "표 Ⅲ-2-3"
      },
      {
       "sid": "MAR-004-03",
       "where": "표 Ⅲ-2-4"
      },
      {
       "sid": "MAR-004-05",
       "where": "표 Ⅲ-2-4"
      },
      {
       "sid": "MAR-004-07",
       "where": "표 Ⅲ-2-4"
      },
      {
       "sid": "MAR-004-11",
       "where": "표 Ⅲ-2-4"
      },
      {
       "sid": "MAR-004-18",
       "where": "표 Ⅲ-2-4"
      }
     ],
     "requirements_reference_only": [
      "MAR-007",
      "MAR-009",
      "MHR-001",
      "QUR-002"
     ],
     "win_themes": [
      "W-03",
      "W-01"
     ],
     "pain_points": [
      "P-04",
      "P-06"
     ],
     "head_message_draft": "H/W 16종·상용 S/W 22종·응용 S/W 2종을 분야별 전담자가 맡아 제조사 기준으로 점검·패치·튜닝합니다.",
     "subsections": [
      {
       "no": "2.1",
       "title": "유지관리 방안 총괄: 분야별 수행 주체(제안사·협력사)",
       "content_brief": "작성지침 '각 분야별 제안사 또는 협력사 수행 세부 명시' [RFP 붙임3 Ⅲ-2]에 맞춰 11개 분야별 수행 주체 표. 협력사는 회사자료 partners만, 나머지 [확인 필요].",
       "covers_guide_lines": [
        1
       ]
      },
      {
       "no": "2.2",
       "title": "서버 5종: 제조사별 전담·OS 포함 유지관리",
       "content_brief": "MAR-002 범위(장비+OS, 파일시스템·로그·바이러스 점검, 부품 교체) [RFP MAR-001-09~11]. 서버별 제조사 매핑은 [확인 필요: 현장 열람]. 펌웨어·드라이버 업데이트 사전협의(MAR-002-13).",
       "covers_guide_lines": [
        0,
        2
       ]
      },
      {
       "no": "2.3",
       "title": "스토리지 4종·SAN/네트워크 3종·백업장비 4종",
       "content_brief": "스토리지·SAN·L4·원격지 백업(RP)·LTO7 특성별 점검 항목. 케이블(광 포함) 손상 교체(MAR-002-22), 자원 증설 보고서(MAR-002-12).",
       "covers_guide_lines": [
        0,
        2
       ]
      },
      {
       "no": "2.4",
       "title": "DBMS 2종(Oracle): 패치·백업·튜닝·복구",
       "content_brief": "MAR-003-02~06, 제조사 유지관리 계약 연속성 관리(MAR-003-14~15, C-13 질의 중). 성능진단 연 1회 이상 [과업지시서 제11조4].",
       "covers_guide_lines": [
        0,
        2
       ]
      },
      {
       "no": "2.5",
       "title": "상용 S/W 20종: 보안·가상화·백업·검색·GIS·WEB/WAS 제품군별",
       "content_brief": "제품군 6개로 묶어 점검·패치(무상 설치 [과업지시서 제14조])·환경 튜닝·장애 복구. H/W 일체형은 MAR-002+MAR-003 동시 적용(MAR-003-20). 가상화 이관 지원(MAR-003-16~18).",
       "covers_guide_lines": [
        0,
        2
       ]
      },
      {
       "no": "2.6",
       "title": "응용 S/W 2종: 행정포털 41개 단위업무·UMS",
       "content_brief": "행정포털 요청 처리 절차(접수→영향분석→수정→테스트→반영→이력) 및 브라우저·Windows 호환성 점검(MAR-004-05·11), 연계(SSO·메신저·게시판). UMS는 WAS·DBMS·솔루션 계층별 점검(MAR-004-13~21). 처리기한은 당사 제안 목표.",
       "covers_guide_lines": [
        0,
        2
       ]
      },
      {
       "no": "2.7",
       "title": "장비 이전·설치와 성능관리",
       "content_brief": "이전 사유 발생 시 이전·설치 방안(MAR-002-15, IMP-013), 연 1회 이상 성능진단·개선 [과업지시서 제11조4].",
       "covers_guide_lines": [
        2
       ]
      }
     ],
     "required_tables": [
      {
       "caption": "표 Ⅲ-2-1. 분야별 유지관리 수행 주체",
       "columns": [
        "분야",
        "대상 연번",
        "수행 주체(제안사/협력사)",
        "정 담당",
        "부 담당",
        "제조사 지원"
       ],
       "rows_source": "ledger.coverage_matrix + company.partners"
      },
      {
       "caption": "표 Ⅲ-2-2. H/W 분야별 유지관리 항목",
       "columns": [
        "분야",
        "점검·관리 항목",
        "방법",
        "주기",
        "담당",
        "산출물"
       ],
       "rows_source": "MAR-002 sub_items, ledger.cycles"
      },
      {
       "caption": "표 Ⅲ-2-3. DBMS·상용 S/W 제품군별 유지관리",
       "columns": [
        "제품군",
        "대상 연번",
        "적응유지관리",
        "수리유지관리",
        "패치·업그레이드",
        "담당"
       ],
       "rows_source": "MAR-003 sub_items, target_systems 19~38"
      },
      {
       "caption": "표 Ⅲ-2-4. 응용 S/W 요청 유형별 처리기한(당사 제안 목표)",
       "columns": [
        "요청 유형",
        "예시",
        "처리 절차",
        "처리기한",
        "승인 주체"
       ],
       "rows_source": "MAR-004 sub_items — 기한은 commitments_needing_approval"
      }
     ],
     "required_diagrams": [
      {
       "caption": "그림 Ⅲ-2-1. 분야별 유지관리 체계",
       "type": "매트릭스",
       "brief": "행: 11개 분야, 열: 정 담당·부 담당·협력사·주기. 역할ID만 표기(실명 금지). 흑백"
      },
      {
       "caption": "그림 Ⅲ-2-2. 응용 S/W 변경 요청 처리 흐름",
       "type": "흐름도",
       "brief": "스윔레인(요청부서/발주기관 담당/당사 R08·R09): 접수→영향분석→승인→수정→테스트→반영→이력관리. 과업심의위원회 대상 분기(MAR-001-16)"
      }
     ],
     "target_pages": 16,
     "target_chars": 11200,
     "ledger_keys_used": [
      "org.roles",
      "coverage_matrix",
      "cycles.regular_inspection",
      "cycles.performance_diagnosis",
      "terms"
     ],
     "company_inputs_needed": [
      {
       "item": "현장 열람 결과: 서버·스토리지·스위치·백업장비 제조사·모델·OS 버전",
       "format": "목록 XLSX(열람 메모 기반)",
       "why": "분야별 담당 배정과 점검 항목 구체화"
      },
      {
       "item": "상용 S/W 20종 제품명·버전·제조사 기술지원 종료일",
       "format": "목록 XLSX",
       "why": "제품군별 방안·EOS 위험 식별"
      },
      {
       "item": "상용 보안 S/W·미들웨어 전담자(R11·R12) 지정",
       "format": "역할·등급·자격·경력",
       "why": "MHR-001 '분야별 전담 1명 이상' 충족"
      }
     ],
     "pitfalls": [
      "R5: 분야별 주기·담당·산출물 없이 '체계적 유지관리' 서술",
      "R12: 현장 열람 전 장비 모델·수량 추측",
      "R10: coverage_matrix와 다른 담당 역할 기재"
     ]
    },
    {
     "id": "Ⅲ-3",
     "no": "3",
     "title": "예방점검 및 장애처리 방안",
     "type": "method",
     "scored": true,
     "eval_items_primary": [
      {
       "name": "예방점검 및 장애처리 방안",
       "element": "예방점검 계획의 구체성, 장애 접수·원인분석·초동조치 및 장애 유형별 대응방안의 적정성"
      }
     ],
     "eval_items_secondary": [
      {
       "name": "SLA 및 품질관리 방안",
       "element": "서비스 수준 측정지표 및 목표 설정의 적정성, 이행실적 점검·보고 및 미달 시 개선방안의 구체성"
      }
     ],
     "est_points": 6.0,
     "est_points_basis": "기술 부문 30점 ÷ 5항목 균등(추정)",
     "writing_guide": [
      "장애 예방을 위한 점검항목, 점검방법 및 점검주기 제시",
      "장애 발생 시 접수, 원인분석, 초동조치, 복구 및 결과보고 등 단계별 처리절차 기술",
      "장애 유형 및 업무 영향도에 따른 대응방안과 재발 방지대책 제시"
     ],
     "forms": [],
     "requirements_primary": [
      "MAR-007",
      "MAR-009",
      "IMP-053",
      "IMP-054",
      "IMP-060",
      "IMP-063",
      "IMP-064"
     ],
     "must_cover_sub_items": [
      {
       "sid": "MAR-007-01",
       "where": "표 Ⅲ-3-1"
      },
      {
       "sid": "MAR-007-03",
       "where": "표 Ⅲ-3-1"
      },
      {
       "sid": "MAR-007-04",
       "where": "3.2"
      },
      {
       "sid": "MAR-007-05",
       "where": "3.2"
      },
      {
       "sid": "MAR-007-06",
       "where": "3.2(상세 Ⅳ-2)"
      },
      {
       "sid": "MAR-007-07",
       "where": "3.2"
      },
      {
       "sid": "MAR-002-04",
       "where": "표 Ⅲ-3-2"
      },
      {
       "sid": "MAR-002-14",
       "where": "3.5"
      },
      {
       "sid": "MAR-002-21",
       "where": "표 Ⅲ-3-1"
      },
      {
       "sid": "MAR-009-01",
       "where": "표 Ⅲ-3-2"
      },
      {
       "sid": "MAR-009-02",
       "where": "그림 Ⅲ-3-1"
      },
      {
       "sid": "MAR-009-04",
       "where": "표 Ⅲ-3-3"
      },
      {
       "sid": "MAR-009-07",
       "where": "3.5"
      }
     ],
     "requirements_reference_only": [
      "MAR-002",
      "MAR-003",
      "MAR-004",
      "MHR-002",
      "PMR-004"
     ],
     "win_themes": [
      "W-01"
     ],
     "pain_points": [
      "P-01"
     ],
     "head_message_draft": "정기점검을 매월 3주차까지 끝내고, 장애는 통보 후 2시간 내 현장 도착·6시간 내 복구 시간표로 처리합니다.",
     "subsections": [
      {
       "no": "3.1",
       "title": "예방점검 계획: 점검항목·방법·주기",
       "content_brief": "정기점검 월 1회 이상, 해당월 3주차까지 완료 [MAR-007, 과업지시서 제11조1], 제조사 점검기준 준수(MAR-007-03). 분야별 점검항목·방법·도구 표와 연간 점검 캘린더. 업무 외 시간 점검·중단 시 사전협의(MAR-002-21).",
       "covers_guide_lines": [
        0
       ]
      },
      {
       "no": "3.2",
       "title": "수시점검과 점검결과 처리",
       "content_brief": "수시점검 조건(시스템 변경·장애 발생·발주기관 요청, 비용 계약상대자 부담) [MAR-007-04·07], 과업지시서 제11조와 범위 차이(C-16)는 넓은 쪽 적용. 점검일지·이상 발견 시 즉시 시정 및 결과 제출 [과업지시서 제11조2].",
       "covers_guide_lines": [
        0
       ]
      },
      {
       "no": "3.3",
       "title": "장애 처리 절차: 접수→원인분석→초동조치→복구→결과보고",
       "content_brief": "장애등급(ledger.sla.severity_levels) 판정, 통보 후 2시간 이내 착수 [MAR-009]·현장 도착 [과업지시서 제17조①](C-01 엄격 기준 적용), 복구 기한 = 통보 후 6시간과 도착 후 4시간 중 먼저 도래 시각(C-02), 복구내용 서면 제출. 원격조치는 승인 방식만(C-07).",
       "covers_guide_lines": [
        1
       ]
      },
      {
       "no": "3.4",
       "title": "장애 유형·업무 영향도별 대응",
       "content_brief": "H/W 부품·S/W 오류·DB·네트워크·복합 장애 유형 × 중요도 3단계 대응표. 복합 장애 시 제조사·타 유지관리 업체 협력(MAR-009-04).",
       "covers_guide_lines": [
        2
       ]
      },
      {
       "no": "3.5",
       "title": "재발 방지: 원인규명 기준과 24시간 관찰",
       "content_brief": "복구 4시간 초과·동종 월 2회 이상 시 원인규명 대책 제출 [과업지시서 제16조], 원인불명 장애 대책 [제13조④], 복구 후 24시간 관찰 후 종결(C-03, 제18조②).",
       "covers_guide_lines": [
        2
       ]
      }
     ],
     "required_tables": [
      {
       "caption": "표 Ⅲ-3-1. 분야별 정기점검 항목·방법·주기",
       "columns": [
        "분야",
        "점검 항목",
        "점검 방법·도구",
        "주기·기한",
        "담당",
        "산출물"
       ],
       "rows_source": "MAR-002·003·004·007, ledger.cycles"
      },
      {
       "caption": "표 Ⅲ-3-2. 장애등급별 대응 시간표",
       "columns": [
        "등급",
        "정의",
        "착수",
        "현장 도착",
        "복구 기한",
        "보고",
        "근거"
       ],
       "rows_source": "ledger.sla.severity_levels"
      },
      {
       "caption": "표 Ⅲ-3-3. 장애 유형별 대응방안",
       "columns": [
        "장애 유형",
        "초동조치",
        "복구 방법",
        "협력 대상",
        "재발 방지"
       ],
       "rows_source": "MAR-009 sub_items"
      },
      {
       "caption": "표 Ⅲ-3-4. 연간 정기점검 캘린더(2027)",
       "columns": [
        "월",
        "점검 주차",
        "중점 점검",
        "연계 활동"
       ],
       "rows_source": "ledger.cycles + ledger.schedule"
      }
     ],
     "required_diagrams": [
      {
       "caption": "그림 Ⅲ-3-1. 장애 처리 절차",
       "type": "흐름도",
       "brief": "스윔레인 3개(발주기관/당사 헬프데스크/분야 담당): ①통보 ②접수·등급판정(접수번호 발번) ③초동조치 ④현장 도착(통보 후 2시간 이내 [과업지시서 제17조①]) ⑤복구(통보 후 6시간 또는 도착 후 4시간 중 먼저 [제17조①]) ⑥서면보고. 분기: 4시간 시점 PM 보고, 5시간 시점 대체조치 개시 판단(Ⅲ-4로). 흑백, ④⑤ 굵은 테두리"
      },
      {
       "caption": "그림 Ⅲ-3-2. 장애 시간 관리 타임라인",
       "type": "간트",
       "brief": "0~6시간 축에 착수·도착·복구 기한과 에스컬레이션 시점(4·5시간, 당사 제안 목표), 6시간 초과 시 위약금 산식 적용 시점 [과업지시서 제22조④] 표시"
      }
     ],
     "target_pages": 15,
     "target_chars": 10500,
     "ledger_keys_used": [
      "sla.severity_levels",
      "cycles.regular_inspection",
      "org.roles",
      "coverage_matrix"
     ],
     "company_inputs_needed": [
      {
       "item": "야간·휴일 당직 인원 수와 순번 방식",
       "format": "숫자 + 순번 규칙",
       "why": "365일 24시간 대응 실현 근거"
      },
      {
       "item": "출동 거점에서 영등포구청까지 이동시간(평일 주간·야간)",
       "format": "분 단위",
       "why": "2시간 도착 실현 가능성 입증"
      }
     ],
     "pitfalls": [
      "R6: 등급·시간·측정 없이 '신속 대응'",
      "R12: 2시간·6시간·4시간 기준을 원문과 다르게 표기",
      "R13: '즉시', '수시로'를 기한 없이 단독 사용"
     ]
    },
    {
     "id": "Ⅲ-4",
     "no": "4",
     "title": "장애복구 및 예비장비 확보 방안",
     "type": "method",
     "scored": true,
     "eval_items_primary": [
      {
       "name": "장애복구 및 예비장비 확보 방안",
       "element": "장애복구 절차의 적정성, 예비부품 확보 및 교체계획, 대체장비 투입 등 업무 연속성 확보방안의 적정성"
      }
     ],
     "eval_items_secondary": [
      {
       "name": "예방점검 및 장애처리 방안",
       "element": "예방점검 계획의 구체성, 장애 접수·원인분석·초동조치 및 장애 유형별 대응방안의 적정성"
      }
     ],
     "est_points": 6.0,
     "est_points_basis": "기술 부문 30점 ÷ 5항목 균등(추정)",
     "writing_guide": [
      "주요 장애 발생 시 신속한 복구를 위한 절차 및 업무 중단 최소화 방안 제시",
      "장애복구에 필요한 예비장비와 주요 부품의 확보·수급 방안 및 제조사 기술지원 체계 기술",
      "장시간 장애 또는 복구 지연 시 대체조치 및 상황보고 방안 제시"
     ],
     "forms": [],
     "requirements_primary": [
      "MAR-008",
      "IMP-051",
      "IMP-065"
     ],
     "must_cover_sub_items": [
      {
       "sid": "MAR-002-03",
       "where": "표 Ⅲ-4-1"
      },
      {
       "sid": "MAR-002-05",
       "where": "표 Ⅲ-4-2"
      },
      {
       "sid": "MAR-002-06",
       "where": "표 Ⅲ-4-2"
      },
      {
       "sid": "MAR-002-07",
       "where": "표 Ⅲ-4-1"
      },
      {
       "sid": "MAR-002-08",
       "where": "4.3"
      },
      {
       "sid": "MAR-002-09",
       "where": "표 Ⅲ-4-1"
      },
      {
       "sid": "MAR-002-10",
       "where": "4.2"
      },
      {
       "sid": "MAR-002-11",
       "where": "4.2"
      },
      {
       "sid": "MAR-002-16",
       "where": "표 Ⅲ-4-3"
      },
      {
       "sid": "MAR-002-17",
       "where": "표 Ⅲ-4-3"
      },
      {
       "sid": "MAR-002-18",
       "where": "표 Ⅲ-4-3"
      },
      {
       "sid": "MAR-002-19",
       "where": "표 Ⅲ-4-3"
      },
      {
       "sid": "MAR-008-03",
       "where": "표 Ⅲ-4-1"
      },
      {
       "sid": "MAR-008-04",
       "where": "4.3"
      },
      {
       "sid": "MAR-009-03",
       "where": "4.2"
      },
      {
       "sid": "MAR-009-05",
       "where": "표 Ⅲ-4-1"
      },
      {
       "sid": "MAR-009-06",
       "where": "표 Ⅲ-4-2"
      },
      {
       "sid": "MAR-009-08",
       "where": "4.4"
      }
     ],
     "requirements_reference_only": [
      "MAR-002",
      "MAR-009",
      "MHR-002",
      "PMR-004"
     ],
     "win_themes": [
      "W-01"
     ],
     "pain_points": [
      "P-01"
     ],
     "head_message_draft": "예비부품 28개 보유와 총판 4시간 공급 협약으로 6시간 복구 기한을 지키고, 지연 시 대체장비·우회처리로 전환합니다.",
     "subsections": [
      {
       "no": "4.1",
       "title": "주요 장애 복구 절차와 업무 중단 최소화",
       "content_brief": "우선 장애조치 후 완전복구(정상근무시간 종료 후 가능) [과업지시서 제17조②], 우선조치는 완전복구로 간주하지 않음 [제18조③]. 24시간 상시 복구체제 [제10조①].",
       "covers_guide_lines": [
        0
       ]
      },
      {
       "no": "4.2",
       "title": "예비부품 확보·교체 계획",
       "content_brief": "자사 보유 SAS 디스크 12·전원공급장치 6·FC SFP 10 <!-- src: company.spare_parts.owned_inventory -->, HP·Dell 부품 4시간 내 공급 협약 <!-- src: company.spare_parts.supplier_agreements[0] -->. IBM·스토리지·백업장비 수급 경로 [확인 필요]. 정품 원칙·동등 이상(MAR-002-09, MAR-009-05), 교체 내역 기록(MAR-002-10), 제거 부품 반출 시 보안확인(MAR-002-11).",
       "covers_guide_lines": [
        1
       ]
      },
      {
       "no": "4.3",
       "title": "대체장비 투입과 장비 반출 시 대체 물량",
       "content_brief": "6시간 내 복구 곤란 시 대체장비·우회처리(MAR-002-06, MAR-008-04). 대체 운영용 예비 서버·스위치 [확인 필요: 보유 여부·사양]. 반출 시 사전 승인·대체 물량 제공(MAR-002-08).",
       "covers_guide_lines": [
        1,
        2
       ]
      },
      {
       "no": "4.4",
       "title": "제조사 기술지원 체계와 비상 에스컬레이션",
       "content_brief": "제조사·전문업체 기술지원 비용 계약상대자 부담(MAR-009-08), 중대장애 비상대응반 가동(MHR-002-04, 구성은 Ⅳ-3 참조).",
       "covers_guide_lines": [
        1
       ]
      },
      {
       "no": "4.5",
       "title": "장시간 장애 상황보고와 위약금 관리",
       "content_brief": "6시간 내 복구 곤란 시 원인·조치현황·예상 복구시간·대체조치 보고(MAR-009-06), 장시간 장애 위약금 산식 [과업지시서 제22조④] 인용과 이를 피하기 위한 시점별 조치. 재해 복구 테스트(발주기관 요구 시 연 1회, MAR-002-16~19).",
       "covers_guide_lines": [
        2
       ]
      }
     ],
     "required_tables": [
      {
       "caption": "표 Ⅲ-4-1. 예비부품·대체장비 확보 현황",
       "columns": [
        "장비군",
        "품목",
        "확보 방식(보유/총판/제조사)",
        "수량",
        "공급 시간",
        "근거"
       ],
       "rows_source": "company.spare_parts — 미기재 항목 [확인 필요]"
      },
      {
       "caption": "표 Ⅲ-4-2. 복구 지연 시점별 조치",
       "columns": [
        "경과 시간",
        "판단 기준",
        "조치",
        "보고 대상",
        "근거"
       ],
       "rows_source": "ledger.sla.severity_levels + MAR-009-06"
      },
      {
       "caption": "표 Ⅲ-4-3. 재해 복구 테스트 계획",
       "columns": [
        "대상",
        "시기",
        "방법",
        "결과 보고"
       ],
       "rows_source": "MAR-002-16~19 (발주기관 요구 시)"
      }
     ],
     "required_diagrams": [
      {
       "caption": "그림 Ⅲ-4-1. 장애복구·대체장비 투입 분기도",
       "type": "흐름도",
       "brief": "부품 교체 필요 판단 → 보유 부품/총판 공급(4시간) → 6시간 내 복구 / 곤란 시 대체장비·우회처리 → 상황보고 → 완전복구 일정 협의. 흑백"
      },
      {
       "caption": "그림 Ⅲ-4-2. 부품 수급 경로도",
       "type": "구성도",
       "brief": "자사 재고·공인 총판·제조사 3경로와 장비군 매핑, 미확보 경로는 점선 [확인 필요]"
      }
     ],
     "target_pages": 14,
     "target_chars": 9800,
     "ledger_keys_used": [
      "sla.severity_levels",
      "commitments_needing_approval",
      "schedule"
     ],
     "company_inputs_needed": [
      {
       "item": "대체 운영용 예비 서버·스위치 보유 여부와 사양",
       "format": "목록(장비 유형·사양·수량)",
       "why": "MAR-008-04 대체 운영 체계 입증"
      },
      {
       "item": "IBM 서버·스토리지·백업장비·SAN 스위치 부품 수급 경로",
       "format": "협약서 또는 견적 회신",
       "why": "6시간 복구 실현 근거"
      },
      {
       "item": "부품공급 협약서 사본(HP·Dell)",
       "format": "PDF",
       "why": "4시간 공급 근거"
      }
     ],
     "pitfalls": [
      "R7: 백업·복구훈련 없이 '정기 백업'만",
      "R12: 보유 근거 없는 대체장비 약속",
      "3.5 위반: RFP보다 짧은 복구시간 약속"
     ]
    },
    {
     "id": "Ⅲ-5",
     "no": "5",
     "title": "서비스수준협약(SLA) 및 품질관리 방안",
     "type": "management",
     "scored": true,
     "eval_items_primary": [
      {
       "name": "SLA 및 품질관리 방안",
       "element": "서비스 수준 측정지표 및 목표 설정의 적정성, 이행실적 점검·보고 및 미달 시 개선방안의 구체성"
      }
     ],
     "eval_items_secondary": [
      {
       "name": "사업 추진계획 및 보고",
       "element": "추진일정의 적정성, 정기·수시 보고계획 및 업무 협의·검토 절차의 구체성"
      }
     ],
     "est_points": 6.0,
     "est_points_basis": "기술 부문 30점 ÷ 5항목 균등(추정)",
     "writing_guide": [
      "서비스 수준 관리지표의 관리방안과 서비스 수준 달성 여부 확인 및 개선방안 제시",
      "정기점검, 장애처리, 유지관리 결과 확인 등 품질 확보를 위한 관리절차 기술",
      "서비스 수준 미달 및 품질 저하 발생 시 원인분석과 개선방안 제시"
     ],
     "forms": [],
     "requirements_primary": [
      "QUR-001",
      "PMR-010",
      "IMP-066"
     ],
     "must_cover_sub_items": [
      {
       "sid": "PMR-010-02",
       "where": "표 Ⅲ-5-1"
      },
      {
       "sid": "PMR-010-03",
       "where": "표 Ⅲ-5-1"
      },
      {
       "sid": "PMR-010-04",
       "where": "표 Ⅲ-5-3"
      },
      {
       "sid": "PMR-010-05",
       "where": "5.2"
      },
      {
       "sid": "PMR-010-06",
       "where": "표 Ⅲ-5-1 비고"
      },
      {
       "sid": "QUR-001-05",
       "where": "표 Ⅲ-5-2"
      },
      {
       "sid": "QUR-001-06",
       "where": "표 Ⅲ-5-2"
      }
     ],
     "requirements_reference_only": [
      "MAR-007",
      "MAR-009",
      "PMR-001",
      "DAR-003"
     ],
     "win_themes": [
      "W-02"
     ],
     "pain_points": [
      "P-02"
     ],
     "head_message_draft": "SLA 지표 8개를 착수 1개월 안에 확정하고 매월 이행실적을 보고해 2027년 하반기 서비스 수준 평가에 대비합니다.",
     "subsections": [
      {
       "no": "5.1",
       "title": "서비스 수준 관리지표: 가용성·장애 대응·요청 처리",
       "content_brief": "PMR-010 3개 영역별 지표·산식·목표·측정 데이터 표(ledger.sla.indicators). 목표는 RFP 의무 기준 환산 또는 당사 제안 목표, 미정 값은 발주기관 협의(PMR-010-06) 표기. 복구시간 산정 규칙 [과업지시서 제18조].",
       "covers_guide_lines": [
        0
       ]
      },
      {
       "no": "5.2",
       "title": "달성 여부 확인과 월간 보고",
       "content_brief": "장애·작업 이력 관리 시스템으로 접수번호·처리시간 자동 기록·월간 집계 <!-- src: company.support_operations.monitoring_tools[1] -->, 월간 유지관리 보고서 SLA 장(PMR-010-05). 도구 설치 위치는 발주기관 지정 PC(SER-004).",
       "covers_guide_lines": [
        0
       ]
      },
      {
       "no": "5.3",
       "title": "품질관리 절차: 정기점검·장애처리·결과 확인",
       "content_brief": "품질관리계획서 수립, 점검·장애 결과 기록, 점검장비·기술자료 관리, 제조사 협력체계 [QUR-001]. 단계별 품질 확인 체크포인트.",
       "covers_guide_lines": [
        1
       ]
      },
      {
       "no": "5.4",
       "title": "서비스 수준 미달 시 원인분석·개선",
       "content_brief": "미달 발생→원인분석(5Why 등 방법론)→개선계획→다음 달 검증 절차(PMR-010-04). 2027년 하반기 서비스 수준 평가 대비 자체 중간점검(당사 제안 목표).",
       "covers_guide_lines": [
        2
       ]
      }
     ],
     "required_tables": [
      {
       "caption": "표 Ⅲ-5-1. 서비스 수준 관리지표",
       "columns": [
        "영역",
        "지표",
        "산식",
        "목표",
        "측정 데이터",
        "보고주기",
        "근거"
       ],
       "rows_source": "ledger.sla.indicators"
      },
      {
       "caption": "표 Ⅲ-5-2. 품질관리 활동과 산출물",
       "columns": [
        "활동",
        "주기",
        "담당",
        "산출물"
       ],
       "rows_source": "QUR-001 output_info, ledger.cycles"
      },
      {
       "caption": "표 Ⅲ-5-3. 미달 시 개선 절차",
       "columns": [
        "단계",
        "기한",
        "담당",
        "산출물"
       ],
       "rows_source": "PMR-010-04 — 기한은 당사 제안 목표"
      }
     ],
     "required_diagrams": [
      {
       "caption": "그림 Ⅲ-5-1. SLA 측정·보고·개선 순환도",
       "type": "순환도",
       "brief": "측정(장애 이력 자동 기록)→집계(월말)→보고(익월 초 [PMR-001])→미달 원인분석→개선→검증. 흑백"
      },
      {
       "caption": "그림 Ⅲ-5-2. 서비스 수준 평가 대비 일정",
       "type": "타임라인(간트)",
       "brief": "2027. 1월 지표 확정(당사 제안 목표)→매월 보고→2027 하반기 서비스 수준 평가 [RFP Ⅰ-1]→2028 차년도 계약"
      }
     ],
     "target_pages": 12,
     "target_chars": 8400,
     "ledger_keys_used": [
      "sla.indicators",
      "schedule",
      "cycles.monthly_report",
      "deliverables"
     ],
     "company_inputs_needed": [
      {
       "item": "월간 SLA 보고서 양식 샘플(비식별)",
       "format": "PDF 또는 XLSX",
       "why": "W-02 입증, 표 Ⅲ-5-1 측정 데이터 근거"
      },
      {
       "item": "평균 장애복구시간 목표치 승인",
       "format": "승인/수정 값",
       "why": "RFP보다 엄격한 약속(제안서=계약)"
      }
     ],
     "pitfalls": [
      "R6: 지표만 있고 산식·측정 데이터·미달 조치 없음",
      "R12: 근거 없는 '가용성 99.9%'",
      "R10: Ⅲ-3 장애 시간표와 다른 수치"
     ]
    },
    {
     "id": "Ⅲ-6",
     "no": "6",
     "title": "자원관리 및 운영자료 현행화 방안",
     "type": "management",
     "scored": true,
     "eval_items_primary": [
      {
       "name": "자원관리 및 운영자료 현행화 방안",
       "element": "자원 현황 및 구성정보 관리, 운영 매뉴얼·시스템 구성도·장애이력의 현행화 및 관리방안의 적정성"
      }
     ],
     "eval_items_secondary": [
      {
       "name": "인수인계 계획",
       "element": "운영자료·구성정보·장애이력 등의 인수인계 절차, 인수인계 일정 및 업무 연속성 확보방안의 적정성"
      }
     ],
     "est_points": 6.0,
     "est_points_basis": "기술 부문 30점 ÷ 5항목 균등(추정)",
     "writing_guide": [
      "유지관리 대상 시스템의 하드웨어·소프트웨어 구성 및 자원 사용현황 관리방안 제시",
      "시스템 구성도, 운영 매뉴얼, 재기동 절차 등 운영자료의 작성·관리 및 현행화 방안 기술",
      "시스템 변경 및 자원 변동사항 발생 시 관련 자료 갱신과 변경이력 관리방안 제시"
     ],
     "forms": [],
     "requirements_primary": [
      "MAR-006",
      "MAR-010",
      "DAR-001",
      "DAR-002",
      "DAR-003",
      "DAR-004",
      "IMP-014"
     ],
     "must_cover_sub_items": [
      {
       "sid": "MAR-006-03",
       "where": "그림 Ⅲ-6-1"
      },
      {
       "sid": "MAR-006-05",
       "where": "그림 Ⅲ-6-1"
      },
      {
       "sid": "MAR-006-06",
       "where": "표 Ⅲ-6-2"
      },
      {
       "sid": "MAR-006-07",
       "where": "표 Ⅲ-6-2"
      },
      {
       "sid": "MAR-010-01",
       "where": "표 Ⅲ-6-2"
      },
      {
       "sid": "MAR-010-02",
       "where": "표 Ⅲ-6-2"
      },
      {
       "sid": "DAR-001-02",
       "where": "표 Ⅲ-6-3"
      },
      {
       "sid": "DAR-002-02",
       "where": "표 Ⅲ-6-3"
      },
      {
       "sid": "DAR-003-01",
       "where": "표 Ⅲ-6-3"
      },
      {
       "sid": "DAR-004-02",
       "where": "표 Ⅲ-6-3"
      }
     ],
     "requirements_reference_only": [
      "QUR-002",
      "PMR-001",
      "PMR-007"
     ],
     "win_themes": [
      "W-03"
     ],
     "pain_points": [
      "P-05"
     ],
     "head_message_draft": "자원 변동은 7일 이내 현행화하고 구성도·운영 매뉴얼·재기동 절차를 시스템 다이어리 한 권으로 관리합니다.",
     "subsections": [
      {
       "no": "6.1",
       "title": "자원 현황 관리: H/W·S/W 구성과 사용현황",
       "content_brief": "자원관리 항목 선정(발주기관 협의) [MAR-006-02], CPU·메모리·디스크 사용량 추세 관리와 증설 보고(MAR-002-12 연계). 기존 자원관리 양식·방법 개선안 [MAR-006-04, IMP-014].",
       "covers_guide_lines": [
        0
       ]
      },
      {
       "no": "6.2",
       "title": "운영자료 작성·현행화: 시스템 다이어리·대형 패널 구성도",
       "content_brief": "상세·요약 매뉴얼, 재기동 절차, 자원 현황, 구성도를 시스템 다이어리와 파일로 제공(MAR-006-06), 구성도 대형 패널·모니터링 PC 유지관리(MAR-006-07). 전산실 라벨링·현황판 최신화, 연 1회 이상 클리닝(MAR-010).",
       "covers_guide_lines": [
        1
       ]
      },
      {
       "no": "6.3",
       "title": "변경 발생 시 자료 갱신과 변경이력",
       "content_brief": "변동 발생 시 7일 이내 현행화 [MAR-006-03·05], 변경관리대장 연계(QUR-002-05, 상세 Ⅳ-6). 장애이력 누적 관리.",
       "covers_guide_lines": [
        2
       ]
      },
      {
       "no": "6.4",
       "title": "데이터 표준·구조·값·메타데이터 관리",
       "content_brief": "DAR-001~004 산출물(데이터 표준 관리대장, 구조 변경이력, 값 점검 결과, BR 관리대장, 메타데이터 관리대장). 점검 주기는 RFP 미지정 → 당사 제안 목표.",
       "covers_guide_lines": [
        0,
        2
       ]
      }
     ],
     "required_tables": [
      {
       "caption": "표 Ⅲ-6-1. 자원관리 항목",
       "columns": [
        "분야",
        "관리 항목",
        "관리 방법",
        "현행화 시점",
        "담당"
       ],
       "rows_source": "MAR-006, coverage_matrix"
      },
      {
       "caption": "표 Ⅲ-6-2. 운영자료 목록과 현행화 주기",
       "columns": [
        "자료",
        "형태(파일/다이어리/패널)",
        "현행화 시점",
        "담당"
       ],
       "rows_source": "MAR-006-06·07, ledger.cycles"
      },
      {
       "caption": "표 Ⅲ-6-3. 데이터 관리 활동과 산출물",
       "columns": [
        "구분",
        "활동",
        "주기",
        "산출물"
       ],
       "rows_source": "DAR-001~004 output_info"
      }
     ],
     "required_diagrams": [
      {
       "caption": "그림 Ⅲ-6-1. 자원 변동 현행화 흐름",
       "type": "흐름도",
       "brief": "변동 발생(변경작업·장애·증설)→변경관리대장 등록→자원현황·구성도·매뉴얼 갱신→발주기관 제공(7일 이내 [MAR-006])→월간보고 반영"
      },
      {
       "caption": "그림 Ⅲ-6-2. 시스템 다이어리 구성",
       "type": "계층 조직도",
       "brief": "목차 계층: 시스템별 자원 현황·구성도·재기동 절차·운영 매뉴얼·비상연락망·장애이력 요약"
      }
     ],
     "target_pages": 11,
     "target_chars": 7700,
     "ledger_keys_used": [
      "cycles.resource_update",
      "deliverables",
      "terms"
     ],
     "company_inputs_needed": [
      {
       "item": "기존 자원관리 문서 양식(인수 후 확보)",
       "format": "현행 양식 파일",
       "why": "개선안 작성 근거 — 착수 시 확인"
      },
      {
       "item": "전산실 클리닝 전문업체 활용 시 하도급 해당 여부",
       "format": "판단 결과",
       "why": "PMR-002·Ⅳ-7과 정합"
      }
     ],
     "pitfalls": [
      "R5: '최신화 유지'만 쓰고 7일 기한·담당 없음",
      "R8: 인수인계 자료와 연결 누락",
      "보안: 구성도 파일 저장 위치(지정 PC) 미언급"
     ]
    },
    {
     "id": "Ⅲ-7",
     "no": "7",
     "title": "기타 기술사항",
     "type": "additional",
     "scored": false,
     "eval_items_primary": [],
     "eval_items_secondary": [
      {
       "name": "기타 지원사항",
       "element": "유지관리 업무 수행에 필요한 추가 지원내용의 구체성 및 실현 가능성"
      },
      {
       "name": "추가 제안사항",
       "element": "추가 제안사항 및 기타 지원사항의 실효성"
      }
     ],
     "est_points": 0.0,
     "est_points_basis": "직접 평가항목 없음(기타 지원사항·추가 제안사항 보조)",
     "writing_guide": [
      "시스템 운영에 필요한 기술적 고려사항 및 제안요청서에 명시되지 않은 추가 기술지원 방안 제시"
     ],
     "forms": [],
     "requirements_primary": [
      "COR-003",
      "COR-004"
     ],
     "must_cover_sub_items": [],
     "requirements_reference_only": [
      "SER-004",
      "MAR-005"
     ],
     "win_themes": [
      "W-02"
     ],
     "pain_points": [
      "P-06"
     ],
     "head_message_draft": "유지관리 도구는 정품만 사용하고, 당사 보유 도구는 발주기관 지정 PC에 설치해 이용 권리를 부여합니다.",
     "subsections": [
      {
       "no": "7.1",
       "title": "유지관리 도구와 정품 사용",
       "content_brief": "투입 도구 목록(통합 모니터링 도구, 장애·작업 이력 관리 시스템 — 기능명) <!-- src: company.support_operations.monitoring_tools -->과 라이선스 확보 방식 [COR-003]. 오픈소스 기반 도구는 라이선스 조건 준수(COR-004-08).",
       "covers_guide_lines": [
        0
       ]
      },
      {
       "no": "7.2",
       "title": "기존 보유 도구의 권리와 발주기관 이용",
       "content_brief": "당사 보유 프로그램의 권리는 당사, 발주기관 업무 목적 이용 권리 부여 [COR-004-07], 계약 미명시 필요 업무 협의 수행 [COR-004-02], 제3자 지식재산권 침해 방지 [COR-004-04·05].",
       "covers_guide_lines": [
        0
       ]
      },
      {
       "no": "7.3",
       "title": "기술적 고려사항: 원격조치 제약과 망 분리",
       "content_brief": "망 분리·원격 접속 금지 환경에서의 기술지원 방식(전화 기술지도, 발주기관 통제 화면 공유 등 — C-07 질의 결과 반영).",
       "covers_guide_lines": [
        0
       ]
      }
     ],
     "required_tables": [
      {
       "caption": "표 Ⅲ-7-1. 유지관리 도구 목록과 라이선스",
       "columns": [
        "도구(기능명)",
        "용도",
        "설치 위치",
        "라이선스·권리",
        "근거"
       ],
       "rows_source": "company.support_operations.monitoring_tools, COR-003·004"
      }
     ],
     "required_diagrams": [],
     "target_pages": 3,
     "target_chars": 2100,
     "ledger_keys_used": [
      "commitments_needing_approval"
     ],
     "company_inputs_needed": [
      {
       "item": "투입 도구의 라이선스 형태(오픈소스 라이선스명 등)",
       "format": "목록",
       "why": "COR-003 정품 사용 입증"
      }
     ],
     "pitfalls": [
      "R12: 도구 제품명 임의 기재(회사자료는 기능명만)",
      "보안: 도구를 외부망 서버에 두는 구조 서술"
     ]
    }
   ]
  },
  {
   "no": "Ⅳ",
   "title": "사업관리 부문",
   "scored": true,
   "eval_group": "사업관리 부문(Ⅳ-7은 사업지원 보조)",
   "group_points": 15,
   "target_pages": 36,
   "sections": [
    {
     "id": "Ⅳ-1",
     "no": "1",
     "title": "추진일정",
     "type": "management",
     "scored": true,
     "eval_items_primary": [
      {
       "name": "사업 추진계획 및 보고",
       "element": "추진일정의 적정성, 정기·수시 보고계획 및 업무 협의·검토 절차의 구체성"
      }
     ],
     "eval_items_secondary": [],
     "est_points": 1.5,
     "est_points_basis": "사업관리 15점 ÷ 5항목 = 3점, Ⅳ-1·Ⅳ-2 균분(추정)",
     "writing_guide": [
      "사업수행에 필요한 활동을 도출하고, 활동 우선순위, 기간(일정), 자원, 인력 등 지원 및 점검계획을 제시"
     ],
     "forms": [],
     "requirements_primary": [
      "PMR-003",
      "IMP-042"
     ],
     "must_cover_sub_items": [
      {
       "sid": "PMR-001-03",
       "where": "표 Ⅳ-1-2"
      },
      {
       "sid": "PMR-003-01",
       "where": "1.3"
      },
      {
       "sid": "PMR-003-04",
       "where": "1.3"
      }
     ],
     "requirements_reference_only": [
      "PMR-001",
      "PMR-007",
      "PMR-010"
     ],
     "win_themes": [
      "W-02"
     ],
     "pain_points": [
      "P-02"
     ],
     "head_message_draft": "계약 후 14일 내 착수 산출물 8종을 내고, 24개월을 착수·수행·서비스 수준 평가·완료 4단계로 관리합니다.",
     "subsections": [
      {
       "no": "1.1",
       "title": "사업 추진계획: 4단계 활동과 우선순위",
       "content_brief": "RFP 추진일정 4단계 [RFP Ⅱ-4]를 월 단위 활동으로 분해, 활동별 우선순위·기간·투입 역할·점검 시점 [RFP 붙임3 Ⅳ-1].",
       "covers_guide_lines": [
        0
       ]
      },
      {
       "no": "1.2",
       "title": "착수 단계: 14일 이내 제출 산출물",
       "content_brief": "사업수행계획서·선임계·보안서약서·비상연락체계·기술지원확약서 등 [PMR-001-03, 과업지시서 제5조, IMP-042]. 인수인계 1~2주차와 병행(Ⅳ-8 참조).",
       "covers_guide_lines": [
        0
       ]
      },
      {
       "no": "1.3",
       "title": "연간 반복 활동과 대가 청구",
       "content_brief": "정기점검·월간보고·성능진단·클리닝·교육 반복 일정, 유지관리료 분기 청구·대상 증감 시 조정 협의 [PMR-003, 과업지시서 제21조].",
       "covers_guide_lines": [
        0
       ]
      }
     ],
     "required_tables": [
      {
       "caption": "표 Ⅳ-1-1. 단계별 활동·기간·담당",
       "columns": [
        "단계",
        "활동",
        "기간",
        "담당 역할",
        "산출물"
       ],
       "rows_source": "ledger.schedule, ledger.deliverables"
      },
      {
       "caption": "표 Ⅳ-1-2. 착수 산출물 제출 계획",
       "columns": [
        "산출물",
        "기한",
        "작성 역할",
        "근거"
       ],
       "rows_source": "PMR-001-03, submission.post_award_deliverables"
      }
     ],
     "required_diagrams": [
      {
       "caption": "그림 Ⅳ-1-1. 2027~2028 추진일정표",
       "type": "간트",
       "brief": "24개월 월 축: 착수(1월), 인수인계(1. 1.~1. 14.), 정기점검(매월 3주차), 월간보고(익월 초), 성능진단(연 1회), 클리닝(연 1회), 서비스 수준 평가(2027 하반기), 차년도 계약, 종료 인계. 흑백"
      }
     ],
     "target_pages": 3,
     "target_chars": 2100,
     "ledger_keys_used": [
      "schedule",
      "deliverables",
      "cycles",
      "org.roles"
     ],
     "company_inputs_needed": [],
     "pitfalls": [
      "R10: Ⅲ-3·Ⅲ-5와 다른 주기·기한",
      "R12: 서비스 수준 평가 월을 RFP('2027년 하반기')보다 구체적으로 단정"
     ]
    },
    {
     "id": "Ⅳ-2",
     "no": "2",
     "title": "업무보고 및 검토계획",
     "type": "management",
     "scored": true,
     "eval_items_primary": [],
     "eval_items_secondary": [
      {
       "name": "사업 추진계획 및 보고",
       "element": "추진일정의 적정성, 정기·수시 보고계획 및 업무 협의·검토 절차의 구체성"
      }
     ],
     "est_points": 1.5,
     "est_points_basis": "사업관리 15점 ÷ 5항목 = 3점, Ⅳ-1·Ⅳ-2 균분(추정)",
     "writing_guide": [
      "사업 기간 동안 이루어질 보고 및 검토계획을 상세하게 제시 (월간보고, 수시보고, 장애처리 후 보고 등)"
     ],
     "forms": [],
     "requirements_primary": [
      "PMR-001",
      "IMP-056",
      "IMP-057",
      "IMP-058"
     ],
     "must_cover_sub_items": [
      {
       "sid": "PMR-001-04",
       "where": "표 Ⅳ-2-2"
      },
      {
       "sid": "PMR-001-05",
       "where": "표 Ⅳ-2-2"
      },
      {
       "sid": "PMR-001-06",
       "where": "표 Ⅳ-2-2"
      },
      {
       "sid": "PMR-001-07",
       "where": "표 Ⅳ-2-2"
      },
      {
       "sid": "PMR-001-08",
       "where": "표 Ⅳ-2-2"
      },
      {
       "sid": "PMR-001-09",
       "where": "표 Ⅳ-2-2"
      },
      {
       "sid": "PMR-001-14",
       "where": "표 Ⅳ-2-1"
      },
      {
       "sid": "PMR-001-15",
       "where": "표 Ⅳ-2-3"
      },
      {
       "sid": "PMR-001-16",
       "where": "표 Ⅳ-2-2(하도급 시)"
      }
     ],
     "requirements_reference_only": [
      "PMR-010",
      "MAR-007",
      "MAR-009"
     ],
     "win_themes": [
      "W-02"
     ],
     "pain_points": [
      "P-02"
     ],
     "head_message_draft": "월간보고는 익월 초 현장 방문으로, 장애보고는 복구 즉시 서면으로, 수시보고는 요청 당일 접수로 운영합니다.",
     "subsections": [
      {
       "no": "2.1",
       "title": "정기 보고: 월간 유지관리 보고서와 작업보고서",
       "content_brief": "월간보고 익월 초 제출·현장 방문 보고 [PMR-001-14, 과업지시서 제12조③], 포함 항목(점검·장애·변경·기술지원·위험·SLA) [PMR-001-15, PMR-010-05], 작업보고서 월 1회·미처리 내역 포함 [제12조②].",
       "covers_guide_lines": [
        0
       ]
      },
      {
       "no": "2.2",
       "title": "수시·장애 보고",
       "content_brief": "장애조치 보고서(장애 시), 복구내용 서면(복구 완료 시) [제17조①], 6시간 초과 예상 상황보고(MAR-009-06), 현장 지원 시 작업일지 [제12조①], 비정기 자료 요청 대응(PMR-001-11).",
       "covers_guide_lines": [
        0
       ]
      },
      {
       "no": "2.3",
       "title": "검토·협의 절차와 산출물 관리",
       "content_brief": "월간 업무회의(당사 제안 목표), 산출물 목록·제출시기(PMR-001-03~09), 산출물 현행화(PMR-001-12·13).",
       "covers_guide_lines": [
        0
       ]
      }
     ],
     "required_tables": [
      {
       "caption": "표 Ⅳ-2-1. 보고 유형별 시기·내용·방법",
       "columns": [
        "보고 유형",
        "시기",
        "주요 내용",
        "방법",
        "보고자 역할",
        "근거"
       ],
       "rows_source": "ledger.deliverables, ledger.cycles"
      },
      {
       "caption": "표 Ⅳ-2-2. 단계별 산출물",
       "columns": [
        "단계",
        "산출물(RFP 표기)",
        "제출 시기",
        "작성 역할"
       ],
       "rows_source": "PMR-001-03~09"
      },
      {
       "caption": "표 Ⅳ-2-3. 월간 유지관리 보고서 목차",
       "columns": [
        "장",
        "내용",
        "근거"
       ],
       "rows_source": "PMR-001-15, PMR-010-05"
      }
     ],
     "required_diagrams": [
      {
       "caption": "그림 Ⅳ-2-1. 보고 체계도",
       "type": "흐름도",
       "brief": "일일(접근 로그 확인, PM)→장애 시(서면)→월간(익월 초 현장 보고)→연간(성능진단·클리닝·완료보고) 계층"
      }
     ],
     "target_pages": 4,
     "target_chars": 2800,
     "ledger_keys_used": [
      "deliverables",
      "cycles.monthly_report",
      "org.roles"
     ],
     "company_inputs_needed": [],
     "pitfalls": [
      "R13: '정기적으로 보고'만 있고 시기 없음",
      "R10: Ⅳ-1 일정·Ⅲ-5 SLA 보고 주기와 불일치"
     ]
    },
    {
     "id": "Ⅳ-3",
     "no": "3",
     "title": "수행조직 및 업무분장",
     "type": "management",
     "scored": true,
     "eval_items_primary": [
      {
       "name": "수행조직 및 투입인력",
       "element": "수행조직 및 업무분장의 적정성, 투입인력의 전문성·경력 및 인력 운영계획의 실현 가능성"
      }
     ],
     "eval_items_secondary": [],
     "est_points": 1.5,
     "est_points_basis": "사업관리 15점 ÷ 5항목 = 3점, Ⅳ-3·Ⅳ-4 균분(추정)",
     "writing_guide": [
      "사업 수행조직, 인력별 담당업무 및 업무분장 제시",
      "발주기관과의 의사소통 체계 및 장애 발생 시 분야별 대응체계 기술"
     ],
     "forms": [
      "별지서식 5"
     ],
     "requirements_primary": [
      "MHR-002",
      "IMP-052"
     ],
     "must_cover_sub_items": [
      {
       "sid": "MHR-002-02",
       "where": "표 Ⅳ-3-2"
      },
      {
       "sid": "MHR-002-04",
       "where": "3.3"
      },
      {
       "sid": "MHR-002-06",
       "where": "3.3"
      }
     ],
     "requirements_reference_only": [
      "MHR-001",
      "MAR-009"
     ],
     "win_themes": [
      "W-03"
     ],
     "pain_points": [
      "P-04"
     ],
     "head_message_draft": "PM 1명과 분야별 전담 11개 역할로 조직하고, 근무시간·비근무시간 2개 경로로 365일 24시간 연락을 유지합니다.",
     "subsections": [
      {
       "no": "3.1",
       "title": "수행조직과 업무분장(별지서식 5)",
       "content_brief": "PM(R01)과 분야별 역할(R02~R12) 조직도, 분야별 책임자·직위·ITSQF 직무 [별지서식 5 주]. 실명 없이 역할ID.",
       "covers_guide_lines": [
        0
       ]
      },
      {
       "no": "3.2",
       "title": "발주기관과의 의사소통 체계",
       "content_brief": "총무과 전산운영팀(총괄) [RFP Ⅱ-3] ↔ PM 단일 창구, 분야 담당 실무 협의 경로, 정기 회의.",
       "covers_guide_lines": [
        1
       ]
      },
      {
       "no": "3.3",
       "title": "장애 시 분야별 대응체계와 비상연락망",
       "content_brief": "비상연락망 구축·변경 즉시 현행화 [MHR-002], 비근무시간 대응 [MHR-002-02], 중대장애 비상대응반(PM+분야 정·부 담당+제조사), 비상연락체계 계약 후 14일 내 제출 [과업지시서 제10조③].",
       "covers_guide_lines": [
        1
       ]
      }
     ],
     "required_tables": [
      {
       "caption": "표 Ⅳ-3-1. 역할별 업무분장(별지서식 5)",
       "columns": [
        "역할ID",
        "역할",
        "담당 분야(붙임1 연번)",
        "등급",
        "상주 여부",
        "ITSQF 직무"
       ],
       "rows_source": "ledger.org.roles"
      },
      {
       "caption": "표 Ⅳ-3-2. 비상연락 순서(역할 기준)",
       "columns": [
        "순서",
        "근무시간",
        "비근무시간",
        "연락 기한"
       ],
       "rows_source": "MHR-002, ledger.sla"
      }
     ],
     "required_diagrams": [
      {
       "caption": "그림 Ⅳ-3-1. 수행조직도",
       "type": "계층 조직도",
       "brief": "발주기관(총무과 전산운영팀) — PM(R01) — 보안·품질(R10) — 분야 담당 R02~R09·R11·R12, 협력사(부품 총판·DBMS 제조사·클리닝 업체)를 점선. 실명·회사명 금지"
      },
      {
       "caption": "그림 Ⅳ-3-2. 비상연락 체계도",
       "type": "흐름도",
       "brief": "장애 통보 → 헬프데스크(평일 09:00~18:00)/당직 휴대전화(야간·휴일) → 분야 정 담당 → 부 담당 → PM → 제조사. 흑백"
      }
     ],
     "target_pages": 3,
     "target_chars": 2100,
     "ledger_keys_used": [
      "org.roles",
      "coverage_matrix",
      "sla.severity_levels"
     ],
     "company_inputs_needed": [
      {
       "item": "ITSQF 직무 분류(역할별)",
       "format": "역할별 직무명",
       "why": "별지서식 5 필수 기재"
      },
      {
       "item": "비상연락 순번표(당직 인원)",
       "format": "역할 기준 순번",
       "why": "MHR-002 비근무시간 대응"
      }
     ],
     "pitfalls": [
      "R10: 조직도 역할과 투입인력표·coverage_matrix 불일치",
      "익명 위반: 조직도에 회사명·실명"
     ]
    },
    {
     "id": "Ⅳ-4",
     "no": "4",
     "title": "투입인력 및 인력운영계획",
     "type": "management",
     "scored": true,
     "eval_items_primary": [],
     "eval_items_secondary": [
      {
       "name": "수행조직 및 투입인력",
       "element": "수행조직 및 업무분장의 적정성, 투입인력의 전문성·경력 및 인력 운영계획의 실현 가능성"
      }
     ],
     "est_points": 1.5,
     "est_points_basis": "사업관리 15점 ÷ 5항목 = 3점, Ⅳ-3·Ⅳ-4 균분(추정)",
     "writing_guide": [
      "투입인력의 담당업무, 보유기술, 자격 및 관련 경력 등 기재",
      "사업관리자와 분야별 전문인력의 역할 및 업무수행 능력 제시",
      "인력 교체 또는 결원 발생 시 업무 공백 방지 및 대체인력 확보방안 기술"
     ],
     "forms": [
      "별지서식 6",
      "별지서식 7"
     ],
     "requirements_primary": [
      "MHR-001",
      "IMP-036",
      "IMP-048",
      "IMP-049",
      "IMP-050"
     ],
     "must_cover_sub_items": [
      {
       "sid": "MHR-001-03",
       "where": "표 Ⅳ-4-2"
      },
      {
       "sid": "MHR-001-04",
       "where": "표 Ⅳ-4-2"
      },
      {
       "sid": "MHR-001-05",
       "where": "4.4"
      },
      {
       "sid": "MHR-001-06",
       "where": "표 Ⅳ-4-2"
      },
      {
       "sid": "MHR-001-07",
       "where": "표 Ⅳ-4-2"
      },
      {
       "sid": "MHR-001-08",
       "where": "표 Ⅳ-4-2"
      },
      {
       "sid": "MHR-001-09",
       "where": "표 Ⅳ-4-2"
      },
      {
       "sid": "MHR-001-13",
       "where": "표 Ⅳ-4-3"
      },
      {
       "sid": "MHR-001-16",
       "where": "4.4"
      }
     ],
     "requirements_reference_only": [
      "MHR-002",
      "SER-003"
     ],
     "win_themes": [
      "W-03"
     ],
     "pain_points": [
      "P-04"
     ],
     "head_message_draft": "RFP 자격 요건 6개 분야에 제조사 자격·OCP 보유 인력을 배치하고, 교체는 10일 전 동등 이상 인력으로 승인받습니다([확인 필요: Dell 자격]).",
     "subsections": [
      {
       "no": "4.1",
       "title": "투입인력 현황과 이력(별지서식 6·7)",
       "content_brief": "역할별 등급·자격·경력·관련 실적 <!-- src: company.staff -->. 평가본 소속 '제안사' 표기 [별지서식 7 주6, IMP-036]. 성명·연령은 원본 전용.",
       "covers_guide_lines": [
        0
       ]
      },
      {
       "no": "4.2",
       "title": "RFP 인력 요건 대비 충족표",
       "content_brief": "HP·IBM·Dell 서버(제조사 자격 + 3년), 행정포털(JAVA·JSP·Oracle + 3년), UMS(1년), Oracle(OCP + 3년) [MHR-001-06~09, 과업지시서 제9조①(C-06 엄격 기준)]. Dell 미충족은 [확인 필요].",
       "covers_guide_lines": [
        0,
        1
       ]
      },
      {
       "no": "4.3",
       "title": "사업관리자와 분야별 전문인력의 역할·수행능력",
       "content_brief": "PM 경력 19년·정보관리기술사·PMP <!-- src: company.staff[0] -->, 분야별 관련 실적 연결.",
       "covers_guide_lines": [
        1
       ]
      },
      {
       "no": "4.4",
       "title": "인력 교체·결원 시 업무 공백 방지",
       "content_brief": "교체 10일 전 사유서·동등 이상 인력 승인 [과업지시서 제9조②], 교체 요구 수용 [제9조③], 후임 인수인계(MHR-001-15), 부 담당의 대체 근무, 대체인력 풀 [확인 필요]. 공고일 현재 자사인력 원칙 [RFP Ⅳ-4-가].",
       "covers_guide_lines": [
        2
       ]
      }
     ],
     "required_tables": [
      {
       "caption": "표 Ⅳ-4-1. 투입인력 현황(별지서식 6 요약)",
       "columns": [
        "역할ID",
        "역할",
        "등급",
        "자격",
        "관련 경력(년)",
        "관련 실적",
        "투입 시작"
       ],
       "rows_source": "ledger.org.roles + company.staff"
      },
      {
       "caption": "표 Ⅳ-4-2. RFP 인력 요건 충족표",
       "columns": [
        "분야",
        "RFP 요건(원문)",
        "배치 역할",
        "보유 자격·경력",
        "충족 여부"
       ],
       "rows_source": "MHR-001-06~09, eligibility_check"
      },
      {
       "caption": "표 Ⅳ-4-3. 인력 교체 절차",
       "columns": [
        "단계",
        "기한",
        "내용",
        "근거"
       ],
       "rows_source": "과업지시서 제9조, MHR-001-12~16"
      }
     ],
     "required_diagrams": [
      {
       "caption": "그림 Ⅳ-4-1. 정·부 담당 대체 매트릭스",
       "type": "매트릭스",
       "brief": "행: 분야 11개, 열: 정 담당·부 담당·대체인력 풀. 공백 셀은 [확인 필요] 표기"
      }
     ],
     "target_pages": 5,
     "target_chars": 3500,
     "ledger_keys_used": [
      "org.roles",
      "coverage_matrix",
      "effort"
     ],
     "company_inputs_needed": [
      {
       "item": "Dell 서버 담당(R04)의 제조사 자격 취득 계획 또는 자격 보유 대체인력",
       "format": "자격명·취득 예정일 또는 인력 이력",
       "why": "과업지시서 제9조① 자격증 소지 요건 — 미충족 시 인력 승인 거부 위험"
      },
      {
       "item": "HPE·IBM 서버 자격의 정확한 명칭·등급",
       "format": "자격증 사본",
       "why": "요건 충족·정량 자격 점수"
      },
      {
       "item": "상용 보안 S/W(R11)·미들웨어(R12) 전담 인력",
       "format": "역할·등급·자격·경력",
       "why": "MHR-001-04 분야별 전담"
      },
      {
       "item": "역할별 투입률(%)과 투입 기간",
       "format": "숫자",
       "why": "공수(MM) 산출, 별지서식 6"
      },
      {
       "item": "KOSA 경력증명서·건강보험 자격득실 확인서",
       "format": "PDF",
       "why": "별지서식 6·7 증빙(허위 시 0점)"
      }
     ],
     "pitfalls": [
      "R10: AI가 자격·경력 연수를 만들어 냄",
      "R10: 표 Ⅳ-4-1과 Ⅳ-3 조직도 역할 수 불일치",
      "익명 위반: 소속에 회사명"
     ]
    },
    {
     "id": "Ⅳ-5",
     "no": "5",
     "title": "보안관리",
     "type": "management",
     "scored": true,
     "eval_items_primary": [
      {
       "name": "보안관리",
       "element": "유지관리 과정의 정보보호 및 자료 유출 방지대책, 보안사고 예방·대응 절차의 적정성"
      }
     ],
     "eval_items_secondary": [],
     "est_points": 3.0,
     "est_points_basis": "사업관리 15점 ÷ 5항목 균등(추정)",
     "writing_guide": [
      "유지관리 수행에 따른 보안관리 체계 및 대책 방안 제시"
     ],
     "forms": [],
     "requirements_primary": [
      "SER-001",
      "SER-002",
      "SER-003",
      "SER-004",
      "SER-005",
      "SER-006",
      "COR-001",
      "IMP-009",
      "IMP-010",
      "IMP-011",
      "IMP-012",
      "IMP-067",
      "IMP-068",
      "IMP-072",
      "IMP-073",
      "IMP-074",
      "IMP-075",
      "IMP-076",
      "IMP-077",
      "IMP-078",
      "IMP-079",
      "IMP-080",
      "IMP-081",
      "IMP-082",
      "IMP-083",
      "IMP-084",
      "IMP-085",
      "IMP-086",
      "IMP-087",
      "IMP-088",
      "IMP-089",
      "IMP-090",
      "IMP-091",
      "IMP-092",
      "IMP-093",
      "IMP-094",
      "IMP-095",
      "IMP-096",
      "IMP-097",
      "IMP-098",
      "IMP-099",
      "IMP-100",
      "IMP-101",
      "IMP-102",
      "IMP-103",
      "IMP-104",
      "IMP-105",
      "IMP-106",
      "IMP-107"
     ],
     "must_cover_sub_items": [
      {
       "sid": "SER-001-03",
       "where": "5.1"
      },
      {
       "sid": "SER-001-04",
       "where": "표 Ⅳ-5-1"
      },
      {
       "sid": "SER-002-01",
       "where": "표 Ⅳ-5-2"
      },
      {
       "sid": "SER-005-05",
       "where": "표 Ⅳ-5-1"
      },
      {
       "sid": "SER-006-04",
       "where": "표 Ⅳ-5-4"
      },
      {
       "sid": "COR-001-03",
       "where": "5.5"
      }
     ],
     "requirements_reference_only": [
      "PMR-001",
      "PMR-007"
     ],
     "win_themes": [
      "W-03"
     ],
     "pain_points": [
      "P-03"
     ],
     "head_message_draft": "인원·자료·저장매체·장비·종료 후 5단계 보안을 붙임10·11·15 준수사항 36개 항목과 1:1로 이행합니다.",
     "subsections": [
      {
       "no": "5.1",
       "title": "보안관리 체계와 보안관리 책임자",
       "content_brief": "보안관리 책임자 지정(역할 R10, 평가본 성명 OOO — C-08 질의 중) [SER-001-03, IMP-009], 붙임10·11 준수 [SER-001-05·06], 보안 위반 시 위규처리·위약금 [붙임11 별표1·2] 인지.",
       "covers_guide_lines": [
        0
       ]
      },
      {
       "no": "5.2",
       "title": "관리적·물리적·기술적 보안대책(제안서 기재 의무)",
       "content_brief": "문서·인원·장비·정보시스템별 3개 영역 대책표 [SER-001-04, 붙임11 ②(IMP-010)]. 작업장소 제시 [IMP-012], 원격지 작업 위험과 대응 [IMP-011].",
       "covers_guide_lines": [
        0
       ]
      },
      {
       "no": "5.3",
       "title": "누출금지 대상정보 11종 보안관리계획(제안서 기재 의무)",
       "content_brief": "별표3 11종 각각의 보관 위치·접근자·반출 통제·폐기 방법 [SER-002, 붙임11 별표3].",
       "covers_guide_lines": [
        0
       ]
      },
      {
       "no": "5.4",
       "title": "인원·자료·저장매체·장비 보안 이행",
       "content_brief": "보안서약·신원확인·교육 협조 [SER-003, IMP-074·075], 자료관리대장·지정 PC 저장·외부전송 금지 [SER-004, IMP-095~098], 반입 승인·무선 금지·디가우징 [SER-005, IMP-078~093], 계정·접근권한·root 단독 접근 금지 [IMP-085~088], PM 일일 접근 로그 확인 [IMP-089]. 붙임10 이행표로 일괄.",
       "covers_guide_lines": [
        0
       ]
      },
      {
       "no": "5.5",
       "title": "개인정보 보호와 법령 준수",
       "content_brief": "접근·처리 이력·로그, 암호화, 수탁자 안전조치·재위탁 금지·파기 [COR-001, 붙임15, IMP-104~107].",
       "covers_guide_lines": [
        0
       ]
      },
      {
       "no": "5.6",
       "title": "보안사고 예방·대응과 사업 종료 후 보안",
       "content_brief": "사고 보고·피해 확산 방지 [SER-001-02], 종료 시 반납·삭제·대표자 확약서 [SER-006, IMP-099·100], 폐기 결과 종료 후 14일 이내 [과업지시서 제25조⑤](C-11), 최종 산출물 취약점 점검 [붙임11 ④](C-12).",
       "covers_guide_lines": [
        0
       ]
      }
     ],
     "required_tables": [
      {
       "caption": "표 Ⅳ-5-1. 관리적·물리적·기술적 보안대책",
       "columns": [
        "영역",
        "대상(문서·인원·장비·시스템)",
        "대책",
        "주기",
        "담당",
        "근거"
       ],
       "rows_source": "SER-001~005, 붙임10"
      },
      {
       "caption": "표 Ⅳ-5-2. 누출금지 대상정보 보안관리계획",
       "columns": [
        "정보(별표3)",
        "보관 위치",
        "접근자",
        "반출 통제",
        "폐기 방법"
       ],
       "rows_source": "붙임11 별표3 11종"
      },
      {
       "caption": "표 Ⅳ-5-3. 용역업체 정보보안 준수사항 이행표",
       "columns": [
        "붙임10 조항",
        "준수사항",
        "이행 방법",
        "확인 주기",
        "증빙"
       ],
       "rows_source": "IMP-072~103"
      },
      {
       "caption": "표 Ⅳ-5-4. 사업 종료 보안 일정",
       "columns": [
        "시점",
        "활동",
        "산출물",
        "근거"
       ],
       "rows_source": "SER-006, 과업지시서 제25조⑤"
      }
     ],
     "required_diagrams": [
      {
       "caption": "그림 Ⅳ-5-1. 보안관리 체계도",
       "type": "계층 조직도",
       "brief": "발주기관 정보보안담당 — 당사 보안관리 책임자(R10) — PM(R01, 일일 로그 확인) — 참여인원. 흑백"
      },
      {
       "caption": "그림 Ⅳ-5-2. 자료 생애주기 보안 흐름",
       "type": "흐름도",
       "brief": "인수(자료관리대장 서명)→보관(지정 PC, 인터넷 차단)→사용→반납·삭제(검증된 삭제 S/W)→확약서"
      }
     ],
     "target_pages": 8,
     "target_chars": 5600,
     "ledger_keys_used": [
      "org.roles",
      "cycles.security",
      "deliverables"
     ],
     "company_inputs_needed": [
      {
       "item": "보안관리 책임자 지정자(역할 R10 적합 여부)와 직위",
       "format": "역할·직위(성명은 원본 전용)",
       "why": "SER-001-03 제안서 기재 의무"
      },
      {
       "item": "검증된 삭제 S/W·디가우징 수행 수단",
       "format": "도구 유형 또는 외부업체",
       "why": "붙임10 3-가, SER-005"
      },
      {
       "item": "최종 산출물 보안 취약점 점검 수행 주체·도구",
       "format": "내부 인력 또는 외부 전문가",
       "why": "붙임11 ④ (C-12)"
      }
     ],
     "pitfalls": [
      "R9: 법령명만 나열하고 요구사항 ID 대응 없음",
      "보안: 원격 유지관리를 서술 — 별표1 중대 위규",
      "R14: 보안관리 책임자 성명을 평가본에 기재"
     ]
    },
    {
     "id": "Ⅳ-6",
     "no": "6",
     "title": "변경관리 및 위험관리",
     "type": "management",
     "scored": true,
     "eval_items_primary": [
      {
       "name": "변경관리 및 위험관리",
       "element": "시스템 변경 시 영향분석 및 사전협의 절차, 주요 위험요인 식별과 대응방안의 적정성"
      }
     ],
     "eval_items_secondary": [],
     "est_points": 3.0,
     "est_points_basis": "사업관리 15점 ÷ 5항목 균등(추정)",
     "writing_guide": [
      "시스템 구성, 프로그램 및 소프트웨어 변경 시 사전검토, 영향분석, 작업 및 결과 확인 등 관리절차 제시",
      "장비 노후화, 제조사 기술지원 종료, 보안 취약점 및 서비스 중단 등 주요 위험요인의 식별·대응방안 기술"
     ],
     "forms": [],
     "requirements_primary": [
      "QUR-002",
      "QUR-003",
      "PMR-008",
      "IMP-003",
      "IMP-007",
      "IMP-070"
     ],
     "must_cover_sub_items": [
      {
       "sid": "QUR-002-02",
       "where": "표 Ⅳ-6-1"
      },
      {
       "sid": "QUR-002-04",
       "where": "그림 Ⅳ-6-1"
      },
      {
       "sid": "QUR-003-01",
       "where": "표 Ⅳ-6-2"
      },
      {
       "sid": "QUR-003-05",
       "where": "6.3"
      },
      {
       "sid": "PMR-008-03",
       "where": "6.4"
      }
     ],
     "requirements_reference_only": [
      "MAR-001",
      "MAR-006",
      "DAR-002"
     ],
     "win_themes": [
      "W-03"
     ],
     "pain_points": [
      "P-06"
     ],
     "head_message_draft": "모든 변경은 8단계 절차와 백업·원상복구 계획을 거치고, 노후화·EOS 등 위험 5종은 위험관리대장으로 매월 보고합니다.",
     "subsections": [
      {
       "no": "6.1",
       "title": "변경관리 절차: 사전검토→영향분석→승인→작업→확인",
       "content_brief": "변경 요청 8단계(요청·사전검토·영향분석·승인·백업·작업·결과 확인·현행화), 변경 등급별 사전협의 기한(당사 제안 목표), 작업 전 백업·복구방안, 작업 후 정상 확인, 원상복구 [QUR-002]. 자료 현행화는 Ⅲ-6 참조. 과업심의위원회 대상 변경 구분(MAR-001-16).",
       "covers_guide_lines": [
        0
       ]
      },
      {
       "no": "6.2",
       "title": "위험관리 계획: 위험요인 식별과 대응",
       "content_brief": "장애·서비스 중단·장비 노후화·S/W 기술지원 종료·보안취약점 [QUR-003-01] 분류, 가능성×영향 평가, 위험관리지표 [RFP Ⅴ-1-나, IMP-007], 사업 위험(인수 공백·인력 교체·예산 미확정 등 [IMP-003]).",
       "covers_guide_lines": [
        1
       ]
      },
      {
       "no": "6.3",
       "title": "위험 보고와 EOS·단종 대응",
       "content_brief": "주요 위험 발주기관 보고·협의 [QUR-003-04·05], 월간보고 위험 장 [PMR-001-15].",
       "covers_guide_lines": [
        1
       ]
      },
      {
       "no": "6.4",
       "title": "작업 안전관리",
       "content_brief": "전산실 작업 안전수칙·사고 보고 [PMR-008], 중대재해처벌법·산업안전보건법 의무 [과업지시서 제29조, IMP-070], 안전보건관리활동계획서(계약 후 14일).",
       "covers_guide_lines": [
        1
       ]
      }
     ],
     "required_tables": [
      {
       "caption": "표 Ⅳ-6-1. 변경 등급별 처리 기준(당사 제안 목표)",
       "columns": [
        "등급",
        "예시",
        "사전협의 기한",
        "승인자",
        "백업·복구 계획"
       ],
       "rows_source": "QUR-002 — 기한은 commitments_needing_approval"
      },
      {
       "caption": "표 Ⅳ-6-2. 위험요인 식별과 대응",
       "columns": [
        "위험",
        "가능성",
        "영향",
        "대응",
        "관리지표",
        "담당"
       ],
       "rows_source": "QUR-003, ANALYSIS.risks(제안서 관점 항목만)"
      }
     ],
     "required_diagrams": [
      {
       "caption": "그림 Ⅳ-6-1. 변경관리 절차",
       "type": "흐름도",
       "brief": "요청→사전검토→영향분석→승인(발주기관)→백업→작업→결과 확인→현행화(Ⅲ-6), 실패 시 원상복구 분기"
      },
      {
       "caption": "그림 Ⅳ-6-2. 위험 평가 매트릭스",
       "type": "매트릭스",
       "brief": "가능성 3단계 × 영향 3단계, 위험 5종 배치. 흑백 음영 2단계"
      }
     ],
     "target_pages": 6,
     "target_chars": 4200,
     "ledger_keys_used": [
      "cycles",
      "deliverables",
      "commitments_needing_approval"
     ],
     "company_inputs_needed": [
      {
       "item": "현장 열람 결과 기반 노후 장비·EOS 목록",
       "format": "목록 XLSX",
       "why": "위험 매트릭스 구체화"
      }
     ],
     "pitfalls": [
      "R12: 위험 발생 확률을 근거 없는 % 수치로",
      "금지 3: '기존 사업자 관리 부실' 식 서술",
      "R5: 절차만 있고 기한·승인자 없음"
     ]
    },
    {
     "id": "Ⅳ-7",
     "no": "7",
     "title": "상호협력 및 기술지원 체계",
     "type": "support",
     "scored": false,
     "eval_items_primary": [],
     "eval_items_secondary": [
      {
       "name": "교육 및 기술 지원",
       "element": "운영자 교육계획의 구체성, 기술지원 체계 및 제조사·전문업체와의 협력방안의 적정성"
      }
     ],
     "est_points": 0.0,
     "est_points_basis": "직접 평가항목 없음('교육 및 기술 지원'의 제조사·전문업체 협력 보조)",
     "writing_guide": [
      "분야별 전문업체 참여 및 상호협력 방안 제시"
     ],
     "forms": [],
     "requirements_primary": [
      "PMR-002",
      "IMP-017",
      "IMP-043",
      "IMP-044",
      "IMP-045",
      "IMP-046",
      "IMP-047"
     ],
     "must_cover_sub_items": [
      {
       "sid": "PMR-002-02",
       "where": "7.2"
      },
      {
       "sid": "PMR-002-03",
       "where": "7.2"
      },
      {
       "sid": "PMR-002-04",
       "where": "7.2"
      },
      {
       "sid": "PMR-002-07",
       "where": "7.2"
      }
     ],
     "requirements_reference_only": [
      "MAR-003",
      "MAR-009",
      "QUR-001",
      "MAR-010"
     ],
     "win_themes": [
      "W-01"
     ],
     "pain_points": [
      "P-01"
     ],
     "head_message_draft": "부품 총판·DBMS 제조사·전산실 클리닝 업체 3개 협력 경로를 계약 후 14일 안에 확약서로 확정합니다.",
     "subsections": [
      {
       "no": "7.1",
       "title": "분야별 전문업체 참여와 상호협력",
       "content_brief": "협력사 유형별 역할·지원 범위 <!-- src: company.partners, company.spare_parts.supplier_agreements -->. 국산 DBMS·미들웨어(Tibero, JEUS/WebTob) 확약 [확인 필요].",
       "covers_guide_lines": [
        0
       ]
      },
      {
       "no": "7.2",
       "title": "기술지원확약서와 하도급 계획",
       "content_brief": "확약서 제출(오라클·Tibero·JEUS/WebTob, 계약 후 14일) [과업지시서 제5조②, IMP-043], 하도급 여부 명시(현재 계획 없음 <!-- src: company.subcontracting_plan -->, 클리닝 해당 여부 [확인 필요]), 하도급 시 50% 상한·재하도급 불허·승인 14일 [PMR-002, IMP-044~047].",
       "covers_guide_lines": [
        0
       ]
      }
     ],
     "required_tables": [
      {
       "caption": "표 Ⅳ-7-1. 협력 체계와 확약 상태",
       "columns": [
        "협력 유형",
        "지원 범위",
        "지원 시간",
        "확약 상태",
        "근거"
       ],
       "rows_source": "company.partners, supplier_agreements"
      }
     ],
     "required_diagrams": [],
     "target_pages": 2,
     "target_chars": 1400,
     "ledger_keys_used": [
      "commitments_needing_approval",
      "deliverables"
     ],
     "company_inputs_needed": [
      {
       "item": "오라클 기술지원확약서 발급 가능 여부(제조사 확인)",
       "format": "예/아니오 + 발급 예정일",
       "why": "계약 후 14일 내 제출 의무"
      },
      {
       "item": "Tibero·JEUS/WebTob 기술지원확약서 발급 가능 여부",
       "format": "예/아니오",
       "why": "과업지시서 제5조② — 미확보 시 착수 서류 미비(blocking)"
      },
      {
       "item": "전산실 클리닝 외부업체 활용 시 하도급 계획서 제출 여부",
       "format": "결정",
       "why": "별지서식 14 제출 여부"
      }
     ],
     "pitfalls": [
      "R12: 확약 미확정 협력사를 '확보'로 서술",
      "R10: 하도급 '없음'과 클리닝 외부업체 활용이 충돌"
     ]
    },
    {
     "id": "Ⅳ-8",
     "no": "8",
     "title": "인수인계 계획",
     "type": "management",
     "scored": true,
     "eval_items_primary": [
      {
       "name": "인수인계 계획",
       "element": "운영자료·구성정보·장애이력 등의 인수인계 절차, 인수인계 일정 및 업무 연속성 확보방안의 적정성"
      }
     ],
     "eval_items_secondary": [],
     "est_points": 3.0,
     "est_points_basis": "사업관리 15점 ÷ 5항목 균등(추정)",
     "writing_guide": [
      "사업 착수 시 기존 유지관리 업무와 시스템 운영정보의 인수 절차 및 확인사항 제시",
      "사업 종료 시 시스템 구성정보, 운영절차, 장애이력 및 관련 자료의 인계방안 기술",
      "인수인계 일정, 담당자 및 결과 확인방안 제시"
     ],
     "forms": [],
     "requirements_primary": [
      "PMR-007",
      "IMP-069"
     ],
     "must_cover_sub_items": [
      {
       "sid": "PMR-007-01",
       "where": "표 Ⅳ-8-2"
      },
      {
       "sid": "PMR-007-02",
       "where": "표 Ⅳ-8-1"
      },
      {
       "sid": "PMR-007-03",
       "where": "표 Ⅳ-8-1"
      },
      {
       "sid": "PMR-007-05",
       "where": "그림 Ⅳ-8-1"
      },
      {
       "sid": "PMR-007-07",
       "where": "8.2"
      }
     ],
     "requirements_reference_only": [
      "SER-006",
      "PMR-006",
      "MAR-006"
     ],
     "win_themes": [
      "W-03"
     ],
     "pain_points": [
      "P-05"
     ],
     "head_message_draft": "착수 인수는 2027. 1. 1.부터 14일 안에 2주 일정으로 끝내고, 종료 시 인계 자료 목록과 14일 지원을 약속합니다.",
     "subsections": [
      {
       "no": "8.1",
       "title": "착수 인수 절차와 확인사항",
       "content_brief": "1주차: 장비·계정·비상연락·진행 중 장애 우선 인수, 2주차: 구성도·매뉴얼·장애이력·자원현황 문서 인수와 현장 대조, 누락·불일치 보고 [PMR-007-02], 인수확인서 [PMR-007-03]. 사전 인수 가능 여부 질의(C-15).",
       "covers_guide_lines": [
        0
       ]
      },
      {
       "no": "8.2",
       "title": "종료 인계 방안: 인계 자료와 차기 사업자 지원",
       "content_brief": "구성정보·운영절차·장애·조치이력·계정·권한·유지관리 자료 [PMR-007-01], 차기 사업 개시일부터 14일 이내 무상 지원 [PMR-007-05], 해지 시 인계 [과업지시서 제27조④, IMP-069], 계약 연장 통지 대응 [PMR-007-07].",
       "covers_guide_lines": [
        1
       ]
      },
      {
       "no": "8.3",
       "title": "인수인계 일정·담당·결과 확인",
       "content_brief": "주 단위 일정표, 역할별 담당(PM 총괄, 분야 정 담당), 확인 방법(체크리스트·현장 대조·발주기관 확인 서명). 보안 반납·삭제(Ⅳ-5)와 같은 일정으로 운영.",
       "covers_guide_lines": [
        2
       ]
      }
     ],
     "required_tables": [
      {
       "caption": "표 Ⅳ-8-1. 착수 인수 일정(2주)",
       "columns": [
        "주차",
        "인수 대상",
        "확인 방법",
        "담당 역할",
        "산출물"
       ],
       "rows_source": "PMR-007, ledger.schedule"
      },
      {
       "caption": "표 Ⅳ-8-2. 종료 인계 자료 목록",
       "columns": [
        "자료",
        "형태",
        "인계 시기",
        "확인 방법"
       ],
       "rows_source": "PMR-007-01, 과업지시서 제27조④"
      }
     ],
     "required_diagrams": [
      {
       "caption": "그림 Ⅳ-8-1. 인수·인계 타임라인",
       "type": "간트",
       "brief": "2027. 1. 1.~1. 14. 착수 인수 2주, 2028. 11~12월 인계 준비, 차기 사업 개시일+14일 지원, 종료 후 14일 폐기 결과 제출 [과업지시서 제25조⑤]"
      }
     ],
     "target_pages": 5,
     "target_chars": 3500,
     "ledger_keys_used": [
      "schedule",
      "deliverables",
      "org.roles"
     ],
     "company_inputs_needed": [],
     "pitfalls": [
      "R8: '원활히 인수인계'로 끝나고 주 단위 일정 없음",
      "R10: Ⅳ-1 일정과 인수 기간 불일치",
      "금지 3: 전임 사업자 자료 미비를 단정"
     ]
    }
   ]
  },
  {
   "no": "Ⅴ",
   "title": "사업지원 부문",
   "scored": true,
   "eval_group": "사업지원 부문",
   "group_points": 10,
   "target_pages": 19,
   "sections": [
    {
     "id": "Ⅴ-1",
     "no": "1",
     "title": "교육 및 기술 지원",
     "type": "support",
     "scored": true,
     "eval_items_primary": [
      {
       "name": "교육 및 기술 지원",
       "element": "운영자 교육계획의 구체성, 기술지원 체계 및 제조사·전문업체와의 협력방안의 적정성"
      }
     ],
     "eval_items_secondary": [],
     "est_points": 5.0,
     "est_points_basis": "사업지원 10점 ÷ 2항목 균등(추정)",
     "writing_guide": [
      "시스템 운영 및 유지관리 업무에 필요한 교육·기술 지원 방안 제시",
      "운영 매뉴얼, 기술자료 제공 및 필요 시 제조사 전문기술 지원방안 기술"
     ],
     "forms": [],
     "requirements_primary": [
      "MAR-005",
      "PSR-001",
      "IMP-059",
      "IMP-062"
     ],
     "must_cover_sub_items": [
      {
       "sid": "MAR-005-10",
       "where": "표 Ⅴ-1-2"
      },
      {
       "sid": "PSR-001-02",
       "where": "표 Ⅴ-1-1"
      },
      {
       "sid": "MAR-005-06",
       "where": "표 Ⅴ-1-2"
      }
     ],
     "requirements_reference_only": [
      "MAR-003",
      "MAR-004",
      "QUR-001"
     ],
     "win_themes": [
      "W-03",
      "W-01"
     ],
     "pain_points": [
      "P-04"
     ],
     "head_message_draft": "과업지시서 지정 5개 교육과정을 운영자 대상으로 진행하고, 365일 24시간 기술지원 요청을 접수합니다.",
     "subsections": [
      {
       "no": "1.1",
       "title": "운영자 교육계획: 5개 필수 과정",
       "content_brief": "서버 운영 및 보안관리(DB보안 포함), 스토리지 및 SAN 스위치, 백업 및 복제, 가상화시스템, 네트워크 관리 [과업지시서 제15조, IMP-062]. 과정별 대상·시기·시간·강사 역할·교재(계약상대자 제공 [PSR-001-02]). 횟수는 당사 제안 목표.",
       "covers_guide_lines": [
        0
       ]
      },
      {
       "no": "1.2",
       "title": "기술지원 체계: 365일 24시간 접수와 현장 지원",
       "content_brief": "전화·현장 기술지원 요청 대응 [MAR-005-10], 현장 지원 요청 시 인력 투입 [MAR-005-11], 업무회의 참석 [MAR-005-12, 과업지시서 제13조②].",
       "covers_guide_lines": [
        0
       ]
      },
      {
       "no": "1.3",
       "title": "성능 향상·이관·이설 기술지원",
       "content_brief": "튜닝, 구성 변경·증설, 신규 시스템 설치·이설, 신규 장비 이관, 전산실 이전, OS·DB 업그레이드, 미대상 시스템 연계 [MAR-005-01~09], 이전 설치 시 재설치 지원 [과업지시서 제13조③, IMP-059].",
       "covers_guide_lines": [
        0
       ]
      },
      {
       "no": "1.4",
       "title": "운영 매뉴얼·기술자료 제공과 제조사 전문기술 지원",
       "content_brief": "매뉴얼·기술자료 제공(Ⅲ-6 시스템 다이어리 연계), 제조사 기술지원 요청 경로(Ⅳ-7 참조).",
       "covers_guide_lines": [
        1
       ]
      }
     ],
     "required_tables": [
      {
       "caption": "표 Ⅴ-1-1. 운영자 교육계획",
       "columns": [
        "과정",
        "대상",
        "시기",
        "시간",
        "강사 역할",
        "교재"
       ],
       "rows_source": "과업지시서 제15조, PSR-001 — 횟수 commitments_needing_approval"
      },
      {
       "caption": "표 Ⅴ-1-2. 기술지원 요청 유형별 처리",
       "columns": [
        "요청 유형",
        "접수 채널",
        "처리 절차",
        "담당",
        "근거"
       ],
       "rows_source": "MAR-005 sub_items"
      }
     ],
     "required_diagrams": [
      {
       "caption": "그림 Ⅴ-1-1. 기술지원 요청 처리 흐름",
       "type": "흐름도",
       "brief": "요청(전화·이메일·웹, 비근무시간 당직 휴대전화)→접수번호→분야 담당 배정→원격 기술지도(승인 방식)/현장 지원→결과 보고"
      }
     ],
     "target_pages": 9,
     "target_chars": 6300,
     "ledger_keys_used": [
      "org.roles",
      "cycles.training",
      "commitments_needing_approval"
     ],
     "company_inputs_needed": [
      {
       "item": "교육 강사 역할과 과정별 시간·횟수 승인",
       "format": "역할·시간·횟수",
       "why": "비용 수반 약속(교재·강사)"
      },
      {
       "item": "가상화 교육 담당 자격(VCP-DCV 보유 역할) 확인",
       "format": "자격증 사본",
       "why": "가상화 과정 신뢰도"
      }
     ],
     "pitfalls": [
      "R13: '필요 시 교육 실시'로 횟수·시간 없음",
      "R12: 교육 만족도 등 근거 없는 수치"
     ]
    },
    {
     "id": "Ⅴ-2",
     "no": "2",
     "title": "책임 및 배상 관련 사항",
     "type": "support",
     "scored": false,
     "eval_items_primary": [],
     "eval_items_secondary": [
      {
       "name": "기타 지원사항",
       "element": "유지관리 업무 수행에 필요한 추가 지원내용의 구체성 및 실현 가능성"
      }
     ],
     "est_points": 0.0,
     "est_points_basis": "직접 평가항목 없음('기타 지원사항' 보조)",
     "writing_guide": [
      "책임범위 및 유형별 책임(배상)에 대한 방안 제시 (제안사 및 협력사를 구분하여 기술)"
     ],
     "forms": [],
     "requirements_primary": [
      "COR-002",
      "PMR-004",
      "PMR-005",
      "PMR-006",
      "PMR-009",
      "IMP-016",
      "IMP-071"
     ],
     "must_cover_sub_items": [
      {
       "sid": "PMR-005-02",
       "where": "2.2"
      },
      {
       "sid": "COR-002-02",
       "where": "표 Ⅴ-2-1"
      },
      {
       "sid": "PMR-006-11",
       "where": "2.3"
      }
     ],
     "requirements_reference_only": [
      "SER-002",
      "PMR-002",
      "COR-004"
     ],
     "win_themes": [],
     "pain_points": [
      "P-01"
     ],
     "head_message_draft": "장애 지연·손해·보안 위반 책임을 유형별로 나누고 제안사와 협력사 책임을 구분해 계약조건대로 부담합니다.",
     "subsections": [
      {
       "no": "2.1",
       "title": "책임범위와 유형별 책임(배상): 제안사·협력사 구분",
       "content_brief": "유형(장애 지연, 고의·과실 손해, 보안 위반, 지식재산권, 하도급) × 책임 주체(제안사/협력사) [RFP 붙임3 Ⅴ-2, IMP-016]. 원인 불명 장애도 우선 조치 [COR-002-02], 발주기관 귀책·불가항력 협의 [COR-002-03·04, 과업지시서 제26조].",
       "covers_guide_lines": [
        0
       ]
      },
      {
       "no": "2.2",
       "title": "지연배상금·장애 위약금·손해배상",
       "content_brief": "지연배상금률 1,000분의 1.3 [과업지시서 제22조②], 장시간 장애 위약금 산식 [제22조④], 손해배상·무과실 입증비용 부담 [제23조, PMR-005, IMP-071], 배상책임보험 [확인 필요].",
       "covers_guide_lines": [
        0
       ]
      },
      {
       "no": "2.3",
       "title": "계약 해제·해지와 분쟁 해결",
       "content_brief": "해제·해지 사유 수용과 해지 시 인계 [PMR-006, Ⅳ-8 참조], 분쟁 해결 절차 수용 [PMR-009].",
       "covers_guide_lines": [
        0
       ]
      }
     ],
     "required_tables": [
      {
       "caption": "표 Ⅴ-2-1. 유형별 책임 구분",
       "columns": [
        "유형",
        "제안사 책임",
        "협력사 책임",
        "근거"
       ],
       "rows_source": "COR-002, PMR-004~006, 붙임3 Ⅴ-2"
      },
      {
       "caption": "표 Ⅴ-2-2. 지연·위약금 산식 인용",
       "columns": [
        "구분",
        "산식(원문)",
        "근거"
       ],
       "rows_source": "과업지시서 제22조"
      }
     ],
     "required_diagrams": [],
     "target_pages": 3,
     "target_chars": 2100,
     "ledger_keys_used": [
      "commitments_needing_approval"
     ],
     "company_inputs_needed": [
      {
       "item": "영업배상책임보험 가입 여부·보상한도",
       "format": "보험증권 사본 또는 가입 예정",
       "why": "PMR-005-02 사고·손해 대비 조치"
      },
      {
       "item": "협력사별 책임 범위 합의(부품 총판·클리닝 업체)",
       "format": "협약서 조항",
       "why": "제안사·협력사 구분 기재"
      }
     ],
     "pitfalls": [
      "R12: 보험 미확인 상태에서 '가입'으로 서술",
      "R13: '책임지겠습니다'만 있고 유형별 기준 없음"
     ]
    },
    {
     "id": "Ⅴ-3",
     "no": "3",
     "title": "기타 지원사항",
     "type": "support",
     "scored": true,
     "eval_items_primary": [
      {
       "name": "기타 지원사항",
       "element": "유지관리 업무 수행에 필요한 추가 지원내용의 구체성 및 실현 가능성"
      }
     ],
     "eval_items_secondary": [],
     "est_points": 5.0,
     "est_points_basis": "사업지원 10점 ÷ 2항목 균등(추정)",
     "writing_guide": [
      "유지관리 업무 수행에 필요한 추가적인 기술지원 및 편의 제공 방안"
     ],
     "forms": [],
     "requirements_primary": [
      "PSR-002"
     ],
     "must_cover_sub_items": [
      {
       "sid": "PSR-002-03",
       "where": "표 Ⅴ-3-1"
      }
     ],
     "requirements_reference_only": [
      "MAR-004",
      "MAR-010",
      "MAR-005"
     ],
     "win_themes": [
      "W-01",
      "W-02"
     ],
     "pain_points": [
      "P-01",
      "P-06"
     ],
     "head_message_draft": "정전·UPS 작업 때 셧다운·재기동 순서표로 전 시스템을 재가동하고, 제조사 기술지원을 연결합니다.",
     "subsections": [
      {
       "no": "3.1",
       "title": "정전·UPS 작업 시 셧다운·재기동 지원",
       "content_brief": "UPS 교체·정전작업 시 전원 차단·재기동 기술지원 [PSR-002-03], 시스템 다이어리의 재기동 절차(Ⅲ-6) 기반 순서표, 작업 전후 점검.",
       "covers_guide_lines": [
        0
       ]
      },
      {
       "no": "3.2",
       "title": "증설·교체·연계 시 기술 및 인력 지원",
       "content_brief": "증설·교체·구성 변경·타 시스템 연계 지원 [PSR-002-01·02], 제조사·공급업체 기술지원 연결 [PSR-002-04].",
       "covers_guide_lines": [
        0
       ]
      },
      {
       "no": "3.3",
       "title": "업무 편의 제공",
       "content_brief": "전산실 시설 점검·환경정비 협조(MAR-010-03), 발주기관 요청 자료 작성 지원(행정포털 통계·공공데이터 자료, MAR-004-09·10). 비용 수반 편의는 [확인 필요].",
       "covers_guide_lines": [
        0
       ]
      }
     ],
     "required_tables": [
      {
       "caption": "표 Ⅴ-3-1. 정전·UPS 작업 셧다운·재기동 순서(예시 구조)",
       "columns": [
        "순서",
        "대상 시스템군",
        "작업",
        "확인 항목",
        "담당"
       ],
       "rows_source": "PSR-002, coverage_matrix — 시스템명·순서는 착수 후 확정"
      },
      {
       "caption": "표 Ⅴ-3-2. 기타 지원 항목",
       "columns": [
        "지원 항목",
        "내용",
        "제공 조건",
        "근거"
       ],
       "rows_source": "PSR-002, MAR-004·010"
      }
     ],
     "required_diagrams": [
      {
       "caption": "그림 Ⅴ-3-1. 정전 작업 지원 절차",
       "type": "흐름도",
       "brief": "작업 공지→사전 점검→셧다운(역순)→전원 작업→재기동(순서표)→서비스 확인→결과 보고. 흑백"
      }
     ],
     "target_pages": 7,
     "target_chars": 4900,
     "ledger_keys_used": [
      "coverage_matrix",
      "commitments_needing_approval"
     ],
     "company_inputs_needed": [],
     "pitfalls": [
      "R5: '편의 제공'을 내용 없이 나열",
      "R1: 평가항목 '기타 지원사항' 핵심어가 헤드메시지에 없음"
     ]
    }
   ]
  },
  {
   "no": "Ⅶ",
   "title": "기타",
   "scored": true,
   "eval_group": "기타사항",
   "group_points": 5,
   "target_pages": 9,
   "sections": [
    {
     "id": "Ⅶ-1",
     "no": "1",
     "title": "추가 제안사항",
     "type": "additional",
     "scored": true,
     "eval_items_primary": [
      {
       "name": "추가 제안사항",
       "element": "추가 제안사항 및 기타 지원사항의 실효성"
      }
     ],
     "eval_items_secondary": [
      {
       "name": "기타 지원사항",
       "element": "유지관리 업무 수행에 필요한 추가 지원내용의 구체성 및 실현 가능성"
      }
     ],
     "est_points": 5.0,
     "est_points_basis": "기타사항 5점(항목 배점 공개)",
     "writing_guide": [
      "본 사업과 관련된 기타 추가 제안사항 등 기술"
     ],
     "forms": [
      "별지서식 21"
     ],
     "requirements_primary": [
      "IMP-002"
     ],
     "must_cover_sub_items": [],
     "requirements_reference_only": [
      "QUR-003",
      "PMR-010",
      "COR-004",
      "MAR-002"
     ],
     "win_themes": [
      "W-02",
      "W-01"
     ],
     "pain_points": [
      "P-02",
      "P-06"
     ],
     "head_message_draft": "EOS 진단 보고·SLA 중간점검 등 추가 제안 4건을 별지서식 21로 제시하고, 비용 수반 여부를 건마다 밝힙니다.",
     "subsections": [
      {
       "no": "1.1",
       "title": "추가 제안 요약(별지서식 21)",
       "content_brief": "순번·건명·추진기간·제공조건·추진방법·비고 [별지서식 21]. 각 건은 RFP 목표와의 연결(IMP-002)을 한 줄로.",
       "covers_guide_lines": [
        0
       ]
      },
      {
       "no": "1.2",
       "title": "제안 1: 착수 3개월 내 노후화·기술지원 종료(EOS) 진단 보고",
       "content_brief": "현장 열람·인수 자료로 40종 EOS·노후도 목록과 교체 우선순위 보고(QUR-003-05 연계). 당사 제안 목표.",
       "covers_guide_lines": [
        0
       ]
      },
      {
       "no": "1.3",
       "title": "제안 2: 2027년 상반기 SLA 자체 중간점검 보고",
       "content_brief": "서비스 수준 평가(2027 하반기 [RFP Ⅰ-1]) 전 6개월 실적 분석 보고. 당사 제안 목표.",
       "covers_guide_lines": [
        0
       ]
      },
      {
       "no": "1.4",
       "title": "제안 3: 장애·작업 이력 관리 시스템 이용 제공",
       "content_brief": "당사 보유 도구를 발주기관 지정 PC에 설치, 발주기관 이용 권리 부여(COR-004-07) <!-- src: company.support_operations.monitoring_tools[1] -->. 보안성 검토 전제.",
       "covers_guide_lines": [
        0
       ]
      },
      {
       "no": "1.5",
       "title": "제안 4: 연 1회 장애복구 모의훈련",
       "content_brief": "발주기관 요구 시 연 1회 DR 테스트(MAR-002-16)와 별도로 주요 장비 1개 시나리오 모의훈련. 비용 수반 → 승인 필요.",
       "covers_guide_lines": [
        0
       ]
      }
     ],
     "required_tables": [
      {
       "caption": "표 Ⅶ-1-1. 추가 제안사항 요약(별지서식 21)",
       "columns": [
        "순번",
        "건명(제안개요)",
        "추진기간",
        "제공조건",
        "추진방법",
        "비고"
       ],
       "rows_source": "본 절 제안 1~4 — 제공조건은 commitments_needing_approval"
      }
     ],
     "required_diagrams": [
      {
       "caption": "그림 Ⅶ-1-1. 추가 제안과 RFP 목표 연결도",
       "type": "매트릭스",
       "brief": "행: 제안 4건, 열: RFP 추진목표 2개·평가항목(SLA·위험관리·기타 지원). 흑백"
      }
     ],
     "target_pages": 9,
     "target_chars": 6300,
     "ledger_keys_used": [
      "commitments_needing_approval",
      "schedule",
      "sla.indicators"
     ],
     "company_inputs_needed": [
      {
       "item": "추가 제안 4건 채택·제공조건(무상/유상) 승인",
       "format": "건별 승인",
       "why": "제안서=계약 효력, 비용 수반"
      }
     ],
     "pitfalls": [
      "R12: 추가 제안 효과를 근거 없는 수치로",
      "3.5 위반: 비용 수반 약속을 승인 없이 '무상 제공'으로 확정",
      "R3: 9쪽 중 회사 소개 혼입"
     ]
    }
   ]
  }
 ],
 "traceability_skeleton": [
  {
   "no": 1,
   "req_id": "MAR-001",
   "req_name": "유지관리 수행범위",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": true,
   "primary_section": "Ⅱ-2",
   "other_sections": [
    "Ⅱ-1",
    "Ⅲ-2",
    "Ⅲ-1",
    "Ⅳ-6"
   ],
   "response_summary_draft": "유지관리 유형(완전·적응·수리)×대상 40종 범위 매트릭스와 사업비 외 추가비용 명시 표",
   "page": "작성 후 기입"
  },
  {
   "no": 2,
   "req_id": "MAR-002",
   "req_name": "분야별 유지관리 요구사항 - 하드웨어",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": true,
   "primary_section": "Ⅲ-2",
   "other_sections": [
    "Ⅲ-3",
    "Ⅲ-4",
    "Ⅶ-1"
   ],
   "response_summary_draft": "H/W 16종 분야별 점검·부품 교체·증설 보고, 2시간 착수·6시간 복구는 Ⅲ-3·Ⅲ-4 시간표",
   "page": "작성 후 기입"
  },
  {
   "no": 3,
   "req_id": "MAR-003",
   "req_name": "분야별 유지관리 요구사항 – 상용소프트웨어",
   "acceptance": "확인 필요",
   "acceptance_note": "제조사 유지관리 계약 비용 범위(C-13), Tibero·JEUS/WebTob 확약 미확정",
   "in_form20": true,
   "primary_section": "Ⅲ-2",
   "other_sections": [
    "Ⅲ-3",
    "Ⅴ-1",
    "Ⅱ-2",
    "Ⅳ-7"
   ],
   "response_summary_draft": "DBMS 2종·상용 S/W 20종 제품군별 패치·튜닝·복구, 제조사 유지관리 계약 연속성 관리",
   "page": "작성 후 기입"
  },
  {
   "no": 4,
   "req_id": "MAR-004",
   "req_name": "분야별 유지관리 요구사항 - 응용소프트웨어",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": true,
   "primary_section": "Ⅲ-2",
   "other_sections": [
    "Ⅲ-3",
    "Ⅴ-1",
    "Ⅴ-3"
   ],
   "response_summary_draft": "행정포털 41개 단위업무 요청 처리 절차·호환성 점검, UMS 계층별 점검",
   "page": "작성 후 기입"
  },
  {
   "no": 5,
   "req_id": "MAR-005",
   "req_name": "기술지원 및 성능향상 작업",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": true,
   "primary_section": "Ⅴ-1",
   "other_sections": [
    "Ⅲ-2",
    "Ⅴ-3",
    "Ⅲ-7"
   ],
   "response_summary_draft": "365일 24시간 기술지원 접수와 튜닝·이관·이설·전산실 이전 지원 절차",
   "page": "작성 후 기입"
  },
  {
   "no": 6,
   "req_id": "MAR-006",
   "req_name": "자원 관리사항",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": true,
   "primary_section": "Ⅲ-6",
   "other_sections": [
    "Ⅱ-4",
    "Ⅳ-6",
    "Ⅳ-8"
   ],
   "response_summary_draft": "자원 변동 7일 이내 현행화, 시스템 다이어리·대형 패널 구성도, 기존 양식 개선안",
   "page": "작성 후 기입"
  },
  {
   "no": 7,
   "req_id": "MAR-007",
   "req_name": "예방 점검사항",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": true,
   "primary_section": "Ⅲ-3",
   "other_sections": [
    "Ⅲ-5",
    "Ⅲ-2",
    "Ⅳ-2"
   ],
   "response_summary_draft": "정기점검 월 1회 이상·해당월 3주차까지, 수시점검 비용 당사 부담, 점검일지 제출",
   "page": "작성 후 기입"
  },
  {
   "no": 8,
   "req_id": "MAR-008",
   "req_name": "예비장비 및 부품 확보",
   "acceptance": "확인 필요",
   "acceptance_note": "대체 운영용 예비장비 보유 미기재",
   "in_form20": true,
   "primary_section": "Ⅲ-4",
   "other_sections": [
    "Ⅱ-3"
   ],
   "response_summary_draft": "예비부품 보유·총판 공급 협약 기반 투입, 대체 운영 체계([확인 필요]: 대체장비)",
   "page": "작성 후 기입"
  },
  {
   "no": 9,
   "req_id": "MAR-009",
   "req_name": "장애 조치사항",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": true,
   "primary_section": "Ⅲ-3",
   "other_sections": [
    "Ⅲ-4",
    "Ⅲ-1",
    "Ⅲ-2",
    "Ⅲ-5",
    "Ⅳ-2",
    "Ⅳ-3",
    "Ⅳ-7"
   ],
   "response_summary_draft": "통보 후 2시간 착수·도착, 6시간/도착 후 4시간 복구, 6시간 초과 시 상황보고·대체조치",
   "page": "작성 후 기입"
  },
  {
   "no": 10,
   "req_id": "MAR-010",
   "req_name": "전산실 환경정비",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": true,
   "primary_section": "Ⅲ-6",
   "other_sections": [
    "Ⅴ-3",
    "Ⅳ-7"
   ],
   "response_summary_draft": "연 1회 이상 전문업체 클리닝, 라벨링·현황판 최신화, 전산실 작업 협조",
   "page": "작성 후 기입"
  },
  {
   "no": 11,
   "req_id": "MHR-001",
   "req_name": "유지관리 인력 구성",
   "acceptance": "확인 필요",
   "acceptance_note": "Dell 서버 담당 제조사 자격 미보유(과업지시서 제9조① 자격증 소지 요건)",
   "in_form20": true,
   "primary_section": "Ⅳ-4",
   "other_sections": [
    "Ⅳ-3",
    "Ⅱ-2",
    "Ⅱ-3",
    "Ⅲ-1",
    "Ⅲ-2"
   ],
   "response_summary_draft": "PM과 분야별 전담 11개 역할, 자격·경력 충족표, 교체 시 동등 이상 인력·인수인계",
   "page": "작성 후 기입"
  },
  {
   "no": 12,
   "req_id": "MHR-002",
   "req_name": "비상연락체계 유지",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": true,
   "primary_section": "Ⅳ-3",
   "other_sections": [
    "Ⅲ-4",
    "Ⅲ-3",
    "Ⅳ-4"
   ],
   "response_summary_draft": "근무·비근무시간 비상연락 경로, 중대장애 비상대응반, 비상연락망 14일 내 제출",
   "page": "작성 후 기입"
  },
  {
   "no": 13,
   "req_id": "SER-001",
   "req_name": "정보보호 및 보안준수",
   "acceptance": "확인 필요",
   "acceptance_note": "보안관리 책임자 지정자·평가본 성명 기재 방식(C-08)",
   "in_form20": true,
   "primary_section": "Ⅳ-5",
   "other_sections": [],
   "response_summary_draft": "보안관리 책임자 지정, 관리적·물리적·기술적 보안대책표, 붙임10·11 준수",
   "page": "작성 후 기입"
  },
  {
   "no": 14,
   "req_id": "SER-002",
   "req_name": "누출금지 대상 정보",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": true,
   "primary_section": "Ⅳ-5",
   "other_sections": [
    "Ⅴ-2"
   ],
   "response_summary_draft": "누출금지 대상정보 11종별 보관·접근·반출·폐기 보안관리계획",
   "page": "작성 후 기입"
  },
  {
   "no": 15,
   "req_id": "SER-003",
   "req_name": "인원보안",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": true,
   "primary_section": "Ⅳ-5",
   "other_sections": [
    "Ⅳ-4"
   ],
   "response_summary_draft": "보안서약·신원확인·보안교육 협조·참여인원 관리감독",
   "page": "작성 후 기입"
  },
  {
   "no": 16,
   "req_id": "SER-004",
   "req_name": "자료보안",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": true,
   "primary_section": "Ⅳ-5",
   "other_sections": [
    "Ⅲ-7"
   ],
   "response_summary_draft": "자료관리대장 서명 인수, 지정 PC 저장, 외부전송·촬영 금지",
   "page": "작성 후 기입"
  },
  {
   "no": 17,
   "req_id": "SER-005",
   "req_name": "저장매체 및 장비 보안",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": true,
   "primary_section": "Ⅳ-5",
   "other_sections": [],
   "response_summary_draft": "외부 장비 반입 승인, 무선장비 금지, 디가우징·완전파쇄와 결과 증빙",
   "page": "작성 후 기입"
  },
  {
   "no": 18,
   "req_id": "SER-006",
   "req_name": "사업 종료 후 보안",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": true,
   "primary_section": "Ⅳ-5",
   "other_sections": [
    "Ⅳ-8"
   ],
   "response_summary_draft": "종료 시 반납·삭제, 대표자 보안확약서, 폐기 결과 14일 이내 제출",
   "page": "작성 후 기입"
  },
  {
   "no": 19,
   "req_id": "DAR-001",
   "req_name": "데이터 표준 관리",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": true,
   "primary_section": "Ⅲ-6",
   "other_sections": [
    "Ⅲ-2"
   ],
   "response_summary_draft": "공통·기관 표준 준수 점검(분기 1회, 당사 제안 목표)과 데이터 표준 관리대장",
   "page": "작성 후 기입"
  },
  {
   "no": 20,
   "req_id": "DAR-002",
   "req_name": "데이터 구조 관리",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": true,
   "primary_section": "Ⅲ-6",
   "other_sections": [
    "Ⅳ-6"
   ],
   "response_summary_draft": "운영 구조와 물리모델 일치 점검, 구조 변경 영향도 확인과 변경이력",
   "page": "작성 후 기입"
  },
  {
   "no": 21,
   "req_id": "DAR-003",
   "req_name": "데이터 값 검증",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": true,
   "primary_section": "Ⅲ-6",
   "other_sections": [
    "Ⅲ-5"
   ],
   "response_summary_draft": "대상별 데이터 값 검증 계획, BR 관리대장, 오류 조치내역",
   "page": "작성 후 기입"
  },
  {
   "no": 22,
   "req_id": "DAR-004",
   "req_name": "메타데이터 현행화",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": true,
   "primary_section": "Ⅲ-6",
   "other_sections": [],
   "response_summary_draft": "메타데이터 등록·현행화 지원, 관리시스템 미운영 시 문서 제출",
   "page": "작성 후 기입"
  },
  {
   "no": 23,
   "req_id": "QUR-001",
   "req_name": "품질관리",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": true,
   "primary_section": "Ⅲ-5",
   "other_sections": [
    "Ⅴ-1",
    "Ⅳ-7"
   ],
   "response_summary_draft": "품질관리계획서, 점검·장애 결과 기록, 점검장비·기술자료 관리, 제조사 협력체계",
   "page": "작성 후 기입"
  },
  {
   "no": 24,
   "req_id": "QUR-002",
   "req_name": "변경관리",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": true,
   "primary_section": "Ⅳ-6",
   "other_sections": [
    "Ⅲ-6",
    "Ⅲ-2"
   ],
   "response_summary_draft": "변경 8단계 절차, 작업 전 백업·복구방안, 결과 확인·원상복구, 자료 현행화",
   "page": "작성 후 기입"
  },
  {
   "no": 25,
   "req_id": "QUR-003",
   "req_name": "위험관리",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": true,
   "primary_section": "Ⅳ-6",
   "other_sections": [
    "Ⅶ-1"
   ],
   "response_summary_draft": "위험 5종 식별·가능성×영향 평가, 위험관리대장, EOS·단종 보고",
   "page": "작성 후 기입"
  },
  {
   "no": 26,
   "req_id": "COR-001",
   "req_name": "사업 관련 법령 및 규정 준수",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": true,
   "primary_section": "Ⅳ-5",
   "other_sections": [],
   "response_summary_draft": "관련 지침·개인정보 보호법 준수, 접근 이력·로그·암호화, 법령 변경 반영",
   "page": "작성 후 기입"
  },
  {
   "no": 27,
   "req_id": "COR-002",
   "req_name": "유지관리 수행 및 책임",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": true,
   "primary_section": "Ⅴ-2",
   "other_sections": [
    "Ⅴ-3",
    "Ⅳ-8"
   ],
   "response_summary_draft": "원인 불명 장애도 우선 조치, 발주기관 귀책·불가항력 협의, 종료 인수인계 협조",
   "page": "작성 후 기입"
  },
  {
   "no": 28,
   "req_id": "COR-003",
   "req_name": "정품 소프트웨어 사용",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": true,
   "primary_section": "Ⅲ-7",
   "other_sections": [
    "Ⅴ-3"
   ],
   "response_summary_draft": "유지관리 도구 정품·정당한 라이선스 사용, 분쟁 책임 부담",
   "page": "작성 후 기입"
  },
  {
   "no": 29,
   "req_id": "COR-004",
   "req_name": "기타 계약에 명시되지 않은 사항 등 정의",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": true,
   "primary_section": "Ⅲ-7",
   "other_sections": [
    "Ⅴ-3",
    "Ⅴ-2",
    "Ⅶ-1"
   ],
   "response_summary_draft": "미명시 필요 업무 협의 수행, 보유 도구의 발주기관 이용 권리 부여, 지식재산권 준수",
   "page": "작성 후 기입"
  },
  {
   "no": 30,
   "req_id": "PMR-001",
   "req_name": "사업보고 및 산출물",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": true,
   "primary_section": "Ⅳ-2",
   "other_sections": [
    "Ⅳ-1",
    "Ⅲ-5",
    "Ⅲ-6",
    "Ⅳ-5"
   ],
   "response_summary_draft": "단계별 산출물·제출시기, 월간보고 익월 초·포함 항목, 산출물 현행화",
   "page": "작성 후 기입"
  },
  {
   "no": 31,
   "req_id": "PMR-002",
   "req_name": "하도급 사전승인 및 대금지급 절차 준수",
   "acceptance": "확인 필요",
   "acceptance_note": "전산실 클리닝 외부업체 활용 시 하도급 해당 여부",
   "in_form20": true,
   "primary_section": "Ⅳ-7",
   "other_sections": [
    "Ⅳ-3",
    "Ⅴ-3",
    "Ⅴ-2"
   ],
   "response_summary_draft": "하도급 계획 유무 명시, 하도급 시 50% 상한·사전승인·대금 지급 기한 준수",
   "page": "작성 후 기입"
  },
  {
   "no": 32,
   "req_id": "PMR-003",
   "req_name": "유지관리 대가 지급",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": true,
   "primary_section": "Ⅳ-1",
   "other_sections": [],
   "response_summary_draft": "분기별 청구, 대상 증감 시 유지관리료 조정 협의",
   "page": "작성 후 기입"
  },
  {
   "no": 33,
   "req_id": "PMR-004",
   "req_name": "장애 대응 및 지연에 따른 조치",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": true,
   "primary_section": "Ⅴ-2",
   "other_sections": [
    "Ⅴ-3",
    "Ⅲ-4",
    "Ⅲ-3"
   ],
   "response_summary_draft": "지연배상금·장시간 장애 위약금 산식 수용과 시점별 에스컬레이션",
   "page": "작성 후 기입"
  },
  {
   "no": 34,
   "req_id": "PMR-005",
   "req_name": "손해배상",
   "acceptance": "확인 필요",
   "acceptance_note": "영업배상책임보험 가입 여부",
   "in_form20": true,
   "primary_section": "Ⅴ-2",
   "other_sections": [
    "Ⅴ-3"
   ],
   "response_summary_draft": "유형별 손해배상 책임, 사고·손해 대비 조치([확인 필요]: 배상책임보험)",
   "page": "작성 후 기입"
  },
  {
   "no": 35,
   "req_id": "PMR-006",
   "req_name": "계약의 해지 및 해제",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": true,
   "primary_section": "Ⅴ-2",
   "other_sections": [
    "Ⅴ-3",
    "Ⅳ-8"
   ],
   "response_summary_draft": "해제·해지 사유 수용, 해지 시 자료·업무 인계",
   "page": "작성 후 기입"
  },
  {
   "no": 36,
   "req_id": "PMR-007",
   "req_name": "인수인계",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": true,
   "primary_section": "Ⅳ-8",
   "other_sections": [
    "Ⅲ-6",
    "Ⅳ-1",
    "Ⅳ-5"
   ],
   "response_summary_draft": "착수 인수 2주 일정·인수확인서, 종료 인계 자료 목록·14일 무상 지원",
   "page": "작성 후 기입"
  },
  {
   "no": 37,
   "req_id": "PMR-008",
   "req_name": "위험 및 안전관리",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": true,
   "primary_section": "Ⅳ-6",
   "other_sections": [],
   "response_summary_draft": "전산실 작업 안전수칙, 안전보건관리활동계획서, 사고 즉시 보고",
   "page": "작성 후 기입"
  },
  {
   "no": 38,
   "req_id": "PMR-009",
   "req_name": "분쟁의 해결",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": true,
   "primary_section": "Ⅴ-2",
   "other_sections": [
    "Ⅴ-3"
   ],
   "response_summary_draft": "분쟁 해결 절차 수용",
   "page": "작성 후 기입"
  },
  {
   "no": 39,
   "req_id": "PMR-010",
   "req_name": "서비스수준협약(SLA) 관리",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": true,
   "primary_section": "Ⅲ-5",
   "other_sections": [
    "Ⅱ-1",
    "Ⅱ-2",
    "Ⅱ-3",
    "Ⅱ-4",
    "Ⅳ-1",
    "Ⅳ-2",
    "Ⅶ-1"
   ],
   "response_summary_draft": "가용성·장애 대응·요청 처리 SLA 지표·산식·목표, 월간 이행실적·미달 개선",
   "page": "작성 후 기입"
  },
  {
   "no": 40,
   "req_id": "PSR-001",
   "req_name": "교육지원 요구사항",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": true,
   "primary_section": "Ⅴ-1",
   "other_sections": [],
   "response_summary_draft": "과업지시서 지정 5개 교육과정, 교재 당사 제공, 요청 시 교육",
   "page": "작성 후 기입"
  },
  {
   "no": 41,
   "req_id": "PSR-002",
   "req_name": "기술지원 요구사항",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": true,
   "primary_section": "Ⅴ-3",
   "other_sections": [
    "Ⅴ-1"
   ],
   "response_summary_draft": "증설·연계 기술지원, UPS·정전작업 셧다운·재기동 지원, 제조사 지원 연결",
   "page": "작성 후 기입"
  },
  {
   "no": 42,
   "req_id": "IMP-001",
   "req_name": "제안서에는 사업에 대한 이해를 바탕으로 제안사의 추진전략 및 세부 추진계획 등을 구체적이고 명확하게 제시하여야 한다.",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅱ-2",
   "other_sections": [
    "Ⅱ-1"
   ],
   "response_summary_draft": "Ⅱ-2 본문에서 이행 방법·주기·담당으로 대응 (Ⅲ-1)",
   "page": "작성 후 기입"
  },
  {
   "no": 43,
   "req_id": "IMP-002",
   "req_name": "본 사업의 안정적인 유지관리 및 운영을 위한 종합적인 방안을 제시하여야 하며, 사업목표 달성을 위해 추가적으로 필요한 사항이 …",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅶ-1",
   "other_sections": [
    "Ⅱ-2"
   ],
   "response_summary_draft": "Ⅶ-1 본문에서 이행 방법·주기·담당으로 대응 (Ⅲ-1)",
   "page": "작성 후 기입"
  },
  {
   "no": 44,
   "req_id": "IMP-003",
   "req_name": "사업 수행 과정에서 발생할 수 있는 위험요소를 식별하고, 위험관리 및 대응방안 등 체계적인 위험관리 계획을 제시하여야 한다.",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅳ-6",
   "other_sections": [],
   "response_summary_draft": "Ⅳ-6 본문에서 이행 방법·주기·담당으로 대응 (Ⅲ-1)",
   "page": "작성 후 기입"
  },
  {
   "no": 45,
   "req_id": "IMP-004",
   "req_name": "제안서는 제안요청서에서 요구하는 모든 사항이 기술되어야 하며, 향상된 내용으로 제안할 수 있음.",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "§-1",
   "other_sections": [
    "Ⅱ-2"
   ],
   "response_summary_draft": "형식요건·제출 체크리스트(D3)로 검증, 본문 서술 대상 아님",
   "page": "작성 후 기입"
  },
  {
   "no": 46,
   "req_id": "IMP-005",
   "req_name": "제안서에는 사업계획과 제안요청 제반사항에 대해 제안사의 추진전략, 추진체계, 추진계획 등이 구체적이고 명확하게 제시되어야 하며…",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅲ-1",
   "other_sections": [
    "Ⅱ-2",
    "Ⅲ-2"
   ],
   "response_summary_draft": "Ⅲ-1 본문에서 이행 방법·주기·담당으로 대응 (Ⅴ-1-나)",
   "page": "작성 후 기입"
  },
  {
   "no": 47,
   "req_id": "IMP-006",
   "req_name": "제안서에는 본 사업에 대한 이해 하에 전체적인 시스템 운용방안이 제시되어야 하며, 제안요청서에서 추구하는 목표를 달성하기 위해…",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅲ-1",
   "other_sections": [
    "Ⅱ-1",
    "Ⅶ-1"
   ],
   "response_summary_draft": "Ⅲ-1 본문에서 이행 방법·주기·담당으로 대응 (Ⅴ-1-나)",
   "page": "작성 후 기입"
  },
  {
   "no": 48,
   "req_id": "IMP-007",
   "req_name": "사업 전반에 대한 위험요소, 위험관리지표 등 발견 및 대응전략 등이 포함된 위험관리 계획을 제시하여야 함.",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅳ-6",
   "other_sections": [],
   "response_summary_draft": "Ⅳ-6 본문에서 이행 방법·주기·담당으로 대응 (Ⅴ-1-나)",
   "page": "작성 후 기입"
  },
  {
   "no": 49,
   "req_id": "IMP-008",
   "req_name": "※ 본 사업비에 포함되지 않는 사항 중 사업 수행에 필요한 추가 비용이 발생하는 경우에는 해당 내용과 비용을 제안서에 별도로 …",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅱ-2",
   "other_sections": [],
   "response_summary_draft": "Ⅱ-2 본문에서 이행 방법·주기·담당으로 대응 (Ⅲ-2-다-1) MAR-001)",
   "page": "작성 후 기입"
  },
  {
   "no": 50,
   "req_id": "IMP-009",
   "req_name": "계약상대자는 보안관리 책임자를 지정하고, 제안서에 해당 인력의 성명 및 직위 등을 기재하여야 함.(제안서에 기재)",
   "acceptance": "확인 필요",
   "acceptance_note": "보안관리 책임자 성명 기재(C-08)",
   "in_form20": false,
   "primary_section": "Ⅳ-5",
   "other_sections": [],
   "response_summary_draft": "Ⅳ-5 본문에서 이행 방법·주기·담당으로 대응 (Ⅲ-2-다-3) SER-001)",
   "page": "작성 후 기입"
  },
  {
   "no": 51,
   "req_id": "IMP-010",
   "req_name": "사업자는 사업 수행에 사용되는 문서, 인원, 장비 등에 대하여 물리적, 관리적, 기술적 보안대책 및 [별표3]의 ‘누출금지 대…",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅳ-5",
   "other_sections": [],
   "response_summary_draft": "Ⅳ-5 본문에서 이행 방법·주기·담당으로 대응 (붙임11 ②)",
   "page": "작성 후 기입"
  },
  {
   "no": 52,
   "req_id": "IMP-011",
   "req_name": "계약상대자는 원격지 개발에 따른 보안사고 등 위험 요인을 식별하여 이에 대한 대응방안을 제안하여야 한다.",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅳ-5",
   "other_sections": [
    "Ⅳ-6"
   ],
   "response_summary_draft": "Ⅳ-5 본문에서 이행 방법·주기·담당으로 대응 (Ⅳ-4-다)",
   "page": "작성 후 기입"
  },
  {
   "no": 53,
   "req_id": "IMP-012",
   "req_name": "계약상대자는 작업장소 상호협의 시 제안요청서 내 명시된 보안요구사항을 준수한 작업장소를 제시할 수 있으며, 발주기관에서는 제시…",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅳ-5",
   "other_sections": [],
   "response_summary_draft": "Ⅳ-5 본문에서 이행 방법·주기·담당으로 대응 (Ⅳ-4-다)",
   "page": "작성 후 기입"
  },
  {
   "no": 54,
   "req_id": "IMP-013",
   "req_name": "유지관리 대상 장비 중 발주기관의 이전사유가 발생한 경우 이전·설치 방안을 제시하고 이전에 필요한 기술지원을 수행하여야 함",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅲ-2",
   "other_sections": [],
   "response_summary_draft": "Ⅲ-2 본문에서 이행 방법·주기·담당으로 대응 (Ⅲ-2-다-1) MAR-002)",
   "page": "작성 후 기입"
  },
  {
   "no": 55,
   "req_id": "IMP-014",
   "req_name": "기존 자원관리 문서의 양식 및 관리방법을 개선하고, 자원관리 시스템 등을 활용한 효율적인 자원관리 방안을 제시하여야 함",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅲ-6",
   "other_sections": [],
   "response_summary_draft": "Ⅲ-6 본문에서 이행 방법·주기·담당으로 대응 (Ⅲ-2-다-1) MAR-006)",
   "page": "작성 후 기입"
  },
  {
   "no": 56,
   "req_id": "IMP-015",
   "req_name": "각 분야별 제안사 또는 협력사 수행 등 세부적으로 명시",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅲ-2",
   "other_sections": [],
   "response_summary_draft": "Ⅲ-2 본문에서 이행 방법·주기·담당으로 대응 (붙임3 Ⅲ-2)",
   "page": "작성 후 기입"
  },
  {
   "no": 57,
   "req_id": "IMP-016",
   "req_name": "책임범위 및 유형별 책임(배상)에 대한 방안 제시 (제안사 및 협력사를 구분하여 기술)",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅴ-2",
   "other_sections": [
    "Ⅴ-3"
   ],
   "response_summary_draft": "Ⅴ-2 본문에서 이행 방법·주기·담당으로 대응 (붙임3 Ⅴ-2)",
   "page": "작성 후 기입"
  },
  {
   "no": 58,
   "req_id": "IMP-017",
   "req_name": "하도급 여부를 결정하고 [별지서식 14] ‘소프트웨어사업 하도급 계획서(계약체결 시)’를 제출하여야 함.",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅳ-7",
   "other_sections": [
    "Ⅳ-3"
   ],
   "response_summary_draft": "Ⅳ-7 본문에서 이행 방법·주기·담당으로 대응 (Ⅲ-2-다-7) PMR-002)",
   "page": "작성 후 기입"
  },
  {
   "no": 59,
   "req_id": "IMP-018",
   "req_name": "제안사는 [별지서식 22] ‘정량적 평가지표 자가진단표’을 작성 제출할 것",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "§-1",
   "other_sections": [],
   "response_summary_draft": "형식요건·제출 체크리스트(D3)로 검증, 본문 서술 대상 아님",
   "page": "작성 후 기입"
  },
  {
   "no": 60,
   "req_id": "IMP-019",
   "req_name": "참여인력(제안서 인력)은 입찰 공고일 현재 제안사 구성원의 자사인력으로 구성하여야 한다. 제안업체 소속 외의 인력은 하도급으로…",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "§-1",
   "other_sections": [
    "Ⅳ-3"
   ],
   "response_summary_draft": "형식요건·제출 체크리스트(D3)로 검증, 본문 서술 대상 아님",
   "page": "작성 후 기입"
  },
  {
   "no": 61,
   "req_id": "IMP-020",
   "req_name": "발주기관은 제안내용에 대한 확인․검증이 필요한 경우 제안사에 입증 자료를 요구할 수 있으며, 입증 자료를 제출하지 못할 경우 …",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "§-1",
   "other_sections": [],
   "response_summary_draft": "형식요건·제출 체크리스트(D3)로 검증, 본문 서술 대상 아님",
   "page": "작성 후 기입"
  },
  {
   "no": 62,
   "req_id": "IMP-021",
   "req_name": "제안서의 작성은 “[붙임 2] 제안서 목차” 및 “[붙임 3] 제안서 작성지침”을 가급적 준수하여 작성하여야 하며, “[붙임 …",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "§-1",
   "other_sections": [],
   "response_summary_draft": "형식요건·제출 체크리스트(D3)로 검증, 본문 서술 대상 아님",
   "page": "작성 후 기입"
  },
  {
   "no": 63,
   "req_id": "IMP-022",
   "req_name": "※ 제안서의 목차와 “[별지서식 20] 제안요구사항 수용 조견표” 작성하여 첨부",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "§-1",
   "other_sections": [],
   "response_summary_draft": "형식요건·제출 체크리스트(D3)로 검증, 본문 서술 대상 아님",
   "page": "작성 후 기입"
  },
  {
   "no": 64,
   "req_id": "IMP-023",
   "req_name": "제안서 본문 내용은 200페이지(100장) 이내로 작성",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "§-1",
   "other_sections": [],
   "response_summary_draft": "형식요건·제출 체크리스트(D3)로 검증, 본문 서술 대상 아님",
   "page": "작성 후 기입"
  },
  {
   "no": 65,
   "req_id": "IMP-024",
   "req_name": "양면 및 단색으로 인쇄 (단, 목표시스템 개념도(구성도)는 칼라 인쇄 가능)",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "§-1",
   "other_sections": [],
   "response_summary_draft": "형식요건·제출 체크리스트(D3)로 검증, 본문 서술 대상 아님",
   "page": "작성 후 기입"
  },
  {
   "no": 66,
   "req_id": "IMP-025",
   "req_name": "‘평가용 제안서’는 업체명, 로고 등 제안사를 표시하는 일체의 정보가 포함되지 않도록 유의하여 작성(평가용 제안서 PDF본 포…",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "§-1",
   "other_sections": [],
   "response_summary_draft": "형식요건·제출 체크리스트(D3)로 검증, 본문 서술 대상 아님",
   "page": "작성 후 기입"
  },
  {
   "no": 67,
   "req_id": "IMP-026",
   "req_name": "제안서는 A4종 방향 작성을 원칙으로 하되, 부득이한 경우 A4횡 또는 기타 용지를 일부 사용할 수 있다.",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "§-1",
   "other_sections": [],
   "response_summary_draft": "형식요건·제출 체크리스트(D3)로 검증, 본문 서술 대상 아님",
   "page": "작성 후 기입"
  },
  {
   "no": 68,
   "req_id": "IMP-027",
   "req_name": "제안서의 각 페이지는 쉽게 참조할 수 있도록 페이지 하단 중앙에 일련 번호를 붙이되, 각 장별로 번호를 부여한다.",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "§-1",
   "other_sections": [],
   "response_summary_draft": "형식요건·제출 체크리스트(D3)로 검증, 본문 서술 대상 아님",
   "page": "작성 후 기입"
  },
  {
   "no": 69,
   "req_id": "IMP-028",
   "req_name": "제안서는 한글 작성이 원칙이며, 사용된 영문약어는 약어표를 제공하여야 한다.",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "§-1",
   "other_sections": [],
   "response_summary_draft": "형식요건·제출 체크리스트(D3)로 검증, 본문 서술 대상 아님",
   "page": "작성 후 기입"
  },
  {
   "no": 70,
   "req_id": "IMP-029",
   "req_name": "제안서의 요약서의 제출이 필요한 경우 70페이지 이내로 작성하되, 흑백으로 인쇄하여야 하며, 표지는 ‘[별지서식 18] 평가용…",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "§-1",
   "other_sections": [],
   "response_summary_draft": "형식요건·제출 체크리스트(D3)로 검증, 본문 서술 대상 아님",
   "page": "작성 후 기입"
  },
  {
   "no": 71,
   "req_id": "IMP-030",
   "req_name": "※ “사용 가능하다”, “할 수 있다”, “고려하고 있다” 등과 같이 모호한 표현은 제안서 평가 시 불가능한 것으로 간주하며,…",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "§-1",
   "other_sections": [],
   "response_summary_draft": "형식요건·제출 체크리스트(D3)로 검증, 본문 서술 대상 아님",
   "page": "작성 후 기입"
  },
  {
   "no": 72,
   "req_id": "IMP-031",
   "req_name": "각종 증거서류의 표지에는 원본과 사본의 구분을 표시하여야 하며, 사본일 경우 원본대조필 인을 날인하여야 하고 원본과 사본의 내…",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "§-1",
   "other_sections": [],
   "response_summary_draft": "형식요건·제출 체크리스트(D3)로 검증, 본문 서술 대상 아님",
   "page": "작성 후 기입"
  },
  {
   "no": 73,
   "req_id": "IMP-032",
   "req_name": "제안서는 제본하지 않고 A4 용지 3hole 바인더 사용 권고.",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "§-1",
   "other_sections": [],
   "response_summary_draft": "형식요건·제출 체크리스트(D3)로 검증, 본문 서술 대상 아님",
   "page": "작성 후 기입"
  },
  {
   "no": 74,
   "req_id": "IMP-033",
   "req_name": "※ PDF파일은 ‘행정기관 및 공공기관의 정보시스템 구축운영 지침’ 제31조(제안서 사전배포)에 의거 심사위원들의 심층 검토를…",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "§-1",
   "other_sections": [],
   "response_summary_draft": "형식요건·제출 체크리스트(D3)로 검증, 본문 서술 대상 아님",
   "page": "작성 후 기입"
  },
  {
   "no": 75,
   "req_id": "IMP-034",
   "req_name": "원본을 제외한 평가(위원)용 제안서는 업체명, 로고, 대표자 성명 등 제안사를 표시하는 일체의 정보가 포함되지 않도록 유의하여…",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "§-1",
   "other_sections": [],
   "response_summary_draft": "형식요건·제출 체크리스트(D3)로 검증, 본문 서술 대상 아님",
   "page": "작성 후 기입"
  },
  {
   "no": 76,
   "req_id": "IMP-035",
   "req_name": "평가위원 평가용 제안서는 “회사명”, “대표자” 등 회사를 식별할 수 있는 사항은 OOO처리한다.(단, 제안서 원본은 모두 표…",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅰ-1",
   "other_sections": [],
   "response_summary_draft": "Ⅰ-1 본문에서 이행 방법·주기·담당으로 대응 (별지서식 1 주)",
   "page": "작성 후 기입"
  },
  {
   "no": 77,
   "req_id": "IMP-036",
   "req_name": "평가위원 평가용 제안서에는 ‘소속’을 ‘제안사’, ‘하도급사A’, ‘하도급사B’등으로 표기한다.",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅳ-4",
   "other_sections": [
    "Ⅳ-3"
   ],
   "response_summary_draft": "Ⅳ-4 본문에서 이행 방법·주기·담당으로 대응 (별지서식 7 주)6)",
   "page": "작성 후 기입"
  },
  {
   "no": 78,
   "req_id": "IMP-037",
   "req_name": "제안 설명(발표)은 제안사(주사업자)의 사업총괄책임자(PM)가 직접 발표하며, 발표자가 사업총괄책임자(PM)와 다른 경우 제안…",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "§-1",
   "other_sections": [],
   "response_summary_draft": "형식요건·제출 체크리스트(D3)로 검증, 본문 서술 대상 아님",
   "page": "작성 후 기입"
  },
  {
   "no": 79,
   "req_id": "IMP-038",
   "req_name": "※ 사업총괄책임자(PM)는 본인 확인을 위하여 제안설명회 당일 재직증명서, 신분증 지참 ※ 업체별 참여자 수는 3인 이내로 하…",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "§-1",
   "other_sections": [],
   "response_summary_draft": "형식요건·제출 체크리스트(D3)로 검증, 본문 서술 대상 아님",
   "page": "작성 후 기입"
  },
  {
   "no": 80,
   "req_id": "IMP-039",
   "req_name": "설명(발표) 내용이 제안서와 상이한 사항이 있는 경우 이를 별도로 명기하고 그 사유를 명확하게 설명하여야 함",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "§-1",
   "other_sections": [],
   "response_summary_draft": "형식요건·제출 체크리스트(D3)로 검증, 본문 서술 대상 아님",
   "page": "작성 후 기입"
  },
  {
   "no": 81,
   "req_id": "IMP-040",
   "req_name": "제안서는 공문을 첨부하고 가격입찰서는 봉인하여 제출하여야 하며, 대표자의 인감이 날인되어 있어야 함(날인이 없는 경우 제안으로…",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "§-1",
   "other_sections": [],
   "response_summary_draft": "형식요건·제출 체크리스트(D3)로 검증, 본문 서술 대상 아님",
   "page": "작성 후 기입"
  },
  {
   "no": 82,
   "req_id": "IMP-041",
   "req_name": "※ 제출 전 나라장터 가격 투찰 필수",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "§-1",
   "other_sections": [],
   "response_summary_draft": "형식요건·제출 체크리스트(D3)로 검증, 본문 서술 대상 아님",
   "page": "작성 후 기입"
  },
  {
   "no": 83,
   "req_id": "IMP-042",
   "req_name": "사업수행계획서를 계약후 14일 이내에 \"발주기관\"에게 제출하고 승인을 받아야 한다. (유지관리 사업범위, 용역공정예정표, 사업…",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅳ-1",
   "other_sections": [],
   "response_summary_draft": "Ⅳ-1 본문에서 이행 방법·주기·담당으로 대응 (과업지시서 제5조①)",
   "page": "작성 후 기입"
  },
  {
   "no": 84,
   "req_id": "IMP-043",
   "req_name": "사업수행계획서 제출시 제출서류 - 보안서약서(대표자, 사업 참여자)(하도급사 동일 적용) 각 1부, 개인정보처리 업무위탁 계약…",
   "acceptance": "확인 필요",
   "acceptance_note": "Tibero·JEUS/WebTob 기술지원확약서 발급 가능 여부",
   "in_form20": false,
   "primary_section": "Ⅳ-7",
   "other_sections": [
    "Ⅳ-1",
    "Ⅴ-1"
   ],
   "response_summary_draft": "Ⅳ-7 본문에서 이행 방법·주기·담당으로 대응 (과업지시서 제5조②)",
   "page": "작성 후 기입"
  },
  {
   "no": 85,
   "req_id": "IMP-044",
   "req_name": "하도급을 통해 유지관리를 이행하고자 하는 경우, ‘소프트웨어사업 하도급 계약승인 신청서’ ‘하도급 적정성 판단 자기 평가표’와…",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅳ-7",
   "other_sections": [
    "Ⅳ-3"
   ],
   "response_summary_draft": "Ⅳ-7 본문에서 이행 방법·주기·담당으로 대응 (과업지시서 제6조②)",
   "page": "작성 후 기입"
  },
  {
   "no": 86,
   "req_id": "IMP-045",
   "req_name": "계약서는 ‘소프트웨어사업 표준하도급계약서(상용SW유지관리 분야)’ 서식을 활용한다.",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅳ-7",
   "other_sections": [],
   "response_summary_draft": "Ⅳ-7 본문에서 이행 방법·주기·담당으로 대응 (과업지시서 제6조③)",
   "page": "작성 후 기입"
  },
  {
   "no": 87,
   "req_id": "IMP-046",
   "req_name": "재하도급 및 전체 하도급은 불허한다.",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅳ-7",
   "other_sections": [
    "Ⅳ-3"
   ],
   "response_summary_draft": "Ⅳ-7 본문에서 이행 방법·주기·담당으로 대응 (과업지시서 제6조④(두 번째 ④))",
   "page": "작성 후 기입"
  },
  {
   "no": 88,
   "req_id": "IMP-047",
   "req_name": "하도급 사전승인이 완료 된 건에 대하여 「소프트웨어사업 하도급계약 준수실태 보고서(사업 대금 지급 증명자료 포함)」를 “발주기…",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅳ-7",
   "other_sections": [],
   "response_summary_draft": "Ⅳ-7 본문에서 이행 방법·주기·담당으로 대응 (과업지시서 제7조)",
   "page": "작성 후 기입"
  },
  {
   "no": 89,
   "req_id": "IMP-048",
   "req_name": "계약체결 후 \"계약상대자\"는 총괄사업책임자(PM) 및 부문별 사업관리 책임자를 임명하여 책임‧수행토록 하여야 하며 투입인력 요…",
   "acceptance": "확인 필요",
   "acceptance_note": "Dell 서버 담당 제조사 자격증",
   "in_form20": false,
   "primary_section": "Ⅳ-4",
   "other_sections": [
    "Ⅳ-3"
   ],
   "response_summary_draft": "Ⅳ-4 본문에서 이행 방법·주기·담당으로 대응 (과업지시서 제9조①)",
   "page": "작성 후 기입"
  },
  {
   "no": 90,
   "req_id": "IMP-049",
   "req_name": "\"계약상대자\"는 수행기간 중 참여인력을 임의교체할 수 없으며, 유지관리요원을 교체하고자 하는 경우 \"발주기관\"에게 인력사항이 …",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅳ-4",
   "other_sections": [
    "Ⅳ-3"
   ],
   "response_summary_draft": "Ⅳ-4 본문에서 이행 방법·주기·담당으로 대응 (과업지시서 제9조②)",
   "page": "작성 후 기입"
  },
  {
   "no": 91,
   "req_id": "IMP-050",
   "req_name": "\"발주기관\"는 유지관리 수행에 부적합하다고 판단되는 유지관리요원에 대해서는 교체요청을 할 수 있으며, \"계약상대자\"는 특별한 …",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅳ-4",
   "other_sections": [
    "Ⅳ-3"
   ],
   "response_summary_draft": "Ⅳ-4 본문에서 이행 방법·주기·담당으로 대응 (과업지시서 제9조③)",
   "page": "작성 후 기입"
  },
  {
   "no": 92,
   "req_id": "IMP-051",
   "req_name": "유지관리체제는 24시간 시스템에 장애가 없는 상태로 유지되도록 하여야 하며, 비상연락망체계의 24시간 가동으로 상시 복구체제를…",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅲ-4",
   "other_sections": [
    "Ⅳ-3"
   ],
   "response_summary_draft": "Ⅲ-4 본문에서 이행 방법·주기·담당으로 대응 (과업지시서 제10조①)",
   "page": "작성 후 기입"
  },
  {
   "no": 93,
   "req_id": "IMP-052",
   "req_name": "\"계약상대자\"는 비상연락체계를 작성하여 계약일로부터 14일 이내에 제출하여 \"발주기관\"의 승인을 받아야 하며, 비상연락체계에 …",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅳ-3",
   "other_sections": [],
   "response_summary_draft": "Ⅳ-3 본문에서 이행 방법·주기·담당으로 대응 (과업지시서 제10조③)",
   "page": "작성 후 기입"
  },
  {
   "no": 94,
   "req_id": "IMP-053",
   "req_name": "정기점검은 예방점검과 시스템의 정상 작동여부를 점검한다. 정기점검은 해당월 3주차까지 완료하여야 한다.",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅲ-3",
   "other_sections": [],
   "response_summary_draft": "Ⅲ-3 본문에서 이행 방법·주기·담당으로 대응 (과업지시서 제11조1)",
   "page": "작성 후 기입"
  },
  {
   "no": 95,
   "req_id": "IMP-054",
   "req_name": "점검 완료 후 \"발주기관\"에게 점검결과를 제출하여야 하며, 점검결과 시스템 상에 문제점이 발견된 경우 즉시 시정 조치하고, 그…",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅲ-3",
   "other_sections": [],
   "response_summary_draft": "Ⅲ-3 본문에서 이행 방법·주기·담당으로 대응 (과업지시서 제11조2)",
   "page": "작성 후 기입"
  },
  {
   "no": 96,
   "req_id": "IMP-055",
   "req_name": "연 1회 이상 \"발주기관\"과 \"사업자\"가 협의하여 주요 시스템을 선정하고 성능 진단을 실시하여 성능 개선을 실시한다.",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅲ-2",
   "other_sections": [
    "Ⅲ-5"
   ],
   "response_summary_draft": "Ⅲ-2 본문에서 이행 방법·주기·담당으로 대응 (과업지시서 제11조4)",
   "page": "작성 후 기입"
  },
  {
   "no": 97,
   "req_id": "IMP-056",
   "req_name": "\"발주기관\"의 현장에 방문하여 시스템의 예방정비점검과 장애조치 등 지원시 작업보고서 또는 작업일지를 작성 \"발주기관\"에게 제출…",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅳ-2",
   "other_sections": [
    "Ⅳ-1"
   ],
   "response_summary_draft": "Ⅳ-2 본문에서 이행 방법·주기·담당으로 대응 (과업지시서 제12조①)",
   "page": "작성 후 기입"
  },
  {
   "no": 98,
   "req_id": "IMP-057",
   "req_name": "정기점검 및 장애 조치사항 등 지원한 작업보고서를 월 1회 제출하여야 하며, 미처리 사항의 내역도 포함하여 제출하여야 한다.",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅳ-2",
   "other_sections": [
    "Ⅳ-1"
   ],
   "response_summary_draft": "Ⅳ-2 본문에서 이행 방법·주기·담당으로 대응 (과업지시서 제12조②)",
   "page": "작성 후 기입"
  },
  {
   "no": 99,
   "req_id": "IMP-058",
   "req_name": "일련의 점검사항 및 장애조치 사항 등 작업사항에 대하여 월별 보고서를 작성하여 현장에 방문 “발주기관”에게 보고하여야 한다.",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅳ-2",
   "other_sections": [
    "Ⅳ-1"
   ],
   "response_summary_draft": "Ⅳ-2 본문에서 이행 방법·주기·담당으로 대응 (과업지시서 제12조③)",
   "page": "작성 후 기입"
  },
  {
   "no": 100,
   "req_id": "IMP-059",
   "req_name": "\"발주기관\"의 사정에 의하여 시스템의 이전 설치가 필요하여 \"발주기관\"이 필요한 기술지원을 요청할 경우 \"계약상대자\"는 프로그…",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅴ-1",
   "other_sections": [],
   "response_summary_draft": "Ⅴ-1 본문에서 이행 방법·주기·담당으로 대응 (과업지시서 제13조③)",
   "page": "작성 후 기입"
  },
  {
   "no": 101,
   "req_id": "IMP-060",
   "req_name": "원인이 불명확한 장애 발생시 \"계약상대자\"는 원인규명을 철저히 하고 이에 따른 대책을 수립하여 \"발주기관\"에게 제출하여야 한다…",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅲ-3",
   "other_sections": [],
   "response_summary_draft": "Ⅲ-3 본문에서 이행 방법·주기·담당으로 대응 (과업지시서 제13조④)",
   "page": "작성 후 기입"
  },
  {
   "no": 102,
   "req_id": "IMP-061",
   "req_name": "제품의 버그 및 기능 보완된 Patch 프로그램이 개발된 경우 \"계약상대자\"는 \"발주기관\"과 협의하여 이를 시스템에 무상 설치…",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅲ-2",
   "other_sections": [],
   "response_summary_draft": "Ⅲ-2 본문에서 이행 방법·주기·담당으로 대응 (과업지시서 제14조)",
   "page": "작성 후 기입"
  },
  {
   "no": 103,
   "req_id": "IMP-062",
   "req_name": "교육과정은 아래의 과정을 포함하여야 한다. 정규교육이 아닌 경우 “발주기관”내에서 교육이 이루어져야 한다. - 서버 운영 및 …",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅴ-1",
   "other_sections": [],
   "response_summary_draft": "Ⅴ-1 본문에서 이행 방법·주기·담당으로 대응 (과업지시서 제15조)",
   "page": "작성 후 기입"
  },
  {
   "no": 104,
   "req_id": "IMP-063",
   "req_name": "장애복구시간이 4시간을 초과하거나 같은 종류의 장애가 월 2회 이상 발생하는 경우 해당 장애의 원인규명을 철저히 하고 이에 따…",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅲ-3",
   "other_sections": [
    "Ⅲ-4"
   ],
   "response_summary_draft": "Ⅲ-3 본문에서 이행 방법·주기·담당으로 대응 (과업지시서 제16조)",
   "page": "작성 후 기입"
  },
  {
   "no": 105,
   "req_id": "IMP-064",
   "req_name": "장애발생 통보 후 2시간 이내에 현장에 도착하여야 한다. 장애복구는 장애발생 통보 시각으로부터 6시간 이내에 완료하여야 하며,…",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅲ-3",
   "other_sections": [
    "Ⅲ-4"
   ],
   "response_summary_draft": "Ⅲ-3 본문에서 이행 방법·주기·담당으로 대응 (과업지시서 제17조①)",
   "page": "작성 후 기입"
  },
  {
   "no": 106,
   "req_id": "IMP-065",
   "req_name": "장애발생 시 완전한 복구에 장시간이 소요되어 \"발주기관\"의 업무에 지장이 초래될 것으로 판단되는 경우, \"계약상대자\"는 \"발주…",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅲ-4",
   "other_sections": [],
   "response_summary_draft": "Ⅲ-4 본문에서 이행 방법·주기·담당으로 대응 (과업지시서 제17조②)",
   "page": "작성 후 기입"
  },
  {
   "no": 107,
   "req_id": "IMP-066",
   "req_name": "장애복구 조치시간은 장애발생 통보를 받은 시각부터 장애복구 완료 시각까지로 산정한다. 장애복구 완료 후 24시간 이내에 동일 …",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅲ-5",
   "other_sections": [
    "Ⅲ-4"
   ],
   "response_summary_draft": "Ⅲ-5 본문에서 이행 방법·주기·담당으로 대응 (과업지시서 제18조)",
   "page": "작성 후 기입"
  },
  {
   "no": 108,
   "req_id": "IMP-067",
   "req_name": "\"계약상대자\"는 용역이 종료된 경우 관련된 산출물 및 습득한 정보 등을 모두 폐기하여야 하고, 그 조치한 결과를 용역이 종료된…",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅳ-5",
   "other_sections": [
    "Ⅳ-8"
   ],
   "response_summary_draft": "Ⅳ-5 본문에서 이행 방법·주기·담당으로 대응 (과업지시서 제25조⑤)",
   "page": "작성 후 기입"
  },
  {
   "no": 109,
   "req_id": "IMP-068",
   "req_name": "\"계약상대자\"는 전산실 출입시 \"발주기관\"이 요구하는 인원·장비·자료 등의 보안사항을 충실히 이행하여야 한다. \"발주기관\"은 …",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅳ-5",
   "other_sections": [],
   "response_summary_draft": "Ⅳ-5 본문에서 이행 방법·주기·담당으로 대응 (과업지시서 제25조①②)",
   "page": "작성 후 기입"
  },
  {
   "no": 110,
   "req_id": "IMP-069",
   "req_name": "계약이 해제 또는 해지되는 경우 \"계약상대자\"는 운영자료, 시스템 관련 자료, 계정 및 권한 정보, 매뉴얼 등 업무 수행에 필…",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅳ-8",
   "other_sections": [],
   "response_summary_draft": "Ⅳ-8 본문에서 이행 방법·주기·담당으로 대응 (과업지시서 제27조④)",
   "page": "작성 후 기입"
  },
  {
   "no": 111,
   "req_id": "IMP-070",
   "req_name": "\"계약상대자\"는 과업 수행 시 「중대재해 처벌 등에 관한 법률」 제4조에 따른 사업주와 경영책임자등의 안전 및 보건 확보 의무…",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅳ-6",
   "other_sections": [],
   "response_summary_draft": "Ⅳ-6 본문에서 이행 방법·주기·담당으로 대응 (과업지시서 제29조①)",
   "page": "작성 후 기입"
  },
  {
   "no": 112,
   "req_id": "IMP-071",
   "req_name": "\"계약상대자\"가 과실이 없음을 주장할 경우 이에 대한 책임입증 비용은 \"계약상대자\"가 부담한다.",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅴ-2",
   "other_sections": [
    "Ⅴ-3"
   ],
   "response_summary_draft": "Ⅴ-2 본문에서 이행 방법·주기·담당으로 대응 (과업지시서 제23조②)",
   "page": "작성 후 기입"
  },
  {
   "no": 113,
   "req_id": "IMP-072",
   "req_name": "용역업체가 하도급 계약을 체결할 경우 원래 사업계약 수준의 비밀유지 조항을 포함해야 한다.",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅳ-5",
   "other_sections": [],
   "response_summary_draft": "Ⅳ-5 본문에서 이행 방법·주기·담당으로 대응 (붙임10 1-가)",
   "page": "작성 후 기입"
  },
  {
   "no": 114,
   "req_id": "IMP-073",
   "req_name": "용역사업에 투입되는 자료·장비 등에 대해 대외보안이 필요할 경우 사업수행계약서와 별도로 비밀유지계약서(비밀정보의 범위, 보안 …",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅳ-5",
   "other_sections": [],
   "response_summary_draft": "Ⅳ-5 본문에서 이행 방법·주기·담당으로 대응 (붙임10 1-나)",
   "page": "작성 후 기입"
  },
  {
   "no": 115,
   "req_id": "IMP-074",
   "req_name": "용역사업 참여인원에 대한 신원확인을 실시하고 발주기관에 증빙자료를 제출해야 한다.",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅳ-5",
   "other_sections": [],
   "response_summary_draft": "Ⅳ-5 본문에서 이행 방법·주기·담당으로 대응 (붙임10 2-1-가)",
   "page": "작성 후 기입"
  },
  {
   "no": 116,
   "req_id": "IMP-075",
   "req_name": "용역업체 대표자 및 참여인원 각자의 친필 서명이 들어 있는 보안서약서를 발주기관에 제출해야 한다.",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅳ-5",
   "other_sections": [],
   "response_summary_draft": "Ⅳ-5 본문에서 이행 방법·주기·담당으로 대응 (붙임10 2-1-나)",
   "page": "작성 후 기입"
  },
  {
   "no": 117,
   "req_id": "IMP-076",
   "req_name": "용역사업 참여직원은 용역업체 임의로 교체할 수 없으며, 신상변동(해외여행 포함)사항 발생 시 발주기관에 즉시 보고하고 승인을 …",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅳ-5",
   "other_sections": [
    "Ⅳ-3"
   ],
   "response_summary_draft": "Ⅳ-5 본문에서 이행 방법·주기·담당으로 대응 (붙임10 2-1-다)",
   "page": "작성 후 기입"
  },
  {
   "no": 118,
   "req_id": "IMP-077",
   "req_name": "용역사업 수행을 위해 외부 사무실을 사용할 경우 CCTV, 시건장치 등 비인가자 출입통제 대책을 마련해야 한다.",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅳ-5",
   "other_sections": [],
   "response_summary_draft": "Ⅳ-5 본문에서 이행 방법·주기·담당으로 대응 (붙임10 2-2-가)",
   "page": "작성 후 기입"
  },
  {
   "no": 119,
   "req_id": "IMP-078",
   "req_name": "PC, 휴대용 저장매체 등을 반입 및 반출 시 발주기관의 승인을 받아야 하며, 해당 장비에 유료 최신 백신을 설치하고 악성코드…",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅳ-5",
   "other_sections": [],
   "response_summary_draft": "Ⅳ-5 본문에서 이행 방법·주기·담당으로 대응 (붙임10 2-2-나)",
   "page": "작성 후 기입"
  },
  {
   "no": 120,
   "req_id": "IMP-079",
   "req_name": "용역사업 관련 자료를 보관한 PC로 인터넷에 접속하면 안 된다.",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅳ-5",
   "other_sections": [],
   "response_summary_draft": "Ⅳ-5 본문에서 이행 방법·주기·담당으로 대응 (붙임10 2-2-라)",
   "page": "작성 후 기입"
  },
  {
   "no": 121,
   "req_id": "IMP-080",
   "req_name": "USB메모리 등 휴대용 저장매체는 사용을 금지하되 불가피한 경우 발주기관의 승인 후 사용할 수 있다.",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅳ-5",
   "other_sections": [],
   "response_summary_draft": "Ⅳ-5 본문에서 이행 방법·주기·담당으로 대응 (붙임10 2-2-마)",
   "page": "작성 후 기입"
  },
  {
   "no": 122,
   "req_id": "IMP-081",
   "req_name": "용역업체 PC 및 휴대용 저장매체에 정보시스템 접속정보(ID,비밀번호)를 저장하면 안 된다.",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅳ-5",
   "other_sections": [],
   "response_summary_draft": "Ⅳ-5 본문에서 이행 방법·주기·담당으로 대응 (붙임10 2-2-바)",
   "page": "작성 후 기입"
  },
  {
   "no": 123,
   "req_id": "IMP-082",
   "req_name": "용역업체 직원의 개인 휴대폰은 발주기관의 통제 하에 카메라 및 충전포트에 보안스티커를 부착해야 한다.",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅳ-5",
   "other_sections": [],
   "response_summary_draft": "Ⅳ-5 본문에서 이행 방법·주기·담당으로 대응 (붙임10 2-2-사)",
   "page": "작성 후 기입"
  },
  {
   "no": 124,
   "req_id": "IMP-083",
   "req_name": "용역업체가 사용하는 노트북PC, 휴대용 저장매체 등은 퇴근·휴가 시와 같이 일정기간 사용하지 않을 경우 분실 방지를 위해 시건…",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅳ-5",
   "other_sections": [],
   "response_summary_draft": "Ⅳ-5 본문에서 이행 방법·주기·담당으로 대응 (붙임10 2-2-아)",
   "page": "작성 후 기입"
  },
  {
   "no": 125,
   "req_id": "IMP-084",
   "req_name": "용역업체 사용 통신망은 서울시 행정통신망(내부망)과 분리하여 구성해야 한다. 단, 업무상 필요한 경우 발주기관의 승인 후 해당…",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅳ-5",
   "other_sections": [],
   "response_summary_draft": "Ⅳ-5 본문에서 이행 방법·주기·담당으로 대응 (붙임10 2-3-가)",
   "page": "작성 후 기입"
  },
  {
   "no": 126,
   "req_id": "IMP-085",
   "req_name": "용역사업 참여인원의 사용자 계정(ID)은 하나의 그룹으로 등록해야 한다.",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅳ-5",
   "other_sections": [],
   "response_summary_draft": "Ⅳ-5 본문에서 이행 방법·주기·담당으로 대응 (붙임10 2-3-나)",
   "page": "작성 후 기입"
  },
  {
   "no": 127,
   "req_id": "IMP-086",
   "req_name": "계정별 정보시스템 접근권한을 차등 부여하되 내부문서 접근은 금지한다.",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅳ-5",
   "other_sections": [],
   "response_summary_draft": "Ⅳ-5 본문에서 이행 방법·주기·담당으로 대응 (붙임10 2-3-다)",
   "page": "작성 후 기입"
  },
  {
   "no": 128,
   "req_id": "IMP-087",
   "req_name": "용역업체 직원이 ‘root’ 계정 등 정보시스템에 중대한 영향을 끼칠 수 있는 계정에 대한 단독 접근은 불허하며, 필요할 경우…",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅳ-5",
   "other_sections": [],
   "response_summary_draft": "Ⅳ-5 본문에서 이행 방법·주기·담당으로 대응 (붙임10 2-3-라)",
   "page": "작성 후 기입"
  },
  {
   "no": 129,
   "req_id": "IMP-088",
   "req_name": "계정별 부여된 접근권한은 불필요 시 곧바로 권한을 해지하거나 계정을 폐기해야 한다.",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅳ-5",
   "other_sections": [],
   "response_summary_draft": "Ⅳ-5 본문에서 이행 방법·주기·담당으로 대응 (붙임10 2-3-마)",
   "page": "작성 후 기입"
  },
  {
   "no": 130,
   "req_id": "IMP-089",
   "req_name": "용역업체 PM은 사업 참여인원이 접근한 서버 및 네트워크 장비에 대한 로깅 기록을 매일 확인하고 이상 유무를 발주기관에 보고해…",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅳ-5",
   "other_sections": [
    "Ⅳ-1"
   ],
   "response_summary_draft": "Ⅳ-5 본문에서 이행 방법·주기·담당으로 대응 (붙임10 2-3-사)",
   "page": "작성 후 기입"
  },
  {
   "no": 131,
   "req_id": "IMP-090",
   "req_name": "용역업체에서 사용하는 PC는 인터넷 연결을 금지하되, 사업수행을 위해 부득이한 경우 필요한 보안조치를 시행하고 발주기관의 승인…",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅳ-5",
   "other_sections": [],
   "response_summary_draft": "Ⅳ-5 본문에서 이행 방법·주기·담당으로 대응 (붙임10 2-3-아)",
   "page": "작성 후 기입"
  },
  {
   "no": 132,
   "req_id": "IMP-091",
   "req_name": "발주기관 내부에서 비인가 무선 AP(무선공유기, 스마트폰 핫스팟 등) 설정을 금지하며, 시스템 개발PC와 연결은 금지한다.",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅳ-5",
   "other_sections": [],
   "response_summary_draft": "Ⅳ-5 본문에서 이행 방법·주기·담당으로 대응 (붙임10 2-3-자)",
   "page": "작성 후 기입"
  },
  {
   "no": 133,
   "req_id": "IMP-092",
   "req_name": "발주기관에 휴대용 무선 모뎀(WiFi, LTE 등)을 반입하면 안 된다.",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅳ-5",
   "other_sections": [],
   "response_summary_draft": "Ⅳ-5 본문에서 이행 방법·주기·담당으로 대응 (붙임10 2-3-차)",
   "page": "작성 후 기입"
  },
  {
   "no": 134,
   "req_id": "IMP-093",
   "req_name": "발주기관에 노트북PC 반입 시 무선통신기능 사용불가 조치(Driver 삭제 등)를 시행해야 한다.",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅳ-5",
   "other_sections": [],
   "response_summary_draft": "Ⅳ-5 본문에서 이행 방법·주기·담당으로 대응 (붙임10 2-3-카)",
   "page": "작성 후 기입"
  },
  {
   "no": 135,
   "req_id": "IMP-094",
   "req_name": "발주기관 외부에서 내부에 있는 개발 PC 및 정보시스템에 원격 접속은 금지한다.",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅳ-5",
   "other_sections": [
    "Ⅲ-3"
   ],
   "response_summary_draft": "Ⅳ-5 본문에서 이행 방법·주기·담당으로 대응 (붙임10 2-3-타)",
   "page": "작성 후 기입"
  },
  {
   "no": 136,
   "req_id": "IMP-095",
   "req_name": "사업 수행을 위해 발주기관에서 용역업체에게 제공하는 내부 자료는 자료관리 대장을 작성하고, 인계자․인수자가 자필로 서명해야 한…",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅳ-5",
   "other_sections": [],
   "response_summary_draft": "Ⅳ-5 본문에서 이행 방법·주기·담당으로 대응 (붙임10 2-4-가)",
   "page": "작성 후 기입"
  },
  {
   "no": 137,
   "req_id": "IMP-096",
   "req_name": "용역사업 관련 자료는 웹하드,P2P사이트,웹오피스,클라우드 서비스 등 인터넷 자료공유사이트 및 사업 참여인원의 개인 메일함에 …",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅳ-5",
   "other_sections": [],
   "response_summary_draft": "Ⅳ-5 본문에서 이행 방법·주기·담당으로 대응 (붙임10 2-4-나)",
   "page": "작성 후 기입"
  },
  {
   "no": 138,
   "req_id": "IMP-097",
   "req_name": "발주기관이 제공한 사무실에서 용역사업을 수행할 경우, 매일 퇴근 시 관련 자료를 발주기관에 반납해야 한다. 단, 비밀문서를 제…",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅳ-5",
   "other_sections": [],
   "response_summary_draft": "Ⅳ-5 본문에서 이행 방법·주기·담당으로 대응 (붙임10 2-4-다)",
   "page": "작성 후 기입"
  },
  {
   "no": 139,
   "req_id": "IMP-098",
   "req_name": "사업 수행 시 생산되는 모든 산출물은 발주기관의 파일서버에 저장하거나, 발주기관에서 지정한 PC에 저장·관리해야 한다.(파일 …",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅳ-5",
   "other_sections": [],
   "response_summary_draft": "Ⅳ-5 본문에서 이행 방법·주기·담당으로 대응 (붙임10 2-4-라)",
   "page": "작성 후 기입"
  },
  {
   "no": 140,
   "req_id": "IMP-099",
   "req_name": "용역업체 PC 및 휴대용 저장매체 등에 저장된 사업 관련 자료는 검증된 삭제 S/W로 완전 삭제해야 하며, 발주기관의 승인 후…",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅳ-5",
   "other_sections": [],
   "response_summary_draft": "Ⅳ-5 본문에서 이행 방법·주기·담당으로 대응 (붙임10 3-가)",
   "page": "작성 후 기입"
  },
  {
   "no": 141,
   "req_id": "IMP-100",
   "req_name": "용역사업 관련자료 삭제 조치 후 용역업체에 복사본 등 용역사업과 관련된 제반자료를 보유하고 있지 않다는 용역업체 대표 명의의 …",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅳ-5",
   "other_sections": [],
   "response_summary_draft": "Ⅳ-5 본문에서 이행 방법·주기·담당으로 대응 (붙임10 3-나)",
   "page": "작성 후 기입"
  },
  {
   "no": 142,
   "req_id": "IMP-101",
   "req_name": "사업자는 영등포구의 보안정책을 위반하였을 경우 [별표1]의 위규처리 기준에 따라 위규자 및 관리자를 행정조치하고 [별표2]의 …",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅳ-5",
   "other_sections": [],
   "response_summary_draft": "Ⅳ-5 본문에서 이행 방법·주기·담당으로 대응 (붙임11 ①)",
   "page": "작성 후 기입"
  },
  {
   "no": 143,
   "req_id": "IMP-102",
   "req_name": "사업 수행과정에서 취득한 자료와 정보에 관하여 사업수행 중은 물론 사업 완료 후에도 이를 외부에 유출해서는 안 되며, 사업 종…",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅳ-5",
   "other_sections": [],
   "response_summary_draft": "Ⅳ-5 본문에서 이행 방법·주기·담당으로 대응 (붙임11 ③)",
   "page": "작성 후 기입"
  },
  {
   "no": 144,
   "req_id": "IMP-103",
   "req_name": "사업자는 사업 최종 산출물에 대해 정보보안전문가 또는 전문보안 점검도구를 활용하여 보안 취약점을 점검, 도출된 취약점에 대한 …",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅳ-5",
   "other_sections": [],
   "response_summary_draft": "Ⅳ-5 본문에서 이행 방법·주기·담당으로 대응 (붙임11 ④)",
   "page": "작성 후 기입"
  },
  {
   "no": 145,
   "req_id": "IMP-104",
   "req_name": "“수탁자”는 개인정보 보호법 제29조, 같은 법 시행령 제30조 및 개인정보의 안전성 확보조치 기준(개인정보보호위원회 고시)에…",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅳ-5",
   "other_sections": [],
   "response_summary_draft": "Ⅳ-5 본문에서 이행 방법·주기·담당으로 대응 (붙임15 제6조)",
   "page": "작성 후 기입"
  },
  {
   "no": 146,
   "req_id": "IMP-105",
   "req_name": "“수탁자”는 “위탁자”의 동의를 얻은 경우를 제외하고 위탁받은 개인정보 처리 업무를 제3자에게 재위탁할 수 없다.",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅳ-5",
   "other_sections": [],
   "response_summary_draft": "Ⅳ-5 본문에서 이행 방법·주기·담당으로 대응 (붙임15 제5조①)",
   "page": "작성 후 기입"
  },
  {
   "no": 147,
   "req_id": "IMP-106",
   "req_name": "“수탁자”는 계약이 해지되거나 계약 기간이 만료된 경우 위탁업무와 관련하여 보유하고 있는 개인정보를 개인정보 보호법 시행령 제…",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅳ-5",
   "other_sections": [],
   "response_summary_draft": "Ⅳ-5 본문에서 이행 방법·주기·담당으로 대응 (붙임15 제10조)",
   "page": "작성 후 기입"
  },
  {
   "no": 148,
   "req_id": "IMP-107",
   "req_name": "“위탁자”는 “수탁자”를 교육할 수 있으며, “수탁자”는 이에 응하여야 한다. “수탁자”가 자체적으로 또는 제3자인 전문업체를…",
   "acceptance": "수용(○)",
   "acceptance_note": "",
   "in_form20": false,
   "primary_section": "Ⅳ-5",
   "other_sections": [],
   "response_summary_draft": "Ⅳ-5 본문에서 이행 방법·주기·담당으로 대응 (붙임15 제9조)",
   "page": "작성 후 기입"
  }
 ],
 "ledger": {
  "org": {
   "roles": [
    {
     "role_id": "R01",
     "role": "사업총괄책임자(PM)",
     "fields": [
      "사업관리",
      "발주기관 협의",
      "일일 접근 로그 확인",
      "전산실 환경관리 총괄"
     ],
     "grade": "특급",
     "rfp_qualification": {
      "text": "PM 1인 이상, 사업 전반 총괄",
      "ref": "MHR-001-03"
     },
     "staff_ref": "company.staff[0]",
     "onsite": "비상주(주 1회 정기 방문 + 장애 시 출동)",
     "allocation_pct": null,
     "qualification_status": "충족(회사자료 기준)"
    },
    {
     "role_id": "R02",
     "role": "서버 엔지니어(HP)",
     "fields": [
      "HP 서버",
      "x86 가상화",
      "가상화 부 담당"
     ],
     "grade": "고급",
     "rfp_qualification": {
      "text": "HP 서버: 제조업체 발급 시스템관리자 관련 기술자격증 소지 + 서버 유지관리 3년 이상",
      "ref": "과업지시서 제9조①, MHR-001-06"
     },
     "staff_ref": "company.staff[1]",
     "onsite": "비상주",
     "allocation_pct": null,
     "qualification_status": "[확인 필요: 자격명·등급]"
    },
    {
     "role_id": "R03",
     "role": "서버 엔지니어(IBM)",
     "fields": [
      "IBM 서버",
      "AIX"
     ],
     "grade": "고급",
     "rfp_qualification": {
      "text": "IBM 서버: 제조업체 발급 기술자격증 소지 + 3년 이상",
      "ref": "과업지시서 제9조①, MHR-001-06"
     },
     "staff_ref": "company.staff[2]",
     "onsite": "비상주",
     "allocation_pct": null,
     "qualification_status": "[확인 필요: 자격명·등급]"
    },
    {
     "role_id": "R04",
     "role": "서버 엔지니어(Dell)·가상화",
     "fields": [
      "Dell 서버",
      "VMware 가상화",
      "가상화 솔루션 3종·가상화 서버 OS"
     ],
     "grade": "중급",
     "rfp_qualification": {
      "text": "Dell 서버: 제조업체 발급 기술자격증 소지 + 3년 이상",
      "ref": "과업지시서 제9조①, MHR-001-06"
     },
     "staff_ref": "company.staff[3]",
     "onsite": "비상주",
     "allocation_pct": null,
     "qualification_status": "미충족 [확인 필요: 제조사 자격증]"
    },
    {
     "role_id": "R05",
     "role": "스토리지·백업 엔지니어",
     "fields": [
      "스토리지 4종",
      "SAN 스위치",
      "백업장비 4종·백업 S/W"
     ],
     "grade": "고급",
     "rfp_qualification": {
      "text": "RFP 별도 자격 요건 없음(분야 전담 1명 이상)",
      "ref": "MHR-001-04"
     },
     "staff_ref": "company.staff[4]",
     "onsite": "비상주",
     "allocation_pct": null,
     "qualification_status": "충족(회사자료 기준)"
    },
    {
     "role_id": "R06",
     "role": "네트워크 엔지니어",
     "fields": [
      "네트워크/SAN 스위치",
      "L4 스위치"
     ],
     "grade": "중급",
     "rfp_qualification": {
      "text": "RFP 별도 자격 요건 없음(분야 전담 1명 이상)",
      "ref": "MHR-001-04"
     },
     "staff_ref": "company.staff[5]",
     "onsite": "비상주",
     "allocation_pct": null,
     "qualification_status": "충족(회사자료 기준)"
    },
    {
     "role_id": "R07",
     "role": "DB 엔지니어(Oracle)",
     "fields": [
      "Oracle DBMS 2종",
      "DB 성능 진단",
      "데이터 표준·구조 관리"
     ],
     "grade": "고급",
     "rfp_qualification": {
      "text": "Oracle: OCP 자격증 소지 + 유지관리 3년 이상",
      "ref": "과업지시서 제9조①, MHR-001-09"
     },
     "staff_ref": "company.staff[6]",
     "onsite": "비상주",
     "allocation_pct": null,
     "qualification_status": "충족(회사자료 기준)"
    },
    {
     "role_id": "R08",
     "role": "응용 S/W 엔지니어(행정포털)",
     "fields": [
      "행정포털 41개 단위업무",
      "JAVA·JSP·Oracle SQL"
     ],
     "grade": "중급",
     "rfp_qualification": {
      "text": "행정포털: JAVA, JSP, Oracle DB 기술 + 개발 또는 유지관리 3년 이상",
      "ref": "MHR-001-07"
     },
     "staff_ref": "company.staff[7]",
     "onsite": "[확인 필요: 상주 가능 여부]",
     "allocation_pct": null,
     "qualification_status": "충족(회사자료 기준)"
    },
    {
     "role_id": "R09",
     "role": "응용 S/W 엔지니어(통합메시지)",
     "fields": [
      "UMS 통합메시지시스템"
     ],
     "grade": "초급",
     "rfp_qualification": {
      "text": "통합메시지: 해당 솔루션 개발 또는 유지관리 1년 이상",
      "ref": "MHR-001-08"
     },
     "staff_ref": "company.staff[8]",
     "onsite": "비상주",
     "allocation_pct": null,
     "qualification_status": "충족(회사자료 기준)"
    },
    {
     "role_id": "R10",
     "role": "보안·품질 관리자",
     "fields": [
      "보안관리",
      "품질관리",
      "SLA 측정·보고",
      "보안 S/W 부 담당"
     ],
     "grade": "고급",
     "rfp_qualification": {
      "text": "보안관리 책임자 지정(성명·직위 제안서 기재)",
      "ref": "SER-001-03"
     },
     "staff_ref": "company.staff[9]",
     "onsite": "비상주",
     "allocation_pct": null,
     "qualification_status": "충족(회사자료 기준)"
    },
    {
     "role_id": "R11",
     "role": "상용 보안 S/W 엔지니어",
     "fields": [
      "DB보안 2종",
      "지킴-e 에이전트",
      "암호화",
      "웹방화벽",
      "개인정보필터링·탐지"
     ],
     "grade": "[확인 필요]",
     "rfp_qualification": {
      "text": "분야별 전담 전문기술자 1명 이상",
      "ref": "MHR-001-04"
     },
     "staff_ref": null,
     "onsite": "[확인 필요]",
     "allocation_pct": null,
     "qualification_status": "[확인 필요: 인력 지정]"
    },
    {
     "role_id": "R12",
     "role": "미들웨어·상용 솔루션 엔지니어",
     "fields": [
      "WEB/WAS 2종",
      "검색엔진 2종",
      "GIS엔진",
      "오즈 뷰어",
      "APM",
      "자산관리시스템"
     ],
     "grade": "[확인 필요]",
     "rfp_qualification": {
      "text": "분야별 전담 전문기술자 1명 이상",
      "ref": "MHR-001-04"
     },
     "staff_ref": null,
     "onsite": "[확인 필요]",
     "allocation_pct": null,
     "qualification_status": "[확인 필요: 인력 지정]"
    }
   ],
   "headcount_basis": "company.staff 10명 + 미지정 역할 2개(R11·R12, [확인 필요])"
  },
  "coverage_matrix": [
   {
    "field": "서버(가상화 3개 망)",
    "systems": [
     1,
     2,
     3
    ],
    "primary_role": "R02|R03|R04 중 제조사별 배정 [확인 필요: 현장 열람]",
    "backup_role": "같은 분야 타 서버 엔지니어",
    "vendor_support": "제조사 매핑 후 지정"
   },
   {
    "field": "서버(업무 전용: 부동산종합공부 AP/DB, 지킴-e)",
    "systems": [
     4,
     5
    ],
    "primary_role": "R02|R03|R04 중 제조사별 배정 [확인 필요: 현장 열람]",
    "backup_role": "같은 분야 타 서버 엔지니어",
    "vendor_support": "제조사 매핑 후 지정"
   },
   {
    "field": "스토리지",
    "systems": [
     6,
     7,
     8,
     9
    ],
    "primary_role": "R05",
    "backup_role": "R03",
    "vendor_support": "[확인 필요: 스토리지 제조사·부품 수급]"
   },
   {
    "field": "네트워크·SAN 스위치",
    "systems": [
     12,
     13,
     14
    ],
    "primary_role": "R06",
    "backup_role": "R05",
    "vendor_support": "[확인 필요]"
   },
   {
    "field": "백업장비·백업 S/W",
    "systems": [
     15,
     16,
     17,
     18,
     19
    ],
    "primary_role": "R05",
    "backup_role": "R02",
    "vendor_support": "[확인 필요]"
   },
   {
    "field": "DBMS(Oracle)",
    "systems": [
     10,
     11
    ],
    "primary_role": "R07",
    "backup_role": "R08(보조, Oracle SQL) — 정식 대체인력 [확인 필요]",
    "vendor_support": "Oracle 기술지원(확약서 발급 가능, 제조사 확인 필요)"
   },
   {
    "field": "가상화 솔루션·가상화 서버 OS",
    "systems": [
     30,
     31,
     32,
     35
    ],
    "primary_role": "R04",
    "backup_role": "R02",
    "vendor_support": "[확인 필요]"
   },
   {
    "field": "상용 보안 S/W",
    "systems": [
     20,
     21,
     22,
     23,
     25,
     26,
     27
    ],
    "primary_role": "R11 [확인 필요: 인력 지정]",
    "backup_role": "R10",
    "vendor_support": "[확인 필요: 제품별 제조사]"
   },
   {
    "field": "미들웨어·상용 솔루션(WEB/WAS·검색·GIS·뷰어·APM·자산관리)",
    "systems": [
     24,
     28,
     29,
     33,
     34,
     36,
     37,
     38
    ],
    "primary_role": "R12 [확인 필요: 인력 지정]",
    "backup_role": "R08",
    "vendor_support": "JEUS/WebTob·Tibero 확약 [확인 필요]"
   },
   {
    "field": "응용 S/W(행정포털)",
    "systems": [
     40
    ],
    "primary_role": "R08",
    "backup_role": "R12 [확인 필요]",
    "vendor_support": "해당 없음(응용 S/W)"
   },
   {
    "field": "응용 S/W(UMS 통합메시지)",
    "systems": [
     39
    ],
    "primary_role": "R09",
    "backup_role": "R08",
    "vendor_support": "[확인 필요: 솔루션 공급사]"
   }
  ],
  "schedule": [
   {
    "milestone": "계약 체결(회계연도 개시 전)",
    "when": "2026. 12.(예정, 공고문·협상 일정에 따름)",
    "ref_or_basis": "RFP Ⅰ-1 <주의>, 붙임4 제10조·제12조"
   },
   {
    "milestone": "사업 개시·착수 인수 시작",
    "when": "2027. 1. 1.",
    "ref_or_basis": "RFP Ⅰ-1, 과업지시서 제3조"
   },
   {
    "milestone": "착수 인수 완료·인수확인서 제출",
    "when": "2027. 1. 14.까지(개시일부터 14일 이내)",
    "ref_or_basis": "PMR-007(C-15 사전 인수 질의 중)"
   },
   {
    "milestone": "착수 산출물 제출(사업수행계획서·보안서약서·비상연락체계·확약서 등)",
    "when": "계약 후 14일 이내",
    "ref_or_basis": "PMR-001-03, 과업지시서 제5조·제10조③"
   },
   {
    "milestone": "SLA 관리지표·측정방법 확정",
    "when": "2027. 1. 31.까지",
    "ref_or_basis": "당사 제안 목표(PMR-010-06 협의 사항)"
   },
   {
    "milestone": "정기점검",
    "when": "매월 3주차까지(24회)",
    "ref_or_basis": "MAR-007, 과업지시서 제11조1"
   },
   {
    "milestone": "월간 유지관리 보고(현장 방문)",
    "when": "매월 익월 초",
    "ref_or_basis": "PMR-001-14, 과업지시서 제12조③"
   },
   {
    "milestone": "EOS·노후화 진단 보고(추가 제안)",
    "when": "2027. 3. 31.까지",
    "ref_or_basis": "당사 제안 목표(Ⅶ-1, 승인 필요)"
   },
   {
    "milestone": "SLA 자체 중간점검 보고(추가 제안)",
    "when": "2027. 7.",
    "ref_or_basis": "당사 제안 목표(Ⅶ-1, 승인 필요)"
   },
   {
    "milestone": "서비스 수준 평가",
    "when": "2027년 하반기",
    "ref_or_basis": "RFP Ⅰ-1, Ⅱ-4"
   },
   {
    "milestone": "2차(2028년) 계약 체결 여부 결정·체결",
    "when": "2027년 하반기 평가 후(2차 사업 2028. 1. 1. 개시)",
    "ref_or_basis": "RFP Ⅰ-1"
   },
   {
    "milestone": "성능 진단·개선",
    "when": "연 1회 이상(2027·2028 각 1회 이상, 시기 협의)",
    "ref_or_basis": "과업지시서 제11조4"
   },
   {
    "milestone": "전산실 클리닝·청소정비 보고서",
    "when": "연 1회 이상(시기 협의)",
    "ref_or_basis": "MAR-010, PMR-001-07"
   },
   {
    "milestone": "사업 종료·완료 산출물(준공계·완료보고서·보안확약서)",
    "when": "2028. 12. 31. 이전",
    "ref_or_basis": "PMR-001-09"
   },
   {
    "milestone": "종료 인계 지원",
    "when": "차기 사업 개시일부터 14일 이내(무상)",
    "ref_or_basis": "PMR-007-05"
   },
   {
    "milestone": "보안 폐기 결과 제출",
    "when": "용역 종료일부터 14일 이내",
    "ref_or_basis": "과업지시서 제25조⑤(C-11)"
   }
  ],
  "sla": {
   "severity_levels": [
    {
     "level": "1등급(긴급)",
     "definition": "대민서비스(홈페이지·행정포털 등) 또는 복수 업무 중단, 데이터 손실 우려 — 당사 제안 분류",
     "ack": "통보 후 2시간 이내 장애조치 착수 [MAR-009], 접수번호 통보 10분 이내(당사 제안 목표)",
     "arrive": "통보 후 2시간 이내 현장 도착 [과업지시서 제17조①]",
     "restore": "통보 후 6시간 이내, 현장 도착 후 4시간 이내 중 먼저 도래 [과업지시서 제17조①](C-02)",
     "report": "PM 즉시 보고·1시간 간격 진행 보고(당사 제안 목표), 복구 완료 시 서면 [제17조①], 6시간 초과 예상 시 상황보고 [MAR-009-06]",
     "basis": "시간 기준은 RFP, 등급 분류·보고 간격은 당사 제안 목표"
    },
    {
     "level": "2등급(중요)",
     "definition": "단일 업무시스템 중단 또는 이중화 구성요소 장애 — 당사 제안 분류",
     "ack": "통보 후 2시간 이내 착수 [MAR-009], 접수번호 통보 10분 이내(당사 제안 목표)",
     "arrive": "통보 후 2시간 이내 [과업지시서 제17조①]",
     "restore": "통보 후 6시간·도착 후 4시간 중 먼저 [제17조①]",
     "report": "복구 완료 시 서면 [제17조①], 4시간 경과 시 PM 보고(당사 제안 목표)",
     "basis": "시간 기준은 RFP, 분류는 당사 제안 목표"
    },
    {
     "level": "3등급(일반)",
     "definition": "서비스 영향 없는 부품 경고·성능 저하 징후 — 당사 제안 분류",
     "ack": "통보 후 2시간 이내 착수 [MAR-009]",
     "arrive": "통보 후 2시간 이내 [과업지시서 제17조①](RFP가 등급 구분 없이 적용)",
     "restore": "통보 후 6시간·도착 후 4시간 중 먼저 [제17조①]",
     "report": "복구 완료 시 서면, 월간보고 반영",
     "basis": "RFP 기준 동일 적용(완화하지 않음)"
    }
   ],
   "escalation": [
    {
     "elapsed": "통보 후 2시간",
     "action": "현장 도착 완료 확인(미도착 시 제19조① 용역 지연)",
     "ref_or_basis": "과업지시서 제17조①·제19조①"
    },
    {
     "elapsed": "통보 후 4시간",
     "action": "복구 미완료 시 PM 보고·제조사 기술지원 요청 개시",
     "ref_or_basis": "당사 제안 목표"
    },
    {
     "elapsed": "통보 후 5시간",
     "action": "6시간 내 복구 곤란 판단 시 대체장비·우회처리 개시, 발주기관 상황보고",
     "ref_or_basis": "당사 제안 목표 + MAR-009-06"
    },
    {
     "elapsed": "통보 후 6시간(360분)",
     "action": "초과분 장시간 장애 위약금 산식 적용 구간",
     "ref_or_basis": "과업지시서 제22조④"
    },
    {
     "elapsed": "복구 후 24시간",
     "action": "동일 유형 재발 관찰 후 종결(재발 시 최초 통보 시각부터 산정)",
     "ref_or_basis": "과업지시서 제18조②(C-03)"
    }
   ],
   "indicators": [
    {
     "area": "장애 대응 및 복구",
     "name": "현장 도착 기한 준수율",
     "formula": "통보 후 2시간 이내 도착 건수 ÷ 현장 출동 장애 건수 × 100",
     "target": "100%(의무 기준 환산)",
     "measure_cycle": "월",
     "report": "월간 유지관리 보고서",
     "basis": "과업지시서 제17조① 의무 기준"
    },
    {
     "area": "장애 대응 및 복구",
     "name": "장애복구 기한 준수율",
     "formula": "기한(통보 후 6시간·도착 후 4시간 중 먼저) 내 복구 건수 ÷ 전체 장애 건수 × 100",
     "target": "100%(의무 기준 환산)",
     "measure_cycle": "월",
     "report": "월간 유지관리 보고서",
     "basis": "과업지시서 제17조①·제18조"
    },
    {
     "area": "장애 대응 및 복구",
     "name": "평균 장애복구시간",
     "formula": "Σ(복구 완료 시각 − 통보 시각) ÷ 장애 건수(재발 시 최초 통보 기준)",
     "target": "[확인 필요: 고객 승인 시 3시간 이내 — P1 실적 2시간 40분 근거]",
     "measure_cycle": "월",
     "report": "월간 유지관리 보고서",
     "basis": "당사 제안 목표(승인 전 측정·보고 지표)"
    },
    {
     "area": "장애 대응 및 복구",
     "name": "원인규명 대책 제출률",
     "formula": "대책 제출 건수 ÷ (복구 4시간 초과 + 동종 월 2회 이상 + 원인불명) 건수 × 100",
     "target": "100%(의무 기준 환산)",
     "measure_cycle": "월",
     "report": "월간 유지관리 보고서",
     "basis": "과업지시서 제16조·제13조④"
    },
    {
     "area": "서비스 가용성",
     "name": "서비스 가용률",
     "formula": "(총 서비스 시간 − 장애 중단 시간) ÷ 총 서비스 시간 × 100(계획 작업 제외)",
     "target": "[확인 필요: 시스템 등급별 목표 발주기관 협의]",
     "measure_cycle": "월",
     "report": "월간 유지관리 보고서",
     "basis": "PMR-010-02·06 협의 사항"
    },
    {
     "area": "서비스 가용성",
     "name": "정기점검 기한 내 완료율",
     "formula": "해당월 3주차까지 점검 완료 대상 수 ÷ 40종 × 100",
     "target": "100%(의무 기준 환산)",
     "measure_cycle": "월",
     "report": "정기점검 보고서",
     "basis": "MAR-007, 과업지시서 제11조1"
    },
    {
     "area": "서비스 요청 처리",
     "name": "요청 처리 기한 준수율",
     "formula": "유형별 처리기한 내 완료 건수 ÷ 접수 건수 × 100",
     "target": "[확인 필요: 유형별 처리기한 승인 — 표 Ⅲ-2-4 초안]",
     "measure_cycle": "월",
     "report": "월간 유지관리 보고서",
     "basis": "당사 제안 목표"
    },
    {
     "area": "서비스 요청 처리",
     "name": "자원 현행화 기한 준수율",
     "formula": "변동 후 7일 이내 현행화 건수 ÷ 자원 변동 건수 × 100",
     "target": "100%(의무 기준 환산)",
     "measure_cycle": "월",
     "report": "월간 유지관리 보고서",
     "basis": "MAR-006"
    }
   ],
   "measurement_rules": [
    "복구시간 = 통보 시각 ~ 완전복구 완료 시각 [과업지시서 제18조①]",
    "복구 후 24시간 내 동일 유형 재발 시 최초 통보 시각부터 산정 [제18조②]",
    "우선 장애조치는 완전복구로 보지 않음 [제18조③]"
   ]
  },
  "cycles": [
   {
    "activity": "정기점검(regular_inspection)",
    "cycle": "월 1회 이상",
    "deadline": "해당월 3주차까지",
    "ref_or_basis": "MAR-007, 과업지시서 제11조1"
   },
   {
    "activity": "수시점검",
    "cycle": "시스템 변경·장애 발생·발주기관 요청 시",
    "deadline": "요청 시 즉시 착수(기한은 협의)",
    "ref_or_basis": "MAR-007-04(과업지시서 제11조보다 넓게 적용, C-16)"
   },
   {
    "activity": "월간 유지관리 보고(monthly_report)",
    "cycle": "월 1회",
    "deadline": "익월 초 [확인 필요: 기준일 협의], 현장 방문 보고",
    "ref_or_basis": "PMR-001-14, 과업지시서 제12조③"
   },
   {
    "activity": "작업보고서",
    "cycle": "월 1회(미처리 포함) + 현장 지원 시마다",
    "deadline": "월간보고와 동시",
    "ref_or_basis": "과업지시서 제12조①②"
   },
   {
    "activity": "성능 진단(performance_diagnosis)",
    "cycle": "연 1회 이상",
    "deadline": "주요 시스템 협의 선정 후",
    "ref_or_basis": "과업지시서 제11조4"
   },
   {
    "activity": "재해 복구 테스트",
    "cycle": "발주기관 요구 시 연 1회",
    "deadline": "요구 시 협의",
    "ref_or_basis": "MAR-002-16"
   },
   {
    "activity": "전산실 클리닝",
    "cycle": "연 1회 이상",
    "deadline": "협의 일정",
    "ref_or_basis": "MAR-010-01"
   },
   {
    "activity": "자원 현행화(resource_update)",
    "cycle": "변동 발생 시",
    "deadline": "7일 이내",
    "ref_or_basis": "MAR-006-03"
   },
   {
    "activity": "접근 로그 확인(security)",
    "cycle": "매일",
    "deadline": "당일, 이상 유무 발주기관 보고",
    "ref_or_basis": "붙임10 2-3-사(PM)"
   },
   {
    "activity": "참여인원 자체 보안교육",
    "cycle": "연 2회",
    "deadline": "-",
    "ref_or_basis": "company.security.staff_security_training"
   },
   {
    "activity": "운영자 교육(training)",
    "cycle": "5개 과정 각 연 1회",
    "deadline": "시기 협의",
    "ref_or_basis": "당사 제안 목표(과업지시서 제15조 과정, 횟수 미지정) — 승인 필요"
   },
   {
    "activity": "데이터 표준·구조 점검",
    "cycle": "분기 1회",
    "deadline": "분기 말월 정기점검과 병행",
    "ref_or_basis": "당사 제안 목표(DAR-001·002 주기 미지정) — 승인 필요"
   },
   {
    "activity": "위험관리대장 갱신",
    "cycle": "월 1회",
    "deadline": "월간보고에 포함",
    "ref_or_basis": "PMR-001-15(주요 위험사항)"
   },
   {
    "activity": "시스템 다이어리·구성도 패널 정기 갱신",
    "cycle": "변경 시 + 연 1회 전체 점검",
    "deadline": "변경 후 7일 이내",
    "ref_or_basis": "MAR-006-03·06·07(연 1회 전체 점검은 당사 제안 목표)"
   }
  ],
  "deliverables": [
   {
    "name": "착수계 및 사업수행 계획서",
    "when": "계약 후 14일 이내",
    "ref": "PMR-001-03, 과업지시서 제5조①"
   },
   {
    "name": "사업책임자 선임계",
    "when": "계약 후 14일 이내",
    "ref": "과업지시서 제5조①"
   },
   {
    "name": "대표자 및 참여인력 보안서약서",
    "when": "계약 후 14일 이내",
    "ref": "PMR-001-03, 과업지시서 제5조②"
   },
   {
    "name": "투입인력 재직증명서 및 경력사항",
    "when": "계약 후 14일 이내",
    "ref": "PMR-001-03"
   },
   {
    "name": "비상연락체계(참여인력 긴급연락망)",
    "when": "계약일로부터 14일 이내",
    "ref": "과업지시서 제10조③, 제5조②"
   },
   {
    "name": "기술지원확약서(DBMS(오라클), Tibero, JEUS/WebTob)",
    "when": "계약 후 14일 이내",
    "ref": "과업지시서 제5조②"
   },
   {
    "name": "개인정보처리 업무위탁 계약서",
    "when": "사업수행계획서 제출 시",
    "ref": "과업지시서 제5조②, 붙임15"
   },
   {
    "name": "안전보건관리 준수 서약서, 안전보건관리활동계획서",
    "when": "계약 후 14일 이내",
    "ref": "PMR-001-03"
   },
   {
    "name": "인수인계 결과자료 및 인수확인서",
    "when": "착수 인수 완료 후(2027. 1. 14.까지)",
    "ref": "PMR-007-03"
   },
   {
    "name": "정기점검 보고서",
    "when": "매월",
    "ref": "PMR-001-05"
   },
   {
    "name": "월간 유지관리 보고서",
    "when": "익월 초",
    "ref": "PMR-001-14, PMR-010-05"
   },
   {
    "name": "장애조치 보고서",
    "when": "장애 발생 시(복구 완료 시 서면)",
    "ref": "PMR-001-04, 과업지시서 제17조①"
   },
   {
    "name": "수시점검 보고서",
    "when": "수시점검 시",
    "ref": "PMR-001-06"
   },
   {
    "name": "전산실 청소·정비 보고서",
    "when": "연 1회",
    "ref": "PMR-001-07"
   },
   {
    "name": "변경관리 및 시스템 현행화 자료",
    "when": "변경 발생 시",
    "ref": "PMR-001-08"
   },
   {
    "name": "품질관리계획서",
    "when": "착수 시",
    "ref": "QUR-001"
   },
   {
    "name": "위험관리계획서·위험관리대장",
    "when": "착수 시 수립, 월 갱신",
    "ref": "QUR-003"
   },
   {
    "name": "데이터 표준 관리대장·데이터 구조 관리대장·업무규칙(BR) 관리대장·메타데이터 관리대장",
    "when": "착수 시 작성, 변경 시 현행화",
    "ref": "DAR-001~004"
   },
   {
    "name": "준공계, 완료보고서 및 관련 산출물",
    "when": "사업종료 전",
    "ref": "PMR-001-09"
   },
   {
    "name": "보안확약서 및 자료 반납·삭제 확인 자료",
    "when": "사업종료 전 / 폐기 결과 종료 후 14일 이내",
    "ref": "PMR-001-09, 과업지시서 제25조⑤"
   }
  ],
  "terms": [
   {
    "use": "유지관리",
    "avoid": [
     "유지보수"
    ]
   },
   {
    "use": "발주기관",
    "avoid": [
     "고객사",
     "구청 측"
    ]
   },
   {
    "use": "당사",
    "avoid": [
     "회사명",
     "예시정보",
     "YESI",
     "제안사명"
    ]
   },
   {
    "use": "장애복구",
    "avoid": [
     "장애해결",
     "복원"
    ]
   },
   {
    "use": "정기점검 / 수시점검 / 예방점검",
    "avoid": [
     "정밀점검",
     "순회점검"
    ]
   },
   {
    "use": "예비장비 / 예비부품 / 대체장비",
    "avoid": [
     "스페어",
     "백업장비(예비장비 의미로)"
    ]
   },
   {
    "use": "응용S/W / 상용S/W",
    "avoid": [
     "응용SW",
     "패키지SW",
     "솔루션(상용S/W 총칭으로)"
    ]
   },
   {
    "use": "서비스수준협약(SLA)",
    "avoid": [
     "서비스 레벨",
     "SLA 협약"
    ]
   },
   {
    "use": "현행화",
    "avoid": [
     "최신화(자원·자료 갱신 의미로)",
     "업데이트"
    ]
   },
   {
    "use": "누출금지 대상정보",
    "avoid": [
     "기밀정보",
     "보안정보"
    ]
   },
   {
    "use": "통합메시지시스템(UMS)",
    "avoid": [
     "문자발송시스템"
    ]
   },
   {
    "use": "월간 유지관리 보고서",
    "avoid": [
     "월보",
     "월간 리포트"
    ]
   }
  ],
  "effort": {
   "basis": "회사자료에 역할별 투입률 없음 — [확인 필요: 역할별 투입률·기간]",
   "total_mm": null
  },
  "commitments_needing_approval": [
   {
    "item": "장애 접수번호 10분 이내 통보",
    "where": "Ⅲ-3, ledger.sla",
    "why": "RFP에 없는 시간 약속(계약 효력)"
   },
   {
    "item": "1등급 장애 1시간 간격 진행 보고, 4·5시간 시점 에스컬레이션",
    "where": "Ⅲ-3, Ⅲ-4",
    "why": "RFP에 없는 절차 약속"
   },
   {
    "item": "평균 장애복구시간 3시간 이내 목표",
    "where": "Ⅲ-5",
    "why": "RFP 초과 약속(상주 인력·대체장비 근거 미확인)"
   },
   {
    "item": "응용 S/W 요청 유형별 처리기한",
    "where": "Ⅲ-2 표 Ⅲ-2-4",
    "why": "RFP 미지정 기한 약속"
   },
   {
    "item": "SLA 지표 2027. 1. 31.까지 확정",
    "where": "Ⅲ-5, Ⅳ-1",
    "why": "RFP 미지정 기한"
   },
   {
    "item": "운영자 교육 5개 과정 각 연 1회(교재 제공)",
    "where": "Ⅴ-1",
    "why": "비용 수반(강사·교재)"
   },
   {
    "item": "데이터 표준·구조 점검 분기 1회",
    "where": "Ⅲ-6",
    "why": "RFP 미지정 주기"
   },
   {
    "item": "월간 업무회의",
    "where": "Ⅳ-2",
    "why": "인력 투입 수반"
   },
   {
    "item": "추가 제안 4건(EOS 진단, SLA 중간점검, 이력관리 시스템 제공, 모의훈련)",
    "where": "Ⅶ-1",
    "why": "비용 수반·계약 효력"
   },
   {
    "item": "2026. 12. 사전 인수(허용 시)",
    "where": "Ⅳ-8",
    "why": "계약 효력 전 인력 투입 비용"
   }
  ],
  "spare_parts_basis": {
   "owned": "SAS 1.2TB급 디스크 12, 전원공급장치 6, FC SFP 10 <!-- src: company.spare_parts.owned_inventory -->",
   "supplier": "HP·Dell 부품 4시간 내 공급(공인 총판 협약) <!-- src: company.spare_parts.supplier_agreements[0] -->",
   "standby": "[확인 필요: 대체 운영용 예비 서버·스위치]"
  }
 },
 "format_checklist_skeleton": [
  {
   "item": "본문 200페이지(100장) 이내",
   "ref": "RFP Ⅴ-1-나",
   "check_method": "자동(쪽수 계산)",
   "status": "미확인"
  },
  {
   "item": "요약서(발표자료 등) 70페이지 이내·흑백, 별지서식 18 표지",
   "ref": "RFP Ⅴ-1-나, Ⅳ-2 ⑫ (C-10)",
   "check_method": "자동(쪽수) + 고객 확인",
   "status": "미확인"
  },
  {
   "item": "A4 종방향 원칙(부득이한 경우 일부 횡 허용)",
   "ref": "RFP Ⅴ-1-나",
   "check_method": "자동(판형 검사)",
   "status": "미확인"
  },
  {
   "item": "양면·단색 인쇄, 목표시스템 개념도(구성도)만 컬러",
   "ref": "RFP Ⅴ-1-나",
   "check_method": "자동(컬러 도식 목록 대조) + 고객 확인",
   "status": "미확인"
  },
  {
   "item": "페이지 하단 중앙 일련번호, 장별 번호",
   "ref": "RFP Ⅴ-1-나",
   "check_method": "자동",
   "status": "미확인"
  },
  {
   "item": "평가본 익명: 회사명·로고·대표자·별칭(예시정보시스템, 예시정보, YESI, yesi-info) 미포함, 별지서식상 OOO",
   "ref": "RFP Ⅴ-1-나, 붙임3 주)1, 별지서식 1 주",
   "check_method": "자동(문자열 검사)",
   "status": "미확인"
  },
  {
   "item": "인력 소속 '제안사/하도급사A' 표기, 평가본 성명 처리(C-08 회신 반영)",
   "ref": "별지서식 7 주6, SER-001",
   "check_method": "자동 + 고객 확인",
   "status": "미확인"
  },
  {
   "item": "별지서식 18 평가용 표지 규격(사업명 신명조 20, '기술제안서' 신명조 22, 옆면 견고딕 24, 발주기관 로고 금지)",
   "ref": "별지서식 18",
   "check_method": "고객 확인",
   "status": "미확인"
  },
  {
   "item": "목차와 별지서식 20 제안요구사항 수용 조견표 첨부(41개, ○/X, RFP 번호·쪽)",
   "ref": "RFP Ⅴ-1-나, 별지서식 20 주",
   "check_method": "자동(추적표 대조)",
   "status": "미확인"
  },
  {
   "item": "영문 약어표 제공",
   "ref": "RFP Ⅴ-1-나",
   "check_method": "자동(약어 추출 대조)",
   "status": "미확인"
  },
  {
   "item": "모호 표현('사용 가능하다', '할 수 있다', '고려하고 있다') 0건, 계량 가능 항목 계량화",
   "ref": "RFP Ⅴ-1-나",
   "check_method": "자동(표현 검사)",
   "status": "미확인"
  },
  {
   "item": "별지서식 1·2·3·5·6·7·21 사용",
   "ref": "붙임3",
   "check_method": "자동(서식 존재 확인)",
   "status": "미확인"
  },
  {
   "item": "별지서식 22 정량적평가지표 자가진단표 작성·제출",
   "ref": "RFP Ⅳ-3-가-2)",
   "check_method": "고객 확인",
   "status": "미확인"
  },
  {
   "item": "증거서류 표지 원본/사본 표시, 사본 원본대조필 날인, 참고서식 외 증거는 원본에만 별첨",
   "ref": "RFP Ⅴ-1-나",
   "check_method": "고객 확인",
   "status": "미확인"
  },
  {
   "item": "평가관련 증명서류 별권(원본·사본 각 1부)",
   "ref": "RFP Ⅳ-2 ⑭",
   "check_method": "고객 확인",
   "status": "미확인"
  },
  {
   "item": "제안서 9부(원본 1, 평가본 8, 평가본 요약서 8) — 원본 제출 시점 C-09 회신 반영",
   "ref": "RFP Ⅳ-2 ⑫",
   "check_method": "고객 확인",
   "status": "미확인"
  },
  {
   "item": "평가본 PDF 제출, 보안설정(복사방지·출력해상도)",
   "ref": "RFP Ⅳ-2",
   "check_method": "고객 확인",
   "status": "미확인"
  },
  {
   "item": "제본하지 않고 3hole 바인더 권고",
   "ref": "RFP Ⅴ-1-나",
   "check_method": "고객 확인",
   "status": "미확인"
  },
  {
   "item": "제안서 공문 첨부·대표자 인감 날인(미날인 시 불인정), 가격입찰서 봉인·인감",
   "ref": "RFP Ⅳ-2 특이사항, ⑬",
   "check_method": "고객 확인",
   "status": "미확인"
  },
  {
   "item": "나라장터 가격 투찰 후 제출, 영등포구청 총무과 방문 제출(우편·이메일 불가)",
   "ref": "RFP Ⅳ-2",
   "check_method": "고객 확인",
   "status": "미확인"
  },
  {
   "item": "입찰참가 서류 ①~⑪(공문, 별지서식 8, 사업자등록증·SW사업자 확인서, 정보통신공사업 등록증, 법인등기·인감, 직접생산증명서, 서약서 3종, 완납증명, 중소기업확인서 등)",
   "ref": "RFP Ⅳ-2 ①~⑪",
   "check_method": "고객 확인",
   "status": "미확인"
  },
  {
   "item": "제출 마감 일시 — 공고문 확인",
   "ref": "RFP Ⅳ-2",
   "check_method": "고객 확인",
   "status": "미확인"
  },
  {
   "item": "하도급 시 별지서식 14·15 제출(현재 계획 없음, 클리닝 해당 여부 확인)",
   "ref": "PMR-002",
   "check_method": "고객 확인",
   "status": "미확인"
  },
  {
   "item": "유사실적 '수행중' 표기, 1억원 미만(부가세 제외) 제외",
   "ref": "별지서식 3 주",
   "check_method": "자동 + 고객 확인",
   "status": "미확인"
  },
  {
   "item": "발표: PM 직접 발표(재직증명서·신분증), 3인 이내, 동영상 불허, 20분+질의 10분",
   "ref": "RFP Ⅳ-3-다",
   "check_method": "고객 확인",
   "status": "미확인"
  },
  {
   "item": "다른 기관명·사업명 잔존 0건(실적 소개 제외)",
   "ref": "system 금지 4",
   "check_method": "자동(문자열 검사)",
   "status": "미확인"
  },
  {
   "item": "발주기관 담당자 성명·연락처 미포함",
   "ref": "system 3.6",
   "check_method": "자동(문자열 검사)",
   "status": "미확인"
  }
 ],
 "customer_confirm_list": [
  {
   "section": "Ⅰ-1",
   "item": "신용평가기관명",
   "format": "기관명 텍스트 + 등급확인서 PDF",
   "why": "별지서식 2·정량 경영상태 증빙(신용등급 BBB0 기관 미기재)",
   "priority": "권장"
  },
  {
   "section": "Ⅰ-1",
   "item": "소프트웨어사업자 일반현황 관리 확인서의 업종 분야",
   "format": "확인서 사본",
   "why": "참가자격 '컴퓨터관련서비스사업' 일치 확인",
   "priority": "권장"
  },
  {
   "section": "Ⅰ-3",
   "item": "P1 계약금액의 부가가치세 포함 여부",
   "format": "예/아니오 + 실적증명원 사본",
   "why": "정량 '수행실적 금액' 3.0점/2.7점 구간 결정",
   "priority": "필수"
  },
  {
   "section": "Ⅰ-3",
   "item": "P3 범위에 DBMS·상용 S/W 포함 여부",
   "format": "예/아니오 + 과업 범위 문서",
   "why": "유사사업 정의(서버·DB·상용SW 포함) 충족 판단",
   "priority": "권장"
  },
  {
   "section": "Ⅰ-3",
   "item": "P2 준공일(2025-02-28) 기준 실적증명원 발급본",
   "format": "PDF",
   "why": "최근 3년 준공 인정 확인",
   "priority": "권장"
  },
  {
   "section": "Ⅱ-2",
   "item": "사업비 외 추가비용 발생 항목 유무와 금액",
   "format": "항목별 금액(원)",
   "why": "MAR-001-15 명시 의무",
   "priority": "필수"
  },
  {
   "section": "Ⅱ-3",
   "item": "SLA 월간 보고서 샘플(비식별)",
   "format": "PDF 2~3쪽",
   "why": "W-02 입증 자료",
   "priority": "권장"
  },
  {
   "section": "Ⅱ-3",
   "item": "P1 장애복구시간 집계 근거 자료",
   "format": "집계표 XLSX",
   "why": "R12 근거 짝: 2시간 40분 수치",
   "priority": "권장"
  },
  {
   "section": "Ⅲ-2",
   "item": "현장 열람 결과: 서버·스토리지·스위치·백업장비 제조사·모델·OS 버전",
   "format": "목록 XLSX(열람 메모 기반)",
   "why": "분야별 담당 배정과 점검 항목 구체화",
   "priority": "필수"
  },
  {
   "section": "Ⅲ-2",
   "item": "상용 S/W 20종 제품명·버전·제조사 기술지원 종료일",
   "format": "목록 XLSX",
   "why": "제품군별 방안·EOS 위험 식별",
   "priority": "권장"
  },
  {
   "section": "Ⅲ-2",
   "item": "상용 보안 S/W·미들웨어 전담자(R11·R12) 지정",
   "format": "역할·등급·자격·경력",
   "why": "MHR-001 '분야별 전담 1명 이상' 충족",
   "priority": "필수"
  },
  {
   "section": "Ⅲ-3",
   "item": "야간·휴일 당직 인원 수와 순번 방식",
   "format": "숫자 + 순번 규칙",
   "why": "365일 24시간 대응 실현 근거",
   "priority": "권장"
  },
  {
   "section": "Ⅲ-3",
   "item": "출동 거점에서 영등포구청까지 이동시간(평일 주간·야간)",
   "format": "분 단위",
   "why": "2시간 도착 실현 가능성 입증",
   "priority": "필수"
  },
  {
   "section": "Ⅲ-4",
   "item": "대체 운영용 예비 서버·스위치 보유 여부와 사양",
   "format": "목록(장비 유형·사양·수량)",
   "why": "MAR-008-04 대체 운영 체계 입증",
   "priority": "필수"
  },
  {
   "section": "Ⅲ-4",
   "item": "IBM 서버·스토리지·백업장비·SAN 스위치 부품 수급 경로",
   "format": "협약서 또는 견적 회신",
   "why": "6시간 복구 실현 근거",
   "priority": "필수"
  },
  {
   "section": "Ⅲ-4",
   "item": "부품공급 협약서 사본(HP·Dell)",
   "format": "PDF",
   "why": "4시간 공급 근거",
   "priority": "필수"
  },
  {
   "section": "Ⅲ-5",
   "item": "월간 SLA 보고서 양식 샘플(비식별)",
   "format": "PDF 또는 XLSX",
   "why": "W-02 입증, 표 Ⅲ-5-1 측정 데이터 근거",
   "priority": "권장"
  },
  {
   "section": "Ⅲ-5",
   "item": "평균 장애복구시간 목표치 승인",
   "format": "승인/수정 값",
   "why": "RFP보다 엄격한 약속(제안서=계약)",
   "priority": "권장"
  },
  {
   "section": "Ⅲ-6",
   "item": "기존 자원관리 문서 양식(인수 후 확보)",
   "format": "현행 양식 파일",
   "why": "개선안 작성 근거 — 착수 시 확인",
   "priority": "권장"
  },
  {
   "section": "Ⅲ-6",
   "item": "전산실 클리닝 전문업체 활용 시 하도급 해당 여부",
   "format": "판단 결과",
   "why": "PMR-002·Ⅳ-7과 정합",
   "priority": "권장"
  },
  {
   "section": "Ⅲ-7",
   "item": "투입 도구의 라이선스 형태(오픈소스 라이선스명 등)",
   "format": "목록",
   "why": "COR-003 정품 사용 입증",
   "priority": "권장"
  },
  {
   "section": "Ⅳ-3",
   "item": "ITSQF 직무 분류(역할별)",
   "format": "역할별 직무명",
   "why": "별지서식 5 필수 기재",
   "priority": "권장"
  },
  {
   "section": "Ⅳ-3",
   "item": "비상연락 순번표(당직 인원)",
   "format": "역할 기준 순번",
   "why": "MHR-002 비근무시간 대응",
   "priority": "권장"
  },
  {
   "section": "Ⅳ-4",
   "item": "Dell 서버 담당(R04)의 제조사 자격 취득 계획 또는 자격 보유 대체인력",
   "format": "자격명·취득 예정일 또는 인력 이력",
   "why": "과업지시서 제9조① 자격증 소지 요건 — 미충족 시 인력 승인 거부 위험",
   "priority": "필수"
  },
  {
   "section": "Ⅳ-4",
   "item": "HPE·IBM 서버 자격의 정확한 명칭·등급",
   "format": "자격증 사본",
   "why": "요건 충족·정량 자격 점수",
   "priority": "필수"
  },
  {
   "section": "Ⅳ-4",
   "item": "상용 보안 S/W(R11)·미들웨어(R12) 전담 인력",
   "format": "역할·등급·자격·경력",
   "why": "MHR-001-04 분야별 전담",
   "priority": "필수"
  },
  {
   "section": "Ⅳ-4",
   "item": "역할별 투입률(%)과 투입 기간",
   "format": "숫자",
   "why": "공수(MM) 산출, 별지서식 6",
   "priority": "필수"
  },
  {
   "section": "Ⅳ-4",
   "item": "KOSA 경력증명서·건강보험 자격득실 확인서",
   "format": "PDF",
   "why": "별지서식 6·7 증빙(허위 시 0점)",
   "priority": "필수"
  },
  {
   "section": "Ⅳ-5",
   "item": "보안관리 책임자 지정자(역할 R10 적합 여부)와 직위",
   "format": "역할·직위(성명은 원본 전용)",
   "why": "SER-001-03 제안서 기재 의무",
   "priority": "필수"
  },
  {
   "section": "Ⅳ-5",
   "item": "검증된 삭제 S/W·디가우징 수행 수단",
   "format": "도구 유형 또는 외부업체",
   "why": "붙임10 3-가, SER-005",
   "priority": "권장"
  },
  {
   "section": "Ⅳ-5",
   "item": "최종 산출물 보안 취약점 점검 수행 주체·도구",
   "format": "내부 인력 또는 외부 전문가",
   "why": "붙임11 ④ (C-12)",
   "priority": "권장"
  },
  {
   "section": "Ⅳ-6",
   "item": "현장 열람 결과 기반 노후 장비·EOS 목록",
   "format": "목록 XLSX",
   "why": "위험 매트릭스 구체화",
   "priority": "필수"
  },
  {
   "section": "Ⅳ-7",
   "item": "오라클 기술지원확약서 발급 가능 여부(제조사 확인)",
   "format": "예/아니오 + 발급 예정일",
   "why": "계약 후 14일 내 제출 의무",
   "priority": "필수"
  },
  {
   "section": "Ⅳ-7",
   "item": "Tibero·JEUS/WebTob 기술지원확약서 발급 가능 여부",
   "format": "예/아니오",
   "why": "과업지시서 제5조② — 미확보 시 착수 서류 미비(blocking)",
   "priority": "필수"
  },
  {
   "section": "Ⅳ-7",
   "item": "전산실 클리닝 외부업체 활용 시 하도급 계획서 제출 여부",
   "format": "결정",
   "why": "별지서식 14 제출 여부",
   "priority": "권장"
  },
  {
   "section": "Ⅴ-1",
   "item": "교육 강사 역할과 과정별 시간·횟수 승인",
   "format": "역할·시간·횟수",
   "why": "비용 수반 약속(교재·강사)",
   "priority": "권장"
  },
  {
   "section": "Ⅴ-1",
   "item": "가상화 교육 담당 자격(VCP-DCV 보유 역할) 확인",
   "format": "자격증 사본",
   "why": "가상화 과정 신뢰도",
   "priority": "권장"
  },
  {
   "section": "Ⅴ-2",
   "item": "영업배상책임보험 가입 여부·보상한도",
   "format": "보험증권 사본 또는 가입 예정",
   "why": "PMR-005-02 사고·손해 대비 조치",
   "priority": "권장"
  },
  {
   "section": "Ⅴ-2",
   "item": "협력사별 책임 범위 합의(부품 총판·클리닝 업체)",
   "format": "협약서 조항",
   "why": "제안사·협력사 구분 기재",
   "priority": "권장"
  },
  {
   "section": "Ⅶ-1",
   "item": "추가 제안 4건 채택·제공조건(무상/유상) 승인",
   "format": "건별 승인",
   "why": "제안서=계약 효력, 비용 수반",
   "priority": "권장"
  },
  {
   "section": "Ⅳ-5·§",
   "item": "평가본 익명 처리용 회사 식별어 전체 목록(도메인·제품 브랜드 포함)",
   "format": "단어 목록",
   "why": "익명 위반 자동 검사",
   "priority": "필수"
  },
  {
   "section": "전체",
   "item": "비용 수반 약속 10건 승인 여부(ledger.commitments_needing_approval)",
   "format": "건별 승인/삭제",
   "why": "제안서는 계약과 동일 효력 [RFP Ⅴ-1-가]",
   "priority": "필수"
  }
 ],
 "agency_questions": [
  {
   "question": "MAR-002·MAR-009는 '2시간 이내 장애조치 착수', 과업지시서 제17조①은 '통보 후 2시간 이내 현장 도착'으로 규정되어 있습니다. 원격 조치로 2시간 이내 복구가 완료된 경우에도 현장 도착 의무가 적용되는지 확인 부탁드립니다.",
   "ref": "MAR-002 / MAR-009(통보받은 경우 2시간 이내에 장애조치에 착수) / 과업지시서 제17조①",
   "reason": "장애 대응 2시간 기준의 의미(착수 vs 현장 도착) (C-01)"
  },
  {
   "question": "과업지시서 제17조①의 '통보 후 6시간 이내'와 '현장 도착 후 4시간 이내'가 동시에 적용되어, 둘 중 먼저 도래하는 시각을 복구 기한으로 보는 것이 맞는지, 원격 복구 건(현장 미도착)은 6시간 기준만 적용되는지 확인 부탁드립니다.",
   "ref": "MAR-002 / 과업지시서 제17조①",
   "reason": "장애복구 완료 시간 기준(6시간 vs 도착 후 4시간) (C-02)"
  },
  {
   "question": "장애복구의 정의(제2조4, 1시간), 복구시간 산정(제18조②, 24시간), 용역 지연·미비(제19조②, 4시간)의 재발 판정 기간이 다릅니다. SLA 측정과 위약금 산정 시 적용할 기준을 확인 부탁드립니다.",
   "ref": "과업지시서 제2조4 / 과업지시서 제18조② / 제19조②",
   "reason": "장애 재발 판정 시간(1시간 vs 24시간 vs 4시간) (C-03)"
  },
  {
   "question": "MAR-003은 대상을 'DBMS 및 상용 S/W 등 24종'으로 기재하고 있으나 붙임1 기준 DBMS·상용S/W는 22종입니다. 붙임1 목록 외 추가 상용 S/W가 있는지 확인 부탁드립니다.",
   "ref": "MAR-003 / 붙임1, Ⅰ-3",
   "reason": "MAR-003 상용 S/W 대상 수량 (C-04)"
  },
  {
   "question": "붙임1 연번14 L4 스위치(홈페이지)의 유지관리기간이 공란입니다. 2027. 1.~2028. 12. 전 기간 대상인지, 일부 기간(예: 교체 예정)인지 확인 부탁드립니다.",
   "ref": "붙임1 연번14 / 붙임1",
   "reason": "L4 스위치(홈페이지) 유지관리기간 공란 (C-05)"
  },
  {
   "question": "MHR-001은 '제조사 기술자격 또는 이에 준하는 전문성'을, 과업지시서 제9조①은 '제조업체 발급 시스템관리자 관련 기술자격증 소지자'를 요구합니다. 제조사 자격증이 없더라도 해당 제조사 장비 유지관리 경력으로 '준하는 전문성'을 인정하는지, 인정 시 증빙 방법을 알려주시기 바랍니다.",
   "ref": "MHR-001 / 과업지시서 제9조①",
   "reason": "서버·Oracle 인력 자격 요건의 엄격도 (C-06)"
  },
  {
   "question": "요구사항은 '원격 조치'를 언급하나 붙임10은 외부에서 내부 정보시스템으로의 원격 접속을 금지하고 별표1은 유지보수 시 원격작업을 중대 위규로 정하고 있습니다. 허용되는 원격 조치의 범위(전화 기술지도, 발주기관 통제 원격지원 도구 등)를 알려주시기 바랍니다.",
   "ref": "MAR-002, MAR-003, MAR-004, MAR-009 / 붙임10 2-3-타, 붙임11 별표1",
   "reason": "원격조치 허용 여부(원격 접속 금지 조항과 충돌) (C-07)"
  },
  {
   "question": "SER-001은 보안관리 책임자의 성명·직위를 제안서에 기재하도록 하고, 평가본은 제안사 식별정보를 제외하도록 되어 있습니다. 평가본에 참여인력(보안관리 책임자 포함) 성명을 기재해도 되는지, OOO 처리해야 하는지 알려주시기 바랍니다.",
   "ref": "SER-001 / Ⅴ-1-나",
   "reason": "보안관리 책임자 성명 기재 vs 평가본 익명 (C-08)"
  },
  {
   "question": "제출서류 ⑫는 원본 1부를 포함한 9부 제출로, 같은 항목 주석은 원본을 최종 계약업체에 한하여 제출로 안내하고 있습니다. 입찰 시 원본 제출 여부와 평가본 PDF 제출 매체(USB 등)를 알려주시기 바랍니다.",
   "ref": "Ⅳ-2 ⑫ / Ⅳ-2 ⑫ 주",
   "reason": "제안서 원본 제출 시점 (C-09)"
  },
  {
   "question": "평가본 요약서가 필수 제출물인지, 발표자료(PT)를 요약서로 갈음할 수 있는지, 발표자료도 70페이지·흑백 조건이 적용되는지 알려주시기 바랍니다.",
   "ref": "Ⅳ-2 ⑫ / Ⅴ-1-나",
   "reason": "평가본 요약서 필수 여부와 요약서=발표자료 여부 (C-10)"
  },
  {
   "question": "붙임11 ④의 '사업 최종 산출물 보안 취약점 점검'이 유지관리 사업에서 어떤 산출물(운영 문서, 응용 S/W 수정 소스 등)을 대상으로 하는지 알려주시기 바랍니다.",
   "ref": "SER-001 산출정보 / 붙임11 ④",
   "reason": "보안취약점 점검 의무 수준 (C-12)"
  },
  {
   "question": "MAR-003의 오라클 DBMS·WEB/WAS·Tibero 제조사 유지관리 계약(2027. 1.~2028. 12.)이 본 사업비에 포함되어 계약상대자가 체결·비용 부담하는 것인지, 발주기관 별도 계약에 대한 관리 지원인지 확인 부탁드립니다.",
   "ref": "MAR-003 / MAR-001",
   "reason": "제조사 유지관리 계약(Oracle·Tibero·WEB/WAS) 비용 부담 주체 (C-13)"
  },
  {
   "question": "제안서 목차(붙임2)는 'Ⅶ. 기타', 작성지침(붙임3)은 'Ⅵ. 기타'로 되어 있습니다. 장 번호를 Ⅵ으로 작성해도 되는지 알려주시기 바랍니다.",
   "ref": "붙임2 / 붙임3",
   "reason": "추가 제안 장 번호(Ⅶ vs Ⅵ) (C-14)"
  },
  {
   "question": "계약 효력이 2027. 1. 1. 이후 발생하므로, 기존 사업자로부터의 인수를 2026년 12월 중 사전에 진행할 수 있는지(현장 열람·자료 인수) 알려주시기 바랍니다.",
   "ref": "PMR-007 / Ⅱ-4",
   "reason": "인수인계 기간·대상 문언(착수 인수 기간) (C-15)"
  },
  {
   "question": "영문 약어표와 제안요구사항 수용 조견표가 본문 200페이지 분량 산정에 포함되는지 알려주시기 바랍니다.",
   "ref": "RFP Ⅴ-1-나",
   "reason": "분량 배분(front_matter_counted)"
  },
  {
   "question": "정량평가 '정보보안 관련 CISSP, CISA, CISM 등'에 국내 정보보안기사 자격이 포함되는지 알려주시기 바랍니다.",
   "ref": "붙임6 1)",
   "reason": "참여인력 기술상태 점수"
  },
  {
   "question": "SLA 관리지표 초안을 제안서에 제시해도 되는지, 현행 SLA 지표·과거 측정 결과를 공개해 주실 수 있는지 알려주시기 바랍니다.",
   "ref": "PMR-010",
   "reason": "Ⅲ-5 목표치 설정"
  },
  {
   "question": "기술적용계획표(붙임13/별지서식 19)와 확약서(별지서식 11)를 제안 시 제출해야 하는지 알려주시기 바랍니다.",
   "ref": "붙임13, 별지서식 11·19",
   "reason": "제출서류 목록(Ⅳ-2)에 명시되지 않음"
  }
 ],
 "stage1_summary_md": "> ※ 본 문서는 가상 회사 예시 데이터로 작성한 샘플입니다. 실제 회사·인력·실적이 아닙니다.\n## 1단계 확인본: 2027~2028년 영등포구 정보시스템 통합유지관리 용역\n- 목차: 붙임2 그대로 6개 장 27개 절(§ 조견표 포함). 'Ⅶ. 기타' 장 번호는 붙임3(Ⅵ)과 달라 발주기관에 질의, 회신 전 붙임2 표기 유지.\n- 평가항목 15개 모두 전담 절 1개 지정. 전략 및 방법론(10점)은 전용 장이 없어 Ⅱ-1(대상사업 이해도)·Ⅱ-2(추진전략 및 수행방법)가 받습니다.\n- Win theme: W-01 통보 후 2시간 도착·6시간 복구를 시간표로 지킴 / W-02 SLA 월간 수치 보고로 2027 하반기 평가 대비 / W-03 40종 분야별 정·부 담당과 7일 내 기록.\n\n| 장 | 정성 배점 | 배정 쪽수 |\n|---|---|---|\n| §. 목차 | - | 8 |\n| Ⅰ. 제안사 일반현황 | - | 10 |\n| Ⅱ. 제안개요 | 10 | 18 |\n| Ⅲ. 기술 부문 | 30 | 76 |\n| Ⅳ. 사업관리 부문 | 15 | 36 |\n| Ⅴ. 사업지원 부문 | 10 | 19 |\n| Ⅶ. 기타 | 5 | 9 |\n| 합계(가용 180쪽) | 70 | 176 |\n\n준비할 자료 상위 10개(필수):\n1. [Ⅰ-3] P1 계약금액의 부가가치세 포함 여부 — 예/아니오 + 실적증명원 사본\n2. [Ⅱ-2] 사업비 외 추가비용 발생 항목 유무와 금액 — 항목별 금액(원)\n3. [Ⅲ-2] 현장 열람 결과: 서버·스토리지·스위치·백업장비 제조사·모델·OS 버전 — 목록 XLSX(열람 메모 기반)\n4. [Ⅲ-2] 상용 보안 S/W·미들웨어 전담자(R11·R12) 지정 — 역할·등급·자격·경력\n5. [Ⅲ-3] 출동 거점에서 영등포구청까지 이동시간(평일 주간·야간) — 분 단위\n6. [Ⅲ-4] 대체 운영용 예비 서버·스위치 보유 여부와 사양 — 목록(장비 유형·사양·수량)\n7. [Ⅲ-4] IBM 서버·스토리지·백업장비·SAN 스위치 부품 수급 경로 — 협약서 또는 견적 회신\n8. [Ⅲ-4] 부품공급 협약서 사본(HP·Dell) — PDF\n9. [Ⅳ-4] Dell 서버 담당(R04)의 제조사 자격 취득 계획 또는 자격 보유 대체인력 — 자격명·취득 예정일 또는 인력 이력\n10. [Ⅳ-4] HPE·IBM 서버 자격의 정확한 명칭·등급 — 자격증 사본\n\n발주기관 질의 18건: 2시간 착수/도착·6시간/4시간 복구 기준, 원격조치 허용 범위, 제조사 유지관리 계약 비용 포함 여부, 평가본 성명 기재, 원본·요약서 제출, 장 번호 등.",
 "_self_check": {
  "errors": [],
  "req_ids_traced": 148,
  "rfp_ids": 41,
  "imp_ids": 107,
  "points_sum": 70.0,
  "pages_sum": 176,
  "usable": 180
 }
}
```
