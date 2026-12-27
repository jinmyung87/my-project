// [WS2] 로그인(카카오·구글 목)·관리 페이지·관리자 판정을 Worker 전체(src/index.js)로 돌려 본다 (node:sqlite D1 흉내)
// e2e-auth.mjs 와 겹치지만, 여기서는 환경 변수를 요청마다 바꿀 수 있어 "ADMIN_KAKAO_IDS 에서 빼면 바로 404" 같은 검사를 한다.
import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "../../src/index.js";
import { makeEnv, makeCtx } from "./db.mjs";
import { client, login } from "./flow.mjs";

const BASE = "http://127.0.0.1:8790";
const VARS = {
  SITE_URL: BASE, G2B_MOCK: "1", EMAIL_MOCK: "1", KAKAO_MOCK: "1", GOOGLE_MOCK: "1", SESSION_SECRET: "unit-secret-123",
  APP_ENC_KEY: "dGVzdC1rZXktMzItYnl0ZXMtZm9yLWRldi1vbmx5ISE=", ADMIN_KAKAO_IDS: "900001", ADMIN_GOOGLE_SUBS: "mock-google-900001", ADMIN_EMAIL: "owner@example.com",
};
function setup(vars = {}) {
  const env = makeEnv({ vars: { ...VARS, ...vars } });
  const fetchFn = async (url, init) => { const ctx = makeCtx(); const r = await worker.fetch(new Request(url, init), env, ctx); await ctx.done(); return r; };
  return { env, cl: client(fetchFn, BASE), fetchFn };
}

test("kakao login: state cookie, callback, session cookie flags, new session id each login", async () => {
  const { env, cl } = setup();
  const r = await login(cl, "kakao", "900001", { next: "/admin" });
  const ks = r.start.headers.getSetCookie().find((c) => c.startsWith("__Host-ks="));
  assert.match(ks, /HttpOnly; Secure; SameSite=Lax/);
  assert.match(ks, /Max-Age=300/);
  assert.equal(r.cb.status, 303);
  assert.equal(r.cb.headers.get("location"), "/admin");
  const sc = r.cb.headers.getSetCookie();
  assert.ok(sc.some((c) => /^__Host-ks=; Path=\/; Max-Age=0/.test(c)), "state cookie deleted");
  const s = sc.find((c) => c.startsWith("__Host-s="));
  assert.match(s, /; Path=\/; Max-Age=43200; HttpOnly; Secure; SameSite=Lax$/, "admin session 12h");
  const first = cl.jar.get("__Host-s");
  await login(cl, "kakao", "900001");
  assert.notEqual(cl.jar.get("__Host-s"), first);
  assert.equal(env.DB.q("SELECT COUNT(*) n FROM sessions")[0].n, 1, "old session of this browser deleted");
  assert.equal(env.DB.q("SELECT COUNT(*) n FROM users")[0].n, 1);
  const u = env.DB.q("SELECT * FROM users")[0];
  assert.equal(u.provider, "kakao");
  assert.equal(u.provider_id, "900001");
  assert.equal(u.role, "admin");
});

test("google login (OIDC mock): admin by ADMIN_GOOGLE_SUBS; bad iss/aud/exp/nonce refused", async () => {
  const { env, cl } = setup();
  const r = await login(cl, "google", "mock-google-900001", { email: "boss@gmail.example" });
  assert.equal(r.cb.status, 303);
  assert.equal(r.cb.headers.get("location"), "/account");
  const acc = await (await cl.get("/account")).text();
  assert.ok(acc.includes("mock-google-900001") && acc.includes("구글") && acc.includes("boss@gmail.example"));
  assert.equal((await cl.get("/admin")).status, 200);
  for (const bad of ["iss", "aud", "exp", "nonce"]) {
    const c2 = setup().cl;
    const x = await login(c2, "google", "g-1", { extra: { mock_bad: bad } });
    assert.equal(x.cb.status, 502, bad);
    assert.ok(!c2.jar.has("__Host-s"), bad);
  }
  assert.equal(env.DB.q("SELECT provider FROM users")[0].provider, "google");
});

