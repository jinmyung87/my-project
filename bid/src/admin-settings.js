// [WS2] 관리 설정의 규칙(검사)과 읽기 도구. 다른 워크스트림은 여기의 getter 로 설정을 읽는다.
//   aiConfig(env)            → { enabled, engine, cliAuth, model, monthlyBudget, stepBudget, userMonthlyLimit }
//   featureOn(env, name)     → boolean   (관리자가 끈 기능은 false. 키·바인딩이 없을 때의 '잠듦'은 featureStatus 가 알려 준다)
//   featureStatus(env)       → { name: { on, ready, reason } }  /admin 표시용
//   aiAllowed(env, user)     → { ok, reason }  AI 제안서를 이 사람이 쓸 수 있는지 (ai_enabled + 관리자 또는 ai_beta + 월 예산)
//   summaryLimits(env)       → { model, monthly, trial, daily, budget }  AI 공고 요약의 한도 (켜짐·준비 판정은 summary-gate.js)
//   quotaSettings(env)       → { "<svc>": n, "<svc>_<op>": n }  (WS1 quota.js 가 읽는 settings 값)
// 값은 settings 테이블(src/platform.js getSetting/setSetting)에 문자열로 저장한다.
import { getSetting, getSettings, SETTING_DEFAULTS, hasBinding } from "./platform.js";
import { secretOrEnv } from "./crypto.js";
import { summaryGate, wantedHash } from "./summary-gate.js";

export const AI_MODELS = ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"];
export const AI_ENGINES = { api: "API (Anthropic Messages API, 운영자 API 키)", cli: "CLI (PC 에이전트의 Claude Code)", mock: "시험용 (가짜 결과, 비용 없음)" };
export const CLI_AUTHS = { api_key: "API 키 (--bare, ANTHROPIC_API_KEY)", subscription: "운영자 PC 에 로그인된 Claude 구독 (--bare 없음)" };
export const AGENCY_SOURCES = { lh: "LH 한국토지주택공사", d2b: "국방전자조달", kogas: "한국가스공사", kwater: "한국수자원공사", self: "자체 전자조달(공공데이터 CSV)", bizinfo: "기업마당 지원사업" };

// 기능 켜기·끄기 (off:true 인 것만 기본이 꺼짐, 나머지는 켬). needs: 이 기능이 실제로 돌려면 있어야 하는 것
export const FEATURES = {
  eligibility: { label: "참가자격 판별", needs: [] },
  prespec: { label: "사전규격 알림", needs: [] },
  orderplan: { label: "발주계획 알림", needs: [] },
  rebid: { label: "유찰·재공고 알림", needs: [] },
  stats: { label: "낙찰가·경쟁률 분석", needs: ["HIST"] },
  competitors: { label: "경쟁사 추적", needs: ["HIST"] },
  expiry: { label: "계약 만료·재입찰 예상", needs: ["HIST"] },
  concentration: { label: "기관-업체 수주 집중도", needs: ["HIST"] },
  agencies: { label: "발주기관 분석·경쟁 낮은 기관 찾기", needs: ["HIST"] },
  bidders: { label: "투찰업체 수집", needs: ["HISTB", "agent"] },
  agency: { label: "다른 기관 공고", needs: ["agent", "agency_sources"] },
  bizinfo: { label: "지원사업(기업마당)", needs: ["BIZINFO_KEY", "agent"] },
  attachments: { label: "첨부파일 내려받기·글자 뽑기", needs: ["FILES", "agent"] },
  proposals: { label: "AI 제안서", needs: ["FILES", "agent", "ai_key", "ai_enabled"] },
  summary: { label: "AI 공고 요약", needs: ["summary"], off: true },
};
export const featureKey = (name) => `feat_${name}`;
/** 저장된 값이 없을 때의 스위치 값 */
export const featureDefault = (name) => (FEATURES[name]?.off ? "0" : "1");

// 하루 호출 한도 설정 대상 서비스 (조달청 + 다른 기관)
export const QUOTA_SERVICES = ["bid", "scsbid", "cntrct", "prespec", "plan", "usr", "ind", "lh", "d2b", "kogas", "kwater", "self", "bizinfo"];
// 기본값 제안 (명세 2.2). 실제 값은 공공데이터포털 마이페이지의 상세기능별 한도를 옮겨 적는다
export const QUOTA_HINT = "bid=1000\nscsbid=1000\nscsbid_OpengCompt=500\ncntrct=1000\nprespec=1000\nplan=1000\nusr=10000\nind=1000\nlh=1000\nd2b=100\nkogas=10000\nkwater=10000";

