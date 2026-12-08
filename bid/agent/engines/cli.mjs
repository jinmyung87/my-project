// CLI 엔진: Claude Code CLI 를 "claude -p" 로 한 단계씩 부른다 (명세 3.5).
// 인증 방식 두 가지 (관리자가 /admin/settings 에서 고른다: ai_cli_auth)
//   api_key      : --bare + 자식 env 의 ANTHROPIC_API_KEY. 작업 폴더 안의 빈 설정만 본다.
//   subscription : 운영자가 미리 로그인해 둔 Claude 구독. --bare 없음, 로그인 정보가 있는 폴더(CLAUDE_SUBSCRIPTION_HOME)를 쓴다.
//                  Anthropic 의 Claude Code 법적 고지는 Free/Pro/Max 요금제 인증으로 다른 사람(고객)의 요청을 대신
//                  처리하는 것을 허용하지 않는다. 선택은 운영자가 한다. 에이전트는 막지 않고, 쓸 때마다 로그에 경고를 남긴다.
// 공통 안전 장치
//   - 모델에게 도구를 주지 않는다 (--tools "" , 안 되면 --disallowedTools 로 모든 기본 도구)
//   - MCP·커넥터·훅을 읽지 않는다: --strict-mcp-config + 빈 --mcp-config, --setting-sources "" (사용자·프로젝트 설정 안 읽음),
//     --permission-mode default + --disallowedTools "mcp__*" (두 번째 안전 장치). 구독 방식은 운영자 로그인 폴더를 쓰므로 앞의 둘이 필수.
//     자식 env 에 ENABLE_CLAUDEAI_MCP_SERVERS=false 도 넣어 claude.ai 커넥터를 끈다.
//   - shell:false 로 node + cli.js (또는 claude.exe) 를 직접 실행
//   - env 는 처음부터 새로 만든다: 운영자 프로필·CLAUDE_* 상속 없음
//   - 작업 폴더는 work\<jobId>\ (끝나면 지운다), 단계 시간 한도 20분 → 프로세스 트리 종료
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join, dirname, parse as parsePath } from "node:path";
import { runProc } from "../lib/proc.mjs";
import { joinPrompt } from "../lib/prompts.mjs";
import { EngineError, DEFAULT_MODEL, MODELS, parseJsonLoose } from "./common.mjs";

export const BUILTIN_TOOLS = ["Agent", "Task", "Bash", "BashOutput", "KillShell", "Edit", "MultiEdit", "Write", "Read", "Glob", "Grep", "LS",
  "NotebookEdit", "NotebookRead", "WebFetch", "WebSearch", "TodoWrite", "ExitPlanMode", "SlashCommand", "Skill", "ListMcpResourcesTool", "ReadMcpResourceTool"];
export const REQUIRED_FLAGS = ["-p", "--model", "--output-format", "--append-system-prompt-file", "--no-session-persistence"];
export const EMPTY_MCP = JSON.stringify({ mcpServers: {} });
export const SUBSCRIPTION_NOTICE = "구독 인증(subscription) 사용 중: Anthropic 의 Claude Code 법적 고지는 Free/Pro/Max 요금제 인증으로 다른 사람의 요청을 대신 처리하는 것을 허용하지 않습니다. 운영자 판단으로 켠 설정입니다.";

/** 설치된 CLI 실행 파일 찾기. → { cmd, pre: [cli.js] } | null */
export function resolveCli(cfg = {}, agentDir = "") {
  const cands = [];
  if (cfg.CLAUDE_CLI_PATH) cands.push(cfg.CLAUDE_CLI_PATH);
  if (agentDir) {
    cands.push(join(agentDir, "cli", "node_modules", "@anthropic-ai", "claude-code", "cli.js"));
    cands.push(join(agentDir, "cli", "node_modules", "@anthropic-ai", "claude-code", "bin", "claude.exe"));
  }
  for (const p of cands) {
    if (!p || !existsSync(p)) continue;
    if (/\.(m?js|cjs)$/i.test(p)) return { cmd: process.execPath, pre: [p], path: p };
    return { cmd: p, pre: [], path: p };
  }
  return null;
}