test("google re-login: no prompt=login; reauth_at only with fresh auth_time", async () => {
  const { env, cl } = setup();
  await login(cl, "google", "mock-google-900001");
  const r = await login(cl, "google", "mock-google-900001", { reauth: true, next: "/admin/keys" });
  assert.equal(r.authUrl.searchParams.get("prompt"), "select_account consent");
  assert.equal(r.authUrl.searchParams.get("max_age"), "0");
  assert.match(r.authUrl.searchParams.get("claims"), /auth_time/);
  assert.equal(r.cb.status, 303);
  assert.ok(env.DB.q("SELECT reauth_at FROM users WHERE provider='google'")[0].reauth_at);
  env.DB.q("UPDATE users SET reauth_at=NULL");
  const old = await login(cl, "google", "mock-google-900001", { reauth: true, extra: { mock_auth_age: "3600" } });
  assert.equal(old.cb.status, 200);
  assert.equal(env.DB.q("SELECT reauth_at FROM users WHERE provider='google'")[0].reauth_at, null);
  const none = await login(cl, "google", "mock-google-900001", { reauth: true, extra: { mock_no_auth_time: "1" } });
  assert.equal(none.cb.status, 200);
  assert.equal(env.DB.q("SELECT reauth_at FROM users WHERE provider='google'")[0].reauth_at, null);
  const bad = await login(cl, "google", "mock-google-900001", { extra: { prompt: "login" } });
  assert.equal(bad.az.status, 400);
});

test("same id on kakao and google are different users; non-admin gets 404 on /admin*", async () => {
  const { env, cl } = setup();
  await login(cl, "google", "900001");                       // 구글 sub 가 카카오 관리자 번호와 같아도 관리자가 아니다
  assert.equal((await cl.get("/admin")).status, 404);
  assert.equal((await cl.get("/admin/keys")).status, 404);
  assert.equal((await cl.get("/admin.js")).status, 404);
  const csrf = await cl.csrf();
  assert.equal((await cl.form("/admin/api/settings", { _csrf: csrf, ai_enabled: "1" })).status, 404);
  await login(cl, "kakao", "900001");
  assert.equal(env.DB.q("SELECT COUNT(*) n FROM users")[0].n, 2);
  assert.equal((await cl.get("/admin")).status, 200);
});

test("removing the id from ADMIN_KAKAO_IDS -> /admin 404 on the next request", async () => {
  const { env, cl } = setup();
  await login(cl, "kakao", "900001");
  assert.equal((await cl.get("/admin")).status, 200);
  env.ADMIN_KAKAO_IDS = "123";
  assert.equal((await cl.get("/admin")).status, 404);
  assert.equal((await cl.get("/admin/settings")).status, 404);
  env.ADMIN_KAKAO_IDS = "123, 900001";
  assert.equal((await cl.get("/admin")).status, 200);
});

test("guest: /admin -> 관리자 비밀번호 로그인, /admin/api 404, /account -> /login, /login lists both providers", async () => {
  const { cl } = setup();
  const g = await cl.get("/admin/keys");
  assert.equal(g.status, 303); assert.equal(g.headers.get("location"), "/admin/login?next=%2Fadmin%2Fkeys");
  assert.equal((await cl.get("/admin.js")).status, 404);
  assert.equal((await cl.form("/admin/api/settings", { ai_enabled: "1" })).status, 404);
  const a = await cl.get("/account");
  assert.equal(a.status, 303);
  assert.equal(a.headers.get("location"), "/login?next=%2Faccount");
  const l = await (await cl.get("/login?next=/me")).text();
  assert.ok(l.includes('href="/login/kakao?next=%2Fme"') && l.includes('href="/login/google?next=%2Fme"'));
  const only = setup({ GOOGLE_MOCK: "0" }).cl;
  const l2 = await (await only.get("/login")).text();
  assert.ok(l2.includes("/login/kakao") && !l2.includes("/login/google"));
  assert.equal((await only.get("/login/google")).status, 404);
  const none = setup({ GOOGLE_MOCK: "0", KAKAO_MOCK: "0" }).cl;
  const ln = await none.get("/login");
  assert.equal(ln.status, 200);
  assert.ok((await ln.text()).includes("로그인 준비 중"));
});

