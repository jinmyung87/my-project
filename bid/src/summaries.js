// [AI 공고 요약] 표(bid_summaries·summary_reqs)를 읽고 쓰는 곳. 화면은 src/features/summary.js, 준비 판정은 src/summary-gate.js.
//   요청:  requestSummary()  한도 확인 + 요약 줄 + 첫 작업 + 요청 기록을 한 트랜잭션(batch)으로
//   작업:  fetch_attachments → extract_text → ai_summary (jobs.js 의 NEXT). 넘어갈 때 linkSummary(), 끝내 실패하면 failSummary()
//   저장:  cleanSummary() 로 다시 검사하고 줄인 뒤 saveSummary() (PUT /api/agent/bids/<id>/summary)
//   정리:  expireStmts()  48시간 넘게 기다렸거나 마감된 요청을 끝낸다 (매시 정리의 batch 에 들어간다)
// 요약은 공고번호마다 하나이고 모두 함께 본다. 새로 만들기 시작한 요청(used=1)만 이용 횟수에 세고, 실패하면 되돌린다.
// 시작한 횟수(starts)는 실패해도 되돌리지 않는다: 이용 한도의 START_X 배를 넘으면 그달에는 더 시작하지 않는다.
import { kstNowStr, randomId } from "./util.js";
import { siteIsLocal } from "./http.js";
import { SUMMARY_WAIT_H } from "./summary-gate.js";

// ---------------------------------------------------------------- 정해진 모양
export const SECTIONS = { who: "참가 자격", docs: "낼 서류", schedule: "일정", money: "금액과 대금", score: "평가 방법", work: "할 일", risk: "주의할 조건" };
export const LIMIT = Object.freeze({ overview: 300, t: 200, q: 200, f: 200, items: 8, check: 200, checks: 8, files: 60, why: 100, bytes: 60000 });
export const MAX_TRIES = 3; // 같은 차수를 하루에 이만큼 만들다 실패하면 그날은 더 만들지 않는다 (비용)
export const START_X = 3;   // 한 구독이 한 달에 새로 만들기 시작할 수 있는 횟수 = 이용 한도의 몇 배 (실패한 것도 센다)

// 사용자에게 그대로 보여도 되는 실패 이유. 나머지 이유(에이전트가 보낸 글)는 관리자 화면에만 나온다
export const WHY = Object.freeze({
  late: `${SUMMARY_WAIT_H}시간 안에 만들지 못해 요청을 끝냈습니다.`,
  closed: "만드는 동안 공고가 마감되어 요청을 끝냈습니다.",
  budget: "이번 달 AI 이용 한도에 닿아 만들지 못했습니다. 다음 달에 다시 요청해 주세요.",
  download: "첨부 파일을 내려받지 못했습니다. 나라장터가 붐비는 시간일 수 있으니 잠시 뒤 다시 요청해 주세요.",
  canceled: "운영자가 작업을 멈췄습니다.",
  moved: "기다리는 동안 공고가 정정되거나 취소되어 요청을 끝냈습니다.",
});

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
// 보이지 않는 글자·제어 문자·방향 바꾸기 글자를 지우고 빈칸을 하나로. 화면에 쓸 때는 esc() 도 거친다
const line = (v, max) => (typeof v !== "string" ? "" : v.slice(0, max * 4).toWellFormed()
  .replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff\u00ad\ufffd]/g, "").replace(/[\u0000-\u001f\u007f-\u009f\s]+/g, " ").trim());
const cut = (s, max) => (s.length <= max ? s : `${s.slice(0, max - 1).toWellFormed().trimEnd()}…`);

