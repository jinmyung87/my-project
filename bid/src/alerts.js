// 구독 조건 매칭과 아침 이메일 발송
import { esc, won, dday, kstNowStr, shortRegion, bizInfo, replyTo, awardGroup, awardLine, cleanMethods, AWARD_LABEL } from "./util.js";
import { unpackChange, changeLine, CHANGE_NOTE } from "./collect/diff.js";
import { remindersOf, remindKey, remindHave } from "./features/schedule.js";

const split = (s) => String(s || "").split(",").map((x) => x.trim()).filter(Boolean);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// 정정공고가 나오면 이전 차수는 숨긴다 (같은 공고번호에 더 큰 차수가 있으면 제외)
export const LATEST = "NOT EXISTS (SELECT 1 FROM bids n WHERE n.no = bids.no AND n.ord > bids.ord)";

// opts.ignoreState: 취소·마감 여부를 보지 않는다 ([출시 3] 취소된 공고가 '이 구독의 조건에 맞던 공고'인지 다시 맞춰 볼 때)
export function matches(sub, bid, nowStr = kstNowStr(), opts = {}) {
  if (!opts.ignoreState) {
    if (bid.ntce_kind === "취소공고") return false;
    if (bid.clse_dt && bid.clse_dt < nowStr) return false;
  }
  if (!split(sub.kinds || "물품,용역,공사").includes(bid.kind)) return false;
  // [출시 2] 낙찰방법 묶음: 고른 것이 있으면 그 묶음의 공고만 (빈 값 = 전체). 낙찰방법이 비어 있는 공고는 '그 밖의 방법'에 든다
  const methods = cleanMethods(sub.methods);
  if (methods.length && !methods.includes(awardGroup(bid.award_method))) return false;
  const hay = `${bid.name} ${bid.category} ${bid.dminstt}`.toLowerCase();
  // 키워드 한 항목 안의 띄어쓰기는 검색과 같이 '모두 포함'으로 본다 ("청사 청소" = 청사와 청소가 모두 들어간 공고)
  const kws = split(sub.keywords).map((k) => k.toLowerCase().split(/\s+/).filter(Boolean));
  if (kws.length && !kws.some((ws) => ws.every((w) => hay.includes(w)))) return false;
  if (split(sub.excludes).some((k) => hay.includes(k.toLowerCase()))) return false;
  const amt = bid.presmpt || bid.budget || 0;
  if (sub.min_amt && amt && amt < sub.min_amt) return false;
  if (sub.max_amt && amt && amt > sub.max_amt) return false;
  if (sub.region && bid.regions) {
    const allowed = split(bid.regions).map(shortRegion);
    if (!allowed.includes("전국") && !allowed.includes(shortRegion(sub.region))) return false;
  }
  return true;
}

// tag: 주소 뒤에 붙일 쿼리(HTML 이스케이프된 상태). 아침 메일에서 온 방문을 새 유입과 구분하는 데 쓴다
// note: 제목 아래 덧붙일 글 (예: 참가자격 판별, 정정 내용). 글 하나 또는 여러 줄(배열). 이스케이프는 여기서 한다
// 낙찰방법이 있는 행에는 묶음 이름과 공고에 적힌 낙찰하한율을 한 줄 더 붙인다 (금액 계산은 넣지 않는다)
// saveHref: [출시 5] '서류함에 담기' 링크 주소 (확인 화면으로 간다. 링크를 여는 것만으로는 담기지 않는다). 없으면 넣지 않는다
export function bidRowHtml(b, origin, tag = "", note = "", saveHref = "") {
  const dd = dday(b.clse_dt);
  const method = awardLine(b);
  const hot = dd === "오늘 마감" || /^D-[1-5]$/.test(dd);
  const notes = (Array.isArray(note) ? note : [note]).filter(Boolean);
  return `<tr><td style="padding:12px 4px;border-bottom:1px solid #e5e9ef">
    <div style="font-size:12px;color:#56616e">${esc(b.kind)} · ${esc(b.dminstt || b.org)}${b.contract_method ? ` · ${esc(b.contract_method)}` : ""}</div>
    <a href="${origin}/bid/${encodeURIComponent(b.id)}${tag}" style="display:block;margin:2px 0 4px;font-size:15px;font-weight:700;color:#16324f;text-decoration:none">${esc(b.name)}</a>
    <div style="font-size:13px;color:#1a2430">추정가격 <b>${b.presmpt ? won(b.presmpt) : "-"}</b> · 마감 <b>${esc((b.clse_dt || "").slice(0, 16))}</b>
      ${dd ? `<span style="display:inline-block;padding:1px 7px;border-radius:6px;font-size:12px;font-weight:700;${hot ? "background:#b3141f;color:#fff" : "background:#eef1f5;color:#3b4a5a"}">${dd}</span>` : ""}${b.regions ? ` · 지역 ${esc(b.regions)}` : ""}</div>${method ? `
    <div style="margin-top:2px;font-size:12px;color:#56616e">${esc(method)}</div>` : ""}${notes.map((t) => `
    <div style="margin-top:2px;font-size:12px;color:#56616e">${esc(t)}</div>`).join("")}${saveHref ? `
    <div style="margin-top:4px;font-size:12px"><a href="${esc(saveHref)}" style="color:#16324f">서류함에 담기</a></div>` : ""}
  </td></tr>`;
}

