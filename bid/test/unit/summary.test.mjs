// [AI 공고 요약] 요청·한도·작업 사슬·저장 검사·화면·비용·정리·알림·공개 화면. AI·네트워크는 부르지 않는다
import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import worker from "../../src/index.js";
import { makeEnv, makeCtx, read } from "./db.mjs";
import * as jobs from "../../src/jobs.js";
import { putSecret } from "../../src/crypto.js";
import { refreshHas, invalidateHas, HAS_NONE } from "../../src/has.js";
import { gateOf, summaryGate, SUMMARY_WAIT_H } from "../../src/summary-gate.js";
import { cleanSummary, requestSummary, expireStmts, kstMonth, summaryStats, SECTIONS, LIMIT, WHY, MAX_TRIES, START_X } from "../../src/summaries.js";
import { aiSpentParts, aiOverBudget, aiAllowed, summaryLimits, featureStatus, normalizeSetting, featureOn } from "../../src/admin-settings.js";
import { notifySummary, DEVICES } from "../../src/features/summary-push.js";
import { LABEL, whyNot, summaryLine } from "../../src/features/summary.js";
import { alertGets, termsPage, markKw } from "../../src/pages.js";
import { settingsPage, aiCard } from "../../src/admin-pages.js";
import { DEFAULTS } from "../../src/admin-settings.js";
import { cacheUrl } from "../../src/edge-cache.js";
import { runRetention } from "../../src/collect/retention.js";
import { MOCK_SUBS } from "../../src/mock-summary.js";
import { vapidKeys } from "../../src/webpush.js";

const O = "http://127.0.0.1:8790", ENC = "dGVzdC1rZXktMzItYnl0ZXMtZm9yLWRldi1vbmx5ISE=";
const VARS = { SITE_URL: O, AGENT_TOKEN: "test-agent-token", AGENT_SECRETS_TOKEN: "test-secrets-token", SESSION_SECRET: "unit-secret-123", APP_ENC_KEY: ENC, EMAIL_MOCK: "1", ADMIN_EMAIL: "owner@example.com" };
const A = { authorization: "Bearer test-agent-token", "x-agent-id": "pc-1", "cf-connecting-ip": "203.0.113.7", "content-type": "application/json" };
const ID = (c) => c.repeat(32), XSS = "<img src=x onerror=alert(1)>";
const H = 3600e3, days = (n) => new Date(Date.now() + n * 24 * H);
const kst = (d) => new Date(d.getTime() + 9 * H).toISOString().slice(0, 19).replace("T", " ");
const NOWORDS = /실시간|예측|추천|낙찰 확률|유리합니다/;