/** 에이전트가 보낸 본문 → { ok:true, value } | { ok:false, status, error }. 모르는 칸은 버리고 길이를 줄인다. 믿지 않고 모두 다시 본다 */
export function cleanSummary(b) {
  const bad = (error, status = 400) => ({ ok: false, status, error });
  if (!isObj(b)) return bad("JSON 본문이 필요합니다");
  if (b.v !== 1) return bad("모르는 판(v)입니다");
  if (b.status !== "done" && b.status !== "no_text") return bad("status 값 오류");
  const files = (Array.isArray(b.files) ? b.files : []).slice(0, LIMIT.files).filter(isObj)
    .map((f) => ({ n: cut(line(f.n, 200), 200), used: f.used === true, why: cut(line(f.why, LIMIT.why), LIMIT.why) })).filter((f) => f.n);
  const chars = Number.isSafeInteger(b.chars) && b.chars >= 0 && b.chars <= 1e8 ? b.chars : 0;
  const base = { status: b.status, files: JSON.stringify(files), truncated: b.truncated === true ? 1 : 0, missed: b.missed === true ? 1 : 0, chars,
    model: /^[A-Za-z0-9._:-]{1,60}$/.test(b.model || "") ? b.model : "", engine: /^(api|mock|cli(:[a-z_]{1,20})?)$/.test(b.engine || "") ? b.engine : "", data: null, items: 0 };
  if (b.status === "no_text") return { ok: true, value: base };
  if (!isObj(b.data)) return bad("data 가 없습니다");
  let items = 0;
  const sections = [];
  for (const key of Object.keys(SECTIONS)) {
    const list = [];
    for (const sec of (Array.isArray(b.data.sections) ? b.data.sections : []).slice(0, 20)) {
      if (!isObj(sec) || sec.key !== key) continue;
      for (const it of (Array.isArray(sec.items) ? sec.items : []).slice(0, 50)) {
        if (list.length >= LIMIT.items) break;
        const t = line(it?.t, LIMIT.t), q = line(it?.q, LIMIT.q);
        if (!t || !q) continue; // 근거 문장이 없는 항목은 싣지 않는다
        list.push({ t: cut(t, LIMIT.t), q: cut(q, LIMIT.q), f: cut(line(it.f, LIMIT.f), LIMIT.f) });
      }
    }
    if (list.length) { sections.push({ key, items: list }); items += list.length; }
  }
  if (!items) return bad("쓸 수 있는 항목이 없습니다");
  const check = (Array.isArray(b.data.check) ? b.data.check : []).slice(0, 50).map((x) => cut(line(x, LIMIT.check), LIMIT.check)).filter(Boolean).slice(0, LIMIT.checks);
  const data = JSON.stringify({ overview: cut(line(b.data.overview, LIMIT.overview), LIMIT.overview), sections, check });
  if (data.length > LIMIT.bytes) return bad("요약이 너무 큽니다", 413);
  return { ok: true, value: { ...base, data, items } };
}
/** 저장된 글 → 객체 (깨졌으면 null) */
export function parseData(s) {
  try { const d = JSON.parse(s || ""); return isObj(d) && Array.isArray(d.sections) ? d : null; } catch { return null; }
}

// ---------------------------------------------------------------- 요청
const LIVE_SUB = "confirmed=1 AND paid_until > ";
const kstDay = (now) => kstNowStr(now).slice(0, 10);
export const kstMonth = (now = new Date()) => kstNowStr(now).slice(0, 7);
// 하루 총량은 첫 작업의 dedupe 'sum:<한국 날짜>:<작업 id>' 를 범위로 센다 (UNIQUE 색인만 읽는다)
const dayRange = (now) => [`sum:${kstDay(now)}:`, `sum:${kstDay(now)};`];

/** 이번 달 쓴 횟수와 시작한 횟수, 유료인지, 오늘 서비스 전체에서 새로 만든 수를 읽는 문장 */
export const usageStmt = (DB, subId, now) => DB.prepare(`SELECT (SELECT COALESCE(SUM(used),0) FROM summary_reqs WHERE sub_id=?1 AND ym=?2) AS used,
  (SELECT COALESCE(SUM(starts),0) FROM summary_reqs WHERE sub_id=?1 AND ym=?2) AS starts,
  EXISTS (SELECT 1 FROM orders WHERE sub_id=?1 AND status='paid') AS paid,
  (SELECT COUNT(*) FROM jobs WHERE dedupe >= ?3 AND dedupe < ?4) AS today`).bind(subId, kstMonth(now), ...dayRange(now));

