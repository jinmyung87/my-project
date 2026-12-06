// 조달청 나라장터 입찰공고정보서비스 (공공데이터포털) 수집기.
// 명세: 조달청_OpenAPI참고자료_나라장터_입찰공고정보서비스_1.3 (2026-11-10)
//  - 조회기간 최대 7일, 개발계정 일 1,000회, numOfRows 최대 999
import { mockFetch } from "./mock.js";

const BASE = "https://apis.data.go.kr/1230000/ad/BidPublicInfoService02";
export const KINDS = {
  물품: "getBidPblancListInfoThng02",
  용역: "getBidPblancListInfoServc02",
  공사: "getBidPblancListInfoCnstwk02",
};
const OP_REGION = "getBidPblancListInfoPrtcptPsblRgn";
const OP_LICENSE = "getBidPblancListInfoLicenseLimit02";
const ROWS = 999;

// KST "YYYYMMDDHHMM"
export function kstStamp(date) {
  const d = new Date(date.getTime() + 9 * 3600e3);
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}${p(d.getUTCHours())}${p(d.getUTCMinutes())}`;
}
// API의 "YYYY-MM-DD HH:MM:SS"(KST) → 비교 가능한 문자열 그대로 사용
export const kstNowStr = (date = new Date()) =>
  new Date(date.getTime() + 9 * 3600e3).toISOString().slice(0, 19).replace("T", " ");

function itemsOf(json) {
  const body = json?.response?.body;
  if (!body) {
    const err = json?.response?.header?.resultMsg || json?.OpenAPI_ServiceResponse?.cmmMsgHeader?.errMsg || "unknown";
    throw new Error("G2B API error: " + err);
  }
  let items = body.items;
  if (!items) return { items: [], total: Number(body.totalCount || 0) };
  if (!Array.isArray(items)) items = items.item ?? [];
  if (!Array.isArray(items)) items = [items];
  return { items, total: Number(body.totalCount || 0) };
}

async function callAll(env, op, bgn, end) {
  const out = [];
  for (let page = 1; page <= 20; page++) {
    const qs = new URLSearchParams({ numOfRows: String(ROWS), pageNo: String(page), type: "json", inqryDiv: "1", inqryBgnDt: bgn, inqryEndDt: end });
    // serviceKey 는 포털이 발급한 값 그대로(이미 인코딩된 키일 수 있어 직접 붙임)
    const url = `${BASE}/${op}?serviceKey=${env.G2B_SERVICE_KEY}&${qs}`;
    const res = env.G2B_MOCK === "1" ? await mockFetch(op, qs) : await fetch(url);
    const text = await res.text();
    let json;
    try { json = JSON.parse(text); } catch { throw new Error(`G2B non-JSON (${res.status}): ${text.slice(0, 200)}`); }
    const { items, total } = itemsOf(json);
    out.push(...items);
    if (out.length >= total || items.length < ROWS) break;
  }
  return out;
}

const num = (v) => {
  const n = Number(String(v ?? "").replace(/,/g, ""));
  return Number.isFinite(n) && n > 0 ? n : null;
};

export function normalize(it, kind) {
  return {
    id: `${it.bidNtceNo}-${it.bidNtceOrd || "000"}`,
    no: it.bidNtceNo,
    ord: it.bidNtceOrd || "000",
    kind,
    name: it.bidNtceNm || "(공고명 없음)",
    org: it.ntceInsttNm || "",
    dminstt: it.dminsttNm || "",
    ntce_kind: it.ntceKindNm || "",
    contract_method: it.cntrctCnclsMthdNm || "",
    award_method: it.sucsfbidMthdNm || "",
    presmpt: num(it.presmptPrce),
    budget: num(it.asignBdgtAmt),
    lwlt_rate: num(it.sucsfbidLwltRate),
    category: it.pubPrcrmntClsfcNm || it.pubPrcrmntMidclsfcNm || "",
    ntce_dt: it.bidNtceDt || it.rgstDt || "",
    clse_dt: it.bidClseDt || "",
    openg_dt: it.opengDt || "",
    url: it.bidNtceDtlUrl || it.bidNtceUrl || "",
  };
}

const UPSERT = `INSERT INTO bids (id,no,ord,kind,name,org,dminstt,ntce_kind,contract_method,award_method,presmpt,budget,lwlt_rate,category,ntce_dt,clse_dt,openg_dt,url,raw,first_seen,updated_at)
VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18,?19,?20,?20)
ON CONFLICT(id) DO UPDATE SET name=excluded.name, ntce_kind=excluded.ntce_kind, contract_method=excluded.contract_method,
 award_method=excluded.award_method, presmpt=excluded.presmpt, budget=excluded.budget, lwlt_rate=excluded.lwlt_rate,
 category=excluded.category, clse_dt=excluded.clse_dt, openg_dt=excluded.openg_dt, url=excluded.url, raw=excluded.raw, updated_at=excluded.updated_at`;

async function batched(db, stmts) {
  for (let i = 0; i < stmts.length; i += 50) await db.batch(stmts.slice(i, i + 50));
}

/** 마지막 동기화 이후 공고를 받아 D1에 저장. 반환: 저장 건수 */
export async function sync(env, now = new Date()) {
  const db = env.DB;
  const last = (await db.prepare("SELECT v FROM meta WHERE k='last_sync'").first())?.v;
  const maxBack = new Date(now.getTime() - 6.9 * 864e5); // API 조회기간 7일 제한
  let from = last ? new Date(last) : new Date(now.getTime() - 3 * 864e5);
  from = new Date(Math.max(from.getTime() - 15 * 60e3, maxBack.getTime())); // 15분 겹치게
  const bgn = kstStamp(from), end = kstStamp(now);
  const stamp = kstNowStr(now);

  let count = 0;
  for (const [kind, op] of Object.entries(KINDS)) {
    const items = await callAll(env, op, bgn, end);
    const stmts = items.filter((it) => it.bidNtceNo).map((it) => {
      const r = normalize(it, kind);
      return db.prepare(UPSERT).bind(r.id, r.no, r.ord, r.kind, r.name, r.org, r.dminstt, r.ntce_kind, r.contract_method,
        r.award_method, r.presmpt, r.budget, r.lwlt_rate, r.category, r.ntce_dt, r.clse_dt, r.openg_dt, r.url, JSON.stringify(it), stamp);
    });
    await batched(db, stmts);
    count += stmts.length;
  }

  // 참가가능지역 / 면허제한: 공고번호별로 모아 갱신
  const group = (rows, field) => {
    const m = new Map();
    for (const r of rows) {
      const id = `${r.bidNtceNo}-${r.bidNtceOrd || "000"}`;
      const v = (r[field] || "").trim();
      if (!v) continue;
      if (!m.has(id)) m.set(id, new Set());
      m.get(id).add(v);
    }
    return m;
  };
  const regions = group(await callAll(env, OP_REGION, bgn, end), "prtcptPsblRgnNm");
  const licenses = group(await callAll(env, OP_LICENSE, bgn, end), "lcnsLmtNm");
  await batched(db, [...regions].map(([id, s]) => db.prepare("UPDATE bids SET regions=? WHERE id=?").bind([...s].join(","), id)));
  await batched(db, [...licenses].map(([id, s]) => db.prepare("UPDATE bids SET licenses=? WHERE id=?").bind([...s].join(" / "), id)));

  await db.prepare("INSERT INTO meta (k,v) VALUES ('last_sync',?1) ON CONFLICT(k) DO UPDATE SET v=?1").bind(now.toISOString()).run();
  return count;
}
