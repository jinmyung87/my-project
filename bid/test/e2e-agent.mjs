// [WS2] PC 에이전트 API E2E (/api/agent/*). wrangler dev --test-scheduled 가 .dev.vars(.dev.vars.example) 값으로 떠 있어야 한다
// (AGENT_TOKEN=test-agent-token, AGENT_SECRETS_TOKEN=test-secrets-token, 목 로그인 켜짐, FILES 로컬 R2).
//   BASE, PERSIST 는 e2e.mjs 와 같다.
import { execSync } from "node:child_process";
import { client, login } from "./unit/flow.mjs";

const BASE = process.env.BASE || "http://127.0.0.1:8788";
const PERSIST = process.env.PERSIST ? ` --persist-to "${process.env.PERSIST}"` : "";
const TOKEN = process.env.AGENT_TOKEN || "test-agent-token", STOKEN = process.env.AGENT_SECRETS_TOKEN || "test-secrets-token";
let passed = 0;
const ok = (c, m) => { if (!c) { console.error("FAIL:", m); if (!process.env.KEEP) process.exit(1); process.exitCode = 1; return; } passed++; console.log("ok -", m); };
const sqlOnce = (q, db = "bid-alert") => JSON.parse(execSync(`node node_modules/wrangler/bin/wrangler.js d1 execute ${db} --local --json${PERSIST} --command "${q.replace(/"/g, '\\"')}"`, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 90000 }))[0].results;
const sql = (q, db) => { for (let i = 0; ; i++) { try { return sqlOnce(q, db); } catch (e) { if (i >= 2) throw e; execSync("node -e \"setTimeout(()=>{},3000)\""); } } };
const H = (extra = {}) => ({ authorization: `Bearer ${TOKEN}`, "x-agent-id": "e2e-pc", ...extra });
const call = (p, init = {}) => fetch(BASE + p, { redirect: "manual", ...init, headers: { ...H(), ...(init.headers || {}) } });
const post = (p, body, h = {}) => call(p, { method: "POST", headers: { "content-type": "application/json", ...h }, body: JSON.stringify(body) });
const now = () => new Date().toISOString();
const jid = (c) => c.repeat(32);
const addJob = (id, type, payload, extra = "") => sql(`INSERT INTO jobs (id, type, status, priority, payload, dedupe, attempts, max_attempts, run_after, created_at) VALUES ('${id}', '${type}', 'queued', 9, '${JSON.stringify(payload)}', 'e2eagent:${id}', 0, 3, '${now()}', '${now()}')${extra}`);

sql("DELETE FROM jobs; DELETE FROM agents; DELETE FROM rl; DELETE FROM api_usage; DELETE FROM agent_ips; DELETE FROM audit WHERE action='secret_fetch'; DELETE FROM settings WHERE k IN ('agent_code_hash','agency_sources'); DELETE FROM bids WHERE id LIKE 'e2eag%' OR id LIKE 'lh:%'; DELETE FROM attachments; DELETE FROM settings_secrets; DELETE FROM prompt_defaults;");

// 1) 인증
ok((await fetch(BASE + "/api/agent/hello", { method: "POST", body: "{}" })).status === 401, "no token -> 401");
ok((await post("/api/agent/hello", {}, { authorization: "Bearer not-the-token" })).status === 401, "wrong token -> 401");
ok((await call("/api/agent/secrets")).status === 401, "AGENT_TOKEN on /secrets -> 401");
ok((await post("/api/agent/hello", {}, { authorization: `Bearer ${STOKEN}` })).status === 401, "secrets token on the main API -> 401");
ok((await post("/api/agent/hello", {}, { "x-agent-id": "../bad id" })).status === 400, "bad x-agent-id -> 400");
const crossSite = await post("/api/agent/hello", { version: "1" }, { origin: "https://elsewhere.example" });
ok(crossSite.status === 200, "server-to-server: Origin/CSRF checks do not apply to /api/agent/*");