/**
 * 요약 요청. bid = 그 공고의 최신 차수 { id, no }, lim = summaryLimits(). 받을 수 있는 공고인지(마감·첨부)와 준비 여부는 부르는 쪽이 먼저 본다.
 * 한도 확인·요약 줄·첫 작업·요청 기록이 한 트랜잭션이라 동시에 눌러도 한도를 넘지 않고 작업도 하나만 생긴다.
 * prev = 화면이 읽어 둔 지금의 요약 줄. 앞 차수가 아직 작업을 시작하지 않고 기다리는 중이면 이 차수로 바꾼다 (앞 요청의 횟수는 돌려주고, 함께 기다리던 사람도 옮긴다).
 * → { state } : started(새로 만들기 시작) | joined(이미 만드는 중) | done(이미 있음) | no_text | limit(이 구독의 한도) | starts(실패를 포함해 너무 많이 시작함) | day(하루 총량) | tries(그날 실패가 많음) | expired(이용 기간 아님)
 */
export async function requestSummary(env, sub, bid, lim, now = new Date(), prev = null) {
  const D = env.DB, job = randomId(), t = now.toISOString(), ym = kstMonth(now), [d0, d1] = dayRange(now);
  const old = prev?.status === "queued" && prev.bid_id !== bid.id ? prev : null, MAX = "CASE WHEN EXISTS (SELECT 1 FROM orders WHERE sub_id=?5 AND status='paid') THEN ?7 ELSE ?8 END";
  const made = "EXISTS (SELECT 1 FROM bid_summaries WHERE bid_no=?1 AND job_id=?2)"; // 이 요청이 새로 시작됐을 때만
  const res = await D.batch([
    D.prepare(`INSERT INTO bid_summaries (bid_no, bid_id, status, job_id, tries, requested_at)
      SELECT ?1, ?2, 'queued', ?3, 1, ?4
      WHERE EXISTS (SELECT 1 FROM subs WHERE id=?5 AND ${LIVE_SUB}?4)
        AND (SELECT COALESCE(SUM(used),0) FROM summary_reqs WHERE sub_id=?5 AND ym=?6 AND NOT (bid_id=?13 AND at >= ?14)) < ${MAX}
        AND (SELECT COALESCE(SUM(starts),0) FROM summary_reqs WHERE sub_id=?5 AND ym=?6) < ${START_X} * ${MAX}
        AND (SELECT COUNT(*) FROM jobs WHERE dedupe >= ?9 AND dedupe < ?10) < ?11
      ON CONFLICT(bid_no) DO UPDATE SET bid_id=excluded.bid_id, status='queued', job_id=excluded.job_id, error=NULL, done_at=NULL, requested_at=excluded.requested_at,
        tries = CASE WHEN bid_summaries.bid_id = excluded.bid_id THEN bid_summaries.tries + 1 ELSE 1 END
      WHERE ((bid_summaries.status = 'failed' OR (bid_summaries.status = 'done' AND bid_summaries.missed = 1)) AND (bid_summaries.bid_id <> excluded.bid_id OR bid_summaries.tries < ${MAX_TRIES} OR bid_summaries.requested_at < ?12))
         OR (bid_summaries.status IN ('done','no_text') AND bid_summaries.bid_id <> excluded.bid_id)
         OR (bid_summaries.status = 'queued' AND bid_summaries.bid_id = ?13 AND bid_summaries.requested_at = ?14 AND NOT EXISTS (SELECT 1 FROM jobs j WHERE j.id = bid_summaries.job_id AND j.status = 'running'))`)
      .bind(bid.no, bid.id, job, t, sub.id, ym, lim.monthly, lim.trial, d0, d1, lim.daily, new Date(now.getTime() - 864e5).toISOString(), old?.bid_id || "", old?.requested_at || ""),
    D.prepare(`INSERT INTO jobs (id, type, status, priority, payload, dedupe, attempts, max_attempts, run_after, created_at)
      SELECT ?1, 'fetch_attachments', 'queued', 6, ?2, ?3, 0, 3, ?4, ?4 WHERE EXISTS (SELECT 1 FROM bid_summaries WHERE bid_no=?5 AND job_id=?1)`)
      .bind(job, JSON.stringify({ bid_id: bid.id, summary: true }), `${d0}${job}`, t, bid.no),
    // 만드는 중인 공고를 함께 기다리는 사람도 적는다 (완료 알림용). 이용 횟수에는 새로 시작한 사람만 센다
    D.prepare(`INSERT INTO summary_reqs (sub_id, bid_id, bid_no, at, ym, used, starts)
      SELECT ?1, s.bid_id, s.bid_no, ?3, ?4, s.job_id = ?5, s.job_id = ?5 FROM bid_summaries s WHERE s.bid_no=?2 AND s.status='queued' AND EXISTS (SELECT 1 FROM subs WHERE id=?1 AND ${LIVE_SUB}?3)
      ON CONFLICT(sub_id, bid_id) DO UPDATE SET at=excluded.at, ym=CASE WHEN excluded.used=1 THEN excluded.ym ELSE ym END, used=MAX(used, excluded.used),
        starts=CASE WHEN excluded.starts=0 THEN starts WHEN ym=excluded.ym THEN starts+1 ELSE 1 END`)
      .bind(sub.id, bid.no, t, ym, job),
    D.prepare("SELECT bid_id, status, job_id, tries, requested_at FROM bid_summaries WHERE bid_no=?").bind(bid.no),
    usageStmt(D, sub.id, now),
    D.prepare(`SELECT 1 AS x FROM subs WHERE id=?1 AND ${LIVE_SUB}?2`).bind(sub.id, t),
    ...(old ? [
      D.prepare(`UPDATE jobs SET status='canceled', finished_at=?4, error='공고가 정정되어 새 차수로 다시 요청했습니다' WHERE id=?3 AND status='queued' AND ${made}`).bind(bid.no, job, old.job_id || "", t),
      D.prepare(`INSERT INTO summary_reqs (sub_id, bid_id, bid_no, at, ym, used, starts) SELECT sub_id, ?5, bid_no, at, ym, 0, 0 FROM summary_reqs WHERE bid_id=?3 AND at >= ?4 AND ${made} ON CONFLICT(sub_id, bid_id) DO NOTHING`)
        .bind(bid.no, job, old.bid_id, old.requested_at, bid.id),
      D.prepare(`UPDATE summary_reqs SET used=0 WHERE bid_id=?3 AND used=1 AND at >= ?4 AND ${made}`).bind(bid.no, job, old.bid_id, old.requested_at),
    ] : []),
  ]);
  const row = res[3].results?.[0] || null, u = res[4].results?.[0] || {};
  if (!res[5].results?.length) return { state: "expired" };
  if (row?.job_id === job) return { state: "started", job };
  if (row?.status === "queued") return { state: "joined" };
  if (row && row.bid_id === bid.id && row.status === "done") return { state: "done" };
  if (row && row.bid_id === bid.id && row.status === "no_text") return { state: "no_text" };
  const max = u.paid ? lim.monthly : lim.trial;
  if ((Number(u.used) || 0) >= max) return { state: "limit" };
  if ((Number(u.starts) || 0) >= START_X * max) return { state: "starts" };
  if ((Number(u.today) || 0) >= lim.daily) return { state: "day" };
  return { state: "tries" };
}

