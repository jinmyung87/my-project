// [WS0] 런타임 공용 도구: 바인딩 유무 확인, settings·meta 읽기/쓰기, 묶음 실행, 하루 한 번 경고, 서비스 상태 기록.
// 바인딩(HIST·HISTB·FILES)이나 새 테이블이 없어도 예외를 던지지 않고 기본값을 돌려준다 (기능 꺼짐 + /admin 상태 표시).
import { kstNowStr } from "./util.js";
import { logEvent } from "./monitor.js";

// ---------------------------------------------------------------- 바인딩
// HIST: 과거 공고·낙찰·계약·통계 D1, HISTB: 투찰업체 D1, FILES: R2 (첨부·제안서 파일)
export const BINDINGS = ["DB", "HIST", "HISTB", "FILES"];
export const hasBinding = (env, name) => !!(env && env[name] && (typeof env[name].prepare === "function" || typeof env[name].get === "function"));
// /admin 에 보여 줄 상태: { DB:true, HIST:false, ... }
export const bindingStatus = (env) => Object.fromEntries(BINDINGS.map((b) => [b, hasBinding(env, b)]));
// 바인딩이 없으면 null 을 돌려준다. 호출하는 쪽은 null 이면 기능을 끈다
export const db = (env, name = "DB") => (hasBinding(env, name) ? env[name] : null);
export const files = (env) => (env?.FILES && typeof env.FILES.get === "function" ? env.FILES : null);

// ---------------------------------------------------------------- D1 묶음 실행
// D1 batch 는 한 번에 너무 많으면 실패하므로 200개씩 나눠 실행한다. 결과 배열을 이어 붙여 돌려준다
export async function batchChunks(d, stmts, size = 200) {
  const out = [];
  for (let i = 0; i < stmts.length; i += size) out.push(...(await d.batch(stmts.slice(i, i + size))));
  return out;
}

// ---------------------------------------------------------------- settings (관리 페이지에서 바꾸는 값)
// settings 테이블이 아직 없으면(이전 스키마) 기본값을 돌려준다
export const SETTING_DEFAULTS = {
  ai_enabled: "0",
  ai_engine: "api",            // api (Messages API, 운영자 API 키) | cli (Claude Code CLI, PC 에이전트) | mock (로컬 테스트)
  ai_cli_auth: "api_key",      // cli 일 때: api_key (--bare + ANTHROPIC_API_KEY) | subscription (운영자 PC 에 로그인된 Claude 구독, --bare 없음)
  ai_model: "claude-opus-5-5",
  ai_monthly_budget_usd: "100",
  ai_step_budget_usd: "15",
  ai_user_monthly_limit: "3",
  backfill_years: "3",
  agency_sources: "",
  attach_hosts_extra: "",
  // [AI 공고 요약] 다른 기능과 달리 처음에는 꺼져 있다 (돈이 드는 기능이라 운영자가 켜야 한다)
  feat_summary: "0",
  ai_summary_model: "claude-haiku-5-5", // 제안서 모델(ai_model)과 따로 고른다
  summary_monthly: "30",       // 구독 하나가 한 달에 새로 만들 수 있는 요약 (유료)
  summary_trial_monthly: "5",  // 같은 값, 무료 체험 중
  summary_daily: "100",        // 서비스 전체가 하루에 새로 만드는 요약
  retain_days: "180",          // 마감된 공고를 지우기까지의 날수 (30~365). src/collect/retention.js
};
export async function getSettings(env, keys = Object.keys(SETTING_DEFAULTS)) {
  const out = {};
  for (const k of keys) out[k] = SETTING_DEFAULTS[k] ?? "";
  if (!keys.length) return out;
  try {
    const { results } = await env.DB.prepare(`SELECT k, v FROM settings WHERE k IN (${keys.map(() => "?").join(",")})`).bind(...keys).all();
    for (const r of results) out[r.k] = r.v;
  } catch {}
  return out;
}
export async function getSetting(env, k, def = SETTING_DEFAULTS[k] ?? "") {
  try {
    const r = await env.DB.prepare("SELECT v FROM settings WHERE k=?").bind(k).first();
    return r ? r.v : def;
  } catch { return def; }
}
export async function setSetting(env, k, v) {
  await env.DB.prepare("INSERT INTO settings (k, v, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT(k) DO UPDATE SET v=?2, updated_at=?3")
    .bind(k, String(v), new Date().toISOString()).run();
}

// ---------------------------------------------------------------- meta (수집 커서·상태 같은 작은 값)
export async function metaGet(env, k, def = null) {
  try { const r = await env.DB.prepare("SELECT v FROM meta WHERE k=?").bind(k).first(); return r ? r.v : def; } catch { return def; }
}
export async function metaSet(env, k, v) {
  await env.DB.prepare("INSERT INTO meta (k, v) VALUES (?1, ?2) ON CONFLICT(k) DO UPDATE SET v=?2").bind(k, String(v)).run();
}

// 같은 경고를 하루(KST) 한 번만 logs 에 남긴다. 남겼으면 true
export async function warnOncePerDay(env, key, area, msg) {
  const day = kstNowStr().slice(0, 10), mk = `warned:${key}`;
  try {
    const r = await env.DB.prepare("INSERT INTO meta (k, v) VALUES (?1, ?2) ON CONFLICT(k) DO UPDATE SET v=?2 WHERE meta.v <> ?2 RETURNING v")
      .bind(mk, day).first();
    if (!r) return false;
  } catch { return false; }
  await logEvent(env, "warn", area, msg);
  return true;
}

// ---------------------------------------------------------------- 외부 API 서비스 상태 (조달청 등)
// 활용신청 전인 서비스는 오류가 아니라 '사용 신청 전'으로 기록한다. /admin 이 meta 'svc:<서비스>' 를 읽어 보여 준다
export const NOT_ENABLED_RE = /SERVICE_KEY_IS_NOT_REGISTERED|NO_OPENAPI_SERVICE|SERVICE_ACCESS_DENIED/;
export const isServiceNotEnabled = (s) => NOT_ENABLED_RE.test(String(s || ""));
// state: ok | not_enabled | quota | error | off
export async function setServiceStatus(env, service, state, detail = "") {
  try { await metaSet(env, `svc:${service}`, JSON.stringify({ state, detail: String(detail).slice(0, 200), at: new Date().toISOString() })); } catch {}
  if (state === "not_enabled") await warnOncePerDay(env, `svc:${service}`, "collect", `${service}: 활용신청 전이라 수집하지 않았습니다 (${String(detail).slice(0, 80)})`);
}
export async function serviceStatuses(env) {
  try {
    const { results } = await env.DB.prepare("SELECT k, v FROM meta WHERE k LIKE 'svc:%'").all();
    return Object.fromEntries(results.map((r) => { try { return [r.k.slice(4), JSON.parse(r.v)]; } catch { return [r.k.slice(4), { state: "error" }]; } }));
  } catch { return {}; }
}
