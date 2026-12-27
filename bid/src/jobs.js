// [WS2] 작업 큐 (PC 에이전트가 가져가 처리하는 일)
// jobs 테이블은 WS0 의 migrations/0002_platform.sql 에 있다. 이 파일은 테이블을 바꾸지 않는다.
//
// 흐름: enqueue → (PC) claim → heartbeat … → complete | fail
//   - claim 은 UPDATE … RETURNING 한 문장이라 두 에이전트가 같은 일을 가져가지 못한다.
//   - 후속 작업은 고정 표 NEXT 로만 만든다. 에이전트가 보낸 result 의 type·payload 는 쓰지 않는다.
//   - 10분 넘게 하트비트가 없으면 requeueStale 이 다시 대기열에 넣는다 (시도 횟수를 다 쓰면 failed).
//   - 재시도 대기 시간은 backoffMs(attempts): 5분 → 20분 → 80분 … 최대 6시간.
// 시간은 모두 ISO 문자열(UTC). 함수마다 마지막 인자 now(Date)로 시각을 바꿔 시험할 수 있다.
import { getSetting, getSettings, warnOncePerDay, metaSet } from "./platform.js";
import { notifyAdmin } from "./notify-admin.js";
import { aiOverBudget } from "./admin-settings.js";
import { wantedHash } from "./summary-gate.js";
import { isSummaryJob, summaryWaiting, summaryStop, linkSummary, failSummary, reviveSummary, WHY } from "./summaries.js";

// ---------------------------------------------------------------- 상수
export const TYPES = ["backfill_g2b", "fetch_attachments", "extract_text", "ai_proposal", "ai_summary", "collect_agency", "collect_bidders", "compute_stats"];
export const STATUSES = ["queued", "running", "done", "failed", "canceled"];
export const G2B_SERVICES = ["bid", "scsbid", "cntrct", "prespec", "plan"];
// 조달청 API 이름 끝부분과 같다: 물품 Thng, 용역 Servc, 공사 Cnstwk, 외자 Frgcpt
export const G2B_KINDS = ["thng", "servc", "cnstwk", "frgcpt"];
export const KIND_LABEL = { thng: "물품", servc: "용역", cnstwk: "공사", frgcpt: "외자" };
export const AGENCY_SOURCES = ["lh", "d2b", "kogas", "kwater", "self", "bizinfo"];
export const PHASES = ["preview", "draft"];
export const STALE_MS = 10 * 60 * 1000;          // 하트비트 없이 10분이면 멈춘 것으로 본다
const STALE = "멈춤: 하트비트 없음";              // 그렇게 거둔 작업의 error 앞머리 (늦게 온 비용 보고를 알아보는 데 쓴다)
export const PAYLOAD_MAX = 4096;                 // payload JSON 최대 길이
export const RESULT_MAX = 65536;                 // result JSON 최대 길이
export const AGENT_OK_MS = 15 * 60 * 1000;       // hello 는 5분마다. 15분 안이면 정상
export const AGENT_DOWN_MS = 60 * 60 * 1000;     // 1시간 넘게 소식이 없으면 멈춤

const YM_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const DAY_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const PROPOSAL_RE = /^[a-f0-9]{32}$/;
export const BID_RE = /^[A-Za-z0-9:_-]{1,64}$/;
const JOB_ID_RE = /^[a-f0-9]{32}$/;
// R2 키 모양만 받는다: att|txt|prop/<id>/<파일>. 점으로 시작하는 이름(.. 포함)은 거절
const RESULT_KEY_RE = /^(att|txt|prop)\/[A-Za-z0-9:_-]{1,64}\/(?!\.)[A-Za-z0-9_.-]{1,60}$/;

// 재시도 대기 시간: attempts 는 지금까지 시도한 횟수(1부터)
export const backoffMs = (attempts) => Math.min(5 * 60 * 1000 * 4 ** Math.max(0, (attempts | 0) - 1), 6 * 60 * 60 * 1000);

const iso = (d) => (d instanceof Date ? d : new Date(d ?? Date.now())).toISOString();
const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
export const newJobId = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");