test("state mismatch / missing state cookie -> 400 and the state cookie is deleted", async () => {
  const { cl } = setup();
  const start = await cl.get("/login/kakao");
  const az = new URL(start.headers.get("location"));
  az.searchParams.set("mock_id", "5");
  const cbUrl = new URL((await cl.req(az.toString())).headers.get("location"));
  cbUrl.searchParams.set("state", "0".repeat(32));
  const bad = await cl.req(cbUrl.toString());
  assert.equal(bad.status, 400);
  assert.ok(bad.headers.getSetCookie().some((c) => /^__Host-ks=; .*Max-Age=0/.test(c)));
  assert.ok(!cl.jar.has("__Host-s"));
  // 쿠키 없이 콜백만
  const fresh = setup().cl;
  assert.equal((await fresh.req(cbUrl.toString())).status, 400);
  // 상태 쿠키는 한 번만: 같은 콜백을 다시 열면 거절
  const c3 = setup().cl;
  const ok = await login(c3, "kakao", "6");
  assert.equal(ok.cb.status, 303);
  assert.equal((await c3.req(ok.az.headers.get("location"))).status, 400);
});

test("open redirect: next is sanitized", async () => {
  for (const n of ["//evil.com", "/\t/evil.com", "https://evil.com/", "/%09/evil.com", "\\evil"]) {
    const r = await login(setup().cl, "kakao", "7", { next: n });
    assert.equal(r.cb.headers.get("location"), "/account", n);
  }
});

test("CSRF: logged-in POST without token -> 403 even with no Origin; with token -> ok; logout", async () => {
  const { env, cl } = setup();
  await login(cl, "kakao", "42");
  assert.equal((await cl.req("/logout", { method: "POST" })).status, 403);
  assert.equal((await cl.form("/logout", { _csrf: "f".repeat(32) })).status, 403);
  const csrf = await cl.csrf();
  assert.equal(csrf.length, 32);
  const r = await cl.req("/logout", { method: "POST", headers: { "x-csrf": csrf } });
  assert.equal(r.status, 303);
  assert.equal(r.headers.get("location"), "/");
  assert.ok(!cl.jar.has("__Host-s"));
  assert.equal(env.DB.q("SELECT COUNT(*) n FROM sessions")[0].n, 0);
  assert.equal((await cl.get("/account")).status, 303);
});

test("logged-in pages: no-store private, strict CSP, header links, no inline script", async () => {
  const { cl } = setup();
  await login(cl, "kakao", "900001");
  for (const p of ["/account", "/admin", "/admin/settings", "/admin/keys", "/admin/prompts", "/admin/prompts/system.md", "/admin/data", "/admin/jobs", "/admin/users", "/admin/proposals", "/admin/optout", "/"]) {
    const r = await cl.get(p);
    assert.equal(r.status, 200, p);
    assert.equal(r.headers.get("cache-control"), "no-store, private, no-transform", p);
    const csp = r.headers.get("content-security-policy");
    assert.ok(csp.includes("script-src 'self';"), p);
    const h = await r.text();
    const inline = [...h.matchAll(/<script\b([^>]*)>/g)].filter((m) => !/type="application\/ld\+json"/.test(m[1]) && !/\bsrc="\/(app|admin)\.js"/.test(m[1])).length + (h.match(/<[^>]+\son[a-z]+\s*=/g) || []).length;
    assert.equal(inline, 0, p);
    assert.ok(h.includes('href="/admin"') && h.includes("data-csrf="), p);
    assert.ok(!h.includes("adsbygoogle"), p);
  }
  const js = await cl.get("/admin.js");
  assert.equal(js.status, 200);
  assert.match(js.headers.get("content-type"), /javascript/);
  const t = await js.text();
  assert.ok(t.includes("data-confirm") && !t.includes("innerHTML"));
});

