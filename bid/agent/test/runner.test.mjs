import test from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { existsSync, writeFileSync } from "node:fs";
import { setup, runOne, tmp } from "./helpers.mjs";
import { acquireLock } from "../lib/lock.mjs";
import { JobError } from "../jobs/common.mjs";
import { UpdateRequired } from "../lib/runner.mjs";

test("반복기: 작업을 받아 complete 를 보낸다", async () => {
  const h = await setup({ handlers: { compute_stats: async (ctx) => { ctx.progress("하는 중"); return { result: { ok: 1 }, cost_usd: 0.5 }; } } });
  try {
    const id = h.fw.addJob("compute_stats", { yms: ["2026-11"] });
    const r = await runOne(h.agent);
    assert.equal(r.ok, true);
    assert.equal(h.fw.completed.length, 1);
    assert.equal(h.fw.completed[0].id, id);
    assert.deepEqual(h.fw.completed[0].body.result, { ok: 1 });
    assert.equal(h.fw.completed[0].body.cost_usd, 0.5);
    assert.equal(h.fw.failed.length, 0);
    assert.equal(existsSync(join(h.cfg.WORK_DIR, id)), false, "작업 폴더를 지운다");
  } finally { await h.close(); }
});

test("반복기: 처리기가 죽으면 complete 없이 fail 만 보낸다", async () => {
  const h = await setup({ handlers: { compute_stats: async () => { throw new Error("갑자기 죽음"); }, fetch_attachments: async () => { throw new JobError("고칠 수 없음", { retryable: false }); } } });
  try {
    h.fw.addJob("compute_stats", { yms: ["2026-11"] });
    await runOne(h.agent);
    assert.equal(h.fw.completed.length, 0);
    assert.equal(h.fw.failed.length, 1);
    assert.equal(h.fw.failed[0].body.retryable, true);
    h.fw.addJob("fetch_attachments", { bid_id: "R26BK0001-000" });
    await runOne(h.agent);
    assert.equal(h.fw.completed.length, 0);
    assert.equal(h.fw.failed[1].body.retryable, false);
  } finally { await h.close(); }
});

test("반복기: 실패 보고에 그때까지 쓴 AI 비용을 싣는다 (처리기 오류, complete 보고 실패)", async () => {
  const h = await setup({ handlers: {
    compute_stats: async () => { throw Object.assign(new JobError("AI 를 부른 뒤 실패"), { cost_usd: 0.25 }); },
    fetch_attachments: async () => ({ result: { ok: 1 }, cost_usd: 0.5 }),
  } });
  try {
    h.fw.addJob("compute_stats", { yms: ["2026-11"] });
    await runOne(h.agent);
    assert.deepEqual(h.fw.failed[0].body, { error: "AI 를 부른 뒤 실패", retryable: false, cost_usd: 0.25 });
    const real = h.agent.api.complete;
    h.agent.api.complete = async () => { throw new Error("연결 끊김"); };
    h.fw.addJob("fetch_attachments", { bid_id: "R26BK0001-000" });
    await runOne(h.agent);
    h.agent.api.complete = real;
    assert.equal(h.fw.failed[1].body.cost_usd, 0.5);
  } finally { await h.close(); }
});

test("반복기: 하트비트가 cancel 을 주면 멈추고 아무것도 보내지 않는다", async () => {
  let aborted = false;
  const h = await setup({ heartbeatMs: 20, handlers: { compute_stats: (ctx) => new Promise((resolve) => {
    ctx.signal.addEventListener("abort", () => { aborted = true; resolve({ result: { late: true } }); });
  }) } });
  try {
    const id = h.fw.addJob("compute_stats", { yms: ["2026-11"] });
    h.fw.cancel.add(id);
    const r = await runOne(h.agent);
    assert.equal(aborted, true);
    assert.equal(r.canceled, true);
    assert.equal(h.fw.completed.length, 0);
    assert.equal(h.fw.failed.length, 0);
  } finally { await h.close(); }
});

test("반복기: ai_proposal 은 하나만, 동시 2개까지", async () => {
  const h = await setup({ handlers: { ai_proposal: () => new Promise(() => {}), compute_stats: () => new Promise(() => {}) } });
  try {
    await h.agent.hello();
    h.agent.running.set("x", { type: "ai_proposal", ac: new AbortController(), promise: Promise.resolve() });
    assert.deepEqual(h.agent.wantTypes(), ["compute_stats"]);
    h.agent.running.set("y", { type: "compute_stats", ac: new AbortController(), promise: Promise.resolve() });
    assert.equal(await h.agent.tick(), null, "자리가 없으면 claim 하지 않는다");
    h.agent.running.clear();
    h.fw.settings.ai_enabled = false;
    await h.agent.hello();
    assert.equal(h.agent.wantTypes().includes("ai_proposal"), false);
  } finally { h.agent.running.clear(); await h.close(); }
});

test("반복기: hello 409 → UpdateRequired, 코드 해시를 보낸다", async () => {
  const h = await setup({ codeHash: "abc" });
  try {
    h.fw.expectedHash = "zzz";
    await assert.rejects(h.agent.hello(), UpdateRequired);
    assert.equal(h.fw.hellos[0].code_hash, "abc");
    h.fw.expectedHash = "abc";
    await h.agent.hello();
    assert.equal(h.agent.settings.ai_engine, "mock");
  } finally { await h.close(); }
});

test("반복기: 비밀값은 메모리에, .env 키가 먼저", async () => {
  const h = await setup({ cfg: { G2B_SERVICE_KEY: "local-key-1234567" } });
  try {
    await h.agent.refreshSecrets();
    assert.equal(h.agent.secrets().G2B_SERVICE_KEY, "local-key-1234567");
    h.agent.cfg.G2B_SERVICE_KEY = "";
    assert.equal(h.agent.secrets().G2B_SERVICE_KEY, "g2b-test-key-abcdef");
  } finally { await h.close(); }
});

test("잠금: 하나만 돌고, 죽은 pid 의 잠금은 넘겨받는다", () => {
  const t = tmp();
  try {
    const f = join(t.dir, "agent.lock");
    const a = acquireLock(f, process.pid);
    assert.equal(a.ok, true);
    const b = acquireLock(f, process.pid + 1);
    assert.equal(b.ok, false);
    assert.equal(b.pid, process.pid);
    a.release();
    writeFileSync(f, "999999"); // 없는 pid
    const c = acquireLock(f, process.pid);
    assert.equal(c.ok, true);
    c.release();
  } finally { t.cleanup(); }
});