// 2) hello: 코드 해시
sql(`INSERT INTO settings (k, v, updated_at) VALUES ('agent_code_hash', '${"a".repeat(64)}', '${now()}')`);
const h409 = await post("/api/agent/hello", { version: "0.1.0", host: "OWNER-PC", code_hash: "b".repeat(64), caps: ["extract"] });
ok(h409.status === 409 && (await h409.json()).error === "update required", "hello with a different code hash -> 409 update required");
addJob(jid("1"), "compute_stats", { years: 1 });
ok((await post("/api/agent/claim", { types: ["compute_stats"] })).status === 409, "no jobs handed out after a 409 hello");
const h200 = await post("/api/agent/hello", { version: "0.1.0", host: "OWNER-PC", code_hash: "a".repeat(64), caps: ["extract", "claude-cli"] });
const hb = await h200.json();
ok(h200.status === 200 && hb.settings && "ai_engine" in hb.settings && "ai_cli_auth" in hb.settings && "quotas" in hb.settings && !JSON.stringify(hb).includes(TOKEN), "hello -> settings (engine, cli auth, quotas), no secrets");
ok(sql("SELECT host, version FROM agents WHERE id='e2e-pc'")[0].host === "OWNER-PC", "agent row stored");
sql("DELETE FROM settings WHERE k='agent_code_hash'");

// 3) claim -> heartbeat -> rows
const c1 = await post("/api/agent/claim", { types: ["compute_stats"] });
const j1 = (await c1.json()).job;
ok(c1.status === 200 && j1.id === jid("1") && j1.payload.years === 1, "claim returns the job with its payload");
ok((await post("/api/agent/claim", { types: ["compute_stats"] })).status === 204, "nothing left -> 204");
const hbr = await (await post(`/api/agent/jobs/${j1.id}/heartbeat`, { progress: "50%" })).json();
ok(hbr.ok === true && hbr.cancel === false, "heartbeat ok");
const sm = await post("/api/agent/rows", { job_id: j1.id, table: "stats_month", rows: [{ dim: "cat", key: "청소", ym: "2026-11", kind: "용역", notices: 3, awards: 2, nobids: 1, avg_rate: 87.5 }] });
ok(sm.status === 200 && (await sm.json()).written === 1, "in-scope rows (HIST.stats_month) written");
ok(sql("SELECT notices FROM stats_month WHERE key='청소'", "bid-hist")[0].notices === 3, "row landed in the HIST database");
ok((await post("/api/agent/rows", { job_id: j1.id, table: "bids", rows: [{ id: "e2eag1", name: "x" }] })).status === 403, "out-of-scope table -> 403");
ok((await post("/api/agent/rows", { job_id: j1.id, table: "users", rows: [{ id: 1 }] })).status === 403, "users table -> 403");
ok((await post("/api/agent/rows", { job_id: jid("9"), table: "stats_month", rows: [{ dim: "a", key: "b", ym: "2026-01", kind: "x" }] })).status === 403, "unclaimed job -> 403");
ok((await post("/api/agent/rows", { job_id: j1.id, table: "stats_month", rows: [{ dim: "a", key: "b", ym: "2026-01", kind: "x" }] }, { "x-agent-id": "other-pc" })).status === 403, "another agent's job -> 403");
ok((await post("/api/agent/rows", { job_id: j1.id, table: "stats_month", rows: [] })).status === 400, "empty rows -> 400");

// 4) complete: result 안의 type 은 무시
const cnt0 = sql("SELECT COUNT(*) AS n FROM jobs")[0].n;
const done = await post(`/api/agent/jobs/${j1.id}/complete`, { result: { type: "ai_proposal", payload: { proposal_id: jid("c"), phase: "draft" } }, cost_usd: 0 });
const db1 = await done.json();
ok(done.status === 200 && db1.ok && db1.next.length === 0 && sql("SELECT COUNT(*) AS n FROM jobs")[0].n === cnt0, "complete with result.type -> no extra job");
ok(sql(`SELECT status FROM jobs WHERE id='${j1.id}'`)[0].status === "done", "job marked done");

