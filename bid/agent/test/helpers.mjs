// 시험 도우미: 임시 폴더, 가짜 Worker 에 붙은 Agent 만들기, 작업 하나 끝까지 돌리기.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadConfig } from "../lib/config.mjs";
import { initLog, log } from "../lib/log.mjs";
import { WorkerApi } from "../lib/api.mjs";
import { Agent } from "../lib/runner.mjs";
import { FakeWorker, TOKEN, SECRETS_TOKEN } from "./fake-worker.mjs";

initLog(join(tmpdir(), "bidagent-test-logs"), { silent: true });

export function tmp(prefix = "bidagent-") {
  const d = mkdtempSync(join(tmpdir(), prefix));
  return { dir: d, cleanup: () => { try { rmSync(d, { recursive: true, force: true }); } catch {} } };
}

export async function setup(opts = {}) {
  const fw = await new FakeWorker().start();
  const t = tmp();
  const cfg = loadConfig({
    envFile: join(t.dir, "none.env"),
    overrides: {
      WORKER_URL: fw.url, AGENT_TOKEN: TOKEN, AGENT_SECRETS_TOKEN: SECRETS_TOKEN, AGENT_ID: "test-agent",
      WORK_DIR: join(t.dir, "work"), DATA_DIR: join(t.dir, "data"), LOG_DIR: join(t.dir, "logs"),
      POLL_MS: "20", POLL_MAX_MS: "50", HEARTBEAT_MS: String(opts.heartbeatMs ?? 30), HELLO_MS: "600000", SECRETS_MS: "600000",
      ANTHROPIC_API_KEY: "", G2B_SERVICE_KEY: "", PYTHON: "", CLAUDE_CLI_PATH: "",
      ...(opts.cfg || {}),
    },
  });
  const api = new WorkerApi({ baseUrl: cfg.WORKER_URL, token: cfg.AGENT_TOKEN, secretsToken: cfg.AGENT_SECRETS_TOKEN, agentId: cfg.AGENT_ID });
  const agent = new Agent({ cfg, api, log, shared: opts.shared ?? null, codeHash: opts.codeHash ?? "", handlers: opts.handlers, fetchImpl: opts.fetchImpl, netOpts: opts.netOpts, defender: opts.defender, promptDir: opts.promptDir, cli: opts.cli });
  return {
    fw, cfg, api, agent, dir: t.dir,
    async close() { await agent.stop(); await fw.stop(); t.cleanup(); },
  };
}

/** 작업 하나를 받아 끝까지 돌린다. → runJob 결과 */
export async function runOne(agent) {
  if (!agent.lastHello) await agent.hello();
  if (!agent.lastSecrets) await agent.refreshSecrets();
  const job = await agent.tick();
  if (!job) return null;
  const entry = agent.running.get(job.id);
  return entry ? await entry.promise : null;
}
