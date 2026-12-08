// Claude Code CLI 확인 (명세 3.5): 시작할 때마다 --version 과 --help 를 본다.
//   - CLAUDE_CLI_VERSION 이 있으면 그 버전과 같아야 한다 (고정 버전)
//   - --help 에 필요한 옵션이 모두 있어야 한다 (flagsUsable)
// 결과가 usable=false 면 hello 의 caps 에 claude-cli 를 넣지 않고, 제안서는 API 엔진으로 내려간다.
import { tmpdir } from "node:os";
import { runProc } from "./proc.mjs";
import { resolveCli, detectFlags, flagsUsable } from "../engines/cli.mjs";
import { AGENT_DIR } from "./config.mjs";

/** → { cli, flags, version, usable, usableSub, missing, reason } */
export async function probeCli(cfg, { agentDir = AGENT_DIR, run = runProc } = {}) {
  const cli = resolveCli(cfg, agentDir);
  if (!cli) return { cli: null, flags: null, version: "", usable: false, usableSub: false, missing: ["CLI 미설치"], reason: "Claude CLI 가 설치되어 있지 않습니다" };
  const env = { PATH: process.env.PATH || "", SYSTEMROOT: process.env.SYSTEMROOT || process.env.SystemRoot || "", TEMP: tmpdir(), TMP: tmpdir(), DISABLE_AUTOUPDATER: "1" };
  const v = await run({ cmd: cli.cmd, args: [...cli.pre, "--version"], env, timeoutMs: 30000, rssLimitMb: 2048 });
  const version = (v.stdout.toString("utf8").match(/\d+\.\d+\.\d+/) || [""])[0];
  const h = await run({ cmd: cli.cmd, args: [...cli.pre, "--help"], env, timeoutMs: 30000, rssLimitMb: 2048 });
  const flags = detectFlags(h.stdout.toString("utf8") + "\n" + h.stderr.toString("utf8"));
  const a = flagsUsable(flags, "api_key"), s = flagsUsable(flags, "subscription");
  const pinOk = !cfg.CLAUDE_CLI_VERSION || cfg.CLAUDE_CLI_VERSION === version;
  const missing = [...a.missing, ...(pinOk ? [] : [`버전 ${version} ≠ 고정 ${cfg.CLAUDE_CLI_VERSION}`])];
  return { cli, flags, version, usable: a.ok && pinOk, usableSub: s.ok && pinOk, missing, reason: missing.length ? `CLI 를 쓸 수 없습니다: ${missing.join(", ")}` : "" };
}