// 5) collect_agency: 켠 출처·src·id 접두어
sql(`INSERT INTO settings (k, v, updated_at) VALUES ('agency_sources', 'lh', '${now()}')`);
addJob(jid("2"), "collect_agency", { source: "lh" });
const j2 = (await (await post("/api/agent/claim", { types: ["collect_agency"] })).json()).job;
const lhRow = { id: "lh:e2e1", no: "e2e1", kind: "공사", name: "LH 시험 공사", ntce_dt: "2026-12-01 09:00:00", clse_dt: "2099-12-31 18:00:00", src: "lh",
  attach: [{ n: "공고.pdf", u: "https://ebid.lh.or.kr/a.pdf" }, { n: "x", u: "http://ebid.lh.or.kr/b.pdf" }, { n: "y", u: "https://evil.example/c.pdf" }] };
const ag = await post("/api/agent/rows", { job_id: j2.id, table: "bids", rows: [lhRow] });
const agb = await ag.json();
ok(ag.status === 200 && agb.written === 1 && agb.dropped_urls === 2, "agency row written; http: and foreign attach URLs dropped");
ok(sql("SELECT src FROM bids WHERE id='lh:e2e1'")[0].src === "lh", "src kept for the enabled source");
ok([400, 403].includes((await post("/api/agent/rows", { job_id: j2.id, table: "bids", rows: [{ ...lhRow, src: "d2b" }] })).status), "wrong src -> refused");
ok([400, 403].includes((await post("/api/agent/rows", { job_id: j2.id, table: "bids", rows: [{ ...lhRow, id: "e2eag2" }] })).status), "id without the source prefix -> refused");

// 6) 파일
addJob(jid("3"), "fetch_attachments", { bid_id: "e2eag-bid" });
const j3 = (await (await post("/api/agent/claim", { types: ["fetch_attachments"] })).json()).job;
const fkey = "att/e2eag-bid/1.pdf";
const stream = new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode("%PDF-1.7 chunked")); c.close(); } });
const noLen = await fetch(`${BASE}/api/agent/files?key=${encodeURIComponent(fkey)}&job=${j3.id}`, { method: "PUT", headers: H(), body: stream, duplex: "half" });
ok(noLen.status === 411, "file PUT without content-length -> 411");
ok((await call(`/api/agent/files?key=${encodeURIComponent("att/e2eag-bid/../../x")}&job=${j3.id}`, { method: "PUT", body: "x" })).status === 400, "bad key -> 400");
ok((await call(`/api/agent/files?key=${encodeURIComponent("att/other-bid/1.pdf")}&job=${j3.id}`, { method: "PUT", body: "x" })).status === 403, "key of another bid -> 403");
const put = await call(`/api/agent/files?key=${encodeURIComponent(fkey)}&job=${j3.id}`, { method: "PUT", body: "%PDF-1.7 hello" });
const putb = await put.json();
if (put.status === 503) ok(/FILES/.test(putb.error), "FILES binding absent -> 503 (feature off)");
else {
  ok(put.status === 200 && putb.size === 14, "file PUT with content-length stored in R2");
  const g = await call(`/api/agent/files?key=${encodeURIComponent(fkey)}&job=${j3.id}`);
  ok(g.status === 200 && (await g.text()) === "%PDF-1.7 hello" && g.headers.get("content-type") === "application/octet-stream", "file GET returns the same bytes as octet-stream");
}
const att = await post("/api/agent/rows", { job_id: j3.id, table: "attachments", rows: [{ bid_id: "e2eag-bid", sno: 1, name: "<b>규격서</b>.pdf", url: "https://www.g2b.go.kr/f.pdf", status: "fetched" }, { bid_id: "e2eag-bid", sno: 2, name: "b", url: "https://192.168.0.1/x" }] });
ok(att.status === 200 && sql("SELECT status FROM attachments WHERE sno=2")[0].status === "blocked", "attachment with a non-allowlisted URL stored as blocked");
ok((await post("/api/agent/rows", { job_id: j3.id, table: "attachments", rows: [{ bid_id: "other", sno: 1, name: "x", url: "https://www.g2b.go.kr/x" }] })).status === 403, "attachment row for another bid -> 403");
const d3 = await (await post(`/api/agent/jobs/${j3.id}/complete`, { result: { n: 1 } })).json();
ok(d3.next.length === 1 && sql(`SELECT type FROM jobs WHERE id='${d3.next[0]}'`)[0].type === "extract_text", "fetch_attachments -> extract_text follow-up from the fixed NEXT table only");

