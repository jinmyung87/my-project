// [WS0] src/http.js: 목 안전장치, 본문 한도, CSRF, 쿠키, 관리자 판정
import { test } from "node:test";
import assert from "node:assert/strict";
import { assertSafeEnv, mockVars, mockAllowed, bodyCap, csrfOk, csrfExempt, csrfToken, csrfField, parseCookies, serializeCookie, isAdmin, loginProviders, cspFor, readCapped } from "../../src/http.js";

test("assertSafeEnv: any *_MOCK on + non-local SITE_URL -> blocked", () => {
  assert.equal(assertSafeEnv({ SITE_URL: "https://ai-bidscan.com", G2B_MOCK: "0", EMAIL_MOCK: "0" }), null, "production vars (MOCK=0) are fine");
  assert.match(assertSafeEnv({ SITE_URL: "https://ai-bidscan.com", KAKAO_MOCK: "1" }), /KAKAO_MOCK/);
  assert.match(assertSafeEnv({ SITE_URL: "https://ai-bidscan.com", AI_MOCK: "true" }), /AI_MOCK/);
  assert.match(assertSafeEnv({ G2B_MOCK: "1" }), /G2B_MOCK/, "missing SITE_URL counts as not local");
  assert.match(assertSafeEnv({ SITE_URL: "http://127.0.0.1.evil.com", G2B_MOCK: "1" }), /G2B_MOCK/);
  assert.equal(assertSafeEnv({ SITE_URL: "http://127.0.0.1:8790", G2B_MOCK: "1", KAKAO_MOCK: "1" }), null);
  assert.equal(assertSafeEnv({ SITE_URL: "http://localhost:8788", GOOGLE_MOCK: "1" }), null);
  assert.deepEqual(mockVars({ A_MOCK: "1", B_MOCK: "0", C_MOCK: "", D: "1" }), ["A_MOCK"]);
});

test("mockAllowed: needs the flag, a local SITE_URL and a local request host", () => {
  const env = { SITE_URL: "http://127.0.0.1:8790", KAKAO_MOCK: "1" };
  assert.equal(mockAllowed(env, new URL("http://127.0.0.1:8790/__mock/kakao"), "KAKAO_MOCK"), true);
  assert.equal(mockAllowed(env, new URL("https://ai-bidscan.com/__mock/kakao"), "KAKAO_MOCK"), false);
  assert.equal(mockAllowed(env, new URL("http://127.0.0.1:8790/__mock/google"), "GOOGLE_MOCK"), false);
  assert.equal(mockAllowed({ ...env, SITE_URL: "https://ai-bidscan.com" }, new URL("http://127.0.0.1/"), "KAKAO_MOCK"), false);
});

test("bodyCap per path", () => {
  assert.deepEqual(bodyCap("/api/subscribe"), { max: 4096, stream: false });
  assert.equal(bodyCap("/api/payapp/feedback").max, 16384);
  assert.equal(bodyCap("/api/agent/rows").max, 2 * 1024 * 1024);
  assert.equal(bodyCap("/api/agent/files", "PUT").stream, true);
  assert.equal(bodyCap("/admin/api/settings").max, 16 * 1024);
  assert.equal(bodyCap("/admin/api/prompts").max, 256 * 1024);
  assert.equal(bodyCap("/api/me/profile").max, 64 * 1024);
  assert.equal(bodyCap("/api/proposal").max, 64 * 1024);
  assert.equal(bodyCap("/api/proposal/abc/ack").max, 64 * 1024);
  assert.deepEqual(bodyCap("/api/proposal/abc/upload"), { max: 25 * 1024 * 1024, stream: true });
  assert.equal(bodyCap("/logout").max, 4096);
});

test("readCapped stops at the cap", async () => {
  assert.equal((await readCapped(new Request("http://x/", { method: "POST", body: "a".repeat(10) }), 10)).byteLength, 10);
  assert.equal(await readCapped(new Request("http://x/", { method: "POST", body: "a".repeat(11) }), 10), null);
});

