// [WS2] ADMIN_ACCESS_REQUIRED: 이메일 헤더가 아니라 Cf-Access-Jwt-Assertion 서명을 확인한다
import { test } from "node:test";
import assert from "node:assert/strict";
import { verifyAccess, resetAccessCache, teamOrigin } from "../../src/access.js";

const enc = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
async function keypair(kid) {
  const kp = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
  const jwk = await crypto.subtle.exportKey("jwk", kp.publicKey);
  return { kp, jwk: { ...jwk, kid } };
}
async function sign(kp, kid, claims) {
  const h = enc({ alg: "RS256", kid, typ: "JWT" }), p = enc(claims);
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", kp.privateKey, new TextEncoder().encode(`${h}.${p}`));
  return `${h}.${p}.${Buffer.from(sig).toString("base64url")}`;
}
const req = (h = {}) => new Request("https://ai-bidscan.com/admin", { headers: h });

test("Access JWT: valid signature/aud/exp passes; header-only, wrong aud, expired, wrong key, missing config fail", async () => {
  resetAccessCache();
  const { kp, jwk } = await keypair("k1");
  const other = await keypair("k1");
  const env = { ACCESS_TEAM_DOMAIN: "myteam", ACCESS_AUD: "aud-123" };
  let fetched = 0;
  const fetchImpl = async (url) => { fetched++; assert.equal(url, "https://myteam.cloudflareaccess.com/cdn-cgi/access/certs"); return new Response(JSON.stringify({ keys: [jwk] })); };
  const now = Date.now(), s = Math.floor(now / 1000);
  const base = { aud: ["aud-123"], exp: s + 600, iat: s, iss: "https://myteam.cloudflareaccess.com", email: "Owner@Example.com" };
  const good = await sign(kp, "k1", base);
  const ok = await verifyAccess(env, req({ "cf-access-jwt-assertion": good }), { fetchImpl, now });
  assert.deepEqual(ok, { ok: true, email: "owner@example.com" });
  assert.equal((await verifyAccess(env, req({ "cf-access-authenticated-user-email": "x@y" }), { fetchImpl, now })).ok, false, "email header alone is not enough");
  assert.equal((await verifyAccess(env, req({ "cf-access-jwt-assertion": await sign(kp, "k1", { ...base, aud: "other" }) }), { fetchImpl, now })).error, "aud 불일치");
  assert.equal((await verifyAccess(env, req({ "cf-access-jwt-assertion": await sign(kp, "k1", { ...base, exp: s - 5 }) }), { fetchImpl, now })).error, "만료");
  assert.equal((await verifyAccess(env, req({ "cf-access-jwt-assertion": await sign(other.kp, "k1", base) }), { fetchImpl, now })).error, "서명 불일치");
  const forged = good.split("."); forged[1] = enc({ ...base, email: "evil@x" });
  assert.equal((await verifyAccess(env, req({ "cf-access-jwt-assertion": forged.join(".") }), { fetchImpl, now })).error, "서명 불일치");
  assert.equal((await verifyAccess({ ...env, ACCESS_EMAILS: "boss@example.com" }, req({ "cf-access-jwt-assertion": good }), { fetchImpl, now })).ok, false, "allow list");
  assert.equal((await verifyAccess({ ACCESS_AUD: "aud-123" }, req({ "cf-access-jwt-assertion": good }), { fetchImpl, now })).ok, false, "missing team -> closed");
  assert.ok(fetched <= 3, "certs are cached");
  assert.equal(teamOrigin("https://MyTeam.cloudflareaccess.com/"), "https://myteam.cloudflareaccess.com");
});
