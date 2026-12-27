// [WS2] 관리 페이지 경로 (/admin*). 관리자가 아니면 모두 404 (있는지도 알리지 않는다).
// 관리자 판정은 요청마다 비밀값 ADMIN_KAKAO_IDS / ADMIN_GOOGLE_SUBS 로 다시 한다 (route() 가 env.USER.isAdmin 을 계산).
// ADMIN_ACCESS_REQUIRED=1 이면 Cloudflare Access 를 거친 요청만 받는다: 서명 토큰 Cf-Access-Jwt-Assertion 을 확인 (src/access.js,
//   ACCESS_TEAM_DOMAIN·ACCESS_AUD 필요). 이메일 헤더만으로는 통과하지 않는다. 실패하면 404.
// 키·설정·프롬프트 저장은 10분 안에 다시 로그인한 경우만 (users.reauth_at). 바뀔 때마다 감사 기록 + 운영자 메일 (값은 넣지 않음).
//
//   GET  /admin  /admin/settings  /admin/keys  /admin/prompts[/<파일>]  /admin/data  /admin/jobs  /admin/users  /admin/proposals  /admin/optout
//   GET  /admin.js
//   POST /admin/api/settings | secrets | prompts | jobs | backfill | stats | refetch | changes | users | proposals | optout   (폼, _csrf 필수 → 303 으로 돌아감)
import { html, json, text, SEC, PRIVATE, isAdmin } from "./http.js";
import { kstNowStr } from "./util.js";
import { requireUser, notFound, loginUrl } from "./auth.js";
import { reauthFresh, destroyAll } from "./session.js";
import { bindingStatus, db, getSettings, setSetting, metaGet, serviceStatuses } from "./platform.js";
import { SETTINGS, BOOL_KEYS, DEFAULTS, normalizeSetting, parseQuotaLines, quotaSettings, QUOTA_SERVICES, QUOTA_KEY_RE, featureStatus, aiConfig, aiSpentThisMonth, aiSpentParts, summaryLimits, ROOM_KEYS } from "./admin-settings.js";
import { summaryStats } from "./summaries.js";
import { GATE_KEYS } from "./summary-gate.js";
import { refreshHas, invalidateHas } from "./has.js";
import { putSecret, deleteSecret, setAgentReadable, listSecrets, reencryptAll, hasEncKey, keyVersion, SECRET_NAME_RE, SERVER_SECRETS } from "./crypto.js";
import * as prompts from "./prompts.js";
import * as jobs from "./jobs.js";
import { agentTokensSame } from "./agent-api.js";
import { verifyAccess } from "./access.js";
import { logEvent } from "./monitor.js";
import { refetchOpen, refetchStateOf, REFETCH_KEY, REFETCH_SIZES } from "./g2b.js";
import { backfillChanges, backfillStateOf, BACKFILL_KEY } from "./collect/diff.js";
import * as pages from "./admin-pages.js";
import { ADMIN_JS } from "./client/admin-js.js";
import { audit, auditAndNotify } from "./notify-admin.js";
import { keyStates, billingData, saveKeys, deleteKey, bizValue } from "./admin-billing.js";
import { KEY_GROUPS, KEY_DEFS, invalidateRuntime } from "./runtime-keys.js";
import { changePassword, hasAdminPassword } from "./admin-login.js";

const back = (path, params = {}) => new Response(null, { status: 303, headers: { location: `${path}${Object.keys(params).length ? `?${new URLSearchParams(params)}` : ""}`, ...SEC, ...PRIVATE } });
const page = (h) => html(h, 200, PRIVATE);

// 폼 본문 (urlencoded 또는 JSON). 같은 이름 여러 개는 getAll 로
async function formOf(req) {
  const ct = (req.headers.get("content-type") || "").toLowerCase();
  const t = await req.text();
  if (ct.startsWith("application/json")) {
    let o = {};
    try { o = JSON.parse(t) || {}; } catch {}
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(o)) for (const x of [].concat(v)) sp.append(k, typeof x === "string" ? x : JSON.stringify(x));
    return sp;
  }
  return new URLSearchParams(t);
}
// 재인증이 오래됐으면 다시 로그인하게 보낸다 (돌아올 곳: next)
function reauthGate(env, c, next) {
  if (reauthFresh(env.USER)) return null;
  if (env.USER.provider === "local") {
    const to = `/admin/login?reauth=1&next=${encodeURIComponent(next)}`;
    return c.p.startsWith("/admin/api/") && c.url.searchParams.get("format") === "json" ? json({ error: "reauth", login: to }, 401) : new Response(null, { status: 303, headers: { location: to, ...SEC, ...PRIVATE } });
  }
  if (c.p.startsWith("/admin/api/") && (c.url.searchParams.get("format") === "json")) return json({ error: "reauth", login: loginUrl(env.USER.provider, next, true) }, 401);
  return back(loginUrl(env.USER.provider, next, true).split("?")[0], { next, reauth: "1" });
}