// ---------------------------------------------------------------- 검사 규칙
const bool = (v) => (v === true || ["1", "on", "true", "yes"].includes(String(v ?? "").toLowerCase()) ? "1" : "0");
const oneOf = (list) => (v) => { const s = String(v ?? ""); if (!list.includes(s)) throw new Error("허용되지 않는 값"); return s; };
const num = (min, max, int = false) => (v) => {
  const s = String(v ?? "").trim(), n = Number(s);
  if (!s || !Number.isFinite(n) || n < min || n > max || (int && !Number.isInteger(n))) throw new Error(`${min}~${max} 사이 ${int ? "정수" : "숫자"}`);
  return String(n);
};
const csvOf = (list) => (v) => {
  const arr = (Array.isArray(v) ? v : String(v ?? "").split(",")).map((s) => String(s).trim()).filter(Boolean);
  for (const s of arr) if (!list.includes(s)) throw new Error(`모르는 값: ${s.slice(0, 20)}`);
  return [...new Set(arr)].join(",");
};
const HOST_RE = /^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const hosts = (v) => {
  const arr = String(v ?? "").toLowerCase().split(/[\s,]+/).map((s) => s.trim()).filter(Boolean);
  if (arr.length > 50) throw new Error("50개까지");
  for (const h of arr) if (!HOST_RE.test(h)) throw new Error(`도메인 모양이 아닙니다: ${h.slice(0, 40)}`);
  return [...new Set(arr)].join(",");
};
const hex64 = (v) => { const s = String(v ?? "").trim().toLowerCase(); if (s && !/^[0-9a-f]{64}$/.test(s)) throw new Error("SHA-256(64자리 hex) 또는 빈칸"); return s; };

export const SETTINGS = {
  ai_enabled: bool,
  ai_engine: oneOf(Object.keys(AI_ENGINES)),
  ai_cli_auth: oneOf(Object.keys(CLI_AUTHS)),
  ai_model: oneOf(AI_MODELS),
  ai_monthly_budget_usd: num(0, 100000),
  ai_step_budget_usd: num(0, 1000),
  ai_user_monthly_limit: num(0, 1000, true),
  ai_summary_model: oneOf(AI_MODELS),
  summary_monthly: num(0, 1000, true),
  summary_trial_monthly: num(0, 1000, true),
  summary_daily: num(0, 10000, true),
  backfill_years: num(1, 5, true),
  agency_sources: csvOf(Object.keys(AGENCY_SOURCES)),
  attach_hosts_extra: hosts,
  agent_code_hash: hex64,
  retain_days: num(30, 365, true),
  ...Object.fromEntries(Object.keys(FEATURES).map((f) => [featureKey(f), bool])),
};
export const DEFAULTS = { ...SETTING_DEFAULTS, agent_code_hash: "", ...Object.fromEntries(Object.keys(FEATURES).map((f) => [featureKey(f), featureDefault(f)])) };
// 체크박스 칸 (폼에 없으면 "0")
export const BOOL_KEYS = Object.keys(SETTINGS).filter((k) => SETTINGS[k] === bool);

/** 하나 검사 → 저장할 문자열. 틀리면 예외(메시지는 화면에 보여 줄 수 있는 짧은 말) */
export function normalizeSetting(k, v) {
  if (!Object.hasOwn(SETTINGS, k)) throw new Error("모르는 설정");
  return SETTINGS[k](v);
}

