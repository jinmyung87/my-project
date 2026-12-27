// [WS2] 로그인·관리 페이지 E2E (카카오와 구글 목). wrangler dev --test-scheduled 가 .dev.vars(.dev.vars.example) 값으로 떠 있어야 한다.
//   BASE     서버 주소 (기본 http://127.0.0.1:8788)
//   PERSIST  wrangler dev 의 --persist-to 경로
// 서버 환경 변수를 바꿔야 하는 두 검사(관리자 번호를 빼면 바로 404, 운영 주소 + 목 → 500)는 같은 Worker 코드를 Node 에서 직접 돌려 확인한다.
import { execSync } from "node:child_process";
import { client, login } from "./unit/flow.mjs";

const BASE = process.env.BASE || "http://127.0.0.1:8788";
const PERSIST = process.env.PERSIST ? ` --persist-to "${process.env.PERSIST}"` : "";
let passed = 0;
const ok = (c, m) => { if (!c) { console.error("FAIL:", m); if (!process.env.KEEP) process.exit(1); process.exitCode = 1; return; } passed++; console.log("ok -", m); };
const sqlOnce = (q) => JSON.parse(execSync(`node node_modules/wrangler/bin/wrangler.js d1 execute bid-alert --local --json${PERSIST} --command "${q.replace(/"/g, '\\"')}"`, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 90000 }))[0].results;
const sql = (q) => { for (let i = 0; ; i++) { try { return sqlOnce(q); } catch (e) { if (i >= 2) throw e; execSync("node -e \"setTimeout(()=>{},3000)\""); } } };
const browser = () => client((u, i) => fetch(u, i), BASE);
const inlineJs = (t) => [...t.matchAll(/<script\b([^>]*)>/g)].filter((m) => !/type="application\/ld\+json"/.test(m[1]) && !/\bsrc="\/(app|admin)\.js"/.test(m[1])).length + (t.match(/<[^>]+\son[a-z]+\s*=/g) || []).length;
const strictCsp = (res) => { const c = res.headers.get("content-security-policy") || ""; return c.includes("default-src 'none'") && /script-src 'self'( https:\/\/static\.cloudflareinsights\.com)?;/.test(c) && c.includes("frame-ancestors 'none'"); };
const ADMIN_K = "900001", ADMIN_G = "mock-google-900001";

sql("DELETE FROM sessions; DELETE FROM users; DELETE FROM settings; DELETE FROM settings_secrets; DELETE FROM audit; DELETE FROM rl; DELETE FROM prompt_history; DELETE FROM subs WHERE id LIKE 'e2eauth%';");

// 1) 로그인 화면: 두 수단 모두
const guest = browser();
const lp = await guest.get("/login?next=/admin");
const lpt = await lp.text();
ok(lp.status === 200 && lpt.includes('id="login-kakao"') && lpt.includes('id="login-google"') && lpt.includes("next=%2Fadmin") && strictCsp(lp) && inlineJs(lpt) === 0, "/login lists Kakao and Google; strict CSP; no inline script");
ok((await guest.get("/admin")).status === 303 && (await guest.get("/admin/keys")).headers.get("location") === "/admin/login?next=%2Fadmin%2Fkeys" && (await guest.get("/admin.js")).status === 404, "guest: /admin pages -> /admin/login, /admin.js 404");
const ga = await guest.get("/account");
ok(ga.status === 303 && ga.headers.get("location") === "/login?next=%2Faccount", "guest: /account -> /login?next=");

