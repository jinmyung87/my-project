// [WS2] PC 에이전트 API (/api/agent/*). 헤더: authorization: Bearer <토큰>, x-agent-id: <에이전트 이름>
// 세션 쿠키를 읽지 않는다 (session.current 가 이 경로에서는 null). Origin·CSRF 검사도 받지 않는다 (서버 간 요청).
// 토큰 두 개:
//   AGENT_TOKEN          hello, claim, jobs/:id/*, rows, files, quota, proposal/:id, prompts
//   AGENT_SECRETS_TOKEN  GET /api/agent/secrets 만
//   토큰이 설정돼 있지 않으면 해당 경로는 503. 틀린 토큰은 IP 당 10분에 10번까지 401, 그 뒤 429.
//
//   POST /api/agent/hello                {version, host, code_hash, caps}  → {now, settings, prompts_version} | 409 update required
//   POST /api/agent/claim                {types, max:1}                    → 200 {job} | 204
//   POST /api/agent/jobs/:id/heartbeat   {progress}                        → {ok, cancel}
//   POST /api/agent/jobs/:id/complete    {result, result_key, cost_usd}    → {ok, next}
//   POST /api/agent/jobs/:id/fail        {error, retryable, cost_usd?}     → {ok, status}   (cost_usd: 실패하기 전에 AI 에 든 비용)
//   POST /api/agent/rows                 {job_id, table, db?, rows ≤200}   → {ok, written}
//   PUT  /api/agent/files?key=&job=      본문 = 파일 (content-length 필수, ≤95MB)
//   GET  /api/agent/files?key=&job=
//   POST /api/agent/quota                {service, op, n}                  → {granted}
//   GET  /api/agent/secrets              (AGENT_SECRETS_TOKEN)             → {secrets:{이름:값}}
//   POST /api/agent/proposal/:id         {job_id, status, stage, preview?, files?, cost_usd?, error?}
//   GET  /api/agent/proposal/:id?job=    → { proposal:{id,bid_id,status,stage,profile_snap,options,uploads,preview}, bid } [WS4 추가]
//   GET  /api/agent/bids/:id?job=       → { bid } (그 공고를 맡은 작업일 때만) [통합 추가]
//   PUT  /api/agent/bids/:id/summary     {job_id, status:'done'|'no_text', v:1, data, model, engine, files, truncated, chars}  → {ok, status, items}
//                                        그 공고의 ai_summary 작업을 돌리는 에이전트만. 400 모양 오류, 409 맡은 작업이 아님, 410 지워진 공고 [AI 공고 요약]
//                                        공고 id 의 ':' 는 %3A 로 와도 된다 (다른 기관 공고 lh:123)
//   POST /api/agent/prompts/:name        본문 = 기본 프롬프트 파일 내용 (text/plain, ≤64KB)
//   GET  /api/agent/prompts              → {version, files:{이름:{body, sha}}}  (관리자 수정본만)
import { json, limited } from "./http.js";
import { safeEqualHash } from "./crypto.js";
import { agentSecrets } from "./crypto.js";
import { db, files as filesBinding, getSettings, batchChunks, metaGet, metaSet } from "./platform.js";
import { allowedHosts } from "./collect/urls.js";
import * as tables from "./collect/tables.js";
import * as quota from "./collect/quota.js";
import * as jobs from "./jobs.js";
import * as prompts from "./prompts.js";
import { aiConfig, featureOn, FEATURES, quotaSettings, summaryLimits } from "./admin-settings.js";
import { saveSummary } from "./summaries.js";
import { wantedHash } from "./summary-gate.js";
import { notifySummary } from "./features/summary-push.js";
import { audit, notifyAdmin, reqIp, reqCountry } from "./notify-admin.js";
import { sendEmail, emailShell, emailButton } from "./alerts.js";
import { logEvent } from "./monitor.js";
import { esc } from "./util.js";