async function call(env, path, init = {}) {
  const ctx = makeCtx();
  const res = await worker.fetch(new Request(O + path, { redirect: "manual", ...init, headers: { "user-agent": "Mozilla/5.0 unit", ...(init.headers || {}) } }), env, ctx);
  await ctx.done();
  return res;
}
const get = async (env, path, headers = {}) => { const res = await call(env, path, { headers }); return { res, h: await res.text() }; };
const form = (env, path, fields, headers = {}) => call(env, path, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", origin: O, ...headers }, body: new URLSearchParams(fields).toString() });
const ask = (env, sub, no, headers) => form(env, `/api/sub/${sub}/summary`, { bid_no: no }, headers);
const askJson = async (env, sub, no) => { const res = await call(env, `/api/sub/${sub}/summary`, { method: "POST", headers: { "content-type": "application/json", origin: O }, body: JSON.stringify({ bid_no: no }) }); return { status: res.status, ...(await res.json()) }; };
const agent = async (env, path, body, o = {}) => { const res = await call(env, path, { method: o.method || "POST", headers: { ...A, ...(o.headers || {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }); return { status: res.status, j: res.status === 204 ? null : await res.json() }; };
const set = (env, k, v) => env.DB.q("INSERT INTO settings (k,v,updated_at) VALUES (?1,?2,'t') ON CONFLICT(k) DO UPDATE SET v=?2", k, v);
const row = (env, no) => env.DB.q("SELECT * FROM bid_summaries WHERE bid_no=?", no)[0];
const reqs = (env, sub) => env.DB.q("SELECT bid_no, used FROM summary_reqs WHERE sub_id=? ORDER BY bid_no", sub).map((r) => ({ ...r }));
const addSub = (env, id, o = {}) => {
  const v = { id, email: `${id.slice(0, 3)}@example.com`, keywords: "없는말", confirmed: 1, paid_until: days(5).toISOString(), created_at: new Date().toISOString(), ...o }, k = Object.keys(v);
  env.DB.q(`INSERT INTO subs (${k.join(",")}) VALUES (${k.map(() => "?").join(",")})`, ...k.map((x) => v[x]));
};
const paid = (env, id) => env.DB.q("INSERT INTO orders (id, sub_id, phone, price, days, status, created_at) VALUES (?, ?, '01000000000', 9900, 30, 'paid', ?)", `o${id.slice(0, 8)}`, id, new Date().toISOString());
const ATT = [{ n: "공고문.hwpx", u: "https://www.g2b.go.kr/pn/a?x=1", k: "std" }, { n: `${XSS}과업.pdf`, u: "https://www.g2b.go.kr/pn/b" }, { n: "나쁜주소.pdf", u: "https://evil.example/c" }];
const addBid = (env, no, o = {}) => {
  const ord = o.ord || "000", v = { id: `${no}-${ord}`, no, ord, kind: "용역", name: `청사 관리 ${no}`, org: "조달청", dminstt: "가나구청", ntce_kind: "등록공고", presmpt: 50000000, ntce_dt: kst(days(-3)), clse_dt: kst(days(6)),
    url: "https://www.g2b.go.kr/link/x", attach: JSON.stringify(ATT), src: "g2b", first_seen: kst(days(-3)), updated_at: "t", ...o }, k = Object.keys(v);
  env.DB.q(`INSERT INTO bids (${k.join(",")}) VALUES (${k.map(() => "?").join(",")})`, ...k.map((x) => v[x]));
  return v.id;
};
const hello = (env, o = {}, headers = {}) => agent(env, "/api/agent/hello", { version: "1", host: "PC", caps: ["extract", "ai_summary"], ...o }, { headers });
/** 켜져 있고 준비된 사이트 (키 있음, 에이전트 연결됨) */
async function ready({ vars = {}, on = true } = {}) {
  invalidateHas();
  const env = makeEnv({ vars: { ...VARS, ...vars } });
  if (on) { set(env, "feat_summary", "1"); set(env, "ai_enabled", "1"); }
  await putSecret(env, "ANTHROPIC_API_KEY", "sk-ant-unit-000000000001", { agentReadable: true, by: 1 });
  await hello(env);
  await refreshHas(env); invalidateHas();
  addSub(env, ID("a")); addSub(env, ID("b"));
  return env;
}
const claim = async (env, types, headers) => (await agent(env, "/api/agent/claim", { types }, { headers })).j?.job || null;
const finish = (env, id, body = {}) => agent(env, `/api/agent/jobs/${id}/complete`, { result: null, ...body });
/** 요청된 요약의 작업을 ai_summary 까지 밀고 간다 → ai_summary 작업 */
async function toAi(env) {
  const f = await claim(env, ["fetch_attachments"]); await finish(env, f.id);
  const x = await claim(env, ["extract_text"]); await finish(env, x.id);
  return claim(env, ["ai_summary"]);
}
const DATA = { overview: "청사를 관리하는 일입니다.", sections: [
  { key: "who", items: [{ t: "건물위생관리업 등록 업체만 참가합니다.", q: "건물위생관리업을 등록한 업체", f: "공고문.hwpx" }, { t: `나쁜 글 ${XSS}`, q: `"><script>alert(2)</script>`, f: XSS }] },
  { key: "schedule", items: [{ t: "12월 31일 18시까지 냅니다.", q: "제출 마감: 2026. 12. 31. 18:00", f: "공고문.hwpx" }] }], check: [`현장 설명회 ${XSS}`] };
const bodyOf = (job, o = {}) => ({ job_id: job.id, status: "done", v: 1, data: DATA, model: "claude-haiku-5-5", engine: "api", files: [{ n: "공고문.hwpx", used: true, why: "전체를 읽었습니다" }, { n: `${XSS}.zip`, used: false, why: `글을 뽑지 못했습니다 ${XSS}` }], truncated: false, chars: 1200, ...o });
const put = (env, id, body, headers = {}) => agent(env, `/api/agent/bids/${id}/summary`, body, { method: "PUT", headers });
/** 첨부 행: [상태, 이유, sha256] 들 */
const att = (env, id, ...rows) => rows.forEach(([status, error = null, sha = null], i) => env.DB.q("INSERT INTO attachments (bid_id, sno, name, url, status, error, sha256, updated_at) VALUES (?, ?, 'a', 'https://www.g2b.go.kr/a', ?, ?, ?, 't') ON CONFLICT(bid_id, sno) DO UPDATE SET status=excluded.status, error=excluded.error, sha256=excluded.sha256", id, i + 1, status, error, sha));
/** 기다리는 요약을 끝까지 만든다 → 저장 응답 */
const make = async (env, id, o) => { const j = await toAi(env), p = await put(env, id, bodyOf(j, o)); await finish(env, j.id); return p; };
const failJob = (env, id, body) => agent(env, `/api/agent/jobs/${id}/fail`, { error: "내부 사정", retryable: false, ...body });
const pageOf = async (env, sub, no) => { const { h, res } = await get(env, `/manage/${sub}/summary?bid=${encodeURIComponent(no)}`); return { h, refresh: res.headers.get("refresh") }; };
const noTags = (h) => { assert.ok(!h.includes("<img src=x") && !h.includes("<script>alert"), "escaped"); };

test("migration 0014 makes the same tables and indexes as schema.sql", () => {
  const list = (sql) => { const d = new DatabaseSync(":memory:"); d.exec(sql); return d.prepare("SELECT type, name, sql FROM sqlite_master WHERE tbl_name IN ('bid_summaries','summary_reqs') AND sql IS NOT NULL ORDER BY name").all().map((r) => [r.type, r.name, r.sql.replace(/--.*$/gm, "").replace(/\s+/g, " ").trim()]); };
  const m = list(read("migrations/0014_summary.sql"));
  assert.ok(m.length >= 4); assert.deepEqual(m, list(read("schema.sql")));
});

// ---------------------------------------------------------------- 준비 판정
test("gate: off by default even when everything else is ready; each missing piece closes it and is named for the admin", async () => {
  const env = await ready({ on: false });
  assert.equal(await featureOn(env, "summary"), false, "off until the owner turns it on");
  assert.equal(await featureOn(env, "stats"), true, "other features still default to on");
  assert.equal((await summaryGate(env)).on, false);
  set(env, "feat_summary", "1");
  assert.match((await summaryGate(env)).reason, /AI 사용 꺼짐/);
  set(env, "ai_enabled", "1");
  assert.deepEqual(await summaryGate(env), { on: true, ready: true, reason: "", mock: false, away: false });
  const st = await featureStatus(env);
  assert.deepEqual([st.summary.on, st.summary.ready], [true, true]);

  const now = new Date(), s = (o = {}) => Object.entries({ feat_summary: "1", ai_enabled: "1", ...o }).map(([k, v]) => ({ k, v }));
  const ag = (h, caps = ["ai_summary"]) => [{ caps: JSON.stringify(caps), last_seen: new Date(now.getTime() - h * H).toISOString() }], key = [{ x: 1 }], g = (...r) => gateOf({ SITE_URL: "https://x.example" }, r, now);
  assert.equal(g(s(), ag(SUMMARY_WAIT_H - 1), key).ready, true, "a PC that was off overnight still counts");
  assert.equal(g(s(), ag(1), key).away, true);
  assert.match(g(s(), ag(SUMMARY_WAIT_H + 1), key).reason, /연결되지 않음/);
  assert.match(g(s(), ag(0, ["extract"]), key).reason, /연결되지 않음/, "an old agent without ai_summary cannot make summaries");
  assert.match(g(s(), ag(0), []).reason, /API 키 없음/);
  assert.equal(g(s({ ai_engine: "cli", ai_cli_auth: "subscription" }), ag(0, ["ai_summary", "claude-cli-sub"]), []).ready, true);
  assert.equal(g(s({ ai_engine: "cli" }), ag(0, ["ai_summary", "claude-cli"]), []).ready, false);
  assert.match(g(s({ ai_engine: "mock" }), ag(0), key).reason, /가짜 결과/, "a mock engine never makes a real site ready");
  assert.equal(gateOf({ SITE_URL: O }, [s({ ai_engine: "mock" }), ag(0), []], now).ready, true);
});

// ---------------------------------------------------------------- 전체 흐름
test("request -> fetch -> extract -> ai_summary -> PUT -> page: one job chain, values escaped, sources shown, one use counted", async () => {
  const env = await ready(), id = addBid(env, "R1");
  let { h, res } = await get(env, `/manage/${ID("a")}/summary?bid=R1`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get("cache-control"), /no-store/); assert.ok(h.includes('name="robots" content="noindex'));
  assert.ok(h.includes('id="summary-req"') && h.includes("AI 요약 요청하기") && h.includes("0번</b> / 5번"));
  assert.ok(!h.includes("evil.example"), "attachment links only to allowed hosts");
  assert.ok(!h.includes(`${ID("a").slice(0, 3)}@`), "the address is masked");

  const r = await ask(env, ID("a"), "R1");
  assert.equal(r.status, 303); assert.equal(r.headers.get("location"), `/manage/${ID("a")}/summary?bid=R1&r=started`);
  ({ h, res } = await get(env, `/manage/${ID("a")}/summary?bid=R1&r=started`));
  assert.ok(h.includes('id="summary-wait"') && h.includes("따로 돌아가는 프로그램") && h.includes("48시간"));
  assert.equal(res.headers.get("refresh"), `60; url=/manage/${ID("a")}/summary?bid=R1`, "light refresh without scripts, without the one-time message");
  assert.equal(res.headers.get("location"), null);

  const f = env.DB.q("SELECT type, payload FROM jobs");
  assert.deepEqual(f.map((x) => [x.type, JSON.parse(x.payload)]), [["fetch_attachments", { bid_id: id, summary: true }]]);
  const job = await toAi(env);
  assert.deepEqual([job.type, job.payload], ["ai_summary", { bid_id: id }]);
  // 같은 공고를 기다리는 두 번째 사람: 작업이 늘지 않고 횟수도 세지 않는다
  assert.equal((await askJson(env, ID("b"), "R1")).state, "joined");
  const n = env.DB.q("SELECT COUNT(*) n FROM jobs")[0].n;
  const p = await put(env, id, bodyOf(job));
  assert.deepEqual([p.status, p.j], [200, { ok: true, status: "done", items: 3 }]);
  assert.equal((await put(env, id, bodyOf(job))).status, 200, "a repeated PUT of the same job is fine");
  const c = await finish(env, job.id, { result: { status: "done", items: 3, dropped: 0 }, cost_usd: 0.02 });
  assert.deepEqual(c.j.next, []);
  assert.equal(env.DB.q("SELECT COUNT(*) n FROM jobs")[0].n, n, "no job was added");
  assert.deepEqual([reqs(env, ID("a")), reqs(env, ID("b"))], [[{ bid_no: "R1", used: 1 }], [{ bid_no: "R1", used: 0 }]]);

  ({ h, res } = await get(env, `/manage/${ID("b")}/summary?bid=R1`));
  noTags(h);
  assert.equal(res.headers.get("refresh"), null);
  assert.ok(h.includes(LABEL) && h.indexOf(LABEL) < h.indexOf("참가 자격"), "the AI label comes first");
  assert.ok(h.includes("건물위생관리업을 등록한 업체") && h.includes("파일: 공고문.hwpx"), "each item shows its source sentence and file");
  assert.ok(h.includes('data-sec="who"') && h.includes('data-sec="schedule"') && !h.includes('data-sec="money"'), "empty sections are left out");
  assert.ok(h.includes("공고문에서 직접 확인할 것") && h.includes("AI가 읽은 파일") && h.includes("읽지 않음"));
  assert.ok(h.includes("https://www.g2b.go.kr/link/x") && h.includes("https://www.g2b.go.kr/pn/a?x=1"), "links to the original and its files");
  assert.ok(!h.includes('id="summary-cut"'));
  assert.doesNotMatch(h, NOWORDS);
  // 이미 있는 요약을 요청해도 아무것도 새로 만들지 않는다
  assert.equal((await askJson(env, ID("b"), "R1")).state, "done");
  assert.equal(env.DB.q("SELECT COUNT(*) n FROM jobs")[0].n, n);
  // 목록
  const l = await get(env, `/manage/${ID("a")}/summary`);
  assert.ok(l.h.includes("청사 관리 R1") && l.h.includes("완성") && l.h.includes("1번</b> / 5번"));
});

test("cookie address: /summary?bid= goes to the bound subscription; without a cookie it explains; another binding is never replaced by opening a link", async () => {
  const env = await ready(); addBid(env, "R1"); addBid(env, "lh1", { id: "lh:1", no: "lh:1", src: "lh", url: "https://ebid.lh.or.kr/x" });
  let r = await get(env, "/summary?bid=R1");
  assert.equal(r.res.status, 200); assert.ok(r.h.includes("/recover") && r.h.includes("/alerts") && r.h.includes("noindex"));
  assert.match(r.res.headers.get("cache-control"), /no-store/);
  const ck = { cookie: `__Host-m=${ID("a")}` };
  r = await get(env, "/summary?bid=lh%3A1", ck);
  assert.equal(r.res.headers.get("location"), `/manage/${ID("a")}/summary?bid=lh%3A1`, "agency notice numbers with a colon work");
  assert.equal((await get(env, "/summary?bid=%22%3E%3Cb%3E", ck)).res.headers.get("location"), `/manage/${ID("a")}/summary`, "a bad number is dropped");
  r = await get(env, `/manage/${ID("b")}/summary?bid=R1`, ck);
  assert.equal(r.res.headers.get("set-cookie"), null);
  assert.ok(r.h.includes('id="bound-other"'));
  const b = await form(env, `/api/sub/${ID("b")}/bind`, { to: "summary", bid_no: "R1" });
  assert.equal(b.headers.get("location"), `/manage/${ID("b")}/summary?bid=R1&r=bound`);
  assert.match(b.headers.get("set-cookie"), new RegExp(`__Host-m=${ID("b")}`));
  assert.equal((await get(env, `/manage/${ID("z").replace(/z/g, "9")}/summary?bid=R1`)).res.status, 404);
  assert.equal((await get(env, `/manage/${ID("a")}/summary?bid=NOPE`)).res.status, 404);
});

// ---------------------------------------------------------------- 요청할 수 없는 때
test("notices that cannot be requested say why, and a POST does not get around it", async () => {
  const env = await ready();
  addBid(env, "CLOSED", { clse_dt: kst(days(-1)) }); addBid(env, "NOFILE", { attach: "[]" }); addBid(env, "BADFILE", { attach: JSON.stringify([ATT[2]]) });
  addBid(env, "CANCEL", { ntce_kind: "취소공고" }); addBid(env, "BIZ", { src: "bizinfo" }); addBid(env, "PRACT", { name: "[가상입찰] 연습용" });
  for (const [no, why] of [["CLOSED", "마감된 공고"], ["NOFILE", "첨부 파일이 없는 공고"], ["BADFILE", "첨부 파일이 없는 공고"], ["CANCEL", "취소된 공고"], ["BIZ", "지원사업"]]) {
    const { h } = await get(env, `/manage/${ID("a")}/summary?bid=${no}`);
    assert.ok(h.includes('id="summary-block"') && h.includes(why) && !h.includes('id="summary-req"'), no);
    const r = await askJson(env, ID("a"), no);
    assert.deepEqual([r.status, r.ok, r.state], [200, false, "blocked"], no); assert.ok(r.message.includes(why), no);
    assert.equal((await ask(env, ID("a"), no)).status, 303, "a plain form never ends on an error page");
  }
  assert.ok(whyNot({ id: "가나-1", no: "가나", ntce_kind: "", name: "x" }, ATT), "ids the agent API does not accept");
  assert.equal(env.DB.q("SELECT COUNT(*) n FROM jobs")[0].n, 0);
  assert.equal((await askJson(env, ID("a"), "없는번호")).status, 404);
  assert.equal((await askJson(env, ID("a"), "../x")).status, 400);
});

test("expired subscriptions see a short upgrade line and nothing else; feature off hides everything", async () => {
  const env = await ready(), id = addBid(env, "R1");
  addSub(env, ID("c"), { paid_until: days(-1).toISOString() });
  await ask(env, ID("a"), "R1"); await put(env, id, bodyOf(await toAi(env)));
  const { h, res } = await get(env, `/manage/${ID("c")}/summary?bid=R1`);
  assert.equal(res.status, 200); assert.ok(h.includes('id="summary-expired"') && h.includes("#pay-card") && !h.includes("건물위생관리업"));
  assert.equal((await askJson(env, ID("c"), "R1")).status, 403);
  assert.equal((await requestSummary(env, { id: ID("c") }, { id, no: "R1" }, await summaryLimits(env))).state, "expired", "checked again inside the transaction");
  assert.ok((await get(env, "/bid/R1-000")).h.includes('id="summary-btn"'));
  set(env, "feat_summary", "0");
  assert.equal((await get(env, `/manage/${ID("a")}/summary?bid=R1`)).res.status, 404);
  assert.equal((await get(env, "/summary?bid=R1")).res.status, 404);
  assert.equal((await askJson(env, ID("a"), "R1")).status, 404);
  assert.ok(!(await get(env, "/bid/R1-000")).h.includes("summary-btn"), "the switch works at once, before the hourly flag is refreshed");
});

test("not ready (agent gone, key missing): no new requests, but finished summaries stay readable and linked", async () => {
  const env = await ready(), id = addBid(env, "R1"); addBid(env, "R2");
  await ask(env, ID("a"), "R1"); await put(env, id, bodyOf(await toAi(env)));
  env.DB.q("UPDATE agents SET last_seen=?", days(-3).toISOString());
  await refreshHas(env); invalidateHas();
  assert.ok((await get(env, `/manage/${ID("a")}/summary?bid=R1`)).h.includes("건물위생관리업"));
  assert.ok((await get(env, `/manage/${ID("a")}/summary?bid=R2`)).h.includes("지금은 새 요약을 만들 수 없습니다"));
  assert.equal((await askJson(env, ID("a"), "R2")).state, "blocked");
  assert.ok((await get(env, "/bid/R1-000")).h.includes("summary-btn"));
  assert.ok(!(await get(env, "/bid/R2-000")).h.includes("summary-btn"));
});

// ---------------------------------------------------------------- 한도
test("limits: trial 5 and paid 30 per month, the whole service per day, both editable; a plain message, never an error page", async () => {
  const env = await ready();
  for (let i = 1; i <= 9; i++) addBid(env, `L${i}`);
  for (let i = 1; i <= 5; i++) assert.equal((await askJson(env, ID("a"), `L${i}`)).state, "started");
  let r = await askJson(env, ID("a"), "L6");
  assert.equal(r.state, "blocked"); assert.match(r.message, /무료 체험 중에 만들 수 있는 새 요약 5번/);
  let { h, res } = await get(env, `/manage/${ID("a")}/summary?bid=L6`);
  assert.equal(res.status, 200); assert.ok(h.includes("이용권 보기") && !h.includes('id="summary-req"'));
  assert.equal((await askJson(env, ID("a"), "L5")).state, "joined", "joining is still possible at the limit");
  paid(env, ID("a"));
  assert.equal((await askJson(env, ID("a"), "L6")).state, "started", "paid: 30 a month");
  set(env, "summary_monthly", "6");
  assert.match((await askJson(env, ID("a"), "L7")).message, /새 요약 6번을 다 쓰셨습니다/);
  // 지난달에 쓴 횟수는 세지 않는다
  env.DB.q("UPDATE summary_reqs SET ym='2020-01' WHERE sub_id=? AND bid_no='L1'", ID("a"));
  assert.equal((await askJson(env, ID("a"), "L7")).state, "started");
  // 서비스 전체 하루 한도 (지금까지 7건)
  set(env, "summary_daily", "7");
  r = await askJson(env, ID("b"), "L8");
  assert.equal(r.state, "blocked"); assert.match(r.message, /오늘 서비스 전체/);
  set(env, "summary_daily", "8");
  assert.equal((await askJson(env, ID("b"), "L8")).state, "started");
  set(env, "summary_daily", "100"); set(env, "summary_trial_monthly", "0");
  assert.match((await askJson(env, ID("b"), "L9")).message, /^무료 체험 중에는 새 요약을 요청할 수 없습니다\. 이용권을 결제하시면 한 달에 6번까지 만들 수 있습니다\.$/, "0 means none for trials");
  ({ h } = await get(env, `/manage/${ID("b")}/summary?bid=L9`));
  assert.ok(h.includes("무료 체험 중에는 새 요약을 요청할 수 없습니다") && h.includes(`/manage/${ID("b")}#pay-card">이용권 보기`) && !h.includes('id="summary-req"'));
  set(env, "summary_monthly", "0");
  assert.match((await askJson(env, ID("b"), "L9")).message, /요청을 받지 않습니다/, "nobody can ask: no promise about paying");
  assert.ok(!(await get(env, `/manage/${ID("b")}/summary?bid=L9`)).h.includes("이용권 보기"));
  set(env, "summary_monthly", "6");
  assert.deepEqual(await summaryLimits(env), { model: "claude-haiku-5-5", monthly: 6, trial: 0, daily: 100, budget: Number(DEFAULTS.ai_monthly_budget_usd) || 0 });
});

test("limits hold when requests race: stale page checks cannot pass the limit, and one notice gets one job", async () => {
  const env = await ready(), lim = { monthly: 30, trial: 5, daily: 8 }, ids = [];
  for (let i = 0; i < 12; i++) ids.push({ id: addBid(env, `C${i}`), no: `C${i}` });
  // 모두 같은 순간에 화면 검사를 지났다고 치고 저장 단계만 한꺼번에 부른다
  const a = await Promise.all(ids.slice(0, 8).map((b) => requestSummary(env, { id: ID("a") }, b, lim)));
  assert.equal(a.filter((x) => x.state === "started").length, 5); assert.equal(a.filter((x) => x.state === "limit").length, 3);
  const b = await Promise.all(ids.slice(5).map((x) => requestSummary(env, { id: ID("b") }, x, lim)));
  assert.equal(b.filter((x) => x.state === "started").length, 3, "whole service: 8 a day"); assert.equal(b.filter((x) => x.state === "day").length, 4);
  assert.equal(env.DB.q("SELECT COUNT(*) n FROM jobs")[0].n, 8);
  assert.equal(env.DB.q("SELECT COUNT(*) n FROM bid_summaries")[0].n, 8, "a refused request leaves nothing behind");
  const one = await ready(), bid = { id: addBid(one, "ONE"), no: "ONE" };
  const s = await Promise.all([ID("a"), ID("b"), ID("a")].map((id) => requestSummary(one, { id }, bid, lim)));
  assert.deepEqual(s.map((x) => x.state).sort(), ["joined", "joined", "started"]);
  assert.equal(one.DB.q("SELECT COUNT(*) n FROM jobs")[0].n, 1);
  assert.equal(one.DB.q("SELECT SUM(used) n FROM summary_reqs")[0].n, 1);
});

test("requests are rate limited and need the same origin", async () => {
  const env = await ready(); addBid(env, "R1");
  assert.ok((await call(env, `/api/sub/${ID("a")}/summary`, { method: "POST", headers: { origin: "https://evil.example", "content-type": "application/x-www-form-urlencoded" }, body: "bid_no=R1" })).status >= 400);
  assert.equal(env.DB.q("SELECT COUNT(*) n FROM jobs")[0].n, 0);
  let last = 0;
  for (let i = 0; i < 32; i++) last = (await ask(env, ID("a"), "R1")).status;
  assert.equal(last, 429);
});

// ---------------------------------------------------------------- 저장 검사
test("cleanSummary: types, lengths, counts, unknown keys, hidden characters; nothing usable is refused", () => {
  const it = (t, q, f = "a.hwpx") => ({ t, q, f }), v = (data, o = {}) => cleanSummary({ v: 1, status: "done", data, engine: "api", model: "m", files: [], ...o });
  const long = "가".repeat(5000);
  const r = v({ overview: long, sections: [{ key: "who", items: Array.from({ length: 20 }, () => it(long, long, long)) }, { key: "evil", items: [it("x", "y")] }, { key: "__proto__", items: [it("x", "y")] }, { key: "docs", items: [it("", "q"), it("t", ""), it(1, 2), null, "x", it("t", "q", {})] }], check: [long, 5, "", ...Array(20).fill("c")], extra: 1 });
  assert.equal(r.ok, true);
  const d = JSON.parse(r.value.data);
  assert.deepEqual(Object.keys(d), ["overview", "sections", "check"]);
  assert.deepEqual(d.sections.map((s) => [s.key, s.items.length]), [["who", 8], ["docs", 1]]);
  assert.deepEqual([d.overview.length, d.sections[0].items[0].t.length, d.sections[0].items[0].q.length, d.sections[0].items[0].f.length, d.check.length], [300, 200, LIMIT.q, 200, LIMIT.checks]);
  assert.equal(d.sections[1].items[0].f, "");
  assert.ok(r.value.data.length <= LIMIT.bytes);
  assert.equal(JSON.parse(v({ sections: [{ key: "who", items: [it("가\u202e나\u0000 다\n라", "마\u200b바")] }] }).value.data).sections[0].items[0].t, "가나 다 라");
  for (const bad of [null, [], "x", { v: 2, status: "done" }, { v: 1, status: "failed" }, { v: 1, status: "done", data: null }, { v: 1, status: "done", data: { sections: [] } }, { v: 1, status: "done", data: { sections: "x" } }]) assert.equal(cleanSummary(bad).ok, false, JSON.stringify(bad));
  const n = cleanSummary({ v: 1, status: "no_text", data: { sections: [] }, files: Array.from({ length: 99 }, (_, i) => ({ n: `f${i}`, used: "yes", why: 3 })), chars: -5, model: "<b>", engine: "rm -rf" });
  assert.deepEqual([n.ok, n.value.data, JSON.parse(n.value.files).length, n.value.chars, n.value.model, n.value.engine], [true, null, LIMIT.files, 0, "", ""]);
  assert.equal(JSON.parse(n.value.files)[0].used, false);
});

test("PUT: only the agent that holds the running ai_summary job for this notice; 409 otherwise, 410 for a deleted notice, never 404", async () => {
  const env = await ready(), id = addBid(env, "R1"), other = addBid(env, "R2");
  await ask(env, ID("a"), "R1");
  const f = await claim(env, ["fetch_attachments"]);
  assert.equal((await put(env, id, bodyOf(f))).status, 409, "a job of another type");
  await finish(env, f.id); await finish(env, (await claim(env, ["extract_text"])).id);
  const job = await claim(env, ["ai_summary"]);
  await hello(env, {}, { "x-agent-id": "pc-2" });
  assert.equal((await put(env, id, bodyOf(job), { "x-agent-id": "pc-2" })).status, 409, "another agent");
  assert.equal((await put(env, other, bodyOf(job))).status, 409, "another notice");
  assert.equal((await put(env, id, bodyOf({ id: ID("f") }))).status, 409, "unknown job");
  assert.equal((await put(env, id, bodyOf(job, { data: { sections: [] } }))).status, 400);
  assert.equal((await put(env, id, bodyOf(job), { authorization: "Bearer nope" })).status, 401);
  assert.equal((await put(env, "a%2F..%2Fb", bodyOf(job))).status, 400);
  assert.equal((await put(env, "%E0%A4%A", bodyOf(job))).status, 400, "broken encoding is not a server error");
  assert.equal(row(env, "R1").status, "queued");
  env.DB.q("DELETE FROM bids WHERE id=?", id);
  assert.equal((await put(env, id, bodyOf(job))).status, 410);
  // 취소된 뒤의 저장
  const env2 = await ready(), id2 = addBid(env2, "R1");
  await ask(env2, ID("a"), "R1"); const j2 = await toAi(env2);
  await jobs.cancel(env2, j2.id);
  assert.equal((await put(env2, id2, bodyOf(j2))).status, 409);
  assert.equal(row(env2, "R1").status, "failed"); assert.deepEqual(reqs(env2, ID("a")), [{ bid_no: "R1", used: 0 }]);
  // 시험용 엔진의 결과는 실제 사이트에 저장하지 않는다
  const live = await ready({ vars: { SITE_URL: "https://ai-bidscan.com", EMAIL_MOCK: "" } }), id3 = addBid(live, "R1");
  await requestSummary(live, { id: ID("a") }, { id: id3, no: "R1" }, await summaryLimits(live));
  assert.equal((await put(live, id3, bodyOf(await toAi(live), { engine: "mock" }))).status, 400);
});

test("agency ids with ':' arrive percent-encoded: GET and PUT both find the notice", async () => {
  const env = await ready(); addBid(env, "x", { id: "lh:123", no: "lh:123", src: "lh", url: "https://evil.example/x" });
  assert.equal((await askJson(env, ID("a"), "lh:123")).state, "started");
  const job = await toAi(env);
  assert.deepEqual(job.payload, { bid_id: "lh:123" });
  for (const p of ["lh%3A123", "lh%3a123", "lh:123"]) {
    const g = await agent(env, `/api/agent/bids/${p}?job=${job.id}`, undefined, { method: "GET" });
    assert.equal(g.status, 200, p); assert.equal(g.j.bid.id, "lh:123");
  }
  assert.equal((await put(env, "lh%3A123", bodyOf(job))).status, 200);
  const { h } = await get(env, `/manage/${ID("a")}/summary?bid=lh%3A123`);
  assert.ok(h.includes("건물위생관리업") && !h.includes("evil.example"), "an agency address outside the allow list is not linked");
  const pub = await get(env, "/bid/lh%3A123");
  assert.ok(pub.h.includes('href="/summary?bid=lh%3A123"') && !pub.h.includes(ID("a")));
});

// ---------------------------------------------------------------- 작업 나눠 주기
test("claim: ai_summary only while AI and the feature are on, and one AI job at a time per agent; payloads are checked", async () => {
  const env = await ready(), id = addBid(env, "R1"); addBid(env, "R2");
  for (const bad of [{ bid_id: id, summary: "yes" }, { bid_id: id, summary: true, proposal_id: ID("e") }, { bid_id: "../x", summary: true }]) assert.equal((await jobs.enqueue(env, { type: "fetch_attachments", payload: bad })).ok, false, JSON.stringify(bad));
  assert.equal((await jobs.enqueue(env, { type: "ai_summary", payload: {} })).ok, false);
  await ask(env, ID("a"), "R1"); await ask(env, ID("a"), "R2");
  for (let i = 0; i < 2; i++) await finish(env, (await claim(env, ["fetch_attachments"])).id);
  for (let i = 0; i < 2; i++) await finish(env, (await claim(env, ["extract_text"])).id);
  set(env, "ai_enabled", "0"); assert.equal(await claim(env, ["ai_summary"]), null);
  set(env, "ai_enabled", "1"); set(env, "feat_summary", "0"); assert.equal(await claim(env, ["ai_summary"]), null);
  set(env, "feat_summary", "1");
  env.DB.q("INSERT INTO jobs (id,type,status,priority,payload,dedupe,attempts,max_attempts,claimed_by,claimed_at,heartbeat_at,run_after,created_at) VALUES (?, 'ai_proposal','running',7,'{}','p1',1,2,'pc-1',?2,?2,?2,?2)", ID("d"), new Date().toISOString());
  assert.equal(await claim(env, ["ai_summary"]), null, "the agent is writing a proposal");
  env.DB.q("DELETE FROM jobs WHERE id=?", ID("d"));
  const j = await claim(env, ["ai_summary"]);
  assert.equal(j.type, "ai_summary"); assert.equal(await claim(env, ["ai_summary"]), null, "the second summary waits");
  const hi = await hello(env);
  assert.equal(hi.j.settings.ai_summary_model, "claude-haiku-5-5");
  set(env, "ai_summary_model", "claude-sonnet-5-5"); assert.equal((await hello(env)).j.settings.ai_summary_model, "claude-sonnet-5-5");
  assert.throws(() => normalizeSetting("ai_summary_model", "gpt-x"));
  assert.equal((await agent(env, "/api/agent/prompts/10_summary.md", undefined, { method: "POST", headers: { "content-type": "text/plain" } })).status !== 404, true);
});

// ---------------------------------------------------------------- 글자를 읽지 못함 · 실패
test("no readable document ends as no_text and gives the count back; an all-failed download ends as failed with retry", async () => {
  const env = await ready(), id = addBid(env, "R1"), id2 = addBid(env, "R2");
  await ask(env, ID("a"), "R1");
  await finish(env, (await claim(env, ["fetch_attachments"])).id);
  const x = await claim(env, ["extract_text"]);
  att(env, id, ["ocr_needed", "글자를 읽을 수 없는 PDF (스캔본으로 보입니다)"], ["failed", "글자가 없습니다"]);
  await agent(env, `/api/agent/jobs/${x.id}/fail`, { error: "읽을 수 있는 문서가 없습니다 (첨부 2개)", retryable: false });
  assert.equal(row(env, "R1").status, "no_text"); assert.deepEqual(reqs(env, ID("a")), [{ bid_no: "R1", used: 0 }]);
  const { h } = await get(env, `/manage/${ID("a")}/summary?bid=R1`);
  assert.ok(h.includes("원문에서 글자를 읽지 못했습니다") && h.includes("https://www.g2b.go.kr/pn/a?x=1") && !h.includes('id="summary-req"'));
  assert.equal((await askJson(env, ID("a"), "R1")).state, "no_text", "the same files would give the same answer");
  // 에이전트가 no_text 로 저장하는 길
  await ask(env, ID("a"), "R2"); const j = await toAi(env);
  assert.equal((await put(env, id2, bodyOf(j, { status: "no_text", data: null }))).status, 200);
  assert.equal(row(env, "R2").status, "no_text"); assert.equal(reqs(env, ID("a")).every((r) => r.used === 0), true);
  // 내려받기 실패
  const id3 = addBid(env, "R3"); await ask(env, ID("a"), "R3");
  await finish(env, (await claim(env, ["fetch_attachments"])).id);
  att(env, id3, ["failed", "status: HTTP 503"]);
  await agent(env, `/api/agent/jobs/${(await claim(env, ["extract_text"])).id}/fail`, { error: "읽을 수 있는 문서가 없습니다", retryable: false });
  assert.equal(row(env, "R3").status, "failed");
  const f = await get(env, `/manage/${ID("a")}/summary?bid=R3`);
  assert.ok(f.h.includes(WHY.download) && f.h.includes("다시 요청하기"));
  assert.equal(id, "R1-000");
});

test("failure: the reason from the agent stays with the admin, retry works up to three times a day, an admin retry revives the request", async () => {
  const env = await ready(); addBid(env, "R1");
  for (let i = 1; i <= MAX_TRIES; i++) {
    assert.equal((await askJson(env, ID("a"), "R1")).state, "started", `try ${i}`);
    await agent(env, `/api/agent/jobs/${(await toAi(env)).id}/fail`, { error: `내부 사정 ${XSS}`, retryable: false, cost_usd: 0.01 });
    assert.equal(row(env, "R1").tries, i);
  }
  const { h } = await get(env, `/manage/${ID("a")}/summary?bid=R1`);
  noTags(h); assert.ok(!h.includes("내부 사정") && h.includes("요약을 만들지 못했습니다") && h.includes("하루 뒤에"));
  assert.equal((await askJson(env, ID("a"), "R1")).state, "blocked");
  assert.deepEqual(reqs(env, ID("a")), [{ bid_no: "R1", used: 0 }], "failures do not use up the count");
  const s = await summaryStats(env);
  assert.deepEqual([s.failed, s.queued, s.today, s.fails.length], [1, 0, 3, 1]);
  const card = aiCard({ spent: await aiSpentParts(env), sum: s, lim: await summaryLimits(env) }, (await featureStatus(env)).summary);
  noTags(card); assert.ok(card.includes("내부 사정") && card.includes("$0.03"));
  await jobs.retry(env, row(env, "R1").job_id);
  assert.equal(row(env, "R1").status, "queued");
  env.DB.q("UPDATE bid_summaries SET status='failed', requested_at=?", days(-1.1).toISOString());
  assert.equal((await askJson(env, ID("a"), "R1")).state, "started", "again after a day");
  // 요약을 저장하지 않고 끝났다고 한 작업은 실패로 끝난다
  await finish(env, (await toAi(env)).id);
  assert.equal(row(env, "R1").status, "failed");
});

// ---------------------------------------------------------------- 비용
test("cost: failed, retried and canceled jobs count once; the monthly budget covers proposals and summaries for both features", async () => {
  const env = await ready(), id = addBid(env, "R1"); addBid(env, "R2");
  await ask(env, ID("a"), "R1"); const j = await toAi(env);
  await agent(env, `/api/agent/jobs/${j.id}/fail`, { error: "잠깐 오류", retryable: true, cost_usd: 0.5 });
  assert.equal(row(env, "R1").status, "queued", "still waiting while the job will be retried");
  env.DB.q("UPDATE jobs SET run_after='2000-01-01T00:00:00Z'");
  const again = await claim(env, ["ai_summary"]);
  assert.equal((await agent(env, `/api/agent/jobs/${again.id}/fail`, { error: "끝", retryable: false, cost_usd: 0.25 })).j.status, "failed");
  assert.equal(env.DB.q("SELECT cost_usd c FROM jobs WHERE id=?", j.id)[0].c, 0.75);
  for (const bad of ["x", -1, NaN, 1e9]) assert.ok(Number.isFinite((await aiSpentParts(env)).total), String(bad));
  assert.deepEqual(await aiSpentParts(env), { proposals: 0, summary: 0.75, total: 0.75 });
  // 제안서: 표와 작업에 같은 비용이 적혀도 한 번만 센다
  const t = new Date().toISOString();
  env.DB.q("INSERT INTO jobs (id,type,status,priority,payload,dedupe,attempts,max_attempts,run_after,created_at,finished_at,cost_usd) VALUES (?, 'ai_proposal','failed',7,'{}','p1',1,2,?2,?2,?2,2)", ID("d"), t);
  assert.equal((await aiSpentParts(env)).total, 2.75);
  set(env, "ai_monthly_budget_usd", "2.75");
  assert.equal(await aiOverBudget(env), true);
  assert.equal((await aiAllowed(env, { isAdmin: true })).reason, "budget", "summary cost also stops proposals");
  const r = await askJson(env, ID("a"), "R2");
  assert.equal(r.state, "blocked"); assert.match(r.message, /AI 비용을 다 써서/);
  set(env, "ai_monthly_budget_usd", "100");
  assert.equal((await askJson(env, ID("a"), "R2")).state, "started");
  const k = await claim(env, ["fetch_attachments"]); await finish(env, k.id); await finish(env, (await claim(env, ["extract_text"])).id);
  set(env, "ai_monthly_budget_usd", "1");
  assert.equal(await claim(env, ["ai_summary"]), null, "the budget is checked again before the AI is called");
  assert.deepEqual([row(env, "R2").status, row(env, "R2").error], ["failed", WHY.budget]);
  assert.equal(reqs(env, ID("a")).every((x) => x.used === 0), true);
  // 취소된 작업이 이미 쓴 비용: 409 로 답하지만 한 번만 더한다
  set(env, "ai_monthly_budget_usd", "0");
  await askJson(env, ID("a"), "R2"); const c = await toAi(env); await jobs.cancel(env, c.id);
  for (let i = 0; i < 2; i++) assert.equal((await agent(env, `/api/agent/jobs/${c.id}/fail`, { error: "취소됨", retryable: false, cost_usd: 0.1 })).status, 409);
  assert.equal(env.DB.q("SELECT cost_usd c, status s FROM jobs WHERE id=?", c.id)[0].c, 0.1);
  assert.equal(env.DB.q("SELECT status s FROM jobs WHERE id=?", c.id)[0].s, "canceled");
  // 지난달 비용은 세지 않는다
  env.DB.q("UPDATE jobs SET finished_at='2020-01-01T00:00:00Z', heartbeat_at='2020-01-01T00:00:00Z', created_at='2020-01-01T00:00:00Z'");
  assert.equal((await aiSpentParts(env)).total, 0);
  assert.equal(id, "R1-000");
});

// ---------------------------------------------------------------- 정정
test("a correction after the summary: the old summary stays with a notice and a new request; the new one replaces it", async () => {
  const env = await ready(), id = addBid(env, "R1");
  await ask(env, ID("a"), "R1"); const j1 = await toAi(env); await put(env, id, bodyOf(j1)); await finish(env, j1.id);
  const id2 = addBid(env, "R1", { ord: "001", ntce_kind: "변경공고" });
  let { h } = await get(env, `/manage/${ID("a")}/summary?bid=R1`);
  assert.ok(h.includes("이 요약을 만든 뒤 공고가 정정되었습니다") && h.includes("정정된 공고로 다시 요청하기") && h.includes("건물위생관리업"));
  assert.equal((await askJson(env, ID("a"), "R1")).state, "started");
  ({ h } = await get(env, `/manage/${ID("a")}/summary?bid=R1`));
  assert.ok(h.includes('id="summary-wait"') && h.includes("건물위생관리업") && h.includes("정정되었습니다"), "the old text stays readable while the new one is made");
  const j = await toAi(env); assert.equal(j.payload.bid_id, id2);
  await put(env, id2, bodyOf(j, { data: { overview: "새 요약", sections: [{ key: "docs", items: [{ t: "새 항목", q: "새 원문 문장", f: "a" }] }], check: [] }, truncated: true }));
  ({ h } = await get(env, `/manage/${ID("a")}/summary?bid=R1`));
  assert.ok(h.includes("새 원문 문장") && !h.includes("건물위생관리업") && !h.includes("정정되었습니다") && h.includes('id="summary-cut"'));
  assert.equal(env.DB.q("SELECT SUM(used) n FROM summary_reqs")[0].n, 2);
});

// ---------------------------------------------------------------- 정리
const expire = async (env, now = new Date()) => { const l = expireStmts(now); const r = await env.DB.batch(l.map(([, s, a]) => env.DB.prepare(s).bind(...a))); return Object.fromEntries(l.map(([n], i) => [n, r[i].meta.changes])); };
test("cleanup: requests older than 48 hours, closed notices and dead jobs end and give the count back; running jobs are left alone", async () => {
  const env = await ready();
  for (const n of ["LATE", "SHUT", "FINE", "RUN", "GONE"]) { addBid(env, n); assert.equal((await askJson(env, ID("a"), n)).state, "started"); }
  const old = days(-SUMMARY_WAIT_H / 24 - 0.1).toISOString();
  env.DB.q("UPDATE bid_summaries SET requested_at=? WHERE bid_no IN ('LATE','RUN')", old);
  env.DB.q("UPDATE bids SET clse_dt=? WHERE no='SHUT'", kst(days(-0.1)));
  env.DB.q("UPDATE jobs SET status='running' WHERE id=?", row(env, "RUN").job_id);
  env.DB.q("DELETE FROM bids WHERE no='GONE'");
  assert.deepEqual(await expire(env), { sum_jobs: 3, sum_used: 3, sum_expired: 3 });
  assert.deepEqual(["LATE", "SHUT", "FINE", "RUN", "GONE"].map((n) => [row(env, n).status, row(env, n).error]), [["failed", WHY.late], ["failed", WHY.closed], ["queued", null], ["queued", null], ["failed", WHY.closed]]);
  assert.deepEqual(reqs(env, ID("a")).filter((r) => r.used).map((r) => r.bid_no), ["FINE", "RUN"]);
  assert.equal(await claim(env, ["fetch_attachments"]).then((j) => j.payload.bid_id), "FINE-000", "the queued jobs of ended requests are gone");
  assert.ok((await get(env, `/manage/${ID("a")}/summary?bid=LATE`)).h.includes("48시간 안에 만들지 못해"));
  assert.deepEqual(await expire(env), { sum_jobs: 0, sum_used: 0, sum_expired: 0 });
});

/** DB·HIST·HISTB 를 함께 세는 계량기: first/all/run 과 batch 를 한 번씩 (무료 요금제의 셈법) */
function metered(e) {
  const c = { n: 0 };
  const st = (s) => new Proxy(s, { get(t, k) { const v = t[k]; if (typeof v !== "function") return v; if (k === "bind") return (...a) => st(v.apply(t, a)); if (["first", "all", "run", "raw"].includes(k)) return (...a) => { c.n++; return v.apply(t, a); }; return v.bind(t); } });
  const db = (d) => new Proxy(d, { get(t, k) { if (k === "prepare") return (s) => st(t.prepare(s)); if (k === "batch") return (l) => { c.n++; return t.batch(l); }; const v = t[k]; return typeof v === "function" ? v.bind(t) : v; } });
  return { env: { ...e, DB: db(e.DB), ...(e.HIST ? { HIST: db(e.HIST) } : {}), ...(e.HISTB ? { HISTB: db(e.HISTB) } : {}) }, c };
}
test("D1 budget: the hourly run stays under 50 calls (also at 20 UTC with the daily pass) and really ends late requests", async () => {
  for (const iso of ["2026-12-28T05:07:00Z", "2026-12-28T20:07:00Z"]) {
    const base = makeEnv({ vars: { SITE_URL: O, G2B_MOCK: "1", EMAIL_MOCK: "1", PAYAPP_MOCK: "1", KAKAO_MOCK: "1", GOOGLE_MOCK: "1", AI_MOCK: "1", APP_ENC_KEY: ENC } });
    const now = new Date(iso), past = new Date(now.getTime() - 50 * H).toISOString();
    addSub(base, ID("a"));
    for (let i = 0; i < 40; i++) {
      addBid(base, `W${i}`, { clse_dt: "2099-01-01 00:00:00" });
      base.DB.q("INSERT INTO bid_summaries (bid_no,bid_id,status,job_id,requested_at) VALUES (?,?,'queued',?,?)", `W${i}`, `W${i}-000`, `j${i}`, past);
      base.DB.q("INSERT INTO summary_reqs (sub_id,bid_id,bid_no,at,ym,used) VALUES (?,?,?,?,?,1)", ID("a"), `W${i}-000`, `W${i}`, past, kstMonth(now));
    }
    const { env, c } = metered(base), ctx = makeCtx(), log = console.log, err = console.error;
    console.log = console.error = () => {};
    try { await worker.scheduled({ cron: "7 * * * *", scheduledTime: now.getTime() }, env, ctx); await ctx.done(); } finally { console.log = log; console.error = err; }
    assert.ok(c.n > 20 && c.n <= 45, `${iso}: ${c.n} D1 calls`);
    assert.equal(base.DB.q("SELECT COUNT(*) n FROM bid_summaries WHERE status='queued'")[0].n, 0, iso);
    assert.equal(base.DB.q("SELECT SUM(used) n FROM summary_reqs")[0].n, 0);
  }
});

test("retention: summaries and requests go with the notice; finished AI jobs stay 90 days so the month's cost is complete", async () => {
  const env = await ready(), now = new Date();
  addBid(env, "OLD", { clse_dt: kst(days(-200)) }); addBid(env, "NEW");
  for (const n of ["OLD", "NEW", "GHOST"]) { env.DB.q("INSERT INTO bid_summaries (bid_no,bid_id,status,requested_at) VALUES (?,?,'done','t')", n, `${n}-000`); env.DB.q("INSERT INTO summary_reqs (sub_id,bid_id,bid_no,at,ym,used) VALUES (?,?,?,'t','2026-01',1)", ID("a"), `${n}-000`, n); }
  for (const [i, type] of ["ai_summary", "compute_stats"].entries()) env.DB.q("INSERT INTO jobs (id,type,status,priority,payload,dedupe,attempts,max_attempts,run_after,created_at,finished_at,cost_usd) VALUES (?,?,'done',1,'{}',?,1,1,'t','t',?,1)", ID(String(i)), type, `k${i}`, days(-40).toISOString());
  await runRetention(env, now, { daily: true });
  for (const t of ["bid_summaries", "summary_reqs"]) assert.deepEqual(env.DB.q(`SELECT bid_no FROM ${t}`).map((r) => r.bid_no), ["NEW"], t);
  assert.deepEqual(env.DB.q("SELECT type FROM jobs").map((r) => r.type), ["ai_summary"]);
});

test("unsubscribing deletes the requests at once; leftovers go with the daily cleanup", async () => {
  const env = await ready(); addBid(env, "R1");
  await ask(env, ID("a"), "R1"); await ask(env, ID("b"), "R1");
  assert.ok((await get(env, `/unsubscribe/${ID("a")}`)).h.includes("AI 공고 요약을 요청한 기록도 지워집니다"));
  await form(env, `/unsubscribe/${ID("a")}`, {});
  assert.deepEqual(env.DB.q("SELECT sub_id FROM summary_reqs").map((r) => r.sub_id), [ID("b")]);
  assert.match(read("src/index.js"), /DELETE FROM summary_reqs WHERE sub_id NOT IN \(SELECT id FROM subs\)/);
});

// ---------------------------------------------------------------- 바로 알림
test("push: requesters' devices only, at most ten, day time only, no manage address in the message, never throws", async () => {
  const env = await ready(), id = addBid(env, "R1", { name: `청사 ${XSS} 관리` }), day = new Date("2026-12-15T04:25:00Z"), night = new Date("2026-12-15T13:00:00Z");
  addSub(env, ID("c"), { paid_until: "2099-01-01T00:00:00Z", paused_until: "2099-01-01T00:00:00Z" }); addSub(env, ID("d"), { paid_until: "2000-01-01T00:00:00Z" }); addSub(env, ID("e"), { paid_until: "2099-01-01T00:00:00Z" });
  env.DB.q("UPDATE subs SET paid_until='2099-01-01T00:00:00Z' WHERE id IN (?,?)", ID("a"), ID("b"));
  const dev = (sub, n, fails = 0) => env.DB.q("INSERT INTO push_subs (endpoint_hash, sub_id, endpoint, p256dh, auth, created_at, fails) VALUES (?,?,?,?,?,'t',?)", n, sub, `https://fcm.googleapis.com/fcm/send/${n}`, "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8", "BTBZMqHH6r4Tts7J_aSIgg", fails);
  const N = (c, i) => `${c}${String(i).padStart(2, "0")}`.padEnd(32, "0");
  for (let i = 0; i < 8; i++) { dev(ID("a"), N("a", i)); dev(ID("b"), N("b", i)); }
  dev(ID("c"), N("c", 0)); dev(ID("d"), N("d", 0)); dev(ID("e"), N("e", 0)); dev(ID("a"), N("9", 0), 99);
  for (const s of ["a", "b", "c", "d"]) env.DB.q("INSERT INTO summary_reqs (sub_id,bid_id,bid_no,at,ym,used) VALUES (?,?,'R1','t','2026-12',0)", ID(s), id);
  assert.deepEqual(await notifySummary(env, { id, no: "R1", name: "x" }, { now: day }), { off: "vapid" });
  await vapidKeys(env, { create: true });
  assert.deepEqual(await notifySummary(env, { id, no: "R1", name: "x" }, { now: night }), { off: "quiet" });
  assert.deepEqual(await notifySummary(env, { id, no: "R1", name: `청사 ${XSS} 관리` }, { now: day }), { sent: DEVICES, failed: 0, gone: 0 });
  const box = env.DB.q("SELECT to_email, html FROM outbox WHERE to_email LIKE 'push:%'");
  assert.equal(box.length, 10);
  for (const b of box) {
    const d = env.DB.q("SELECT sub_id, fails FROM push_subs WHERE id=?", Number(b.to_email.slice(5)))[0];
    assert.ok([ID("a"), ID("b")].includes(d.sub_id) && d.fails === 0, "not paused, expired, broken or uninvolved devices");
    const m = JSON.parse(b.html); assert.equal(m.u, "/summary?bid=R1"); assert.ok(m.t && m.b);
    for (const s of ["a", "b"]) assert.ok(!b.html.includes(ID(s)), "no manage id in the message");
  }
  env.DB.q("DROP TABLE push_subs");
  assert.deepEqual(await notifySummary(env, { id, no: "R1", name: "x" }, { now: day }), { off: "error" });
  await ask(env, ID("a"), "R1");
  assert.equal((await put(env, id, bodyOf(await toAi(env)))).status, 200, "a push problem never reaches the agent");
});

// ---------------------------------------------------------------- 시작 횟수 (실패해도 되돌리지 않는다)
test("starts: failed requests give the count back but not the start; one trial account cannot fill the whole service's day", async () => {
  const env = await ready(), lim = await summaryLimits(env);
  for (let i = 0; i < 40; i++) addBid(env, `F${i}`);
  let ok = 0, r = null;
  for (let i = 0; i < 40; i++) {
    r = await requestSummary(env, { id: ID("a") }, { id: `F${i}-000`, no: `F${i}` }, lim);
    if (r.state !== "started") break;
    ok++; await failJob(env, (await claim(env, ["fetch_attachments"])).id);
  }
  assert.deepEqual([ok, r.state], [START_X * lim.trial, "starts"]);
  assert.deepEqual({ ...env.DB.q("SELECT SUM(used) u, SUM(starts) s FROM summary_reqs WHERE sub_id=?", ID("a"))[0] }, { u: 0, s: 15 });
  assert.equal(env.DB.q("SELECT COUNT(*) n FROM bid_summaries")[0].n, 15, "a refused request leaves nothing behind");
  const { h } = await pageOf(env, ID("a"), "F20"), j = await askJson(env, ID("a"), "F20");
  assert.equal(j.state, "blocked"); assert.match(j.message, /시작할 수 있는 횟수\(실패한 요청 포함\) 15번을 다 쓰셨습니다/);
  assert.ok(h.includes(j.message) && !h.includes('id="summary-req"') && !h.includes("이용권 보기"), "the page says the same");
  assert.equal((await askJson(env, ID("b"), "F20")).state, "started", "others are not affected");
  assert.equal((await askJson(env, ID("a"), "F20")).state, "joined", "waiting along is still possible");
  assert.equal((await requestSummary(env, { id: ID("a") }, { id: "F21-000", no: "F21" }, lim, days(32))).state, "expired");
  env.DB.q("UPDATE subs SET paid_until='2099-01-01T00:00:00Z'");
  assert.equal((await requestSummary(env, { id: ID("a") }, { id: "F21-000", no: "F21" }, lim, days(32))).state, "started", "a new month starts over");
  paid(env, ID("a")); assert.equal((await askJson(env, ID("a"), "F22")).state, "started", "paid: 3 x 30");
  // 같은 공고를 다시 시작해도 센다
  const one = await ready(); addBid(one, "R1");
  for (let i = 0; i < 2; i++) { assert.equal((await askJson(one, ID("a"), "R1")).state, "started"); await failJob(one, (await claim(one, ["fetch_attachments"])).id); }
  assert.equal(one.DB.q("SELECT starts FROM summary_reqs")[0].starts, 2);
});

// ---------------------------------------------------------------- 받지 못한 첨부
test("no_text is final only when every file was really downloaded: old sha256, one failed next to one scanned, no rows at all", async () => {
  const sha = "a".repeat(64), scan = ["ocr_needed", "글자를 읽을 수 없는 PDF (스캔본으로 보입니다)", sha];
  for (const [name, rows, error, want] of [
    ["sha256 left from an earlier run", [["failed", "status: HTTP 503", sha], ["failed", "timeout: 시간 초과", sha]], "", "failed"],
    ["one file failed, one file scanned", [["failed", "failed: not a file"], scan], "", "failed"],
    ["the stored file is gone", [["failed", "파일을 찾지 못했습니다", sha]], "", "failed"],
    ["no attachment rows", [], "", "failed"],
    ["the agent says so itself", [scan], "내려받지 못한 첨부가 있습니다 (2개 중 1개)", "failed"],
    ["everything downloaded, nothing readable", [scan, ["failed", "글자가 없습니다", sha], ["encrypted", "암호", sha], ["blocked", "host: 허용되지 않은 주소"]], "", "no_text"],
  ]) {
    const env = await ready(), id = addBid(env, "R1");
    await ask(env, ID("a"), "R1"); await finish(env, (await claim(env, ["fetch_attachments"])).id);
    att(env, id, ...rows);
    await failJob(env, (await claim(env, ["extract_text"])).id, { error: error || "읽을 수 있는 문서가 없습니다" });
    assert.deepEqual([row(env, "R1").status, row(env, "R1").error === WHY.download], [want, want === "failed"], name);
    assert.equal((await askJson(env, ID("a"), "R1")).state, want === "failed" ? "started" : "no_text", name);
  }
});

test("a summary made while a file could not be downloaded says so at the top and can be asked for again under the usual limits", async () => {
  const env = await ready(), id = addBid(env, "R1");
  await ask(env, ID("a"), "R1");
  await make(env, id, { missed: true, files: [{ n: "공고문.hwpx", used: true, why: "전체를 읽었습니다" }, { n: "과업지시서.hwpx", used: false, why: "내려받지 못했습니다" }] });
  assert.equal(row(env, "R1").missed, 1);
  let { h } = await pageOf(env, ID("b"), "R1");
  assert.ok(h.includes("내려받지 못한 파일이 있어 빠진 내용이 있습니다") && h.indexOf('id="summary-missed"') < h.indexOf("한눈에 보기") && h.includes('id="summary-req"'));
  // 다시 요청해 또 만든다: 앞 요약은 만드는 동안 그대로 보이고, 처음 만든 사람의 횟수는 돌려주지 않는다
  assert.equal((await askJson(env, ID("b"), "R1")).state, "started");
  assert.ok((await pageOf(env, ID("b"), "R1")).h.includes("건물위생관리업"));
  await failJob(env, (await claim(env, ["fetch_attachments"])).id);
  assert.deepEqual([reqs(env, ID("a")), reqs(env, ID("b"))], [[{ bid_no: "R1", used: 1 }], [{ bid_no: "R1", used: 0 }]], "only the request that failed gets its count back");
  assert.equal((await askJson(env, ID("b"), "R1")).state, "started");
  await make(env, id, { missed: true });
  ({ h } = await pageOf(env, ID("b"), "R1"));
  assert.equal(row(env, "R1").tries, MAX_TRIES);
  assert.ok(h.includes("파일을 여러 번 받지 못한 공고입니다") && !h.includes('id="summary-req"'), "at most three tries a day");
  assert.equal((await askJson(env, ID("b"), "R1")).state, "blocked");
  env.DB.q("UPDATE bid_summaries SET requested_at=?", days(-1.1).toISOString());
  assert.equal((await askJson(env, ID("b"), "R1")).state, "started");
  await make(env, id);
  ({ h } = await pageOf(env, ID("b"), "R1"));
  assert.ok(!h.includes('id="summary-missed"') && row(env, "R1").missed === 0); assert.equal((await askJson(env, ID("a"), "R1")).state, "done");
  // 읽을 글이 없다는 답도, 받지 못한 파일이 있었으면 끝난 답이 아니다
  const id2 = addBid(env, "R2"); await ask(env, ID("a"), "R2");
  const p = await make(env, id2, { status: "no_text", data: null, missed: true });
  assert.deepEqual([p.status, p.j.status, row(env, "R2").status, row(env, "R2").error], [200, "failed", "failed", WHY.download]);
  assert.ok((await pageOf(env, ID("a"), "R2")).h.includes("다시 요청하기"));
  assert.equal(reqs(env, ID("a")).find((r) => r.bid_no === "R2").used, 0);
});

test("top of the summary: files that were not read are named, sections without items are listed, and AI wording is marked as such", async () => {
  const env = await ready(), id = addBid(env, "R1");
  await ask(env, ID("a"), "R1");
  await put(env, id, bodyOf(await toAi(env), { files: [{ n: `제안요청서${XSS}.pdf`, used: false, why: "스캔한 그림으로 보여 글자를 읽지 못했습니다" }, { n: "공고문.hwpx", used: true, why: "전체를 읽었습니다" }, ...Array.from({ length: 6 }, (_, i) => ({ n: `도면${i}.pdf`, used: false, why: "x" }))] }));
  const { h } = await pageOf(env, ID("a"), "R1");
  noTags(h);
  const top = /id="summary-unread">[\s\S]*?<\/p>/.exec(h)[0];
  assert.ok(top.includes("제안요청서") && top.includes("외 2개") && !top.includes("공고문.hwpx"));
  assert.ok(h.indexOf(LABEL) < h.indexOf(top) && h.indexOf(top) < h.indexOf("한눈에 보기"), "right under the AI label");
  const empty = /id="summary-empty">[\s\S]*?<\/section>/.exec(h)[0];
  for (const k of ["docs", "money", "score", "work", "risk"]) assert.ok(empty.includes(SECTIONS[k]), k);
  assert.ok(!empty.includes(SECTIONS.who) && empty.includes("첨부 글에서 찾지 못했습니다. 공고문에서 확인하세요."));
  assert.match(h, /id="summary-nosrc">'한눈에 보기'와 '공고문에서 직접 확인할 것'은 AI가 쓴 글이라 원문 문장이 붙어 있지 않습니다/);
});

// ---------------------------------------------------------------- 코드 해시가 다른 에이전트
test("an agent refused with 409 keeps knocking, but the gate closes and the admin sees why", async () => {
  const env = await ready(), good = "a".repeat(64), old = "b".repeat(64);
  assert.equal((await hello(env, { code_hash: old })).status, 200);
  set(env, "agent_code_hash", good);
  assert.equal((await hello(env, { code_hash: old })).status, 409);
  assert.ok(Date.now() - Date.parse(env.DB.q("SELECT last_seen t FROM agents")[0].t) < 60e3, "last_seen is fresh all the same");
  const g = await summaryGate(env);
  assert.deepEqual([g.ready, g.away], [false, true]); assert.match(g.reason, /^에이전트 코드 해시가 다름/);
  await refreshHas(env); invalidateHas(); addBid(env, "R1");
  assert.ok(!(await get(env, "/bid/R1-000")).h.includes("summary-btn"));
  assert.match((await askJson(env, ID("a"), "R1")).message, /지금은 새 요약을 만들 수 없습니다/);
  assert.match((await featureStatus(env)).summary.reason, /코드 해시가 다름/);
  assert.equal((await summaryGate({ ...env, AGENT_CODE_HASH: old })).ready, true, "the environment value comes first");
  assert.equal((await hello(env, { code_hash: good })).status, 200);
  assert.equal((await summaryGate(env)).ready, true);
});

// ---------------------------------------------------------------- 기다리는 동안의 정정·취소
test("a correction while the request waits: ended at the hourly cleanup or at claim, never summarised from the old revision", async () => {
  const env = await ready();
  for (const n of ["M1", "M2", "M3", "M4"]) { addBid(env, n); assert.equal((await askJson(env, ID("a"), n)).state, "started"); }
  addBid(env, "M1", { ord: "001", ntce_kind: "변경공고" }); env.DB.q("UPDATE bids SET ntce_kind='취소공고' WHERE id='M2-000'");
  const { env: m, c } = metered(env); assert.deepEqual(await expire(m), { sum_jobs: 2, sum_used: 2, sum_expired: 2 }); assert.equal(c.n, 1, "no extra D1 call");
  for (const n of ["M1", "M2"]) assert.deepEqual([row(env, n).status, row(env, n).error], ["failed", WHY.moved], n);
  assert.deepEqual(reqs(env, ID("a")).filter((r) => r.used).map((r) => r.bid_no), ["M3", "M4"]);
  assert.ok((await pageOf(env, ID("a"), "M1")).h.includes('id="summary-moved"'), "the person who waited is told on the page of the new revision");
  assert.ok(!(await pageOf(env, ID("b"), "M1")).h.includes('id="summary-moved"'));
  // 가져갈 때: 첫 단계에서도, 마지막 단계에서도 옛 차수로는 만들지 않는다
  addBid(env, "M3", { ord: "001", ntce_kind: "변경공고" });
  const f = await claim(env, ["fetch_attachments"]);
  assert.equal(f.payload.bid_id, "M4-000", "the moved one was skipped");
  assert.deepEqual([row(env, "M3").status, row(env, "M3").error], ["failed", WHY.moved]);
  await finish(env, f.id); await finish(env, (await claim(env, ["extract_text"])).id);
  addBid(env, "M4", { ord: "001", ntce_kind: "변경공고" });
  assert.equal(await claim(env, ["ai_summary"]), null);
  assert.deepEqual([row(env, "M4").error, env.DB.q("SELECT status FROM jobs WHERE id=?", row(env, "M4").job_id)[0].status], [WHY.moved, "canceled"]);
  assert.equal(reqs(env, ID("a")).some((r) => r.used), false, "every count is given back");
});

test("asking for the new revision replaces a queued request for the old one, unless its job is already running", async () => {
  const env = await ready(); addBid(env, "R1");
  await askJson(env, ID("a"), "R1"); await askJson(env, ID("b"), "R1"); const old = row(env, "R1").job_id;
  addBid(env, "R1", { ord: "001", ntce_kind: "변경공고" });
  const { h } = await pageOf(env, ID("a"), "R1");
  assert.ok(h.includes('id="summary-moving"') && h.includes("기다리는 동안 공고가 정정되었습니다") && h.includes("정정된 공고로 다시 요청하기"));
  set(env, "summary_trial_monthly", "1"); // 앞 요청 몫은 빼고 센다
  assert.equal((await askJson(env, ID("a"), "R1")).state, "started");
  const r = row(env, "R1"); assert.deepEqual([r.bid_id, r.status, r.tries], ["R1-001", "queued", 1]);
  assert.equal(env.DB.q("SELECT status FROM jobs WHERE id=?", old)[0].status, "canceled");
  assert.deepEqual(env.DB.q("SELECT sub_id, bid_id, used FROM summary_reqs ORDER BY sub_id, bid_id").map((x) => [x.sub_id[0], x.bid_id, x.used]), [["a", "R1-000", 0], ["a", "R1-001", 1], ["b", "R1-000", 0], ["b", "R1-001", 0]], "refunded, and the other person waits for the new one");
  assert.equal((await claim(env, ["fetch_attachments"])).payload.bid_id, "R1-001");
  // 이미 돌고 있는 작업은 바꾸지 않는다
  addBid(env, "R1", { ord: "002", ntce_kind: "변경공고" });
  assert.equal((await askJson(env, ID("a"), "R1")).state, "joined"); assert.equal(row(env, "R1").bid_id, "R1-001");
});

test("canceled after the summary: said as a cancellation, not as a correction", async () => {
  const env = await ready(), id = addBid(env, "R1");
  await ask(env, ID("a"), "R1"); await put(env, id, bodyOf(await toAi(env)));
  addBid(env, "R1", { ord: "001", ntce_kind: "취소공고" });
  const { h } = await pageOf(env, ID("a"), "R1"), box = /id="summary-stale">[\s\S]*?<\/section>/.exec(h)[0];
  assert.ok(box.includes("공고가 취소되었습니다") && box.includes("취소 전 공고") && box.includes('href="/bid/R1-001">취소 공고 보기') && !box.includes("정정") && !box.includes("summary-req"));
  assert.ok(h.includes("취소된 공고"));
  const st = new Map([["R1", { status: "done", bid_id: id, data_id: id }]]), line = (kind) => summaryLine(env, ID("a"), { bid_no: "R1", id: "R1-001", ntce_kind: kind }, st);
  assert.ok(line("취소공고").includes("취소 전 공고 기준") && line("변경공고").includes("정정 전 공고 기준"));
});

// ---------------------------------------------------------------- 기다리는 화면
test("waiting page: a push is promised only with a working device, my own time is shown, and a page being read never reloads itself", async () => {
  const env = await ready(), id = addBid(env, "R1");
  await vapidKeys(env, { create: true });
  await ask(env, ID("a"), "R1");
  env.DB.q("UPDATE bid_summaries SET requested_at='2026-12-15T12:39:00Z'"); env.DB.q("UPDATE summary_reqs SET at='2026-12-15T12:39:00Z'");
  const wait = async (s) => { const r = await pageOf(env, s, "R1"); return { ...r, w: /id="summary-wait">[\s\S]*?<\/section>/.exec(r.h)[0] }; };
  let b = await wait(ID("b"));
  assert.ok(b.w.includes("21:39에 다른 분이 요청했습니다") && b.w.includes("내 요약 목록에 넣기") && !b.w.includes("알림 받기") && b.w.includes("지금은 켜 둔 기기가 없습니다"));
  const dev = (fails) => env.DB.q("INSERT INTO push_subs (endpoint_hash, sub_id, endpoint, p256dh, auth, created_at, fails) VALUES (?1,?2,'https://fcm.googleapis.com/x','p','a','t',?3) ON CONFLICT(endpoint_hash) DO UPDATE SET fails=?3", "h1", ID("b"), fails);
  dev(99); assert.ok((await wait(ID("b"))).w.includes("내 요약 목록에 넣기"), "a dead device does not count");
  dev(0); assert.ok((await wait(ID("b"))).w.includes("다 되면 바로 알림 받기"));
  await askJson(env, ID("b"), "R1"); env.DB.q("UPDATE summary_reqs SET at='2026-12-15T13:05:00Z' WHERE sub_id=?", ID("b"));
  b = await wait(ID("b"));
  assert.ok(b.w.includes("22:05에 요청하셨습니다") && !b.w.includes("21:39") && !b.w.includes("<form"));
  assert.ok((await wait(ID("a"))).w.includes("21:39에 요청하셨습니다"));
  assert.match(b.refresh, /^600; /, "seldom after an hour");
  env.DB.q("UPDATE bid_summaries SET requested_at=?", new Date().toISOString());
  assert.match((await wait(ID("a"))).refresh, /^60; /);
  // 앞서 만든 요약을 읽는 동안에는 다시 열지 않는다
  await put(env, id, bodyOf(await toAi(env))); addBid(env, "R1", { ord: "001", ntce_kind: "변경공고" }); await askJson(env, ID("a"), "R1");
  const again = await wait(ID("a"));
  assert.ok(again.h.includes("건물위생관리업") && again.refresh === null && !again.w.includes("스스로 다시 열립니다"));
});

// ---------------------------------------------------------------- 예산·한도가 없을 때의 안내
test("budget used up or limits at 0: no page offers the feature, the admin sees the reason, and the hourly flag costs no extra D1 call", async () => {
  const env = await ready(); addBid(env, "R1");
  const offered = async () => { const { env: m, c } = metered(env); await refreshHas(m); const n = c.n; invalidateHas(); const r = [(await get(env, "/alerts")).h.includes("AI 공고 요약"), (await get(env, `/manage/${ID("a")}`)).h.includes('id="summary-card"'), (await get(env, "/bid/R1-000")).h.includes("summary-btn")]; return { r, n }; };
  const card = async () => aiCard({ spent: await aiSpentParts(env), sum: await summaryStats(env), lim: await summaryLimits(env) }, (await featureStatus(env)).summary);
  const all = [true, true, true], none = [false, false, false], first = await offered();
  assert.deepEqual(first.r, all); assert.ok((await card()).includes("준비됨"));
  set(env, "ai_monthly_budget_usd", "10");
  env.DB.q("INSERT INTO jobs (id,type,status,priority,payload,dedupe,attempts,max_attempts,run_after,created_at,finished_at,cost_usd) VALUES (?, 'ai_summary','done',7,'{}','s1',1,2,?2,?2,?2,10)", ID("d"), new Date().toISOString());
  const over = await offered(); assert.deepEqual(over.r, none, "budget used up"); assert.equal(over.n, first.n);
  assert.ok((await card()).includes("이번 달 AI 예산을 다 씀") && !(await card()).includes("준비됨"));
  set(env, "ai_monthly_budget_usd", "11"); assert.deepEqual((await offered()).r, all);
  for (const k of ["summary_monthly", "summary_daily"]) { set(env, k, "0"); assert.deepEqual((await offered()).r, none, k); assert.ok((await card()).includes("요약 한도가 0"), k); set(env, k, "9"); }
  // 무료 체험만 0: 안내는 남되 결제한 분만 새로 요청할 수 있다고 적는다
  set(env, "summary_trial_monthly", "0"); assert.deepEqual((await offered()).r, all);
  const h = (await get(env, "/alerts")).h; assert.ok(h.includes("새 요청은 이용권을 결제한 뒤부터 되고"));
  assert.ok(!alertGets({ HAS: { ...HAS_NONE, summary: true } }).includes("결제한 뒤부터") && alertGets({ HAS: { ...HAS_NONE, summary: true, summary_paid: true } }).includes("결제한 뒤부터"));
  assert.doesNotMatch(h, NOWORDS);
});

test("home highlight: a keyword is not marked inside the longer word the search skips", () => {
  const at = (name, ...kws) => /^(.*?)<span class="kw">(.*?)<\/span>/.exec(markKw(name, kws))?.slice(1) || null;
  assert.deepEqual(at("청소년센터 청소 용역", "청소"), ["청소년센터 ", "청소"]);
  assert.equal(at("청소년센터 운영", "청소"), null);
  assert.deepEqual(at("건물 청소 용역", "경비", "청소"), ["건물 ", "청소"]);
  assert.deepEqual(at("ERP 구축", "erp"), ["", "ERP"]);
  assert.equal(markKw("<b>청소</b>", ["청소"]), '&lt;b&gt;<span class="kw">청소</span>&lt;/b&gt;');
});

// ---------------------------------------------------------------- 공개 화면·보관
test("public pages: the bid page holds one plain link, the edge cache never holds the private ones, lines appear only when ready", async () => {
  const env = await ready(); addBid(env, "R1"); addBid(env, "NOFILE", { attach: "[]" }); addBid(env, "SHUT", { clse_dt: kst(days(-1)) });
  const site = { SITE_URL: "https://x.example" }, u = (p) => cacheUrl(new Request(site.SITE_URL + p), new URL(site.SITE_URL + p), site);
  for (const p of ["/summary?bid=R1", "/summary", `/manage/${ID("a")}/summary?bid=R1`]) assert.equal(u(p), null, p);
  assert.ok(u("/bid/R1-000"));
  const before = (await get(env, "/bid/R1-000")).h;
  assert.equal(before.split('id="summary-btn"').length, 2); assert.ok(before.includes('href="/summary?bid=R1" rel="nofollow"'));
  await ask(env, ID("a"), "R1");
  assert.equal((await get(env, "/bid/R1-000")).h, before, "the public page does not change with anyone's request");
  assert.ok(!before.includes(ID("a")));
  for (const n of ["NOFILE", "SHUT"]) assert.ok(!(await get(env, `/bid/${n}-000`)).h.includes("summary-btn"), n);
  assert.ok((await get(env, "/robots.txt")).h.includes("Disallow: /summary"));
  // 안내 문구
  const has = { ...HAS_NONE, summary: true };
  assert.ok(alertGets({ HAS: has }).includes("AI 공고 요약") && !alertGets({ HAS: HAS_NONE }).includes("AI 공고 요약"));
  assert.doesNotMatch(alertGets({ HAS: has }), NOWORDS);
  let h = (await get(env, "/alerts")).h; assert.ok(h.includes("AI 공고 요약은 무엇인가요?"));
  assert.ok((await get(env, `/manage/${ID("a")}`)).h.includes('id="summary-card"'));
  const off = await ready({ on: false }); addBid(off, "R1");
  h = (await get(off, "/alerts")).h; assert.ok(!h.includes("AI 공고 요약"));
  assert.ok(!(await get(off, `/manage/${ID("a")}`)).h.includes("AI 공고 요약"));
  assert.ok(!(await get(off, "/bid/R1-000")).h.includes("summary-btn"));
  const terms = termsPage({}, 9900, new Date("2026-12-28T03:00:00Z"));
  assert.ok(terms.includes("시행일: 2027년 1월 5일") && terms.includes("AI 공고 요약(제공하는 경우, 요청이 있는 공고만): Anthropic (미국)") && terms.includes("AI 공고 요약을 요청한 기록: 수신 중단 시 즉시"));
  // 약관 6조의 7일 예고: 시행일 전에는 바뀌는 내용과 '이전 약관이 적용된다'는 안내가 있고, 시행일부터는 없다
  assert.ok(terms.includes('id="terms-change"') && terms.includes("2027년 1월 5일부터 바뀌는 내용") && terms.includes("시행 전까지는 이전 약관(2026년 12월 7일 시행)이 적용됩니다"));
  assert.ok(termsPage({}, 9900, new Date("2027-01-04T14:59:00Z")).includes("terms-change") && !termsPage({}, 9900, new Date("2027-01-04T15:00:00Z")).includes("terms-change"), "until midnight in Korea");
});

test("saved list: the state of each summary with one D1 call for all of them; nothing when the feature is off", async () => {
  const env = await ready(), sid = ID("a");
  for (const n of ["S1", "S2", "S3", "S4", "S5"]) { addBid(env, n, n === "S5" ? { attach: "[]" } : {}); env.DB.q("INSERT INTO saved_bids (sub_id,bid_no,status,memo,remind,created_at) VALUES (?,?,'review','',0,?)", sid, n, new Date().toISOString()); }
  const sum = (no, status, data_id = null) => env.DB.q("INSERT INTO bid_summaries (bid_no,bid_id,status,requested_at,data,data_id) VALUES (?,?,?,'t',?,?)", no, `${no}-000`, status, data_id ? "{}" : null, data_id);
  sum("S1", "queued"); sum("S2", "done", "S2-000"); sum("S3", "done", "S3-old");
  const { env: m, c } = metered(env);
  await get(m, `/manage/${sid}/saved`); c.n = 0; // 첫 요청은 기능 표시(has)도 읽는다
  const on = await get(m, `/manage/${sid}/saved`), nOn = c.n;
  for (const t of ["AI 요약 만드는 중", "AI 요약 보기<", "정정 전 공고 기준", "AI 요약 요청하기"]) assert.ok(on.h.includes(t), t);
  assert.equal(on.h.split('class="sv-sum"').length - 1, 4, "no line for a notice without files");
  assert.ok(on.h.includes(`/manage/${sid}/summary?bid=S1`));
  set(env, "feat_summary", "0"); c.n = 0;
  const off = await get(m, `/manage/${sid}/saved`);
  assert.ok(!off.h.includes("sv-sum")); assert.equal(c.n, nOn, "the same number of calls either way");
});

// ---------------------------------------------------------------- 관리자·시험 자료
test("admin settings: switch off by default, limits with help, budget and cost shown; values are checked", async () => {
  const env = await ready({ on: false }), url = new URL(`${O}/admin/settings`), d = { s: { ...DEFAULTS }, quotas: {}, opLines: "", beta: [], spent: await aiSpentParts(env), summary: (await featureStatus(env)).summary };
  const h = settingsPage({ ...env, USER: { provider: "local", csrf: "c", isAdmin: true } }, url, d);
  assert.equal(h.split('name="feat_summary"').length, 2, "one switch, in the AI section");
  assert.doesNotMatch(h, /name="feat_summary" value="1" checked/); assert.match(h, /name="feat_stats" value="1" checked/);
  assert.match(h, /name="summary_monthly"[^>]*value="30"/); assert.match(h, /name="summary_trial_monthly"[^>]*value="5"/); assert.match(h, /name="summary_daily"[^>]*value="100"/);
  assert.ok(h.includes("이번 달 AI 비용") && h.includes("AI 제공사의 요금표") && h.includes("작게 잡고") && h.includes("AI 사용 꺼짐") && !h.includes("sk-ant"));
  for (const [k, bad] of [["summary_monthly", "-1"], ["summary_trial_monthly", "1.5"], ["summary_daily", "abc"], ["summary_daily", ""]]) assert.throws(() => normalizeSetting(k, bad), k);
  assert.equal(normalizeSetting("summary_daily", "0"), "0");
});

test("mock data: every state on my PC, nothing outside it", async () => {
  invalidateHas();
  const vars = { ...VARS, G2B_MOCK: "1", PAYAPP_MOCK: "1", KAKAO_MOCK: "1", GOOGLE_MOCK: "1", AI_MOCK: "1" }, env = makeEnv({ vars });
  for (let i = 0; i < 2; i++) assert.equal((await get(env, "/__mock/summaries")).res.status, 200, "can be opened again");
  invalidateHas();
  const want = ["summary-ask", "summary-wait", "summary-wait", "summary-label", "summary-stale", "summary-notext", "summary-failed", "summary-failed", "summary-block", "summary-block", "summary-block"];
  for (const [i, w] of want.entries()) { const r = await get(env, `/manage/${MOCK_SUBS.live}/summary?bid=MOCKSUM${i + 1}`); assert.equal(r.res.status, 200); assert.ok(r.h.includes(`id="${w}"`), `${i + 1} ${w}`); noTags(r.h); assert.doesNotMatch(r.h, NOWORDS); }
  const d = await get(env, `/manage/${MOCK_SUBS.live}/summary?bid=MOCKSUM4`), csp = d.res.headers.get("content-security-policy") || "";
  assert.ok(d.h.includes("시험용 가짜 결과"));
  assert.ok(csp.includes("default-src 'none'") && /script-src 'self'/.test(csp) && !/script-src[^;]*unsafe/.test(csp), "strict CSP");
  assert.deepEqual([...d.h.matchAll(/<script\b([^>]*)>/g)].filter((m) => !/\bsrc="\/[a-z]+\.js/.test(m[1])).map((m) => m[0]), [], "no inline scripts");
  assert.ok((await get(env, `/manage/${MOCK_SUBS.full}/summary?bid=MOCKSUM1`)).h.includes("다 쓰셨습니다"));
  assert.ok((await get(env, `/manage/${MOCK_SUBS.expired}/summary?bid=MOCKSUM4`)).h.includes("summary-expired"));
  const plain = makeEnv({ vars: VARS });
  assert.equal((await get(plain, "/__mock/summaries")).res.status, 404, "mocks off");
  assert.equal(plain.DB.q("SELECT COUNT(*) n FROM subs")[0].n, 0);
  assert.deepEqual(Object.keys(SECTIONS), ["who", "docs", "schedule", "money", "score", "work", "risk"]);
});
