// [WS2] PC 에이전트 API (/api/agent/*) 를 Worker 전체로 돌려 본다 (node:sqlite D1 + 메모리 R2)
import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "../../src/index.js";
import { makeEnv, makeCtx } from "./db.mjs";
import * as jobs from "../../src/jobs.js";
import { putSecret } from "../../src/crypto.js";

const BASE = "http://127.0.0.1:8790";
const VARS = { SITE_URL: BASE, AGENT_TOKEN: "test-agent-token", AGENT_SECRETS_TOKEN: "test-secrets-token", SESSION_SECRET: "unit-secret-123", G2B_SERVICE_KEY: "g2b-key",
  APP_ENC_KEY: "dGVzdC1rZXktMzItYnl0ZXMtZm9yLWRldi1vbmx5ISE=", EMAIL_MOCK: "1", ADMIN_EMAIL: "owner@example.com" };
const A = { authorization: "Bearer test-agent-token", "x-agent-id": "pc-1", "cf-connecting-ip": "203.0.113.7" };
function setup(vars = {}, opts = {}) {
  const env = makeEnv({ vars: { ...VARS, ...vars }, files: true, ...opts });
  const call = async (path, init = {}) => {
    const ctx = makeCtx();
    const r = await worker.fetch(new Request(BASE + path, { ...init, headers: { ...A, ...(init.headers || {}) } }), env, ctx);
    await ctx.done();
    return r;
  };
  const post = (path, body, h = {}) => call(path, { method: "POST", headers: { "content-type": "application/json", ...h }, body: JSON.stringify(body) });
  return { env, call, post };
}
const HASH = "a".repeat(64);

test("auth: no token 401, wrong token 401 then 429, AGENT_TOKEN on /secrets 401, unset token 503, bad agent id 400", async () => {
  const { post, call } = setup();
  assert.equal((await post("/api/agent/hello", {}, { authorization: "" })).status, 401);
  assert.equal((await call("/api/agent/secrets")).status, 401, "AGENT_TOKEN is not accepted on /secrets");
  assert.equal((await call("/api/agent/secrets", { headers: { authorization: "Bearer test-secrets-token" } })).status, 200);
  assert.equal((await post("/api/agent/hello", {}, { authorization: "Bearer test-secrets-token" })).status, 401, "secrets token is not accepted on the main API");
  assert.equal((await post("/api/agent/hello", {}, { "x-agent-id": "bad id!" })).status, 400);
  const s2 = setup();
  let last = 0;
  for (let i = 0; i < 12; i++) last = (await s2.post("/api/agent/claim", {}, { authorization: "Bearer wrong-token-x" })).status;
  assert.equal(last, 429);
  const off = setup({ AGENT_TOKEN: "", AGENT_SECRETS_TOKEN: "" });
  assert.equal((await off.post("/api/agent/hello", {})).status, 503);
  assert.equal((await off.call("/api/agent/secrets", { headers: { authorization: "Bearer x" } })).status, 503);
  const same = setup({ AGENT_SECRETS_TOKEN: "test-agent-token" });
  const sh = await same.post("/api/agent/hello", {});
  assert.equal(sh.status, 503, "equal tokens -> main API off");
  assert.match((await sh.json()).error, /must differ/);
  assert.equal((await same.call("/api/agent/secrets")).status, 503, "equal tokens -> secrets off");
  // 세션 쿠키·CSRF 는 보지 않는다 (서버 간 요청)
  assert.equal((await post("/api/agent/hello", { version: "1" }, { origin: "https://evil.example", cookie: "__Host-s=x" })).status, 200);
});