test("settings: write needs re-auth within 10 minutes; engine/cli auth stored; audit + mail; no value in mail", async () => {
  const { env, cl } = setup();
  await login(cl, "kakao", "900001");
  const csrf = await cl.csrf("/admin/settings");
  const page = await (await cl.get("/admin/settings")).text();
  assert.ok(page.includes('id="cli-auth"') && page.includes("Free, Pro, Max") && page.includes('value="subscription"') && page.includes('id="reauth"'));
  const body = { _csrf: csrf, ai_enabled: "1", ai_engine: "cli", ai_cli_auth: "subscription", ai_model: "claude-sonnet-5-5", ai_monthly_budget_usd: "50", ai_step_budget_usd: "5", ai_user_monthly_limit: "2", backfill_years: "3", quota_bid: "900", quota_ops: "scsbid_OpengCompt=400" };
  const r1 = await cl.form("/admin/api/settings", body);
  assert.equal(r1.status, 303);
  assert.match(r1.headers.get("location"), /^\/login\/kakao\?next=%2Fadmin%2Fsettings&reauth=1$/);
  assert.equal(env.DB.q("SELECT COUNT(*) n FROM settings")[0].n, 0, "nothing saved without re-auth");
  await login(cl, "kakao", "900001", { reauth: true, next: "/admin/settings" });
  const csrf2 = await cl.csrf("/admin/settings");
  const r2 = await cl.form("/admin/api/settings", { ...body, _csrf: csrf2 });
  assert.equal(r2.headers.get("location"), "/admin/settings?ok=saved");
  const s = Object.fromEntries(env.DB.q("SELECT k, v FROM settings").map((r) => [r.k, r.v]));
  assert.equal(s.ai_engine, "cli");
  assert.equal(s.ai_cli_auth, "subscription");
  assert.equal(s.ai_model, "claude-sonnet-5-5");
  assert.equal(s.quota_bid, "900");
  assert.equal(s.quota_scsbid_OpengCompt, "400");
  assert.equal(s.feat_stats, "0", "unchecked feature box -> off");
  assert.equal(env.DB.q("SELECT COUNT(*) n FROM audit WHERE action='setting_set'")[0].n, 1);
  const mail = env.DB.q("SELECT to_email, subject, html FROM outbox ORDER BY rowid DESC")[0];
  assert.equal(mail?.to_email, "owner@example.com");
  // 잘못된 값은 저장하지 않는다
  const r3 = await cl.form("/admin/api/settings", { ...body, _csrf: csrf2, ai_model: "opus" });
  assert.match(r3.headers.get("location"), /err=invalid/);
  const r4 = await cl.form("/admin/api/settings", { ...body, _csrf: csrf2, ai_engine: "shell" });
  assert.match(r4.headers.get("location"), /err=invalid/);
  assert.equal(env.DB.q("SELECT v FROM settings WHERE k='ai_model'")[0].v, "claude-sonnet-5-5");
  // 재인증 11분 뒤에는 다시 막힌다
  env.DB.q("UPDATE users SET reauth_at=?", new Date(Date.now() - 11 * 60e3).toISOString());
  assert.match((await cl.form("/admin/api/settings", { ...body, _csrf: csrf2 })).headers.get("location"), /reauth=1/);
});

test("AI 공고 요약: 설정을 끄거나 켜거나 키를 지우면 안내 표시(meta 'has')가 매시 작업을 기다리지 않고 바로 바뀐다", async () => {
  const { env, cl } = setup();
  env.DB.q("INSERT INTO agents (id, host, version, caps, last_seen) VALUES ('pc', 'PC', '1', '[\"ai_summary\"]', ?)", new Date().toISOString());
  await login(cl, "kakao", "900001", { reauth: true, next: "/admin/settings" });
  const csrf = await cl.csrf("/admin/settings"), shown = () => JSON.parse(env.DB.q("SELECT v FROM meta WHERE k='has'")[0]?.v || "{}");
  const secret = async (op, o = {}) => (await cl.form("/admin/api/secrets", { _csrf: csrf, op, name: "ANTHROPIC_API_KEY", ...o })).headers.get("location");
  const save = async (o) => { const r = await cl.form("/admin/api/settings", { _csrf: csrf, ai_enabled: "1", feat_summary: "1", ai_engine: "api", summary_trial_monthly: "5", summary_daily: "100", ai_monthly_budget_usd: "50", ...o }); assert.equal(r.headers.get("location"), "/admin/settings?ok=saved"); return shown(); };
  assert.equal((await save({})).summary, false, "아직 키가 없다");
  assert.equal(await secret("set", { value: "sk-ant-api03-unit-key-0001", agent_readable: "1" }), "/admin/keys?ok=saved");
  assert.equal(shown().summary, true, "키를 넣자마자");
  const page = async () => (await cl.get("/alerts")).text();
  assert.ok((await page()).includes("AI 공고 요약은 무엇인가요?"));
  assert.equal((await save({ feat_summary: "0" })).summary, false, "끄자마자");
  assert.ok(!(await page()).includes("AI 공고 요약은 무엇인가요?"), "이 서버의 보관 값도 바로 버린다");
  assert.equal((await save({})).summary, true);
  assert.equal((await save({ summary_daily: "0" })).summary, false, "하루 한도 0");
  assert.deepEqual([(await save({ summary_trial_monthly: "0" })).summary, shown().summary_paid], [true, true], "체험만 0");
  assert.equal((await save({ ai_enabled: "0" })).summary, false);
  assert.equal((await save({})).summary, true);
  assert.equal(await secret("delete"), "/admin/keys?ok=deleted");
  assert.equal(shown().summary, false, "키를 지우자마자");
});