const AGENT_ID_RE = /^[A-Za-z0-9_.-]{1,64}$/;
const JOB_RE = /^[a-f0-9]{32}$/;
const KEY_ATT = /^(att|txt)\/([A-Za-z0-9:_-]{1,64})\/([0-9]{1,3}|rfp)\.([a-z0-9]{1,5})$/;
const KEY_PROP = /^prop\/([a-f0-9]{32})\/([a-z0-9_-]{1,40}\.(?:docx|md|xlsx|hwpx))$/;
const KEY_UPL = /^upl\/([a-f0-9]{32})\/[0-9]{1,2}\.[a-z0-9]{1,5}$/;
export const FILE_MAX = 95 * 1024 * 1024;
const PREVIEW_MAX = 512 * 1024;
export const PROPOSAL_STATUSES = ["running", "preview_ready", "drafting", "done", "failed"];
const NO_STORE = { "cache-control": "no-store" };

const bad = (status, error) => json({ error }, status);
const str = (v, n) => (typeof v === "string" ? v.slice(0, n) : "");

// ---------------------------------------------------------------- 인증
// → { agentId } | Response
/** 두 토큰이 같은 값이면 true. 같으면 작업 토큰만 새어도 비밀값까지 열리므로 에이전트 API 전체를 막는다 */
export async function agentTokensSame(env) {
  return !!(env.AGENT_TOKEN && env.AGENT_SECRETS_TOKEN && (await safeEqualHash(env.AGENT_TOKEN, env.AGENT_SECRETS_TOKEN)));
}
export const TOKENS_SAME_MSG = "AGENT_SECRETS_TOKEN must differ from AGENT_TOKEN (두 토큰을 서로 다른 값으로 바꿔 주세요)";
async function authorize(req, env, which) {
  const tok = which === "secrets" ? env.AGENT_SECRETS_TOKEN : env.AGENT_TOKEN;
  if (!tok) return bad(503, "에이전트 API 가 꺼져 있습니다 (토큰 미설정)");
  if (await agentTokensSame(env)) return bad(503, TOKENS_SAME_MSG);
  const m = /^Bearer\s+(\S{8,512})$/.exec(req.headers.get("authorization") || "");
  if (!m || !(await safeEqualHash(m[1], tok))) {
    if (await limited(env, req, "agent-auth", 10, 10)) return bad(429, "too many attempts");
    return bad(401, "unauthorized");
  }
  const agentId = req.headers.get("x-agent-id") || "";
  if (!AGENT_ID_RE.test(agentId)) return bad(400, "x-agent-id 가 필요합니다");
  return { agentId };
}
async function body(req) {
  try { const b = await req.json(); return b && typeof b === "object" && !Array.isArray(b) ? b : null; } catch { return null; }
}

// 기대하는 공용 코드 해시: 비밀값/변수 AGENT_CODE_HASH 가 먼저, 없으면 설정 agent_code_hash. 둘 다 비면 검사하지 않는다
async function expectedHash(env) {
  return wantedHash(env) || wantedHash(env, (await getSettings(env, ["agent_code_hash"])).agent_code_hash);
}

/** 에이전트에 넘기는 설정 (비밀값 없음) */
export async function agentSettings(env) {
  const s = await getSettings(env, ["backfill_years", "agency_sources", "attach_hosts_extra"]);
  const ai = await aiConfig(env), sum = await summaryLimits(env);
  const feats = {};
  for (const f of Object.keys(FEATURES)) feats[f] = await featureOn(env, f);
  return {
    ai_enabled: ai.enabled, ai_engine: ai.engine, ai_cli_auth: ai.cliAuth, ai_model: ai.model, ai_summary_model: sum.model,
    ai_step_budget_usd: ai.stepBudget, ai_monthly_budget_usd: ai.monthlyBudget,
    backfill_years: Number(s.backfill_years) || 3,
    agency_sources: String(s.agency_sources || "").split(",").filter(Boolean),
    attach_hosts_extra: String(s.attach_hosts_extra || "").split(",").filter(Boolean),
    quotas: await quotaSettings(env), features: feats,
  };
}

