// 시험용 엔진: 비용 0, 네트워크 없음. 단계별로 형식에 맞는 고정 결과를 낸다.
// 일부러 근거 없는 숫자 하나("37% 단축")와 허용되지 않은 링크 하나를 넣는다 → 사실 확인이 표시하는지 시험한다.

const ANALYSIS = {
  meta: { project_name: "시험 정보시스템 통합유지관리", agency: "시험기관 정보화담당관", contract_method: "협상에 의한 계약", period: { text: "계약일로부터 12개월", months: 12 }, budget: { total_text: "금 300,000,000원(부가세 포함)", total_krw: 300000000 } },
  requirements: [
    { id: "MAR-001", category: "유지관리", name: "정기점검", definition: "월 1회 정기점검을 수행한다", ref: "Ⅲ-1" },
    { id: "MAR-002", category: "유지관리", name: "장애 대응", definition: "장애 통보 후 2시간 이내 현장 도착", ref: "Ⅲ-2" },
    { id: "SER-001", category: "보안", name: "보안 준수", definition: "기관 보안 지침을 준수한다", ref: "Ⅲ-3" },
  ],
  evaluation: { qualitative: { groups: [{ group: "기술 부문", group_points: 30, items: [{ name: "유지관리 방안", element: "점검·장애 대응의 구체성" }, { name: "보안 관리", element: "보안 대책" }] }] } },
  writing_rules: { page_limit: { body_pages: 50 } },
  eligibility_check: [{ requirement: "소프트웨어사업자 신고", company_status: "확인필요" }],
  key_numbers: [{ label: "장애 현장 도착", value: "2시간 이내", ref: "Ⅲ-2" }],
  win_themes: [{ id: "W-01", theme: "장애 2시간 내 도착 보장" }],
  open_questions: [{ to: "발주기관", question: "상주 인원 수 확인" }],
};

const OUTLINE = {
  page_budget: { limit: 50, usable: 45 },
  win_themes: [{ id: "W-01", theme: "장애 2시간 내 도착 보장" }],
  chapters: [
    { no: "Ⅰ", title: "사업 이해", sections: [{ id: "Ⅰ-1", no: "1", title: "사업 개요", type: "overview", requirements_primary: [], target_chars: 1500, head_message_draft: "12개월 동안 안정 운영" }] },
    { no: "Ⅱ", title: "기술 부문", sections: [
      { id: "Ⅱ-1", no: "1", title: "유지관리 방안", type: "method", requirements_primary: ["MAR-001", "MAR-002"], target_chars: 3000, head_message_draft: "월 1회 점검과 2시간 내 도착" },
      { id: "Ⅱ-2", no: "2", title: "보안 관리", type: "management", requirements_primary: ["SER-001"], target_chars: 2000, head_message_draft: "기관 보안 지침 준수" },
    ] },
  ],
  traceability_skeleton: [
    { no: 1, req_id: "MAR-001", req_name: "정기점검", acceptance: "수용(○)", primary_section: "Ⅱ-1" },
    { no: 2, req_id: "MAR-002", req_name: "장애 대응", acceptance: "수용(○)", primary_section: "Ⅱ-1" },
    { no: 3, req_id: "SER-001", req_name: "보안 준수", acceptance: "수용(○)", primary_section: "Ⅱ-2" },
  ],
  ledger: { cycles: [{ activity: "정기점검", cycle: "월 1회", ref_or_basis: "Ⅲ-1" }] },
  customer_confirm_list: [{ section: "Ⅱ-1", item: "상주 인력 명단", priority: "필수" }],
  stage1_summary_md: "## 1단계 요약\n\n- 목차: 2장 3절\n- 핵심 주제: 장애 2시간 내 도착 보장\n- 준비할 자료: 상주 인력 명단",
};

function section(meta = {}) {
  const id = meta.id || "Ⅱ-1";
  const reqs = meta.requirements_primary || [];
  const md = `## ${meta.no || "1"}. ${meta.title || "유지관리 방안"}\n\n**헤드메시지: 월 1회 정기점검과 장애 통보 후 2시간 이내 도착으로 운영을 지킵니다.**\n\n`
    + `당사는 정기점검을 월 1회 수행합니다 [RFP Ⅲ-1]. 장애는 통보 후 2시간 이내에 현장에 도착합니다 [RFP Ⅲ-2].\n\n`
    + `과거 유사 사업에서 응답 시간을 37% 단축했습니다.\n\n`
    + `자세한 내용은 [참고 자료](https://example.com/x) 를 봅니다.\n\n`
    + `| 구분 | 내용 |\n| --- | --- |\n| 정기점검 | 월 1회 |\n| 장애 도착 | 2시간 이내 |\n\n`
    + `투입 인력: [확인 필요: 상주 인력 명단]\n`;
  const delta = { ledger_additions: [], requirements_covered: reqs.map((r) => ({ id: r, where: id, status: "수용", summary: "반영" })), confirm_items: [{ section: id, placeholder: "[확인 필요: 상주 인력 명단]", item: "상주 인력 명단" }], commitments: [] };
  return `${md}\n<!-- LEDGER_DELTA -->\n${JSON.stringify(delta)}`;
}

