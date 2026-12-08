// [WS1] 일일 API 호출 한도 (명세 2.2). src/collect 만 import 한다.
// - 오퍼레이션별 한도: settings.quota_<service>_<op> (op 는 specs.opKey: 버전 접미사 02 를 뗀 이름). 없으면 서비스 기본값(DEFAULT_QUOTA).
// - 서비스 전체 한도(선택): settings.quota_<service>. 하루 동안 그 서비스의 모든 op 합계.
// - take() 는 api_usage(day, service, op) 를 원자적으로 늘리고(INSERT … ON CONFLICT … RETURNING), 넘치면 넘친 만큼 되돌린다.
// - day 는 KST 날짜 (공공데이터포털 한도는 한국 자정에 초기화된다).
// Worker 수집기와 POST /api/agent/quota 가 함께 쓴다.
import { DEFAULT_QUOTA, opKey } from "./specs.js";

export const kstDay = (d = new Date()) => new Date(d.getTime() + 9 * 3600e3).toISOString().slice(0, 10);
const SVC_RE = /^[a-z][a-z0-9_]{0,19}$/;
const OP_RE = /^[A-Za-z0-9_*]{1,80}$/;

async function settingsOf(env, keys) {
  const out = {};
  try {
    const { results } = await env.DB.prepare(`SELECT k, v FROM settings WHERE k IN (${keys.map(() => "?").join(",")})`).bind(...keys).all();
    for (const r of results) out[r.k] = r.v;
  } catch {}
  return out;
}
const posInt = (v) => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? Math.floor(n) : null; };

// 관리 화면에 적기 쉬운 짧은 op 이름: "getOpengResultListInfoOpengCompt" → "OpengCompt" (quota_scsbid_OpengCompt)
export const shortOp = (k) => { const m = /(?:ListInfo|ListSttus|List)([A-Z][A-Za-z0-9]*)$/.exec(String(k || "")); return m ? m[1] : String(k || ""); };
const opLimitKeys = (service, k) => [...new Set([`quota_${service}_${k}`, `quota_${service}_${shortOp(k)}`])];

/** 이 서비스·op 의 한도 → { op, service } (service 는 없으면 null). 정확한 op 이름 설정이 짧은 이름 설정보다 먼저 */
export async function limitsOf(env, service, op) {
  const k = opKey(op);
  const keys = opLimitKeys(service, k);
  const s = await settingsOf(env, [...keys, `quota_${service}`]);
  return { op: keys.map((x) => posInt(s[x])).find((v) => v != null) ?? DEFAULT_QUOTA[service] ?? 1000, service: posInt(s[`quota_${service}`]) };
}

/**
 * n 회 호출을 허락받는다. → { granted, used, limit, service_used?, service_limit? }
 * granted 가 n 보다 작으면 그만큼만 호출해야 한다 (0 이면 오늘은 더 부르지 않는다).
 */
export async function take(env, service, op = "*", n = 1, now = new Date()) {
  const want = Math.max(0, Math.min(10000, Math.floor(Number(n) || 0)));
  const k = opKey(op);
  if (!SVC_RE.test(String(service)) || !OP_RE.test(k) || !want) return { granted: 0, used: 0, limit: 0 };
  const day = kstDay(now);
  const lim = await limitsOf(env, service, k);
  let used;
  try {
    const r = await env.DB.prepare("INSERT INTO api_usage (day, service, op, n) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(day, service, op) DO UPDATE SET n = n + ?4 RETURNING n")
      .bind(day, service, k, want).first();
    used = Number(r?.n ?? want);
  } catch { return { granted: 0, used: 0, limit: lim.op, error: "api_usage 를 쓸 수 없습니다" }; }
  let granted = Math.max(0, Math.min(want, lim.op - (used - want)));
  let svcUsed = null;
  if (lim.service != null && granted > 0) {
    const s = await env.DB.prepare("SELECT COALESCE(SUM(n),0) AS n FROM api_usage WHERE day=? AND service=?").bind(day, service).first();
    svcUsed = Number(s?.n || 0);
    const over = svcUsed - lim.service;
    if (over > 0) granted = Math.max(0, granted - over);
  }
  if (granted < want) {
    await env.DB.prepare("UPDATE api_usage SET n = MAX(0, n - ?4) WHERE day=?1 AND service=?2 AND op=?3").bind(day, service, k, want - granted).run();
    used -= want - granted;
    if (svcUsed != null) svcUsed -= want - granted;
  }
  return { granted, used, limit: lim.op, ...(lim.service != null ? { service_used: svcUsed, service_limit: lim.service } : {}) };
}