test("hello: stores agent, returns settings without secrets; code hash mismatch -> 409 and no jobs", async () => {
  const { env, post } = setup({ AGENT_CODE_HASH: HASH });
  const bad = await post("/api/agent/hello", { version: "0.1", host: "PC", code_hash: "b".repeat(64), caps: ["extract", "claude-cli"] });
  assert.equal(bad.status, 409);
  assert.equal((await bad.json()).error, "update required");
  await jobs.enqueue(env, { type: "compute_stats", payload: { years: 1 } });
  assert.equal((await post("/api/agent/claim", { types: ["compute_stats"] })).status, 409, "no jobs while the hash is wrong");
  const ok = await post("/api/agent/hello", { version: "0.1", host: "PC", code_hash: HASH, caps: ["extract"] });
  assert.equal(ok.status, 200);
  const b = await ok.json();
  assert.ok(b.now && b.settings && "ai_engine" in b.settings && "ai_cli_auth" in b.settings && "quotas" in b.settings);
  assert.ok(!JSON.stringify(b).includes("g2b-key") && !JSON.stringify(b).includes("test-agent-token") && !("secrets" in b), "no secrets in hello");
  assert.equal(env.DB.q("SELECT host, version FROM agents WHERE id='pc-1'")[0].host, "PC");
  assert.equal((await post("/api/agent/claim", { types: ["compute_stats"] })).status, 200);
});

test("claim -> heartbeat -> rows (scope) -> complete; NEXT ignores result.type", async () => {
  const { env, post } = setup();
  await post("/api/agent/hello", { version: "1" });
  assert.equal((await post("/api/agent/claim", { types: ["backfill_g2b"] })).status, 204);
  await jobs.enqueue(env, { type: "backfill_g2b", payload: { service: "bid", kind: "servc", ym: "2026-10" } });
  const { job } = await (await post("/api/agent/claim", { types: ["backfill_g2b"] })).json();
  assert.equal(job.type, "backfill_g2b");
  assert.deepEqual(await (await post(`/api/agent/jobs/${job.id}/heartbeat`, { progress: "1/3" })).json(), { ok: true, cancel: false });
  // 범위 안: HIST notices
  const notice = { id: "R26BK1-000", no: "R26BK1", kind: "용역", name: "<img src=x onerror=alert(1)> 청소", ntce_dt: "2026-10-01 10:00:00" };
  const r1 = await post("/api/agent/rows", { job_id: job.id, table: "notices", rows: [notice] });
  assert.equal(r1.status, 200);
  assert.equal((await r1.json()).written, 1);
  assert.equal(env.HIST.q("SELECT name FROM notices")[0].name, notice.name, "stored as data (escaped on output)");
  // bids 는 src='g2b' 로 강제, 허용 밖 첨부 주소는 버린다
  const bid = { id: "R26BK1-000", no: "R26BK1", ord: "000", kind: "용역", name: "청소", ntce_dt: "2026-10-01 10:00:00", src: "lh",
    attach: [{ n: "a.hwpx", u: "https://www.g2b.go.kr/x.hwpx" }, { n: "b", u: "javascript:alert(1)" }, { n: "c", u: "https://10.0.0.1/x" }] };
  const r2 = await post("/api/agent/rows", { job_id: job.id, table: "bids", rows: [bid] });
  assert.equal(r2.status, 200);
  assert.equal((await r2.json()).dropped_urls, 2);
  const row = env.DB.q("SELECT src, attach FROM bids")[0];
  assert.equal(row.src, "g2b");
  assert.deepEqual(JSON.parse(row.attach).map((a) => a.u), ["https://www.g2b.go.kr/x.hwpx"]);
  // 범위 밖 표, 잘못된 DB, 맡지 않은 작업
  assert.equal((await post("/api/agent/rows", { job_id: job.id, table: "users", rows: [{ id: 1 }] })).status, 403);
  assert.equal((await post("/api/agent/rows", { job_id: job.id, table: "bidders", rows: [{ no: "1", ord: "0", rbid: "0", rank: 1, bizno: "1", nm: "x" }] })).status, 403);
  assert.equal((await post("/api/agent/rows", { job_id: job.id, db: "DB", table: "notices", rows: [notice] })).status, 403);
  assert.equal((await post("/api/agent/rows", { job_id: "f".repeat(32), table: "notices", rows: [notice] })).status, 403);
  assert.equal((await post("/api/agent/rows", { job_id: job.id, table: "notices", rows: [] })).status, 400);
  assert.equal((await post("/api/agent/rows", { job_id: job.id, table: "notices", rows: Array(201).fill(notice) })).status, 400);
  const other = setup();
  assert.equal((await other.post("/api/agent/rows", { job_id: job.id, table: "notices", rows: [notice] }, { "x-agent-id": "pc-2" })).status, 403);
  // 완료: result 안의 type/payload 는 후속 작업을 만들지 않는다
  const before = env.DB.q("SELECT COUNT(*) n FROM jobs")[0].n;
  const done = await post(`/api/agent/jobs/${job.id}/complete`, { result: { type: "ai_proposal", payload: { proposal_id: "a".repeat(32), phase: "draft" } }, cost_usd: 0 });
  assert.equal(done.status, 200);
  assert.deepEqual((await done.json()).next, []);
  assert.equal(env.DB.q("SELECT COUNT(*) n FROM jobs")[0].n, before);
  assert.equal((await post(`/api/agent/jobs/${job.id}/complete`, {})).status, 409, "already done");
  assert.equal((await post("/api/agent/jobs/not-an-id/complete", {})).status, 400);
});