// ---------------------------------------------------------------- 자료 모으기
async function safe(p, def) { try { return await p; } catch { return def; } }
async function dbSize(d) {
  if (!d) return null;
  try { const r = await d.prepare("SELECT 1").run(); if (Number.isFinite(r?.meta?.size_after)) return r.meta.size_after; } catch {}
  return safe(d.prepare("SELECT page_count * page_size AS b FROM pragma_page_count(), pragma_page_size()").first().then((r) => (Number.isFinite(r?.b) ? r.b : null)), null);
}
// "<기간>|<행 수>" → 지금 기간이면 행 수, 아니면 0
const agentRowsOf = (v, cur) => { const [p, n] = String(v || "").split("|"); return p === cur ? Number(n) || 0 : 0; };
async function healthData(env) {
  const since = new Date(Date.now() - 864e5).toISOString();
  // bids·prespecs·orderplans 의 first_seen 은 KST "YYYY-MM-DD HH:MM:SS" 라서 같은 모양으로 비교한다
  const sinceKst = new Date(Date.now() - 864e5 + 9 * 3600e3).toISOString().slice(0, 19).replace("T", " ");
  const cnt = (d, sql, ...a) => (d ? safe(d.prepare(sql).bind(...a).first().then((r) => r?.n ?? null), null) : null);
  const quotas = await quotaSettings(env);
  const usage = await safe(env.DB.prepare("SELECT service, op, n FROM api_usage WHERE day = (SELECT MAX(day) FROM api_usage) ORDER BY service, op").all().then((r) => r.results), []);
  const [services, agent, jobCounts, features, sDB, sH, sHB, logs, spent, sum, lim] = await Promise.all([
    serviceStatuses(env), safe(jobs.checkAgentHealth(env), { state: "unknown", agents: [] }), jobs.counts(env), featureStatus(env),
    dbSize(db(env, "DB")), dbSize(db(env, "HIST")), dbSize(db(env, "HISTB")),
    safe(env.DB.prepare("SELECT at, level, area, msg FROM logs WHERE level IN ('error','warn') ORDER BY at DESC LIMIT 20").all().then((r) => r.results), []),
    aiSpentParts(env), summaryStats(env), summaryLimits(env),
  ]);
  const H = db(env, "HIST");
  return {
    bindings: bindingStatus(env), services, agent, jobs: jobCounts, features, logs, ai: { spent, sum, lim },
    usage: usage.map((u) => ({ ...u, limit: quotas[`${u.service}_${u.op}`] ?? quotas[u.service] ?? null })),
    sizes: { DB: sDB, HIST: sH, HISTB: sHB },
    rowsWritten: Number(await metaGet(env, "rows_written_month", await metaGet(env, "rows_written", "0"))) || 0,
    agentRows: agentRowsOf(await metaGet(env, "agent_rows_month", ""), new Date().toISOString().slice(0, 7)),
    agentRowsToday: agentRowsOf(await metaGet(env, "agent_rows_day", ""), new Date().toISOString().slice(0, 10)),
    rows24: {
      bids: await cnt(env.DB, "SELECT COUNT(*) n FROM bids WHERE first_seen >= ?", sinceKst),
      prespecs: await cnt(env.DB, "SELECT COUNT(*) n FROM prespecs WHERE first_seen >= ?", sinceKst),
      orderplans: await cnt(env.DB, "SELECT COUNT(*) n FROM orderplans WHERE first_seen >= ?", sinceKst),
      bid_events: await cnt(env.DB, "SELECT COUNT(*) n FROM bid_events WHERE at >= ?", since),
      "HIST.awards": await cnt(H, "SELECT COUNT(*) n FROM awards WHERE updated_at >= ?", since),
      users: await cnt(env.DB, "SELECT COUNT(*) n FROM users WHERE created_at >= ?", since),
    },
    refetch: refetchStateOf(await metaGet(env, REFETCH_KEY, "")),
    changes: backfillStateOf(await metaGet(env, BACKFILL_KEY, "")),
    meta: { attach_rejected: await metaGet(env, "attach_rejected", "0"), status_values_seen: await metaGet(env, "status_values_seen", ""), bidder_coverage: await metaGet(env, "bidder_coverage", "") },
  };
}

