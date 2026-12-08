// 조달청 나라장터 입찰공고정보서비스 (공공데이터포털) 매시 수집. [WS1] 공용 클라이언트(src/collect)로 다시 썼다. 내보내는 이름은 그대로.
// 명세: 조달청_OpenAPI참고자료_나라장터_입찰공고정보서비스_1.3 (2026-11-10)
//  - 조회기간 최대 7일, 개발계정 일 1,000회, numOfRows 최대 999
//  - 공고 원문(raw)은 상세 페이지·참가자격 판별에 쓰는 값만 남긴다 (담당자 이름·이메일 등 개인 정보는 저장하지 않는다)
//  - 첨부 주소(attach)·참가자격(qual)·재공고(re_ntce, bef_no)·면허/지역 자식 행·HIST 공고 이력을 함께 채운다
//  - 재공고·취소공고는 bid_events 에 남긴다 (아침 메일의 유찰·재공고 칸)
import { mockFetcher } from "./mock.js";
import { kstNowStr } from "./util.js";
import { LATEST } from "./alerts.js";
import { logEvent } from "./monitor.js";
import { warnOncePerDay } from "./platform.js";
import { fetchFamily, NotEnabledError, QuotaError, G2BError } from "./collect/g2b-client.js";
import { kstStamp, KIND_LABEL } from "./collect/specs.js";
import { bid as normBid, notice as normNotice, licenseRows, regionRows, dropDiag, bidId } from "./collect/normalize.js";
import { upsert, replaceChildren } from "./collect/tables.js";
import { localMeter } from "./collect/quota.js";
import { allowedHosts } from "./collect/urls.js";
import { enabledSources } from "./collect/agency.js";

// 공고 목록 오퍼레이션 (예전 이름 표: 다른 곳에서 쓰면 그대로 쓸 수 있게 남겨 둔다)
export const KINDS = { 물품: "getBidPblancListInfoThng", 용역: "getBidPblancListInfoServc", 공사: "getBidPblancListInfoCnstwk" };
const SLUGS = ["thng", "servc", "cnstwk"];
export { kstStamp, kstNowStr };

// 같은 서비스가 두 버전으로 열려 있다 (현행 / 02). 키는 활용 신청한 버전에서만 통한다.
// G2B_API_VERSION 으로 고정할 수 있고("current" | "02"), 비어 있으면 현행부터 시도해 키가 통하는 쪽을 쓴다.
let chosen = null;
const VARIANTS = ["current", "02"];

// 크론 한 번에 쓰는 외부 호출 수 (무료 요금제의 하위 요청 한도 50 안에서 다른 수집기 몫을 남긴다)
const SYNC_BUDGET = 18;

async function mockForce(env) {
  try { const r = await env.DB.prepare("SELECT v FROM meta WHERE k='mock_force'").first(); return r?.v ? JSON.parse(r.v) : {}; } catch { return {}; }
}
export async function fetchImplFor(env) {
  return env.G2B_MOCK === "1" ? mockFetcher(await mockForce(env)) : (u, i) => fetch(u, i);
}

// 버전을 골라 한 묶음을 받는다 (키가 맞지 않으면 다른 버전으로 한 번 더)
async function callFamily(env, base) {
  const fixed = VARIANTS.includes(env.G2B_API_VERSION) ? env.G2B_API_VERSION : null;
  const order = fixed ? [fixed] : chosen ? [chosen, ...VARIANTS.filter((v) => v !== chosen)] : VARIANTS;
  let lastErr;
  for (const variant of order) {
    try {
      const r = await fetchFamily({ ...base, variant });
      if (!fixed) chosen = variant;
      return r.items;
    } catch (e) {
      lastErr = e;
      if (!(e instanceof NotEnabledError)) throw e; // 키 불일치가 아닌 오류는 다른 버전으로 넘기지 않는다
    }
  }
  if (!fixed) chosen = null;
  throw lastErr;
}