// ---------------------------------------------------------------- hello / claim
async function hello(req, env, agentId) {
  const b = (await body(req)) || {};
  const codeHash = str(b.code_hash, 64).toLowerCase();
  const caps = Array.isArray(b.caps) ? b.caps.filter((x) => typeof x === "string").slice(0, 30).map((x) => x.slice(0, 40)) : [];
  const now = new Date().toISOString();
  await env.DB.prepare(`INSERT INTO agents (id, host, version, code_hash, caps, last_seen, last_ip) VALUES (?1,?2,?3,?4,?5,?6,?7)
    ON CONFLICT(id) DO UPDATE SET host=?2, version=?3, code_hash=?4, caps=CASE WHEN ?5 = '["selftest"]' THEN agents.caps ELSE ?5 END, last_seen=?6, last_ip=?7`)
    .bind(agentId, str(b.host, 64), str(b.version, 40), codeHash, JSON.stringify(caps), now, reqIp(req)).run();
  const exp = await expectedHash(env);
  if (exp && codeHash !== exp) return json({ error: "update required", now }, 409);
  return json({ now, settings: await agentSettings(env), prompts_version: await prompts.promptsVersion(env) });
}
// 마지막 hello 의 코드 해시가 맞는 에이전트만 일을 받는다
async function helloOk(env, agentId) {
  const a = await env.DB.prepare("SELECT code_hash FROM agents WHERE id=?").bind(agentId).first();
  if (!a) return "hello first";
  const exp = await expectedHash(env);
  return exp && a.code_hash !== exp ? "update required" : "";
}
async function claim(req, env, agentId) {
  const b = (await body(req)) || {};
  const why = await helloOk(env, agentId);
  if (why) return bad(409, why);
  await env.DB.prepare("UPDATE agents SET last_seen=?2, last_ip=?3 WHERE id=?1").bind(agentId, new Date().toISOString(), reqIp(req)).run();
  const types = Array.isArray(b.types) ? b.types.filter((t) => typeof t === "string").slice(0, 20) : [];
  // 멈춘 작업(하트비트 10분 없음)을 먼저 되돌린다. 매시 크론도 하지만, 에이전트가 살아 있으면 여기서 더 빨리 풀린다
  await jobs.requeueStale(env);
  const job = await jobs.claim(env, agentId, types);
  if (!job) return new Response(null, { status: 204, headers: NO_STORE });
  return json({ job });
}

// ---------------------------------------------------------------- rows
const META_COLS_KEEP = new Set(["first_seen", "created_at"]);
const tableInfo = new Map();
async function columnsOf(d, dbName, table) {
  const k = `${dbName}.${table}`;
  if (!tableInfo.has(k)) {
    const { results } = await d.prepare(`PRAGMA table_info("${table}")`).all();
    tableInfo.set(k, results.map((c) => ({ name: c.name, pk: Number(c.pk) || 0 })));
  }
  return tableInfo.get(k);
}
const toSql = (v) => (v === undefined ? null : typeof v === "boolean" ? (v ? 1 : 0) : v !== null && typeof v === "object" ? JSON.stringify(v) : v);
/** 표 구조(PRAGMA)를 보고 만드는 일반 upsert. WS1 의 tables.upsert 가 이 표를 다루면 그쪽을 쓴다. → 쓴 행 수 */
export async function genericUpsert(d, dbName, table, rows) {
  const cols = await columnsOf(d, dbName, table);
  if (!cols.length) throw Object.assign(new Error(`표가 없습니다: ${table}`), { status: 503 });
  const known = new Set(cols.map((c) => c.name));
  const pk = cols.filter((c) => c.pk).sort((a, b) => a.pk - b.pk).map((c) => c.name);
  const stmts = [];
  for (const r of rows) {
    const keys = Object.keys(r).filter((k) => r[k] !== undefined);
    const unknown = keys.find((k) => !known.has(k));
    if (unknown) throw Object.assign(new Error(`모르는 열: ${unknown.slice(0, 40)}`), { status: 400 });
    for (const k of pk) if (r[k] === undefined || r[k] === null) throw Object.assign(new Error(`기본키 ${k} 가 없습니다`), { status: 400 });
    for (const k of keys) { const v = toSql(r[k]); if (typeof v === "string" && v.length > 200000) throw Object.assign(new Error(`값이 너무 깁니다: ${k}`), { status: 400 }); }
    const upd = keys.filter((k) => !pk.includes(k) && !META_COLS_KEEP.has(k));
    const sql = `INSERT INTO "${table}" (${keys.map((k) => `"${k}"`).join(",")}) VALUES (${keys.map((_, i) => `?${i + 1}`).join(",")})`
      + (pk.length ? ` ON CONFLICT(${pk.map((k) => `"${k}"`).join(",")}) DO ${upd.length ? `UPDATE SET ${upd.map((k) => `"${k}"=excluded."${k}"`).join(",")}` : "NOTHING"}` : "");
    stmts.push(d.prepare(sql).bind(...keys.map((k) => toSql(r[k]))));
  }
  const res = await batchChunks(d, stmts, 200);
  return res.reduce((n, x) => n + (x.meta?.changes || 0), 0);
}

