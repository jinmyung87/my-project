#!/usr/bin/env node
// 멈춘 에이전트 감시. 작업 스케줄러 BidAgentWatch 가 5분마다 실행한다.
// 에이전트 프로세스는 있는데 data\alive 가 30분 넘게 그대로면 그 프로세스를 끝낸다. run.cmd 가 10초 뒤 다시 켠다.
// 에이전트가 아예 꺼져 있으면 여기서는 아무것도 안 한다: BidAgent 작업이 5분마다 스스로 다시 시작한다.
import { readFileSync, statSync, appendFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { loadConfig } from "../lib/config.mjs";
import { pidAlive } from "../lib/lock.mjs";
import { readAlive, judge } from "../lib/alive.mjs";

const cfg = loadConfig();
const lockPath = join(cfg.DATA_DIR, "agent.lock");
let lockPid = NaN, lockMs = 0;
try { lockPid = Number(readFileSync(lockPath, "utf8").trim()); lockMs = statSync(lockPath).mtimeMs; } catch {}

const now = Date.now();
const r = judge({ now, lockPid, lockMs, aliveMs: readAlive(cfg.DATA_DIR), pidAlive });
if (r.kill) {
  let done = "끝냄";
  try { execFileSync("taskkill", ["/PID", String(lockPid), "/T", "/F"], { stdio: "ignore", windowsHide: true }); }
  catch (e) { done = `끝내지 못함: ${e.message}`; }
  try {
    mkdirSync(cfg.LOG_DIR, { recursive: true });
    appendFileSync(join(cfg.LOG_DIR, "watch.log"), `${new Date(now).toISOString()} pid ${lockPid} ${r.why} → ${done}\n`);
  } catch {}
  console.log(`pid ${lockPid}: ${r.why} → ${done}`);
} else if (process.argv.includes("--verbose")) {
  console.log(r.why);
}
