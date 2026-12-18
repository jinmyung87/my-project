// [WS0] Worker 전체(src/index.js)를 node:sqlite D1 흉내로 돌려 본다: 목 안전장치, 처리기 사슬, 본문 한도, 크론 훅, 바인딩 없음
import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "../../src/index.js";
import { makeEnv, makeCtx } from "./db.mjs";

const UA = { "user-agent": "Mozilla/5.0 unit" };
const LOCAL = { SITE_URL: "http://127.0.0.1:8790", G2B_MOCK: "1", EMAIL_MOCK: "1", PAYAPP_MOCK: "1", KAKAO_MOCK: "1", GOOGLE_MOCK: "1", AI_MOCK: "1" };
async function call(env, path, init = {}) {
  const ctx = makeCtx();
  const res = await worker.fetch(new Request("http://127.0.0.1:8790" + path, { ...init, headers: { ...UA, ...(init.headers || {}) } }), env, ctx);
  await ctx.done();
  return res;
}
const errors = (env) => env.DB.q("SELECT area, msg FROM logs WHERE level='error'");

test("home renders with strict CSP and the login link (mock providers on)", async () => {
  const env = makeEnv({ vars: LOCAL });
  const res = await call(env, "/");
  assert.equal(res.status, 200);
  const h = await res.text();
  assert.match(res.headers.get("content-security-policy"), /script-src 'self' https:\/\/static\.cloudflareinsights\.com;/);
  assert.doesNotMatch(res.headers.get("cache-control") || "", /no-transform/, "public pages keep Cloudflare compression");
  assert.ok(h.includes('<a href="/login" rel="nofollow">로그인</a>'));
  assert.deepEqual(errors(env), []);
});

test("production-like SITE_URL + KAKAO_MOCK=1 -> every request 500, cron does nothing", async () => {
  const env = makeEnv({ vars: { ...LOCAL, SITE_URL: "https://ai-bidscan.com" } });
  for (const p of ["/", "/terms", "/api/subscribe", "/__mock/pay?order=x"]) assert.equal((await call(env, p)).status, 500, p);
  assert.equal((await call(env, "/api/subscribe", { method: "POST", body: "{}" })).status, 500);
  const ctx = makeCtx();
  await worker.scheduled({ cron: "7 * * * *", scheduledTime: Date.now() }, env, ctx);
  await ctx.done();
  assert.equal(env.DB.q("SELECT COUNT(*) AS n FROM bids")[0].n, 0, "no mock data written to a production-like DB");
  assert.equal(errors(env).filter((e) => e.area === "config").length, 1, "logged once");
});

test("production vars with *_MOCK=0 are fine", async () => {
  const env = makeEnv({ vars: { SITE_URL: "https://ai-bidscan.com", G2B_MOCK: "0", EMAIL_MOCK: "0", PAYAPP_MOCK: "0" } });
  assert.equal((await call(env, "/terms")).status, 200);
});

test("body caps per path (before any handler)", async () => {
  const env = makeEnv({ vars: LOCAL });
  const big = (n) => ({ method: "POST", headers: { "content-type": "application/json" }, body: "x".repeat(n) });
  assert.equal((await call(env, "/admin/api/settings", big(17 * 1024))).status, 413);
  assert.equal((await call(env, "/admin/api/settings", big(8 * 1024))).status, 404, "under the cap -> reaches the (stub) chain");
  assert.equal((await call(env, "/api/me/profile", big(65 * 1024))).status, 413);
  assert.equal((await call(env, "/api/me/profile", big(40 * 1024))).status, 401, "under the cap -> reaches the WS4 handler (not logged in -> 401)");
  assert.equal((await call(env, "/api/subscribe", big(5000))).status, 413, "legacy 4KB cap unchanged");
  assert.equal((await call(env, "/api/agent/rows", { ...big(1024 * 1024), headers: { "content-type": "application/json", authorization: "Bearer x" } })).status, 503, "under the 2MB cap -> agent API (no AGENT_TOKEN set -> 503)");
  // 파일 올리기(stream) 경로는 route 가 미리 읽지 않는다 (처리기가 content-length 를 본다)
  assert.equal((await call(env, "/api/agent/files?key=att/x/1.pdf", { method: "PUT", body: "x".repeat(200 * 1024) })).status, 503);
});

test("cross-site POST still refused; agent API is exempt from the Origin check", async () => {
  const env = makeEnv({ vars: LOCAL });
  assert.equal((await call(env, "/api/subscribe", { method: "POST", headers: { origin: "https://evil.example" }, body: "{}" })).status, 403);
  assert.equal((await call(env, "/logout", { method: "POST", headers: { origin: "https://evil.example" } })).status, 403);
  assert.equal((await call(env, "/api/agent/hello", { method: "POST", headers: { origin: "https://evil.example" }, body: "{}" })).status, 503, "reaches the agent handler (not 403); no AGENT_TOKEN set -> 503");
});

test("hourly cron: legacy sync + collect.hourly hook; works with HIST/HISTB/FILES absent", async () => {
  const env = makeEnv({ vars: LOCAL, hist: false, histb: false });
  const ctx = makeCtx();
  await worker.scheduled({ cron: "7 * * * *", scheduledTime: Date.now() }, env, ctx);
  await ctx.done();
  assert.equal(env.DB.q("SELECT COUNT(*) AS n FROM bids")[0].n, 8);
  assert.deepEqual(errors(env), []);
  assert.equal((await call(env, "/")).status, 200);
});

test("daily cron still sends digests and cleans up without errors", async () => {
  const env = makeEnv({ vars: LOCAL, files: true });
  const ctx = makeCtx();
  await worker.scheduled({ cron: "0 22 * * *", scheduledTime: Date.now() }, env, ctx);
  await ctx.done();
  assert.ok(env.DB.q("SELECT COUNT(*) AS n FROM daily")[0].n >= 1);
  assert.deepEqual(errors(env), []);
  // D1 호출 수 아끼기: 아침 크론은 'has' 를 다시 계산하지 않는다 (매시 크론 몫). 면허 이름 목록은 맨 뒤에서 적는다
  assert.equal(env.DB.q("SELECT COUNT(*) AS n FROM meta WHERE k='has'")[0].n, 0);
  assert.equal(env.DB.q("SELECT COUNT(*) AS n FROM meta WHERE k='top_licenses'")[0].n, 1);
  const ctx2 = makeCtx();
  await worker.scheduled({ cron: "7 * * * *", scheduledTime: Date.now() }, env, ctx2);
  await ctx2.done();
  assert.equal(env.DB.q("SELECT COUNT(*) AS n FROM meta WHERE k='has'")[0].n, 1, "the hourly cron refreshes it");
});

test("unknown methods and paths -> 404 page", async () => {
  const env = makeEnv({ vars: LOCAL });
  assert.equal((await call(env, "/nope")).status, 404);
  assert.equal((await call(env, "/", { method: "DELETE" })).status, 404);
  const me = await call(env, "/me");
  assert.equal(me.status, 303, "WS4 /me: guest -> login");
  assert.equal(me.headers.get("location"), "/login?next=%2Fme");
});