// 에이전트가 쓴 행 수 (/admin 의 D1 쓰기 표시용). D1 무료 한도는 UTC 하루 단위라서 날(UTC)과 달(UTC)로 따로 센다.
// 값 모양: "<YYYY-MM-DD 또는 YYYY-MM>|<행 수>". 날·달이 바뀌면 0 부터 다시 센다.
export async function countAgentWrites(env, n, now = new Date()) {
  const day = now.toISOString().slice(0, 10), ym = day.slice(0, 7);
  const sql = (k, len) => env.DB.prepare(`INSERT INTO meta (k, v) VALUES ('${k}', ?1 || '|' || CAST(?2 AS INTEGER)) ON CONFLICT(k) DO UPDATE SET
    v = CASE WHEN substr(meta.v, 1, ${len}) = ?1 THEN ?1 || '|' || (CAST(substr(meta.v, ${len + 2}) AS INTEGER) + CAST(?2 AS INTEGER)) ELSE ?1 || '|' || CAST(?2 AS INTEGER) END`);
  try { await env.DB.batch([sql("agent_rows_day", 10).bind(day, n), sql("agent_rows_month", 7).bind(ym, n)]); } catch {}
}
async function rows(req, env, agentId) {
  const b = await body(req);
  if (!b) return bad(400, "JSON 본문이 필요합니다");
  const job = await jobs.claimedJob(env, b.job_id, agentId);
  if (!job) return bad(403, "이 에이전트가 맡은 작업이 아닙니다");
  const table = str(b.table, 40);
  const scope = jobs.ROW_SCOPE[job.type] || {};
  const dbName = b.db ? str(b.db, 10) : Object.keys(scope).find((k) => scope[k].includes(table)) || "";
  const chk = await jobs.checkRows(env, job, dbName, table, b.rows);
  if (!chk.ok) return bad(chk.status, chk.error);
  const d = db(env, dbName);
  if (!d) return bad(503, `${dbName} 바인딩이 없습니다`);
  // attach·files·attachments.url 은 허용 목록(https + g2b + 켠 기관의 도메인 + 관리자가 더한 도메인)으로 다시 거른다
  const s = await getSettings(env, ["agency_sources", "attach_hosts_extra"]);
  const hosts = allowedHosts(String(s.agency_sources || "").split(",").filter(Boolean), s.attach_hosts_extra || "");
  let written = 0, dropped = 0;
  try {
    if (tables.TABLES?.[table] && (tables.TABLES[table].db || "DB") === dbName) {
      const r = await tables.upsert(env, table, chk.rows, { hosts, d1: d });
      written = Number(r?.written) || 0; dropped = Number(r?.rejected) || 0;
    } else written = await genericUpsert(d, dbName, table, chk.rows);
  } catch (e) {
    if (e.status) return bad(e.status, e.message);
    await logEvent(env, "warn", "agent", `rows ${dbName}.${table}: ${String(e?.message || e).slice(0, 200)}`);
    return bad(400, "행을 쓰지 못했습니다");
  }
  if (dropped) { try { await metaSet(env, "attach_rejected", String(Number(await metaGet(env, "attach_rejected", "0")) + dropped)); } catch {} }
  if (written > 0) await countAgentWrites(env, written);
  return json({ ok: true, written, dropped_urls: dropped });
}