// 7) 비밀값: 관리자가 저장한 것 중 에이전트가 읽게 한 것만
const adm = client((u, i) => fetch(u, i), BASE);
await login(adm, "kakao", "900001", { reauth: true });
const csrf = await adm.csrf("/admin/keys");
await adm.form("/admin/api/secrets", { _csrf: csrf, op: "set", name: "ANTHROPIC_API_KEY", value: "sk-ant-e2e-agent-0001", agent_readable: "1" });
await adm.form("/admin/api/secrets", { _csrf: csrf, op: "set", name: "LH_SERVICE_KEY", value: "lh-not-for-agent-9", agent_readable: "" });
const sres = await call("/api/agent/secrets", { headers: { authorization: `Bearer ${STOKEN}` } });
const sb = await sres.json();
ok(sres.status === 200 && sres.headers.get("cache-control") === "no-store", "secrets: 200 with cache-control no-store");
ok(sb.secrets.ANTHROPIC_API_KEY === "sk-ant-e2e-agent-0001" && !("LH_SERVICE_KEY" in sb.secrets), "secrets: only agent_readable values (+ G2B key)");
ok(sql("SELECT COUNT(*) AS n FROM audit WHERE action='secret_fetch'")[0].n === 1, "every secrets fetch is logged");
const kp = await (await adm.get("/admin/keys")).text();
ok(kp.includes("에이전트가 키를 가져간 기록") && kp.includes("e2e-pc") && !kp.includes("sk-ant-e2e"), "admin keys page lists the fetch, never the value");

// 8) 하루 호출 한도 (상세기능별)
sql(`INSERT INTO settings (k, v, updated_at) VALUES ('quota_scsbid_OpengCompt', '5', '${now()}') ON CONFLICT(k) DO UPDATE SET v='5'`);
const q1 = await (await post("/api/agent/quota", { service: "scsbid", op: "OpengCompt", n: 4 })).json();
const q2 = await (await post("/api/agent/quota", { service: "scsbid", op: "OpengCompt", n: 4 })).json();
const q3 = await (await post("/api/agent/quota", { service: "scsbid", op: "OtherOp", n: 4 })).json();
ok(q1.granted === 4 && q2.granted === 1 && q3.granted === 4, "quota per op: 4 then 1 of 5; another op has its own count");
ok((await post("/api/agent/quota", { service: "scsbid", op: "OpengCompt", n: -1 })).status === 400, "bad quota request -> 400");
sql("DELETE FROM settings WHERE k='quota_scsbid_OpengCompt'");

// 9) 실패·멈춤
addJob(jid("4"), "compute_stats", { yms: ["2026-10"] });
const j4 = (await (await post("/api/agent/claim", { types: ["compute_stats"] })).json()).job;
const f4 = await (await post(`/api/agent/jobs/${j4.id}/fail`, { error: "network", retryable: true })).json();
ok(f4.ok && f4.status === "queued" && Date.parse(f4.run_after) > Date.now(), "retryable fail -> requeued with backoff");
sql(`UPDATE jobs SET run_after='${new Date(Date.now() - 1000).toISOString()}' WHERE id='${j4.id}'`);
const j4b = (await (await post("/api/agent/claim", { types: ["compute_stats"] })).json()).job;
ok(j4b?.id === j4.id && j4b.attempts === 2, "claimed again after backoff");
const old = new Date(Date.now() - 11 * 60e3).toISOString();
sql(`UPDATE jobs SET heartbeat_at='${old}', claimed_at='${old}' WHERE id='${j4.id}'`);
await post("/api/agent/hello", { version: "0.1.0" }, { "x-agent-id": "e2e-pc2" });
const j4c = (await (await post("/api/agent/claim", { types: ["compute_stats"] }, { "x-agent-id": "e2e-pc2" })).json()).job;
ok(j4c?.id === j4.id && sql(`SELECT claimed_by FROM jobs WHERE id='${j4.id}'`)[0].claimed_by === "e2e-pc2", "stale job (no heartbeat 10 min) requeued and claimed by another agent");
const lateHb = await (await post(`/api/agent/jobs/${j4.id}/heartbeat`, {})).json();
ok(lateHb.ok === false && lateHb.cancel === true, "the first agent's late heartbeat is told to stop");

