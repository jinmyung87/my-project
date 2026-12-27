// [AI 공고 요약] 지금 요약을 만들어 드릴 수 있는지 판정하는 한 곳. 매시 표시(has.js), 요청 처리, /admin 상태가 같은 기준을 쓴다.
// 필요한 것: 기능 켜짐(기본은 꺼짐) + AI 사용 켜짐 + 최근에 연결된 적 있는 요약용 PC 에이전트(코드 해시가 맞아 일을 받을 수 있는 것) + 쓸 수 있는 엔진(키).
// 파일 저장소(FILES)는 없어도 된다: 첨부는 에이전트 PC 에 남아 있다 (여러 대로 나눠 돌릴 때만 있어야 한다).
import { siteIsLocal } from "./http.js";

// PC 가 밤이나 주말에 꺼져 있어도 요청은 받는다. 대신 이만큼 소식이 없으면 받지 않고, 이만큼 기다린 요청은 끝낸다
export const SUMMARY_WAIT_H = 48;
export const SUMMARY_CAP = "ai_summary"; // hello 의 caps 에 이 이름이 있는 에이전트만 요약을 만들 수 있다
export const GATE_KEYS = ["feat_summary", "ai_enabled", "ai_engine", "ai_cli_auth", "agent_code_hash"];
const CLI_CAP = { api_key: "claude-cli", subscription: "claude-cli-sub" };

/** 에이전트가 가져야 하는 코드 해시 ("" = 확인하지 않음). 환경 변수가 설정값보다 먼저다. 다른 해시의 에이전트는 hello 에서 409 를 받고 일을 받지 못한다 */
export const wantedHash = (env, setting) => [env?.AGENT_CODE_HASH, setting].map((h) => String(h || "").toLowerCase()).find((h) => /^[0-9a-f]{64}$/.test(h)) || "";

/** 판정에 쓰는 질의 세 개. batch 하나로 보낸다 */
export const gateStmts = (DB) => [
  DB.prepare(`SELECT k, v FROM settings WHERE k IN (${GATE_KEYS.map((k) => `'${k}'`).join(",")})`),
  DB.prepare("SELECT caps, last_seen, code_hash FROM agents ORDER BY last_seen DESC LIMIT 10"),
  DB.prepare("SELECT 1 AS x FROM settings_secrets WHERE name='ANTHROPIC_API_KEY'"),
];

/** gateStmts 의 결과(행 배열 세 개) → { on, ready, reason, mock, away }. reason 은 관리자에게 보이는 말, away: 에이전트가 지금은 꺼져 있음(15분 넘게 소식 없음) */
export function gateOf(env, [settings = [], agents = [], secret = []], now = new Date()) {
  const s = Object.fromEntries(settings.map((r) => [r.k, r.v])), missing = [];
  const on = s.feat_summary === "1", engine = s.ai_engine || "api", mock = engine === "mock";
  // 거절(409)당한 에이전트도 last_seen·caps 는 갱신된다: 코드 해시가 맞는 것만 센다
  const want = wantedHash(env, s.agent_code_hash), fits = (a) => !want || a.code_hash === want;
  const recent = agents.filter((a) => { const age = now.getTime() - Date.parse(a.last_seen || ""); return Number.isFinite(age) && age < SUMMARY_WAIT_H * 3600e3; });
  const live = recent.filter(fits)
    .map((a) => { try { const c = JSON.parse(a.caps || "[]"); return Array.isArray(c) ? c.map(String) : []; } catch { return []; } })
    .filter((c) => c.includes(SUMMARY_CAP));
  const away = !agents.some((a) => fits(a) && now.getTime() - Date.parse(a.last_seen || "") < 15 * 60e3 && String(a.caps || "").includes(`"${SUMMARY_CAP}"`));
  if (s.ai_enabled !== "1") missing.push("AI 사용 꺼짐");
  if (!live.length) missing.push(recent.some((a) => !fits(a)) ? "에이전트 코드 해시가 다름 (PC 에서 update.ps1 을 실행하거나 설정의 코드 해시를 확인)" : `요약을 만들 수 있는 PC 에이전트가 최근 ${SUMMARY_WAIT_H}시간 안에 연결되지 않음`);
  const key = secret.length > 0 || !!String(env?.ANTHROPIC_API_KEY || "").trim();
  const cliAuth = s.ai_cli_auth === "subscription" ? "subscription" : "api_key";
  const cliOk = engine === "cli" && live.some((c) => c.includes(CLI_CAP[cliAuth]));
  if (mock) { if (!siteIsLocal(env)) missing.push("시험용 엔진(mock)의 가짜 결과는 사용자에게 보이지 않습니다"); }
  else if (!(cliOk && cliAuth === "subscription") && !key) missing.push("Anthropic API 키 없음");
  return { on, ready: on && !missing.length, reason: missing.join(", "), mock, away };
}

/** 지금 상태 (D1 한 번). 표가 없거나 읽지 못하면 준비 안 됨 */
export async function summaryGate(env, now = new Date()) {
  try { return gateOf(env, (await env.DB.batch(gateStmts(env.DB))).map((r) => r.results || []), now); }
  catch { return { on: false, ready: false, reason: "상태를 읽지 못함", mock: false, away: true }; }
}
