// [WS0] src/platform.js: 바인딩 확인, settings·meta, 하루 한 번 경고, 서비스 상태
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeEnv, openD1, memR2 } from "./db.mjs";
import { bindingStatus, db, files, getSetting, getSettings, setSetting, metaGet, metaSet, warnOncePerDay, setServiceStatus, serviceStatuses, isServiceNotEnabled, batchChunks, SETTING_DEFAULTS } from "../../src/platform.js";

test("bindingStatus / db() / files() degrade to off when bindings are missing", () => {
  const env = makeEnv({ hist: false, histb: false });
  assert.deepEqual(bindingStatus(env), { DB: true, HIST: false, HISTB: false, FILES: false });
  assert.equal(db(env, "HIST"), null);
  assert.equal(files(env), null);
  const full = makeEnv({ files: true });
  assert.deepEqual(bindingStatus(full), { DB: true, HIST: true, HISTB: true, FILES: true });
  assert.ok(db(full, "HIST") && files(full));
  assert.deepEqual(bindingStatus({ HIST: {} }), { DB: false, HIST: false, HISTB: false, FILES: false }, "objects without the API do not count");
});

test("settings: defaults, set/get, and old DB without the table", async () => {
  const env = makeEnv();
  assert.equal(await getSetting(env, "ai_engine"), "api");
  assert.equal(await getSetting(env, "ai_cli_auth"), "api_key");
  await setSetting(env, "ai_engine", "cli");
  await setSetting(env, "ai_engine", "mock");
  assert.equal(await getSetting(env, "ai_engine"), "mock");
  const all = await getSettings(env);
  assert.equal(all.ai_engine, "mock");
  assert.equal(all.ai_model, SETTING_DEFAULTS.ai_model);
  const old = { DB: openD1(["migrations/0001_baseline.sql"]) };
  assert.equal(await getSetting(old, "ai_engine"), "api", "no settings table -> default, no throw");
  assert.equal((await getSettings(old, ["ai_enabled"])).ai_enabled, "0");
});

test("meta + warnOncePerDay logs once per day", async () => {
  const env = makeEnv();
  assert.equal(await metaGet(env, "x", "d"), "d");
  await metaSet(env, "x", 5);
  assert.equal(await metaGet(env, "x"), "5");
  assert.equal(await warnOncePerDay(env, "k", "test", "m1"), true);
  assert.equal(await warnOncePerDay(env, "k", "test", "m2"), false);
  const logs = env.DB.q("SELECT level, area, msg FROM logs");
  assert.deepEqual(logs, [{ level: "warn", area: "test", msg: "m1" }]);
});

test("service status: SERVICE_KEY_IS_NOT_REGISTERED is 'not enabled', warned once, never an error", async () => {
  const env = makeEnv();
  assert.equal(isServiceNotEnabled("<returnAuthMsg>SERVICE_KEY_IS_NOT_REGISTERED_ERROR</returnAuthMsg>"), true);
  assert.equal(isServiceNotEnabled("NO_OPENAPI_SERVICE_ERROR"), true);
  assert.equal(isServiceNotEnabled("LIMITED_NUMBER_OF_SERVICE_REQUESTS_EXCEEDS_ERROR"), false);
  await setServiceStatus(env, "prespec", "not_enabled", "SERVICE_KEY_IS_NOT_REGISTERED_ERROR");
  await setServiceStatus(env, "prespec", "not_enabled", "SERVICE_KEY_IS_NOT_REGISTERED_ERROR");
  await setServiceStatus(env, "bid", "ok");
  const st = await serviceStatuses(env);
  assert.equal(st.prespec.state, "not_enabled");
  assert.equal(st.bid.state, "ok");
  assert.equal(env.DB.q("SELECT COUNT(*) AS n FROM logs WHERE level='warn'")[0].n, 1);
  assert.equal(env.DB.q("SELECT COUNT(*) AS n FROM logs WHERE level='error'")[0].n, 0);
});

test("batchChunks splits into 200-statement batches", async () => {
  const env = makeEnv();
  const stmts = Array.from({ length: 450 }, (_, i) => env.DB.prepare("INSERT INTO meta (k, v) VALUES (?, ?)").bind(`k${i}`, "v"));
  let calls = 0;
  const orig = env.DB.batch.bind(env.DB);
  env.DB.batch = (s) => { calls++; assert.ok(s.length <= 200); return orig(s); };
  const out = await batchChunks(env.DB, stmts);
  assert.equal(out.length, 450);
  assert.equal(calls, 3);
  assert.equal(env.DB.q("SELECT COUNT(*) AS n FROM meta")[0].n, 450);
});

test("memR2 helper roundtrip", async () => {
  const r = memR2();
  await r.put("a/1.txt", "hi");
  assert.equal(await (await r.get("a/1.txt")).text(), "hi");
  assert.equal((await r.list({ prefix: "a/" })).objects.length, 1);
});