// 2) 카카오 관리자 로그인
const adm = browser();
const r1 = await login(adm, "kakao", ADMIN_K, { next: "/admin", email: "owner@example.com" });
const ks = r1.start.headers.getSetCookie().find((c) => c.startsWith("__Host-ks="));
ok(r1.start.status === 302 && /HttpOnly/.test(ks) && /Secure/.test(ks) && /SameSite=Lax/.test(ks) && /Max-Age=300/.test(ks), "login start: __Host-ks state cookie (5 min, HttpOnly, Secure, Lax)");
const au = new URL(r1.start.headers.get("location"));
ok(au.pathname === "/__mock/kakao/authorize" && /^[0-9a-f]{32}$/.test(au.searchParams.get("state")) && /^[0-9a-f]{32}$/.test(au.searchParams.get("nonce")) && au.searchParams.get("scope") === "profile_nickname,account_email", "authorize URL carries 32-hex state and nonce, kakao scope");
const cbSet = r1.cb.headers.getSetCookie();
ok(r1.cb.status === 303 && r1.cb.headers.get("location") === "/admin", "callback -> 303 to next");
ok(cbSet.some((c) => /^__Host-ks=; Path=\/; Max-Age=0/.test(c)), "__Host-ks deleted after the callback");
const sc = cbSet.find((c) => c.startsWith("__Host-s=")) || "";
ok(/^__Host-s=[0-9a-f]{32}\.[0-9a-f]{32}; Path=\/; Max-Age=43200; HttpOnly; Secure; SameSite=Lax$/.test(sc), "session cookie flags (admin 12 h, HttpOnly, Secure, Lax, __Host-)");
const acc = await adm.get("/account");
const acct = await acc.text();
ok(acc.status === 200 && acct.includes(`<code id="provider-id">${ADMIN_K}</code>`) && acct.includes("카카오 회원번호") && acct.includes("관리자 계정입니다"), "Kakao id shown on the account page");
ok(acc.headers.get("cache-control") === "no-store, private, no-transform" && strictCsp(acc) && inlineJs(acct) === 0 && !acct.includes("adsbygoogle"), "logged-in page: no-store private, strict CSP, no ads, no inline script");
ok(acct.includes('href="/admin"') && /data-csrf="[0-9a-f]{32}"/.test(acct), "header shows 관리 link; body carries data-csrf");
for (const p of ["/admin", "/admin/settings", "/admin/keys", "/admin/prompts", "/admin/prompts/system.md", "/admin/data", "/admin/jobs", "/admin/users", "/admin/proposals", "/admin/optout"]) {
  const r = await adm.get(p);
  const t = await r.text();
  ok(r.status === 200 && strictCsp(r) && inlineJs(t) === 0 && t.includes('src="/admin.js"') && r.headers.get("cache-control") === "no-store, private, no-transform", `admin page ${p}: 200, strict CSP, only /admin.js`);
}
const ajs = await adm.get("/admin.js");
ok(ajs.status === 200 && /javascript/.test(ajs.headers.get("content-type")) && !(await ajs.text()).includes("innerHTML"), "/admin.js served to the admin, no innerHTML");

// 3) 로그인할 때마다 새 세션 id, 예전 쿠키는 무효
const oldS = adm.jar.get("__Host-s");
await login(adm, "kakao", ADMIN_K);
ok(adm.jar.get("__Host-s") !== oldS, "a new session id at each login");
const stale = await fetch(BASE + "/account", { redirect: "manual", headers: { cookie: `__Host-s=${oldS}` } });
ok(stale.status === 303, "the previous session cookie no longer works");
ok(sql("SELECT COUNT(*) AS n FROM sessions")[0].n === 1, "only one session row for this browser");

// 4) CSRF: 로그인 상태의 POST 는 토큰 필수 (Origin 이 없어도)
const noTok = await fetch(BASE + "/logout", { method: "POST", redirect: "manual", headers: { cookie: adm.cookie() } });
ok(noTok.status === 403, "POST without x-csrf -> 403 even with no Origin");
const badTok = await fetch(BASE + "/admin/api/jobs", { method: "POST", redirect: "manual", headers: { cookie: adm.cookie(), "x-csrf": "0".repeat(32), "content-type": "application/x-www-form-urlencoded" }, body: "op=cancel&id=" + "a".repeat(32) });
ok(badTok.status === 403, "POST with a wrong token -> 403");
const evil = await fetch(BASE + "/logout", { method: "POST", redirect: "manual", headers: { cookie: adm.cookie(), origin: "https://evil.example", "x-csrf": await adm.csrf() } });
ok(evil.status === 403, "cross-site Origin still refused");

