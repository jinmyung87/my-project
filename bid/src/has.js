// [출시 정비] 자료가 실제로 있는지 표시 (빈 화면으로 가는 링크·문구를 내리려고).
// - 크론(매시)이 refreshHas() 로 한 번 계산해 meta 'has' 에 JSON 으로 적는다. 화면 요청은 그 한 줄만 읽는다 (DB 바인딩마다 60초 캐시).
// - 기록이 아직 없으면 모두 '없음'으로 본다: 링크·문구가 보이지 않는 쪽이 기본이다.
//   { src: { lh: true, ... }, ev: { nobid: true, ... }, agencies, concentration, stats, awards, basis, summary, summary_paid, at }
//   summary: AI 공고 요약을 지금 요청받을 수 있는지 (summary-gate.js: 기능·AI 사용 켜짐, 최근 연결된 에이전트, 엔진 키. admin-settings.js 의 roomOf: 한도가 0 이 아니고 이번 달 AI 예산이 남음)
//   summary_paid: 무료 체험의 한도가 0 이라 결제한 분만 새로 요청할 수 있음 (안내 문구가 달라진다)
//   basis: 최근 7일 안에 기초금액이 공고와 실제로 맞춰졌는지 (매시 25분 크론이 적는 meta 'basis_seen'). 수집이 멈추면 안내 문구도 내려간다
// - 화면은 hasOf(env) 로 읽는다 (index.js 가 요청마다 env.HAS 에 넣어 둔다).
import { kstNowStr, NOT_PRACTICE } from "./util.js";
import { gateStmts, gateOf } from "./summary-gate.js";
import { roomStmts, roomOf } from "./admin-settings.js";

export const HAS_SRCS = ["lh", "d2b", "kogas", "kwater", "self", "bizinfo"];
export const HAS_EVS = ["nobid", "rebid", "renotice", "change"];
export const HAS_NONE = Object.freeze({ src: Object.freeze({}), ev: Object.freeze({}), agencies: false, concentration: false, stats: false, awards: false, basis: false, summary: false, summary_paid: false });

/** 저장된 값(문자열·객체) → 정해진 모양. 모르는 키는 버리고, 참이 아닌 값은 모두 false */
export function normalizeHas(v) {
  let o = v;
  if (typeof v === "string") { try { o = JSON.parse(v); } catch { o = null; } }
  if (!o || typeof o !== "object") return HAS_NONE;
  const pick = (keys, from) => Object.fromEntries(keys.filter((k) => from && from[k] === true).map((k) => [k, true]));
  return { src: pick(HAS_SRCS, o.src), ev: pick(HAS_EVS, o.ev), agencies: o.agencies === true, concentration: o.concentration === true, stats: o.stats === true, awards: o.awards === true, basis: o.basis === true, summary: o.summary === true, summary_paid: o.summary_paid === true };
}
export const hasOf = (env) => (env && env.HAS ? env.HAS : HAS_NONE);

const usable = (d) => !!(d && typeof d.prepare === "function");

/** 지금 자료로 계산한다 (D1 호출: DB batch 1번 + HIST batch 1번). 실패한 쪽은 '없음' */
export async function computeHas(env, now = new Date()) {
  const out = { src: {}, ev: {}, agencies: false, concentration: false, stats: false, awards: false, basis: false, summary: false, summary_paid: false };
  const nowK = kstNowStr(now), since = new Date(now.getTime() - 30 * 864e5).toISOString();
  let feat = {};
  try {
    const DB = env.DB;
    const res = await DB.batch([
      // 진행 중인 다른 기관 공고가 한 건이라도 있는 출처 (idx_bids_src 를 탄다)
      ...HAS_SRCS.map((s) => DB.prepare(`SELECT 1 AS x FROM bids WHERE src = ?1 AND (clse_dt = '' OR clse_dt >= ?2) AND ntce_kind <> '취소공고' AND ${NOT_PRACTICE} LIMIT 1`).bind(s, nowK)),
      // 최근 30일 사건 종류
      DB.prepare("SELECT type, COUNT(*) AS n FROM bid_events WHERE at >= ?1 GROUP BY type").bind(since),
      DB.prepare("SELECT k, v FROM settings WHERE k IN ('feat_agencies','feat_concentration','feat_stats')"),
      DB.prepare("SELECT v FROM meta WHERE k='basis_seen'"),
      ...gateStmts(DB), ...roomStmts(DB, now),
    ]);
    HAS_SRCS.forEach((s, i) => { if ((res[i]?.results || []).length) out.src[s] = true; });
    for (const r of res[HAS_SRCS.length]?.results || []) if (HAS_EVS.includes(r.type) && r.n > 0) out.ev[r.type] = true;
    feat = Object.fromEntries((res[HAS_SRCS.length + 1]?.results || []).map((r) => [r.k, r.v]));
    const seen = Date.parse(res[HAS_SRCS.length + 2]?.results?.[0]?.v || "");
    out.basis = Number.isFinite(seen) && now.getTime() - seen < 7 * 864e5;
    const sum = res.slice(HAS_SRCS.length + 3).map((r) => r?.results || []), room = roomOf(sum.slice(-2));
    out.summary = gateOf(env, sum, now).ready && room.open;
    out.summary_paid = out.summary && room.lim.trial === 0;
  } catch {}
  if (usable(env.HIST)) {
    const H = env.HIST, one = (sql) => H.prepare(sql);
    try {
      const res = await H.batch([
        one("SELECT 1 AS x FROM org_profile WHERE awards > 0 LIMIT 1"),
        one("SELECT 1 AS x FROM concentration LIMIT 1"),
        one("SELECT 1 AS x FROM stats_month LIMIT 1"),
        one("SELECT 1 AS x FROM awards LIMIT 1"),
      ]);
      const got = (i) => (res[i]?.results || []).length > 0;
      out.agencies = got(0) && feat.feat_agencies !== "0";
      out.concentration = got(1) && feat.feat_concentration !== "0";
      out.stats = got(2) && feat.feat_stats !== "0";
      out.awards = got(3);
    } catch {}
  }
  return out;
}