test("collect_agency rows: src must be an enabled source with a matching id prefix", async () => {
  const { env, post } = setup();
  env.DB.q("INSERT INTO settings (k, v, updated_at) VALUES ('agency_sources', 'lh', ?)", new Date().toISOString());
  await post("/api/agent/hello", {});
  await jobs.enqueue(env, { type: "collect_agency", payload: { source: "lh" } });
  const { job } = await (await post("/api/agent/claim", { types: ["collect_agency"] })).json();
  const row = { id: "lh:123", no: "123", kind: "공사", name: "LH 공사", ntce_dt: "2026-12-01 09:00:00", src: "lh", attach: [{ n: "x", u: "https://ebid.lh.or.kr/f.pdf" }] };
  const ok = await post("/api/agent/rows", { job_id: job.id, table: "bids", rows: [row] });
  assert.equal(ok.status, 200);
  assert.equal(JSON.parse(env.DB.q("SELECT attach FROM bids")[0].attach).length, 1, "enabled source host allowed");
  assert.ok([400, 403].includes((await post("/api/agent/rows", { job_id: job.id, table: "bids", rows: [{ ...row, src: "d2b" }] })).status), "wrong src");
  assert.ok([400, 403].includes((await post("/api/agent/rows", { job_id: job.id, table: "bids", rows: [{ ...row, id: "d2b:1" }] })).status), "wrong prefix");
});

test("files: content-length required (411), key regex (400), ownership (403), size cap, roundtrip; FILES absent -> 503", async () => {
  const { env, post, call } = setup();
  await post("/api/agent/hello", {});
  await jobs.enqueue(env, { type: "fetch_attachments", payload: { bid_id: "R26BK1-000" } });
  const { job } = await (await post("/api/agent/claim", { types: ["fetch_attachments"] })).json();
  const put = (key, body, h = {}) => call(`/api/agent/files?key=${encodeURIComponent(key)}&job=${job.id}`, { method: "PUT", headers: h, body });
  assert.equal((await put("att/R26BK1-000/1.pdf", "%PDF-1.7 x")).status, 411);
  assert.equal((await put("../etc/passwd", "x", { "content-length": "1" })).status, 400);
  assert.equal((await put("att/R26BK1-000/1.PDF", "x", { "content-length": "1" })).status, 400);
  assert.equal((await put("att/OTHER-BID/1.pdf", "x", { "content-length": "1" })).status, 403);
  assert.equal((await put("att/R26BK1-000/1.pdf", "x", { "content-length": String(96 * 1024 * 1024) })).status, 413);
  const r = await put("att/R26BK1-000/1.pdf", "%PDF-1.7 x", { "content-length": "10" });
  assert.equal(r.status, 200);
  assert.equal(env.FILES._map.has("att/R26BK1-000/1.pdf"), true);
  const g = await call(`/api/agent/files?key=att/R26BK1-000/1.pdf&job=${job.id}`);
  assert.equal(g.status, 200);
  assert.equal(await g.text(), "%PDF-1.7 x");
  assert.equal(g.headers.get("content-type"), "application/octet-stream");
  const nof = setup({}, { files: false });
  await nof.post("/api/agent/hello", {});
  await jobs.enqueue(nof.env, { type: "fetch_attachments", payload: { bid_id: "B1" } });
  const j2 = (await (await nof.post("/api/agent/claim", { types: ["fetch_attachments"] })).json()).job;
  assert.equal((await nof.call(`/api/agent/files?key=att/B1/1.pdf&job=${j2.id}`, { method: "PUT", headers: { "content-length": "1" }, body: "x" })).status, 503);
});

