#!/usr/bin/env node
// 입찰알리미 PC 에이전트 진입점. scripts/run.cmd 가 이 파일을 반복 실행한다.
// 종료 코드: 0 = 정상 종료 또는 이미 다른 에이전트가 돎, 1 = 오류(10초 뒤 다시 시작), 3 = 갱신 필요(10분 뒤 다시 시작)
import { join } from "node:path";
import { mkdirSync } from "node:fs";
import { loadConfig, AGENT_DIR, VERSION } from "./lib/config.mjs";
import { initLog, log, addSecret } from "./lib/log.mjs";
import { acquireLock } from "./lib/lock.mjs";
import { startAlive } from "./lib/alive.mjs";
import { WorkerApi } from "./lib/api.mjs";
import { Agent, UpdateRequired } from "./lib/runner.mjs";
import { loadShared, codeHash, sharedDir } from "./lib/shared.mjs";
import { promptDefaults } from "./lib/prompts.mjs";
import { probeCli } from "./lib/clicheck.mjs";

async function main() {
  const cfg = loadConfig();
  initLog(cfg.LOG_DIR);
  for (const k of ["AGENT_TOKEN", "AGENT_SECRETS_TOKEN", "ANTHROPIC_API_KEY", "G2B_SERVICE_KEY"]) addSecret(cfg[k]);
  for (const d of [cfg.WORK_DIR, cfg.DATA_DIR]) mkdirSync(d, { recursive: true });

  // 잠금 파일은 bidagent 가 쓸 수 있는 data\ 에 둔다 (코드 폴더는 읽기 전용)
  const lock = acquireLock(join(cfg.DATA_DIR, "agent.lock"));
  if (!lock.ok) { log.info("agent", `다른 에이전트가 이미 돌고 있습니다 (pid ${lock.pid}). 끝냅니다.`); return 0; }
  // 1분마다 data\alive 에 시각을 쓴다. 30분 넘게 안 쓰이면 scripts/watch.mjs 가 이 프로세스를 끝내고 run.cmd 가 다시 켠다
  startAlive(cfg.DATA_DIR);

  if (!cfg.AGENT_TOKEN) { log.error("agent", ".env 에 AGENT_TOKEN 이 없습니다. README-agent.md 를 보고 넣어 주세요."); lock.release(); return 1; }

  const dir = sharedDir();
  const shared = await loadShared(dir);
  const hash = codeHash(dir);
  if (!shared) log.warn("agent", "공용 코드(shared)를 찾지 못했습니다. 조달청 수집 작업은 받지 않습니다. update.ps1 을 실행해 주세요.");
  log.info("agent", `시작 v${VERSION} id=${cfg.AGENT_ID} shared=${dir || "없음"} hash=${hash.slice(0, 12)}`);

  const probe = await probeCli(cfg).catch((e) => ({ cli: null, flags: null, usable: false, usableSub: false, reason: e.message }));
  if (probe.cli) log.info("agent", `Claude CLI ${probe.version || "?"}: ${probe.usable ? "사용 가능" : probe.reason}`);
  const cli = { cli: probe.usable || probe.usableSub ? probe.cli : null, flags: probe.flags, usable: probe.usable, usableSub: probe.usableSub, version: probe.version };

  const api = new WorkerApi({ baseUrl: cfg.WORKER_URL, token: cfg.AGENT_TOKEN, secretsToken: cfg.AGENT_SECRETS_TOKEN, agentId: cfg.AGENT_ID });
  const agent = new Agent({ cfg, api, log, shared, codeHash: hash, cli });

  let exitCode = 0;
  const shutdown = async (sig) => { log.info("agent", `${sig} 받음. 작업을 멈추고 끝냅니다.`); await agent.stop(); lock.release(); process.exit(exitCode); };
  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGBREAK", () => shutdown("SIGBREAK"));

  try {
    await agent.hello();
    // 기본 프롬프트 파일을 Worker 에 알려 준다 (/admin/prompts 에서 기본값으로 보인다). 실패해도 계속
    for (const p of promptDefaults()) { try { await api.putPromptDefault(p.name, p.text); } catch (e) { log.warn("agent", `프롬프트 기본값 올리기 실패 ${p.name}: ${e.message}`); break; } }
    await agent.refreshSecrets();
    await agent.loop();
  } catch (e) {
    if (e instanceof UpdateRequired) { log.error("agent", e.message); exitCode = 3; }
    else { log.error("agent", `멈춤: ${e.stack || e.message}`); exitCode = 1; }
  }
  await agent.stop();
  lock.release();
  return exitCode;
}

main().then((c) => process.exit(c), (e) => { console.error(e); process.exit(1); });
