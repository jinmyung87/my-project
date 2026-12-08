import test from "node:test";
import assert from "node:assert/strict";
import { writeFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { buildArgs, buildEnv, parseCliOutput, detectFlags, flagsUsable, CliEngine, BUILTIN_TOOLS } from "../engines/cli.mjs";
import { buildRequest, ApiEngine, parseSse, FALLBACK_BETA, API_VERSION } from "../engines/api.mjs";
import { selectEngine } from "../engines/index.mjs";
import { costOf, readStepOutput, EngineError, splitDelimited } from "../engines/common.mjs";
import { spawnOptions } from "../lib/proc.mjs";
import { fillPrompt } from "../lib/prompts.mjs";
import { tmp } from "./helpers.mjs";

const HELP = "Usage: claude [options]\n  -p, --print\n  --bare  minimal mode\n  --model <model>\n  --tools <tools...>\n  --disallowedTools <tools...>\n  --no-session-persistence\n  --append-system-prompt-file <file>\n  --max-budget-usd <n>\n  --output-format <format>\n  --json-schema <schema>\n  --strict-mcp-config\n  --mcp-config <configs...>\n  --setting-sources <sources>\n  --permission-mode <mode>\n";

test("CLI 인자: --bare, 빈 --tools, 세션 저장 끔, 전체 모델 ID, 파일 경로는 system.md 만", () => {
  const sys = "C:\\bidagent\\work\\abc\\system.md";
  const a = buildArgs({ model: "claude-opus-5-5", systemFile: sys, budgetUsd: 3, auth: "api_key" });
  assert.equal(a[0], "--bare");
  assert.ok(a.includes("-p"));
  const ti = a.indexOf("--tools"); assert.ok(ti > 0); assert.equal(a[ti + 1], "");
  assert.ok(a.includes("--no-session-persistence"));
  assert.equal(a[a.indexOf("--model") + 1], "claude-opus-5-5");
  assert.equal(a[a.indexOf("--max-budget-usd") + 1], "3");
  assert.equal(a[a.indexOf("--output-format") + 1], "json");
  for (const x of a) {
    assert.ok(!/^(Read|Bash|Write|Edit)$/.test(x), `도구 이름 ${x}`);
    if (/[\\/]/.test(x)) assert.equal(x, sys, "system.md 말고 다른 경로 없음");
  }
  // --tools 가 없는 CLI: 모든 기본 도구 금지 목록
  const b = buildArgs({ model: "claude-sonnet-5-5", systemFile: sys, flags: { bare: true, tools: false, disallowed: true, noSession: true, maxBudget: true } });
  const list = b[b.indexOf("--disallowedTools") + 1].split(",");
  for (const t of ["Read", "Glob", "Grep", "Bash", "Edit", "Write", "WebFetch", "WebSearch", "Task", "NotebookEdit"]) assert.ok(list.includes(t), t);
  assert.deepEqual(list, [...BUILTIN_TOOLS, "mcp__*"]);
  // 모르는 모델은 기본값으로
  assert.equal(buildArgs({ model: "gpt-x", systemFile: sys })[buildArgs({ model: "gpt-x", systemFile: sys }).indexOf("--model") + 1], "claude-opus-5-5");
  // 구독 방식은 --bare 없음. 대신 MCP 를 비우고 설정 파일을 읽지 않는다
  const s = buildArgs({ systemFile: sys, auth: "subscription", flags: detectFlags(HELP) });
  assert.equal(s.includes("--bare"), false);
  assert.ok(s.includes("--strict-mcp-config"));
  assert.equal(s[s.indexOf("--mcp-config") + 1], JSON.stringify({ mcpServers: {} }));
  assert.equal(s[s.indexOf("--setting-sources") + 1], "");
  assert.equal(s[s.indexOf("--permission-mode") + 1], "default");
  assert.equal(s[s.indexOf("--disallowedTools") + 1], "mcp__*");
});

test("CLI env: 처음부터 새로, 작업 폴더 안의 설정 폴더, 운영자 경로·CLAUDE_* 상속 없음", () => {
  const job = "C:\\bidagent\\work\\job1";
  const base = { USERPROFILE: "C:\\Users\\owner", APPDATA: "C:\\Users\\owner\\AppData\\Roaming", CLAUDE_CONFIG_DIR: "C:\\Users\\owner\\.claude", ANTHROPIC_AUTH_TOKEN: "x", CLAUDE_CODE_USE_BEDROCK: "1", SystemRoot: "C:\\Windows", PATH: "C:\\Users\\owner\\bin;C:\\Windows" };
  const env = buildEnv({ jobDir: job, apiKey: "sk-ant-test", auth: "api_key", base });
  assert.equal(env.ANTHROPIC_API_KEY, "sk-ant-test");
  assert.ok(env.CLAUDE_CONFIG_DIR.startsWith(job));
  assert.ok(env.USERPROFILE.startsWith(job) && env.TEMP.startsWith(job) && env.APPDATA.startsWith(job) && env.LOCALAPPDATA.startsWith(job));
  assert.equal(env.ANTHROPIC_AUTH_TOKEN, undefined);
  assert.equal(env.CLAUDE_CODE_USE_BEDROCK, undefined);
  for (const v of Object.values(env)) assert.ok(!String(v).includes("C:\\Users\\owner"), `운영자 경로: ${v}`);
  assert.equal(env.DISABLE_AUTOUPDATER, "1");
  const sub = buildEnv({ jobDir: job, auth: "subscription", subscriptionHome: "C:\\bidagent\\subhome", base });
  assert.equal(sub.ANTHROPIC_API_KEY, undefined, "구독 방식은 API 키를 넣지 않는다");
  assert.ok(sub.CLAUDE_CONFIG_DIR.startsWith("C:\\bidagent\\subhome"));
});

test("자식 프로세스는 항상 shell:false", () => {
  const o = spawnOptions({ cwd: "x", env: {} });
  assert.equal(o.shell, false);
  assert.equal(o.windowsHide, true);
});

test("CLI 옵션 확인 (--help)", () => {
  const f = detectFlags(HELP);
  assert.equal(flagsUsable(f, "api_key").ok, true);
  const g = detectFlags(HELP.replace("--bare  minimal mode\n", "").replace("--no-session-persistence\n", ""));
  assert.deepEqual(flagsUsable(g, "api_key").missing, ["--bare", "--no-session-persistence"]);
  assert.deepEqual(flagsUsable(g, "subscription").missing, ["--no-session-persistence"]);
  const h = detectFlags(HELP.replace("--strict-mcp-config\n", ""));
  assert.deepEqual(flagsUsable(h, "subscription").missing, ["--strict-mcp-config/--mcp-config"], "구독 방식은 MCP 비우기 옵션이 필수");
  assert.equal(flagsUsable(h, "api_key").ok, true);
});

test("CLI 출력 읽기: 결과, 비용, 예산 초과", () => {
  const r = parseCliOutput(JSON.stringify({ type: "result", subtype: "success", result: "안녕", total_cost_usd: 0.12 }));
  assert.equal(r.text, "안녕"); assert.equal(r.cost_usd, 0.12);
  const s = parseCliOutput(JSON.stringify({ type: "result", subtype: "success", structured_output: { a: 1 }, total_cost_usd: 0 }));
  assert.deepEqual(s.json, { a: 1 });
  assert.throws(() => parseCliOutput(JSON.stringify({ type: "result", subtype: "error_max_budget_usd", is_error: true, total_cost_usd: 5 })), (e) => e.code === "budget" && e.cost_usd === 5);
  assert.throws(() => parseCliOutput("not json"), EngineError);
});

test("CLI 엔진: 가짜 CLI 를 shell 없이 돌리고 stdin 으로 프롬프트를 준다", async () => {
  const t = tmp();
  try {
    const fake = join(t.dir, "fake-cli.mjs");
    writeFileSync(fake, `let s="";process.stdin.on("data",d=>s+=d);process.stdin.on("end",()=>{require_check();process.stdout.write(JSON.stringify({type:"result",subtype:"success",result:JSON.stringify({args:process.argv.slice(2),env:{cfg:process.env.CLAUDE_CONFIG_DIR,key:process.env.ANTHROPIC_API_KEY,home:process.env.USERPROFILE},stdin:s.length,cwd:process.cwd()}),total_cost_usd:0.01}))});function require_check(){}`);
    const eng = new CliEngine({ cli: { cmd: process.execPath, pre: [fake] }, flags: detectFlags(HELP), auth: "api_key", apiKey: "sk-ant-zzz", budgetUsd: 2 });
    const r = await eng.run({ model: "claude-haiku-5-5", system: "시스템", context: "자료", instruction: "지시", jobDir: t.dir, step: "01_analyze" });
    const o = JSON.parse(r.text);
    assert.equal(o.env.key, "sk-ant-zzz");
    assert.ok(o.env.cfg.startsWith(t.dir));
    assert.ok(o.stdin > 0);
    assert.ok(o.cwd.startsWith(t.dir));
    assert.equal(readFileSync(join(t.dir, "system.md"), "utf8"), "시스템");
    assert.ok(o.args.includes("--bare"));
    assert.equal(r.cost_usd, 0.01);
  } finally { t.cleanup(); }
});

test("API 요청: 캐시 표시, adaptive thinking, effort, 대체 모델 beta", () => {
  const { body, headers } = buildRequest({ model: "claude-opus-5-5", system: "S", context: "RFP 본문", instruction: "지시" });
  assert.equal(body.stream, true);
  assert.deepEqual(body.thinking, { type: "adaptive" });
  assert.equal(body.output_config.effort, "high");
  assert.equal(body.system[0].cache_control.type, "ephemeral");
  assert.equal(body.messages[0].content[0].cache_control.type, "ephemeral");
  assert.equal(body.messages[0].content[1].text, "지시");
  assert.equal(body.fallbacks, "default");
  assert.equal(headers["anthropic-beta"], FALLBACK_BETA);
  assert.equal(headers["anthropic-version"], API_VERSION);
  const h = buildRequest({ model: "claude-haiku-5-5", system: "S", instruction: "x" });
  assert.equal(h.body.fallbacks, undefined);
  assert.equal(h.body.messages[0].content.length, 1);
});

function sseFetch(events, status = 200) {
  return async () => {
    const text = events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join("");
    const enc = new TextEncoder().encode(text);
    const body = (async function* () { yield enc.subarray(0, 37); yield enc.subarray(37); })();
    return { status, body, json: async () => ({ error: { type: "x" } }) };
  };
}

test("API 엔진: 스트림 읽기, 비용 계산, 거절·잘림 처리", async () => {
  const ok = [
    { type: "message_start", message: { model: "claude-sonnet-5-5", usage: { input_tokens: 1000, cache_read_input_tokens: 2000, output_tokens: 1 } } },
    { type: "content_block_start", index: 0, content_block: { type: "thinking", thinking: "" } },
    { type: "content_block_delta", index: 0, delta: { type: "thinking_delta", thinking: "생각" } },
    { type: "content_block_start", index: 1, content_block: { type: "text", text: "" } },
    { type: "content_block_delta", index: 1, delta: { type: "text_delta", text: "{\"a\":" } },
    { type: "content_block_delta", index: 1, delta: { type: "text_delta", text: "1}" } },
    { type: "message_delta", delta: { stop_reason: "end_turn" }, usage: { output_tokens: 500 } },
    { type: "message_stop" },
  ];
  const e = new ApiEngine({ apiKey: "sk-ant-test", fetchImpl: sseFetch(ok), sleep: async () => {} });
  const r = await e.run({ model: "claude-sonnet-5-5", system: "s", instruction: "i" });
  assert.equal(r.text, "{\"a\":1}");
  assert.equal(r.stop_reason, "end_turn");
  assert.ok(Math.abs(r.cost_usd - costOf("claude-sonnet-5-5", { input_tokens: 1000, cache_read_input_tokens: 2000, output_tokens: 500 })) < 1e-9);
  const refuse = [ok[0], { type: "message_delta", delta: { stop_reason: "refusal" }, usage: { output_tokens: 5 } }];
  await assert.rejects(new ApiEngine({ apiKey: "k", fetchImpl: sseFetch(refuse) }).run({ instruction: "x" }), (err) => err.code === "refusal" && err.cost_usd > 0);
  const trunc = [ok[0], { type: "message_delta", delta: { stop_reason: "max_tokens" }, usage: { output_tokens: 5 } }];
  await assert.rejects(new ApiEngine({ apiKey: "k", fetchImpl: sseFetch(trunc) }).run({ instruction: "x" }), (err) => err.code === "truncated");
  let calls = 0;
  const busy = async () => { calls++; return { status: 529, json: async () => ({}) }; };
  await assert.rejects(new ApiEngine({ apiKey: "k", fetchImpl: busy, sleep: async () => {}, maxTries: 3 }).run({ instruction: "x" }), (err) => err.code === "rate");
  assert.equal(calls, 3);
  await assert.rejects(new ApiEngine({ apiKey: "" }).run({ instruction: "x" }), (err) => err.code === "auth");
  assert.equal(parseSse("event: a\ndata: {\"x\":1}\n\nevent: b\ndata: {").rest, "event: b\ndata: {");
});

test("엔진 고르기: api / cli(두 인증) / mock / 대체", () => {
  const cli = { cmd: "node", pre: ["cli.js"] };
  const flags = detectFlags(HELP);
  assert.equal(selectEngine({ settings: { ai_engine: "api" }, apiKey: "k" }).name, "api");
  assert.equal(selectEngine({ settings: { ai_engine: "api" }, apiKey: "" }).engine, null);
  assert.equal(selectEngine({ settings: { ai_engine: "cli", ai_cli_auth: "api_key" }, apiKey: "k", cli, flags }).name, "cli:api_key");
  const sub = selectEngine({ settings: { ai_engine: "cli", ai_cli_auth: "subscription" }, apiKey: "", cli, flags });
  assert.equal(sub.name, "cli:subscription");
  assert.match(sub.notice, /허용하지 않습니다/);
  assert.equal(selectEngine({ settings: { ai_engine: "cli" }, apiKey: "k", cli: null, flags: null }).name, "api", "CLI 가 없으면 API 로");
  assert.equal(selectEngine({ settings: { ai_engine: "cli" }, apiKey: "", cli: null }).engine, null);
  assert.equal(selectEngine({ settings: { ai_engine: "mock" } }).name, "mock");
  assert.equal(selectEngine({ settings: { ai_model: "claude-haiku-5-5" }, apiKey: "k" }).model, "claude-haiku-5-5");
});

test("단계 출력 읽기와 프롬프트 채우기", () => {
  assert.deepEqual(readStepOutput("01_analyze", "```json\n{\"meta\":{},\"requirements\":[]}\n```").json, { meta: {}, requirements: [] });
  assert.throws(() => readStepOutput("02_outline", "{\"x\":1}"), (e) => e.code === "format");
  const d = splitDelimited("## 절\n본문\n<!-- LEDGER_DELTA -->\n```json\n{\"a\":1}\n```", "LEDGER_DELTA");
  assert.equal(d.md, "## 절\n본문"); assert.deepEqual(d.meta, { a: 1 });
  const big = "가".repeat(3000);
  const f = fillPrompt("RFP:\n{{RFP_TEXT}}\n짧음:{{LENGTH_SCALE}} 없음:{{NOPE}}", { RFP_TEXT: big, LENGTH_SCALE: "1.0" });
  assert.match(f.context, /=== RFP_TEXT ===/);
  assert.ok(!f.instruction.includes(big));
  assert.match(f.instruction, /짧음:1\.0 없음:$/);
});
