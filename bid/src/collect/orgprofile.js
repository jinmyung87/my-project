// 발주기관 분석 (순수 함수). PC 에이전트(compute_stats)가 로컬 사본의 최근 3년 개찰 결과로 계산해 HIST.org_profile 에 쓴다.
// 화면(/agency, /agencies, 공고 상세 상자)은 이 표만 읽는다.
//   한 기관마다 kind='전체' 한 줄 + 구분(물품·용역·공사)별 한 줄. 전체 줄에만 연도별·구분별·상위 업체 JSON 을 담는다.
//   Cloudflare 무료 플랜의 하루 쓰기 한도 때문에 에이전트는 바뀐 줄만 보낸다 (rowHash 로 비교). 빠진 기관은 awards=0 줄을 보내 지운다.
import { WINDOW_YEARS } from "./concentration.js";

export const ORG_MIN = 3;            // 낙찰 3건 미만 기관·구분은 싣지 않는다 (숫자가 너무 작아 비율이 흔들린다)
export const ORG_TOPS = 10;          // 상위 수주 업체 수
export const ORG_DAILY_MAX = 15000;  // 하루에 보내는 최대 줄 수 (첫 적재는 며칠에 나눠 채운다)
export { WINDOW_YEARS };
const KINDS = ["물품", "용역", "공사"];
export const KIND_ALL = "전체";

const r1 = (x) => Math.round(x * 10) / 10;

function blank() {
  return { org: "", orgDt: "", awards: 0, nobids: 0, amt: 0, sole: 0, known: 0, psum: 0, pn: 0, firms: new Map(), years: new Map(), kinds: new Map(), last: "" };
}

/**
 * rows: [{org_cd, org, kind, status, winner_bizno, winner_nm, prtcpt_n, amt, openg_dt}] (낙찰·유찰 모두)
 * → [{org_cd, kind, org, awards, nobids, amt, sole, known, sole_pct, avg_prtcpt, firms, top_pct, top_nm, years, kinds, tops, last_dt}]
 */
export function buildOrgProfiles(rows, { since = "", minAwards = ORG_MIN } = {}) {
  const groups = new Map();
  const get = (k) => { let g = groups.get(k); if (!g) { g = blank(); groups.set(k, g); } return g; };
  for (const a of rows || []) {
    const code = String(a.org_cd || "").trim();
    if (!code) continue;
    const dt = String(a.openg_dt || "");
    if (since && dt.slice(0, 10) < since) continue;
    const kind = KINDS.includes(a.kind) ? a.kind : "";
    const awarded = a.status === "awarded" && /^\d{10}$/.test(String(a.winner_bizno || ""));
    const nobid = a.status === "nobid";
    if (!awarded && !nobid) continue;
    for (const k of kind ? [`${code}|${KIND_ALL}`, `${code}|${kind}`] : [`${code}|${KIND_ALL}`]) {
      const g = get(k);
      if (a.org && dt >= g.orgDt) { g.org = String(a.org); g.orgDt = dt; }
      if (nobid) { g.nobids++; continue; }
      const amt = Number(a.amt) > 0 ? Math.round(Number(a.amt)) : 0;
      const p = Number(a.prtcpt_n);
      g.awards++; g.amt += amt;
      if (p > 0) { g.known++; g.psum += p; g.pn++; if (p === 1) g.sole++; }
      const f = g.firms.get(a.winner_bizno) || { b: a.winner_bizno, nm: "", n: 0, amt: 0, sole: 0 };
      f.n++; f.amt += amt; if (p === 1) f.sole++; if (a.winner_nm) f.nm = String(a.winner_nm).slice(0, 80);
      g.firms.set(a.winner_bizno, f);
      const y = dt.slice(0, 4);
      if (/^\d{4}$/.test(y)) {
        const yy = g.years.get(y) || { y, n: 0, amt: 0, sole: 0, known: 0 };
        yy.n++; yy.amt += amt; if (p > 0) yy.known++; if (p === 1) yy.sole++;
        g.years.set(y, yy);
      }
      if (kind) { const kk = g.kinds.get(kind) || { k: kind, n: 0, amt: 0 }; kk.n++; kk.amt += amt; g.kinds.set(kind, kk); }
      if (dt > g.last) g.last = dt;
    }
  }
  const out = [];
  for (const [key, g] of groups) {
    if (g.awards < minAwards) continue;
    const [org_cd, kind] = key.split("|");
    const tops = [...g.firms.values()].sort((a, b) => b.n - a.n || b.amt - a.amt || (a.b < b.b ? -1 : 1));
    const top = tops[0];
    const all = kind === KIND_ALL;
    out.push({
      org_cd, kind, org: g.org.slice(0, 120), awards: g.awards, nobids: g.nobids, amt: g.amt, sole: g.sole, known: g.known,
      sole_pct: g.known ? r1((g.sole / g.known) * 100) : null,
      avg_prtcpt: g.pn ? r1(g.psum / g.pn) : null,
      firms: g.firms.size,
      top_pct: top ? r1((top.n / g.awards) * 100) : null,
      top_nm: top ? top.nm : "",
      years: all ? JSON.stringify([...g.years.values()].sort((a, b) => (a.y < b.y ? -1 : 1))) : "",
      kinds: all ? JSON.stringify([...g.kinds.values()].sort((a, b) => b.n - a.n)) : "",
      tops: JSON.stringify(tops.slice(0, all ? ORG_TOPS : 3).map((f) => ({ b: f.b, nm: f.nm, n: f.n, amt: f.amt, sole: f.sole }))),
      last_dt: g.last.slice(0, 10),
    });
  }
  return out.sort((a, b) => b.awards - a.awards || (a.org_cd < b.org_cd ? -1 : 1));
}