// ---------------------------------------------------------------- 작업과 잇기 (jobs.js 가 부른다)
const payloadOf = (job) => { try { return typeof job.payload === "string" ? JSON.parse(job.payload) : job.payload || {}; } catch { return {}; } };
/** 이 작업이 요약을 만드는 묶음의 하나인지 */
export const isSummaryJob = (job) => !!job && (job.type === "ai_summary" || payloadOf(job).summary === true);
// 요약 줄 s 의 차수보다 새 차수가 나왔거나, 그 차수가 취소공고인지 (새 차수는 부분 색인 idx_bids_reord 로 찾는다)
const MOVED = (s) => `EXISTS (SELECT 1 FROM bids c WHERE c.id = ${s}.bid_id AND (c.ntce_kind = '취소공고' OR EXISTS (SELECT 1 FROM bids n WHERE n.no = c.no AND n.ord > c.ord AND n.ord > '000')))`;
/** 요약 줄이 아직 이 작업을 기다리는지 (취소·기한 지남이면 다음 작업을 만들지 않는다) */
export async function summaryWaiting(env, job) {
  return !!(await env.DB.prepare("SELECT 1 FROM bid_summaries WHERE bid_id=? AND job_id=? AND status='queued'").bind(payloadOf(job).bid_id || "", job.id).first());
}
/** 가져간 요약 작업을 해도 되는지: "" = 된다 | "gone" 기다리는 요청이 없음 | "moved" 기다리는 동안 공고가 정정·취소됨 */
export async function summaryStop(env, job) {
  const r = await env.DB.prepare(`SELECT ${MOVED("s")} AS moved FROM bid_summaries s WHERE s.bid_id=? AND s.job_id=? AND s.status='queued'`).bind(payloadOf(job).bid_id || "", job.id).first();
  return !r ? "gone" : r.moved ? "moved" : "";
}
/** 다음 작업으로 넘어감 */
export async function linkSummary(env, job, nextId) {
  await env.DB.prepare("UPDATE bid_summaries SET job_id=?3 WHERE bid_id=?1 AND job_id=?2 AND status='queued'").bind(payloadOf(job).bid_id || "", job.id, nextId).run();
}
// 읽을 수 있는 문서가 하나도 없을 때 extract_text 가 보내는 말 (agent/jobs/attachments.mjs). 받지 못한 파일이 있으면 NO_FILE 로 따로 말한다
const NO_DOC = /읽을 수 있는 문서가 없습니다/, NO_FILE = /내려받지 못한 첨부/;
// 첨부 행의 이유가 '받지 못함'인지: 내려받기 오류는 "status: HTTP 503" 처럼 영문 코드로 시작한다 ("글자가 없습니다" 같은 글 뽑기 오류와 구별)
const notGot = (r) => r.status === "failed" && (!r.error || /^[A-Za-z_]+: |^파일을 찾지 못했습니다/.test(r.error));
// 끝난 요청의 횟수를 돌려줄 때는 이번에 시작한 요청만 (같은 차수로 먼저 완성된 요약을 만든 사람의 횟수는 그대로 둔다)
const REFUND = "UPDATE summary_reqs SET used=0 WHERE bid_id=?1 AND used=1 AND at >= (SELECT requested_at FROM bid_summaries WHERE bid_id=?1 AND job_id=?2";
/** 작업이 끝내 실패함 → 요약도 끝낸다 (계속 '기다리는 중'으로 남지 않게) + 이용 횟수를 돌려준다. 요약 작업이 아니면 아무 일도 하지 않는다 */
export async function failSummary(env, job, msg, t) {
  if (!isSummaryJob(job)) return;
  const id = payloadOf(job).bid_id || "";
  try {
    let status = "failed", why = String(msg || "작업 실패");
    if (job.type === "extract_text" && NO_FILE.test(why)) why = WHY.download;
    else if (job.type === "extract_text" && NO_DOC.test(why)) {
      // '글자를 읽지 못함'은 끝난 답이라 다시 요청할 수 없다. 첨부를 모두 받아 보았을 때만 그렇게 적고, 하나라도 받지 못했거나 첨부 기록이 아예 없으면 내려받기 실패다.
      // sha256 은 앞선 실행의 값이 남아 있을 수 있어 보지 않는다
      const a = (await env.DB.prepare("SELECT status, error FROM attachments WHERE bid_id=?").bind(id).all().catch(() => null))?.results || [];
      if (!a.length || a.some(notGot)) why = WHY.download; else status = "no_text";
    }
    await env.DB.batch([
      env.DB.prepare(`${REFUND} AND status='queued')`).bind(id, job.id),
      env.DB.prepare("UPDATE bid_summaries SET status=?3, error=?4, done_at=?5 WHERE bid_id=?1 AND job_id=?2 AND status='queued'").bind(id, job.id, status, why.slice(0, 300), t),
    ]);
  } catch {}
}
/** 관리자가 실패한 작업을 다시 돌림 → 요약도 다시 기다리는 중으로 (이용 횟수는 세지 않는다) */
export async function reviveSummary(env, job, t) {
  if (!isSummaryJob(job)) return;
  try { await env.DB.prepare("UPDATE bid_summaries SET status='queued', error=NULL, done_at=NULL, requested_at=?3 WHERE bid_id=?1 AND job_id=?2 AND status IN ('failed','no_text')").bind(payloadOf(job).bid_id || "", job.id, t).run(); } catch {}
}

