// [WS2] src/jobs.js: 작업 큐 (넣기·가져가기·완료·실패·멈춤 정리·후속 작업·rows 범위·에이전트 상태)
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeEnv, openD1 } from "./db.mjs";
import * as J from "../../src/jobs.js";

const T0 = new Date("2026-12-01T00:00:00Z");
const at = (min) => new Date(T0.getTime() + min * 60000);
const PID = "a".repeat(32);
const addProposal = (env, id = PID, bid = "R26BK0001-000") => env.DB.q(
  "INSERT INTO proposals (id, user_id, bid_id, status, profile_snap, created_at, updated_at) VALUES (?, 1, ?, 'queued', '{}', ?, ?) RETURNING id",
  id, bid, T0.toISOString(), T0.toISOString());
const job = (env, id) => env.DB.q("SELECT * FROM jobs WHERE id=?", id)[0];
const BF = { type: "backfill_g2b", payload: { service: "bid", kind: "servc", ym: "2026-11" } };

test("validatePayload: shapes, enums, unknown keys, ym/years", () => {
  assert.equal(J.validatePayload("backfill_g2b", { service: "bid", kind: "servc", ym: "2026-11" }).ok, true);
  assert.match(J.validatePayload("backfill_g2b", { service: "bid", kind: "servc", ym: "2026-13" }).error, /ym/);
  assert.match(J.validatePayload("backfill_g2b", { service: "bid", kind: "servc", ym: "2026-1" }).error, /ym/);
  assert.match(J.validatePayload("backfill_g2b", { service: "nope", kind: "servc", ym: "2026-11" }).error, /service/);
  assert.match(J.validatePayload("backfill_g2b", { service: "bid", kind: "용역", ym: "2026-11" }).error, /kind/);
  assert.match(J.validatePayload("backfill_g2b", { service: "bid", kind: "servc", ym: "2026-11", type: "x" }).error, /허용되지 않은 키: type/);
  assert.match(J.validatePayload("backfill_g2b", { service: "bid", kind: "servc" }).error, /빠진 키: ym/);
  assert.equal(J.validatePayload("compute_stats", { years: 5 }).ok, true);
  assert.equal(J.validatePayload("compute_stats", { years: 6 }).ok, false);
  assert.equal(J.validatePayload("compute_stats", { years: 1.5 }).ok, false);
  assert.equal(J.validatePayload("compute_stats", { years: "3" }).ok, false);
  assert.equal(J.validatePayload("compute_stats", {}).ok, false, "one of yms/years required");
  assert.equal(J.validatePayload("compute_stats", { yms: ["2026-10", "2026-11"], years: 1 }).ok, false);
  assert.equal(J.validatePayload("compute_stats", { yms: ["2026-10", "2026-10"] }).ok, false);
  assert.equal(J.validatePayload("ai_proposal", { proposal_id: PID, phase: "draft" }).ok, true);
  assert.match(J.validatePayload("ai_proposal", { proposal_id: PID, phase: "final" }).error, /phase/);
  assert.match(J.validatePayload("ai_proposal", { proposal_id: "../x", phase: "preview" }).error, /proposal_id/);
  assert.equal(J.validatePayload("fetch_attachments", { bid_id: "R26BK0001-000" }).ok, true);
  assert.equal(J.validatePayload("fetch_attachments", { bid_id: "../../etc" }).ok, false);
  assert.equal(J.validatePayload("collect_agency", { source: "lh" }).ok, true);
  assert.equal(J.validatePayload("collect_agency", { source: "evil" }).ok, false);
  assert.equal(J.validatePayload("collect_bidders", { day: "2026-12-01", cap: 500 }).ok, true);
  assert.equal(J.validatePayload("collect_bidders", { day: "2026-12-01", cap: 0 }).ok, false);
  assert.equal(J.validatePayload("nope", {}).ok, false);
  assert.equal(J.validatePayload("backfill_g2b", [1]).ok, false);
  assert.equal(J.validatePayload("backfill_g2b", "{bad").ok, false);
  assert.deepEqual(J.validatePayload("backfill_g2b", '{"ym":"2026-11","kind":"thng","service":"plan"}').payload, { kind: "thng", service: "plan", ym: "2026-11" });
  assert.equal(J.validatePayload("collect_bidders", { day: "2026-12-01", cap: 1, mode: "x".repeat(5000) }).ok, false);
});

