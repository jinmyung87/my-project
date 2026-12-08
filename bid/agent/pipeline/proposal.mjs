// 제안서 파이프라인 (명세 3.6, 프롬프트 파일 01~07 순서).
//   preview : 01_analyze → 02_outline → 미리보기 객체 (사용자가 승인)
//   draft   : 03_section (절마다, API 는 4개씩 병렬, CLI 는 1개씩) → 코드 자동 검사 → 04_verify
//             → 05_revise (치명·중대 지적이 있는 절만, 최대 MAX_REVISE 절) → 06_deck → 07_qna
//             → 사실 확인(코드) → 조립(assemble.mjs)
// 이 파일은 Worker·파일 입출력을 하지 않는다 (jobs/ai_proposal.mjs 가 한다). 그래서 시험하기 쉽다.
import { loadPrompt, fillPrompt } from "../lib/prompts.mjs";
import { readStepOutput, EngineError } from "../engines/common.mjs";
import { factCheck } from "../lib/factcheck.mjs";

export const MAX_REVISE = 6;
export const PROFILE_MAX = 40000;
export const PREVIEW_MAX = 480 * 1024;
const CHARS_PER_PAGE = 1800;

const J = (v) => JSON.stringify(v ?? null, null, 1);

/** 단계 실행기: 프롬프트 읽기 → 채우기 → 엔진 → 형식 검사(1번 다시 시도). 비용을 모은다 */
export function makeRunner({ engine, model, overrides = {}, promptDir, jobDir, signal, log, stepBudgetUsd = 0, onStep }) {
  const sys = loadPrompt("system", overrides, promptDir).text;
  const r = {
    cost: 0, calls: 0, sources: {},
    async step(name, vars, meta = {}) {
      const p = loadPrompt(name, overrides, promptDir);
      r.sources[name] = p.source;
      const { context, instruction } = fillPrompt(p.text, vars);
      let lastErr;
      for (let attempt = 1; attempt <= 2; attempt++) {
        if (signal?.aborted) throw new EngineError("aborted", "취소됨");
        onStep?.(name, meta);
        let out;
        try {
          out = await engine.run({ step: name, meta, model, system: sys, context, instruction, signal, jobDir });
        } catch (e) {
          r.cost += Number(e.cost_usd) || 0;
          throw e;
        }
        r.calls++;
        r.cost += Number(out.cost_usd) || 0;
        if (stepBudgetUsd > 0 && out.cost_usd > stepBudgetUsd) log?.warn("pipeline", `${name}: 한 단계 비용 $${out.cost_usd.toFixed(2)} 가 단계 예산 $${stepBudgetUsd} 를 넘었습니다`);
        try { return readStepOutput(name, out.text); }
        catch (e) { lastErr = e; log?.warn("pipeline", `${name}: 출력 형식 오류, 다시 시도 (${attempt}/2): ${e.message}`); }
      }
      throw lastErr;
    },
  };
  return r;
}

/** 프로필을 40k 자 안으로 (실적·인력 목록부터 줄인다) */
export function capProfile(profile, max = PROFILE_MAX) {
  let s = J(profile || {});
  if (s.length <= max) return s;
  const p = structuredClone(profile || {});
  for (const k of ["records", "projects", "personnel", "staff", "certifications", "patents"]) {
    while (Array.isArray(p[k]) && p[k].length > 3 && J(p).length > max) p[k].pop();
  }
  s = J(p);
  return s.length <= max ? s : s.slice(0, max) + "\n[알림: 회사자료가 길어 뒷부분을 잘랐습니다]";
}

/** 목차에서 절 목록 (장 정보 포함) */
export function sectionsOf(outline) {
  const out = [];
  for (const ch of outline?.chapters || []) {
    for (const s of ch.sections || []) out.push({ ...s, id: String(s.id || `${ch.no}-${s.no}`), chapter_no: ch.no, chapter_title: ch.title });
  }
  return out;
}

// ------------------------------------------------------------------ preview

/**
 * inputs: { rfpMd, attachmentsText, profile, options: { length_scale, notes } }
 * → { analysis, outline, preview }
 */
export async function runPreview(runner, inputs) {
  const profileJson = capProfile(inputs.profile);
  const a = await runner.step("01_analyze", { RFP_TEXT: inputs.rfpMd || "", ATTACHMENTS_TEXT: inputs.attachmentsText || "(없음)", COMPANY_PROFILE_JSON: profileJson });
  const analysis = a.json;
  const o = await runner.step("02_outline", {
    ANALYSIS_JSON: J(analysis), COMPANY_PROFILE_JSON: profileJson,
    LENGTH_SCALE: String(inputs.options?.length_scale ?? "1.0"), CUSTOMER_NOTES: String(inputs.options?.notes || "(없음)").slice(0, 4000),
  });
  const outline = o.json;
  if (!sectionsOf(outline).length) throw new EngineError("format", "02_outline: 절이 하나도 없습니다", { retryable: true });
  return { analysis, outline, preview: makePreview(analysis, outline) };
}