// ---------------------------------------------------------------- payload 검사
// 작업 종류별 허용 키. 표에 없는 키가 있으면 거절한다.
// 각 검사 함수는 문제가 없으면 "" , 있으면 오류 문장을 돌려준다.
const enumOf = (list) => (v) => (list.includes(v) ? "" : `허용 값: ${list.join(", ")}`);
const re = (r, what) => (v) => (typeof v === "string" && r.test(v) ? "" : `${what} 형식이 아닙니다`);
const SCHEMAS = {
  backfill_g2b: {
    required: ["service", "kind", "ym"],
    fields: { service: enumOf(G2B_SERVICES), kind: enumOf(G2B_KINDS), ym: re(YM_RE, "YYYY-MM") },
  },
  collect_bidders: {
    required: ["day"],
    fields: {
      day: re(DAY_RE, "YYYY-MM-DD"),
      cap: (v) => (isInt(v, 1, 100000) ? "" : "1~100000 정수여야 합니다"),
      mode: enumOf(["daily", "backfill"]),
    },
  },
  collect_agency: {
    required: ["source"],
    fields: { source: enumOf(AGENCY_SOURCES), day: re(DAY_RE, "YYYY-MM-DD") },
  },
  compute_stats: {
    required: [],
    oneOf: ["yms", "years"],
    fields: {
      yms: (v) => (Array.isArray(v) && v.length >= 1 && v.length <= 60 && v.every((x) => typeof x === "string" && YM_RE.test(x)) && new Set(v).size === v.length ? "" : "YYYY-MM 목록(1~60개, 중복 없음)이어야 합니다"),
      years: (v) => (isInt(v, 1, 5) ? "" : "1~5 정수여야 합니다"),
    },
  },
  // summary:true = [AI 공고 요약]을 만드는 묶음. 제안서 묶음과 섞지 않는다 (사용자가 올린 파일이 요약에 들어가지 않게)
  fetch_attachments: {
    required: ["bid_id"], notBoth: ["proposal_id", "summary"],
    fields: { bid_id: re(BID_RE, "공고 id"), proposal_id: re(PROPOSAL_RE, "제안서 id"), summary: (v) => (v === true ? "" : "true 만 됩니다") },
  },
  extract_text: {
    required: ["bid_id"], notBoth: ["proposal_id", "summary"],
    fields: { bid_id: re(BID_RE, "공고 id"), proposal_id: re(PROPOSAL_RE, "제안서 id"), summary: (v) => (v === true ? "" : "true 만 됩니다") },
  },
  ai_summary: { required: ["bid_id"], fields: { bid_id: re(BID_RE, "공고 id") } },
  ai_proposal: {
    required: ["proposal_id", "phase"],
    fields: { proposal_id: re(PROPOSAL_RE, "제안서 id"), phase: enumOf(PHASES) },
  },
};

/** 모양만 검사한다 (DB 를 보지 않는다). → { ok:true, payload } | { ok:false, error } */
export function validatePayload(type, payload) {
  const s = SCHEMAS[type];
  if (!s) return { ok: false, error: `알 수 없는 작업 종류: ${String(type).slice(0, 40)}` };
  if (typeof payload === "string") { try { payload = JSON.parse(payload); } catch { return { ok: false, error: "payload 가 JSON 이 아닙니다" }; } }
  if (payload == null) payload = {};
  if (!isObj(payload)) return { ok: false, error: "payload 는 객체여야 합니다" };
  for (const k of Object.keys(payload)) if (!(k in s.fields)) return { ok: false, error: `허용되지 않은 키: ${k.slice(0, 40)}` };
  for (const k of s.required) if (!(k in payload)) return { ok: false, error: `빠진 키: ${k}` };
  if (s.notBoth && s.notBoth.every((k) => k in payload)) return { ok: false, error: `${s.notBoth.join(", ")} 는 함께 쓸 수 없습니다` };
  if (s.oneOf && s.oneOf.filter((k) => k in payload).length !== 1) return { ok: false, error: `${s.oneOf.join(", ")} 중 하나만 있어야 합니다` };
  for (const [k, v] of Object.entries(payload)) {
    const err = s.fields[k](v);
    if (err) return { ok: false, error: `${k}: ${err}` };
  }
  const out = Object.fromEntries(Object.keys(payload).sort().map((k) => [k, payload[k]]));
  if (JSON.stringify(out).length > PAYLOAD_MAX) return { ok: false, error: "payload 가 너무 깁니다" };
  return { ok: true, payload: out };
}

/** 모양 + DB 검사 (proposal_id 가 실제로 있는지, 공고가 맞는지). enqueue 와 claim 이 쓴다. */
export async function checkPayload(env, type, payload) {
  const v = validatePayload(type, payload);
  if (!v.ok || !v.payload.proposal_id) return v;
  let row = null;
  try { row = await env.DB.prepare("SELECT id, bid_id FROM proposals WHERE id=?").bind(v.payload.proposal_id).first(); }
  catch { return { ok: false, error: "proposals 테이블을 읽을 수 없습니다" }; }
  if (!row) return { ok: false, error: "proposal_id: 없는 제안서입니다" };
  if (v.payload.bid_id && row.bid_id !== v.payload.bid_id) return { ok: false, error: "proposal_id: 다른 공고의 제안서입니다" };
  return v;
}

// ---------------------------------------------------------------- 넣기
/**
 * 작업을 넣는다. 같은 dedupe 값이 이미 있으면 새로 만들지 않고 그 id 를 돌려준다.
 * job = { type, payload, priority=5 (0~9, 클수록 먼저), dedupe?, run_after? (Date|ISO), max_attempts=3 (1~10), created_by? }
 * → { ok:true, id, created:boolean } | { ok:false, error }
 */