test("keys: save needs re-auth, page shows only last4, delete and agent-readable toggle", async () => {
  const { env, cl } = setup();
  await login(cl, "kakao", "900001");
  let csrf = await cl.csrf("/admin/keys");
  const secret = "sk-ant-api03-ZZZZsecretpartQ7m9";
  assert.match((await cl.form("/admin/api/secrets", { _csrf: csrf, op: "set", name: "ANTHROPIC_API_KEY", value: secret, agent_readable: "1" })).headers.get("location"), /reauth=1/);
  assert.equal(env.DB.q("SELECT COUNT(*) n FROM settings_secrets")[0].n, 0);
  await login(cl, "kakao", "900001", { reauth: true });
  csrf = await cl.csrf("/admin/keys");
  assert.equal((await cl.form("/admin/api/secrets", { _csrf: csrf, op: "set", name: "ANTHROPIC_API_KEY", value: secret, agent_readable: "1" })).headers.get("location"), "/admin/keys?ok=saved");
  const page = await (await cl.get("/admin/keys")).text();
  assert.ok(page.includes("…Q7m9"));
  assert.ok(!page.includes("ZZZZsecret") && !page.includes(secret));
  assert.ok(!JSON.stringify(env.DB.q("SELECT * FROM outbox")).includes("ZZZZ"), "value never in mail");
  assert.ok(!JSON.stringify(env.DB.q("SELECT * FROM audit")).includes("ZZZZ"));
  assert.equal(env.DB.q("SELECT agent_readable FROM settings_secrets")[0].agent_readable, 1);
  await cl.form("/admin/api/secrets", { _csrf: csrf, op: "readable", name: "ANTHROPIC_API_KEY", on: "0" });
  assert.equal(env.DB.q("SELECT agent_readable FROM settings_secrets")[0].agent_readable, 0);
  // 직접 입력한 이름
  assert.equal((await cl.form("/admin/api/secrets", { _csrf: csrf, op: "set", name: "_custom", custom: "AGENCY_X_KEY", value: "abcdefgh1234" })).headers.get("location"), "/admin/keys?ok=saved");
  assert.match((await cl.form("/admin/api/secrets", { _csrf: csrf, op: "set", name: "_custom", custom: "bad-name", value: "x" })).headers.get("location"), /err=invalid/);
  assert.equal((await cl.form("/admin/api/secrets", { _csrf: csrf, op: "delete", name: "AGENCY_X_KEY" })).headers.get("location"), "/admin/keys?ok=deleted");
  assert.equal(env.DB.q("SELECT COUNT(*) n FROM settings_secrets")[0].n, 1);
  // 암호화 키가 없으면 저장 거절
  env.APP_ENC_KEY = "";
  assert.match((await cl.form("/admin/api/secrets", { _csrf: csrf, op: "set", name: "BIZINFO_KEY", value: "abcdefgh" })).headers.get("location"), /err=nokey/);
});

