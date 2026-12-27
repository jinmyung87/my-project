// ai_summary {bid_id}: 공고 첨부 글 → 항목마다 원문 인용이 붙은 요약 → PUT /api/agent/bids/<bid_id>/summary
// 앞 작업: fetch_attachments {bid_id, summary:true} → extract_text {bid_id, summary:true} (Worker 가 잇는다)
// 요약은 공고마다 하나이고 모든 사용자가 함께 본다. 그래서
//   - 사용자가 올린 파일이 섞인 글(제안서 작업이 만든 rfp.md)은 쓰지 않고 공고 첨부에서 다시 뽑는다.
//   - 담당자 이름·전화·이메일은 보내기 전에 지운다. 확인하지 못한 항목은 저장하지 않는다.
// 글 찾기: 로컬 보관소 → R2 txt/<bid>/rfp.md → 로컬에 있는 첨부에서 바로 뽑기 → 없으면 no_text
// 모델: 설정 ai_summary_model (없으면 가장 싼 SUMMARY_MODEL). 엔진·인증·단계 예산은 제안서와 같은 설정을 쓴다.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { JobError, CancelError, withCost, readJson, store } from "./common.mjs";
import { extractBidParts, notesOf } from "./attachments.mjs";
import { buildRfpMd } from "../extract/index.mjs";
import { loadPrompt } from "../lib/prompts.mjs";
import { EngineError, MODELS, SUMMARY_MODEL, PRICES, promptTokens } from "../engines/common.mjs";
import { STEP, UPLOAD_RE, MIN_TEXT_CHARS, prepareDocs, selectText, sourceLimit, runSummary } from "../pipeline/summary.mjs";

const ENGINE_MSG = {
  refusal: "AI 가 이 첨부 글의 처리를 거절했습니다.",
  truncated: "AI 출력이 길이 한도에서 잘렸습니다.",
  budget: "단계 비용 한도(ai_step_budget_usd)를 넘었습니다.",
  auth: "AI 키 설정에 문제가 있습니다. 관리자 화면의 키를 확인해 주세요.",
  unavailable: "AI 엔진을 쓸 수 없습니다.",
  format: "AI 출력 형식이 두 번 모두 맞지 않아 요약을 저장하지 않았습니다.",
};
const PUT_TRIES = 3;
const round = (n) => Math.round((Number(n) || 0) * 10000) / 10000;
const chars = (docs) => docs.reduce((s, d) => s + d.text.replace(/\s+/g, "").length, 0);

/** 공고 첨부만으로 된 글. → { md, seen: 첨부 목록, about: 글에 든 것과 못 든 것 (attachments.mjs 의 notesOf. 옛 글이면 null) } (글이 없으면 md 는 "") */
async function loadText(ctx, bidId) {
  const { api, job, log } = ctx;
  const st = store(ctx.dataDir);
  const man = readJson(st.manifest(bidId));
  let seen = (man?.list || []).map((x) => ({ n: x.name, status: x.status }));
  if (!seen.length) {
    try { const a = (await api.bidGet(bidId, job.id))?.attach; seen = (typeof a === "string" ? JSON.parse(a) : a || []).map((x) => ({ n: x?.n, status: "" })); }
    catch (e) { log.warn("summary", `첨부 이름을 받지 못했습니다: ${e.message}`); }
  }
  seen = seen.filter((x) => x.n);

  let mixed = false;
  const usable = (md) => { if (!md.trim()) return false; if (UPLOAD_RE.test(md)) { mixed = true; return false; } return true; };
  if (existsSync(st.rfp(bidId))) { const md = readFileSync(st.rfp(bidId), "utf8"); if (usable(md)) return { md, seen, about: readJson(st.notes(bidId)) }; }
  let b = null, denied = "";
  try { b = await api.getFile(`txt/${bidId}/rfp.md`, job.id); }
  catch (e) {
    // 저장소가 없는 설치(503)는 "없음" 으로 본다. 권한 없음(403)과 잠깐의 오류를 "읽을 글 없음" 으로 저장하지 않는다
    if (e.status === 403) denied = e.message;
    else if (e.status !== 503) throw new JobError(`첨부 글을 받지 못했습니다: ${e.message}`, { retryable: true });
  }
  if (b) {
    const md = b.toString("utf8");
    if (usable(md)) { let about = null; try { about = JSON.parse((await api.getFile(`txt/${bidId}/rfp.json`, job.id))?.toString("utf8") || "null"); } catch {} return { md, seen, about }; }
  }

  if ((man?.list || []).some((x) => x.file && existsSync(x.file))) {
    log.info("summary", `${bidId}: ${mixed ? "사용자가 올린 파일이 섞인 글이라" : "뽑아 둔 글이 없어"} 첨부에서 다시 뽑습니다`);
    const { parts, lost } = await extractBidParts(ctx, bidId, man, join(ctx.workDir, "extract"));
    return { md: buildRfpMd(parts).md, seen, about: notesOf(parts, lost) };
  }
  if (denied) throw new JobError(`사이트가 이 작업에 첨부 글 읽기를 허용하지 않았습니다: ${denied}`, { code: "denied" });
  if (mixed) throw new JobError("뽑아 둔 글에 사용자가 올린 파일이 섞여 있어 요약에 쓰지 않았습니다. 첨부 받기부터 다시 해 주세요.", { code: "mixed_text" });
  return { md: "", seen, about: null };
}