test("enqueue: dedupe returns the existing id; options are validated", async () => {
  const env = makeEnv();
  const a = await J.enqueue(env, { ...BF, priority: 2, dedupe: "backfill_g2b:bid:servc:2026-11" }, T0);
  assert.equal(a.ok, true); assert.equal(a.created, true); assert.match(a.id, /^[a-f0-9]{32}$/);
  const b = await J.enqueue(env, { ...BF, priority: 2, dedupe: "backfill_g2b:bid:servc:2026-11" }, T0);
  assert.deepEqual(b, { ok: true, id: a.id, created: false });
  assert.equal(env.DB.q("SELECT COUNT(*) n FROM jobs")[0].n, 1);
  const row = job(env, a.id);
  assert.equal(row.status, "queued"); assert.equal(row.priority, 2); assert.equal(row.run_after, T0.toISOString());
  assert.deepEqual(JSON.parse(row.payload), { kind: "servc", service: "bid", ym: "2026-11" });
  const c = await J.enqueue(env, BF, T0); // dedupe 없으면 매번 새로
  assert.notEqual(c.id, a.id);
  assert.equal((await J.enqueue(env, { ...BF, priority: 10 })).ok, false);
  assert.equal((await J.enqueue(env, { ...BF, max_attempts: 0 })).ok, false);
  assert.equal((await J.enqueue(env, { ...BF, run_after: "not a date" })).ok, false);
  assert.equal((await J.enqueue(env, { ...BF, dedupe: "" })).ok, false);
  assert.equal((await J.enqueue(env, { type: "backfill_g2b", payload: { ym: "2026-11" } })).ok, false);
  assert.equal(env.DB.q("SELECT COUNT(*) n FROM jobs")[0].n, 2);
});

test("enqueue/claim: proposal_id must exist and match the bid", async () => {
  const env = makeEnv();
  const miss = await J.enqueue(env, { type: "ai_proposal", payload: { proposal_id: PID, phase: "preview" } }, T0);
  assert.match(miss.error, /없는 제안서/);
  addProposal(env);
  assert.equal((await J.enqueue(env, { type: "ai_proposal", payload: { proposal_id: PID, phase: "preview" } }, T0)).ok, true);
  assert.match((await J.enqueue(env, { type: "fetch_attachments", payload: { bid_id: "OTHER-000", proposal_id: PID } }, T0)).error, /다른 공고/);
  assert.equal((await J.enqueue(env, { type: "fetch_attachments", payload: { bid_id: "R26BK0001-000", proposal_id: PID } }, T0)).ok, true);
});

test("claim: exclusive, priority order, run_after, types filter", async () => {
  const env = makeEnv();
  const low = await J.enqueue(env, { ...BF, priority: 1 }, T0);
  const high = await J.enqueue(env, { type: "backfill_g2b", payload: { service: "bid", kind: "thng", ym: "2026-10" }, priority: 8 }, T0);
  const later = await J.enqueue(env, { type: "backfill_g2b", payload: { service: "bid", kind: "cnstwk", ym: "2026-09" }, priority: 9, run_after: at(60) }, T0);
  await J.enqueue(env, { type: "compute_stats", payload: { years: 1 }, priority: 9 }, T0);
  assert.equal(await J.claim(env, "pc1", ["nope"], at(1)), null, "unknown types only -> null");
  assert.equal(await J.claim(env, "", ["backfill_g2b"], at(1)), null);
  const c1 = await J.claim(env, "pc1", ["backfill_g2b"], at(1));
  assert.equal(c1.id, high.id, "highest priority first, future run_after skipped");
  assert.equal(c1.status, "running"); assert.equal(c1.claimed_by, "pc1"); assert.equal(c1.attempts, 1);
  assert.deepEqual(c1.payload, { kind: "thng", service: "bid", ym: "2026-10" });
  // 두 에이전트가 동시에 가져가도 같은 작업을 두 번 주지 않는다
  const [c2, c3] = await Promise.all([J.claim(env, "pc1", ["backfill_g2b"], at(1)), J.claim(env, "pc2", ["backfill_g2b"], at(1))]);
  const got = [c2, c3].filter(Boolean);
  assert.equal(got.length, 1, "only one queued+ready job left");
  assert.equal(got[0].id, low.id);
  assert.equal(await J.claim(env, "pc2", ["backfill_g2b"], at(2)), null);
  const c4 = await J.claim(env, "pc2", ["backfill_g2b"], at(61));
  assert.equal(c4.id, later.id, "run_after reached");
  assert.equal(job(env, later.id).claimed_by, "pc2");
});

