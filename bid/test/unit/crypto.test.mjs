// [WS2] src/crypto.js: AES-GCM 비밀값 저장 (AAD = name|kv), 끝 4자리, 키 바꾸기, 에이전트용 목록
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeEnv } from "./db.mjs";
import * as c from "../../src/crypto.js";

const KEY = "dGVzdC1rZXktMzItYnl0ZXMtZm9yLWRldi1vbmx5ISE=";   // base64 32바이트
const env0 = () => makeEnv({ vars: { APP_ENC_KEY: KEY } });

test("encrypt/decrypt roundtrip; ciphertext differs each time", async () => {
  const env = env0();
  const a = await c.encryptSecret(env, "ANTHROPIC_API_KEY", "sk-ant-secret-value-1234");
  const b = await c.encryptSecret(env, "ANTHROPIC_API_KEY", "sk-ant-secret-value-1234");
  assert.notEqual(a.ct, b.ct);
  assert.notEqual(a.iv, b.iv);
  assert.equal(a.kv, 1);
  assert.equal(a.last4, "1234");
  assert.equal(await c.decryptSecret(env, { name: "ANTHROPIC_API_KEY", ...a }), "sk-ant-secret-value-1234");
  assert.ok(!a.ct.includes("secret"));
});

test("wrong AAD (other name) fails", async () => {
  const env = env0();
  const a = await c.encryptSecret(env, "BIZINFO_KEY", "abcdefghijkl");
  await assert.rejects(c.decryptSecret(env, { name: "LH_SERVICE_KEY", ...a }));
});

test("kv is part of the AAD (swapping the version fails)", async () => {
  const env = makeEnv({ vars: { APP_ENC_KEY: KEY, APP_ENC_KEY_OLD: KEY, APP_ENC_KEY_VERSION: "2" } });
  const a = await c.encryptSecret(env, "BIZINFO_KEY", "abcdefghijkl");     // kv 2
  assert.equal(a.kv, 2);
  // 같은 키 재료라도 kv 를 1 로 바꿔 끼우면 AAD 가 달라져 풀리지 않는다
  await assert.rejects(c.decryptSecret(env, { name: "BIZINFO_KEY", ...a, kv: 1 }));
  assert.equal(await c.decryptSecret(env, { name: "BIZINFO_KEY", ...a }), "abcdefghijkl");
});

test("wrong key fails; missing key -> putSecret throws, getSecret null", async () => {
  const env = env0();
  await c.putSecret(env, "BIZINFO_KEY", "value-xyz-9876");
  const other = { ...env, APP_ENC_KEY: "another-key" };
  assert.equal(await c.getSecret(other, "BIZINFO_KEY"), null);
  const nokey = makeEnv();
  await assert.rejects(c.putSecret(nokey, "BIZINFO_KEY", "v"));
  assert.equal(await c.getSecret(nokey, "BIZINFO_KEY"), null);
});

test("putSecret stores only ciphertext + last4; list never returns the value", async () => {
  const env = env0();
  const r = await c.putSecret(env, "ANTHROPIC_API_KEY", "sk-ant-api03-abcdefWXYZ", { agentReadable: true, userId: 1 });
  assert.deepEqual(r, { name: "ANTHROPIC_API_KEY", last4: "WXYZ" });
  const raw = env.DB.q("SELECT * FROM settings_secrets")[0];
  assert.ok(!JSON.stringify(raw).includes("abcdef"));
  const list = await c.listSecrets(env);
  assert.equal(list.length, 1);
  assert.deepEqual(Object.keys(list[0]).sort(), ["agent_readable", "kv", "last4", "name", "updated_at", "updated_by"]);
  assert.equal(await c.getSecret(env, "ANTHROPIC_API_KEY"), "sk-ant-api03-abcdefWXYZ");
  // 이름 규칙
  await assert.rejects(c.putSecret(env, "bad name", "x"));
  await assert.rejects(c.putSecret(env, "OK_NAME", ""));
});

test("short values reveal less than 4 chars", () => {
  assert.equal(c.last4("abcdefghij"), "ghij");
  assert.equal(c.last4("abcdef"), "ef");
  assert.equal(c.last4("abc"), "c");
});

test("agentSecrets returns only agent_readable rows; secretOrEnv falls back to env", async () => {
  const env = { ...env0(), BIZINFO_KEY: "from-env-var" };
  await c.putSecret(env, "ANTHROPIC_API_KEY", "sk-1111222233334444", { agentReadable: true });
  await c.putSecret(env, "LH_SERVICE_KEY", "lh-aaaabbbbcccc", { agentReadable: false });
  assert.deepEqual(await c.agentSecrets(env), { ANTHROPIC_API_KEY: "sk-1111222233334444" });
  assert.equal(await c.secretOrEnv(env, "BIZINFO_KEY"), "from-env-var");
  assert.equal(await c.secretOrEnv(env, "LH_SERVICE_KEY"), "lh-aaaabbbbcccc");
  assert.equal(await c.secretOrEnv(env, "KWATER_SERVICE_KEY"), null);
  assert.equal(await c.setAgentReadable(env, "LH_SERVICE_KEY", true), true);
  assert.equal(Object.keys(await c.agentSecrets(env)).length, 2);
  assert.equal(await c.deleteSecret(env, "LH_SERVICE_KEY"), true);
  assert.equal(await c.deleteSecret(env, "LH_SERVICE_KEY"), false);
});

test("key rotation: old rows readable with APP_ENC_KEY_OLD, reencryptAll moves them to the new version", async () => {
  const env1 = env0();
  await c.putSecret(env1, "ANTHROPIC_API_KEY", "sk-rotate-me-0001");
  const env2 = { ...env1, APP_ENC_KEY: "brand-new-key-material", APP_ENC_KEY_OLD: KEY, APP_ENC_KEY_VERSION: "2" };
  assert.equal(await c.getSecret(env2, "ANTHROPIC_API_KEY"), "sk-rotate-me-0001");
  assert.deepEqual(await c.reencryptAll(env2), { done: 1, failed: 0 });
  assert.equal(env2.DB.q("SELECT kv FROM settings_secrets")[0].kv, 2);
  const env3 = { ...env2, APP_ENC_KEY_OLD: "" };
  assert.equal(await c.getSecret(env3, "ANTHROPIC_API_KEY"), "sk-rotate-me-0001");
});

test("safeEqualHash and hmac helpers", async () => {
  assert.equal(await c.safeEqualHash("abc", "abc"), true);
  assert.equal(await c.safeEqualHash("abc", "abcd"), false);
  assert.equal(await c.safeEqualHash("", ""), false);
  assert.equal((await c.hmacSha256Hex("k", "m")).length, 64);
  assert.equal(c.unb64url(c.b64url("한글/+?=")), "한글/+?=");
});