export async function enqueue(env, job = {}, now = new Date()) {
  const { type, payload = {}, priority = 5, dedupe = null, run_after = null, max_attempts = 3, created_by = null } = job || {};
  if (!isInt(priority, 0, 9)) return { ok: false, error: "priority 는 0~9 정수여야 합니다" };
  if (!isInt(max_attempts, 1, 10)) return { ok: false, error: "max_attempts 는 1~10 정수여야 합니다" };
  if (dedupe != null && (typeof dedupe !== "string" || !dedupe || dedupe.length > 200)) return { ok: false, error: "dedupe 는 1~200자 문자열이어야 합니다" };
  if (created_by != null && !Number.isInteger(created_by)) return { ok: false, error: "created_by 는 정수여야 합니다" };
  let after = iso(now);
  if (run_after != null) {
    const d = new Date(run_after);
    if (Number.isNaN(d.getTime())) return { ok: false, error: "run_after 가 날짜가 아닙니다" };
    after = d.toISOString();
  }
  const v = await checkPayload(env, type, payload);
  if (!v.ok) return v;
  const id = newJobId();
  const r = await env.DB.prepare(
    `INSERT INTO jobs (id, type, status, priority, payload, dedupe, attempts, max_attempts, created_by, run_after, created_at)
     VALUES (?1, ?2, 'queued', ?3, ?4, ?5, 0, ?6, ?7, ?8, ?9) ON CONFLICT(dedupe) DO NOTHING RETURNING id`
  ).bind(id, type, priority, JSON.stringify(v.payload), dedupe, max_attempts, created_by, after, iso(now)).first();
  if (r) return { ok: true, id: r.id, created: true };
  const ex = await env.DB.prepare("SELECT id FROM jobs WHERE dedupe=?").bind(dedupe).first();
  return ex ? { ok: true, id: ex.id, created: false } : { ok: false, error: "작업을 넣지 못했습니다" };
}

// ---------------------------------------------------------------- 가져가기
/**
 * 에이전트가 처리할 일 하나를 가져간다. 없으면 null.
 * - types 중 알려진 종류만 본다. run_after 가 지난 queued 중 priority 큰 것 → run_after 빠른 것 → 만든 순서.
 * - ai_proposal 은 settings.ai_enabled='1' 일 때만, 그리고 이 에이전트가 이미 돌리는 ai_proposal 이 없을 때만 준다.
 * - ai_summary 는 거기에 더해 feat_summary='1' 일 때만, 그리고 돌리는 ai_proposal·ai_summary 가 모두 없을 때만 준다.
 *   가져간 뒤 한 번 더 본다: 기다리는 요청이 없으면(취소·기한 지남) 거두고, 이번 달 AI 예산을 다 썼으면 실패로 끝낸다.
 * - 요약 묶음의 작업(첨부 받기부터)은 기다리는 동안 공고가 정정·취소됐으면 거두고 요청을 끝낸다 (옛 차수를 읽는 데 돈과 횟수를 쓰지 않게).
 * - 가져간 뒤 payload 를 다시 검사한다. 틀리면 그 작업은 failed 로 바꾸고 다음 것을 본다 (최대 5번).
 * → 작업 행 (payload 는 객체로 풀어서) | null
 */
export async function claim(env, agentId, types, now = new Date()) {
  if (typeof agentId !== "string" || !agentId) return null;
  let want = [...new Set([].concat(types || []))].filter((t) => TYPES.includes(t));
  if (want.includes("ai_proposal") || want.includes("ai_summary")) {
    const s = await getSettings(env, ["ai_enabled", "feat_summary"]);
    let prop = s.ai_enabled === "1", sum = prop && s.feat_summary === "1";
    if (prop) {
      const busy = await env.DB.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(type='ai_proposal'),0) AS p FROM jobs WHERE type IN ('ai_proposal','ai_summary') AND status='running' AND claimed_by=?").bind(agentId).first();
      if (busy?.p > 0) prop = false;
      if (busy?.n > 0) sum = false;
    }
    want = want.filter((t) => (t === "ai_proposal" ? prop : t === "ai_summary" ? sum : true));
  }
  if (!want.length) return null;
  const t = iso(now);
  const ph = want.map((_, i) => `?${i + 3}`).join(",");
  for (let i = 0; i < 5; i++) {
    const row = await env.DB.prepare(
      `UPDATE jobs SET status='running', claimed_by=?1, claimed_at=?2, heartbeat_at=?2, attempts=attempts+1, progress=NULL
       WHERE id = (SELECT id FROM jobs WHERE status='queued' AND run_after<=?2 AND type IN (${ph})
                   ORDER BY priority DESC, run_after, created_at LIMIT 1)
         AND status='queued'
       RETURNING *`
    ).bind(agentId, t, ...want).first();
    if (!row) return null;
    const v = await checkPayload(env, row.type, row.payload);
    if (v.ok && isSummaryJob(row)) {
      // 'gone' 은 마지막 단계에서만 거둔다: 앞 단계는 작업을 넣고 요약 줄에 잇는 사이에 가져갈 수 있다
      const stop = await summaryStop(env, row);
      if (stop === "moved" || (stop && row.type === "ai_summary")) {
        await env.DB.prepare("UPDATE jobs SET status='canceled', error=?3, finished_at=?2 WHERE id=?1").bind(row.id, t, stop === "moved" ? WHY.moved : "기다리는 요약 요청이 없습니다").run();
        if (stop === "moved") await failSummary(env, row, WHY.moved, t);
        continue;
      }
      if (row.type === "ai_summary" && await aiOverBudget(env, now)) {
        await env.DB.prepare("UPDATE jobs SET status='failed', error='이번 달 AI 예산을 다 써서 만들지 않았습니다', finished_at=?2 WHERE id=?1").bind(row.id, t).run();
        await failSummary(env, row, WHY.budget, t);
        continue;
      }
    }
    if (v.ok) return { ...row, payload: v.payload };
    await env.DB.prepare("UPDATE jobs SET status='failed', error=?2, finished_at=?3 WHERE id=?1")
      .bind(row.id, `payload 오류: ${v.error}`.slice(0, 500), t).run();
  }
  return null;
}