test("claim: ai_proposal only when ai_enabled=1, one at a time per agent; bad payload is failed and skipped", async () => {
  const env = makeEnv();
  addProposal(env); addProposal(env, "b".repeat(32));
  const p1 = await J.enqueue(env, { type: "ai_proposal", payload: { proposal_id: PID, phase: "preview" } }, T0);
  await J.enqueue(env, { type: "ai_proposal", payload: { proposal_id: "b".repeat(32), phase: "preview" } }, T0);
  assert.equal(await J.claim(env, "pc1", ["ai_proposal"], at(1)), null, "AI off");
  env.DB.q("INSERT INTO settings (k, v, updated_at) VALUES ('ai_enabled', '1', 'x') RETURNING k");
  const c = await J.claim(env, "pc1", ["ai_proposal"], at(1));
  assert.equal(c.id, p1.id);
  assert.equal(await J.claim(env, "pc1", ["ai_proposal"], at(1)), null, "already running one");
  assert.ok(await J.claim(env, "pc2", ["ai_proposal"], at(1)), "another agent may take one");
  // 큐에 들어간 뒤 payload 가 망가졌으면 (직접 수정 등) 실패 처리하고 다음 것
  const bad = await J.enqueue(env, { type: "compute_stats", payload: { years: 1 }, priority: 9 }, T0);
  const good = await J.enqueue(env, { type: "compute_stats", payload: { years: 2 }, priority: 1 }, T0);
  env.DB.q("UPDATE jobs SET payload='{\"years\":1,\"type\":\"ai_proposal\"}' WHERE id=? RETURNING id", bad.id);
  const c2 = await J.claim(env, "pc1", ["compute_stats"], at(2));
  assert.equal(c2.id, good.id);
  assert.equal(job(env, bad.id).status, "failed");
  assert.match(job(env, bad.id).error, /payload 오류/);
});

test("heartbeat / claimedJob / cancel", async () => {
  const env = makeEnv();
  const a = await J.enqueue(env, BF, T0);
  await J.claim(env, "pc1", ["backfill_g2b"], at(1));
  assert.deepEqual(await J.heartbeat(env, a.id, "pc1", { pct: 10 }, at(2)), { ok: true, cancel: false });
  assert.equal(job(env, a.id).heartbeat_at, at(2).toISOString());
  assert.equal(job(env, a.id).progress, '{"pct":10}');
  assert.deepEqual(await J.heartbeat(env, a.id, "pc2", "x", at(2)), { ok: false, cancel: true }, "not this agent's job");
  assert.deepEqual(await J.heartbeat(env, "zz", "pc1", "x", at(2)), { ok: false, cancel: true });
  assert.ok(await J.claimedJob(env, a.id, "pc1"));
  assert.equal(await J.claimedJob(env, a.id, "pc2"), null);
  assert.equal(await J.cancel(env, a.id, at(3)), true);
  assert.deepEqual(await J.heartbeat(env, a.id, "pc1", "x", at(4)), { ok: true, cancel: true });
  assert.equal(await J.claimedJob(env, a.id, "pc1"), null);
  assert.equal((await J.complete(env, a.id, "pc1", {}, at(5))).ok, false, "canceled job cannot complete");
  assert.equal(await J.cancel(env, a.id, at(5)), false);
  assert.equal(await J.retry(env, a.id, at(6)), true);
  const r = job(env, a.id);
  assert.equal(r.status, "queued"); assert.equal(r.attempts, 0); assert.equal(r.claimed_by, null);
  assert.equal(await J.setPriority(env, a.id, 9), true);
  assert.equal(await J.setPriority(env, a.id, 11), false);
  assert.deepEqual(await J.counts(env), { queued: 1, running: 0, done: 0, failed: 0, canceled: 0 });
});