// ---------------------------------------------------------------- 저장 (PUT /api/agent/bids/<id>/summary)
/** job = 이 에이전트가 돌리고 있는 ai_summary 작업 (부르는 쪽이 확인). → { status, body, done? } done = 새로 완성되어 알려야 할 공고 */
export async function saveSummary(env, job, id, b, now = new Date()) {
  const bid = await env.DB.prepare("SELECT id, no, name FROM bids WHERE id=?").bind(id).first();
  if (!bid) return { status: 410, body: { error: "지워진 공고입니다" } };
  const v = cleanSummary(b);
  if (!v.ok) return { status: v.status, body: { error: v.error } };
  const x = v.value, t = now.toISOString(), D = env.DB;
  if (x.engine === "mock" && !siteIsLocal(env)) return { status: 400, body: { error: "시험용 엔진(mock)의 결과는 저장하지 않습니다" } };
  const prev = await D.prepare("SELECT status FROM bid_summaries WHERE bid_no=? AND bid_id=? AND job_id=?").bind(bid.no, id, job.id).first();
  if (!prev) return { status: 409, body: { error: "이 요약은 더 기다리지 않습니다", cancel: true } };
  const mine = "WHERE bid_no=?1 AND bid_id=?2 AND job_id=?3";
  // 받지 못한 파일이 있는데 읽을 글도 없었던 것은 '글자를 읽지 못함'(끝)이 아니라 내려받기 실패다 (다시 요청할 수 있다)
  const status = x.status === "no_text" && x.missed ? "failed" : x.status;
  const res = x.status === "done"
    ? await D.batch([D.prepare(`UPDATE bid_summaries SET status='done', error=NULL, done_at=?4, data=?5, data_id=?2, data_at=?4, model=?6, engine=?7, files=?8, truncated=?9, chars=?10, missed=?11 ${mine}`)
      .bind(bid.no, id, job.id, t, x.data, x.model, x.engine, x.files, x.truncated, x.chars, x.missed)])
    // 앞서 만든 요약이 남아 있으면 그 파일 목록은 덮지 않는다
    : await D.batch([
      D.prepare(`UPDATE bid_summaries SET status=?6, error=?7, done_at=?4, files=CASE WHEN data IS NULL THEN ?5 ELSE files END ${mine}`).bind(bid.no, id, job.id, t, x.files, status, status === "failed" ? WHY.download : null),
      D.prepare(`${REFUND})`).bind(id, job.id),
    ]);
  if (!res[0].meta?.changes) return { status: 409, body: { error: "이 요약은 더 기다리지 않습니다", cancel: true } };
  return { status: 200, body: { ok: true, status, items: x.items }, done: x.status === "done" && prev.status !== "done" ? { id: bid.id, no: bid.no, name: bid.name } : null };
}