/** 이 에이전트가 지금 돌리고 있는 작업이면 그 행(payload 는 객체), 아니면 null. rows·files·proposal API 가 쓴다. */
export async function claimedJob(env, id, agentId) {
  if (typeof id !== "string" || !JOB_ID_RE.test(id) || !agentId) return null;
  const row = await env.DB.prepare("SELECT * FROM jobs WHERE id=? AND status='running' AND claimed_by=?").bind(id, agentId).first();
  if (!row) return null;
  let payload = {};
  try { payload = JSON.parse(row.payload || "{}"); } catch {}
  return { ...row, payload };
}

/** 진행 신호. → { ok, cancel }. 관리자가 취소했거나 이 에이전트 일이 아니면 cancel:true (에이전트는 멈춘다). */
export async function heartbeat(env, id, agentId, progress = null, now = new Date()) {
  if (typeof id !== "string" || !JOB_ID_RE.test(id) || !agentId) return { ok: false, cancel: true };
  const p = progress == null ? null : (typeof progress === "string" ? progress : JSON.stringify(progress)).slice(0, 500);
  const r = await env.DB.prepare("UPDATE jobs SET heartbeat_at=?3, progress=COALESCE(?4, progress) WHERE id=?1 AND claimed_by=?2 AND status='running' RETURNING id")
    .bind(id, agentId, iso(now), p).first();
  if (r) return { ok: true, cancel: false };
  const row = await env.DB.prepare("SELECT status FROM jobs WHERE id=? AND claimed_by=? AND status<>'queued'").bind(id, agentId).first();
  return { ok: !!row, cancel: true };
}

// ---------------------------------------------------------------- 후속 작업 (고정 표)
// NEXT[type](payload) → 새로 넣을 작업 목록. 에이전트가 보낸 result 는 보지 않는다.
// fetch_attachments → extract_text (같은 공고, proposal_id 는 그대로)
// extract_text → ai_proposal(preview)  (payload 에 proposal_id 가 있을 때만)
// [AI 공고 요약] fetch_attachments {summary:true} → extract_text {summary:true} → ai_summary
export const NEXT = Object.freeze({
  fetch_attachments: (p) => (p.summary === true ? [{ type: "extract_text", payload: { bid_id: p.bid_id, summary: true }, priority: 6 }] : [{ type: "extract_text", payload: p.proposal_id ? { bid_id: p.bid_id, proposal_id: p.proposal_id } : { bid_id: p.bid_id }, priority: p.proposal_id ? 7 : 4 }]),
  extract_text: (p) => (p.summary === true ? [{ type: "ai_summary", payload: { bid_id: p.bid_id }, priority: 6 }] : p.proposal_id ? [{ type: "ai_proposal", payload: { proposal_id: p.proposal_id, phase: "preview" }, priority: 7 }] : []),
});

// 작업이 끝내 실패하면 연결된 제안서도 실패로 표시한다 (사용자가 기다리지 않도록)
async function failProposal(env, job, msg, t) {
  let p = {};
  try { p = typeof job.payload === "string" ? JSON.parse(job.payload) : job.payload || {}; } catch {}
  if (!p.proposal_id) return;
  try {
    await env.DB.prepare("UPDATE proposals SET status='failed', error=?3, updated_at=?4 WHERE id=?1 AND (job_id=?2 OR job_id IS NULL) AND status NOT IN ('done','failed','canceled')")
      .bind(p.proposal_id, job.id, String(msg || "작업 실패").slice(0, 300), t).run();
  } catch {}
}
// 끝내 실패한 작업에 딸린 것(제안서, 공고 요약)을 함께 끝낸다
async function failLinked(env, job, msg, t) {
  await failProposal(env, job, msg, t);
  await failSummary(env, job, msg, t);
}
/** 에이전트가 보낸 비용(USD). 숫자가 아니거나 범위를 벗어나면 0 */
const costOf = (v) => { const n = Number(v); return Number.isFinite(n) && n >= 0 && n <= 10000 ? n : 0; };

/**
 * 완료. body = { result?, result_key?, cost_usd? }. 이 에이전트가 돌리던 running 작업만 받는다.
 * 후속 작업은 NEXT 표로만 만든다 (dedupe 'next:<부모id>:<type>' 이라 두 번 와도 하나만 생긴다).
 * → { ok:true, next:[id…] } | { ok:false, error }
 */