const VERIFY = {
  verdict: { pass: true, total_score: 24, max_score: 30, summary: "치명 문제 없음" },
  findings: [{ fid: "F-001", severity: "중대", rule: "A6", location: "Ⅱ-1", quote: "37% 단축", problem: "근거 없는 수치", fix: "수치를 지우거나 [확인 필요] 로 바꾼다" }],
  traceability_final: [
    { no: 1, req_id: "MAR-001", req_name: "정기점검", acceptance: "○", proposal_content: "월 1회 정기점검", section: "Ⅱ-1" },
    { no: 2, req_id: "MAR-002", req_name: "장애 대응", acceptance: "○", proposal_content: "2시간 이내 도착", section: "Ⅱ-1" },
    { no: 3, req_id: "SER-001", req_name: "보안 준수", acceptance: "○", proposal_content: "보안 지침 준수", section: "Ⅱ-2" },
  ],
  customer_confirm_list: [{ section: "Ⅱ-1", item: "상주 인력 명단", priority: "필수", blocking: true }],
};

function revise(meta = {}) {
  // 지적을 반영했다고 하지만 시험을 위해 숫자는 그대로 둔다 (사실 확인 단계가 잡아야 한다)
  return `${section(meta).split("<!-- LEDGER_DELTA -->")[0].trim()}\n\n<!-- REVISION_LOG -->\n${JSON.stringify({ applied: [{ fid: "F-001", action: "수정" }], not_applied: [] })}`;
}

const DECK = "# 제안설명 장표 설계서 — 시험 정보시스템 통합유지관리\n\n## S01. 2시간 내 도착 보장\n\n- 월 1회 정기점검\n";
const QNA = "# 예상 질의응답 및 협상 대비 — 시험 정보시스템 통합유지관리\n\n## 2. 예상 질의응답\n\n- 질문: 상주 인원은? 답변: [확인 필요: 상주 인원]\n";

// 공고 요약: 받은 글에서 주제 낱말이 있는 줄을 골라 그대로 t·q 로 쓴다 (늘 같은 결과, 검증을 통과하는 모양)
const SUMMARY_PICK = [
  ["who", /참가\s*자격|신고한\s*업체|실적/], ["docs", /제출|서류/], ["schedule", /일시|마감|개찰|설명회/], ["money", /사업비|금액|추정가격|기간/],
  ["score", /배점|평가/], ["risk", /지체상금|보증금|하자|해지/], ["work", /과업|점검|납품|도착|범위/],
];
export function mockSummary(prompt) {
  const src = /<첨부글 id="([0-9a-f]+)">\n([\s\S]*?)\n<\/첨부글 id="\1">/.exec(String(prompt))?.[2] || "";
  const by = new Map(SUMMARY_PICK.map(([k]) => [k, []]));
  let f = "";
  for (const line of src.split("\n")) {
    const h = /^### 문서 \d+: (.+)$/.exec(line);
    if (h) { f = h[1]; continue; }
    let q = line.replace(/\|/g, " ").replace(/\s+/g, " ").trim();
    if (q.length > 120) q = q.slice(0, 120).replace(/\s\S*$/, "");
    if (q.replace(/\s/g, "").length < 6 || /\[(?:성명|전화번호 삭제|이메일 삭제)\]|중간 생략|https?:|유리|불리|추천/.test(q)) continue;
    const key = SUMMARY_PICK.find(([, re]) => re.test(q))?.[0];
    if (key && by.get(key).length < 3) by.get(key).push({ t: q, q, f });
  }
  return { overview: "시험용 가짜 요약입니다. 실제 AI 가 쓴 글이 아닙니다.", sections: [...by].filter(([, items]) => items.length).map(([key, items]) => ({ key, items })), check: ["시험용 결과입니다. 원문을 확인해 주세요."] };
}

export class MockEngine {
  constructor({ delayMs = 0 } = {}) { this.name = "mock"; this.parallel = 2; this.delayMs = delayMs; this.calls = []; }
  async run({ step, meta, signal, model = "mock", context = "", instruction = "" }) {
    this.calls.push(step);
    if (this.delayMs) await new Promise((r, j) => { const t = setTimeout(r, this.delayMs); signal?.addEventListener("abort", () => { clearTimeout(t); j(Object.assign(new Error("취소됨"), { code: "aborted" })); }, { once: true }); });
    if (signal?.aborted) throw Object.assign(new Error("취소됨"), { code: "aborted" });
    const text = {
      "01_analyze": () => JSON.stringify(ANALYSIS), "02_outline": () => JSON.stringify(OUTLINE), "03_section": () => section(meta),
      "04_verify": () => JSON.stringify(VERIFY), "05_revise": () => revise(meta), "06_deck": () => DECK, "07_qna": () => QNA,
      "10_summary": () => JSON.stringify(mockSummary(`${context}\n${instruction}`)),
    }[step]?.() ?? "";
    return { text, cost_usd: 0, model, stop_reason: "end_turn" };
  }
}