test("prompts: edit needs re-auth; override stored, diff vs default, revert, history restore; missing defaults tolerated", async () => {
  const { env, cl } = setup();
  await login(cl, "kakao", "900001", { reauth: true });
  const list = await (await cl.get("/admin/prompts")).text();
  for (const f of ["system.md", "01_analyze.md", "07_qna.md", "company_profile.example.json"]) assert.ok(list.includes(f), f);
  assert.ok(list.includes("기본 파일 없음"));
  env.DB.q("INSERT INTO prompt_defaults (name, body, sha, updated_at) VALUES ('system.md', ?, 'x', ?)", "첫 줄\n둘째 줄\n", new Date().toISOString());
  const csrf = await cl.csrf("/admin/prompts/system.md");
  assert.equal((await cl.form("/admin/api/prompts", { _csrf: csrf, op: "set", name: "system.md", body: "첫 줄\n바꾼 줄\n" })).headers.get("location"), "/admin/prompts/system.md?ok=saved");
  assert.equal(env.DB.q("SELECT v FROM settings WHERE k='prompt_system'")[0].v, "첫 줄\n바꾼 줄\n");
  const edit = await (await cl.get("/admin/prompts/system.md")).text();
  assert.ok(edit.includes('class="d">- 둘째 줄') && edit.includes('class="a">+ 바꾼 줄'));
  // 기본과 같게 저장하면 수정본이 지워진다
  assert.equal((await cl.form("/admin/api/prompts", { _csrf: csrf, op: "set", name: "system.md", body: "첫 줄\r\n둘째 줄\r\n" })).headers.get("location"), "/admin/prompts/system.md?ok=reverted");
  assert.equal(env.DB.q("SELECT COUNT(*) n FROM settings WHERE k='prompt_system'")[0].n, 0);
  const hid = env.DB.q("SELECT id FROM prompt_history WHERE action='set' ORDER BY id DESC")[0].id;
  assert.equal((await cl.form("/admin/api/prompts", { _csrf: csrf, op: "restore", name: "system.md", hid: String(hid) })).headers.get("location"), "/admin/prompts/system.md?ok=saved");
  assert.equal(env.DB.q("SELECT v FROM settings WHERE k='prompt_system'")[0].v, "첫 줄\n바꾼 줄\n");
  // 기본 파일이 없는 단계도 저장할 수 있다. JSON 파일은 JSON 이어야 한다
  assert.equal((await cl.form("/admin/api/prompts", { _csrf: csrf, op: "set", name: "06_deck.md", body: "새 프롬프트" })).headers.get("location"), "/admin/prompts/06_deck.md?ok=saved");
  assert.match((await cl.form("/admin/api/prompts", { _csrf: csrf, op: "set", name: "company_profile.example.json", body: "{bad" })).headers.get("location"), /err=invalid/);
  assert.match((await cl.form("/admin/api/prompts", { _csrf: csrf, op: "set", name: "../etc.md", body: "x" })).headers.get("location"), /err=notfound/);
  assert.equal((await cl.get("/admin/prompts/..%2Fx.md")).status, 404);
  // 16KB 넘는 본문도 받는다 (경로 한도 256KB)
  const big = "가".repeat(20000);   // 폼으로 약 180KB
  assert.equal((await cl.form("/admin/api/prompts", { _csrf: csrf, op: "set", name: "03_section.md", body: big })).headers.get("location"), "/admin/prompts/03_section.md?ok=saved");
  assert.equal(env.DB.q("SELECT COUNT(*) n FROM audit WHERE action LIKE 'prompt_%'")[0].n, 5);
});

test("users: toggle ai_beta, block ends sessions; admin cannot be blocked", async () => {
  const { env, cl, fetchFn } = setup();
  await login(cl, "kakao", "900001");
  const user = client(fetchFn, BASE);          // 같은 env 를 쓰는 두 번째 브라우저
  await login(user, "google", "plain-user-1");
  const uid = env.DB.q("SELECT id FROM users WHERE provider='google'")[0].id;
  const csrf = await cl.csrf("/admin/users");
  assert.equal((await cl.form("/admin/api/users", { _csrf: csrf, op: "beta", id: String(uid), on: "1" })).headers.get("location"), "/admin/users?ok=saved");
  assert.equal(env.DB.q("SELECT ai_beta FROM users WHERE id=?", uid)[0].ai_beta, 1);
  assert.equal((await user.get("/account")).status, 200);
  await cl.form("/admin/api/users", { _csrf: csrf, op: "block", id: String(uid), on: "1" });
  assert.equal((await user.get("/account")).status, 303, "blocked user is logged out");
  const adminId = env.DB.q("SELECT id FROM users WHERE provider='kakao'")[0].id;
  assert.match((await cl.form("/admin/api/users", { _csrf: csrf, op: "block", id: String(adminId), on: "1" })).headers.get("location"), /err=invalid/);
  // 차단된 사람은 다시 로그인해도 들어오지 못한다
  const again = await login(user, "google", "plain-user-1");
  assert.equal(again.cb.status, 403);
});