async function settingsData(env) {
  const s = { ...DEFAULTS, ...(await getSettings(env, Object.keys(SETTINGS))) };
  for (const k of Object.keys(SETTINGS)) if (s[k] === "" && DEFAULTS[k] !== undefined && k.startsWith("feat_")) s[k] = DEFAULTS[k];
  const q = await quotaSettings(env);
  const quotas = {}, ops = [];
  for (const [k, v] of Object.entries(q)) (QUOTA_SERVICES.includes(k) ? (quotas[k] = v) : ops.push(`${k}=${v}`));
  const beta = await safe(env.DB.prepare("SELECT id, provider, provider_id, nickname FROM users WHERE ai_beta=1 ORDER BY id LIMIT 50").all().then((r) => r.results), []);
  const [spent, feats] = await Promise.all([aiSpentParts(env), safe(featureStatus(env), {})]);
  return { spent, summary: feats.summary || null, s, quotas, opLines: ops.sort().join("\n"), beta };
}

// ---------------------------------------------------------------- 저장
// [AI 공고 요약] 켜고 끄기·한도·키가 바뀌면 화면의 안내(meta 'has')를 다음 매시 작업까지 두지 않고 바로 다시 계산한다. 실패해도 저장은 그대로 끝난다
const SHOWN_KEYS = [...GATE_KEYS, ...ROOM_KEYS];
async function refreshShown(env) { try { await refreshHas(env); invalidateHas(); } catch {} }
async function saveSettings(env, c, req) {
  const g = reauthGate(env, c, "/admin/settings"); if (g) return g;
  const f = await formOf(req);
  const cur = { ...(await getSettings(env, Object.keys(SETTINGS))) };
  const next = {};
  try {
    for (const k of Object.keys(SETTINGS)) {
      if (BOOL_KEYS.includes(k)) next[k] = normalizeSetting(k, f.has(k) ? f.get(k) : "0");
      else if (k === "agency_sources") next[k] = normalizeSetting(k, f.getAll(k));
      else if (f.has(k)) next[k] = normalizeSetting(k, f.get(k));
    }
  } catch (e) {
    const bad = Object.keys(SETTINGS).find((k) => { try { if (f.has(k) && !BOOL_KEYS.includes(k) && k !== "agency_sources") normalizeSetting(k, f.get(k)); return false; } catch { return true; } });
    return back("/admin/settings", { err: "invalid", f: bad || "" });
  }
  // 하루 호출 한도
  const oldQ = await quotaSettings(env), newQ = {};
  for (const svc of QUOTA_SERVICES) {
    const v = String(f.get(`quota_${svc}`) ?? "").trim();
    if (!v) continue;
    if (!/^\d{1,8}$/.test(v)) return back("/admin/settings", { err: "invalid", f: `quota_${svc}` });
    newQ[svc] = String(Number(v));
  }
  try { for (const [k, v] of Object.entries(parseQuotaLines(f.get("quota_ops") || ""))) newQ[k.slice(6)] = v; }
  catch { return back("/admin/settings", { err: "invalid", f: "quota_ops" }); }
  const changed = [];
  const stmts = [];
  const now = new Date().toISOString();
  const put = (k, v) => stmts.push(env.DB.prepare("INSERT INTO settings (k, v, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT(k) DO UPDATE SET v=?2, updated_at=?3").bind(k, v, now));
  for (const [k, v] of Object.entries(next)) if ((cur[k] ?? DEFAULTS[k] ?? "") !== v || cur[k] === undefined) { if ((cur[k] ?? DEFAULTS[k] ?? "") !== v) changed.push(k); put(k, v); }
  for (const [k, v] of Object.entries(newQ)) if (String(oldQ[k] ?? "") !== v) { changed.push(`quota_${k}`); put(`quota_${k}`, v); }
  for (const k of Object.keys(oldQ)) if (!(k in newQ) && QUOTA_KEY_RE.test(`quota_${k}`)) { changed.push(`quota_${k}`); stmts.push(env.DB.prepare("DELETE FROM settings WHERE k=?").bind(`quota_${k}`)); }
  if (stmts.length) await env.DB.batch(stmts);
  if (!changed.length) return back("/admin/settings", { ok: "same" });
  if (changed.some((k) => SHOWN_KEYS.includes(k))) await refreshShown(env);
  await auditAndNotify(env, req, env.USER, "setting_set", changed.join(",").slice(0, 190));
  return back("/admin/settings", { ok: "saved" });
}

