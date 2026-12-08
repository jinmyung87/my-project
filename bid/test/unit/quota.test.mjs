// [WS1] 일일 호출 한도: op 별 한도, 서비스 전체 한도, 짧은 op 이름 설정, 크론용 계량기
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeEnv } from "./db.mjs";
import { take, limitsOf, usage, localMeter, kstDay, shortOp } from "../../src/collect/quota.js";

const NOW = new Date("2026-12-08T03:00:00Z");
const set = (env, k, v) => env.DB.q("INSERT INTO settings (k, v, updated_at) VALUES (?, ?, 't') ON CONFLICT(k) DO UPDATE SET v=excluded.v", k, String(v));

test("per-op limit: grants up to the limit, then partial, then 0; usage row keyed by op", async () => {
  const env = makeEnv();
  set(env, "quota_bid_getBidPblancListInfoServc", 5);
  assert.deepEqual(await take(env, "bid", "getBidPblancListInfoServc02", 3, NOW), { granted: 3, used: 3, limit: 5 });
  assert.deepEqual(await take(env, "bid", "getBidPblancListInfoServc", 3, NOW), { granted: 2, used: 5, limit: 5 });
  assert.equal((await take(env, "bid", "getBidPblancListInfoServc", 1, NOW)).granted, 0);
  assert.deepEqual(env.DB.q("SELECT day, service, op, n FROM api_usage"), [{ day: kstDay(NOW), service: "bid", op: "getBidPblancListInfoServc", n: 5 }]);
  // 다른 op 는 따로 센다 (기본 1000)
  assert.equal((await take(env, "bid", "getBidPblancListInfoThng", 10, NOW)).granted, 10);
  // 다음 날(KST)은 새로 센다
  assert.equal((await take(env, "bid", "getBidPblancListInfoServc", 1, new Date("2026-12-08T15:00:00Z"))).granted, 1);
});

test("per-service ceiling over all ops", async () => {
  const env = makeEnv();
  set(env, "quota_scsbid", 4);
  assert.equal((await take(env, "scsbid", "getScsbidListSttusServc", 3, NOW)).granted, 3);
  const r = await take(env, "scsbid", "getOpengResultListInfoServc", 3, NOW);
  assert.equal(r.granted, 1); assert.equal(r.service_used, 4); assert.equal(r.service_limit, 4);
  assert.equal(env.DB.q("SELECT SUM(n) AS n FROM api_usage")[0].n, 4, "refused calls are not counted");
});

test("short op names in settings (quota_scsbid_OpengCompt) and the defaults", async () => {
  const env = makeEnv();
  assert.equal(shortOp("getOpengResultListInfoOpengCompt"), "OpengCompt");
  set(env, "quota_scsbid_OpengCompt", 2);
  assert.equal((await limitsOf(env, "scsbid", "getOpengResultListInfoOpengCompt")).op, 2);
  set(env, "quota_scsbid_getOpengResultListInfoOpengCompt", 7);
  assert.equal((await limitsOf(env, "scsbid", "getOpengResultListInfoOpengCompt")).op, 7, "exact op name wins");
  assert.equal((await limitsOf(env, "d2b", "*")).op, 100, "D2B development quota is 100/day");
  assert.equal((await limitsOf(env, "kogas", "*")).op, 10000);
  assert.equal((await take(env, "BAD SERVICE", "x", 1, NOW)).granted, 0, "bad names refused");
  assert.equal((await take(env, "bid", "x;DROP", 1, NOW)).granted, 0);
  assert.ok((await usage(env, kstDay(NOW))).every((u) => typeof u.limit === "number"));
});

test("cron meter: one read, counts in memory, one write; respects op and service limits", async () => {
  const env = makeEnv();
  set(env, "quota_prespec_getPublicPrcureThngInfoServc", 2);
  set(env, "quota_plan", 1);
  env.DB.q("INSERT INTO api_usage (day, service, op, n) VALUES (?, 'prespec', 'getPublicPrcureThngInfoServc', 1)", kstDay(NOW));
  const m = localMeter(env, NOW);
  assert.equal(await m.meter("prespec", "getPublicPrcureThngInfoServc", 1), true);
  assert.equal(await m.meter("prespec", "getPublicPrcureThngInfoServc", 1), false, "1 used earlier + 1 now = limit 2");
  assert.equal(await m.meter("plan", "getOrderPlanSttusListServc", 1), true);
  assert.equal(await m.meter("plan", "getOrderPlanSttusListThng", 1), false, "service ceiling 1");
  assert.equal(await m.flush(), 2);
  assert.equal(await m.flush(), 0, "nothing left to write");
  assert.deepEqual(env.DB.q("SELECT service, op, n FROM api_usage ORDER BY service"), [
    { service: "plan", op: "getOrderPlanSttusListServc", n: 1 }, { service: "prespec", op: "getPublicPrcureThngInfoServc", n: 2 }]);
});

test("missing api_usage table: take() refuses, meter keeps working without writing", async () => {
  const env = makeEnv();
  env.DB.q("DROP TABLE api_usage");
  assert.equal((await take(env, "bid", "x", 1, NOW)).granted, 0);
  const m = localMeter(env, NOW);
  assert.equal(await m.meter("bid", "x", 1), true);
  assert.equal(await m.flush(), 0);
});