// 10) 프롬프트 기본 파일 올리기·수정본 받기
const pu = await call("/api/agent/prompts/system.md", { method: "POST", headers: { "content-type": "text/plain; charset=utf-8" }, body: "# 공통 규칙\n근거 없는 숫자를 만들지 않는다.\n" });
ok(pu.status === 200 && (await pu.json()).changed === true, "agent uploads a default prompt file");
ok((await call("/api/agent/prompts/../../x", { method: "POST", body: "x" })).status >= 400, "unknown prompt name refused");
const ap = await (await adm.get("/admin/prompts")).text();
ok(ap.includes("system.md") && ap.includes("있음"), "admin prompts page shows the uploaded default");
const pg = await (await call("/api/agent/prompts")).json();
ok(pg && typeof pg.files === "object", "agent fetches overrides (none or some)");

// 11) AI 공고 요약: 요청 -> 첨부 받기 -> 글 뽑기 -> 요약 -> 저장 -> 화면. 번호에 ':' 가 든 다른 기관 공고로 본다
{
  const SUB = "e2".repeat(16), NO = "lh:e2esum", ID = "lh:e2esum", FILE = "https://ebid.lh.or.kr/a.pdf", CLR = `DELETE FROM summary_reqs WHERE sub_id='${SUB}'; DELETE FROM bid_summaries WHERE bid_no='${NO}'; DELETE FROM subs WHERE id='${SUB}'; DELETE FROM bids WHERE id='${ID}'; DELETE FROM settings WHERE k IN ('feat_summary','ai_enabled','ai_engine')`;
  sql(CLR);
  sql(`INSERT INTO subs (id, email, keywords, confirmed, paid_until, created_at) VALUES ('${SUB}', 'e2e-sum@example.com', '없는말', 1, '2099-01-01T00:00:00Z', '${now()}')`);
  sql(`INSERT INTO bids (id, no, ord, kind, name, org, ntce_kind, ntce_dt, clse_dt, url, attach, src, first_seen, updated_at) VALUES ('${ID}', '${NO}', '', '공사', '요약 시험 공사', 'LH', '등록공고', '2026-12-01 09:00:00', '2099-12-31 18:00:00', 'https://ebid.lh.or.kr/x', '${JSON.stringify([{ n: "공고문.pdf", u: FILE }])}', 'lh', '2026-12-01 09:00:00', '${now()}')`);
  const page = async () => { const r = await fetch(`${BASE}/manage/${SUB}/summary?bid=${encodeURIComponent(NO)}`, { redirect: "manual" }); return { r, h: await r.text() }; };
  const ask = (h = {}) => fetch(`${BASE}/api/sub/${SUB}/summary`, { method: "POST", redirect: "manual", headers: { "content-type": "application/x-www-form-urlencoded", origin: BASE, ...h }, body: new URLSearchParams({ bid_no: NO }).toString() });
  const claim = async (t) => (await (await post("/api/agent/claim", { types: [t] })).json()).job;
  ok((await page()).r.status === 404 && (await ask()).status === 303 && sql(`SELECT (SELECT COUNT(*) FROM summary_reqs WHERE sub_id='${SUB}') + (SELECT COUNT(*) FROM bid_summaries WHERE bid_no='${NO}') AS n`)[0].n === 0, "AI summary is off until the owner turns it on: page closed, nothing stored");
  sql(`INSERT INTO settings (k, v, updated_at) VALUES ('feat_summary', '1', '${now()}'), ('ai_enabled', '1', '${now()}'), ('ai_engine', 'mock', '${now()}')`);
  await post("/api/agent/hello", { version: "0.1.0", host: "OWNER-PC", caps: ["extract", "ai_summary"] });
  const p0 = await page();
  ok(p0.r.status === 200 && p0.h.includes('id="summary-req"') && /no-store/.test(p0.r.headers.get("cache-control")), "request form shown, page is private");
  ok((await ask({ origin: "https://evil.example" })).status === 403, "summary request from another site refused");
  const a1 = await ask();
  ok(a1.status === 303 && /r=started/.test(a1.headers.get("location")) && (await page()).h.includes('id="summary-wait"'), "requested -> waiting page");
  for (const t of ["fetch_attachments", "extract_text"]) {
    const j = await claim(t);
    ok(j?.payload.bid_id === ID && j.payload.summary === true, `${t} handed out for the summary`);
    await post(`/api/agent/jobs/${j.id}/complete`, { result: null });
  }
  const j = await claim("ai_summary");
  ok(j?.type === "ai_summary" && j.payload.bid_id === ID, "ai_summary handed out after the files are read");
  const enc = encodeURIComponent(ID);
  const g = await call(`/api/agent/bids/${enc}?job=${j.id}`);
  ok(g.status === 200 && (await g.json()).bid.id === ID, "percent-encoded id with a colon finds the notice");
  const body = { job_id: j.id, status: "done", v: 1, data: { overview: "시험 개요", sections: [{ key: "who", items: [{ t: "참가 조건 <img src=x onerror=alert(1)>", q: "원문에 있는 문장", f: "공고문.pdf" }] }], check: [] }, model: "claude-haiku-5-5", engine: "mock", files: [{ n: "공고문.pdf", used: true, why: "전체를 읽었습니다" }], truncated: false, chars: 100 };
  const put = (b, h = {}) => call(`/api/agent/bids/${enc}/summary`, { method: "PUT", headers: { "content-type": "application/json", ...h }, body: JSON.stringify(b) });
  ok((await put({ ...body, job_id: jid("9") })).status === 409 && (await put(body, { "x-agent-id": "e2e-pc2" })).status === 409, "a job that is not this agent's -> 409");
  ok((await put({ ...body, data: { sections: [] } })).status === 400, "an empty summary -> 400");
  ok((await put(body)).status === 200, "summary saved");
  await post(`/api/agent/jobs/${j.id}/complete`, { result: { status: "done", items: 1, dropped: 0 }, cost_usd: 0.01 });
  const p1 = await page();
  ok(p1.h.includes("AI가 만든 요약입니다") && p1.h.includes("원문에 있는 문장") && p1.h.includes("파일: 공고문.pdf") && !p1.h.includes("<img src=x onerror"), "done page: AI label, source sentence and file, escaped");
  const bp = await (await fetch(`${BASE}/bid/${enc}`)).text();
  ok(bp.includes('id="summary-btn"') && !bp.includes(SUB), "public bid page links to the summary without the manage address");
  ok(sql(`SELECT cost_usd FROM jobs WHERE id='${j.id}'`)[0].cost_usd === 0.01, "summary cost stored on the job");
  await fetch(`${BASE}/unsubscribe/${SUB}`, { method: "POST", redirect: "manual", headers: { "content-type": "application/x-www-form-urlencoded", origin: BASE }, body: "" });
  ok(sql(`SELECT COUNT(*) AS n FROM summary_reqs WHERE sub_id='${SUB}'`)[0].n === 0, "unsubscribe deletes the summary requests");
  sql(CLR);
}

console.log(`\nAGENT E2E PASSED (${passed} checks)`);