async function saveSecret(env, c, req) {
  const g = reauthGate(env, c, "/admin/keys"); if (g) return g;
  const f = await formOf(req);
  const op = f.get("op");
  if (op === "reencrypt") {
    const r = await reencryptAll(env);
    await auditAndNotify(env, req, env.USER, "secret_reencrypt", `${r.done}개`);
    return back("/admin/keys", r.failed ? { err: "failed", f: `${r.failed}개 실패` } : { ok: "reenc", n: String(r.done) });
  }
  const name = op === "set" && f.get("name") === "_custom" ? String(f.get("custom") || "").trim() : String(f.get("name") || "");
  // 서버가 스스로 만드는 값(바로 알림의 서명 키)은 지우기만 된다
  if (!SECRET_NAME_RE.test(name) || (op !== "delete" && Object.hasOwn(SERVER_SECRETS, name))) return back("/admin/keys", { err: "invalid", f: "name" });
  if (op === "set") {
    if (!hasEncKey(env)) return back("/admin/keys", { err: "nokey" });
    const v = String(f.get("value") || "").trim();
    if (!v || v.length > 4096) return back("/admin/keys", { err: "invalid", f: "value" });
    await putSecret(env, name, v, { agentReadable: f.get("agent_readable") === "1", userId: env.USER.id });
    if (name === "ANTHROPIC_API_KEY") await refreshShown(env);
    await auditAndNotify(env, req, env.USER, "secret_set", name);
    return back("/admin/keys", { ok: "saved" });
  }
  if (op === "delete") {
    if (!(await deleteSecret(env, name))) return back("/admin/keys", { err: "notfound" });
    if (name === "ANTHROPIC_API_KEY") await refreshShown(env);
    await auditAndNotify(env, req, env.USER, "secret_delete", name);
    return back("/admin/keys", { ok: "deleted" });
  }
  if (op === "readable") {
    const on = f.get("on") === "1";
    if (!(await setAgentReadable(env, name, on))) return back("/admin/keys", { err: "notfound" });
    await auditAndNotify(env, req, env.USER, "secret_agent_readable", `${name}=${on ? 1 : 0}`);
    return back("/admin/keys", { ok: "saved" });
  }
  return back("/admin/keys", { err: "invalid", f: "op" });
}

async function savePrompt(env, c, req) {
  const f = await formOf(req);
  const name = String(f.get("name") || "");
  if (!prompts.isPromptName(name)) return back("/admin/prompts", { err: "notfound" });
  const to = `/admin/prompts/${encodeURIComponent(name)}`;
  const g = reauthGate(env, c, to); if (g) return g;
  const op = f.get("op");
  try {
    if (op === "set" || op === "restore") {
      let body = f.get("body");
      if (op === "restore") {
        const h = await prompts.historyBody(env, Number(f.get("hid")));
        if (!h || h.name !== name || h.body == null) return back(to, { err: "notfound" });
        body = h.body;
      }
      const r = await prompts.setOverride(env, name, body, env.USER.id);
      if (r === "same") return back(to, { ok: "same" });
      await auditAndNotify(env, req, env.USER, r === "reverted" ? "prompt_revert" : "prompt_set", name);
      return back(to, { ok: r === "reverted" ? "reverted" : "saved" });
    }
    if (op === "revert") {
      if (!(await prompts.revert(env, name, env.USER.id))) return back(to, { ok: "same" });
      await auditAndNotify(env, req, env.USER, "prompt_revert", name);
      return back(to, { ok: "reverted" });
    }
  } catch (e) { return back(to, { err: "invalid", f: String(e?.message || "").slice(0, 60) }); }
  return back(to, { err: "invalid", f: "op" });
}

const JOB_ID = /^[a-f0-9]{32}$/;
async function jobAction(env, req) {
  const f = await formOf(req), id = String(f.get("id") || ""), op = f.get("op");
  if (!JOB_ID.test(id)) return back("/admin/jobs", { err: "invalid", f: "id" });
  let ok = false;
  if (op === "cancel") ok = await jobs.cancel(env, id);
  else if (op === "retry") ok = await jobs.retry(env, id);
  else if (op === "priority") ok = await jobs.setPriority(env, id, Number(f.get("priority")));
  else return back("/admin/jobs", { err: "invalid", f: "op" });
  if (ok) await audit(env, req, env.USER.id, `job_${op}`, id);
  return back("/admin/jobs", ok ? { ok: "done" } : { err: "notfound" });
}

