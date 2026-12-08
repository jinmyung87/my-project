// [WS4] 기능 모듈 공용: 회사 정보·관심 목록 읽기, 기능 스위치 한 번에 읽기, 응답 도우미.
// 표·바인딩이 없으면 빈 값으로 넘어간다 (예외를 던지지 않는다).
import { parseProfile } from "./eligibility.js";
import { getSettings } from "../platform.js";
import { FEATURES, featureKey } from "../admin-settings.js";
import { allowedHosts } from "../collect/urls.js";
import { enabledSources } from "../collect/agency.js";
import { SEC, PRIVATE, json } from "../http.js";

export const kstNow = (d = new Date()) => new Date(d.getTime() + 9 * 3600e3).toISOString().slice(0, 19).replace("T", " ");
export const kstDay = (d = new Date()) => kstNow(d).slice(0, 10);
export const addDays = (day, n) => new Date(Date.parse(day + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);

/** 303 이동 (폼 POST 뒤) */
export const see = (loc) => new Response(null, { status: 303, headers: { location: loc, ...SEC, ...PRIVATE } });
export const bad = (status, error, extra = {}) => json({ error, ...extra }, status);

/** 로그인한 사람의 회사 정보 (+ 조달청 자동 채우기에서 얻은 제재 정보). 없으면 null */
export async function loadProfile(env, userId) {
  if (!userId) return null;
  let row = null;
  try {
    row = await env.DB.prepare("SELECT p.*, x.sanction_to, x.sanction_note, x.autofill_at FROM company_profiles p LEFT JOIN profile_extra x ON x.user_id = p.user_id WHERE p.user_id=?").bind(userId).first();
  } catch {
    try { row = await env.DB.prepare("SELECT * FROM company_profiles WHERE user_id=?").bind(userId).first(); } catch { row = null; }
  }
  return parseProfile(row);
}

export async function watchesOf(env, userId) {
  if (!userId) return [];
  try { return (await env.DB.prepare("SELECT type, value, label, created_at FROM watches WHERE user_id=? ORDER BY created_at DESC LIMIT 200").bind(userId).all()).results || []; } catch { return []; }
}

/** 기능 스위치와 첨부 허용 호스트를 질의 한 번으로 */
export async function flags(env) {
  const keys = [...Object.keys(FEATURES).map(featureKey), "agency_sources", "attach_hosts_extra", "ai_enabled"];
  const s = await getSettings(env, keys);
  const on = (name) => s[featureKey(name)] !== "0";
  return { on, s, hosts: allowedHosts(enabledSources(s.agency_sources), s.attach_hosts_extra), sources: enabledSources(s.agency_sources) };
}

export async function optedOut(env, biznos) {
  const list = [...new Set((biznos || []).filter((b) => /^\d{10}$/.test(String(b))))].slice(0, 90);
  if (!list.length) return new Set();
  try {
    const { results } = await env.DB.prepare(`SELECT bizno FROM company_optout WHERE bizno IN (${list.map(() => "?").join(",")})`).bind(...list).all();
    return new Set(results.map((r) => r.bizno));
  } catch { return new Set(); }
}

export async function formOf(req) {
  try { return await req.formData(); } catch { return new FormData(); }
}

// ---------------------------------------------------------------- 읽은 행 세기 (내 PC 시험용)
// DEBUG_ROWS_READ=1 이고 SITE_URL 이 내 PC 일 때만 index.js 가 켠다. env.DB·HIST·HISTB 를 감싸 meta.rows_read 를 더한다.
// first() 는 결과 meta 를 주지 않으므로 all() 로 바꿔 부른다 (D1 의 first 도 같은 질의를 끝까지 돌린다).
export function meterEnv(env) {
  let total = 0;
  const add = (m) => { total += Number(m?.rows_read) || 0; };
  const wrapStmt = (st) => ({
    _inner: st,
    bind: (...a) => wrapStmt(st.bind(...a)),
    all: async () => { const r = await st.all(); add(r.meta); return r; },
    run: async () => { const r = await st.run(); add(r.meta); return r; },
    raw: (...a) => st.raw(...a),
    first: async (col) => { const r = await st.all(); add(r.meta); const row = r.results?.[0] ?? null; return col ? (row ? row[col] ?? null : null) : row; },
  });
  const wrapDb = (d) => ({
    prepare: (sql) => wrapStmt(d.prepare(sql)),
    batch: async (stmts) => { const rs = await d.batch(stmts.map((s) => s?._inner ?? s)); for (const r of rs) add(r?.meta); return rs; },
    exec: (sql) => d.exec(sql),
    dump: () => d.dump?.(),
  });
  for (const n of ["DB", "HIST", "HISTB"]) if (env[n] && typeof env[n].prepare === "function") env[n] = wrapDb(env[n]);
  return { total: () => total };
}