// ---------------------------------------------------------------- files
// 키가 이 작업의 것인지: att/txt → 작업 payload 의 bid_id, prop/upl → payload 의 proposal_id
function keyOwned(key, job, method) {
  let m;
  if ((m = KEY_ATT.exec(key))) return job.payload.bid_id === m[2];
  if ((m = KEY_PROP.exec(key))) return job.payload.proposal_id === m[1];
  if (method === "GET" && (m = KEY_UPL.exec(key))) return job.payload.proposal_id === m[1];
  return false;
}
const validKey = (key, method) => KEY_ATT.test(key) || KEY_PROP.test(key) || (method === "GET" && KEY_UPL.test(key));
async function filesRoute(req, env, agentId, c) {
  const key = c.url.searchParams.get("key") || "";
  const method = req.method === "PUT" ? "PUT" : "GET";
  if (!validKey(key, method)) return bad(400, "잘못된 key");
  let len = 0;
  if (method === "PUT") {
    const cl = req.headers.get("content-length");
    if (cl === null || !/^\d{1,12}$/.test(cl)) return bad(411, "content-length 가 필요합니다");
    len = Number(cl);
    if (len > FILE_MAX) return bad(413, "파일이 너무 큽니다 (95MB)");
  }
  const r2 = filesBinding(env);
  if (!r2) return bad(503, "파일 저장소(FILES)가 없습니다");
  const job = await jobs.claimedJob(env, c.url.searchParams.get("job") || "", agentId);
  if (!job || !keyOwned(key, job, method)) return bad(403, "이 작업의 파일이 아닙니다");
  if (method === "PUT" && KEY_PROP.test(key)) {
    // 제안서가 지워졌거나(탈퇴·삭제) 끝난 뒤에는 결과 파일을 받지 않는다 (주인 없는 파일이 남지 않게)
    const pid = KEY_PROP.exec(key)[1];
    const pr = await env.DB.prepare("SELECT status FROM proposals WHERE id=?").bind(pid).first();
    if (!pr || ["failed", "canceled", "rejected"].includes(pr.status)) return bad(410, "없거나 끝난 제안서입니다");
  }
  if (method === "GET") {
    const obj = await r2.get(key);
    if (!obj) return bad(404, "없는 파일");
    return new Response(obj.body, { headers: { "content-type": "application/octet-stream", "x-content-type-options": "nosniff", ...NO_STORE } });
  }
  try {
    if (typeof FixedLengthStream === "function" && req.body) {
      const { readable, writable } = new FixedLengthStream(len);
      await Promise.all([req.body.pipeTo(writable), r2.put(key, readable, { httpMetadata: { contentType: "application/octet-stream" } })]);
    } else {
      const buf = new Uint8Array(await req.arrayBuffer());
      if (buf.byteLength !== len) return bad(400, "길이가 content-length 와 다릅니다");
      await r2.put(key, buf, { httpMetadata: { contentType: "application/octet-stream" } });
    }
  } catch (e) {
    return bad(400, `파일을 받지 못했습니다: ${String(e?.message || e).slice(0, 80)}`);
  }
  return json({ ok: true, key, size: len });
}

// ---------------------------------------------------------------- quota
async function quotaRoute(req, env) {
  const b = await body(req);
  const service = str(b?.service, 20), op = str(b?.op, 60) || "*", n = Number(b?.n ?? 1);
  if (!/^[a-z0-9]{1,20}$/.test(service) || !/^(\*|[A-Za-z0-9]{1,60})$/.test(op) || !Number.isInteger(n) || n < 1 || n > 10000) return bad(400, "service/op/n 형식 오류");
  const r = await quota.take(env, service, op, n);
  return json({ granted: Number(r?.granted) || 0, ...(r?.limit !== undefined ? { limit: r.limit } : {}) });
}