// 5) 재인증이 있어야 키·설정·프롬프트를 저장한다
let csrf = await adm.csrf("/admin/keys");
const kpage = await (await adm.get("/admin/keys")).text();
ok(kpage.includes('id="reauth"') && kpage.includes("/login/kakao?reauth=1&amp;next=%2Fadmin%2Fkeys"), "keys page asks for re-auth first");
const SECRET = "sk-ant-api03-E2Esecretbody-Wq9z";
const s1 = await adm.form("/admin/api/secrets", { _csrf: csrf, op: "set", name: "ANTHROPIC_API_KEY", value: SECRET, agent_readable: "1" });
ok(s1.status === 303 && /^\/login\/kakao\?next=%2Fadmin%2Fkeys&reauth=1$/.test(s1.headers.get("location")) && sql("SELECT COUNT(*) AS n FROM settings_secrets")[0].n === 0, "secret save without re-auth -> sent to re-login, nothing stored");
const re = await login(adm, "kakao", ADMIN_K, { reauth: true, next: "/admin/keys" });
ok(re.authUrl.searchParams.get("prompt") === "login" && re.cb.headers.get("location") === "/admin/keys", "re-auth uses prompt=login and returns to the page");
ok(sql(`SELECT reauth_at FROM users WHERE provider='kakao' AND provider_id='${ADMIN_K}'`)[0].reauth_at, "users.reauth_at set by the re-auth login");
csrf = await adm.csrf("/admin/keys");
const s2 = await adm.form("/admin/api/secrets", { _csrf: csrf, op: "set", name: "ANTHROPIC_API_KEY", value: SECRET, agent_readable: "1" });
ok(s2.headers.get("location") === "/admin/keys?ok=saved", "secret saved after re-auth");
const kp2 = await (await adm.get("/admin/keys")).text();
ok(kp2.includes("…Wq9z") && !kp2.includes("E2Esecretbody") && !kp2.includes(SECRET), "keys page shows only last4");
const row = sql("SELECT ct, last4, agent_readable FROM settings_secrets WHERE name='ANTHROPIC_API_KEY'")[0];
ok(row.last4 === "Wq9z" && row.agent_readable === 1 && !row.ct.includes("E2E"), "stored encrypted (ciphertext + last4 only)");
ok(!JSON.stringify(sql("SELECT * FROM audit")).includes("E2Esecret") && !JSON.stringify(sql("SELECT subject, html FROM outbox ORDER BY created_at DESC LIMIT 5")).includes("E2Esecret"), "audit log and owner mail never contain the value");
ok(sql("SELECT COUNT(*) AS n FROM audit WHERE action='secret_set'")[0].n === 1, "secret change audited");

// 6) 설정: 엔진·CLI 인증 (구독 안내는 보여 주되 막지 않는다)
csrf = await adm.csrf("/admin/settings");
const sp = await (await adm.get("/admin/settings")).text();
ok(sp.includes('value="api"') && sp.includes('value="cli"') && sp.includes('value="api_key"') && sp.includes('value="subscription"') && sp.includes("Free, Pro, Max") && sp.includes("결정은 사장님이 합니다"), "settings: engine api|cli, cli auth api_key|subscription, factual legal notice");
const set = await adm.form("/admin/api/settings", { _csrf: csrf, ai_enabled: "1", ai_engine: "cli", ai_cli_auth: "subscription", ai_model: "claude-opus-5-5", ai_monthly_budget_usd: "100", ai_step_budget_usd: "15", ai_user_monthly_limit: "3",
  backfill_years: "3", feat_eligibility: "1", feat_proposals: "1", quota_scsbid: "1000", quota_ops: "scsbid_OpengCompt=500\nbid_BidPublicInfoServc=1000", agency_sources: "lh" });
ok(set.headers.get("location") === "/admin/settings?ok=saved", "settings saved after re-auth");
const sv = Object.fromEntries(sql("SELECT k, v FROM settings").map((r) => [r.k, r.v]));
ok(sv.ai_engine === "cli" && sv.ai_cli_auth === "subscription" && sv.quota_scsbid_OpengCompt === "500" && sv.agency_sources === "lh" && sv.feat_stats === "0", "subscription choice stored (not blocked); per-op quota; toggles");
const bad = await adm.form("/admin/api/settings", { _csrf: csrf, ai_engine: "cli", ai_model: "opus" });
ok(/err=invalid/.test(bad.headers.get("location")) && (sql("SELECT v FROM settings WHERE k='ai_model'")[0]?.v ?? "claude-opus-5-5") === "claude-opus-5-5", "model alias refused (full ids only)");

// 7) 프롬프트: 수정본 저장·되돌리기 (기본 파일이 없어도)
csrf = await adm.csrf("/admin/prompts/01_analyze.md");
const pr = await adm.form("/admin/api/prompts", { _csrf: csrf, op: "set", name: "01_analyze.md", body: "# 분석\n제안요청서를 읽는다\n" });
ok(pr.headers.get("location") === "/admin/prompts/01_analyze.md?ok=saved" && sql("SELECT COUNT(*) AS n FROM settings WHERE k='prompt_01_analyze'")[0].n === 1, "prompt override saved without a default file present");
const rv = await adm.form("/admin/api/prompts", { _csrf: csrf, op: "revert", name: "01_analyze.md" });
ok(rv.headers.get("location") === "/admin/prompts/01_analyze.md?ok=reverted" && sql("SELECT COUNT(*) AS n FROM settings WHERE k='prompt_01_analyze'")[0].n === 0, "prompt revert");