test("complete: only by the claiming agent; NEXT ignores result.type/payload; idempotent follow-ups", async () => {
  const env = makeEnv();
  addProposal(env);
  const f = await J.enqueue(env, { type: "fetch_attachments", payload: { bid_id: "R26BK0001-000", proposal_id: PID } }, T0);
  const c = await J.claim(env, "pc1", ["fetch_attachments"], at(1));
  assert.equal(c.id, f.id);
  assert.deepEqual(await J.complete(env, f.id, "pc2", {}, at(2)), { ok: false, error: "not_claimed" });
  const evil = { type: "ai_proposal", payload: { proposal_id: PID, phase: "draft" }, next: [{ type: "backfill_g2b" }] };
  const done = await J.complete(env, f.id, "pc1", { result: evil, result_key: "att/R26BK0001-000/1.hwp", cost_usd: 0.5 }, at(2));
  assert.equal(done.ok, true); assert.equal(done.next.length, 1);
  const row = job(env, f.id);
  assert.equal(row.status, "done"); assert.equal(row.result_key, "att/R26BK0001-000/1.hwp"); assert.equal(row.cost_usd, 0.5);
  assert.equal(row.finished_at, at(2).toISOString());
  const all = env.DB.q("SELECT type, payload, dedupe FROM jobs ORDER BY created_at, type");
  assert.deepEqual(all.map((j) => j.type).sort(), ["extract_text", "fetch_attachments"], "only the NEXT table follow-up, nothing from result");
  const ext = job(env, done.next[0]);
  assert.deepEqual(JSON.parse(ext.payload), { bid_id: "R26BK0001-000", proposal_id: PID });
  assert.equal(ext.dedupe, `next:${f.id}:extract_text`);
  assert.equal(env.DB.q("SELECT job_id FROM proposals WHERE id=?", PID)[0].job_id, ext.id, "proposal points to the follow-up job");
  assert.deepEqual(await J.complete(env, f.id, "pc1", {}, at(3)), { ok: false, error: "not_claimed" }, "second complete is refused");
  // extract_text → ai_proposal(preview)
  await J.claim(env, "pc1", ["extract_text"], at(4));
  const d2 = await J.complete(env, ext.id, "pc1", { result: { type: "backfill_g2b" }, cost_usd: -5, result_key: "../../x" }, at(5));
  const ai = job(env, d2.next[0]);
  assert.equal(ai.type, "ai_proposal");
  assert.deepEqual(JSON.parse(ai.payload), { phase: "preview", proposal_id: PID });
  assert.equal(job(env, ext.id).cost_usd, 0, "negative cost ignored");
  assert.equal(job(env, ext.id).result_key, null, "bad result_key dropped");
  // ai_proposal 완료 → 후속 없음. extract_text 는 proposal_id 없으면 후속 없음
  env.DB.q("INSERT INTO settings (k, v, updated_at) VALUES ('ai_enabled', '1', 'x') RETURNING k");
  await J.claim(env, "pc1", ["ai_proposal"], at(6));
  assert.deepEqual((await J.complete(env, ai.id, "pc1", { result: { type: "ai_proposal" } }, at(7))).next, []);
  const plain = await J.enqueue(env, { type: "fetch_attachments", payload: { bid_id: "R26BK0002-000" } }, T0);
  await J.claim(env, "pc1", ["fetch_attachments"], at(8));
  const pn = await J.complete(env, plain.id, "pc1", {}, at(8));
  assert.equal(pn.next.length, 1);
  assert.deepEqual(JSON.parse(job(env, pn.next[0]).payload), { bid_id: "R26BK0002-000" });
  await J.claim(env, "pc1", ["extract_text"], at(9));
  assert.deepEqual((await J.complete(env, pn.next[0], "pc1", {}, at(9))).next, []);
  assert.deepEqual(Object.keys(J.NEXT).sort(), ["extract_text", "fetch_attachments"]);
  assert.ok(Object.isFrozen(J.NEXT));
});

test("complete: oversized result is replaced by a marker", async () => {
  const env = makeEnv();
  const a = await J.enqueue(env, BF, T0);
  await J.claim(env, "pc1", ["backfill_g2b"], at(1));
  await J.complete(env, a.id, "pc1", { result: { big: "x".repeat(J.RESULT_MAX) } }, at(2));
  assert.equal(JSON.parse(job(env, a.id).result).truncated, true);
});