// ---------------------------------------------------------------- secrets
async function secrets(req, env, agentId) {
  const out = await agentSecrets(env);
  if (env.G2B_SERVICE_KEY) out.G2B_SERVICE_KEY = env.G2B_SERVICE_KEY;
  const ip = reqIp(req), country = reqCountry(req), now = new Date().toISOString();
  await audit(env, req, null, "secret_fetch", `${agentId} (${Object.keys(out).length}개)`);
  if (ip) {
    let fresh = false;
    try {
      const r = await env.DB.prepare(`INSERT INTO agent_ips (ip, first_seen, last_seen, n, country) VALUES (?1, ?2, ?2, 1, ?3)
        ON CONFLICT(ip) DO UPDATE SET last_seen=?2, n=n+1, country=?3 RETURNING n`).bind(ip, now, country).first();
      fresh = r?.n === 1;
    } catch {}
    if (fresh) await notifyAdmin(env, "[입찰알리미] 새 IP 에서 에이전트 비밀값을 가져갔습니다",
      `에이전트: ${agentId}\nIP: ${ip} (${country || "-"})\n시각(UTC): ${now}\n본인 PC 가 아니면 /admin/keys 의 안내대로 AGENT_SECRETS_TOKEN 을 바로 바꾸고 Anthropic 키를 새로 만드세요.`);
  }
  return json({ secrets: out }, 200, { "cache-control": "no-store", pragma: "no-cache" });
}

// ---------------------------------------------------------------- proposal
function validFiles(id, list) {
  if (!Array.isArray(list) || list.length > 20) return null;
  const out = [];
  for (const f of list) {
    if (!f || typeof f !== "object") return null;
    const name = str(f.name, 60), key = str(f.key, 120);
    const m = KEY_PROP.exec(key);
    if (!m || m[1] !== id || m[2] !== name) return null;
    out.push({ name, key, size: Number.isInteger(f.size) && f.size >= 0 ? f.size : null });
  }
  return out;
}
async function notifyUser(env, p, status) {
  try {
    const u = await env.DB.prepare("SELECT email, email_ok FROM users WHERE id=?").bind(p.user_id).first();
    if (!u?.email_ok || !u.email) return;
    const origin = (env.SITE_URL || "").replace(/\/$/, "");
    const title = status === "done" ? "AI 제안서 초안이 완성되었습니다" : status === "preview_ready" ? "AI 제안서 미리보기가 준비되었습니다" : "AI 제안서 작성이 멈췄습니다";
    await sendEmail(env, u.email, `[입찰알리미] ${title}`, emailShell(env, `<h2 style="margin:0 0 8px;font-size:19px;color:#16324f">${esc(title)}</h2>
      <p>아래 버튼으로 확인해 주세요. AI 초안은 검토 전에 제출하면 안 됩니다.</p>${emailButton(`${origin}/proposal/${p.id}`, "제안서 확인하기")}`));
  } catch (e) { await logEvent(env, "warn", "agent", `proposal mail: ${e?.message || e}`); }
}
async function proposal(req, env, agentId, id) {
  const b = await body(req);
  if (!b) return bad(400, "JSON 본문이 필요합니다");
  const job = await jobs.claimedJob(env, b.job_id, agentId);
  if (!job || job.payload.proposal_id !== id) return bad(403, "이 에이전트가 맡은 제안서가 아닙니다");
  const p = await env.DB.prepare("SELECT id, user_id, status FROM proposals WHERE id=?").bind(id).first();
  if (!p) return bad(404, "없는 제안서");
  if (["canceled", "rejected"].includes(p.status)) return json({ ok: false, cancel: true }, 409);
  const set = [], args = [];
  if (b.status !== undefined) { if (!PROPOSAL_STATUSES.includes(b.status)) return bad(400, "status 값 오류"); set.push("status=?"); args.push(b.status); }
  if (b.stage !== undefined) { set.push("stage=?"); args.push(str(b.stage, 120)); }
  if (b.preview !== undefined) {
    if (b.preview === null || typeof b.preview !== "object") return bad(400, "preview 는 객체여야 합니다");
    const s = JSON.stringify(b.preview);
    if (s.length > PREVIEW_MAX) return bad(413, "preview 가 너무 큽니다");
    set.push("preview=?"); args.push(s);
  }
  if (b.files !== undefined) { const f = validFiles(id, b.files); if (!f) return bad(400, "files 형식 오류"); set.push("files=?"); args.push(JSON.stringify(f)); }
  if (b.cost_usd !== undefined) { const n = Number(b.cost_usd); if (!Number.isFinite(n) || n < 0 || n > 10000) return bad(400, "cost_usd 범위 오류"); set.push("cost_usd=?"); args.push(n); }
  if (b.error !== undefined) { set.push("error=?"); args.push(b.error === null ? null : str(b.error, 300)); }
  if (!set.length) return bad(400, "바꿀 값이 없습니다");
  set.push("updated_at=?"); args.push(new Date().toISOString());
  await env.DB.prepare(`UPDATE proposals SET ${set.join(", ")} WHERE id=?`).bind(...args, id).run();
  if (b.status && b.status !== p.status && ["preview_ready", "done", "failed"].includes(b.status)) await notifyUser(env, p, b.status);
  return json({ ok: true });
}