export async function complete(env, id, agentId, body = {}, now = new Date()) {
  const job = await claimedJob(env, id, agentId);
  if (!job) return { ok: false, error: "not_claimed" };
  body = isObj(body) ? body : {};
  let result = body.result === undefined ? null : JSON.stringify(body.result);
  if (result && result.length > RESULT_MAX) result = JSON.stringify({ truncated: true, length: result.length });
  const key = typeof body.result_key === "string" && RESULT_KEY_RE.test(body.result_key) ? body.result_key : null;
  const c = costOf(body.cost_usd);
  const t = iso(now);
  const r = await env.DB.prepare(
    "UPDATE jobs SET status='done', result=?3, result_key=?4, cost_usd=COALESCE(cost_usd,0)+?5, finished_at=?6, heartbeat_at=?6, error=NULL WHERE id=?1 AND claimed_by=?2 AND status='running' RETURNING id"
  ).bind(id, agentId, result, key, c, t).first();
  if (!r) return { ok: false, error: "not_claimed" };
  const next = [];
  const make = NEXT[job.type], forSummary = isSummaryJob(job);
  // 요약 묶음: 기다리는 요청이 없어졌으면(취소·기한 지남) 여기서 멈춘다
  if (forSummary && job.type !== "ai_summary" && !(await summaryWaiting(env, job))) return { ok: true, next };
  for (const n of make ? make(job.payload) : []) {
    const e = await enqueue(env, { ...n, dedupe: `next:${id}:${n.type}` }, now);
    if (!e.ok) { await failLinked(env, job, `후속 작업을 만들지 못했습니다: ${e.error}`, t); continue; }
    next.push(e.id);
    if (forSummary) await linkSummary(env, job, e.id);
    if (n.payload.proposal_id) {
      try { await env.DB.prepare("UPDATE proposals SET job_id=?2, updated_at=?3 WHERE id=?1").bind(n.payload.proposal_id, e.id, t).run(); } catch {}
    }
  }
  // 요약을 저장하지 않은 채 끝났다고 한 작업 (에이전트 오류). 이미 저장했으면 아무 일도 하지 않는다
  if (job.type === "ai_summary") await failSummary(env, job, "작업은 끝났지만 요약이 저장되지 않았습니다", t);
  return { ok: true, next };
}

/**
 * 실패. body = { error, retryable, cost_usd? }. AI 를 부른 뒤 실패했으면 그 비용을 jobs.cost_usd 에 더한다 (다시 하기로 넘어갈 때도). retryable 이고 시도 횟수가 남았으면 backoffMs 뒤로 다시 대기열에, 아니면 failed.
 * → { ok:true, status:'queued'|'failed', run_after? } | { ok:false, error }
 */
export async function fail(env, id, agentId, body = {}, now = new Date()) {
  const job = await claimedJob(env, id, agentId);
  body = isObj(body) ? body : {};
  const c = costOf(body.cost_usd);
  if (!job) {
    // 도중에 취소됐거나, 하트비트가 끊겨 requeueStale 이 거둔 작업이 이미 쓴 AI 비용: 마지막으로 가져간 에이전트의 것만 한 번 더한다 (더하면서 가져간 표시를 지운다)
    if (c > 0) await env.DB.prepare(`UPDATE jobs SET cost_usd=COALESCE(cost_usd,0)+?3, claimed_by=NULL WHERE id=?1 AND claimed_by=?2 AND (status='canceled' OR (status IN ('queued','failed') AND error LIKE '${STALE}%'))`).bind(id, agentId, c).run();
    return { ok: false, error: "not_claimed" };
  }
  const msg = String(body.error ?? "오류").slice(0, 500);
  const t = iso(now);
  if (body.retryable === true && job.attempts < job.max_attempts) {
    const after = new Date(now.getTime() + backoffMs(job.attempts)).toISOString();
    const r = await env.DB.prepare("UPDATE jobs SET status='queued', claimed_by=NULL, error=?3, run_after=?4, progress=NULL, cost_usd=COALESCE(cost_usd,0)+?5 WHERE id=?1 AND claimed_by=?2 AND status='running' RETURNING id")
      .bind(id, agentId, msg, after, c).first();
    return r ? { ok: true, status: "queued", run_after: after } : { ok: false, error: "not_claimed" };
  }
  const r = await env.DB.prepare("UPDATE jobs SET status='failed', error=?3, finished_at=?4, cost_usd=COALESCE(cost_usd,0)+?5 WHERE id=?1 AND claimed_by=?2 AND status='running' RETURNING id")
    .bind(id, agentId, msg, t, c).first();
  if (!r) return { ok: false, error: "not_claimed" };
  await failLinked(env, job, msg, t);
  return { ok: true, status: "failed" };
}