// ---------------------------------------------------------------- 정리 (매시 정리의 batch 안에서. 질의 수가 늘지 않는다)
/** 오래 기다렸거나(48시간), 공고가 마감·삭제·정정·취소됐거나, 작업이 이미 끝났는데 남은 요청을 끝낸다. 지금 만들고 있는 것은 건드리지 않는다 → [[이름, SQL, 값들]] */
export function expireStmts(now = new Date()) {
  const late = new Date(now.getTime() - SUMMARY_WAIT_H * 3600e3).toISOString(), gone = new Date(now.getTime() - 10 * 60e3).toISOString();
  const args = [late, kstNowStr(now), gone];
  // s 는 기다리는 줄만 담은 부분 색인(idx_summaries_wait)으로 읽는다
  const LATE = `s.status='queued' AND NOT EXISTS (SELECT 1 FROM jobs j WHERE j.id = s.job_id AND j.status='running') AND (s.requested_at < ?1
    OR NOT EXISTS (SELECT 1 FROM bids b WHERE b.id = s.bid_id AND (COALESCE(b.clse_dt,'') = '' OR b.clse_dt >= ?2))
    OR ${MOVED("s")}
    OR EXISTS (SELECT 1 FROM jobs j WHERE j.id = s.job_id AND j.status IN ('done','failed','canceled') AND j.finished_at < ?3))`;
  return [
    // 끝낼 요청의 작업이 대기열에 남아 있으면 먼저 거둔다 (늦게 켜진 PC 가 비용을 쓰지 않게)
    ["sum_jobs", `UPDATE jobs SET status='canceled', finished_at=?4, error='기다리는 요약 요청이 없습니다' WHERE status='queued' AND id IN (SELECT s.job_id FROM bid_summaries s WHERE ${LATE})`, [...args, now.toISOString()]],
    ["sum_used", `UPDATE summary_reqs SET used=0 WHERE used=1 AND bid_id IN (SELECT s.bid_id FROM bid_summaries s WHERE ${LATE}) AND at >= (SELECT w.requested_at FROM bid_summaries w WHERE w.bid_id = summary_reqs.bid_id)`, args],
    ["sum_expired", `UPDATE bid_summaries SET status='failed', done_at=?4, error=CASE WHEN ${MOVED("bid_summaries")} THEN ?7 WHEN requested_at < ?1 THEN ?5
        WHEN NOT EXISTS (SELECT 1 FROM bids b WHERE b.id = bid_summaries.bid_id AND (COALESCE(b.clse_dt,'') = '' OR b.clse_dt >= ?2)) THEN ?6 ELSE '작업이 결과 없이 끝났습니다' END
      WHERE bid_no IN (SELECT s.bid_no FROM bid_summaries s WHERE ${LATE})`, [...args, now.toISOString(), WHY.late, WHY.closed, WHY.moved]],
  ];
}

