// 조달청 나라장터 입찰공고정보서비스 (공공데이터포털) 수집기.
// 명세: 조달청_OpenAPI참고자료_나라장터_입찰공고정보서비스_1.3 (2026-11-10)
//  - 조회기간 최대 7일, 개발계정 일 1,000회, numOfRows 최대 999
import { mockFetch } from "./mock.js";
import { kstNowStr } from "./util.js";
import { LATEST } from "./alerts.js";
import { logEvent } from "./monitor.js";

// 같은 서비스가 두 버전으로 열려 있다. 키는 활용 신청한 버전에서만 통한다.
//  - 현행: .../ad/BidPublicInfoService   , 기능 이름에 접미사 없음 (지금 신청하면 보통 이것)
//  - 이전: .../ad/BidPublicInfoService02 , 모든 기능 이름 끝에 "02"
// G2B_API_VERSION 으로 고정할 수 있고("current" | "02"), 비어 있으면 현행부터 시도해 키가 통하는 쪽을 쓴다.
const VARIANTS = {
  current: { base: "https://apis.data.go.kr/1230000/ad/BidPublicInfoService", suffix: "" },
  "02": { base: "https://apis.data.go.kr/1230000/ad/BidPublicInfoService02", suffix: "02" },
};
export const KINDS = {
  물품: "getBidPblancListInfoThng",
  용역: "getBidPblancListInfoServc",
  공사: "getBidPblancListInfoCnstwk",
};
const OP_REGION = "getBidPblancListInfoPrtcptPsblRgn";
const OP_LICENSE = "getBidPblancListInfoLicenseLimit";
let chosen = null; // 이 인스턴스에서 키가 통한 버전
const KEY_MISMATCH = /SERVICE_KEY_IS_NOT_REGISTERED|NO_OPENAPI_SERVICE/;
const ROWS = 999;

// KST "YYYYMMDDHHMM"
export function kstStamp(date) {
  const d = new Date(date.getTime() + 9 * 3600e3);
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}${p(d.getUTCHours())}${p(d.getUTCMinutes())}`;
}
export { kstNowStr };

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
  const fixed = VARIANTS[env.G2B_API_VERSION] ? env.G2B_API_VERSION : null;
  const order = fixed ? [fixed] : chosen ? [chosen] : ["current", "02"];
  let lastErr;
  for (const v of order) {
    try {
      const out = await callVariant(env, VARIANTS[v], op, bgn, end);
      if (!fixed) chosen = v;
      return out;
    } catch (e) {
      lastErr = e;
      if (!KEY_MISMATCH.test(String(e.message))) throw e; // 키 불일치가 아닌 오류는 다른 버전으로 넘기지 않는다
    }
  }
  if (!fixed && chosen) chosen = null; // 다음 호출에서 두 버전을 다시 시도
  throw lastErr;
}

async function callVariant(env, variant, baseOp, bgn, end) {
  const op = baseOp + variant.suffix;
  const out = [];
  for (let page = 1; page <= 20; page++) {
    const qs = new URLSearchParams({ numOfRows: String(ROWS), pageNo: String(page), type: "json", inqryDiv: "1", inqryBgnDt: bgn, inqryEndDt: end });
    // serviceKey 는 포털이 발급한 값 그대로(이미 인코딩된 키일 수 있어 직접 붙임)
    const url = `${variant.base}/${op}?serviceKey=${env.G2B_SERVICE_KEY}&${qs}`;
    const res = env.G2B_MOCK === "1" ? await mockFetch(op, qs) : await fetch(url, { signal: AbortSignal.timeout(20000) });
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

// 공공 API 값은 길이만 자른다 (한 행이 페이지·메일 제목을 망가뜨리지 않게). 형식 검증은 실제 응답을 확인한 뒤에 정한다
const str = (v, n) => String(v ?? "").trim().slice(0, n);

export function normalize(it, kind) {
  return {
    id: `${it.bidNtceNo}-${it.bidNtceOrd || "000"}`,
    no: it.bidNtceNo,
    ord: it.bidNtceOrd || "000",
    kind,
    name: str(it.bidNtceNm, 300) || "(공고명 없음)",
    org: str(it.ntceInsttNm, 120),
    dminstt: str(it.dminsttNm, 120),
    ntce_kind: it.ntceKindNm || "",
    contract_method: it.cntrctCnclsMthdNm || "",
    award_method: it.sucsfbidMthdNm || "",
    presmpt: num(it.presmptPrce),
    budget: num(it.asignBdgtAmt),
    lwlt_rate: num(it.sucsfbidLwltRate),
    category: str(it.pubPrcrmntClsfcNm || it.pubPrcrmntMidclsfcNm, 120),
    ntce_dt: it.bidNtceDt || it.rgstDt || "",
    clse_dt: it.bidClseDt || "",
    openg_dt: it.opengDt || "",
    url: str(it.bidNtceDtlUrl || it.bidNtceUrl, 500),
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

/** 마지막 동기화 이후 공고를 받아 D1에 저장. 반환: { count: 저장 건수, stamp } */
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
    // 마감일 형식이 명세(YYYY-MM-DD HH:MM)와 다르면 마감 판정·정렬이 틀어지므로 건수만 경고로 남긴다 (값은 그대로 저장)
    const odd = items.filter((it) => it.bidClseDt && !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(it.bidClseDt)).length;
    if (odd) await logEvent(env, "warn", "sync", `${kind} 마감일 형식 다름 ${odd}건`);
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
  // stamp: 이번 수집에서 처음 들어온 공고의 first_seen 값 (새 공고만 골라낼 때 쓴다)
  return { count, stamp };
}

/** 목록 페이지의 공통 숫자(진행 중·오늘 새 공고·48시간 안 마감)를 한 번 계산해 meta 에 저장한다.
 *  수집이 실패한 시간에도 마감된 공고가 빠지도록 수집과 따로 매시 실행한다. */
export async function refreshStats(env, now = new Date()) {
  const nowK = kstNowStr(now), soonK = kstNowStr(new Date(now.getTime() + 2 * 864e5));
  const st = await env.DB.prepare(`SELECT COUNT(*) AS active, COALESCE(SUM(ntce_dt >= ?2),0) AS today, COALESCE(SUM(clse_dt <> '' AND clse_dt <= ?3),0) AS closing
    FROM bids WHERE (clse_dt = '' OR clse_dt >= ?1) AND ntce_kind <> '취소공고' AND ${LATEST}`).bind(nowK, nowK.slice(0, 10), soonK).first();
  await env.DB.prepare("INSERT INTO meta (k,v) VALUES ('stats',?1) ON CONFLICT(k) DO UPDATE SET v=?1").bind(JSON.stringify(st)).run();
  return st;
}