/** --help 글 → 쓸 수 있는 기능 */
export function detectFlags(helpText) {
  const h = String(helpText || "");
  const has = (f) => new RegExp(`(^|[\\s,])${f.replace(/[-]/g, "\\-")}(?![\\w-])`, "m").test(h);
  return {
    bare: has("--bare"), tools: has("--tools"), disallowed: has("--disallowedTools") || has("--disallowed-tools"),
    jsonSchema: has("--json-schema"), noSession: has("--no-session-persistence"), maxBudget: has("--max-budget-usd"),
    appendFile: has("--append-system-prompt-file"), model: has("--model"), outputFormat: has("--output-format"),
    strictMcp: has("--strict-mcp-config"), mcpConfig: has("--mcp-config"), settingSources: has("--setting-sources"), permissionMode: has("--permission-mode"),
  };
}

/** 이 CLI 로 제안서를 돌릴 수 있는지. → { ok, missing:[] } */
export function flagsUsable(f, auth = "api_key") {
  const missing = [];
  if (auth === "api_key" && !f.bare) missing.push("--bare");
  // 구독 방식은 운영자 로그인 폴더의 MCP·커넥터가 따라올 수 있으므로 MCP 를 비우는 옵션이 꼭 있어야 한다
  if (auth === "subscription" && !(f.strictMcp && f.mcpConfig)) missing.push("--strict-mcp-config/--mcp-config");
  if (!f.tools && !f.disallowed) missing.push("--tools/--disallowedTools");
  if (!f.noSession) missing.push("--no-session-persistence");
  if (!f.appendFile) missing.push("--append-system-prompt-file");
  if (!f.model) missing.push("--model");
  if (!f.outputFormat) missing.push("--output-format");
  return { ok: !missing.length, missing };
}

/**
 * 인자 목록 (시험이 직접 검사). system.md 경로 말고는 파일 경로를 넣지 않는다.
 * flags: detectFlags 결과 (없으면 모두 있다고 본다)
 */
export function buildArgs({ model = DEFAULT_MODEL, systemFile, budgetUsd = 0, schema = null, auth = "api_key", flags = null }) {
  const f = flags || { bare: true, tools: true, disallowed: true, jsonSchema: true, noSession: true, maxBudget: true, strictMcp: true, mcpConfig: true, settingSources: true, permissionMode: true };
  if (!MODELS.includes(model)) model = DEFAULT_MODEL;
  const a = [];
  if (auth === "api_key") a.push("--bare");
  a.push("-p", "--model", model);
  if (f.tools) a.push("--tools", "");
  if (f.tools && f.disallowed) a.push("--disallowedTools", "mcp__*");
  else if (!f.tools) a.push("--disallowedTools", [...BUILTIN_TOOLS, "mcp__*"].join(","));
  if (f.strictMcp && f.mcpConfig) a.push("--strict-mcp-config", "--mcp-config", EMPTY_MCP);
  if (f.settingSources) a.push("--setting-sources", "");
  if (f.permissionMode) a.push("--permission-mode", "default");
  a.push("--no-session-persistence");
  a.push("--append-system-prompt-file", systemFile);
  if (budgetUsd > 0 && f.maxBudget) a.push("--max-budget-usd", String(budgetUsd));
  a.push("--output-format", "json");
  if (schema && f.jsonSchema) a.push("--json-schema", JSON.stringify(schema));
  return a;
}

/** 자식 env (처음부터 새로). 운영자 프로필·CLAUDE_*·ANTHROPIC_AUTH_TOKEN 을 물려주지 않는다 */
export function buildEnv({ jobDir, apiKey = "", auth = "api_key", subscriptionHome = "", gitBash = "", base = process.env }) {
  const sysRoot = base.SystemRoot || base.SYSTEMROOT || "C:\\Windows";
  const isWin = process.platform === "win32";
  const sep = isWin ? ";" : ":";
  const pathDirs = isWin ? [join(sysRoot, "System32"), sysRoot, join(sysRoot, "System32", "Wbem")] : ["/usr/bin", "/bin"];
  pathDirs.push(dirname(process.execPath));
  const home = auth === "subscription" && subscriptionHome ? subscriptionHome : join(jobDir, ".home");
  const env = {
    PATH: pathDirs.join(sep),
    SYSTEMROOT: sysRoot, SystemRoot: sysRoot,
    TEMP: join(jobDir, ".tmp"), TMP: join(jobDir, ".tmp"),
    USERPROFILE: home, HOME: home,
    APPDATA: join(home, "AppData", "Roaming"), LOCALAPPDATA: join(home, "AppData", "Local"),
    HOMEDRIVE: parsePath(home).root.replace(/[\\/]+$/, ""), HOMEPATH: home.slice(parsePath(home).root.length - 1),
    CLAUDE_CONFIG_DIR: auth === "subscription" && subscriptionHome ? join(subscriptionHome, ".claude") : join(jobDir, ".cfg"),
    DISABLE_AUTOUPDATER: "1",
    DISABLE_TELEMETRY: "1",
    DISABLE_ERROR_REPORTING: "1",
    ENABLE_CLAUDEAI_MCP_SERVERS: "false",
  };
  if (auth === "api_key") env.ANTHROPIC_API_KEY = apiKey;
  if (gitBash) env.CLAUDE_CODE_GIT_BASH_PATH = gitBash;
  return env;
}

