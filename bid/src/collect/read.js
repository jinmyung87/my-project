// [WS1] 수집한 자료를 읽는 작은 함수 (WS4 페이지·메일용). src/collect 만 import 한다.
// 원칙: 색인을 타는 질의만, LIMIT 을 꼭 건다. 바인딩(HIST·HISTB)이나 표가 없으면 빈 값을 돌려준다 (예외를 던지지 않는다).
// 시각 형식: bids·prespecs·orderplans 의 first_seen/updated_at 과 마감·개찰일은 KST "YYYY-MM-DD HH:MM:SS",
//            bid_events.at·awards.updated_at·contracts.updated_at 은 ISO(UTC), contracts 의 날짜는 "YYYY-MM-DD".
import { AGENCY_LABEL } from "./agency.js";

const has = (env, name) => !!(env?.[name] && typeof env[name].prepare === "function");
const lim = (n, max = 200) => Math.max(1, Math.min(max, Math.floor(Number(n) || 50)));
async function all(d, sql, ...args) { try { return (await d.prepare(sql).bind(...args).all()).results || []; } catch { return []; } }
async function first(d, sql, ...args) { try { return await d.prepare(sql).bind(...args).first(); } catch { return null; } }
const parse = (s, def) => { if (s == null || s === "") return def; try { return JSON.parse(s); } catch { return def; } };

// 출처 이름 (bids.src). g2b 는 나라장터
export const SRC_LABEL = Object.freeze({ g2b: "나라장터", ...AGENCY_LABEL });
export const EVENT_LABEL = Object.freeze({ nobid: "유찰", rebid: "재입찰", renotice: "재공고", cancel: "취소", change: "정정" });

/** 공고 한 건의 수집 부가 정보: 면허(그룹별)·참가지역·사건·첨부·참가자격 → { licenses, regions, events, attach, qual } */
export async function bidExtras(env, id) {
  const out = { licenses: [], regions: [], events: [], attach: [], qual: null };
  if (!id) return out;
  try {
    const [l, r, e, b] = await env.DB.batch([
      env.DB.prepare("SELECT grp, sno, name, permit FROM bid_licenses WHERE bid_id=? ORDER BY grp, sno LIMIT 100").bind(id),
      env.DB.prepare("SELECT sno, raw, sido, sigungu FROM bid_regions WHERE bid_id=? ORDER BY sno LIMIT 100").bind(id),
      env.DB.prepare("SELECT type, at, ref, detail FROM bid_events WHERE bid_id=? ORDER BY at LIMIT 20").bind(id),
      env.DB.prepare("SELECT attach, qual FROM bids WHERE id=?").bind(id),
    ]);
    out.licenses = l.results || []; out.regions = r.results || []; out.events = e.results || [];
    const row = (b.results || [])[0];
    out.attach = parse(row?.attach, []); out.qual = parse(row?.qual, null);
  } catch {}
  return out;
}

/** 목록 배지용: 공고 여러 건(최대 50)의 면허·지역 행을 한 번에 → Map(bid_id → { licenses, regions }) */
export async function childrenFor(env, ids) {
  const list = [...new Set((ids || []).filter(Boolean))].slice(0, 50);
  const m = new Map(list.map((id) => [id, { licenses: [], regions: [] }]));
  if (!list.length) return m;
  const ph = list.map(() => "?").join(",");
  try {
    const [l, r] = await env.DB.batch([
      env.DB.prepare(`SELECT bid_id, grp, sno, name, permit FROM bid_licenses WHERE bid_id IN (${ph})`).bind(...list),
      env.DB.prepare(`SELECT bid_id, sno, raw, sido, sigungu FROM bid_regions WHERE bid_id IN (${ph})`).bind(...list),
    ]);
    for (const x of l.results || []) m.get(x.bid_id)?.licenses.push(x);
    for (const x of r.results || []) m.get(x.bid_id)?.regions.push(x);
  } catch {}
  return m;
}