/** 사용자에게 보여 줄 미리보기 (Worker 가 textContent 로 그린다). 512KB 를 넘지 않게 줄인다 */
export function makePreview(analysis, outline) {
  const pv = {
    v: 1,
    meta: analysis.meta || {},
    summary_md: String(outline.stage1_summary_md || ""),
    requirements: (analysis.requirements || []).map((r) => ({ id: r.id, category: r.category, name: r.name, ref: r.ref })),
    evaluation: analysis.evaluation || null,
    eligibility: analysis.eligibility_check || [],
    writing_rules: analysis.writing_rules || null,
    win_themes: outline.win_themes || analysis.win_themes || [],
    chapters: (outline.chapters || []).map((c) => ({ no: c.no, title: c.title, sections: (c.sections || []).map((s) => ({ id: s.id, no: s.no, title: s.title, requirements_primary: s.requirements_primary || [], target_chars: s.target_chars, head_message_draft: s.head_message_draft })) })),
    confirm_list: outline.customer_confirm_list || [],
    open_questions: analysis.open_questions || [],
    page_budget: outline.page_budget || null,
  };
  const drop = ["evaluation", "writing_rules", "open_questions", "requirements"];
  while (JSON.stringify(pv).length > PREVIEW_MAX && drop.length) pv[drop.shift()] = null;
  return pv;
}

// ------------------------------------------------------------------ draft

/** 동시 실행 n 개로 제한 */
export async function pool(items, n, fn) {
  const out = new Array(items.length);
  let i = 0;
  const workers = Array.from({ length: Math.max(1, Math.min(n, items.length)) }, async () => {
    while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); }
  });
  await Promise.all(workers);
  return out;
}

/** 원장 합치기: 배열 항목은 이어 붙이고 같은 값은 뺀다 */
export function mergeLedger(base, adds) {
  const out = structuredClone(base || {});
  if (Array.isArray(adds)) { out.additions = [...(out.additions || []), ...adds]; return out; }
  for (const [k, v] of Object.entries(adds || {})) {
    if (Array.isArray(v)) {
      const seen = new Set((out[k] || []).map((x) => JSON.stringify(x)));
      out[k] = [...(out[k] || []), ...v.filter((x) => !seen.has(JSON.stringify(x)))];
    } else if (v && typeof v === "object") out[k] = { ...(out[k] || {}), ...v };
    else if (v != null) out[k] = v;
  }
  return out;
}

/** 코드 자동 검사 (LLM 없음): 요구사항 누락, 분량, [확인 필요] 개수, 쪽수 추정 */
export function autoChecks(analysis, outline, sections) {
  const all = sections.map((s) => s.md).join("\n\n");
  const covered = new Set();
  for (const s of sections) for (const c of s.meta?.requirements_covered || []) if (c?.id) covered.add(String(c.id));
  const reqs = (analysis.requirements || []).map((r) => String(r.id || "")).filter(Boolean);
  const missing = reqs.filter((id) => !covered.has(id) && !all.includes(id));
  const lengths = sections.map((s) => ({ id: s.spec.id, target: Number(s.spec.target_chars) || null, actual: s.md.replace(/\s+/g, "").length }));
  const short = lengths.filter((l) => l.target && l.actual < l.target * 0.6).map((l) => l.id);
  const long = lengths.filter((l) => l.target && l.actual > l.target * 1.5).map((l) => l.id);
  const pages = Math.ceil(all.replace(/\s+/g, "").length / CHARS_PER_PAGE);
  const limit = Number(outline.page_budget?.limit ?? analysis.writing_rules?.page_limit?.body_pages) || null;
  return {
    requirements_total: reqs.length, requirements_missing: missing,
    sections_short: short, sections_long: long, lengths,
    confirm_placeholders: (all.match(/\[확인 필요[^\]]*\]/g) || []).length,
    estimated_pages: pages, page_limit: limit, over_page_limit: !!(limit && pages > limit),
  };
}

const SEVERE = new Set(["치명", "중대"]);

/** 지적 → 절 id 별 묶음 (치명·중대만) */
export function findingsBySection(findings, sectionIds) {
  const map = new Map();
  for (const f of findings || []) {
    if (!SEVERE.has(String(f.severity || "").trim())) continue;
    const loc = String(f.location || "");
    const id = sectionIds.find((sid) => loc.includes(sid)) || null;
    if (!id) continue;
    if (!map.has(id)) map.set(id, []);
    map.get(id).push(f);
  }
  return map;
}

