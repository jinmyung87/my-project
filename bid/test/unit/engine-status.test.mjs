// [WS2] /admin 기능 상태: CLI 를 골랐는데 에이전트가 못 쓰면 'API 키로 대신', mock 은 '시험 모드'
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeEnv } from "./db.mjs";
import { featureStatus } from "../../src/admin-settings.js";
import { previewHtml } from "../../src/features/proposals.js";
import { healthPage } from "../../src/admin-pages.js";

const set = (env, k, v) => env.DB.q("INSERT INTO settings (k, v, updated_at) VALUES (?, ?, 't') ON CONFLICT(k) DO UPDATE SET v=excluded.v", k, v);
const agent = (env, caps) => env.DB.q("INSERT INTO agents (id, host, version, code_hash, caps, last_seen) VALUES ('pc', 'PC', '1', '', ?, ?) ON CONFLICT(id) DO UPDATE SET caps=excluded.caps", JSON.stringify(caps), new Date().toISOString());

test("proposals status: cli+subscription without claude-cli-sub cap -> fallback note or dormant", async () => {
  const env = makeEnv({ files: true });
  set(env, "ai_enabled", "1"); set(env, "ai_engine", "cli"); set(env, "ai_cli_auth", "subscription");
  agent(env, ["ai_proposal"]);
  let p = (await featureStatus(env)).proposals;
  assert.equal(p.ready, false, "no CLI and no key -> dormant");
  assert.match(p.reason, /CLI 를 쓸 수 없고 API 키도 없음/);
  env.ANTHROPIC_API_KEY = "sk-ant-x";
  p = (await featureStatus(env)).proposals;
  assert.equal(p.ready, true);
  assert.match(p.note, /CLI 를 쓸 수 없어 API 키로 대신 돌립니다/);
  agent(env, ["ai_proposal", "claude-cli-sub"]);
  p = (await featureStatus(env)).proposals;
  assert.equal(p.ready, true); assert.equal(p.note, "");
  set(env, "ai_engine", "mock");
  p = (await featureStatus(env)).proposals;
  assert.equal(p.test, true); assert.match(p.note, /시험 모드/);
  const h = healthPage(env, new URL("https://x/admin"), { services: {}, agent: { state: "ok", agents: [{ id: "pc", caps: JSON.stringify(["ai_proposal", "claude-cli-sub"]), last_seen: new Date().toISOString() }] }, usage: [], features: { proposals: p }, logs: [], rows24: {}, bindings: {}, sizes: {}, rowsWritten: 0, jobs: {}, meta: {} });
  assert.ok(h.includes("시험 모드") && h.includes("claude-cli-sub"));
});

test("mock preview shows a test-result banner", () => {
  assert.ok(previewHtml({ summary_md: "x", engine: "mock" }).includes("시험용 가짜 결과"));
  assert.ok(!previewHtml({ summary_md: "x", engine: "api" }).includes("시험용 가짜 결과"));
});

test("agent row writes are counted per UTC day and month", async () => {
  const { countAgentWrites } = await import("../../src/agent-api.js");
  const env = makeEnv();
  await countAgentWrites(env, 150, new Date("2026-12-08T10:00:00Z"));
  await countAgentWrites(env, 50, new Date("2026-12-08T23:00:00Z"));
  const v = (k) => env.DB.q("SELECT v FROM meta WHERE k=?", k)[0]?.v;
  assert.equal(v("agent_rows_day"), "2026-12-08|200");
  await countAgentWrites(env, 7, new Date("2026-12-09T01:00:00Z"));
  assert.equal(v("agent_rows_day"), "2026-12-09|7");
  assert.equal(v("agent_rows_month"), "2026-12|207");
});