async function backfill(env, req) {
  const f = await formOf(req), years = Number(f.get("years"));
  if (!Number.isInteger(years) || years < 1 || years > 5) return back("/admin/data", { err: "invalid", f: "years" });
  const r = await jobs.enqueueBackfill(env, years, { createdBy: env.USER.id });
  if (!r.ok) return back("/admin/data", { err: "failed" });
  await setSetting(env, "backfill_years", String(years));
  await audit(env, req, env.USER.id, "backfill_start", `${years}년 ${r.created}/${r.total}`);
  return back("/admin/data", { ok: "queued", n: String(r.created) });
}
async function stats(env, req) {
  const f = await formOf(req), years = Number(f.get("years"));
  if (!Number.isInteger(years) || years < 1 || years > 5) return back("/admin/data", { err: "invalid", f: "years" });
  const r = await jobs.enqueue(env, { type: "compute_stats", payload: { years }, priority: 3, dedupe: `stats:years:${years}:${kstNowStr().slice(0, 13)}`, created_by: env.USER.id });
  if (!r.ok) return back("/admin/data", { err: "failed" });
  await audit(env, req, env.USER.id, "stats_start", `${years}년`);
  return back("/admin/data", { ok: r.created ? "queued" : "same" });
}

// 열린 공고 다시 받기 (/admin 의 버튼). 한 번에 몇 쪽만 처리하고 이어서 한다 (src/g2b.js refetchOpen)
async function refetchAction(env, req) {
  const f = await formOf(req), op = f.get("op");
  if (op !== "run" && op !== "restart") return back("/admin", { err: "invalid", f: "op" });
  let r;
  const rows = f.get("rows") || "";
  if (rows && !Object.hasOwn(REFETCH_SIZES, rows)) return back("/admin", { err: "invalid", f: "rows" });
  try { r = await refetchOpen(env, { restart: op === "restart", rows: rows || undefined }); }
  catch (e) { await logEvent(env, "warn", "admin", `열린 공고 다시 받기 실패: ${String(e?.message || e).slice(0, 200)}`); return back("/admin", { err: "failed" }); }
  await audit(env, req, env.USER.id, "refetch_open", `${op} 확인 ${r.runSeen} 채움 ${r.runFilled}${r.done ? " 끝" : ""}${r.ok ? "" : " 오류"}`.slice(0, 190));
  if (!r.ok) { await logEvent(env, "warn", "admin", `열린 공고 다시 받기 중단: ${r.error}`); return back("/admin", { err: "failed", f: String(r.error || "").slice(0, 60) }); }
  return back("/admin", { ok: r.done ? "refetched" : "refetch", n: String(r.runFilled) });
}

// [출시 3] 정정 이력 채우기 (/admin 의 버튼): 예전에 들어온 정정공고를 200건씩 직전 차수와 비교해 change 사건으로 남긴다.
// 사건 시각은 그 공고가 처음 들어온 때로 적으므로 오래된 정정이 '최근 정정'으로 보이거나 메일에 다시 나가지 않는다
async function changesAction(env, req) {
  await formOf(req);
  let r;
  try { r = await backfillChanges(env, { limit: 200 }); }
  catch (e) { await logEvent(env, "warn", "admin", `정정 이력 채우기 실패: ${String(e?.message || e).slice(0, 200)}`); return back("/admin", { err: "failed" }); }
  await audit(env, req, env.USER.id, "change_backfill", `채움 ${r.written} 남음 ${r.left}`);
  return back("/admin", { ok: r.done ? "changesdone" : "changes", n: String(r.written) });
}

async function userAction(env, req) {
  const f = await formOf(req), id = Number(f.get("id")), on = f.get("on") === "1", op = f.get("op");
  if (!Number.isInteger(id) || id < 1) return back("/admin/users", { err: "invalid", f: "id" });
  const u = await env.DB.prepare("SELECT id, provider, provider_id, status FROM users WHERE id=?").bind(id).first();
  if (!u) return back("/admin/users", { err: "notfound" });
  if (op === "beta") await env.DB.prepare("UPDATE users SET ai_beta=? WHERE id=?").bind(on ? 1 : 0, id).run();
  else if (op === "block") {
    if (on && isAdmin(env, { ...u, status: "active" })) return back("/admin/users", { err: "invalid", f: "관리자는 차단할 수 없습니다" });
    await env.DB.prepare("UPDATE users SET status=? WHERE id=?").bind(on ? "blocked" : "active", id).run();
    if (on) await destroyAll(env, id);
  } else return back("/admin/users", { err: "invalid", f: "op" });
  await audit(env, req, env.USER.id, `user_${op}`, `${id}=${on ? 1 : 0}`);
  return back("/admin/users", { ok: "saved" });
}

