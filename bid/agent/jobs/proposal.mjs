// ai_proposal {proposal_id, phase: preview|draft}
//   preview: rfp.md + 회사자료 → 01_analyze, 02_outline → proposals.preview (status preview_ready)
//   draft  : 저장해 둔 분석·목차 → 03~07 → 사실 확인 → proposal.docx 등 → R2 prop/<id>/ (status done)
// 입력 찾기:
//   - 제안서 정보: GET /api/agent/proposal/:id?job= (Worker 에 아직 없으면 null → 로컬 link.json, 회사자료 없이 진행·경고)
//   - rfp.md: 로컬 보관소(extract_text 가 남김) → R2 txt/<bid>/rfp.md (권한이 있을 때)
//   - preview 결과(state): 로컬 → R2 prop/<id>/state.md
// 보내기 전 개인정보 지우기(redact). 사용자가 취소하면(proposal 409 또는 하트비트 cancel) 바로 멈춘다.
import { join } from "node:path";
import { readFileSync, existsSync, writeFileSync, mkdirSync } from "node:fs";
import { JobError, CancelError, withCost, readJson, writeJson, store } from "./common.mjs";
import { redact, redactDeep } from "../lib/redact.mjs";
import { makeRunner, runPreview, runDraft } from "../pipeline/proposal.mjs";
import { assemble } from "../pipeline/assemble.mjs";
import { attachHosts } from "./attachments.mjs";
import { EngineError } from "../engines/common.mjs";

const ENGINE_MSG = {
  refusal: "AI 가 이 제안요청서의 처리를 거절했습니다. 내용을 확인해 주세요.",
  truncated: "AI 출력이 길이 한도에서 잘렸습니다. 분량 배율을 줄여 다시 요청해 주세요.",
  budget: "단계 비용 한도를 넘었습니다. 관리자에게 문의해 주세요.",
  auth: "AI 키 설정에 문제가 있습니다. 관리자에게 문의해 주세요.",
  unavailable: "AI 엔진을 쓸 수 없습니다. 관리자에게 문의해 주세요.",
  format: "AI 출력 형식이 맞지 않아 멈췄습니다. 다시 요청해 주세요.",
};

const parseMaybe = (v, d) => { if (v && typeof v === "object") return v; try { return v ? JSON.parse(v) : d; } catch { return d; } };