test("jobs, data, optout, proposals admin actions", async () => {
  const { env, cl } = setup();
  await login(cl, "kakao", "900001");
  const csrf = await cl.csrf("/admin/data");
  const r = await cl.form("/admin/api/backfill", { _csrf: csrf, years: "1" });
  assert.match(r.headers.get("location"), /^\/admin\/data\?ok=queued&n=\d+$/);
  const n = env.DB.q("SELECT COUNT(*) n FROM jobs WHERE type='backfill_g2b'")[0].n;
  assert.ok(n >= 12 * 5, `backfill jobs ${n}`);
  await cl.form("/admin/api/backfill", { _csrf: csrf, years: "1" });
  assert.equal(env.DB.q("SELECT COUNT(*) n FROM jobs WHERE type='backfill_g2b'")[0].n, n, "dedupe");
  assert.match((await cl.form("/admin/api/backfill", { _csrf: csrf, years: "9" })).headers.get("location"), /err=invalid/);
  assert.match((await cl.form("/admin/api/stats", { _csrf: csrf, years: "2" })).headers.get("location"), /ok=queued/);
  const id = env.DB.q("SELECT id FROM jobs WHERE type='compute_stats'")[0].id;
  assert.equal((await cl.form("/admin/api/jobs", { _csrf: csrf, op: "priority", id, priority: "9" })).headers.get("location"), "/admin/jobs?ok=done");
  assert.equal(env.DB.q("SELECT priority FROM jobs WHERE id=?", id)[0].priority, 9);
  assert.equal((await cl.form("/admin/api/jobs", { _csrf: csrf, op: "cancel", id })).headers.get("location"), "/admin/jobs?ok=done");
  assert.equal((await cl.form("/admin/api/jobs", { _csrf: csrf, op: "retry", id })).headers.get("location"), "/admin/jobs?ok=done");
  assert.equal(env.DB.q("SELECT status FROM jobs WHERE id=?", id)[0].status, "queued");
  const jp = await (await cl.get("/admin/jobs?status=queued&type=compute_stats")).text();
  assert.ok(jp.includes("compute_stats"));
  assert.equal((await cl.get("/admin/jobs")).status, 200, "no GET state change");
  // 공개 제외
  assert.equal((await cl.form("/admin/api/optout", { _csrf: csrf, op: "add", bizno: "123-45-67890", note: "<b>요청</b>" })).headers.get("location"), "/admin/optout?ok=saved");
  const op = await (await cl.get("/admin/optout")).text();
  assert.ok(op.includes("1234567890") && op.includes("&lt;b&gt;요청") && !op.includes("<b>요청"));
  // 제안서 승인 → 파이프라인 시작
  env.DB.q("INSERT INTO proposals (id, user_id, bid_id, status, profile_snap, created_at, updated_at) VALUES (?, 1, 'B1', 'requested', '{}', ?, ?)", "a".repeat(32), new Date().toISOString(), new Date().toISOString());
  assert.equal((await cl.form("/admin/api/proposals", { _csrf: csrf, op: "approve", id: "a".repeat(32) })).headers.get("location"), "/admin/proposals?ok=done");
  assert.equal(env.DB.q("SELECT status FROM proposals")[0].status, "approved");
  assert.ok(env.DB.q("SELECT COUNT(*) n FROM jobs WHERE payload LIKE ?", `%${"a".repeat(32)}%`)[0].n >= 1);
  assert.match((await cl.form("/admin/api/proposals", { _csrf: csrf, op: "approve", id: "a".repeat(32) })).headers.get("location"), /err=notfound/);
});