export const orgKey = (r) => `${r.org_cd}|${r.kind}`;

/** 줄 내용이 바뀌었는지 비교할 때 쓰는 문자열 해시 (FNV-1a 32비트, 16진수) */
export function rowHash(r) {
  const s = [r.org, r.awards, r.nobids, r.amt, r.sole, r.known, r.sole_pct, r.avg_prtcpt, r.firms, r.top_pct, r.top_nm, r.years, r.kinds, r.tops, r.last_dt].join("\u0001");
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, "0");
}

/**
 * 보낼 줄 고르기: 새로 생겼거나 바뀐 줄 + 사라진 줄(awards=0 으로 지우기). 사라진 줄을 먼저, 그다음 낙찰이 많은 기관부터 max 줄까지.
 * sent: Map(key → hash)  → { send: [...rows], marks: [[key, hash|null]] }  (null 은 보냄 기록에서 지우라는 뜻)
 */
export function pickChanged(rows, sent, { max = ORG_DAILY_MAX, updated = "" } = {}) {
  const now = new Set();
  const changed = [];
  for (const r of rows) {
    const k = orgKey(r); now.add(k);
    const h = rowHash(r);
    if (sent.get(k) !== h) changed.push([r, k, h]);
  }
  const gone = [...sent.keys()].filter((k) => !now.has(k)).map((k) => {
    const [org_cd, kind] = k.split("|");
    return [{ org_cd, kind, awards: 0 }, k, null];
  });
  const pick = [...gone, ...changed].slice(0, Math.max(0, max));
  return { send: pick.map(([r]) => ({ ...r, updated })), marks: pick.map(([, k, h]) => [k, h]), left: gone.length + changed.length - pick.length };
}

/** 화면용 짧은 설명 (기관 한 줄 → 입찰 판단에 쓸 문장들) */
export function orgNotes(p) {
  const out = [];
  if (!p || !(p.awards > 0)) return out;
  if (p.avg_prtcpt != null) {
    if (p.avg_prtcpt <= 3) out.push(`평균 참가 업체가 ${p.avg_prtcpt}곳으로 경쟁이 적은 편입니다.`);
    else if (p.avg_prtcpt >= 50) out.push(`평균 참가 업체가 ${p.avg_prtcpt}곳으로 경쟁이 매우 치열합니다 (적격심사·추첨형이 많은 기관일 수 있습니다).`);
  }
  if (p.sole_pct != null && p.sole_pct >= 40) out.push(`참가 업체가 한 곳뿐이었던 입찰이 ${p.sole_pct}%입니다. 공고를 놓치지 않으면 기회가 될 수 있습니다.`);
  if (p.top_pct != null && p.top_pct >= 40 && p.awards >= 5) out.push(`낙찰의 ${p.top_pct}%를 한 업체가 가져갔습니다. 기존 업체와 경쟁해야 할 가능성이 큽니다.`);
  const tot = p.awards + (p.nobids || 0);
  if (tot >= 5 && p.nobids / tot >= 0.2) out.push(`유찰이 ${Math.round((p.nobids / tot) * 100)}%로 많은 편입니다. 재공고를 노려볼 수 있습니다.`);
  return out;
}