// DB 바인딩마다 60초 캐시 (runtime-keys.js 와 같은 방식)
const TTL_MS = 60_000;
let cache = new WeakMap();
export const invalidateHas = () => { cache = new WeakMap(); };

/** 계산해서 meta 'has' 에 적는다 (크론·시험에서 부른다) → 적은 값 */
export async function refreshHas(env, now = new Date()) {
  const has = await computeHas(env, now);
  await env.DB.prepare("INSERT INTO meta (k,v) VALUES ('has',?1) ON CONFLICT(k) DO UPDATE SET v=?1").bind(JSON.stringify({ ...has, at: now.toISOString() })).run();
  if (env.DB) cache.delete(env.DB);
  return has;
}

/** 화면용: meta 'has' 한 줄 (없거나 읽지 못하면 모두 없음) */
export async function loadHas(env, now = Date.now()) {
  if (!usable(env?.DB)) return HAS_NONE;
  const hit = cache.get(env.DB);
  if (hit && now - hit.at < TTL_MS) return hit.value;
  let value = HAS_NONE;
  try { value = normalizeHas((await env.DB.prepare("SELECT v FROM meta WHERE k='has'").first())?.v); }
  catch { return hit ? hit.value : HAS_NONE; }
  cache.set(env.DB, { at: now, value });
  return value;
}

// 이 표시를 쓰는 요청만 읽는다: 화면(HTML)을 만드는 GET. 정적 파일·API·사이트맵은 읽지 않는다
const NO_HAS = /^\/(api\/|admin\/api\/|__mock\/|app\.js$|admin\.js$|me\.js$|sw\.js$|manifest\.webmanifest$|icon-\d+\.png$|og\.png$|favicon\.svg$|robots\.txt$|ads\.txt$|sitemap)/;
export const needsHas = (method, path) => (method === "GET" || method === "HEAD") && !NO_HAS.test(String(path || ""));

// [출시 2] 알림 조건의 '보유 면허' 입력을 돕는 이름 목록: 공고의 면허 제한(bid_licenses)에 가장 자주 나온 이름 60개.
// 하루 한 번(아침 크론) 세어 meta 'top_licenses' 에 JSON 배열로 적고, 신청·관리 화면이 그 한 줄을 읽는다.
export async function refreshTopLicenses(env) {
  const { results } = await env.DB.prepare("SELECT name, COUNT(*) AS n FROM bid_licenses WHERE name <> '' GROUP BY name ORDER BY n DESC, name LIMIT 60").all();
  const names = (results || []).map((r) => String(r.name).trim().slice(0, 40)).filter(Boolean);
  await env.DB.prepare("INSERT INTO meta (k,v) VALUES ('top_licenses',?1) ON CONFLICT(k) DO UPDATE SET v=?1").bind(JSON.stringify(names)).run();
  return names;
}
/** 화면용: 저장된 이름 목록 (없거나 읽지 못하면 빈 목록) */
export async function topLicenses(env) {
  try {
    const v = JSON.parse((await env.DB.prepare("SELECT v FROM meta WHERE k='top_licenses'").first())?.v || "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string" && x).slice(0, 60) : [];
  } catch { return []; }
}
