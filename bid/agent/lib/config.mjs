// .env 읽기 (외부 패키지 없이). 값은 process.env 보다 .env 가 아니라, process.env 가 먼저다 (테스트에서 덮어쓰기 쉽게).
import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import os from "node:os";

export const AGENT_DIR = dirname(dirname(fileURLToPath(import.meta.url)));
export const VERSION = "1.0.0";

export function parseEnv(text) {
  const out = {};
  for (const raw of String(text).replace(/^﻿/, "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const i = line.indexOf("=");
    if (i < 1) continue;
    const k = line.slice(0, i).trim();
    let v = line.slice(i + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    if (/^[A-Z_][A-Z0-9_]*$/.test(k)) out[k] = v;
  }
  return out;
}

const DEFAULTS = {
  WORKER_URL: "https://ai-bidscan.com",
  AGENT_ID: "",
  MAX_CONCURRENCY: "2",
  POLL_MS: "15000",
  POLL_MAX_MS: "60000",
  HELLO_MS: "300000",
  SECRETS_MS: "21600000",
  HEARTBEAT_MS: "30000",
  WORK_DIR: "",
  LOG_DIR: "",
  DATA_DIR: "",
  CLAUDE_CLI_PATH: "",
  CLAUDE_CLI_VERSION: "",
  CLAUDE_SUBSCRIPTION_HOME: "",
  PYTHON: "",
  STEP_TIMEOUT_MS: "1200000",
  EXTRACT_TIMEOUT_MS: "120000",
  RSS_LIMIT_MB: "1536",
  ANTHROPIC_BASE_URL: "https://api.anthropic.com",
  G2B_BASE: "https://apis.data.go.kr",
  DEFENDER_PATH: "",
};

/** 설정을 만든다. envFile 이 없으면 AGENT_DIR/.env */
export function loadConfig({ envFile, overrides = {} } = {}) {
  const file = envFile || join(AGENT_DIR, ".env");
  const fromFile = existsSync(file) ? parseEnv(readFileSync(file, "utf8")) : {};
  const pick = (k) => overrides[k] ?? process.env["BIDAGENT_" + k] ?? fromFile[k] ?? process.env[k] ?? DEFAULTS[k] ?? "";
  const keys = new Set([...Object.keys(DEFAULTS), ...Object.keys(fromFile), ...Object.keys(overrides),
    "AGENT_TOKEN", "AGENT_SECRETS_TOKEN", "ANTHROPIC_API_KEY", "G2B_SERVICE_KEY"]);
  const c = {};
  for (const k of keys) c[k] = pick(k);
  c.AGENT_ID ||= `pc-${os.hostname().toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 30) || "agent"}`;
  c.WORK_DIR ||= join(AGENT_DIR, "work");
  c.LOG_DIR ||= join(AGENT_DIR, "logs");
  c.DATA_DIR ||= join(AGENT_DIR, "data");
  c.WORKER_URL = String(c.WORKER_URL).replace(/\/+$/, "");
  for (const k of ["MAX_CONCURRENCY", "POLL_MS", "POLL_MAX_MS", "HELLO_MS", "SECRETS_MS", "HEARTBEAT_MS", "STEP_TIMEOUT_MS", "EXTRACT_TIMEOUT_MS", "RSS_LIMIT_MB"]) c[k] = Number(c[k]) || Number(DEFAULTS[k]);
  return c;
}