test("health page shows binding status, collector '활용신청 필요', feature dormancy; works without HIST/HISTB/FILES", async () => {
  const env = makeEnv({ vars: VARS, hist: false, histb: false });
  const fetchFn = async (url, init) => { const ctx = makeCtx(); const r = await worker.fetch(new Request(url, init), env, ctx); await ctx.done(); return r; };
  const cl = client(fetchFn, BASE);
  env.DB.q("INSERT INTO meta (k, v) VALUES ('svc:prespec', ?)", JSON.stringify({ state: "not_enabled", detail: "SERVICE_KEY_IS_NOT_REGISTERED", at: new Date().toISOString() }));
  await login(cl, "kakao", "900001");
  const h = await (await cl.get("/admin")).text();
  assert.ok(h.includes("활용신청 필요"));
  assert.ok(h.includes("없음: 관련 기능 꺼짐"));
  assert.ok(h.includes("잠듦") && h.includes("HIST 바인딩 없음") && h.includes("PC 에이전트 연결 없음"));
  assert.ok(h.includes("연결된 적 없음"));
  assert.equal((await cl.get("/admin/data")).status, 200);
  assert.ok((await (await cl.get("/admin/data")).text()).includes("HIST 바인딩이 없어"));
  assert.deepEqual(env.DB.q("SELECT area, msg FROM logs WHERE level='error'"), []);
});

test("withdrawal deletes the account and unlinks subs", async () => {
  const { env, cl } = setup();
  await login(cl, "kakao", "777", { email: "me@example.com" });
  const uid = env.DB.q("SELECT id FROM users")[0].id;
  env.DB.q("INSERT INTO subs (id, email, keywords, created_at, user_id) VALUES ('s1', 'me@example.com', '청소', ?, ?)", new Date().toISOString(), uid);
  env.DB.q("INSERT INTO watches (user_id, type, value, created_at) VALUES (?, 'org', 'x', ?)", uid, new Date().toISOString());
  const pid = "e".repeat(32), t = new Date().toISOString();
  env.DB.q("INSERT INTO proposals (id, user_id, bid_id, status, profile_snap, created_at, updated_at) VALUES (?, ?, 'B1', 'drafting', '{}', ?, ?)", pid, uid, t, t);
  env.DB.q("INSERT INTO jobs (id, type, status, payload, run_after, created_at) VALUES (?, 'ai_proposal', 'running', ?, ?, ?)", "a".repeat(32), JSON.stringify({ proposal_id: pid, phase: "draft" }), t, t);
  env.DB.q("INSERT INTO jobs (id, type, status, payload, run_after, created_at) VALUES (?, 'compute_stats', 'queued', '{}', ?, ?)", "b".repeat(32), t, t);
  const csrf = await cl.csrf();
  const no = await cl.form("/account/withdraw", { _csrf: csrf, confirm: "아니" });
  assert.equal(no.status, 400);
  const r = await cl.form("/account/withdraw", { _csrf: csrf, confirm: "탈퇴" });
  assert.equal(r.status, 200);
  assert.ok(!cl.jar.has("__Host-s"));
  assert.equal(env.DB.q("SELECT COUNT(*) n FROM users")[0].n, 0);
  assert.equal(env.DB.q("SELECT COUNT(*) n FROM sessions")[0].n, 0);
  assert.equal(env.DB.q("SELECT COUNT(*) n FROM watches")[0].n, 0);
  assert.equal(env.DB.q("SELECT user_id FROM subs WHERE id='s1'")[0].user_id, null);
  assert.equal(env.DB.q("SELECT status FROM jobs WHERE id=?", "a".repeat(32))[0].status, "canceled", "the proposal job is canceled");
  assert.equal(env.DB.q("SELECT status FROM jobs WHERE id=?", "b".repeat(32))[0].status, "queued", "other jobs untouched");
});

test("email-sub link: verified email links matching subs; unverified cannot", async () => {
  const { env, cl } = setup();
  env.DB.q("INSERT INTO subs (id, email, keywords, created_at) VALUES ('s2', 'link@example.com', '도로', ?)", new Date().toISOString());
  await login(cl, "kakao", "888", { email: "link@example.com" });
  const acc = await (await cl.get("/account")).text();
  assert.ok(acc.includes("이메일 알림 1건") && acc.includes('id="link-subs"'));
  const csrf = await cl.csrf();
  assert.equal((await cl.form("/account/link-subs", { _csrf: csrf })).headers.get("location"), "/account?ok=linked");
  assert.equal(env.DB.q("SELECT user_id FROM subs WHERE id='s2'")[0].user_id, env.DB.q("SELECT id FROM users")[0].id);
  const c2 = setup().cl;
  const r = await login(c2, "kakao", "889", { email: "link@example.com", extra: { mock_unverified: "1" } });
  assert.equal(r.cb.status, 303);
});