// [WS4 추가] 제안서 정보: 이 에이전트가 맡은 작업의 제안서만. 사용자 id·이메일은 주지 않는다
async function proposalInfo(env, agentId, id, jobId) {
  const job = await jobs.claimedJob(env, jobId, agentId);
  if (!job || job.payload.proposal_id !== id) return bad(403, "이 에이전트가 맡은 제안서가 아닙니다");
  const p = await env.DB.prepare("SELECT id, bid_id, status, stage, profile_snap, options, uploads, preview FROM proposals WHERE id=?").bind(id).first();
  if (!p) return bad(404, "없는 제안서");
  const bid = await env.DB.prepare("SELECT id, no, ord, kind, name, org, dminstt, presmpt, budget, contract_method, award_method, category, clse_dt, regions, licenses, qual, attach, src FROM bids WHERE id=?").bind(p.bid_id).first();
  return json({ proposal: p, bid: bid || null }, 200, NO_STORE);
}

// [통합 추가] 공고 정보: 이 에이전트가 맡은 작업(payload.bid_id)의 공고만. 에이전트가 첨부 목록(attach)을 읽는다
async function bidInfo(env, agentId, id, jobId) {
  const job = await jobs.claimedJob(env, jobId, agentId);
  if (!job || String(job.payload?.bid_id || "") !== id) return bad(403, "이 에이전트가 맡은 공고가 아닙니다");
  const bid = await env.DB.prepare("SELECT id, no, ord, kind, name, org, dminstt, presmpt, budget, contract_method, award_method, category, clse_dt, regions, licenses, qual, attach, src FROM bids WHERE id=?").bind(id).first();
  if (!bid) return bad(404, "없는 공고");
  return json({ bid }, 200, NO_STORE);
}

// [AI 공고 요약] 다 만든 요약 저장. 맡은 작업인지(에이전트·종류·공고) 먼저 보고, 내용은 summaries.js 가 다시 검사한다.
// 요청한 분께 보내는 바로 알림은 응답 뒤에 따로 보낸다: 알림이 늦거나 실패해도 저장에는 영향이 없다
async function putSummary(req, env, agentId, id, c) {
  const b = await body(req);
  if (!b) return bad(400, "JSON 본문이 필요합니다");
  const job = await jobs.claimedJob(env, b.job_id, agentId);
  if (!job || job.type !== "ai_summary" || job.payload.bid_id !== id) return json({ error: "이 에이전트가 맡은 요약이 아닙니다", cancel: true }, 409, NO_STORE);
  const r = await saveSummary(env, job, id, b);
  if (r.done && c.ctx?.waitUntil) c.ctx.waitUntil(notifySummary(env, r.done).catch(() => {}));
  return json(r.body, r.status, NO_STORE);
}
// 주소에 적힌 공고 id: api 가 encodeURIComponent 로 보내므로 푼 뒤에 모양을 본다. 모양이 틀리면 ""
function bidIdOf(raw) {
  let id = "";
  try { id = decodeURIComponent(raw); } catch {}
  return /^[A-Za-z0-9:_-]{1,64}$/.test(id) ? id : "";
}

