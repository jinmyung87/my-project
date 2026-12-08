// [WS2] src/session.js: 쿠키 서명, 세션 조회, 돌아갈 주소(next) 정리, OAuth 상태 쿠키 / google.js id_token 검사 / kakao 프로필
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeEnv } from "./db.mjs";
import * as s from "../../src/session.js";
import { validateIdClaims } from "../../src/google.js";
import { profileFromMe } from "../../src/kakao.js";

const SITE = "http://127.0.0.1:8790";
const env0 = () => makeEnv({ vars: { SESSION_SECRET: "unit-session-secret", SITE_URL: SITE } });
const cookieOf = (setCookie) => setCookie.split(";")[0];
const req = (cookie = "", path = "/") => new Request(SITE + path, { headers: cookie ? { cookie } : {} });
function addUser(env, provider = "kakao", pid = "900001") {
  return env.DB.q("INSERT INTO users (provider, provider_id, nickname, created_at) VALUES (?,?,?,?) RETURNING id", provider, pid, "닉", new Date().toISOString())[0].id;
}

test("session cookie: create -> current; flags; DB stores only the hash", async () => {
  const env = env0();
  const id = addUser(env);
  const r = await s.create(env, id);
  assert.match(r.setCookie, /^__Host-s=[0-9a-f]{32}\.[0-9a-f]{32}; Path=\/; Max-Age=2592000; HttpOnly; Secure; SameSite=Lax$/);
  const u = await s.current(req(cookieOf(r.setCookie)), env);
  assert.equal(u.id, id);
  assert.equal(u.provider, "kakao");
  assert.equal(u.provider_id, "900001");
  assert.equal(u.csrf, r.csrf);
  const sid = cookieOf(r.setCookie).split("=")[1].split(".")[0];
  assert.equal(env.DB.q("SELECT COUNT(*) n FROM sessions WHERE id_hash=?", sid)[0].n, 0, "raw sid is not stored");
  // 관리자 세션은 12시간
  assert.match((await s.create(env, id, { admin: true })).setCookie, /Max-Age=43200;/);
});

test("HMAC reject: tampered signature, other secret, malformed, agent path", async () => {
  const env = env0();
  const id = addUser(env);
  const c = cookieOf((await s.create(env, id)).setCookie);
  const [name, val] = c.split("=");
  const [sid, sig] = val.split(".");
  const flip = sig.slice(0, -1) + (sig.at(-1) === "0" ? "1" : "0");
  assert.equal(await s.current(req(`${name}=${sid}.${flip}`), env), null);
  assert.equal(await s.current(req(c), { ...env, SESSION_SECRET: "other-secret-xx" }), null);
  for (const bad of ["x", `${sid}`, `${sid}.`, `${sid}.${sig}.x`, `${sid.toUpperCase()}.${sig}`]) assert.equal(await s.current(req(`${name}=${bad}`), env), null, bad);
  assert.equal(await s.current(req(c, "/api/agent/claim"), env), null, "agent API never reads the cookie");
  assert.equal(await s.current(req(c), { ...env, SESSION_SECRET: "" }), null, "no secret -> no sessions");
  assert.ok(await s.current(req(c), env));
});

test("expired session, blocked user, destroy and destroyAll", async () => {
  const env = env0();
  const id = addUser(env);
  const c1 = cookieOf((await s.create(env, id)).setCookie);
  env.DB.q("UPDATE sessions SET expires_at=?", new Date(Date.now() - 1000).toISOString());
  assert.equal(await s.current(req(c1), env), null);
  const c2 = cookieOf((await s.create(env, id)).setCookie);
  env.DB.q("UPDATE users SET status='blocked'");
  assert.equal(await s.current(req(c2), env), null);
  env.DB.q("UPDATE users SET status='active'");
  assert.ok(await s.current(req(c2), env));
  await s.destroy(env, req(c2));
  assert.equal(await s.current(req(c2), env), null);
  const c3 = cookieOf((await s.create(env, id)).setCookie);
  await s.destroyAll(env, id);
  assert.equal(await s.current(req(c3), env), null);
});

test("a new login deletes the browser's old session (new id each time)", async () => {
  const env = env0();
  const id = addUser(env);
  const c1 = cookieOf((await s.create(env, id)).setCookie);
  const c2 = cookieOf((await s.create(env, id, { oldRaw: c1.split("=")[1] })).setCookie);
  assert.notEqual(c1, c2);
  assert.equal(await s.current(req(c1), env), null);
  assert.ok(await s.current(req(c2), env));
});

test("safeNext keeps same-site paths only", () => {
  const env = { SITE_URL: SITE };
  for (const bad of ["/\t/evil.com", "//evil.com", "/%09/evil.com", "\\evil", "/\\evil.com", "https://evil.com/x", "http://127.0.0.1:8790.evil.com/", "javascript:alert(1)",
    "/%2F/evil.com", "/%5Cevil", " /me", "/me\n", "", "/login/kakao", "/auth/kakao/callback?x", "/logout", "me", "/" + "a".repeat(600)])
    assert.equal(s.safeNext(bad, env), "/account", JSON.stringify(bad));
  assert.equal(s.safeNext("/me?tab=profile", env), "/me?tab=profile");
  assert.equal(s.safeNext("/admin/keys", env), "/admin/keys");
  assert.equal(s.safeNext("/bid/R25BK01%2F00", env), "/bid/R25BK01%2F00");
  assert.equal(s.safeNext("/x", env, "/me"), "/x");
  assert.equal(s.safeNext("//x", env, "/me"), "/me");
});