async function proposalAction(env, req) {
  const f = await formOf(req), id = String(f.get("id") || ""), op = f.get("op");
  if (!JOB_ID.test(id)) return back("/admin/proposals", { err: "invalid", f: "id" });
  const now = new Date().toISOString();
  if (op === "approve") {
    const r = await env.DB.prepare("UPDATE proposals SET status='approved', updated_at=? WHERE id=? AND status='requested' RETURNING id").bind(now, id).first();
    if (!r) return back("/admin/proposals", { err: "notfound" });
    const j = await jobs.startProposalPipeline(env, id, { createdBy: env.USER.id });
    if (!j.ok) return back("/admin/proposals", { err: "failed", f: String(j.error || "").slice(0, 60) });
  } else if (op === "reject") {
    const r = await env.DB.prepare("UPDATE proposals SET status='rejected', updated_at=? WHERE id=? AND status='requested' RETURNING id").bind(now, id).first();
    if (!r) return back("/admin/proposals", { err: "notfound" });
  } else return back("/admin/proposals", { err: "invalid", f: "op" });
  await audit(env, req, env.USER.id, `proposal_${op}`, id);
  return back("/admin/proposals", { ok: "done" });
}

async function optoutAction(env, req) {
  const f = await formOf(req), op = f.get("op"), bizno = String(f.get("bizno") || "").replace(/\D/g, "");
  if (!/^\d{10}$/.test(bizno)) return back("/admin/optout", { err: "invalid", f: "bizno" });
  if (op === "add") await env.DB.prepare("INSERT OR IGNORE INTO company_optout (bizno, created_at, note) VALUES (?,?,?)").bind(bizno, new Date().toISOString(), String(f.get("note") || "").slice(0, 200)).run();
  else if (op === "delete") await env.DB.prepare("DELETE FROM company_optout WHERE bizno=?").bind(bizno).run();
  else return back("/admin/optout", { err: "invalid", f: "op" });
  await audit(env, req, env.USER.id, `optout_${op}`, bizno);
  return back("/admin/optout", { ok: op === "add" ? "saved" : "deleted" });
}

// 운영 키 (/admin/keys 의 묶음 칸)
const BACKS = ["/admin/keys", "/admin/billing"];
async function keysAction(env, c, req) {
  const f = await formOf(req);
  const to = BACKS.includes(f.get("back")) ? f.get("back") : "/admin/keys";
  const g = reauthGate(env, c, to); if (g) return g;
  if (!hasEncKey(env)) return back(to, { err: "nokey" });
  if (f.get("op") === "delete") {
    const name = String(f.get("name") || "");
    if (!KEY_DEFS[name]) return back(to, { err: "invalid", f: "name" });
    if (!(await deleteKey(env, name))) return back(to, { err: "notfound" });
    await auditAndNotify(env, req, env.USER, "secret_delete", name);
    return back(to, { ok: "deleted" });
  }
  const grp = KEY_GROUPS.find((x) => x.id === f.get("group"));
  if (f.get("op") !== "save" || !grp) return back(to, { err: "invalid", f: "group" });
  const r = await saveKeys(env, f, grp.keys.map((k) => k.name));
  if (!r.ok) return back(to, { err: "invalid", f: r.field });
  if (!r.saved.length) return back(to, { ok: "same" });
  await auditAndNotify(env, req, env.USER, "secret_set", r.saved.join(","));
  return back(`${to}`, { ok: "saved" });
}

// 결제 관리 (/admin/billing)
const SUB_ID = /^[A-Za-z0-9_-]{16,64}$/;
async function billingAction(env, c, req) {
  const f = await formOf(req), op = f.get("op");
  const g = reauthGate(env, c, "/admin/billing"); if (g) return g;
  if (op === "keys") {
    const set = { payapp: ["PAYAPP_USERID", "PAYAPP_LINKKEY", "PAYAPP_LINKVAL"], price: ["PRICE", "PAY_DAYS", "TRIAL_DAYS"] }[f.get("set")];
    if (!set) return back("/admin/billing", { err: "invalid", f: "set" });
    if (!hasEncKey(env)) return back("/admin/billing", { err: "nokey" });
    const r = await saveKeys(env, f, set);
    if (!r.ok) return back("/admin/billing", { err: "invalid", f: r.field });
    if (!r.saved.length) return back("/admin/billing", { ok: "same" });
    await auditAndNotify(env, req, env.USER, "billing_set", r.saved.join(","));
    return back("/admin/billing", { ok: "saved" });
  }
  if (op === "biz") {
    if (!hasEncKey(env)) return back("/admin/billing", { err: "nokey" });
    const v = bizValue(f);
    if (!v.ok) return back("/admin/billing", { err: "invalid", f: v.field });
    await putSecret(env, "BIZ_INFO", v.value, { userId: env.USER.id });
    invalidateRuntime();
    await auditAndNotify(env, req, env.USER, "billing_set", "BIZ_INFO");
    return back("/admin/billing", { ok: "saved" });
  }
  if (op === "extend" || op === "end") {
    const id = String(f.get("id") || "");
    if (!SUB_ID.test(id)) return back("/admin/billing", { err: "invalid", f: "id" });
    const nowIso = new Date().toISOString();
    let r;
    if (op === "extend") {
      const days = Number(f.get("days"));
      if (!Number.isInteger(days) || days < 1 || days > 365) return back("/admin/billing", { err: "invalid", f: "일수 (1~365)" });
      r = await env.DB.prepare(`UPDATE subs SET paid_until = strftime('%Y-%m-%dT%H:%M:%fZ', max(julianday(coalesce(paid_until, ?1)), julianday(?1)) + ?2) WHERE id=?3 AND confirmed=1`).bind(nowIso, days, id).run();
      if (r.meta.changes) await audit(env, req, env.USER.id, "sub_extend", `${days}일`);
    } else {
      r = await env.DB.prepare("UPDATE subs SET paid_until=? WHERE id=? AND paid_until > ?").bind(nowIso, id, nowIso).run();
      if (r.meta.changes) await audit(env, req, env.USER.id, "sub_end", "");
    }
    return back("/admin/billing", r.meta.changes ? { ok: "done" } : { err: "notfound" });
  }
  return back("/admin/billing", { err: "invalid", f: "op" });
}