// 하루 호출 한도: quota_<svc> (서비스 전체) 와 quota_<svc>_<op> (상세기능). 값은 0~1천만 정수
export const QUOTA_KEY_RE = /^quota_([a-z0-9]+)(?:_([A-Za-z0-9]{1,60}))?$/;
export function parseQuotaLines(textIn) {
  const out = {};
  for (const line of String(textIn ?? "").split(/\r?\n/)) {
    const s = line.replace(/#.*$/, "").trim();
    if (!s) continue;
    const m = /^([a-z0-9]+)(?:[_.]([A-Za-z0-9]{1,60}))?\s*=\s*(\d{1,8})$/.exec(s);
    if (!m || !QUOTA_SERVICES.includes(m[1])) throw new Error(`한도 줄 형식 오류: ${s.slice(0, 40)}`);
    out[`quota_${m[1]}${m[2] ? `_${m[2]}` : ""}`] = String(Number(m[3]));
  }
  return out;
}
export async function quotaSettings(env) {
  try {
    const { results } = await env.DB.prepare("SELECT k, v FROM settings WHERE k LIKE 'quota\\_%' ESCAPE '\\'").all();
    return Object.fromEntries(results.filter((r) => QUOTA_KEY_RE.test(r.k)).map((r) => [r.k.slice(6), Number(r.v)]));
  } catch { return {}; }
}

// ---------------------------------------------------------------- 읽기
export async function aiConfig(env) {
  const s = await getSettings(env, ["ai_enabled", "ai_engine", "ai_cli_auth", "ai_model", "ai_monthly_budget_usd", "ai_step_budget_usd", "ai_user_monthly_limit"]);
  return {
    enabled: s.ai_enabled === "1",
    engine: Object.hasOwn(AI_ENGINES, s.ai_engine) ? s.ai_engine : "api",
    cliAuth: Object.hasOwn(CLI_AUTHS, s.ai_cli_auth) ? s.ai_cli_auth : "api_key",
    model: AI_MODELS.includes(s.ai_model) ? s.ai_model : AI_MODELS[0],
    monthlyBudget: Number(s.ai_monthly_budget_usd) || 0,
    stepBudget: Number(s.ai_step_budget_usd) || 0,
    userMonthlyLimit: Number.isFinite(Number(s.ai_user_monthly_limit)) ? Number(s.ai_user_monthly_limit) : 3,
  };
}
export async function featureOn(env, name) {
  if (!Object.hasOwn(FEATURES, name)) return false;
  return (await getSetting(env, featureKey(name), featureDefault(name))) !== "0";
}
// 이번 달(UTC) AI 비용 합계 = 제안서 + 공고 요약 (실패한 작업에 든 비용도).
// 제안서 비용은 두 곳에 남는다: proposals(끝난 단계의 합)와 jobs(작업마다. 실패해도 남는다). 두 번 세지 않으려고 큰 쪽을 쓴다.
// 작업은 마지막으로 움직인 달에 센다. 끝난 AI 작업은 90일 동안 지우지 않는다 (collect/retention.js)
const SPENT = `SELECT
  MAX((SELECT COALESCE(SUM(cost_usd),0) FROM proposals WHERE created_at >= ?1),
      (SELECT COALESCE(SUM(cost_usd),0) FROM jobs WHERE type='ai_proposal' AND COALESCE(finished_at, heartbeat_at, created_at) >= ?1)) AS proposals,
  (SELECT COALESCE(SUM(cost_usd),0) FROM jobs WHERE type='ai_summary' AND COALESCE(finished_at, heartbeat_at, created_at) >= ?1) AS summary`;
const spentStmt = (DB, now) => DB.prepare(SPENT).bind(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString());
/** → { proposals, summary, total } (USD) */
export async function aiSpentParts(env, now = new Date()) {
  let r = null;
  try { r = await spentStmt(env.DB, now).first(); } catch {}
  const p = Number(r?.proposals) || 0, s = Number(r?.summary) || 0;
  return { proposals: p, summary: s, total: p + s };
}
export const aiSpentThisMonth = async (env, now = new Date()) => (await aiSpentParts(env, now)).total;
/** 이번 달 예산(ai_monthly_budget_usd)을 다 썼는지. 0 은 한도 없음 */
export async function aiOverBudget(env, now = new Date()) {
  const max = Number(await getSetting(env, "ai_monthly_budget_usd")) || 0;
  return max > 0 && (await aiSpentThisMonth(env, now)) >= max;
}
/** AI 공고 요약의 한도와 모델 */
export const summaryLimits = async (env) => limitsOf(await getSettings(env, ["ai_summary_model", ...ROOM_KEYS]));
export const ROOM_KEYS = ["summary_monthly", "summary_trial_monthly", "summary_daily", "ai_monthly_budget_usd"];
function limitsOf(s) {
  const n = (k) => { const v = Number(s[k]); return s[k] !== "" && Number.isInteger(v) && v >= 0 ? v : Number(SETTING_DEFAULTS[k]); };
  return { model: AI_MODELS.includes(s.ai_summary_model) ? s.ai_summary_model : SETTING_DEFAULTS.ai_summary_model, monthly: n("summary_monthly"), trial: n("summary_trial_monthly"), daily: n("summary_daily"), budget: Number(s.ai_monthly_budget_usd) || 0 };
}
/** 새 요약을 받을 여유가 있는지(한도가 0 이 아니고 이번 달 예산이 남음) 읽는 질의 두 개. 매시 표시(has.js)가 다른 질의와 한 batch 로 보낸다 */
export const roomStmts = (DB, now = new Date()) => [DB.prepare(`SELECT k, v FROM settings WHERE k IN (${ROOM_KEYS.map((k) => `'${k}'`).join(",")})`), spentStmt(DB, now)];
/** roomStmts 의 결과(행 배열 두 개) → { open, over, lim } */
export function roomOf([settings = [], spent = []]) {
  const lim = limitsOf({ ...SETTING_DEFAULTS, ...Object.fromEntries(settings.map((r) => [r.k, r.v])) }), over = overOf(lim, (Number(spent[0]?.proposals) || 0) + (Number(spent[0]?.summary) || 0));
  return { open: lim.monthly > 0 && lim.daily > 0 && !over, over, lim };
}
/** 이번 달 AI 예산을 다 썼는지 (0 은 한도 없음) */
export const overOf = (lim, total) => lim.budget > 0 && total >= lim.budget;
/** AI 제안서를 쓸 수 있는지. user 는 env.USER (isAdmin 포함). 동의·건수 한도는 WS4 가 따로 본다 */
export async function aiAllowed(env, user, now = new Date()) {
  if (!user) return { ok: false, reason: "login" };
  const cfg = await aiConfig(env);
  if (!cfg.enabled || !(await featureOn(env, "proposals"))) return { ok: false, reason: "disabled" };
  if (!user.isAdmin && !user.ai_beta) return { ok: false, reason: "not_beta" };
  if (cfg.monthlyBudget > 0 && (await aiSpentThisMonth(env, now)) >= cfg.monthlyBudget) return { ok: false, reason: "budget" };
  return { ok: true, reason: "" };
}

// 최근(1시간) 연결된 에이전트들 → { alive, caps:Set } (caps 는 hello 때 보낸 능력 목록을 합친 것)
async function liveAgents(env) {
  try {
    const { results } = await env.DB.prepare("SELECT caps, last_seen, code_hash, (SELECT v FROM settings WHERE k='agent_code_hash') AS want FROM agents ORDER BY last_seen DESC LIMIT 10").all();
    const want = wantedHash(env, results?.[0]?.want); // 해시가 다른 에이전트는 연결돼도 일을 받지 못한다
    const live = (results || []).filter((a) => a.last_seen && (!want || a.code_hash === want) && Date.now() - Date.parse(a.last_seen) < 60 * 60e3);
    const caps = new Set();
    for (const a of live) { try { for (const c of JSON.parse(a.caps || "[]")) caps.add(String(c)); } catch {} }
    return { alive: live.length > 0, caps };
  } catch { return { alive: false, caps: new Set() }; }
}
export const CLI_CAP = { api_key: "claude-cli", subscription: "claude-cli-sub" };
/** 기능별 상태: on(관리자 설정), ready(필요한 것이 다 있음), reason(없는 것) */
export async function featureStatus(env) {
  const s = await getSettings(env, [...Object.keys(FEATURES).map(featureKey), "ai_enabled", "ai_engine", "ai_cli_auth", "agency_sources"]);
  const { alive, caps } = await liveAgents(env);
  const apiKey = !!(await secretOrEnv(env, "ANTHROPIC_API_KEY"));
  const cliAuth = s.ai_cli_auth === "subscription" ? "subscription" : "api_key";
  // CLI 를 골랐는데 살아 있는 에이전트가 그 방식의 CLI 를 못 쓰면, 에이전트는 API 키로 대신 돌린다 (키가 없으면 엔진 없음)
  const cliOk = s.ai_engine === "cli" && caps.has(CLI_CAP[cliAuth]);
  const cliFallback = s.ai_engine === "cli" && alive && !cliOk;
  const aiKey = s.ai_engine === "mock" || (s.ai_engine === "cli" ? (cliOk ? (cliAuth === "subscription" || apiKey) : apiKey) : apiKey);
  const bizKey = !!(await secretOrEnv(env, "BIZINFO_KEY"));
  const gate = await summaryGate(env);
  const out = {};
  for (const [name, f] of Object.entries(FEATURES)) {
    const missing = [];
    for (const n of f.needs) {
      if (["HIST", "HISTB", "FILES"].includes(n) && !hasBinding(env, n)) missing.push(`${n} 바인딩 없음`);
      if (n === "agent" && !alive) missing.push("PC 에이전트 연결 없음");
      if (n === "ai_key" && !aiKey) missing.push(cliFallback ? "에이전트가 CLI 를 쓸 수 없고 API 키도 없음" : "Anthropic API 키 없음");
      if (n === "ai_enabled" && s.ai_enabled !== "1") missing.push("AI 사용 꺼짐");
      if (n === "BIZINFO_KEY" && !bizKey) missing.push("BIZINFO_KEY 없음");
      if (n === "agency_sources" && !String(s.agency_sources || "").trim()) missing.push("켠 기관 없음");
      if (n === "summary" && gate.reason) missing.push(gate.reason);
    }
    let note = "", test = false;
    if (name === "proposals" && !missing.length) {
      if (s.ai_engine === "mock") { test = true; note = "시험 모드: 엔진이 mock 이라 가짜 결과를 만듭니다"; }
      else if (cliFallback) note = `CLI 를 쓸 수 없어 API 키로 대신 돌립니다 (에이전트에 ${CLI_CAP[cliAuth]} 없음)`;
    }
    if (name === "summary" && !missing.length && gate.mock) { test = true; note = "시험 모드: 엔진이 mock 이라 가짜 결과를 만듭니다"; }
    out[name] = { label: f.label, on: (s[featureKey(name)] || featureDefault(name)) !== "0", ready: !missing.length, reason: missing.join(", "), note, test };
  }
  return out;
}
export { DEFAULTS as SETTINGS_DEFAULTS_ALL };