/** 새 사전규격 (first_seen 이 sinceKst 이후). 메일 '사전규격' 칸, /me 피드 */
export const newPrespecs = (env, sinceKst, limit = 50, max = 200) =>
  all(env.DB, "SELECT id, kind, name, org, dminstt, budget, rcpt_dt, opnin_clse_dt, sw, files, first_seen FROM prespecs WHERE first_seen >= ? ORDER BY first_seen DESC LIMIT ?", sinceKst, lim(limit, max));

/** 새 발주계획 (first_seen 이 sinceKst 이후) */
export const newOrderplans = (env, sinceKst, limit = 50, max = 200) =>
  all(env.DB, "SELECT id, kind, name, org, dept, order_ym, amount, method, cntrct_mthd, rgn, first_seen FROM orderplans WHERE first_seen >= ? ORDER BY first_seen DESC LIMIT ?", sinceKst, lim(limit, max));

/** 다가오는 발주계획 (order_ym 이 fromYm~toYm, "YYYY-MM") */
export const plansBetween = (env, fromYm, toYm, limit = 100) =>
  all(env.DB, "SELECT id, kind, name, org, dept, order_ym, amount, method, rgn FROM orderplans WHERE order_ym BETWEEN ? AND ? ORDER BY order_ym, amount DESC LIMIT ?", fromYm, toYm, lim(limit));

/** 유찰·재입찰·재공고·취소 사건 (at 이 sinceIso 이후), 공고 이름과 함께. types 로 거를 수 있다 */
export async function eventsSince(env, sinceIso, types = Object.keys(EVENT_LABEL), limit = 100) {
  const t = types.filter((x) => x in EVENT_LABEL);
  if (!t.length) return [];
  return all(env.DB, `SELECT e.bid_id, e.type, e.at, e.ref, e.detail, b.name, b.kind, b.org, b.dminstt, b.clse_dt, b.presmpt
    FROM bid_events e LEFT JOIN bids b ON b.id = e.bid_id WHERE e.at >= ? AND e.type IN (${t.map(() => "?").join(",")}) ORDER BY e.at DESC LIMIT ?`, sinceIso, ...t, lim(limit));
}

// ---------------------------------------------------------------- HIST (과거 자료)
/** 한 공고의 개찰·낙찰 결과 (no = 공고번호, ord = 차수) */
export const awardsForBid = (env, no, ord = null) => (has(env, "HIST")
  ? all(env.HIST, `SELECT id, ord, status, status_raw, openg_dt, prtcpt_n, winner_bizno, winner_nm, amt, rate, reason FROM awards WHERE no=?${ord ? " AND ord=?" : ""} ORDER BY id LIMIT 20`, ...(ord ? [no, ord] : [no]))
  : Promise.resolve([]));

/** 재입찰 예상(계약 만료 45일 전) 이 fromDay~toDay 인 용역 계약. optout 업체 이름은 호출하는 쪽이 가린다 */
//   order "desc" 는 기간 끝(가장 늦은 날)부터. max 로 200 보다 많이 읽을 수 있다 (아침 메일)
export const expiringContracts = (env, fromDay, toDay, limit = 100, { order = "asc", max = 200 } = {}) => (has(env, "HIST")
  ? all(env.HIST, `SELECT id, kind, name, org_cd, org, amount, start_dt, end_dt, rebid_dt, conf, corp_bizno, corp_nm, corp_n, period_raw FROM contracts WHERE rebid_dt BETWEEN ? AND ? ORDER BY rebid_dt${order === "desc" ? " DESC" : ""} LIMIT ?`, fromDay, toDay, lim(limit, max))
  : Promise.resolve([]));

/** 업체 요약 (공개 id cid 로). 없으면 null */
export const companyByCid = (env, cid) => (has(env, "HIST") && /^[0-9a-f]{16}$/.test(String(cid || ""))
  ? first(env.HIST, "SELECT bizno, cid, nm, wins, tries, win_amt, last_win, top_cat, updated_at FROM companies WHERE cid=?", cid)
  : Promise.resolve(null));