async function passwordAction(env, c, req) {
  if (env.USER.provider !== "local") return back("/admin/keys", { err: "invalid", f: "비밀번호 로그인 계정이 아닙니다" });
  const g = reauthGate(env, c, "/admin/keys"); if (g) return g;
  const first = !(await hasAdminPassword(env));
  const err = await changePassword(env, req, await formOf(req));
  if (first) return err ? back("/admin", { err: "pw", f: err }) : back("/admin", { ok: "pw" });
  return err ? back("/admin/keys", { err: "pw", f: err }) : back("/admin/keys", { ok: "pw" });
}

// ---------------------------------------------------------------- 처리기
export async function handle(req, env, c) {
  const { p, m, url } = c;
  if (p !== "/admin" && p !== "/admin.js" && !p.startsWith("/admin/")) return null;
  // 로그인하지 않았으면 관리자 비밀번호 로그인으로 (화면 요청만. API 는 404)
  if (!env.USER && m === "GET" && p !== "/admin.js") return new Response(null, { status: 303, headers: { location: `/admin/login?next=${encodeURIComponent(p)}`, ...SEC, ...PRIVATE } });
  const deny = requireUser(env, c, { admin: true });
  if (deny) return deny;
  // 처음 비밀번호(1234)로 들어온 상태: 새 비밀번호를 정하기 전에는 팝업만 보이고, 비밀번호 정하기 말고는 아무것도 못 한다
  if (env.USER.provider === "local" && p !== "/admin.js" && !(await hasAdminPassword(env))) {
    if (m === "POST" && p === "/admin/api/password") return passwordAction(env, c, req);
    if (m === "GET") return page(pages.firstPasswordPage(env, url));
    return back("/admin");
  }
  if (env.ADMIN_ACCESS_REQUIRED === "1") {
    const a = await verifyAccess(env, req);
    if (!a.ok) { await logEvent(env, "warn", "admin", `Access 확인 실패: ${a.error}`); return notFound(env, c); }
  }
  if (m === "GET") {
    if (p === "/admin.js") return text(ADMIN_JS, 200, "text/javascript", { "cache-control": "no-store" });
    if (p === "/admin" || p === "/admin/") return page(pages.healthPage(env, url, await healthData(env)));
    if (p === "/admin/settings") return page(pages.settingsPage(env, url, await settingsData(env)));
    if (p === "/admin/keys") {
      const fetches = await safe(env.DB.prepare("SELECT at, ip, country, target FROM audit WHERE action='secret_fetch' ORDER BY id DESC LIMIT 30").all().then((r) => r.results), []);
      const secrets = await listSecrets(env);
      return page(pages.keysPage(env, url, { secrets, states: keyStates(env, secrets), hasKey: hasEncKey(env), kv: keyVersion(env), fetches, tokensSame: await agentTokensSame(env) }));
    }
    if (p === "/admin/billing") return page(pages.billingPage(env, url, await billingData(env, url), keyStates(env, await listSecrets(env))));
    if (p === "/admin/prompts") return page(pages.promptsPage(env, url, { defaults: await prompts.getDefaults(env), overrides: await prompts.getOverrides(env), version: await prompts.promptsVersion(env) }));
    const pm = /^\/admin\/prompts\/([^/]+)$/.exec(p);
    if (pm) {
      let name = "";
      try { name = decodeURIComponent(pm[1]); } catch {}
      if (!prompts.isPromptName(name)) return notFound(env, c);
      const def = (await prompts.getDefaults(env))[name] || null, ovr = (await prompts.getOverrides(env))[name] || null;
      return page(pages.promptEditPage(env, url, { name, def, ovr, hist: await prompts.history(env, name), diff: def && ovr ? prompts.lineDiff(def.body, ovr.body) : null }));
    }
    if (p === "/admin/data") {
      const [bf, st, bd, s] = await Promise.all([jobs.counts(env, "backfill_g2b"), jobs.counts(env, "compute_stats"), jobs.counts(env, "collect_bidders"), getSettings(env, ["backfill_years"])]);
      const done3 = await safe(env.DB.prepare("SELECT COUNT(*) n FROM jobs WHERE type='backfill_g2b' AND status='done' AND finished_at >= ?").bind(new Date(Date.now() - 3 * 864e5).toISOString()).first().then((r) => r?.n || 0), 0);
      const left = bf.queued + bf.running;
      const eta = left && done3 ? `${Math.ceil(left / (done3 / 3))}일` : "";
      return page(pages.dataPage(env, url, { backfill: bf, stats: st, bidders: bd, years: Number(s.backfill_years) || 3, eta, histOk: !!db(env, "HIST") }));
    }
    if (p === "/admin/jobs") {
      const status = jobs.STATUSES.includes(url.searchParams.get("status")) ? url.searchParams.get("status") : "";
      const type = jobs.TYPES.includes(url.searchParams.get("type")) ? url.searchParams.get("type") : "";
      const where = [], args = [];
      if (status) { where.push("status=?"); args.push(status); }
      if (type) { where.push("type=?"); args.push(type); }
      const rows = await safe(env.DB.prepare(`SELECT id, type, status, priority, attempts, max_attempts, payload, progress, error, run_after, claimed_by FROM jobs ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY created_at DESC LIMIT 100`).bind(...args).all().then((r) => r.results), []);
      return page(pages.jobsPage(env, url, { rows, counts: await jobs.counts(env), filter: { status, type } }));
    }
    if (p === "/admin/users") {
      const rows = await safe(env.DB.prepare("SELECT id, provider, provider_id, nickname, email, email_ok, ai_beta, status, created_at, last_login_at FROM users ORDER BY id DESC LIMIT 200").all().then((r) => r.results), []);
      return page(pages.usersPage(env, url, { rows: rows.map((u) => ({ ...u, admin: isAdmin(env, { ...u, provider_id: String(u.provider_id), status: "active" }) })) }));
    }
    if (p === "/admin/proposals") {
      const rows = await safe(env.DB.prepare(`SELECT p.id, p.user_id, p.bid_id, p.status, p.stage, p.cost_usd, p.error, p.created_at, u.nickname, b.name AS bid_name,
          json_extract(CASE WHEN json_valid(p.preview) THEN p.preview END, '$.engine') AS engine
        FROM proposals p LEFT JOIN users u ON u.id = p.user_id LEFT JOIN bids b ON b.id = p.bid_id ORDER BY p.created_at DESC LIMIT 100`).all().then((r) => r.results), []);
      return page(pages.proposalsPage(env, url, { rows, spent: await aiSpentThisMonth(env), budget: (await aiConfig(env)).monthlyBudget }));
    }
    if (p === "/admin/optout") {
      const rows = await safe(env.DB.prepare("SELECT bizno, note, created_at FROM company_optout ORDER BY created_at DESC LIMIT 500").all().then((r) => r.results), []);
      return page(pages.optoutPage(env, url, { rows }));
    }
  }
  if (m === "POST") {
    if (p === "/admin/api/settings") return saveSettings(env, c, req);
    if (p === "/admin/api/secrets") return saveSecret(env, c, req);
    if (p === "/admin/api/keys") return keysAction(env, c, req);
    if (p === "/admin/api/billing") return billingAction(env, c, req);
    if (p === "/admin/api/password") return passwordAction(env, c, req);
    if (p === "/admin/api/prompts") return savePrompt(env, c, req);
    if (p === "/admin/api/jobs") return jobAction(env, req);
    if (p === "/admin/api/backfill") return backfill(env, req);
    if (p === "/admin/api/stats") return stats(env, req);
    if (p === "/admin/api/refetch") return refetchAction(env, req);
    if (p === "/admin/api/changes") return changesAction(env, req);
    if (p === "/admin/api/users") return userAction(env, req);
    if (p === "/admin/api/proposals") return proposalAction(env, req);
    if (p === "/admin/api/optout") return optoutAction(env, req);
  }
  return notFound(env, c);
}