test("fail: backoff requeue, then failed after max_attempts; proposal marked failed", async () => {
  const env = makeEnv();
  addProposal(env);
  env.DB.q("INSERT INTO settings (k, v, updated_at) VALUES ('ai_enabled', '1', 'x') RETURNING k");
  const a = await J.enqueue(env, { type: "ai_proposal", payload: { proposal_id: PID, phase: "preview" }, max_attempts: 3 }, T0);
  env.DB.q("UPDATE proposals SET job_id=? WHERE id=? RETURNING id", a.id, PID);
  assert.equal(J.backoffMs(1), 5 * 60000);
  assert.equal(J.backoffMs(2), 20 * 60000);
  assert.equal(J.backoffMs(3), 80 * 60000);
  assert.equal(J.backoffMs(20), 6 * 3600000);

  await J.claim(env, "pc1", ["ai_proposal"], at(0));
  assert.deepEqual(await J.fail(env, a.id, "pc2", { error: "x", retryable: true }, at(1)), { ok: false, error: "not_claimed" });
  const f1 = await J.fail(env, a.id, "pc1", { error: "네트워크", retryable: true }, at(1));
  assert.deepEqual(f1, { ok: true, status: "queued", run_after: at(6).toISOString() });
  assert.equal(job(env, a.id).claimed_by, null);
  assert.equal(await J.claim(env, "pc1", ["ai_proposal"], at(5)), null, "still backing off");
  assert.equal((await J.claim(env, "pc1", ["ai_proposal"], at(6))).attempts, 2);
  const f2 = await J.fail(env, a.id, "pc1", { error: "네트워크", retryable: true }, at(7));
  assert.equal(f2.run_after, at(27).toISOString());
  await J.claim(env, "pc1", ["ai_proposal"], at(27));
  const f3 = await J.fail(env, a.id, "pc1", { error: "네트워크", retryable: true }, at(28));
  assert.deepEqual(f3, { ok: true, status: "failed" }, "attempts exhausted");
  assert.equal(job(env, a.id).error, "네트워크");
  const p = env.DB.q("SELECT status, error FROM proposals WHERE id=?", PID)[0];
  assert.equal(p.status, "failed"); assert.equal(p.error, "네트워크");
  // retryable 이 아니면 바로 failed
  const b = await J.enqueue(env, BF, T0);
  await J.claim(env, "pc1", ["backfill_g2b"], at(30));
  assert.equal((await J.fail(env, b.id, "pc1", { error: "x".repeat(900) }, at(31))).status, "failed");
  assert.equal(job(env, b.id).error.length, 500);
});

test("requeueStale: 10 min without heartbeat -> queued; exhausted -> failed", async () => {
  const env = makeEnv();
  const a = await J.enqueue(env, BF, T0);
  const b = await J.enqueue(env, { ...BF, payload: { service: "bid", kind: "thng", ym: "2026-11" }, max_attempts: 1 }, T0);
  await J.claim(env, "pc1", ["backfill_g2b"], at(0));
  await J.claim(env, "pc1", ["backfill_g2b"], at(0));
  await J.heartbeat(env, a.id, "pc1", null, at(5));
  assert.deepEqual(await J.requeueStale(env, at(12)), { requeued: 0, failed: 1 }, "b stale since 0 and out of attempts; a fresh at 5");
  assert.equal(job(env, b.id).status, "failed");
  assert.equal(job(env, a.id).status, "running");
  assert.deepEqual(await J.requeueStale(env, at(16)), { requeued: 1, failed: 0 });
  const r = job(env, a.id);
  assert.equal(r.status, "queued"); assert.equal(r.claimed_by, "pc1", "kept on purpose: whose late cost report to accept"); assert.equal(r.run_after, at(16).toISOString());
  assert.deepEqual(await J.heartbeat(env, a.id, "pc1", null, at(17)), { ok: false, cancel: true }, "old agent is told to stop");
  assert.equal((await J.complete(env, a.id, "pc1", {}, at(17))).ok, false, "old agent can no longer complete it");
  assert.equal((await J.claim(env, "pc2", ["backfill_g2b"], at(17))).attempts, 2);
  // 테이블이 없어도 던지지 않는다
  assert.deepEqual(await J.requeueStale({ DB: openD1([]) }, at(1)), { requeued: 0, failed: 0 });
});