/** 모든 메일 공통 틀: (받은편지함 미리보기 문구) + 상단 브랜드 바 + 본문 + 하단 발신자 정보 */
export function emailShell(env, inner, footerHtml = "", pre = "") {
  const b = bizInfo(env);
  const biz = b.placeholder ? "" : `${esc(b.name)} · 대표 ${esc(b.owner)} · 사업자등록번호 ${esc(b.regno)}${b.email ? ` · ${esc(b.email)}` : ""}`;
  return `<div style="background:#f4f6f9;padding:20px 10px;font-family:-apple-system,'Apple SD Gothic Neo','Malgun Gothic',sans-serif;color:#1a2430;line-height:1.6">${pre ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px">${esc(pre)}</div>` : ""}
  <div style="max-width:640px;margin:0 auto;background:#fff;border:1px solid #dfe5ec;border-radius:12px;overflow:hidden">
    <div style="background:#16324f;color:#fff;padding:14px 20px;font-weight:800;font-size:16px">입찰알리미 <span style="font-weight:400;font-size:12px;opacity:.8">나라장터 맞춤 공고 알림</span></div>
    <div style="padding:20px">${inner}</div>
    <div style="padding:14px 20px;border-top:1px solid #e5e9ef;font-size:12px;color:#56616e">${footerHtml}${footerHtml && biz ? "<br>" : ""}${biz}<br>입찰 참가 전 반드시 나라장터 원문 공고를 확인하세요.</div>
  </div></div>`;
}

/** 확인을 마친 구독자에게 가는 메일의 공통 바닥글: 관리 페이지(조건 변경·연장·수신 중단) 링크 */
export const subFooter = (origin, id) => `<a href="${origin}/manage/${id}" style="color:#56616e">조건 변경 · 연장 · 수신 중단</a> · <a href="${origin}/recover" style="color:#56616e">관리 주소 다시 받기</a>`;

/** 확인 전 신청자에게 가는 메일의 바닥글: 신청한 적이 없는 사람이 바로 지울 수 있는 링크 */
export const pendFooter = (origin, id) => `<a href="${origin}/unsubscribe/${id}" style="color:#56616e">신청 취소 · 내 정보 삭제</a>`;

export const emailButton = (href, label) =>
  `<p style="margin:18px 0"><a href="${href}" style="display:inline-block;background:#16324f;color:#fff;font-weight:700;padding:12px 22px;border-radius:8px;text-decoration:none">${label}</a></p>`;

export async function sendEmail(env, to, subject, html) {
  const now = new Date().toISOString();
  const mock = env.EMAIL_MOCK === "1";
  let status = "mock";
  if (mock) {
    if (/^https:/.test(env.SITE_URL || "")) console.error("EMAIL_MOCK=1 상태로 운영 중: 메일이 실제로 발송되지 않습니다");
  } else {
    for (let attempt = 0; attempt < 2; attempt++) {
      let res;
      try {
        res = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
          // 답장 받을 주소는 MAIL_REPLY_TO 가 설정되어 있을 때만 넣는다
          body: JSON.stringify({ from: env.MAIL_FROM, to: [to], subject, html, ...(replyTo(env) ? { reply_to: replyTo(env) } : {}) }),
        });
      } catch (e) {
        status = `error fetch: ${String(e).slice(0, 150)}`;
        continue;
      }
      if (res.ok) { status = "sent"; break; }
      status = `error ${res.status}: ${(await res.text()).slice(0, 200)}`;
      // 일시적 오류(요청 과다·서버 오류)만 한 번 더 시도
      if (attempt === 0 && (res.status === 429 || res.status >= 500)) {
        await sleep(Math.min(5, Number(res.headers.get("retry-after")) || 1) * 1000);
      } else break;
    }
  }
  // 본문은 테스트 모드에서만 보관한다 (운영에서는 수신자·제목·결과만 기록)
  await env.DB.prepare("INSERT INTO outbox (to_email,subject,html,status,created_at) VALUES (?,?,?,?,?)").bind(to, subject, mock ? html : "", status, now).run();
  return status;
}
export const delivered = (status) => status === "sent" || status === "mock";

// 아침 메일 속 공고 링크에 붙는 표시: 이 링크로 돌아온 방문은 새 유입이 아니라 재방문(src=bid-alert)으로 집계된다
const DIGEST_TAG = "?utm_source=bid-alert&amp;utm_medium=email&amp;utm_campaign=digest";
const DIGEST_COLS = "id,no,ord,kind,name,org,dminstt,ntce_kind,contract_method,award_method,lwlt_rate,presmpt,budget,category,ntce_dt,clse_dt,regions,first_seen,src,licenses,qual";
// 참가자격 표시가 하나라도 들어간 메일 아래에 붙는 고정 안내
export const ELIG_NOTE = "참가자격 표시는 공고에 등록된 지역·면허 정보와 입력하신 조건을 비교한 참고용입니다. 실적·신용등급·직접생산·시공능력은 판별하지 않습니다. 입찰 전에 공고문 원문을 꼭 확인하세요.";

// [출시 3] '취소된 공고' 구역 아래의 고정 안내: 공고별 발송 기록이 없어 지금 조건으로 다시 맞춰 본 결과임을 밝힌다
export const CANCEL_NOTE = "지난 메일 뒤에 취소된 공고 가운데 지금 저장된 조건에 맞는 것입니다. 공고별 발송 기록을 남기지 않아 조건으로 다시 맞춰 본 결과이므로, 받지 않으셨던 공고가 섞이거나 조건을 바꾸기 전에 받으신 공고가 빠질 수 있습니다. 취소 사유는 나라장터 원문에서 확인하세요.";
const CANCEL_MAX = 10, CHANGED_MAX = 20;

/** [출시 3] 아침 메일용 정정·취소 자료를 한 번에 읽는다 (D1 batch 1번). 실패하면 빈 값: 메일은 예전 모양으로 나간다
 *  → { chg: Map(bid_id → 풀어 놓은 change 사건), cancels: [{ at, row(취소공고 행), ref(취소 전 마지막 차수 행, 없으면 row) }] } */
export async function digestEvents(env, sinceIso) {
  const out = { chg: new Map(), cancels: [] };
  try {
    const D = env.DB;
    const [c, x, p] = await D.batch([
      D.prepare("SELECT bid_id, detail FROM bid_events WHERE type='change' AND at >= ? ORDER BY at DESC LIMIT 3000").bind(sinceIso),
      D.prepare(`SELECT e.at AS ev_at, ${DIGEST_COLS.split(",").map((k) => `b.${k}`).join(",")} FROM bid_events e JOIN bids b ON b.id = e.bid_id WHERE e.type='cancel' AND e.at >= ? ORDER BY e.at DESC LIMIT 300`).bind(sinceIso),
      D.prepare(`SELECT ${DIGEST_COLS} FROM bids WHERE no IN (SELECT b.no FROM bid_events e JOIN bids b ON b.id = e.bid_id WHERE e.type='cancel' AND e.at >= ?) LIMIT 2000`).bind(sinceIso),
    ]);
    for (const r of c.results || []) { const u = unpackChange(r.detail); if (u) out.chg.set(r.bid_id, u); }
    const byNo = new Map();
    for (const r of p.results || []) { if (!byNo.has(r.no)) byNo.set(r.no, []); byNo.get(r.no).push(r); }
    const seen = new Set();
    for (const r of x.results || []) {
      if (seen.has(r.no) || r.src === "bizinfo") continue;
      seen.add(r.no);
      // 취소 전 마지막 차수 (취소가 새 차수로 오지 않고 같은 행이 바뀐 경우에는 그 행 자체)
      const ref = (byNo.get(r.no) || []).filter((b) => b.ord < r.ord && b.ntce_kind !== "취소공고").sort((a, b) => (a.ord < b.ord ? 1 : -1))[0] || r;
      out.cancels.push({ at: r.ev_at, row: r, ref });
    }
  } catch {}
  return out;
}

// [출시 5] '내 서류함 일정' 구역 아래의 고정 안내
export const SAVED_NOTE = "서류함에 담아 둔 공고입니다. 투찰 마감 3일 전과 1일 전, 참가자격 등록마감 전날에 한 번씩만 알립니다. 일정은 공고에 등록된 값을 옮긴 참고용이며 정정되면 바뀔 수 있으니 공고문을 확인하세요.";
const SAVED_DUE_MAX = 30;
/** [출시 5] 아침 메일용 서류함 자료: 이용 중인 구독이 담아 둔 공고 가운데 곧 마감되거나(4일 안), 최근에 새 차수가 들어왔거나, 취소되었거나,
 *  공고에 적힌 참가자격 등록마감이 오늘·내일인 것 (등록마감이 투찰 마감보다 5일 넘게 앞선 공고도 그 전날에 읽히게).
 *  → Map(sub_id → [서류함 행 + 최신 차수 공고 행]). 표가 없거나 실패하면 빈 값: 메일은 예전 모양으로 나간다 */
export async function digestSaved(env, now, sinceKst) {
  const out = new Map();
  try {
    const cols = DIGEST_COLS.split(",").map((k) => `b.${k}`).join(",");
    const today = kstNowStr(now).slice(0, 10), tomorrow = kstNowStr(new Date(now.getTime() + 864e5)).slice(0, 10);
    const regDay = (col, key) => `(json_valid(b.${col}) AND substr(replace(json_extract(b.${col}, '$.${key}'), 'T', ' '), 1, 10) BETWEEN ?5 AND ?6)`;
    const { results } = await env.DB.prepare(`SELECT v.sub_id, v.status, v.remind, v.remind_for, v.created_at AS saved_at, ${cols}, b.openg_dt,
      CASE WHEN json_valid(b.raw) THEN json_extract(b.raw, '$.bidQlfctRgstDt') END AS reg_dt
      FROM saved_bids v JOIN bids b ON b.no = v.bid_no AND NOT EXISTS (SELECT 1 FROM bids n WHERE n.no = b.no AND n.ord > b.ord)
      WHERE v.sub_id IN (SELECT id FROM subs WHERE confirmed=1 AND paid_until > ?1)
        AND ((b.clse_dt >= ?2 AND b.clse_dt <= ?3) OR b.first_seen >= ?4 OR b.ntce_kind = '취소공고'
          OR (b.clse_dt >= ?2 AND (${regDay("qual", "qlfctDt")} OR ${regDay("raw", "bidQlfctRgstDt")}))) LIMIT 5000`)
      .bind(now.toISOString(), kstNowStr(now), kstNowStr(new Date(now.getTime() + 4 * 864e5)), sinceKst, today, tomorrow).all();
    for (const r of results || []) {
      // 원문(raw)은 통째로 읽지 않고 등록마감 한 값만 꺼냈다. 일정 계산(timelineOf)이 읽는 모양으로 돌려 둔다
      r.raw = r.reg_dt ? { bidQlfctRgstDt: r.reg_dt } : {};
      if (!out.has(r.sub_id)) out.set(r.sub_id, []);
      out.get(r.sub_id).push(r);
    }
  } catch {}
  return out;
}

export const REMIND_SUBJECT = "[입찰알리미] 아직 이메일 확인 전입니다 (알림이 시작되지 않았습니다)";
const H2 = 'style="margin:0 0 8px;font-size:19px;color:#16324f"';
const SMALL = 'style="font-size:13px;color:#56616e"';
const EXTRA_LIMIT = 30; // 확인 재안내·조건 넓히기 안내는 하루에 이만큼까지만 (무료 요금제의 요청 수 한도 안에서)

/** 매일 아침: 이용 중인 구독자에게 새 공고 + 마감 임박 공고 발송
 *  잠시 멈춘 구독자(paused_until 이 아직 안 지남)는 아침 메일에서 빠진다. 만료 안내는 멈춤 중에도 보낸다.
 *  구독자 행에는 has_paid(결제 이력), sent_bids(누적 발송 공고 수), nudged(조건 넓히기 안내 발송 여부)가 들어 있다.
 *  아침 메일 뒤에 하루 한 번: 만료 안내(3일 전·마지막 날), 확인 전 신청 재안내(주소당 1회), 조건 넓히기 안내(구독당 1회). */
export async function sendDigests(env, origin, now = new Date()) {
  const price = Number(env.PRICE || 9900), payDays = Number(env.PAY_DAYS || 30);
  const nowIso = now.toISOString();
  const nowKst = kstNowStr(now);
  const soonKst = kstNowStr(new Date(now.getTime() + 2 * 864e5));
  const today = nowKst.slice(0, 10);
  const pause = () => (env.EMAIL_MOCK !== "1" ? sleep(500) : null); // 메일 서비스 초당 요청 제한 대비
  // 만료 안내 등 '하루 한 번' 묶음이 오늘 이미 나갔는지
  const noticeDue = (await env.DB.prepare("SELECT v FROM meta WHERE k='last_expiry_notice'").first())?.v !== today;
  const { results: subs } = await env.DB.prepare(
    `SELECT subs.*, EXISTS(SELECT 1 FROM orders o WHERE o.sub_id=subs.id AND o.status='paid') AS has_paid
     FROM subs WHERE confirmed=1 AND paid_until > ?1 AND (paused_until IS NULL OR paused_until <= ?1)`).bind(nowIso).all();
  let sent = 0, bids = [];
  let dev = { chg: new Map(), cancels: [] }, savedBy = new Map();
  // 최근 3일 안에 들어온 공고만 후보로 (구독자별 last_sent 로 다시 거름)
  const since = kstNowStr(new Date(now.getTime() - 3 * 864e5));
  if (subs.length) {
    ({ results: bids } = await env.DB.prepare(
      `SELECT ${DIGEST_COLS} FROM bids WHERE (first_seen >= ? OR (clse_dt BETWEEN ? AND ?)) AND ${LATEST}`)
      .bind(since, nowKst, soonKst).all());
    // 기업마당 지원사업은 공고 목록이 아니라 '지원사업' 구역으로 간다
    bids = bids.filter((b) => b.src !== "bizinfo");
    // [출시 3] 정정(전후 비교)·취소 사건. 사건 시각은 수집 시각이라 후보 공고의 기간(3일)보다 한 시간 넉넉히 읽는다
    dev = await digestEvents(env, new Date(now.getTime() - 3 * 864e5 - 3600e3).toISOString());
    // [출시 5] 서류함에 담아 둔 공고의 다시 알림 (마감 3일 전·1일 전, 등록마감 전날)과 정정·취소
    savedBy = await digestSaved(env, now, since);
    // [WS4] 로그인 계정과 연결된 구독: 사전규격·발주계획·유찰·재입찰 예상·관심 업체·지원사업 구역과 참가자격 거르기
    // (기능 모듈은 설정·플랫폼 모듈을 거쳐 이 파일을 다시 부르므로 여기서 늦게 불러온다)
    // [출시 2] 로그인 없이 면허·시군구를 적어 둔 구독도 참가자격을 판별한다 (구역은 붙지 않는다)
    const linked = subs.filter((s) => s.user_id);
    const self = subs.some((s) => !s.user_id && (s.lic || s.sigungu));
    const digest = linked.length || self ? await import("./features/digest-sections.js") : null;
    const dctx = digest ? await (linked.length ? digest.prepare(env, linked, now) : digest.lightCtx(env, now)).catch(() => null) : null;
    for (const s of subs) {
      const lastKst = s.last_sent ? kstNowStr(new Date(s.last_sent)) : since;
      const mine = bids.filter((b) => matches(s, b, nowKst));
      let fresh = mine.filter((b) => b.first_seen > lastKst).sort((a, b) => (a.clse_dt > b.clse_dt ? 1 : -1));
      // 마감 임박 재알림은 공고마다 한 번만: 지난번 메일의 48시간 범위(closing_upto)에 들어 있던 공고는 다시 넣지 않는다
      let closing = mine.filter((b) => b.clse_dt >= nowKst && b.clse_dt <= soonKst && !(s.closing_upto && b.clse_dt <= s.closing_upto) && !fresh.includes(b)).sort((a, b) => (a.clse_dt > b.clse_dt ? 1 : -1));
      let secs = [], verdict = () => "", why = () => "";
      if (dctx && (s.user_id || digest.hasSubProfile(s))) {
        const ef = await digest.eligFilter(dctx, s, [...fresh, ...closing]).catch(() => null);
        if (ef) { fresh = fresh.filter(ef.keep); closing = closing.filter(ef.keep); verdict = ef.verdict; why = ef.why; }
        if (s.user_id && !dctx.light) secs = digest.sectionsFor(dctx, s, origin);
      }
      // [출시 3] 정정된 공고: 새로 들어온 차수에 change 사건이 있는 것. 새 공고와 구역을 나눈다
      const changed = fresh.filter((b) => dev.chg.has(b.id)), brandNew = fresh.filter((b) => !dev.chg.has(b.id));
      // [출시 3] 취소된 공고: 지난 메일 뒤에 취소되었고, 취소 전 차수가 지난 메일 전에 이미 들어와 있었으며(=보냈을 수 있는 공고),
      // 이 구독을 시작하기 3일 전보다 오래된 공고가 아니고, 지금 조건에 맞는 것. 한 번도 메일을 받지 않은 구독에는 넣지 않는다
      const t0 = Date.parse(s.confirmed_at || s.created_at || "");
      const startKst = Number.isFinite(t0) ? kstNowStr(new Date(t0 - 3 * 864e5)) : "";
      // [출시 5] 서류함: 오늘 다시 알릴 공고. 알림 표시는 '어느 일정을 두고 찍었는지'(remind_for)와 함께 적어 두고,
      // 정정으로 일정이 바뀌면 처음부터 다시 따진다 (정정 뒤 첫 메일을 못 받았어도 — 멈춤·발송 실패 — 새 마감의 알림이 빠지지 않는다)
      const mySaved = savedBy.get(s.id) || [];
      const savedNo = new Map(mySaved.map((r) => [r.no, r]));
      const savedKst = (r) => (Number.isFinite(Date.parse(r.saved_at)) ? kstNowStr(new Date(r.saved_at)) : "");
      const due = [];
      for (const r of mySaved) {
        // 담은 뒤에 들어온 차수 = 담은 뒤 새 차수가 올라온 공고 (정정 또는 재공고. 전후 비교 사건이 없을 수도 있다)
        const corrected = r.ntce_kind !== "취소공고" && r.first_seen > lastKst && !!savedKst(r) && r.first_seen > savedKst(r);
        // remind_for 가 비어 있는 예전 행은 새 차수가 들어온 날에 표시를 처음부터 다시 따진다 (이전 방식)
        const key = remindKey(r), have = !r.remind_for && corrected ? 0 : remindHave(r);
        const rem = remindersOf({ ...r, remind: have }, now);
        // 새 차수 소식은 아직 준비 중인 공고에만 알린다: 포기했거나 투찰을 마쳤거나 마감이 지난 공고는 알리지 않는다
        const live = r.status !== "drop" && r.status !== "done" && !!r.clse_dt && r.clse_dt > nowKst;
        if (rem.labels.length || (corrected && live)) due.push({ r, rem, corrected, key, remind: have | rem.bits });
      }
      due.sort((a, b) => (a.r.clse_dt > b.r.clse_dt ? 1 : -1));
      // 서류함에 담아 둔 공고가 취소되면 조건과 상관없이 알린다 (담은 뒤, 그리고 지난 메일 뒤의 취소만)
      const savedCancel = (x) => { const v = savedNo.get(x.ref.no) || savedNo.get(x.row.no); return !!v && x.at > (s.last_sent || "") && x.at > String(v.saved_at || ""); };
      const canceled = dev.cancels.filter((x) => savedCancel(x)
        || (!!s.last_sent && x.at > s.last_sent && x.ref.first_seen <= lastKst && x.ref.first_seen >= startKst && matches(s, x.ref, nowKst, { ignoreState: true })));
      if (!fresh.length && !closing.length && !secs.length && !canceled.length && !due.length) continue;
      const leftD = (new Date(s.paid_until) - now) / 864e5;
      const daysLeft = Math.ceil(leftD);
      // 오늘 전용 만료 안내 메일이 따로 가는 사람에게는 아침 메일 안의 만료 상자를 넣지 않는다 (같은 말을 두 번 하지 않게)
      const noticeToday = noticeDue && ((leftD >= 2 && leftD <= 3) || (leftD >= 0 && leftD <= 1));
      const manage = `${origin}/manage/${s.id}`;
      const VL = digest?.VERDICT_LABEL || {};
      const eligNote = (b) => (verdict(b) && verdict(b) !== "unknown" ? `참가자격: ${VL[verdict(b)]}${why(b) ? ` — ${why(b)}` : ""}` : "");
      const chgNote = (b) => { const c = dev.chg.get(b.id); return c ? `정정: ${changeLine(c)}${c.rsn ? ` (공고에 적힌 사유: ${c.rsn.slice(0, 60)})` : ""}` : ""; };
      const noteOf = (b) => [chgNote(b), eligNote(b)];
      // 아직 담지 않은 공고에는 '서류함에 담기' 링크를 붙인다 (공고번호가 주소에 넣을 수 있는 모양일 때만)
      const saveHref = (b) => (!savedNo.has(b.no) && /^[A-Za-z0-9가-힣_.-]{1,60}$/.test(b.no || "") ? `${origin}/save/${s.id}/${encodeURIComponent(b.no)}` : "");
      const table = (rows) => `<table style="width:100%;border-collapse:collapse">${rows.map((b) => bidRowHtml(b, origin, DIGEST_TAG, noteOf(b), saveHref(b))).join("")}</table>`;
      const savedBox = due.length ? `<div style="margin:0 0 20px;padding:12px 14px;border:1px solid #f1d27a;border-radius:8px;background:#fffaf0">
        <h3 style="margin:0 0 2px;font-size:16px;color:#16324f">내 서류함 일정 ${due.length}건</h3>
        <table style="width:100%;border-collapse:collapse">${due.slice(0, SAVED_DUE_MAX).map(({ r, rem, corrected }) => bidRowHtml(r, origin, DIGEST_TAG, [rem.labels.join(" · "), corrected ? chgNote(r) || "담은 뒤 새 차수가 올라온 공고입니다" : ""])).join("")}</table>
        ${due.length > SAVED_DUE_MAX ? `<p ${SMALL}>외 ${due.length - SAVED_DUE_MAX}건은 서류함에서 확인하세요.</p>` : ""}
        <p style="margin:8px 0 0;font-size:12px;color:#56616e">${esc(SAVED_NOTE)} <a href="${manage}/saved" style="color:#56616e">서류함 열기</a></p></div>` : "";
      const judged = [...brandNew.slice(0, 50), ...changed.slice(0, CHANGED_MAX), ...closing.slice(0, 20)].some((b) => eligNote(b));
      const H3 = (t, color = "#16324f") => `<h3 style="margin:22px 0 4px;font-size:16px;color:${color}">${t}</h3>`;
      const inSaved = (x) => savedNo.has(x.ref.no) || savedNo.has(x.row.no);
      const cancelRows = canceled.slice(0, CANCEL_MAX).map((x) => { const { row: c, ref: r } = x; return `<tr><td style="padding:10px 4px;border-bottom:1px solid #e5e9ef">
        <div style="font-size:12px;color:#56616e"><b style="color:#b3141f">취소</b> · ${esc(r.kind)} · ${esc(r.dminstt || r.org)}${inSaved(x) ? " · 서류함에 담아 둔 공고" : ""}</div>
        <a href="${origin}/bid/${encodeURIComponent(c.id)}${DIGEST_TAG}" style="display:block;margin:2px 0;font-size:15px;font-weight:700;color:#16324f;text-decoration:none">${esc(r.name)}</a>
        <div style="font-size:13px;color:#1a2430">공고번호 ${esc(r.no)}${r.clse_dt ? ` · 취소 전 마감 ${esc(String(r.clse_dt).slice(0, 16))}` : ""}${r.presmpt ? ` · 추정가격 ${esc(won(r.presmpt))}` : ""}</div></td></tr>`; }).join("");
      const cond = [s.methods ? `낙찰방법 ${cleanMethods(s.methods).map((k) => AWARD_LABEL[k]).join("·")}` : "", s.sigungu && s.region ? `시·군·구 ${s.sigungu}` : "", s.lic ? `면허 ${split(s.lic).length}개` : ""].filter(Boolean).join(" · ");
      const inner = `${savedBox}
        ${fresh.length ? `<h2 style="margin:0 0 4px;font-size:19px;color:#16324f">오늘의 맞춤 입찰공고 ${fresh.length}건</h2>` : closing.length ? `<h2 style="margin:0 0 4px;font-size:19px;color:#c0392b">곧 마감되는 공고 ${closing.length}건 (48시간 안)</h2>` : `<h2 style="margin:0 0 4px;font-size:19px;color:#16324f">오늘의 입찰 소식</h2>`}
        <p style="margin:0 0 10px;font-size:13px;color:#56616e">내 조건: ${esc(s.keywords)}${s.region ? ` · 소재지 ${esc(s.region)}` : ""}${cond ? ` · ${esc(cond)}` : ""}</p>
        ${fresh.length > 20 ? `<p ${SMALL}>공고가 너무 많다면 <a href="${manage}">제외 키워드나 금액 범위</a>로 줄일 수 있습니다.</p>` : ""}
        ${brandNew.length ? `${changed.length ? H3(`새 공고 ${brandNew.length}건`) : ""}${table(brandNew.slice(0, 50))}` : ""}
        ${brandNew.length > 50 ? `<p>외 ${brandNew.length - 50}건은 <a href="${manage}">내 알림 페이지</a>에서 확인하세요.</p>` : ""}
        ${changed.length ? `${H3(`정정된 공고 ${changed.length}건`, "#8a5a00")}<p style="margin:0 0 4px;font-size:13px;color:#56616e">같은 공고번호의 새 차수가 올라온 공고입니다. 이전 차수와 달라진 항목을 줄마다 적었습니다.</p>${table(changed.slice(0, CHANGED_MAX))}${changed.length > CHANGED_MAX ? `<p ${SMALL}>외 ${changed.length - CHANGED_MAX}건은 <a href="${origin}/?ev=change">최근 정정된 공고</a>에서 확인하세요.</p>` : ""}<p style="margin:8px 0 0;font-size:12px;color:#56616e">${esc(CHANGE_NOTE)}</p>` : ""}
        ${closing.length ? `${fresh.length ? `<h3 style="margin:22px 0 4px;font-size:16px;color:#c0392b">48시간 안에 마감 (${closing.length}건)</h3>` : ""}${table(closing.slice(0, 20))}` : ""}
        ${judged ? `<p style="margin:12px 0 0;font-size:12px;color:#56616e">${esc(ELIG_NOTE)}${s.elig ? " '참가 어려움'으로 판별된 공고는 이 메일에 넣지 않습니다." : ""} <a href="${manage}" style="color:#56616e">조건 고치기</a></p>` : ""}
        ${canceled.length ? `${H3(`취소된 공고 ${canceled.length}건`, "#b3141f")}<table style="width:100%;border-collapse:collapse">${cancelRows}</table>${canceled.length > CANCEL_MAX ? `<p ${SMALL}>외 ${canceled.length - CANCEL_MAX}건이 더 있습니다.</p>` : ""}<p style="margin:8px 0 0;font-size:12px;color:#56616e">${esc(CANCEL_NOTE)}${canceled.some(inSaved) ? " 서류함에 담아 둔 공고는 조건과 상관없이 알립니다." : ""}</p>` : ""}
        ${secs.map((x) => x.html).join("")}
        ${daysLeft <= 3 && !noticeToday ? `<div style="margin-top:20px;padding:14px;border-radius:8px;background:#fff8e1;border:1px solid #f1d27a;font-size:14px"><b>이용 기간이 ${daysLeft}일 남았습니다.</b> 자동결제가 아니라서 직접 연장해야 알림이 이어집니다. ${payDays}일 ${price.toLocaleString("ko-KR")}원이며, 지금 결제해도 남은 기간 뒤에 ${payDays}일이 더해집니다.<br><a href="${manage}" style="font-weight:700;color:#16324f">연장하기</a></div>` : ""}`;
      // 구역이 있으면 제목 끝에 첫 구역을 붙인다. 공고가 없고 구역만 있는 날은 구역이 제목이 된다
      // [출시 3] 정정·취소 건수도 제목에 붙인다. 취소만 있는 날은 취소가 제목이 된다
      const evOnly = `${changed.length ? ` · 정정 ${changed.length}건` : ""}${canceled.length ? ` · 취소 ${canceled.length}건` : ""}`;
      // [출시 5] 서류함 일정 건수도 제목에 붙인다. 서류함 일정만 있는 날은 그것이 제목이 된다
      const evTail = `${due.length ? ` · 서류함 일정 ${due.length}건` : ""}${evOnly}`;
      const sec0 = secs[0], secTail = evTail + (sec0 ? ` · ${sec0.title} ${sec0.count}건` : "");
      const subject = fresh.length
        ? `[입찰알리미] ${fresh.length === 1 ? fresh[0].name.slice(0, 40) : `${fresh[0].name.slice(0, 24)} 외 ${fresh.length - 1}건`}${closing.length ? ` · 마감임박 ${closing.length}건` : ""}${secTail}`
        : closing.length ? `[입찰알리미] 마감 임박 · ${closing[0].name.slice(0, 24)}${closing.length > 1 ? ` 외 ${closing.length - 1}건` : ""}${secTail}`
        : due.length ? `[입찰알리미] 서류함 일정 · ${due[0].r.name.slice(0, 24)}${due.length > 1 ? ` 외 ${due.length - 1}건` : ""}${evOnly}${sec0 ? ` · ${sec0.title} ${sec0.count}건` : ""}`
        : !sec0 ? `[입찰알리미] 취소된 공고 ${canceled.length}건 · ${canceled[0].ref.name.slice(0, 30)}`
        : `[입찰알리미] ${sec0.title} ${sec0.count}건${evTail}${secs.length > 1 ? ` · ${secs.slice(1).map((x) => `${x.title} ${x.count}건`).join(" · ")}` : ""}`;
      // 받은편지함 미리보기 줄: 제목에 없는 정보(기관·금액·마감)를 잇는다
      const f0 = fresh[0];
      const pre = f0
        ? [f0.dminstt || f0.org, f0.presmpt ? `추정가격 ${won(f0.presmpt)}` : "", dday(f0.clse_dt, now)].filter(Boolean).join(" · ") + (fresh.length > 1 ? ` 외 ${fresh.length - 1}건` : "")
        : closing.length ? `가장 빠른 마감 ${closing[0].clse_dt.slice(5, 16)} · ${closing[0].name.slice(0, 30)}`
        : [due.length ? (due[0].rem.labels[0] || "담아 둔 공고에 새 차수가 올라왔습니다") : "", canceled.length ? `공고 ${canceled.length}건이 취소되었습니다` : "", ...secs.map((x) => `${x.title} ${x.count}건`)].filter(Boolean).join(" · ");
      const st = await sendEmail(env, s.email, subject,
        emailShell(env, inner, `이용 기간 ${daysLeft}일 남음 · ${subFooter(origin, s.id)}`, pre));
      // 발송에 실패하면 last_sent 를 그대로 두어 다음 발송 때 다시 보낸다
      if (delivered(st)) {
        // sent_bids: 지금까지 메일로 보낸 새 공고 수(누적). 마감 임박 재알림은 세지 않는다
        await env.DB.prepare("UPDATE subs SET last_sent=?, sent_bids=COALESCE(sent_bids,0)+?, closing_upto=? WHERE id=?").bind(nowIso, Math.min(fresh.length, 50), soonKst, s.id).run();
        s.last_sent = nowIso;
        sent++;
        // [출시 5] 보낸 다시 알림을 표시해 같은 알림이 두 번 가지 않게 한다 (발송에 실패하면 표시하지 않아 다음 날 다시 간다)
        const marks = due.slice(0, SAVED_DUE_MAX).filter((d) => d.remind !== (Number(d.r.remind) || 0) || d.key !== String(d.r.remind_for || ""));
        if (marks.length) await env.DB.batch(marks.map((d) => env.DB.prepare("UPDATE saved_bids SET remind=?, remind_for=? WHERE sub_id=? AND bid_no=?").bind(d.remind, d.key, s.id, d.r.no))).catch(() => {});
      }
      await pause();
    }
  }

  // ---- 아래는 하루에 한 번만 ----
  if (!noticeDue) return sent;
  await env.DB.prepare("INSERT INTO meta (k,v) VALUES ('last_expiry_notice',?1) ON CONFLICT(k) DO UPDATE SET v=?1").bind(today).run();
  const at = (d) => new Date(now.getTime() + d * 864e5).toISOString();

  // 만료 안내: 3일 전, 그리고 마지막 24시간
  for (const [from, to] of [[2, 3], [0, 1]]) {
    const { results: expiring } = await env.DB.prepare(
      `SELECT id,email,paid_until,keywords,sent_bids,paused_until, EXISTS(SELECT 1 FROM orders o WHERE o.sub_id=subs.id AND o.status='paid') AS has_paid
       FROM subs WHERE confirmed=1 AND paid_until BETWEEN ? AND ? LIMIT 500`).bind(at(from), at(to)).all();
    for (const s of expiring) {
      const until = kstNowStr(new Date(s.paid_until));
      const md = `${+until.slice(5, 7)}월 ${+until.slice(8, 10)}일`;
      const won1 = `${price.toLocaleString("ko-KR")}원`;
      await sendEmail(env, s.email, `[입찰알리미] ${md}에 알림이 멈춥니다 (자동결제 없음)`,
        emailShell(env, `<h2 ${H2}>${md} ${until.slice(11, 16)}에 알림이 멈춥니다</h2>
          ${s.sent_bids > 0 ? `<p>신청하신 뒤로 조건에 맞는 새 공고 <b>${Number(s.sent_bids).toLocaleString("ko-KR")}건</b>을 보내드렸습니다.</p>` : ""}
          <p>이용 기간이 끝나면 아침 메일이 더 가지 않습니다. 자동결제가 아니라서 요금은 청구되지 않습니다.</p>
          <p>계속 받으려면 ${payDays}일 이용권(${won1}, 1회 결제)을 결제해 주세요. 지금 결제해도 남은 기간 뒤에 ${payDays}일이 더해지고, 저장한 조건은 그대로입니다.</p>
          ${emailButton(`${origin}/manage/${s.id}`, `${payDays}일 더 받기 · ${won1}`)}
          <p ${SMALL}>더 받지 않으시려면 아무것도 하지 않으셔도 됩니다.</p>`,
          subFooter(origin, s.id), "자동결제가 아니라서 요금은 청구되지 않습니다. 계속 받으려면 직접 연장해 주세요."));
      await pause();
    }
  }

  // 확인 전 신청 재안내: 신청 후 12시간~2.5일 지난 미확인 주소에 한 번만.
  // reminded 컬럼(신청 건)과 발송 기록(주소)을 함께 보아, 같은 주소로 다시 신청해도 두 번 가지 않는다
  const { results: pend } = await env.DB.prepare(
    `SELECT id, email, keywords, MAX(created_at) AS latest FROM subs
     WHERE confirmed=0 AND COALESCE(reminded,0)=0 AND created_at BETWEEN ?1 AND ?2
       AND NOT EXISTS (SELECT 1 FROM subs c WHERE c.email=subs.email AND (c.confirmed=1 OR c.reminded=1))
       AND NOT EXISTS (SELECT 1 FROM outbox x WHERE x.to_email=subs.email AND x.subject=?3)
     GROUP BY email ORDER BY latest LIMIT ${EXTRA_LIMIT}`).bind(at(-2.5), at(-0.5), REMIND_SUBJECT).all();
  for (const p of pend) {
    // 보내기 전에 표시한다: 발송이 실패하더라도 확인 전 주소에는 다시 시도하지 않는다
    await env.DB.prepare("UPDATE subs SET reminded=1 WHERE email=? AND confirmed=0").bind(p.email).run();
    await sendEmail(env, p.email, REMIND_SUBJECT, emailShell(env, `
      <h2 ${H2}>알림이 아직 시작되지 않았습니다</h2>
      <p>신청하신 맞춤 입찰공고 알림은 이메일 확인이 끝나야 시작됩니다. 아래 버튼을 눌러 확인을 마쳐 주세요.</p>
      <p style="font-size:14px">신청한 조건: <b>${esc(p.keywords.slice(0, 60))}</b></p>
      ${emailButton(`${origin}/confirm/${p.id}`, "이메일 확인하고 시작하기")}
      <p ${SMALL}>신청한 적이 없다면 그대로 두세요. 신청 후 7일이 지나면 신청 정보가 자동으로 삭제되며, 이 안내는 다시 보내지 않습니다. 지금 바로 지우려면 아래 '신청 취소' 링크를 누르세요.</p>`,
      pendFooter(origin, p.id), "확인 버튼을 눌러야 알림이 시작됩니다. 신청한 적이 없다면 그대로 두세요."));
    await pause();
  }

  // 조건 넓히기 안내: 확인 후 3일 넘게 한 통도 받지 못한 구독자에게 한 번만 (nudged).
  // 지난 24시간 동안 수집된 새 공고가 없으면(수집 장애 가능) 보내지 않는다. 장애를 '공고가 없었다'고 말하지 않기 위해서다
  const dayAgoKst = kstNowStr(new Date(now.getTime() - 864e5));
  if (bids.some((b) => b.first_seen >= dayAgoKst)) {
    const quiet = subs.filter((s) => !s.nudged && !s.last_sent && s.paid_until > at(1) && (s.confirmed_at || s.created_at) < at(-3)
      && !bids.some((b) => b.first_seen >= since && matches(s, b, nowKst))).slice(0, EXTRA_LIMIT);
    for (const s of quiet) {
      const amt = [s.min_amt ? `${won(s.min_amt)} 이상` : "", s.max_amt ? `${won(s.max_amt)} 이하` : ""].filter(Boolean).join(" ");
      const st = await sendEmail(env, s.email, "[입찰알리미] 최근 3일 동안 조건에 맞는 새 공고가 없었습니다", emailShell(env, `
        <h2 ${H2}>알림은 정상 작동 중입니다</h2>
        <p>지난 3일 동안 아래 조건에 맞는 새 공고가 올라오지 않아 메일을 보내지 않았습니다.</p>
        <p style="font-size:14px">내 조건: 키워드 <b>${esc(s.keywords.slice(0, 100))}</b>${s.excludes ? ` · 제외 ${esc(s.excludes.slice(0, 60))}` : ""}${s.region ? ` · 소재지 ${esc(s.region)}` : ""}${amt ? ` · 추정가격 ${esc(amt)}` : ""}</p>
        <p style="margin-bottom:4px"><b>공고를 더 받으려면</b></p>
        <ul style="padding-left:18px;margin:4px 0;font-size:14px"><li>키워드를 짧게 줄여 보세요. "건물청소용역"보다 "청소"에 더 많은 공고가 걸립니다.</li><li>비슷한 말을 쉼표로 함께 넣어 보세요. 예: 청소, 미화, 위생관리</li><li>금액 범위나 제외 키워드가 있다면 줄여 보세요.</li>${s.methods ? "<li>받을 낙찰방법을 골라 두셨습니다. 고른 것을 줄이면 모든 낙찰방법의 공고를 받습니다.</li>" : ""}</ul>
        ${emailButton(`${origin}/manage/${s.id}`, "조건 고치기")}
        <p ${SMALL}>지금 조건이 맞다면 그대로 두세요. 해당 공고가 올라오는 날 아침에 보내드립니다. 이 안내는 한 번만 보냅니다.</p>`,
        subFooter(origin, s.id), "알림은 정상 작동 중입니다. 키워드를 넓히면 받을 공고가 늘어납니다."));
      if (delivered(st)) await env.DB.prepare("UPDATE subs SET nudged=1 WHERE id=?").bind(s.id).run();
      await pause();
    }
  }
  return sent;
}