/**
 * 멈춘 작업 정리 (매시 cron). 하트비트가 STALE_MS 넘게 없는 running 작업:
 * 시도 횟수가 남았으면 queued 로 (바로 다시 가져갈 수 있게), 다 썼으면 failed.
 * claimed_by 는 지우지 않는다: 늦게 연락이 닿은 에이전트가 이미 쓴 AI 비용을 알릴 때 누구 것인지 안다 (fail). 누가 다시 가져가면 바뀐다.
 * → { requeued, failed }. 테이블이 없어도 예외 없이 0 을 돌려준다.
 */
export async function requeueStale(env, now = new Date()) {
  const cut = new Date(now.getTime() - STALE_MS).toISOString(), t = iso(now);
  const out = { requeued: 0, failed: 0 };
  try {
    const a = await env.DB.prepare(
      `UPDATE jobs SET status='queued', run_after=?2, progress=NULL, error='${STALE}'
       WHERE status='running' AND COALESCE(heartbeat_at, claimed_at, created_at) < ?1 AND attempts < max_attempts RETURNING id`
    ).bind(cut, t).all();
    out.requeued = a.results.length;
    const b = await env.DB.prepare(
      `UPDATE jobs SET status='failed', finished_at=?2, error='${STALE} (시도 횟수 초과)'
       WHERE status='running' AND COALESCE(heartbeat_at, claimed_at, created_at) < ?1 AND attempts >= max_attempts RETURNING id, type, payload`
    ).bind(cut, t).all();
    out.failed = b.results.length;
    for (const j of b.results) await failLinked(env, j, "처리가 멈춰 실패했습니다. 다시 요청해 주세요.", t);
  } catch {}
  return out;
}

// ---------------------------------------------------------------- 관리 (/admin/jobs)
/** 취소: queued·running → canceled. 돌던 작업은 다음 하트비트에서 cancel:true 를 받는다. → boolean */
export async function cancel(env, id, now = new Date()) {
  const r = await env.DB.prepare("UPDATE jobs SET status='canceled', finished_at=?2 WHERE id=?1 AND status IN ('queued','running') RETURNING id, type, payload")
    .bind(id, iso(now)).first();
  if (r) { await failProposal(env, r, "관리자가 작업을 취소했습니다.", iso(now)); await failSummary(env, r, WHY.canceled, iso(now)); }
  return !!r;
}
/** 다시 하기: failed·canceled → queued (시도 횟수 0 부터). → boolean */
export async function retry(env, id, now = new Date()) {
  const r = await env.DB.prepare("UPDATE jobs SET status='queued', attempts=0, claimed_by=NULL, error=NULL, progress=NULL, finished_at=NULL, run_after=?2 WHERE id=?1 AND status IN ('failed','canceled') RETURNING id, type, payload")
    .bind(id, iso(now)).first();
  if (r) await reviveSummary(env, r, iso(now));
  return !!r;
}
/** 우선순위 바꾸기 (0~9). → boolean */
export async function setPriority(env, id, priority) {
  if (!isInt(priority, 0, 9)) return false;
  const r = await env.DB.prepare("UPDATE jobs SET priority=?2 WHERE id=?1 RETURNING id").bind(id, priority).first();
  return !!r;
}
/** 상태별 개수 { queued, running, done, failed, canceled } (종류를 주면 그 종류만). 없으면 0. */
export async function counts(env, type = null) {
  const out = Object.fromEntries(STATUSES.map((s) => [s, 0]));
  try {
    const st = type ? env.DB.prepare("SELECT status, COUNT(*) n FROM jobs WHERE type=? GROUP BY status").bind(type)
      : env.DB.prepare("SELECT status, COUNT(*) n FROM jobs GROUP BY status");
    for (const r of (await st.all()).results) out[r.status] = r.n;
  } catch {}
  return out;
}

// ---------------------------------------------------------------- rows 범위 (POST /api/agent/rows)
// 작업 종류별로 에이전트가 써도 되는 DB·테이블. 표에 없으면 거절한다.
export const ROW_SCOPE = Object.freeze({
  backfill_g2b: Object.freeze({ HIST: ["notices", "awards", "contracts"], DB: ["bids", "prespecs", "orderplans"] }),
  collect_bidders: Object.freeze({ HISTB: ["bidders", "bidder_coverage"], DB: ["bid_events"] }),
  collect_agency: Object.freeze({ DB: ["bids"] }),
  compute_stats: Object.freeze({ HIST: ["stats_month", "companies", "concentration", "org_profile"] }),
  fetch_attachments: Object.freeze({ DB: ["attachments"] }),
  extract_text: Object.freeze({ DB: ["attachments"] }),
  ai_proposal: Object.freeze({}),
  ai_summary: Object.freeze({}),
});
export const inScope = (type, dbName, table) => !!ROW_SCOPE[type]?.[dbName]?.includes(table);

/**
 * 행 묶음이 작업 범위 안인지 검사하고, 강제 값을 넣은 사본을 돌려준다. URL 허용 목록 검사는 호출하는 쪽(agent-api)이 한다.
 * job: claimedJob() 이 돌려준 행. rows: 객체 배열(1~200개).
 * - backfill_g2b 의 DB.bids: src='g2b' 로 강제
 * - collect_agency 의 DB.bids: src 가 payload.source 와 같고 settings.agency_sources 에 켜져 있어야 하며, id 가 '<src>:' 로 시작
 * - fetch_attachments / extract_text 의 attachments: bid_id 가 payload.bid_id 와 같아야 함
 * → { ok:true, rows } | { ok:false, status:400|403, error }
 */