test("late AI cost: a job taken back for silence still gets the cost its last agent reports, once", async () => {
  const env = makeEnv(), cost = (id) => job(env, id).cost_usd, late = (id, who, c, m) => J.fail(env, id, who, { error: "취소됨", retryable: false, cost_usd: c }, at(m));
  const add = async (n, max) => (await J.enqueue(env, { type: "extract_text", payload: { bid_id: `R${n}-000` }, max_attempts: max }, T0)).id;
  const a = await add(1, 2), b = await add(2, 1);
  for (let i = 0; i < 2; i++) await J.claim(env, "pc1", ["extract_text"], at(0));
  assert.deepEqual(await J.requeueStale(env, at(11)), { requeued: 1, failed: 1 });
  for (const id of [a, b]) {
    assert.equal((await late(id, "pc2", 9, 12)).ok, false); assert.ok(!cost(id), "not from another agent");
    for (let i = 0; i < 2; i++) assert.equal((await late(id, "pc1", 0.3, 12 + i)).ok, false, "the agent still hears that the job is no longer its own");
    assert.equal(cost(id), 0.3, "added once");
  }
  assert.deepEqual([job(env, a).status, job(env, b).status], ["queued", "failed"], "the status does not change");
  // 다른 에이전트가 다시 가져간 뒤의 비용은 그 에이전트의 것만 받는다. 스스로 실패를 알린 작업에는 더하지 않는다
  await J.claim(env, "pc2", ["extract_text"], at(20));
  await late(a, "pc1", 5, 21); assert.equal(cost(a), 0.3);
  await J.fail(env, a, "pc2", { error: "끝", retryable: false, cost_usd: 0.2 }, at(22));
  await late(a, "pc2", 0.2, 23); assert.equal(cost(a), 0.5);
});

test("ROW_SCOPE / checkRows: scope, forced src, agency prefix, attachment bid", async () => {
  const env = makeEnv();
  addProposal(env);
  assert.equal(J.inScope("backfill_g2b", "HIST", "notices"), true);
  assert.equal(J.inScope("backfill_g2b", "HISTB", "bidders"), false);
  assert.equal(J.inScope("compute_stats", "DB", "users"), false);
  assert.equal(J.inScope("ai_proposal", "DB", "proposals"), false);
  assert.ok(Object.isFrozen(J.ROW_SCOPE) && Object.isFrozen(J.ROW_SCOPE.backfill_g2b));
  for (const t of J.TYPES) assert.ok(J.ROW_SCOPE[t], t);

  const bf = { type: "backfill_g2b", payload: { service: "bid", kind: "servc", ym: "2026-11" } };
  const r1 = await J.checkRows(env, bf, "DB", "bids", [{ id: "R1", src: "lh" }]);
  assert.deepEqual(r1.rows, [{ id: "R1", src: "g2b" }], "src forced to g2b");
  assert.equal((await J.checkRows(env, bf, "DB", "users", [{ id: 1 }])).status, 403);
  assert.equal((await J.checkRows(env, bf, "HIST", "notices", [])).status, 400);
  assert.equal((await J.checkRows(env, bf, "HIST", "notices", Array(201).fill({}))).status, 400);
  assert.equal((await J.checkRows(env, bf, "HIST", "notices", [1])).status, 400);
  assert.equal((await J.checkRows(env, null, "HIST", "notices", [{}])).status, 403);

  const ag = { type: "collect_agency", payload: { source: "lh" } };
  assert.equal((await J.checkRows(env, ag, "DB", "bids", [{ id: "lh:1", src: "lh" }])).status, 403, "source not enabled");
  env.DB.q("INSERT INTO settings (k, v, updated_at) VALUES ('agency_sources', 'lh, kogas', 'x') RETURNING k");
  assert.equal((await J.checkRows(env, ag, "DB", "bids", [{ id: "lh:1", src: "lh" }])).ok, true);
  assert.equal((await J.checkRows(env, ag, "DB", "bids", [{ id: "lh:1", src: "kogas" }])).status, 400, "src differs from job");
  assert.equal((await J.checkRows(env, ag, "DB", "bids", [{ id: "R26BK1", src: "lh" }])).status, 400, "id prefix");
  assert.equal((await J.checkRows(env, ag, "DB", "bids", [{ id: "lh:1", src: "g2b" }])).status, 400);

  const fa = { type: "fetch_attachments", payload: { bid_id: "R26BK0001-000" } };
  assert.equal((await J.checkRows(env, fa, "DB", "attachments", [{ bid_id: "R26BK0001-000", sno: 1 }])).ok, true);
  assert.equal((await J.checkRows(env, fa, "DB", "attachments", [{ bid_id: "OTHER", sno: 1 }])).status, 403);
  const cb = { type: "collect_bidders", payload: { day: "2026-12-01" } };
  assert.equal((await J.checkRows(env, cb, "HISTB", "bidders", [{ no: "1" }])).ok, true);
  assert.equal((await J.checkRows(env, cb, "HIST", "bidders", [{ no: "1" }])).status, 403);
});

