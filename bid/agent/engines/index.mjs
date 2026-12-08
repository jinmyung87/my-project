// 엔진 고르기. /admin/settings 의 값(hello 로 받음)을 따른다.
//   ai_engine = "api"  → Messages API (운영자 API 키)
//   ai_engine = "cli"  → Claude Code CLI. ai_cli_auth = "api_key" (--bare + 키) | "subscription" (운영자 구독 로그인)
//   ai_engine = "mock" 또는 환경변수 AI_MOCK=1 → 시험 엔진
// CLI 를 고를 수 없으면 (설치 안 됨, 필요한 옵션 없음) 키가 있을 때 api 로 내려가고, 없으면 "엔진 없음".
import { ApiEngine } from "./api.mjs";
import { CliEngine, flagsUsable, SUBSCRIPTION_NOTICE } from "./cli.mjs";
import { MockEngine } from "./mock.mjs";
import { DEFAULT_MODEL, MODELS } from "./common.mjs";

/**
 * → { engine, name, model, reason, notice }  (engine 이 null 이면 reason 에 이유)
 * ctx: { settings, cfg, apiKey, cli: { path, cmd, pre } | null, flags, log, fetchImpl }
 */
export function selectEngine({ settings = {}, cfg = {}, apiKey = "", cli = null, flags = null, log = null, fetchImpl } = {}) {
  const model = MODELS.includes(settings.ai_model) ? settings.ai_model : DEFAULT_MODEL;
  const want = process.env.AI_MOCK === "1" ? "mock" : String(settings.ai_engine || "api");
  if (want === "mock") return { engine: new MockEngine(), name: "mock", model: "mock", reason: "" };
  const api = () => new ApiEngine({ apiKey, baseUrl: cfg.ANTHROPIC_BASE_URL || "https://api.anthropic.com", fetchImpl });
  if (want === "cli") {
    const auth = settings.ai_cli_auth === "subscription" ? "subscription" : "api_key";
    const usable = cli && flags ? flagsUsable(flags, auth) : { ok: false, missing: [cli ? "옵션 확인 실패" : "CLI 미설치"] };
    const authOk = auth === "subscription" || !!apiKey;
    if (usable.ok && authOk) {
      const engine = new CliEngine({ cli, flags, auth, apiKey: auth === "api_key" ? apiKey : "", subscriptionHome: cfg.CLAUDE_SUBSCRIPTION_HOME || "",
        stepTimeoutMs: cfg.STEP_TIMEOUT_MS, budgetUsd: Number(settings.ai_step_budget_usd) || 0, log, gitBash: cfg.CLAUDE_CODE_GIT_BASH_PATH || "" });
      return { engine, name: `cli:${auth}`, model, reason: "", notice: auth === "subscription" ? SUBSCRIPTION_NOTICE : "" };
    }
    const why = !usable.ok ? `CLI 를 쓸 수 없습니다 (${usable.missing.join(", ")})` : "CLI(API 키 방식)에 쓸 키가 없습니다";
    if (apiKey) { log?.warn("engine", `${why}. API 엔진으로 대신 돌립니다.`); return { engine: api(), name: "api", model, reason: why }; }
    return { engine: null, name: "none", model, reason: `${why}. API 키도 없어 AI 엔진이 없습니다.` };
  }
  if (!apiKey) return { engine: null, name: "none", model, reason: "Anthropic API 키가 없습니다 (/admin/keys 에 넣어 주세요)" };
  return { engine: api(), name: "api", model, reason: "" };
}