export async function checkRows(env, job, dbName, table, rows) {
  if (!job || !ROW_SCOPE[job.type]) return { ok: false, status: 403, error: "작업이 없습니다" };
  if (!inScope(job.type, dbName, table)) return { ok: false, status: 403, error: `이 작업은 ${String(dbName).slice(0, 10)}.${String(table).slice(0, 40)} 에 쓸 수 없습니다` };
  if (!Array.isArray(rows) || rows.length < 1 || rows.length > 200) return { ok: false, status: 400, error: "rows 는 1~200개여야 합니다" };
  if (!rows.every(isObj)) return { ok: false, status: 400, error: "rows 의 각 항목은 객체여야 합니다" };
  const p = job.payload || {};
  let out = rows.map((r) => ({ ...r }));
  if (job.type === "backfill_g2b" && table === "bids") out = out.map((r) => ({ ...r, src: "g2b" }));
  if (job.type === "collect_agency" && table === "bids") {
    const enabled = String(await getSetting(env, "agency_sources", "")).split(",").map((s) => s.trim()).filter(Boolean);
    if (!enabled.includes(p.source)) return { ok: false, status: 403, error: `꺼진 출처입니다: ${p.source}` };
    for (const r of out) {
      if (r.src !== p.source) return { ok: false, status: 400, error: "src 가 작업 출처와 다릅니다" };
      if (typeof r.id !== "string" || !r.id.startsWith(`${p.source}:`)) return { ok: false, status: 400, error: "id 가 출처 접두어로 시작하지 않습니다" };
    }
  }
  if (table === "attachments") {
    for (const r of out) if (r.bid_id !== p.bid_id) return { ok: false, status: 403, error: "작업의 공고가 아닌 첨부입니다" };
  }
  return { ok: true, rows: out };
}

// ---------------------------------------------------------------- 에이전트 상태 (매시 cron)
/**
 * agents.last_seen 과 대기열을 보고 PC 에이전트 상태를 판단한다. 결과는 meta 'agent_health' 에도 남긴다 (/admin·일일 보고가 읽음).
 * state: none (등록된 에이전트 없음) | ok (15분 안) | late (15분~1시간) | down (1시간 넘음) | old (연결은 되지만 코드 해시가 등록된 값과 달라 일을 받지 못함) | unknown (테이블 없음 등)
 * down·old 이고 기다리는 작업이 있으면 하루 한 번 경고를 남기고 운영자에게 메일을 보낸다.
 * → { state, last_seen, age_min, agents:[{id,host,version,last_seen}], queued, running, oldest_queued_min, alerted }
 */
export async function checkAgentHealth(env, now = new Date()) {
  const out = { state: "unknown", last_seen: null, age_min: null, agents: [], queued: 0, running: 0, oldest_queued_min: null, alerted: false };
  try {
    const all = (await env.DB.prepare("SELECT id, host, version, code_hash, caps, last_seen, (SELECT v FROM settings WHERE k='agent_code_hash') AS want FROM agents ORDER BY last_seen DESC LIMIT 10").all()).results;
    // 코드 해시가 다른 에이전트는 409 를 받으면서도 last_seen 이 갱신된다: 일을 받을 수 있는 에이전트만 본다 (없으면 가장 최근 것)
    const want = wantedHash(env, all[0]?.want), fit = all.filter((a) => !want || a.code_hash === want), age = (a) => now.getTime() - Date.parse(a?.last_seen);
    const refused = !(age(fit[0]) <= AGENT_DOWN_MS) && all.some((a) => !fit.includes(a) && age(a) <= AGENT_DOWN_MS), results = refused || !fit.length ? all : fit;
    out.agents = all.map(({ want: _, ...a }) => a);
    const q = await env.DB.prepare("SELECT SUM(status='queued') queued, SUM(status='running') running, MIN(CASE WHEN status='queued' THEN run_after END) oldest FROM jobs WHERE status IN ('queued','running')").first();
    out.queued = q?.queued || 0;
    out.running = q?.running || 0;
    if (q?.oldest && q.oldest <= now.toISOString()) out.oldest_queued_min = Math.floor((now.getTime() - Date.parse(q.oldest)) / 60000);
    if (!results.length) out.state = "none";
    else {
      out.last_seen = results[0].last_seen;
      const ms = age(results[0]);
      out.age_min = Number.isFinite(ms) ? Math.max(0, Math.floor(ms / 60000)) : null;
      out.state = refused ? "old" : !Number.isFinite(ms) ? "unknown" : ms <= AGENT_OK_MS ? "ok" : ms <= AGENT_DOWN_MS ? "late" : "down";
    }
  } catch { return out; }
  if (["down", "none", "old"].includes(out.state) && out.queued > 0 && (out.oldest_queued_min ?? 0) >= 60) {
    const msg = out.state === "none"
      ? `PC 에이전트가 한 번도 연결되지 않았습니다. 기다리는 작업 ${out.queued}개.`
      : out.state === "old" ? `PC 에이전트의 코드 해시가 등록된 값과 달라 작업을 받지 못합니다. 기다리는 작업 ${out.queued}개.`
      : `PC 에이전트가 ${out.age_min}분째 연결되지 않았습니다. 기다리는 작업 ${out.queued}개.`;
    if (await warnOncePerDay(env, "agent_down", "agent", msg)) {
      out.alerted = true;
      try { await notifyAdmin(env, `[입찰알리미] PC 에이전트 ${out.state === "old" ? "업데이트 필요" : "연결 끊김"}`, `${msg}\n${out.state === "old" ? "PC 에서 update.ps1 을 실행하거나, 관리자 설정의 에이전트 코드 해시를 확인해 주세요." : "PC 가 켜져 있는지, 작업 스케줄러의 bidagent 작업이 돌고 있는지 확인해 주세요."}`); } catch {}
    }
  }
  try { await metaSet(env, "agent_health", JSON.stringify({ ...out, agents: undefined, at: now.toISOString() })); } catch {}
  return out;
}