// 8) 일반 사용자: 관리 404, 자기 계정만
sql("DELETE FROM rl");   // 로그인 요청 한도(IP 당 10분 30번)를 검사 중간에 비운다
const usr = browser();
await login(usr, "kakao", "12345", { extra: { mock_nick: "<img src=x onerror=alert(1)>" } });
ok((await usr.get("/admin")).status === 404 && (await usr.get("/admin/settings")).status === 404, "non-admin Kakao user: /admin* 404");
const usrCsrf = await usr.csrf();
ok((await usr.form("/admin/api/settings", { _csrf: usrCsrf, ai_enabled: "1" })).status === 404, "non-admin POST to /admin/api -> 404");
const usrSet = usr.jar.size && (await usr.get("/account"));
const ut = await usrSet.text();
ok(ut.includes("&lt;img src=x onerror=alert(1)&gt;") && !ut.includes("<img src=x") && inlineJs(ut) === 0, "nickname is escaped on /account");
const up = await (await adm.get("/admin/users")).text();
ok(up.includes("&lt;img src=x") && !up.includes("<img src=x") && inlineJs(up) === 0, "nickname is escaped on /admin/users");
ok(!(usrSet.headers.getSetCookie?.() || []).length, "no cookie churn on normal page views");

// 9) 구글 로그인 (OIDC 목): 관리자·일반·잘못된 토큰
const gad = browser();
const g1 = await login(gad, "google", ADMIN_G, { email: "boss@gmail.example" });
const gau = g1.authUrl;
ok(gau.pathname === "/__mock/google/authorize" && gau.searchParams.get("scope") === "openid email profile" && gau.searchParams.get("response_type") === "code" && /\/auth\/google\/callback$/.test(gau.searchParams.get("redirect_uri")), "google authorize: openid email profile, /auth/google/callback");
ok(g1.cb.status === 303 && (await gad.get("/admin")).status === 200, "Google admin (ADMIN_GOOGLE_SUBS) opens /admin");
const gacc = await (await gad.get("/account")).text();
ok(gacc.includes(ADMIN_G) && gacc.includes("구글") && gacc.includes("boss@gmail.example"), "Google account page shows sub and verified email");
const gu = browser();
await login(gu, "google", ADMIN_K);
ok((await gu.get("/admin")).status === 404, "Google user whose sub equals a Kakao admin id is not admin");
const gre = await login(gad, "google", ADMIN_G, { reauth: true, next: "/admin/keys" });
ok(gre.authUrl.searchParams.get("prompt") === "select_account consent" && gre.cb.status === 303 && sql(`SELECT reauth_at FROM users WHERE provider='google' AND provider_id='${ADMIN_G}'`)[0].reauth_at, "Google re-login: valid prompt, fresh auth_time sets reauth_at");
const gbad = await login(browser(), "google", "g-prompt-1", { extra: { prompt: "login" } });
ok(gbad.az && gbad.az.status === 400, "Google mock rejects prompt=login like Google does");
for (const b of ["iss", "aud", "exp", "nonce"]) {
  const x = browser();
  const r = await login(x, "google", "g-bad-1", { extra: { mock_bad: b } });
  ok(r.cb.status === 502 && !x.jar.has("__Host-s"), `google id_token with bad ${b} refused`);
}
ok(sql("SELECT COUNT(*) AS n FROM users WHERE provider='google'")[0].n === 2 && sql("SELECT COUNT(*) AS n FROM users WHERE provider_id='g-bad-1'")[0].n === 0, "users keyed by (provider, provider_id)");

// 10) 상태 불일치 / 다른 창
sql("DELETE FROM rl");
const sm = browser();
const st = await sm.get("/login/kakao");
const az = new URL(st.headers.get("location"));
az.searchParams.set("mock_id", "55");
const cbu = new URL((await sm.req(az.toString())).headers.get("location"));
cbu.searchParams.set("state", "f".repeat(32));
const mis = await sm.req(cbu.toString());
ok(mis.status === 400 && mis.headers.getSetCookie().some((c) => /^__Host-ks=; .*Max-Age=0/.test(c)) && !sm.jar.has("__Host-s"), "state mismatch -> 400, state cookie deleted, no session");
const replay = browser();
const rr = await login(replay, "kakao", "56");
const again = await replay.req(rr.az.headers.get("location"));
ok(rr.cb.status === 303 && again.status === 400, "state cookie is single use (replayed callback refused)");
for (const n of ["//evil.com", "/\t/evil.com", "/%09/evil.com", "\\evil", "https://evil.com/"]) {
  const r = await login(browser(), "kakao", "57", { next: n });
  ok(r.cb.headers.get("location") === "/account", `next ${JSON.stringify(n)} -> /account`);
}