test("CSRF: required on every cookie-session state change, header or form field", () => {
  const user = { id: 1, csrf: "tok123" };
  const enc = (s) => new TextEncoder().encode(s);
  const req = (headers = {}) => new Request("http://127.0.0.1/api/me/x", { method: "POST", headers });
  assert.equal(csrfOk(req(), { USER: null }, "/api/me/x", null), true, "no session -> not checked");
  assert.equal(csrfOk(req(), { USER: user }, "/api/me/x", null), false, "missing token -> refused even without Origin");
  assert.equal(csrfOk(req({ "x-csrf": "nope" }), { USER: user }, "/api/me/x", null), false);
  assert.equal(csrfOk(req({ "x-csrf": "tok123" }), { USER: user }, "/api/me/x", null), true);
  const f = req({ "content-type": "application/x-www-form-urlencoded" });
  assert.equal(csrfOk(f, { USER: user }, "/logout", enc("_csrf=tok123&a=1")), true);
  assert.equal(csrfOk(f, { USER: user }, "/logout", enc("_csrf=bad")), false);
  const mp = req({ "content-type": "multipart/form-data; boundary=X" });
  assert.equal(csrfToken(mp, enc('--X\r\nContent-Disposition: form-data; name="_csrf"\r\n\r\ntok123\r\n--X--\r\n')), "tok123");
  assert.equal(csrfOk(req(), { USER: { id: 1, csrf: "" } }, "/api/me/x", null), false, "a session without a token never passes");
  for (const p of ["/api/payapp/feedback", "/api/agent/rows", "/confirm/abc", "/unsubscribe/abc", "/pause/a", "/resume/a", "/api/sub/abc", "/api/subscribe", "/api/order", "/api/e", "/__mock/pay"]) assert.equal(csrfExempt(p), true, p);
  for (const p of ["/logout", "/api/me/profile", "/admin/api/settings", "/api/proposal", "/api/subscribe2", "/api/agentx"]) assert.equal(csrfExempt(p), false, p);
  assert.equal(csrfField({ USER: { csrf: 'a"b' } }), '<input type="hidden" name="_csrf" value="a&quot;b">');
  assert.equal(csrfField({}), "");
});

test("cookies", () => {
  const r = new Request("http://x/", { headers: { cookie: "a=1; __Host-s=abc%20d; a=2; bad" } });
  assert.deepEqual(parseCookies(r), { a: "1", "__Host-s": "abc d" });
  assert.equal(serializeCookie("__Host-s", "v", { maxAge: 60, path: "/x", secure: false }), "__Host-s=v; Path=/; Max-Age=60; HttpOnly; Secure; SameSite=Lax");
  assert.equal(serializeCookie("x", "", { maxAge: 0, secure: false, httpOnly: false, sameSite: "Strict" }), "x=; Path=/; Max-Age=0; SameSite=Strict");
});

test("isAdmin: kakao ids and google subs are separate lists, rechecked from env", () => {
  const env = { ADMIN_KAKAO_IDS: " 900001, 42 ", ADMIN_GOOGLE_SUBS: "1234567890" };
  assert.equal(isAdmin(env, { provider: "kakao", provider_id: "900001" }), true);
  assert.equal(isAdmin(env, { provider: "kakao", provider_id: 42 }), true);
  assert.equal(isAdmin(env, { provider: "google", provider_id: "900001" }), false, "kakao id is not a google sub");
  assert.equal(isAdmin(env, { provider: "google", provider_id: "1234567890" }), true);
  assert.equal(isAdmin(env, { provider: "kakao", provider_id: "1234567890" }), false);
  assert.equal(isAdmin(env, { provider: "kakao", provider_id: "900001", status: "blocked" }), false);
  assert.equal(isAdmin({}, { provider: "kakao", provider_id: "900001" }), false);
  assert.equal(isAdmin(env, { provider: "kakao", provider_id: "" }), false);
  assert.equal(isAdmin(env, null), false);
});

test("loginProviders: only providers with a key or a mock", () => {
  assert.deepEqual(loginProviders({}), []);
  assert.deepEqual(loginProviders({ KAKAO_REST_KEY: "k" }), ["kakao"]);
  assert.deepEqual(loginProviders({ KAKAO_MOCK: "1", GOOGLE_MOCK: "1" }), ["kakao", "google"]);
  assert.deepEqual(loginProviders({ GOOGLE_CLIENT_ID: "g", KAKAO_MOCK: "0" }), ["google"]);
});

test("CSP: private pages script-src 'self' only; public pages add only the Cloudflare analytics beacon", () => {
  const env = { SITE_URL: "https://ai-bidscan.com" };
  const priv = cspFor(env, new Response("", { headers: { "cache-control": "no-store, private" } }));
  assert.match(priv, /script-src 'self';/);
  assert.match(priv, /connect-src 'self';/);
  const pub = cspFor(env, new Response(""));
  const s = /script-src [^;]*/.exec(pub)[0];
  assert.equal(s, "script-src 'self' https://static.cloudflareinsights.com");
  assert.match(pub, /connect-src 'self' https:\/\/cloudflareinsights\.com;/);
  for (const c of [priv, pub]) assert.doesNotMatch(/script-src [^;]*/.exec(c)[0], /unsafe-inline|unsafe-eval|\*/);
});
