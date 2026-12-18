// [출시 6] 관리 주소 다시 받기: 등록 여부와 무관하게 같은 응답, 확인된 알림만 발송, 주소·IP 횟수 제한
import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "../../src/index.js";
import { makeEnv, makeCtx } from "./db.mjs";

const O = "http://127.0.0.1:8790";
const LOCAL = { SITE_URL: O, G2B_MOCK: "1", EMAIL_MOCK: "1", PAYAPP_MOCK: "1", KAKAO_MOCK: "1", GOOGLE_MOCK: "1", AI_MOCK: "1" };
async function call(env, path, init = {}) {
  const ctx = makeCtx();
  const res = await worker.fetch(new Request(O + path, { ...init, headers: { "user-agent": "Mozilla/5.0 unit", ...(init.headers || {}) } }), env, ctx);
  await ctx.done();
  return res;
}
const post = (env, email, ip = "203.0.113.5", extra = {}) => call(env, "/api/recover", {
  method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", origin: O, "cf-connecting-ip": ip, ...extra }, body: new URLSearchParams({ email }).toString() });
const ID = (c) => c.repeat(32);
function addSub(env, id, email, confirmed, keywords = "청소") {
  env.DB.q("INSERT INTO subs (id,email,keywords,confirmed,paid_until,created_at) VALUES (?,?,?,?,?,?)", id, email, keywords, confirmed, new Date(Date.now() + 5 * 864e5).toISOString(), new Date().toISOString());
}
const mails = (env, to) => env.DB.q("SELECT subject, html FROM outbox WHERE to_email=? ORDER BY id", to);
// 응답 본문에서 요청마다 달라질 수 있는 것은 없어야 한다
const shape = async (res) => ({ status: res.status, cache: res.headers.get("cache-control"), body: await res.text() });

test("GET /recover: form, noindex, not cached, linked from /alerts", async () => {
  const env = makeEnv({ vars: LOCAL });
  const res = await call(env, "/recover");
  const h = await res.text();
  assert.equal(res.status, 200);
  assert.match(h, /<meta name="robots" content="noindex/);
  assert.match(res.headers.get("cache-control"), /no-store/);
  assert.ok(h.includes('<form method="post" action="/api/recover">') && h.includes('type="email"'));
  assert.ok((await (await call(env, "/alerts")).text()).includes('href="/recover"'));
  const nf = await call(env, "/manage/" + ID("9"));
  assert.equal(nf.status, 404);
  assert.ok((await nf.text()).includes("href='/recover'"), "manage 404 page links to recovery");
});

test("same response whether or not the address exists; mail only to that address, confirmed subs only", async () => {
  const env = makeEnv({ vars: LOCAL });
  addSub(env, ID("a"), "kim@example.com", 1, "청소,<b>방역</b>");
  addSub(env, ID("b"), "kim@example.com", 0, "미확인");
  addSub(env, ID("c"), "kim@example.com", 1, "경비");
  addSub(env, ID("d"), "other@example.com", 1, "조경");
  addSub(env, ID("e"), "pending@example.com", 0);
  const hit = await shape(await post(env, " Kim@Example.com "));
  const miss = await shape(await post(env, "nobody@example.com"));
  const pend = await shape(await post(env, "pending@example.com"));
  assert.equal(hit.status, 200);
  assert.deepEqual(miss, hit, "unknown address: identical status, headers and body");
  assert.deepEqual(pend, hit, "unconfirmed-only address: identical");
  assert.ok(hit.body.includes("확인을 마친 알림이 있으면"));
  assert.ok(!hit.body.includes(ID("a")) && !hit.body.includes("kim@"), "the page never shows the manage address or echoes the email");
  assert.match(hit.cache, /no-store/);

  const m = mails(env, "kim@example.com");
  assert.equal(m.length, 1);
  assert.equal(m[0].subject, "[입찰알리미] 내 알림 관리 주소");
  assert.ok(m[0].html.includes(`${O}/manage/${ID("a")}`) && m[0].html.includes(`${O}/manage/${ID("c")}`));
  assert.ok(!m[0].html.includes(ID("b")), "unconfirmed sub is left out");
  assert.ok(!m[0].html.includes(ID("d")), "another address's sub is left out");
  assert.ok(m[0].html.includes("&lt;b&gt;방역&lt;/b&gt;") && !m[0].html.includes("<b>방역</b>"), "keywords are escaped");
  assert.equal(env.DB.q("SELECT COUNT(*) AS n FROM outbox")[0].n, 1, "nothing sent for unknown / unconfirmed addresses");
});

test("JSON body gets a JSON answer with the same fixed message", async () => {
  const env = makeEnv({ vars: LOCAL });
  addSub(env, ID("a"), "kim@example.com", 1);
  const j = (email) => call(env, "/api/recover", { method: "POST", headers: { "content-type": "application/json", origin: O }, body: JSON.stringify({ email }) });
  const a = await j("kim@example.com"), b = await j("nobody@example.com");
  assert.equal(a.status, 200);
  assert.deepEqual(await a.json(), await b.json());
  assert.equal(mails(env, "kim@example.com").length, 1);
});

test("per-address limit: 3 mails a day, the 4th request answers the same but sends nothing", async () => {
  const env = makeEnv({ vars: LOCAL });
  addSub(env, ID("a"), "kim@example.com", 1);
  const seen = [];
  for (let i = 0; i < 5; i++) seen.push(await shape(await post(env, "kim@example.com", `198.51.100.${i + 1}`)));
  for (const s of seen) assert.deepEqual(s, seen[0]);
  assert.equal(mails(env, "kim@example.com").length, 3);
  // 등록되지 않은 주소도 똑같이 센다 (횟수 제한으로 가입 여부가 드러나지 않는다)
  for (let i = 0; i < 5; i++) assert.deepEqual(await shape(await post(env, "nobody@example.com", `198.51.100.${i + 20}`)), seen[0]);
});

test("per-IP limit: 10 requests a day, then 429 regardless of the address", async () => {
  const env = makeEnv({ vars: LOCAL });
  addSub(env, ID("a"), "kim@example.com", 1);
  for (let i = 0; i < 10; i++) assert.equal((await post(env, `x${i}@example.com`)).status, 200);
  const known = await shape(await post(env, "kim@example.com")), unknown = await shape(await post(env, "zz@example.com"));
  assert.equal(known.status, 429);
  assert.deepEqual(unknown, known);
  assert.equal(mails(env, "kim@example.com").length, 0);
  assert.equal((await post(env, "kim@example.com", "203.0.113.99")).status, 200, "another network is not affected");
});

test("bad input and cross-site requests are refused", async () => {
  const env = makeEnv({ vars: LOCAL });
  addSub(env, ID("a"), "kim@example.com", 1);
  for (const bad of ["", "not-an-email", "a@b", `${"x".repeat(120)}@example.com`]) assert.equal((await post(env, bad)).status, 400, bad.slice(0, 20));
  assert.equal((await post(env, "kim@example.com", "203.0.113.7", { origin: "https://evil.example" })).status, 403);
  assert.equal((await call(env, "/api/recover")).status, 404, "GET is not a route");
  assert.equal(env.DB.q("SELECT COUNT(*) AS n FROM outbox")[0].n, 0);
});

test("mail footers of confirmed subscribers link to /recover", async () => {
  const { subFooter } = await import("../../src/alerts.js");
  const f = subFooter(O, ID("a"));
  assert.ok(f.includes(`${O}/manage/${ID("a")}`) && f.includes(`${O}/recover`));
});