/** /admin 용: 그날 사용량 [{ service, op, n, limit }] */
export async function usage(env, day = kstDay()) {
  try {
    const { results } = await env.DB.prepare("SELECT service, op, n FROM api_usage WHERE day=? ORDER BY service, op").bind(day).all();
    const out = [];
    for (const r of results) out.push({ ...r, limit: (await limitsOf(env, r.service, r.op)).op });
    return out;
  } catch { return []; }
}

/** Worker 수집기용 계량기: callPage 의 meter 로 넘긴다 (허락이 안 나면 false) */
export const meterFor = (env, now = new Date()) => async (service, op, n = 1) => (await take(env, service, op, n, now)).granted >= n;

/**
 * 크론용 계량기 (D1 질의 수를 아낀다: 무료 요금제는 한 번 실행에 질의 수 한도가 있다).
 * load() 에서 오늘 사용량과 한도 설정을 한 번에 읽고, meter() 는 메모리에서만 세고, flush() 가 한 번의 batch 로 api_usage 에 더한다.
 * PC 에이전트와 같은 시각에 쓰면 조금 넘을 수 있다 (Worker 몫은 하루 수백 회라 괜찮다).
 */
export function localMeter(env, now = new Date()) {
  const day = kstDay(now);
  const used = new Map(), add = new Map(), conf = {};
  let loaded = false;
  const m = {
    day,
    async load() {
      if (loaded) return;
      loaded = true;
      try {
        const [u, q] = await env.DB.batch([
          env.DB.prepare("SELECT service, op, n FROM api_usage WHERE day=?").bind(day),
          env.DB.prepare("SELECT k, v FROM settings WHERE k LIKE 'quota!_%' ESCAPE '!'"),
        ]);
        for (const r of u.results || []) used.set(`${r.service}|${r.op}`, Number(r.n) || 0);
        for (const r of q.results || []) conf[r.k] = r.v;
      } catch {}
    },
    limit(service, k) {
      const opL = opLimitKeys(service, k).map((x) => posInt(conf[x])).find((v) => v != null) ?? DEFAULT_QUOTA[service] ?? 1000;
      return { op: opL, service: posInt(conf[`quota_${service}`]) };
    },
    pending: () => Object.fromEntries(add),
    async flush() {
      if (!add.size) return 0;
      const stmts = [...add].map(([key, n]) => {
        const [service, op] = key.split("|");
        return env.DB.prepare("INSERT INTO api_usage (day, service, op, n) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(day, service, op) DO UPDATE SET n = n + ?4").bind(day, service, op, n);
      });
      add.clear();
      try { await env.DB.batch(stmts); return stmts.length; } catch { return 0; }
    },
    _count(service, op, n) {
      const k = opKey(op), key = `${service}|${k}`;
      const lim = this.limit(service, k);
      const cur = (used.get(key) || 0) + (add.get(key) || 0);
      if (cur + n > lim.op) return false;
      if (lim.service != null) {
        let sum = 0;
        for (const [kk, v] of used) if (kk.startsWith(service + "|")) sum += v;
        for (const [kk, v] of add) if (kk.startsWith(service + "|")) sum += v;
        if (sum + n > lim.service) return false;
      }
      add.set(key, (add.get(key) || 0) + n);
      return true;
    },
  };
  // callPage 의 meter 자리에 그대로 넣는다 (this 없이 불러도 된다). 허락되면 true
  m.meter = async (service, op, n = 1) => { await m.load(); return m._count(service, op, n); };
  return m;
}