test("bids/:id: only the bid of the claimed job, with attach; no-store", async () => {
  const { env, post, call } = setup();
  const T = "2026-12-01 10:00:00";
  await env.DB.prepare("INSERT INTO bids (id,no,ord,kind,name,first_seen,updated_at,attach) VALUES ('R26BK2-000','R26BK2','000','용역','시험',?1,?1,'[{\"n\":\"a.hwp\",\"u\":\"https://www.g2b.go.kr/a.hwp\"}]')").bind(T).run();
  await post("/api/agent/hello", {});
  await jobs.enqueue(env, { type: "fetch_attachments", payload: { bid_id: "R26BK2-000" } });
  const { job } = await (await post("/api/agent/claim", { types: ["fetch_attachments"] })).json();
  const r = await call(`/api/agent/bids/R26BK2-000?job=${job.id}`);
  assert.equal(r.status, 200);
  assert.match(r.headers.get("cache-control") || "", /no-store/);
  const { bid } = await r.json();
  assert.equal(bid.id, "R26BK2-000");
  assert.match(bid.attach, /a\.hwp/);
  assert.equal((await call(`/api/agent/bids/OTHER-000?job=${job.id}`)).status, 403, "another bid");
  assert.equal((await call(`/api/agent/bids/R26BK2-000?job=${"f".repeat(32)}`)).status, 403, "unknown job");
});

test("secrets: only agent_readable + G2B key, no-store, audit, new IP mails the owner once", async () => {
  const { env, call } = setup();
  await putSecret(env, "ANTHROPIC_API_KEY", "sk-ant-1234567890", { agentReadable: true });
  await putSecret(env, "PRIVATE_ONLY_KEY", "hidden-value-123", { agentReadable: false });
  const S = { authorization: "Bearer test-secrets-token" };
  const r = await call("/api/agent/secrets", { headers: S });
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("cache-control"), "no-store");
  assert.deepEqual((await r.json()).secrets, { ANTHROPIC_API_KEY: "sk-ant-1234567890", G2B_SERVICE_KEY: "g2b-key" });
  await call("/api/agent/secrets", { headers: S });
  assert.equal(env.DB.q("SELECT COUNT(*) n FROM audit WHERE action='secret_fetch'")[0].n, 2);
  const mails = env.DB.q("SELECT subject, html FROM outbox WHERE subject LIKE '%새 IP%'");
  assert.equal(mails.length, 1);
  assert.ok(!mails[0].html.includes("sk-ant"));
  await call("/api/agent/secrets", { headers: { ...S, "cf-connecting-ip": "198.51.100.9" } });
  assert.equal(env.DB.q("SELECT COUNT(*) n FROM outbox WHERE subject LIKE '%새 IP%'")[0].n, 1, "same subject within 10 min is not re-sent");
  assert.equal(env.DB.q("SELECT COUNT(*) n FROM agent_ips")[0].n, 2);
});