/** 업체 이름 앞부분 검색 (없으면 포함 검색). optout 은 호출하는 쪽이 뺀다 */
export async function searchCompanies(env, q, limit = 50) {
  if (!has(env, "HIST")) return [];
  const s = String(q || "").replace(/[%_\\]/g, "").trim().slice(0, 40);
  if (!s) return [];
  const rows = await all(env.HIST, "SELECT bizno, cid, nm, wins, win_amt, last_win FROM companies WHERE nm >= ? AND nm < ? ORDER BY nm LIMIT ?", s, s + "￿", lim(limit));
  return rows.length ? rows : all(env.HIST, "SELECT bizno, cid, nm, wins, win_amt, last_win FROM companies WHERE nm LIKE ? ORDER BY wins DESC LIMIT ?", `%${s}%`, lim(limit));
}

/** 업체의 최근 낙찰 (winner_bizno 색인) */
export const winsOf = (env, bizno, limit = 20) => (has(env, "HIST")
  ? all(env.HIST, "SELECT id, no, ord, kind, name, org, category, openg_dt, amt, rate, prtcpt_n FROM awards WHERE winner_bizno=? ORDER BY openg_dt DESC LIMIT ?", bizno, lim(limit))
  : Promise.resolve([]));

/** 업체가 투찰한 공고 수 (HISTB, 수집 범위 안에서만: '부분 집계') */
export async function bidCountOf(env, bizno) {
  if (!has(env, "HISTB")) return null;
  const r = await first(env.HISTB, "SELECT COUNT(*) AS n FROM bidders WHERE bizno=?", bizno);
  return r ? Number(r.n) : null;
}

/** 월별 집계 (dim: cat | org | kind 등 compute_stats 가 쓰는 값). ym 은 "YYYY-MM" 이상 */
export const statsMonth = (env, dim, key, sinceYm = "0000-00", limit = 60) => (has(env, "HIST")
  ? all(env.HIST, "SELECT ym, kind, notices, awards, nobids, avg_rate, p25, p50, p75, avg_prtcpt, sum_amt FROM stats_month WHERE dim=? AND key=? AND ym >= ? ORDER BY ym DESC LIMIT ?", dim, key, sinceYm, lim(limit, 240))
  : Promise.resolve([]));

// ---------------------------------------------------------------- 상태 (/admin, 업체 페이지의 '부분 집계')
/** 수집 상태 한 번에: 서비스별 상태, 마지막 크론 결과, 커서, 투찰업체 수집 범위 */
export async function collectStatus(env) {
  const rows = await all(env.DB, "SELECT k, v FROM meta WHERE k LIKE 'svc:%' OR k LIKE 'cur\\_%' ESCAPE '\\' OR k IN ('collect_last','last_sync','bidder_coverage','status_values_seen','attach_rejected','rows_written_month') OR k LIKE 'agency_fields:%' LIMIT 100");
  const out = { services: {}, cursors: {}, last: null, last_sync: null, bidder_coverage: "", status_values_seen: [], attach_rejected: 0, rows_written_month: 0, agency_fields: {} };
  for (const { k, v } of rows) {
    if (k.startsWith("svc:")) out.services[k.slice(4)] = parse(v, { state: "error" });
    else if (k.startsWith("cur_")) out.cursors[k] = v;
    else if (k.startsWith("agency_fields:")) out.agency_fields[k.slice(14)] = String(v).split(",");
    else if (k === "collect_last") out.last = parse(v, null);
    else if (k === "status_values_seen") out.status_values_seen = String(v).split("\n").filter(Boolean);
    else if (k === "attach_rejected" || k === "rows_written_month") out[k] = Number(v) || 0;
    else out[k] = v;
  }
  return out;
}