// ---------------------------------------------------------------- 관리 화면
/** 이번 달 요청·상태별 수와 최근 실패 (질의 한 번) */
export async function summaryStats(env, now = new Date()) {
  const out = { queued: 0, done: 0, no_text: 0, failed: 0, today: 0, oldest: null, fails: [] };
  try {
    const since = new Date(now.getTime() - 30 * 864e5).toISOString(), D = env.DB;
    const [a, b, c] = await D.batch([
      D.prepare("SELECT status, COUNT(*) AS n, MIN(CASE WHEN status='queued' THEN requested_at END) AS oldest FROM bid_summaries WHERE status='queued' OR requested_at >= ?1 GROUP BY status").bind(since),
      D.prepare("SELECT COUNT(*) AS n FROM jobs WHERE dedupe >= ?1 AND dedupe < ?2").bind(...dayRange(now)),
      D.prepare("SELECT s.bid_no, s.bid_id, s.error, s.done_at, s.tries, b.name FROM bid_summaries s LEFT JOIN bids b ON b.id = s.bid_id WHERE s.status='failed' ORDER BY s.done_at DESC LIMIT 10"),
    ]);
    for (const r of a.results || []) { if (Object.hasOwn(out, r.status)) out[r.status] = r.n; if (r.oldest) out.oldest = r.oldest; }
    out.today = Number(b.results?.[0]?.n) || 0;
    out.fails = c.results || [];
  } catch {}
  return out;
}