// ---------------------------------------------------------------- prompts
async function putPromptDefault(req, env, name) {
  if (!prompts.isPromptName(name)) return bad(400, "모르는 프롬프트 파일");
  const t = await req.text();
  try { return json({ ok: true, changed: await prompts.putDefault(env, name, t) }); } catch (e) { return bad(400, String(e.message || e).slice(0, 100)); }
}
async function getPrompts(env) {
  const o = await prompts.getOverrides(env);
  return json({ version: await prompts.promptsVersion(env), files: Object.fromEntries(Object.entries(o).map(([n, v]) => [n, { body: v.body, sha: v.sha }])) }, 200, NO_STORE);
}

// ---------------------------------------------------------------- 처리기
export async function handle(req, env, c) {
  const { p } = c;
  if (!p.startsWith("/api/agent/")) return null;
  const method = req.method === "HEAD" ? "GET" : req.method;
  const a = await authorize(req, env, p === "/api/agent/secrets" ? "secrets" : "main");
  if (a instanceof Response) return a;
  const { agentId } = a;
  try {
    if (p === "/api/agent/secrets" && method === "GET") return await secrets(req, env, agentId);
    if (p === "/api/agent/hello" && method === "POST") return await hello(req, env, agentId);
    if (p === "/api/agent/claim" && method === "POST") return await claim(req, env, agentId);
    if (p === "/api/agent/rows" && method === "POST") return await rows(req, env, agentId);
    if (p === "/api/agent/files" && (method === "PUT" || method === "GET")) return await filesRoute(req, env, agentId, c);
    if (p === "/api/agent/quota" && method === "POST") return await quotaRoute(req, env);
    if (p === "/api/agent/prompts" && method === "GET") return await getPrompts(env);
    let m = /^\/api\/agent\/prompts\/([A-Za-z0-9_.-]{1,60})$/.exec(p);
    if (m && method === "POST") return await putPromptDefault(req, env, m[1]);
    m = /^\/api\/agent\/jobs\/([^/]+)\/(heartbeat|complete|fail)$/.exec(p);
    if (m && method === "POST") {
      if (!JOB_RE.test(m[1])) return bad(400, "잘못된 작업 id");
      const b = (await body(req)) || {};
      if (m[2] === "heartbeat") return json(await jobs.heartbeat(env, m[1], agentId, b.progress ?? null));
      if (m[2] === "complete") { const r = await jobs.complete(env, m[1], agentId, b); return json(r, r.ok ? 200 : 409); }
      const r = await jobs.fail(env, m[1], agentId, { error: str(b.error, 500), retryable: b.retryable === true, cost_usd: b.cost_usd });
      return json(r, r.ok ? 200 : 409);
    }
    m = /^\/api\/agent\/proposal\/([a-f0-9]{32})$/.exec(p);
    if (m && method === "POST") return await proposal(req, env, agentId, m[1]);
    if (m && method === "GET") return await proposalInfo(env, agentId, m[1], c.url.searchParams.get("job") || "");
    m = /^\/api\/agent\/bids\/([^/]{1,200})(\/summary)?$/.exec(p);
    if (m && method === (m[2] ? "PUT" : "GET")) {
      const id = bidIdOf(m[1]);
      if (!id) return bad(400, "잘못된 공고 id");
      return m[2] ? await putSummary(req, env, agentId, id, c) : await bidInfo(env, agentId, id, c.url.searchParams.get("job") || "");
    }
  } catch (e) {
    await logEvent(env, "error", "agent", `${p}: ${String(e?.stack || e).slice(0, 300)}`);
    return bad(500, "server error");
  }
  return bad(404, "없는 경로");
}