// ---------------------------------------------------------------- 제안서 파이프라인 시작 (관리자 승인 / WS4 자동 승인)
/**
 * 승인된 제안서의 첫 작업(fetch_attachments)을 넣고 proposals.job_id 를 그 작업으로 바꾼다.
 * 그 뒤는 NEXT 표가 이어 간다: fetch_attachments → extract_text → ai_proposal(preview).
 * → enqueue 결과 { ok, id, created } | { ok:false, error }
 */
export async function startProposalPipeline(env, proposalId, { createdBy = null } = {}, now = new Date()) {
  const p = await env.DB.prepare("SELECT id, bid_id FROM proposals WHERE id=?").bind(proposalId).first().catch(() => null);
  if (!p) return { ok: false, error: "없는 제안서입니다" };
  const r = await enqueue(env, { type: "fetch_attachments", payload: { bid_id: p.bid_id, proposal_id: p.id }, priority: 7, dedupe: `prop:${p.id}:fetch`, created_by: createdBy }, now);
  if (r.ok) await env.DB.prepare("UPDATE proposals SET job_id=?2, updated_at=?3 WHERE id=?1").bind(p.id, r.id, iso(now)).run();
  return r;
}

// ---------------------------------------------------------------- 과거 자료 쌓기 (관리자 "데이터 쌓기 시작")
// 서비스별 종류: 외자(frgcpt)는 입찰공고·사전규격에만 있다
export const BACKFILL_KINDS = { bid: ["thng", "servc", "cnstwk", "frgcpt"], scsbid: ["thng", "servc", "cnstwk"], cntrct: ["thng", "servc", "cnstwk"], prespec: ["thng", "servc", "cnstwk", "frgcpt"], plan: ["thng", "servc", "cnstwk"] };
/** 지난 years 년(이번 달 포함 이전 달부터) 의 월 목록, 최신순 */
export function backfillMonths(years, now = new Date()) {
  const out = [];
  for (let i = 1; i <= years * 12; i++) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    out.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`);
  }
  return out;
}
/**
 * (서비스, 종류, 월)마다 backfill_g2b 작업 하나 (dedupe 'backfill_g2b:<svc>:<kind>:<ym>', 우선순위 2, 최신 달 먼저).
 * D1 질의 수를 줄이려고 200개씩 묶어 넣는다 (무료 요금제의 요청당 질의 한도). → { total, created }
 */
export async function enqueueBackfill(env, years, { createdBy = null } = {}, now = new Date()) {
  if (!isInt(years, 1, 5)) return { ok: false, error: "years 는 1~5" };
  const months = backfillMonths(years, now), stmts = [];
  // 최신 달이 먼저 나가도록 run_after 를 달마다 1초씩 늦춘다 (같은 우선순위 안에서 run_after 순)
  months.forEach((ym, mi) => {
    for (const [svc, kinds] of Object.entries(BACKFILL_KINDS)) for (const kind of kinds) {
      const v = validatePayload("backfill_g2b", { service: svc, kind, ym });
      if (!v.ok) continue;
      stmts.push(env.DB.prepare(`INSERT INTO jobs (id, type, status, priority, payload, dedupe, attempts, max_attempts, created_by, run_after, created_at)
        VALUES (?1, 'backfill_g2b', 'queued', 2, ?2, ?3, 0, 5, ?4, ?5, ?6) ON CONFLICT(dedupe) DO NOTHING`)
        .bind(newJobId(), JSON.stringify(v.payload), `backfill_g2b:${svc}:${kind}:${ym}`, createdBy, iso(new Date(now.getTime() + mi * 1000)), iso(now)));
    }
  });
  let created = 0;
  for (let i = 0; i < stmts.length; i += 200) for (const r of await env.DB.batch(stmts.slice(i, i + 200))) created += r.meta?.changes || 0;
  return { ok: true, total: stmts.length, created };
}