/** CLI 의 --output-format json 출력 → { text, json, cost_usd } */
export function parseCliOutput(stdout) {
  const t = String(stdout || "").trim();
  let o = parseJsonLoose(t);
  if (Array.isArray(o)) o = o.reverse().find((x) => x && x.type === "result") || null;
  if (!o) throw new EngineError("cli", "CLI 출력이 JSON 이 아닙니다", { retryable: true });
  const cost = Number(o.total_cost_usd ?? o.cost_usd ?? 0) || 0;
  if (o.is_error || (o.subtype && o.subtype !== "success")) {
    const why = String(o.subtype || "error");
    const budget = /budget/i.test(why);
    throw Object.assign(new EngineError(budget ? "budget" : "cli", budget ? "단계 예산(ai_step_budget_usd)을 넘었습니다" : `CLI 오류: ${why} ${String(o.result || "").slice(0, 120)}`, { retryable: !budget }), { cost_usd: cost });
  }
  const json = o.structured_output && typeof o.structured_output === "object" ? o.structured_output : null;
  return { text: json ? JSON.stringify(json) : String(o.result ?? ""), json, cost_usd: cost };
}

export class CliEngine {
  /**
   * opts: { cli: resolveCli 결과, flags, auth, apiKey, subscriptionHome, gitBash, stepTimeoutMs, rssLimitMb, budgetUsd, log }
   */
  constructor(opts = {}) {
    this.name = "cli";
    this.o = opts;
    this.parallel = 1; // CLI 는 한 번에 하나씩 (명세 3.6)
  }

  async run({ model, system, context, instruction, signal, jobDir, step = "step", schema = null }) {
    const o = this.o;
    if (!o.cli) throw new EngineError("unavailable", "Claude CLI 가 설치되어 있지 않습니다");
    if (o.auth === "api_key" && !o.apiKey) throw new EngineError("auth", "CLI(API 키 방식)에 쓸 Anthropic API 키가 없습니다");
    if (o.auth === "subscription") o.log?.warn("cli", SUBSCRIPTION_NOTICE);
    const dir = join(jobDir, `cli-${step}-${Date.now().toString(36)}`);
    for (const d of [dir, join(jobDir, ".tmp"), join(jobDir, ".home", "AppData", "Roaming"), join(jobDir, ".home", "AppData", "Local"), join(jobDir, ".cfg")]) mkdirSync(d, { recursive: true });
    const systemFile = join(jobDir, "system.md");
    writeFileSync(systemFile, String(system || ""), "utf8");
    const args = [...o.cli.pre, ...buildArgs({ model, systemFile, budgetUsd: o.budgetUsd, schema, auth: o.auth, flags: o.flags })];
    const env = buildEnv({ jobDir, apiKey: o.apiKey, auth: o.auth, subscriptionHome: o.subscriptionHome, gitBash: o.gitBash });
    const r = await runProc({ cmd: o.cli.cmd, args, cwd: dir, env, input: joinPrompt({ context, instruction }), timeoutMs: o.stepTimeoutMs || 20 * 60 * 1000, rssLimitMb: o.rssLimitMb ?? 4096, signal });
    if (r.killedFor === "abort") throw new EngineError("aborted", "취소됨");
    if (r.killedFor === "timeout") throw new EngineError("cli", "단계 시간 한도(20분)를 넘었습니다", { retryable: true });
    if (r.killedFor) throw new EngineError("cli", `CLI 를 멈췄습니다: ${r.killedFor}`, { retryable: true });
    const out = parseCliOutput(r.stdout.toString("utf8"));
    return { text: out.text, json: out.json, cost_usd: out.cost_usd, model, stop_reason: "end_turn" };
  }
}