test("OAuth state cookie: provider, state, expiry, signature; next and reauth carried", async () => {
  const env = env0();
  const st = await s.makeState(env, "google", { next: "/admin/keys", reauth: true });
  assert.match(st.setCookie, /^__Host-ks=[^;]+; Path=\/; Max-Age=300; HttpOnly; Secure; SameSite=Lax$/);
  const r = req(cookieOf(st.setCookie));
  assert.deepEqual(await s.readState(env, r, "google", st.state), { ok: true, nonce: st.nonce, next: "/admin/keys", reauth: true });
  assert.equal((await s.readState(env, r, "kakao", st.state)).error, "provider_mismatch");
  assert.equal((await s.readState(env, r, "google", "f".repeat(32))).error, "state_mismatch");
  assert.equal((await s.readState(env, req(), "google", st.state)).error, "no_state");
  const v = cookieOf(st.setCookie).split("=")[1];
  const parts = v.split(".");
  parts[5] = Buffer.from("//evil.com").toString("base64url");     // next 를 바꿔 끼우면 서명이 깨진다
  assert.equal((await s.readState(env, req(`__Host-ks=${parts.join(".")}`), "google", st.state)).error, "bad_sig");
  const evil = await s.makeState(env, "kakao", { next: "//evil.com" });
  assert.equal((await s.readState(env, req(cookieOf(evil.setCookie)), "kakao", evil.state)).next, "/account");
  // 만료
  const old = Date.now;
  Date.now = () => old() + 6 * 60e3;
  try { assert.equal((await s.readState(env, r, "google", st.state)).error, "expired"); } finally { Date.now = old; }
});

test("reauthFresh is 10 minutes", () => {
  const now = Date.now();
  assert.equal(s.reauthFresh({ reauth_at: new Date(now - 9 * 60e3).toISOString() }, now), true);
  assert.equal(s.reauthFresh({ reauth_at: new Date(now - 11 * 60e3).toISOString() }, now), false);
  assert.equal(s.reauthFresh({ reauth_at: null }, now), false);
  assert.equal(s.reauthFresh({ reauth_at: new Date(now + 3600e3).toISOString() }, now), false, "future timestamps are not trusted");
});

test("google id_token claims: iss/aud/exp/nonce/sub checked; only verified email kept", () => {
  const base = { iss: "https://accounts.google.com", aud: "cid", sub: "1234567890", exp: Date.now() / 1000 + 600, nonce: "n1", email: "A@Example.com", email_verified: true, name: "홍" };
  assert.deepEqual(validateIdClaims(base, { clientId: "cid", nonce: "n1" }), { provider: "google", provider_id: "1234567890", nickname: "홍", email: "a@example.com", email_ok: 1, reauth_ok: false });
  const now = Date.now() / 1000;
  assert.equal(validateIdClaims({ ...base, auth_time: Math.floor(now) - 30 }, { clientId: "cid", nonce: "n1", reauth: true }).reauth_ok, true, "fresh auth_time");
  assert.equal(validateIdClaims({ ...base, auth_time: Math.floor(now) - 3600 }, { clientId: "cid", nonce: "n1", reauth: true }).reauth_ok, false, "old auth_time");
  assert.equal(validateIdClaims(base, { clientId: "cid", nonce: "n1", reauth: true }).reauth_ok, false, "no auth_time");
  assert.equal(validateIdClaims({ ...base, email_verified: false }, { clientId: "cid", nonce: "n1" }).email, "");
  assert.ok(validateIdClaims({ ...base, iss: "accounts.google.com" }, { clientId: "cid", nonce: "n1" }));
  for (const [bad, why] of [[{ iss: "https://evil.example" }, "iss"], [{ aud: "other" }, "aud"], [{ exp: Date.now() / 1000 - 3600 }, "exp"], [{ nonce: "n2" }, "nonce"], [{ sub: "" }, "sub"],
    [{ aud: ["cid", "other"], azp: "other" }, "azp"]])
    assert.throws(() => validateIdClaims({ ...base, ...bad }, { clientId: "cid", nonce: "n1" }), undefined, why);
  assert.throws(() => validateIdClaims(base, { clientId: "cid", nonce: "" }), undefined, "nonce is required");
});

test("kakao profile: numeric id; only verified+valid email kept", () => {
  const p = profileFromMe({ id: 900001, kakao_account: { email: "x@y.kr", is_email_verified: true, is_email_valid: true, profile: { nickname: "사장" } } });
  assert.deepEqual(p, { provider: "kakao", provider_id: "900001", nickname: "사장", email: "x@y.kr", email_ok: 1 });
  assert.equal(profileFromMe({ id: 1, kakao_account: { email: "x@y.kr", is_email_verified: false } }).email_ok, 0);
  assert.equal(profileFromMe({ id: 1, kakao_account: { email: "x@y.kr", is_email_verified: true, is_email_valid: false } }).email, "");
  assert.throws(() => profileFromMe({ id: "abc" }));
});