/** 마지막 동기화 이후 공고를 받아 D1에 저장. 반환: { count: 저장 건수, stamp, events, notices, children } */
export async function sync(env, now = new Date()) {
  const db = env.DB;
  const last = (await db.prepare("SELECT v FROM meta WHERE k='last_sync'").first())?.v;
  const maxBack = new Date(now.getTime() - 6.9 * 864e5); // API 조회기간 7일 제한
  let from = last ? new Date(last) : new Date(now.getTime() - 3 * 864e5);
  from = new Date(Math.max(from.getTime() - 15 * 60e3, maxBack.getTime())); // 15분 겹치게
  const stamp = kstNowStr(now);
  const meter = localMeter(env, now);
  const base = { env, service: "bid", from, to: now, fetchImpl: await fetchImplFor(env), meter: meter.meter, budget: { left: SYNC_BUDGET },
    log: (lv, m) => logEvent(env, lv, "sync", m) };
  let sources = [], extra = "";
  try {
    const { results } = await db.prepare("SELECT k, v FROM settings WHERE k IN ('agency_sources','attach_hosts_extra')").all();
    for (const r of results) { if (r.k === "agency_sources") sources = enabledSources(r.v); else extra = r.v; }
  } catch {}
  const hosts = allowedHosts(sources, extra);

  try {
    let count = 0, rejected = 0;
    const events = [], notices = [], ids = [];
    for (const slug of SLUGS) {
      const kind = KIND_LABEL[slug];
      const items = await callFamily(env, { ...base, family: "list", kind: slug });
      // 마감일 형식이 명세(YYYY-MM-DD HH:MM)와 다르면 마감 판정·정렬이 틀어지므로 건수만 경고로 남긴다 (값은 그대로 저장)
      const odd = items.filter((it) => it.bidClseDt && !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(it.bidClseDt)).length;
      if (odd) await logEvent(env, "warn", "sync", `${kind} 마감일 형식 다름 ${odd}건`);
      const rows = [];
      for (const it of items) {
        if (!it?.bidNtceNo) continue;
        const r = normBid(it, kind, { hosts });
        rejected += r._rejected || 0;
        rows.push({ ...dropDiag(r), first_seen: stamp, updated_at: stamp });
        ids.push(r.id);
        notices.push(normNotice(it, kind));
        if (r.re_ntce && r.bef_no) events.push({ bid_id: r.id, type: "renotice", at: now.toISOString(), ref: r.bef_no, detail: "" });
        if (r.ntce_kind === "취소공고") events.push({ bid_id: r.id, type: "cancel", at: now.toISOString(), ref: "", detail: "" });
      }
      await upsert(env, "bids", rows, { hosts, now });
      count += rows.length;
    }

    // 참가가능지역 / 면허제한: 공고번호별로 모아, 바뀐 공고만 자식 행을 다시 쓴다 (bids.regions·licenses 도 함께)
    const group = (rows) => { const m = new Map(); for (const r of rows) { if (!m.has(r.bid_id)) m.set(r.bid_id, []); m.get(r.bid_id).push(r); } return m; };
    const reg = group(regionRows(await callFamily(env, { ...base, family: "region" })));
    const lic = group(licenseRows(await callFamily(env, { ...base, family: "license" })));
    const children = await replaceChildren(env, lic, reg);

    if (events.length) await upsert(env, "bid_events", events, { now });
    // 공고 이력(HIST): 바인딩이 없으면 건너뛴다. 참가 지역이 한 시·도뿐이면 sido 를 채운다
    let hist = { missing: true };
    if (env.HIST && notices.length) {
      for (const n of notices) {
        const sidos = [...new Set((reg.get(n.id) || []).map((r) => r.sido).filter((s) => s && s !== "전국"))];
        if (sidos.length === 1) n.sido = sidos[0];
      }
      hist = await upsert(env, "notices", notices, { now });
    }
    const tail = [db.prepare("INSERT INTO meta (k,v) VALUES ('last_sync',?1) ON CONFLICT(k) DO UPDATE SET v=?1").bind(now.toISOString())];
    if (rejected) tail.push(db.prepare("INSERT INTO meta (k,v) VALUES ('attach_rejected',?1) ON CONFLICT(k) DO UPDATE SET v=CAST(COALESCE(meta.v,'0') AS INTEGER)+?1").bind(rejected));
    tail.push(db.prepare("INSERT INTO meta (k,v) VALUES ('svc:bid',?1) ON CONFLICT(k) DO UPDATE SET v=?1").bind(JSON.stringify({ state: "ok", detail: `${count}건`, at: now.toISOString() })));
    await db.batch(tail);
    await meter.flush();
    // stamp: 이번 수집에서 처음 들어온 공고의 first_seen 값 (새 공고만 골라낼 때 쓴다)
    return { count, stamp, events: events.length, notices: hist.missing ? 0 : hist.written, children, ids: ids.length };
  } catch (e) {
    await meter.flush();
    // 활용신청 전·한도 초과는 실패로 보지 않고 상태만 남긴다 (커서는 그대로 → 다음에 빠진 기간을 다시 받는다)
    const state = e instanceof NotEnabledError ? "not_enabled" : e instanceof QuotaError ? "quota" : "error";
    try { await db.prepare("INSERT INTO meta (k,v) VALUES ('svc:bid',?1) ON CONFLICT(k) DO UPDATE SET v=?1").bind(JSON.stringify({ state, detail: String(e?.message || e).slice(0, 200), at: now.toISOString() })).run(); } catch {}
    if (state === "not_enabled" || state === "quota") {
      // 매시 돌아도 경고는 하루 한 번만 (상태는 위 meta 'svc:bid' 로 /admin 에 보인다)
      await warnOncePerDay(env, `svc:bid:${state}`, "sync", `입찰공고 수집 건너뜀 (${state === "quota" ? "한도 초과" : "활용신청 전"}): ${String(e?.message || e).slice(0, 120)}`);
      return { count: 0, stamp, skipped: state };
    }
    throw e instanceof G2BError ? new Error(`G2B API error: ${e.message}`) : e;
  }
}

// 예전 이름: 공고 한 건 → bids 행 (열 이름은 그대로, 새 열 포함)
export function normalize(it, kind) { return dropDiag(normBid(it, kind)); }
export { bidId };

/** 목록 페이지의 공통 숫자(진행 중·오늘 새 공고·48시간 안 마감)를 한 번 계산해 meta 에 저장한다.
 *  수집이 실패한 시간에도 마감된 공고가 빠지도록 수집과 따로 매시 실행한다. */
export async function refreshStats(env, now = new Date()) {
  const nowK = kstNowStr(now), soonK = kstNowStr(new Date(now.getTime() + 2 * 864e5));
  const st = await env.DB.prepare(`SELECT COUNT(*) AS active, COALESCE(SUM(ntce_dt >= ?2),0) AS today, COALESCE(SUM(clse_dt <> '' AND clse_dt <= ?3),0) AS closing
    FROM bids WHERE (clse_dt = '' OR clse_dt >= ?1) AND ntce_kind <> '취소공고' AND ${LATEST}`).bind(nowK, nowK.slice(0, 10), soonK).first();
  await env.DB.prepare("INSERT INTO meta (k,v) VALUES ('stats',?1) ON CONFLICT(k) DO UPDATE SET v=?1").bind(JSON.stringify(st)).run();
  return st;
}