export async function aiProposal(ctx) {
  const { job, api, log } = ctx;
  const pid = String(job.payload?.proposal_id || "");
  const phase = job.payload?.phase === "draft" ? "draft" : "preview";
  if (!/^[a-f0-9]{32}$/.test(pid)) throw new JobError("잘못된 제안서 id");
  const st = store(ctx.dataDir);
  const pdir = st.propDir(pid);
  mkdirSync(pdir, { recursive: true });

  // 진행 상황 보고. 409 {cancel} 이면 취소
  const update = async (body) => {
    try { await api.proposalUpdate(pid, { job_id: job.id, ...body }); }
    catch (e) {
      if (e.status === 409) throw new CancelError("사용자가 제안서 작성을 취소했습니다");
      log.warn("proposal", `상태 보고 실패: ${e.message}`);
    }
  };
  let cost = 0, runner = null; // runner.cost: 이 작업에서 실제로 쓴 비용 (실패해도 알린다)
  try {
    // 1) 엔진
    const sel = ctx.engine(ctx.settings);
    if (!sel.engine) throw new JobError(`AI 엔진이 없습니다: ${sel.reason}`, { code: "engine" });
    if (sel.notice) log.warn("proposal", sel.notice);

    // 2) 입력
    const info = await api.proposalGet(pid, job.id).catch(() => null);
    const link = readJson(join(pdir, "link.json"), {}) || {};
    const bidId = info?.proposal?.bid_id || link.bid_id || "";
    let profile = parseMaybe(info?.proposal?.profile_snap, null);
    const options = parseMaybe(info?.proposal?.options, {}) || {};
    if (!profile) { profile = {}; log.warn("proposal", "회사자료를 받지 못했습니다 (Worker 에 GET /api/agent/proposal/:id 가 아직 없음). 회사자료 없이 씁니다."); }
    let rfpMd = "";
    for (const f of [join(pdir, "rfp.md"), bidId ? st.rfp(bidId) : ""]) if (f && existsSync(f)) { rfpMd = readFileSync(f, "utf8"); break; }
    if (!rfpMd && bidId) { const b = await api.getFile(`txt/${bidId}/rfp.md`, job.id).catch(() => null); if (b) rfpMd = b.toString("utf8"); }
    if (!rfpMd) throw new JobError("제안요청서 글을 찾지 못했습니다. 제안요청서를 직접 올려 주세요.", { code: "no_text" });

    // 3) 개인정보 지우기
    const r1 = redact(rfpMd);
    const r2 = redactDeep(profile);
    log.info("proposal", `개인정보 지움: 제안요청서 ${r1.count}건, 회사자료 ${r2.count}건`);
    const inputs = { rfpMd: r1.text, attachmentsText: "", profile: r2.value, options: { length_scale: options.length_scale ?? 1.0, notes: redact(String(options.notes || "")).text } };

    const overrides = ctx.prompts?.()?.files || {};
    runner = makeRunner({
      engine: sel.engine, model: sel.model, overrides, promptDir: ctx.promptDir, jobDir: ctx.workDir, signal: ctx.signal, log,
      stepBudgetUsd: Number(ctx.settings.ai_step_budget_usd) || 0,
      onStep: (name) => ctx.progress(`${phase} ${name}`),
    });

    // 4) 미리보기
    let state = readJson(join(pdir, "state.json"));
    if (!state && phase === "draft") {
      const b = await api.getFile(`prop/${pid}/state.md`, job.id).catch(() => null);
      if (b) state = parseMaybe(b.toString("utf8"), null);
    }
    if (phase === "preview" || !state?.analysis) {
      await update({ status: "running", stage: "제안요청서 분석" });
      const pv = await runPreview(runner, inputs);
      state = { analysis: pv.analysis, outline: pv.outline, cost: runner.cost, engine: sel.name, model: sel.model, at: new Date().toISOString(), bid_id: bidId };
      writeJson(join(pdir, "state.json"), state);
      await api.putFile(`prop/${pid}/state.md`, Buffer.from(JSON.stringify(state), "utf8"), job.id).catch((e) => log.warn("proposal", `state 저장 실패(R2): ${e.message}`));
      if (phase === "preview") {
        cost = runner.cost;
        await update({ status: "preview_ready", stage: "목차 확인 대기", preview: { ...pv.preview, engine: sel.name, model: sel.model }, cost_usd: round(cost) });
        return { result: { proposal_id: pid, phase, sections: pv.preview.chapters.reduce((s, c) => s + c.sections.length, 0), calls: runner.calls }, cost_usd: cost };
      }
    }

    // 5) 초안
    await update({ status: "drafting", stage: "본문 작성" });
    let lastStage = "";
    const draft = await runDraft(runner, state, inputs, {
      parallel: sel.engine.parallel || 1, allowHosts: attachHosts(ctx),
      onProgress: (s) => { ctx.progress(s); if (s !== lastStage) { lastStage = s; update({ stage: s.slice(0, 100) }).catch(() => {}); } },
    });
    const out = assemble(draft, state, { proposalId: pid, engine: sel.name, model: sel.model });
    await update({ stage: "파일 올리는 중" });
    const files = [];
    for (const f of out.files) {
      const key = `prop/${pid}/${f.name}`;
      writeFileSync(join(pdir, f.name), f.buf);
      try { await api.putFile(key, f.buf, job.id); files.push({ name: f.name, key, size: f.buf.length }); }
      catch (e) { log.warn("proposal", `${f.name} 올리기 실패: ${e.message}`); }
    }
    if (!files.length) throw new JobError("결과 파일을 올리지 못했습니다 (파일 저장소 R2 설정을 확인해 주세요). PC 의 data\\proposals 폴더에는 남아 있습니다.", { retryable: true });
    cost = (state.cost || 0) + runner.cost;
    await update({ status: "done", stage: "완료", files, cost_usd: round(cost) });
    return { result: { proposal_id: pid, phase, files: files.map((f) => f.name), ...out.summary, calls: runner.calls }, result_key: files[0]?.key || null, cost_usd: runner.cost };
  } catch (e) {
    if (e instanceof CancelError || ctx.signal?.aborted) throw withCost(e instanceof CancelError ? e : new CancelError(), runner?.cost);
    const msg = e instanceof EngineError ? (ENGINE_MSG[e.code] || `AI 호출 실패: ${e.message}`) : e instanceof JobError ? e.message : `처리 중 오류: ${String(e.message || e).slice(0, 200)}`;
    const retryable = e instanceof EngineError ? !!e.retryable : e instanceof JobError ? e.retryable : true;
    if (!retryable) await update({ status: "failed", stage: "실패", error: msg.slice(0, 300) }).catch(() => {});
    throw withCost(new JobError(msg, { retryable, code: e.code || "" }), runner?.cost);
  }
}

const round = (n) => Math.round((Number(n) || 0) * 10000) / 10000;