/**
 * state: { analysis, outline } (preview 결과)
 * inputs: { rfpMd, attachmentsText, profile, options }
 * → { sections:[{spec, md, meta}], ledger, checks, verify, deck, qna, fact, revised:[] }
 */
export async function runDraft(runner, state, inputs, { parallel = 1, allowHosts = ["www.g2b.go.kr"], onProgress } = {}) {
  const { analysis, outline } = state;
  const profileJson = capProfile(inputs.profile);
  const analysisJson = J(analysis);
  const winJson = J(outline.win_themes || analysis.win_themes || []);
  const specs = sectionsOf(outline);
  const baseLedger = outline.ledger || {};
  const ledgerJson = J(baseLedger);

  // 1) 절 작성 (병렬)
  let done = 0;
  const sections = await pool(specs, parallel, async (spec, k) => {
    const neighbors = [specs[k - 1], specs[k + 1]].filter(Boolean).map((s) => `- ${s.id} ${s.title}: ${s.head_message_draft || ""}`).join("\n") || "(없음)";
    const r = await runner.step("03_section", {
      SECTION_SPEC_JSON: J(spec), ANALYSIS_JSON: analysisJson, LEDGER_JSON: ledgerJson, COMPANY_PROFILE_JSON: profileJson,
      WIN_THEMES_JSON: winJson, NEIGHBOR_SUMMARIES: neighbors,
    }, spec);
    onProgress?.(`절 작성 ${++done}/${specs.length}`);
    return { spec, md: r.md, meta: r.meta || {} };
  });
  let ledger = baseLedger;
  for (const s of sections) ledger = mergeLedger(ledger, s.meta.ledger_additions);

  // 2) 코드 자동 검사 → 3) 검수
  const draftMd = () => sections.map((s) => s.md).join("\n\n");
  const checks = autoChecks(analysis, outline, sections);
  onProgress?.("검수");
  const v = await runner.step("04_verify", {
    DRAFT_MD: draftMd(), ANALYSIS_JSON: analysisJson, OUTLINE_JSON: J(outline), LEDGER_JSON: J(ledger),
    COMPANY_PROFILE_JSON: profileJson, AUTO_CHECKS_JSON: J(checks),
  });
  const verify = v.json;

  // 4) 고쳐 쓰기 (치명·중대 지적이 있는 절만)
  const bySec = findingsBySection(verify.findings, specs.map((s) => s.id));
  const targets = sections.filter((s) => bySec.has(s.spec.id)).slice(0, MAX_REVISE);
  const revised = [];
  await pool(targets, parallel, async (s) => {
    onProgress?.(`고쳐 쓰기 ${s.spec.id}`);
    const r = await runner.step("05_revise", {
      SECTION_MD: s.md, FINDINGS_JSON: J(bySec.get(s.spec.id)), LEDGER_JSON: J(ledger), ANALYSIS_JSON: analysisJson,
      COMPANY_PROFILE_JSON: profileJson, SECTION_SPEC_JSON: J(s.spec),
    }, s.spec);
    s.md = r.md;
    s.revision = r.meta || {};
    revised.push(s.spec.id);
  });

  // 5) 장표 설계서, 예상 질의응답
  onProgress?.("발표 자료");
  const finalMd = draftMd();
  const deck = (await runner.step("06_deck", { ANALYSIS_JSON: analysisJson, OUTLINE_JSON: J(outline), FINAL_PROPOSAL_MD: finalMd, LEDGER_JSON: J(ledger) })).md;
  onProgress?.("질의응답");
  const qna = (await runner.step("07_qna", { ANALYSIS_JSON: analysisJson, OUTLINE_JSON: J(outline), FINAL_PROPOSAL_MD: finalMd, VERIFY_JSON: J(verify), COMPANY_PROFILE_JSON: profileJson })).md;

  // 6) 사실 확인 (코드). 절마다 돌리고 결과를 모은다
  const srcs = { rfp: `${inputs.rfpMd || ""}\n${inputs.attachmentsText || ""}`, profile: inputs.profile || {}, extra: String(inputs.options?.notes || "") };
  const fact = { flagged: [], commitments: [], links_removed: 0, refs_replaced: 0, refs_missing: 0 };
  const check = (md, where) => {
    const r = factCheck(md, srcs, { allowHosts });
    fact.flagged.push(...r.flagged.map((f) => ({ ...f, where })));
    fact.commitments.push(...r.commitments.map((f) => ({ ...f, where })));
    fact.links_removed += r.links_removed; fact.refs_replaced += r.refs_replaced; fact.refs_missing += r.refs_missing;
    return r.text;
  };
  for (const s of sections) s.md = check(s.md, s.spec.id);
  const deckChecked = check(deck, "발표 자료");
  const qnaChecked = check(qna, "질의응답");
  return { sections, ledger, checks, verify, deck: deckChecked, qna: qnaChecked, fact, revised };
}
