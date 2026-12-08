#!/usr/bin/env node
// 자체 점검: 설치가 제대로 됐는지 표로 보여 준다 (명세 WS3 selftest).
//   node selftest.mjs          전체 점검 (Worker 연결·토큰·Defender 검사 포함)
//   node selftest.mjs --quick  이 PC 안에서만 (네트워크 없이)
//   node selftest.mjs --json   결과를 JSON 으로
// 끝 코드: 실패(FAIL)가 하나라도 있으면 1. 경고(WARN)는 0.
import { writeFileSync, mkdtempSync, rmSync, existsSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { loadConfig, VERSION } from "./lib/config.mjs";
import { sharedDir, codeHash, loadShared } from "./lib/shared.mjs";
import { probeCli } from "./lib/clicheck.mjs";
import { sqliteAvailable } from "./lib/mirror.mjs";
import { findDefender, defenderScan } from "./lib/defender.mjs";
import { runProc } from "./lib/proc.mjs";
import { WorkerApi } from "./lib/api.mjs";
import { PROMPT_FILES, PROMPT_DIR } from "./lib/prompts.mjs";
import { selectEngine } from "./engines/index.mjs";
import { SUBSCRIPTION_NOTICE } from "./engines/cli.mjs";

const quick = process.argv.includes("--quick");
const asJson = process.argv.includes("--json");
const rows = [];
const add = (item, state, detail = "") => rows.push({ item, state, detail: String(detail) });

const cfg = loadConfig();

// 1) Node
const [maj, min] = process.versions.node.split(".").map(Number);
add("Node 버전", maj > 22 || (maj === 22 && min >= 5) ? "OK" : "FAIL", `${process.versions.node} (22.5 이상 필요)`);
add("node:sqlite (통계용 로컬 사본)", (await sqliteAvailable()) ? "OK" : "WARN", (await sqliteAvailable()) ? "사용 가능" : "없음 → compute_stats 를 할 수 없습니다");
add("에이전트 버전", "OK", VERSION);

// 2) 공용 코드
const dir = sharedDir();
const shared = dir ? await loadShared(dir) : null;
const hash = codeHash(dir);
add("공용 코드(shared)", shared ? "OK" : "FAIL", shared ? dir : "없음 → update.ps1 을 실행해 주세요");
add("공용 코드 해시", hash ? "OK" : "FAIL", hash ? `${hash}  ← /admin/settings 의 '공용 코드 해시' 칸과 같아야 합니다` : "-");

// 3) 프롬프트 파일
const missing = PROMPT_FILES.filter((f) => !existsSync(join(PROMPT_DIR, f)));
add("프롬프트 파일", missing.length ? "WARN" : "OK", missing.length ? `없음: ${missing.join(", ")} (내장 최소 문구로 대신합니다)` : `${PROMPT_FILES.length}개 있음`);

// 4) Claude CLI
const probe = await probeCli(cfg).catch((e) => ({ cli: null, usable: false, usableSub: false, reason: e.message, version: "" }));
if (!probe.cli) add("Claude CLI", "WARN", "설치 안 됨 → 'cli' 엔진은 쓸 수 없습니다 ('api' 엔진은 됩니다)");
else {
  add("Claude CLI 버전", !cfg.CLAUDE_CLI_VERSION || cfg.CLAUDE_CLI_VERSION === probe.version ? "OK" : "FAIL", `${probe.version || "?"}${cfg.CLAUDE_CLI_VERSION ? ` (고정 ${cfg.CLAUDE_CLI_VERSION})` : ""} ${probe.cli.path}`);
  const f = probe.flags || {};
  add("CLI 옵션", probe.usable ? "OK" : "WARN", Object.entries({ "--bare": f.bare, "--tools": f.tools, "--disallowedTools": f.disallowed, "--no-session-persistence": f.noSession, "--append-system-prompt-file": f.appendFile, "--max-budget-usd": f.maxBudget, "--json-schema": f.jsonSchema, "--output-format": f.outputFormat }).map(([k, v]) => `${k}${v ? "✓" : "✗"}`).join(" "));
  if (cfg.CLAUDE_SUBSCRIPTION_HOME) add("구독 인증 폴더", existsSync(join(cfg.CLAUDE_SUBSCRIPTION_HOME, ".claude")) ? "OK" : "WARN", `${cfg.CLAUDE_SUBSCRIPTION_HOME}  — ${SUBSCRIPTION_NOTICE}`);
}

// 5) Python (선택)
if (cfg.PYTHON) {
  const r = await runProc({ cmd: cfg.PYTHON, args: ["-I", "-c", "import sys,importlib.metadata as m;print(sys.version.split()[0], m.version('pypdf'), m.version('olefile'))"], timeoutMs: 20000, rssLimitMb: 0 }).catch((e) => ({ code: -1, stdout: Buffer.from(""), stderr: e.message }));
  add("Python + pypdf/olefile", r.code === 0 ? "OK" : "WARN", r.code === 0 ? r.stdout.toString().trim() : `쓸 수 없음 (${String(r.stderr).split("\n").pop()}) → Node 추출기만 씁니다`);
} else add("Python (선택)", "WARN", "설정 안 됨 → Node 추출기만 씁니다 (PDF·HWP 품질이 조금 낮을 수 있습니다)");

// 6) Defender
const exe = findDefender(cfg.DEFENDER_PATH);
if (!exe) add("Defender (업로드 검사)", "WARN", "MpCmdRun.exe 없음 → 사용자 업로드 파일은 읽지 않습니다");
else if (quick) add("Defender (업로드 검사)", "OK", `${exe} (검사 시험은 --quick 에서 건너뜀)`);
else {
  const d = mkdtempSync(join(tmpdir(), "bidagent-st-"));
  try {
    const f = join(d, "clean.txt");
    writeFileSync(f, "selftest clean file");
    const s = await defenderScan(f, { exe, timeoutMs: 120000 });
    add("Defender (업로드 검사)", s.ok ? "OK" : "WARN", s.ok ? `${exe} 검사 가능` : `${s.detail} → 사용자 업로드 파일은 읽지 않습니다 [이 계정 권한 확인 필요]`);
  } finally { rmSync(d, { recursive: true, force: true }); }
}

// 7) Worker
let settings = {};
if (!quick) {
  if (!cfg.AGENT_TOKEN) add("AGENT_TOKEN", "FAIL", ".env 에 없습니다");
  else if (cfg.AGENT_SECRETS_TOKEN && cfg.AGENT_SECRETS_TOKEN === cfg.AGENT_TOKEN) add("AGENT_TOKEN / AGENT_SECRETS_TOKEN", "FAIL", "두 토큰이 같습니다 → Worker 가 에이전트 API 를 막습니다. 서로 다른 값으로 바꿔 주세요 (/admin/keys 의 '토큰 바꾸기')");
  else {
    const api = new WorkerApi({ baseUrl: cfg.WORKER_URL, token: cfg.AGENT_TOKEN, secretsToken: cfg.AGENT_SECRETS_TOKEN, agentId: cfg.AGENT_ID });
    try {
      const r = await api.hello({ version: VERSION, host: "selftest", code_hash: hash, caps: ["selftest"] });
      settings = r.settings || {};
      add("Worker 연결 + AGENT_TOKEN", "OK", `${cfg.WORKER_URL} (에이전트 ${cfg.AGENT_ID})`);
      add("코드 해시 일치", "OK", "Worker 가 받아들였습니다");
    } catch (e) {
      if (e.status === 409) add("코드 해시 일치", "FAIL", "Worker 가 다른 해시를 기대합니다 → /admin/settings 의 해시를 위 값으로 바꾸거나 update.ps1 실행");
      else add("Worker 연결 + AGENT_TOKEN", "FAIL", e.message);
    }
    if (cfg.AGENT_SECRETS_TOKEN) {
      try { const s = await api.secrets(); add("AGENT_SECRETS_TOKEN", "OK", `비밀값 ${Object.keys(s).length}개 받음 (${Object.keys(s).join(", ") || "없음"})`); settings._secrets = s; }
      catch (e) { add("AGENT_SECRETS_TOKEN", "FAIL", e.message); }
    } else add("AGENT_SECRETS_TOKEN", "WARN", ".env 에 없습니다 → 관리자 화면의 키를 받을 수 없습니다");
  }
}

// 8) AI 엔진 (지금 설정이면 무엇으로 돌까)
{
  const apiKey = cfg.ANTHROPIC_API_KEY || settings._secrets?.ANTHROPIC_API_KEY || "";
  const sel = selectEngine({ settings: { ai_engine: settings.ai_engine || "api", ai_cli_auth: settings.ai_cli_auth, ai_model: settings.ai_model }, cfg, apiKey, cli: probe.usable || probe.usableSub ? probe.cli : null, flags: probe.flags });
  add("AI 엔진", sel.engine ? "OK" : "WARN", sel.engine ? `${sel.name} / ${sel.model}${sel.reason ? ` (${sel.reason})` : ""}` : sel.reason);
  if (sel.notice) add("구독 인증 안내", "WARN", sel.notice);
}

if (asJson) console.log(JSON.stringify({ ok: !rows.some((r) => r.state === "FAIL"), code_hash: hash, rows }, null, 1));
else {
  const w = Math.max(...rows.map((r) => r.item.length)) + 2;
  console.log(`\n입찰알리미 PC 에이전트 자체 점검 ${quick ? "(빠른 점검)" : ""}\n`);
  for (const r of rows) console.log(`${r.state.padEnd(5)} ${r.item.padEnd(w)} ${r.detail}`);
  const fails = rows.filter((r) => r.state === "FAIL").length;
  console.log(`\n${fails ? `실패 ${fails}개. 위의 FAIL 줄을 먼저 고쳐 주세요.` : "필수 항목은 모두 통과했습니다."}\n`);
}
process.exit(rows.some((r) => r.state === "FAIL") ? 1 : 0);