test("quota per op; fail with backoff; stale requeue", async () => {
  const { env, post } = setup();
  env.DB.q("INSERT INTO settings (k, v, updated_at) VALUES ('quota_scsbid_OpengCompt', '5', ?)", new Date().toISOString());
  const q1 = await (await post("/api/agent/quota", { service: "scsbid", op: "OpengCompt", n: 3 })).json();
  assert.equal(q1.granted, 3);
  const q2 = await (await post("/api/agent/quota", { service: "scsbid", op: "OpengCompt", n: 3 })).json();
  assert.equal(q2.granted, 2);
  assert.equal((await (await post("/api/agent/quota", { service: "scsbid", op: "OtherOp", n: 3 })).json()).granted, 3, "other op has its own limit");
  assert.equal((await post("/api/agent/quota", { service: "bad svc", op: "x", n: 1 })).status, 400);
  await post("/api/agent/hello", {});
  await jobs.enqueue(env, { type: "compute_stats", payload: { years: 1 } });
  let { job } = await (await post("/api/agent/claim", { types: ["compute_stats"] })).json();
  const f = await (await post(`/api/agent/jobs/${job.id}/fail`, { error: "timeout", retryable: true })).json();
  assert.equal(f.status, "queued");
  env.DB.q("UPDATE jobs SET run_after=?", new Date(Date.now() - 1000).toISOString());
  ({ job } = await (await post("/api/agent/claim", { types: ["compute_stats"] })).json());
  env.DB.q("UPDATE jobs SET heartbeat_at=?, claimed_at=?", new Date(Date.now() - 11 * 60e3).toISOString(), new Date(Date.now() - 11 * 60e3).toISOString());
  const st = await jobs.requeueStale(env);
  assert.equal(st.requeued, 1);
  assert.deepEqual(await (await post(`/api/agent/jobs/${job.id}/heartbeat`, {})).json(), { ok: false, cancel: true });
});

test("proposal updates only for the claimed job's proposal; preview stored as data; prompts upload/download", async () => {
  const { env, post, call } = setup();
  const pid = "c".repeat(32), now = new Date().toISOString();
  env.DB.q("INSERT INTO proposals (id, user_id, bid_id, status, profile_snap, created_at, updated_at) VALUES (?, 1, 'B1', 'approved', '{}', ?, ?)", pid, now, now);
  env.DB.q("INSERT INTO settings (k, v, updated_at) VALUES ('ai_enabled', '1', ?)", now);
  await post("/api/agent/hello", {});
  await jobs.enqueue(env, { type: "ai_proposal", payload: { proposal_id: pid, phase: "preview" } });
  const { job } = await (await post("/api/agent/claim", { types: ["ai_proposal"] })).json();
  assert.equal((await post(`/api/agent/proposal/${pid}`, { job_id: "f".repeat(32), status: "running" })).status, 403);
  assert.equal((await post(`/api/agent/proposal/${pid}`, { job_id: job.id, status: "hacked" })).status, 400);
  const ok = await post(`/api/agent/proposal/${pid}`, { job_id: job.id, status: "preview_ready", stage: "03", preview: { title: "<script>x</script>" }, cost_usd: 1.5 });
  assert.equal(ok.status, 200);
  const p = env.DB.q("SELECT status, preview, cost_usd FROM proposals")[0];
  assert.equal(p.status, "preview_ready");
  assert.equal(JSON.parse(p.preview).title, "<script>x</script>");
  assert.equal((await post(`/api/agent/proposal/${pid}`, { job_id: job.id, files: [{ name: "draft.docx", key: `prop/${"d".repeat(32)}/draft.docx` }] })).status, 400, "file key of another proposal");
  const putProp = () => call(`/api/agent/files?key=prop/${pid}/draft.docx&job=${job.id}`, { method: "PUT", headers: { "content-length": "2" }, body: "PK" });
  assert.equal((await putProp()).status, 200, "proposal file accepted while the proposal exists");
  env.FILES._map.clear();
  env.DB.q("DELETE FROM proposals WHERE id=?", pid);
  assert.equal((await putProp()).status, 410, "no file for a deleted proposal");
  assert.equal(env.FILES._map.size, 0);
  // 기본 프롬프트 올리기 → 관리자 수정본 받기
  const up = await call("/api/agent/prompts/system.md", { method: "POST", headers: { "content-type": "text/plain" }, body: "기본 규칙\n" });
  assert.equal((await up.json()).changed, true);
  assert.equal((await (await call("/api/agent/prompts/system.md", { method: "POST", body: "기본 규칙\n" })).json()).changed, false);
  assert.equal((await call("/api/agent/prompts/evil.sh", { method: "POST", body: "x" })).status, 400);
  env.DB.q("INSERT INTO settings (k, v, updated_at) VALUES ('prompt_01_analyze', '고친 분석', ?)", now);
  const g = await (await call("/api/agent/prompts")).json();
  assert.equal(g.files["01_analyze.md"].body, "고친 분석");
  assert.equal(g.version.length, 16);
});