// 11) 이메일 알림 연결
sql(`INSERT INTO subs (id, email, keywords, created_at) VALUES ('e2eauth1', 'link@example.com', '청소', '${new Date().toISOString()}')`);
const lk = browser();
await login(lk, "kakao", "6001", { email: "link@example.com" });
const lkp = await (await lk.get("/account")).text();
ok(lkp.includes("이메일 알림 1건") && lkp.includes('id="link-subs"'), "account offers to link the email subscription with the same verified email");
const lres = await lk.form("/account/link-subs", { _csrf: await lk.csrf() });
const uid = sql("SELECT id FROM users WHERE provider_id='6001'")[0].id;
ok(lres.headers.get("location") === "/account?ok=linked" && sql("SELECT user_id FROM subs WHERE id='e2eauth1'")[0].user_id === uid, "email-sub linked to the account");
const nv = browser();
await login(nv, "kakao", "6002", { email: "link@example.com", extra: { mock_unverified: "1" } });
const nvr = await nv.form("/account/link-subs", { _csrf: await nv.csrf() });
ok(nvr.headers.get("location") === "/account?ok=nolink", "unverified email cannot link subscriptions");

// 12) 로그아웃
const lo = await usr.req("/logout", { method: "POST", headers: { "x-csrf": usrCsrf } });
ok(lo.status === 303 && lo.headers.get("location") === "/" && lo.headers.getSetCookie().some((c) => /^__Host-s=; .*Max-Age=0/.test(c)), "logout clears the cookie and goes home");
ok((await usr.get("/account")).status === 303, "after logout the account page needs login again");

// 13) 탈퇴
const wd = browser();
await login(wd, "kakao", "7001", { email: "bye@example.com" });
const wuid = sql("SELECT id FROM users WHERE provider_id='7001'")[0].id;
sql(`INSERT INTO subs (id, email, keywords, created_at, user_id) VALUES ('e2eauth2', 'bye@example.com', '도로', '${new Date().toISOString()}', ${wuid})`);
const wcsrf = await wd.csrf();
ok((await wd.form("/account/withdraw", { _csrf: wcsrf, confirm: "네" })).status === 400, "withdrawal needs the confirm word");
const w = await wd.form("/account/withdraw", { _csrf: wcsrf, confirm: "탈퇴" });
ok(w.status === 200 && !wd.jar.has("__Host-s"), "withdrawal done, cookie cleared");
ok(sql(`SELECT COUNT(*) AS n FROM users WHERE id=${wuid}`)[0].n === 0 && sql(`SELECT COUNT(*) AS n FROM sessions WHERE user_id=${wuid}`)[0].n === 0 && sql("SELECT user_id FROM subs WHERE id='e2eauth2'")[0].user_id === null, "withdrawal deletes user + sessions and unlinks subs");

// 14) 환경 변수를 바꿔야 하는 검사: 같은 Worker 코드를 Node 에서 직접 (node:sqlite)
const { default: worker } = await import("../src/index.js");
const { makeEnv, makeCtx } = await import("./unit/db.mjs");
const VARS = { SITE_URL: "http://127.0.0.1:8790", KAKAO_MOCK: "1", GOOGLE_MOCK: "1", SESSION_SECRET: "e2e-inproc-secret", ADMIN_KAKAO_IDS: ADMIN_K, ADMIN_GOOGLE_SUBS: ADMIN_G };
const env = makeEnv({ vars: VARS });
const local = client(async (u, i) => { const ctx = makeCtx(); const r = await worker.fetch(new Request(u, i), env, ctx); await ctx.done(); return r; }, "http://127.0.0.1:8790");
await login(local, "kakao", ADMIN_K);
const before = (await local.get("/admin")).status;
env.ADMIN_KAKAO_IDS = "111";
ok(before === 200 && (await local.get("/admin")).status === 404, "removing the id from ADMIN_KAKAO_IDS -> /admin 404 on the next request (in-process)");
const prod = makeEnv({ vars: { ...VARS, SITE_URL: "https://ai-bidscan.com" } });
const pr500 = await worker.fetch(new Request("https://ai-bidscan.com/login/kakao"), prod, makeCtx());
const pr500b = await worker.fetch(new Request("http://127.0.0.1:8790/__mock/kakao/authorize?state=x&redirect_uri=http://127.0.0.1:8790/auth/kakao/callback&mock_id=1"), prod, makeCtx());
ok(pr500.status === 500 && pr500b.status === 500, "production-like SITE_URL + KAKAO_MOCK=1 -> 500 (in-process)");

console.log(`\nAUTH E2E PASSED (${passed} checks)`);