test("checkAgentHealth: none/ok/late/down, one alert per day, meta saved, no throw without tables", async () => {
  const env = makeEnv();
  let h = await J.checkAgentHealth(env, at(0));
  assert.equal(h.state, "none"); assert.equal(h.alerted, false, "nothing queued -> no alert");
  await J.enqueue(env, BF, T0);
  h = await J.checkAgentHealth(env, at(30));
  assert.equal(h.queued, 1); assert.equal(h.oldest_queued_min, 30); assert.equal(h.alerted, false, "queued < 60 min");
  h = await J.checkAgentHealth(env, at(61));
  assert.equal(h.state, "none"); assert.equal(h.alerted, true);
  assert.equal(env.DB.q("SELECT COUNT(*) n FROM logs WHERE area='agent'")[0].n, 1);
  env.DB.q("INSERT INTO agents (id, host, version, last_seen) VALUES ('pc1', 'HOST', '1.0', ?) RETURNING id", at(55).toISOString());
  h = await J.checkAgentHealth(env, at(62));
  assert.equal(h.state, "ok"); assert.equal(h.age_min, 7); assert.equal(h.agents[0].id, "pc1");
  assert.equal((await J.checkAgentHealth(env, at(55 + 30))).state, "late");
  h = await J.checkAgentHealth(env, at(55 + 61));
  assert.equal(h.state, "down"); assert.equal(h.alerted, false, "already warned today");
  assert.equal(env.DB.q("SELECT COUNT(*) n FROM logs WHERE area='agent'")[0].n, 1);
  const saved = JSON.parse(env.DB.q("SELECT v FROM meta WHERE k='agent_health'")[0].v);
  assert.equal(saved.state, "down"); assert.equal(saved.agents, undefined);
  assert.equal((await J.checkAgentHealth({ DB: openD1([]) }, at(1))).state, "unknown");
});

test("checkAgentHealth: an agent refused for its code hash is 'old', not 'ok', and is reported", async () => {
  const env = makeEnv(), good = "a".repeat(64), bad = "b".repeat(64);
  await J.enqueue(env, BF, T0);
  env.DB.q("INSERT INTO agents (id, host, version, code_hash, last_seen) VALUES ('pc1', 'HOST', '1.0', ?, ?)", bad, at(60).toISOString());
  assert.equal((await J.checkAgentHealth(env, at(61))).state, "ok", "no hash registered: nothing to compare");
  env.DB.q("INSERT INTO settings (k, v, updated_at) VALUES ('agent_code_hash', ?, 't')", good);
  const h = await J.checkAgentHealth(env, at(62));
  assert.deepEqual([h.state, h.alerted, h.agents.length], ["old", true, 1]);
  assert.match(env.DB.q("SELECT msg FROM logs WHERE area='agent' ORDER BY rowid DESC")[0].msg, /코드 해시가 등록된 값과 달라/);
  assert.equal((await J.checkAgentHealth({ ...env, AGENT_CODE_HASH: bad.toUpperCase() }, at(62))).state, "ok", "the environment value comes first");
  env.DB.q("INSERT INTO agents (id, host, version, code_hash, last_seen) VALUES ('pc2', 'HOST2', '1.0', ?, ?)", good, at(61).toISOString());
  assert.equal((await J.checkAgentHealth(env, at(62))).state, "ok", "another agent can still take the work");
});

test("works on the migrated DB (0001 + 0002) as well", async () => {
  const { migrationFiles } = await import("./db.mjs");
  const env = { SITE_URL: "http://127.0.0.1:8790", DB: openD1(migrationFiles()) };
  const a = await J.enqueue(env, BF, T0);
  assert.equal((await J.claim(env, "pc1", ["backfill_g2b"], at(1))).id, a.id);
  assert.equal((await J.complete(env, a.id, "pc1", { result: { n: 3 } }, at(2))).ok, true);
});
