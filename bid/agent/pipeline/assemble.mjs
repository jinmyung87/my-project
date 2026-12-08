// 조립: 초안 결과 → 파일들 (명세 3.6 step 7).
//   proposal.docx : 표지, 목차, 장·절 본문, 부록(요구사항 추적표, 평가항목 대응표, 확인 목록)
//   draft.md      : 같은 내용의 Markdown
//   deck.md, qna.md : 발표 장표 설계서, 예상 질의응답
//   trace.xlsx    : 추적표, 확인 목록, 근거 없음 목록
// 모든 파일에 "AI 초안 – 검토 전 제출 금지" 문구가 들어간다.
import { buildDocx, WATERMARK } from "../lib/docx.mjs";
import { buildXlsx } from "../lib/xlsx.mjs";

const cell = (v) => String(v ?? "").replace(/\|/g, "\\|").replace(/[\r\n]+/g, " ").trim();
const mdTable = (head, rows) => rows.length ? [`| ${head.map(cell).join(" | ")} |`, `| ${head.map(() => "---").join(" | ")} |`, ...rows.map((r) => `| ${r.map(cell).join(" | ")} |`)].join("\n") : "(없음)";

export function traceRows(verify, outline) {
  const src = Array.isArray(verify?.traceability_final) && verify.traceability_final.length ? verify.traceability_final : outline?.traceability_skeleton || [];
  return src.map((t, i) => [t.no ?? i + 1, t.req_id, t.req_name, t.acceptance, t.proposal_content ?? "", t.section ?? t.primary_section ?? ""]);
}

export function evalRows(analysis) {
  const out = [];
  for (const g of analysis?.evaluation?.qualitative?.groups || []) for (const it of g.items || []) out.push([g.group, g.group_points ?? "", it.name, it.points ?? "", it.element ?? ""]);
  for (const it of analysis?.evaluation?.quantitative?.items || []) out.push(["정량", "", it.name, it.points ?? "", it.element ?? it.method ?? ""]);
  return out;
}

export function confirmRows(verify, outline, fact) {
  const out = [];
  for (const c of verify?.customer_confirm_list || outline?.customer_confirm_list || []) out.push(["확인 필요", c.section ?? "", c.item ?? c.placeholder ?? "", c.priority ?? ""]);
  for (const f of fact?.flagged || []) out.push(["근거 없음", f.where ?? "", `${f.kind}: ${f.value} — ${f.context ?? ""}`, "필수"]);
  for (const f of fact?.commitments || []) out.push(["약속(고객 승인 필요)", f.where ?? "", `${f.value} — ${f.context ?? ""}`, "필수"]);
  return out;
}

/**
 * draft: runDraft 결과, state: { analysis, outline }, info: { proposalId, engine, model, cost }
 * → { files: [{ name, buf, type }], draftMd }
 */
export const MOCK_NOTICE = "시험용 가짜 결과입니다. 운영자가 AI 엔진을 시험 모드(mock)로 두었습니다. 실제 제안요청서 내용이 아닙니다.";
export function assemble(draft, state, info = {}) {
  const { analysis, outline } = state;
  const meta = analysis?.meta || {};
  const title = String(meta.project_name || "제안서 초안").slice(0, 200);
  const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);

  // 장 머리 + 절 본문
  const bodyParts = [];
  let lastCh = null;
  for (const s of draft.sections) {
    if (s.spec.chapter_no !== lastCh) { bodyParts.push({ md: `# ${s.spec.chapter_no}. ${s.spec.chapter_title || ""}`, pageBreakBefore: lastCh !== null }); lastCh = s.spec.chapter_no; }
    bodyParts.push({ md: s.md });
  }
  const trace = traceRows(draft.verify, outline);
  const evals = evalRows(analysis);
  const confirms = confirmRows(draft.verify, outline, draft.fact);
  const appendix = [
    { md: `# 부록 1. 요구사항 추적표\n\n${mdTable(["번호", "요구사항 ID", "요구사항 명", "수용", "제안 내용", "위치"], trace)}`, pageBreakBefore: true },
    { md: `# 부록 2. 평가항목 대응표\n\n${mdTable(["부문", "배점", "평가항목", "점수", "평가요소"], evals)}`, pageBreakBefore: true },
    { md: `# 부록 3. 확인 목록\n\n제출 전에 아래 항목을 꼭 확인해 주세요. ⟦근거 없음⟧ 표시는 제안요청서나 회사자료에서 찾지 못한 내용입니다.\n\n${mdTable(["구분", "위치", "내용", "중요도"], confirms)}`, pageBreakBefore: true },
  ];
  // 시험 엔진(mock)으로 만든 파일은 표지와 첫 줄에 '시험용 가짜 결과' 라고 적는다 (실제 제안요청서와 상관없는 내용)
  const isMock = String(info.engine || "") === "mock";
  const cover = [isMock && MOCK_NOTICE, meta.agency && `발주기관: ${meta.agency}`, `작성일: ${today}`, "이 문서는 AI 가 만든 초안입니다. 사실관계를 모두 확인한 뒤 쓰세요."].filter(Boolean);
  const docx = buildDocx({ title: isMock ? `[시험용] ${title}` : title, subtitle: isMock ? "시험용 가짜 결과" : "기술제안서 초안", coverLines: cover, toc: true, sections: [...bodyParts, ...appendix] });

  const head = `${isMock ? `> ${MOCK_NOTICE}\n\n` : ""}> ${WATERMARK}\n\n`;
  const draftMd = `${head}# ${title}\n\n${bodyParts.map((p) => p.md).join("\n\n")}\n\n${appendix.map((p) => p.md).join("\n\n")}\n`;
  const xlsx = buildXlsx([
    { name: "요구사항 추적표", rows: [["번호", "요구사항 ID", "요구사항 명", "수용", "제안 내용", "위치"], ...trace] },
    { name: "확인 목록", rows: [["구분", "위치", "내용", "중요도"], ...confirms] },
    { name: "평가항목", rows: [["부문", "배점", "평가항목", "점수", "평가요소"], ...evals] },
  ]);
  const files = [
    { name: "proposal.docx", buf: docx, type: "docx" },
    { name: "draft.md", buf: Buffer.from(draftMd, "utf8"), type: "md" },
    { name: "deck.md", buf: Buffer.from(`${head}${draft.deck}\n`, "utf8"), type: "md" },
    { name: "qna.md", buf: Buffer.from(`${head}${draft.qna}\n`, "utf8"), type: "md" },
    { name: "trace.xlsx", buf: xlsx, type: "xlsx" },
  ];
  return { files, draftMd, summary: { sections: draft.sections.length, revised: draft.revised.length, flagged: draft.fact.flagged.length, commitments: draft.fact.commitments.length, links_removed: draft.fact.links_removed, confirm_items: confirms.length, estimated_pages: draft.checks.estimated_pages } };
}