const UNREAD = {
  blocked: "허용되지 않은 형식이나 주소라 받지 않았습니다",
  failed: "내려받지 못했습니다",
  fetched: "글을 뽑지 못했습니다 (스캔한 그림이거나 암호가 걸린 파일일 수 있습니다)",
};
// 글을 뽑을 때 파일마다 적어 둔 상태 (ZIP 은 안에 든 파일마다)
const PART = { ocr_needed: "스캔한 그림으로 보여 글자를 읽지 못했습니다", encrypted: "암호가 걸려 있어 읽지 못했습니다", blocked: "파일 형식이 이름과 달라 읽지 않았습니다", failed: "글을 뽑지 못했습니다", format: "읽을 수 없는 파일 형식입니다", lost: "내려받지 못했습니다" };
const TOO_LONG = "분량이 많아 읽지 않았습니다";
/** 화면에 보여 줄 파일 목록: 무엇을 읽었고 무엇을 못 읽었는지. files: 파일마다의 상태(notesOf), cut: 글을 뽑을 때 한도를 넘어 뒷부분이 잘렸음 */
export function fileNotes(selDocs, seen, clean = (s) => s, { files = [], cut = false } = {}) {
  const out = selDocs.map((d) => ({ n: d.name, used: d.used, why: !d.text ? "읽을 글이 거의 없습니다" : !d.used ? "분량이 많아 이번 요약에서는 읽지 않았습니다" : d.tailCut ? "길어서 앞부분만 읽었습니다" : d.partial ? "길어서 중요한 부분만 읽었습니다" : "전체를 읽었습니다" }));
  const name = (n) => clean(String(n).replace(/[\r\n#]/g, " ").slice(0, 200).trim()), inside = (x, n) => x.n === n || x.n.startsWith(`${n} › `);
  const parts = (Array.isArray(files) ? files : []).filter((p) => p?.n).map((p) => ({ n: name(p.n), s: p.s }));
  for (const s of seen) {
    const n = name(s.n), own = parts.filter((p) => inside(p, n));
    for (const p of own) if (!out.some((x) => x.n === p.n)) out.push({ n: p.n, used: false, why: p.s === "extracted" ? (cut ? TOO_LONG : "읽을 글이 거의 없습니다") : PART[p.s] || PART.failed });
    if (!own.length && !out.some((x) => inside(x, n))) out.push({ n, used: false, why: cut && s.status === "fetched" ? TOO_LONG : UNREAD[s.status] || "읽지 못했습니다" });
  }
  return out.slice(0, 60);
}

/** 저장. 404·501 은 옛 Worker, 409 는 취소, 잠깐의 오류는 몇 번 더 해 본다 (AI 를 다시 부르지 않게) */
async function save(ctx, bidId, body) {
  for (let k = 1; ; k++) {
    try { return await ctx.api.putSummary(bidId, { job_id: ctx.job.id, ...body }); }
    catch (e) {
      if (e.status === 409 || ctx.signal?.aborted) throw new CancelError("요약 작업이 취소되었습니다");
      if (e.status === 404 || e.status === 501) throw new JobError("사이트(Worker)가 아직 AI 공고 요약 저장을 지원하지 않습니다. 사이트를 먼저 업데이트해 주세요.", { code: "old_worker" });
      const again = !e.status || e.status === 429 || e.status >= 500;
      if (!again || k >= PUT_TRIES) throw new JobError(`요약을 저장하지 못했습니다: ${e.message}`, { retryable: again });
      await new Promise((r) => setTimeout(r, Math.min(ctx.cfg.POLL_MS, 5000) * k));
    }
  }
}

export async function aiSummary(ctx) {
  const { job, log, settings } = ctx;
  const bidId = String(job.payload?.bid_id || "");
  if (!/^[A-Za-z0-9:_-]{1,64}$/.test(bidId)) throw new JobError("잘못된 공고 id");
  let cost = 0; // 이 작업이 AI 에 쓴 비용. 저장에 실패하거나 취소돼도 알린다
  try {
    // 1) 글
    ctx.progress("요약: 첨부 글 읽는 중");
    const { md, seen, about } = await loadText(ctx, bidId);
    const prep = prepareDocs(md, seen.map((x) => x.n));
    const cleanName = (n) => prepareDocs(`# ${n}\n\n.`).docs[0]?.name || n;
    const more = { files: about?.files, cut: prep.cut }, missed = about ? about.missed === true : seen.some((x) => x.status === "failed");
    log.info("summary", `${bidId}: 문서 ${prep.docs.length}개, 개인정보 지움 ${prep.redacted}건`);
    if (chars(prep.docs) < MIN_TEXT_CHARS) {
      const files = fileNotes(prep.docs.map((d) => ({ ...d, text: "", used: false })), seen, cleanName, more);
      // 이 PC 에 첨부도 글도 없어 상태를 모르는 것도 '읽을 글이 없음'이라고 하지 않는다 (missed 면 Worker 가 다시 요청할 수 있는 실패로 적는다)
      await save(ctx, bidId, { status: "no_text", v: 1, data: null, model: null, engine: null, files, truncated: false, missed: missed || (!md && (!seen.length || seen.some((x) => !x.status))), chars: 0 });
      return { result: { status: "no_text", items: 0, dropped: 0 }, cost_usd: 0 };
    }

    // 2) 엔진 (제안서와 같은 선택. 모델만 요약용)
    const want = MODELS.includes(settings.ai_summary_model) ? settings.ai_summary_model : SUMMARY_MODEL;
    const sel = ctx.engine({ ...settings, ai_model: want });
    if (!sel.engine) throw new JobError(`AI 엔진이 없습니다: ${sel.reason}`, { code: "engine" });
    if (sel.notice) log.warn("summary", sel.notice);

    // 3) 고르기 → 모델 → 검증
    const template = loadPrompt(STEP, ctx.prompts?.()?.files || {}, ctx.promptDir).text;
    const limit = sourceLimit(template);
    if (limit < 10000) throw new JobError("프롬프트 10_summary.md 가 너무 깁니다. 관리자 화면에서 줄여 주세요.", { code: "prompt" });
    const picked = selectText(prep.docs, limit);
    const r = await runSummary({
      engine: sel.engine, model: sel.model, template, sel: picked, signal: ctx.signal, jobDir: ctx.workDir, log,
      stepBudgetUsd: Number(settings.ai_step_budget_usd) || 0,
      onStep: (n) => ctx.progress(`요약: AI 가 정리하는 중${n > 1 ? " (다시)" : ""}`),
    });
    cost = r.cost;
    if (ctx.signal?.aborted) throw new CancelError();
    const tokens = r.usage ? promptTokens(r.usage) : 0;
    log.info("summary", `${bidId}: 보낸 글 ${picked.chars}자${tokens ? ` (프롬프트 ${tokens}토큰)` : ""}, 항목 ${r.items}개, 버림 ${r.dropped}개, 호출 ${r.calls}번, $${round(r.cost)}`);
    const tier = PRICES[r.model]?.long?.over;
    if (tier && tokens > tier) log.warn("summary", `프롬프트가 ${tier}토큰을 넘어 비싼 요금이 적용되었습니다. pipeline/summary.mjs 의 MAX_SOURCE_CHARS 를 줄여 주세요.`);

    // 4) 저장
    ctx.progress("요약: 저장하는 중");
    await save(ctx, bidId, { status: "done", v: 1, data: r.data, model: r.model, engine: sel.name, files: fileNotes(picked.docs, seen, cleanName, more), truncated: picked.truncated || prep.cut, missed, chars: picked.chars });
    return { result: { status: "done", items: r.items, dropped: r.dropped }, cost_usd: r.cost };
  } catch (e) {
    cost = Number(e.cost_usd) || cost;
    if (e instanceof CancelError || ctx.signal?.aborted) throw withCost(e instanceof CancelError ? e : new CancelError(), cost);
    if (cost > 0) log.warn("summary", `${bidId}: 실패했지만 비용 $${round(cost)} 가 들었습니다`);
    if (e instanceof JobError) throw withCost(e, cost);
    if (!(e instanceof EngineError)) throw withCost(new JobError(`처리 중 오류: ${String(e.message || e).slice(0, 200)}`, { retryable: true }), cost);
    // 형식·근거 실패는 이미 한 번 다시 해 본 것이다 → Worker 가 또 넣지 않게 한다 (비용)
    const retryable = !!e.retryable && e.code !== "format" && e.code !== "grounding";
    throw withCost(new JobError(e.code === "grounding" ? `요약을 저장하지 않았습니다. ${e.message}` : ENGINE_MSG[e.code] || `AI 호출 실패: ${e.message}`, { retryable, code: e.code }), cost);
  }
}
