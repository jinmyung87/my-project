// [출시 5] 관심공고 서류함 + 입찰 일정 + 달력 구독. 로그인 없이 관리 주소(/manage/<id>)로 쓴다.
//   GET  /manage/<id>/saved            서류함 (상태별 목록, 일정, 달력 주소). noindex, 캐시 금지
//   GET  /save/<id>/<공고번호>          메일의 '서류함에 담기' 링크. 확인 화면만 보여 주고 버튼(POST)으로 담는다
//                                      (메일 미리보기 로봇이 링크를 열어도 담기지 않게)
//   GET  /saved                        쿠키의 관리 주소로 서류함을 찾아 보낸다 (공고 화면의 '서류함 열기')
//   POST /api/sub/<id>/save|unsave|status|checks|cal-reset   (checks: [출시 7] 준비서류·확인사항 체크 표시)
//   POST /api/sub/<id>/bind            이 브라우저의 관리 주소 쿠키를 이 알림으로 바꾼다 (같은 출처의 버튼으로만. GET 으로는 바꾸지 않는다)
//        <id> 자리에 me 를 쓰면 관리 주소 쿠키(__Host-m)로 구독을 찾는다. 이때는 Origin 이 같은 출처여야 한다
//   GET  /bid/<공고 id>.ics            공고 한 건의 일정 파일 (누구나)
//   GET  /cal/<cal_token>.ics          서류함 전체 일정 (달력 앱 구독용. 관리 주소와 다른 난수)
// 쓰기(담기·상태·메모·달력 주소)는 이용 기간(체험 포함)에만 된다. 끝난 뒤에는 읽기와 빼기만 된다.
// 화면에 나가는 값은 모두 esc() 를 거친다. 공고번호·상태·메모·돌아갈 주소는 정해진 모양만 받는다.
import { esc, randomId, kstNowStr, dday, won, latestOf, isPractice } from "../util.js";
import { PRIVATE, SEC, json, html, text, limited } from "../http.js";
import { layout } from "../layout.js";
import { formOf, see, subFromCookie, subIdFromCookie, subCookie, subBinding, maskEmail } from "./common.js";
import { timelineOf, ddayOf, icsOf, eventsOfBid, STATUS, STATUS_KEYS } from "./schedule.js";
import { savedChecks, cleanChecks, CHECK_CSS } from "./checklist.js";
import { basisOfBid, basisExtra, amount } from "./calc-core.js";
import { hasOf } from "../has.js";
import { hasEncKey } from "../crypto.js";
import { summaryStates, summaryLine, isNo as isSummaryNo } from "./summary.js";

export const SAVED_MAX = 200, MEMO_MAX = 200;
const isId = (s) => /^[0-9a-f]{32}$/.test(s || "");
export const isBidNo = (s) => /^[A-Za-z0-9가-힣_.-]{1,60}$/.test(s || "");
export const isLive = (s) => !!(s && s.confirmed && s.paid_until && Date.parse(s.paid_until) > Date.now());
const LATEST_B = latestOf("b");
const anchorOf = (no) => `sv-${String(no).replace(/[^A-Za-z0-9_-]/g, "_")}`;
export const cleanMemo = (v) => String(v ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, MEMO_MAX);

export const subById = async (env, id) => (isId(id) ? await env.DB.prepare("SELECT id, email, confirmed, paid_until, cal_token FROM subs WHERE id=? AND confirmed=1").bind(id).first() : null);
const latestBid = (env, no) => env.DB.prepare("SELECT id,no,ord,kind,name,org,dminstt,ntce_kind,clse_dt,openg_dt,presmpt,bssamt,src FROM bids WHERE no=? ORDER BY ord DESC LIMIT 1").bind(no).first();

const CSS = `
.sv-list{list-style:none;margin:0;padding:0}
.sv-list>li{padding:16px 0;border-bottom:1px solid var(--rule)}.sv-list>li:last-child{border-bottom:0}
.sv-name{display:block;margin:4px 0;font-weight:700;font-size:17px}
.sv-tl{list-style:none;margin:8px 0;padding:0;display:flex;flex-wrap:wrap;gap:4px 18px;font-size:15px}
.sv-tl span{color:var(--ink-3)}
.sv-f{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:8px 0 0}
.sv-f select{width:auto;min-width:130px}.sv-f input[type=text]{flex:1 1 240px;min-width:0}
.sv-x{color:var(--seal)}
.cal-url{width:100%;font-family:monospace;font-size:14px}${CHECK_CSS}`;
const page = (env, title, body) => layout(env, { title: `${title} | 입찰알리미`, body, noindex: true, ads: false, extraCss: CSS });
const msgPage = (env, title, inner) => page(env, title, `<section class="card msg"><h1>${esc(title)}</h1>${inner}</section>`);

// ---------------------------------------------------------------- 다른 화면이 쓰는 부품
/** 공고 화면용: 쿠키로 알아본 구독과 이 공고의 담김 여부. 쿠키가 없으면 DB 를 읽지 않고 null
 *  → { live, saved, status, who } (관리 주소 id 는 돌려주지 않는다: 화면에 적지 않기 위해서).
 *  who: 그 구독의 가린 이메일 (ab***@example.com). 어느 알림의 서류함에 담기는지 화면에서 알아볼 수 있게 한다 */
export async function savedState(req, env, bidNo) {
  const id = subIdFromCookie(req);
  if (!id) return null;
  try {
    const r = await env.DB.prepare("SELECT s.email, s.confirmed, s.paid_until, v.status FROM subs s LEFT JOIN saved_bids v ON v.sub_id = s.id AND v.bid_no = ?2 WHERE s.id = ?1 AND s.confirmed = 1")
      .bind(id, String(bidNo || "")).first();
    return r ? { live: isLive(r), saved: r.status != null, status: r.status || "", who: maskEmail(r.email) } : null;
  } catch { return null; }
}
export async function savedCount(env, subId) {
  try { return Number((await env.DB.prepare("SELECT COUNT(*) AS n FROM saved_bids WHERE sub_id=?").bind(subId).first())?.n || 0); } catch { return 0; }
}
/** 수신 중단(구독 삭제) 때 서류함도 함께 지운다 */
export async function purgeSaved(env, subId) {
  try { await env.DB.prepare("DELETE FROM saved_bids WHERE sub_id=?").bind(subId).run(); } catch {}
}

export const SCHEDULE_NOTE = "일정은 공고에 등록된 값을 옮긴 참고용입니다. 공고가 정정되면 바뀔 수 있으니 입찰 전에 공고문을 확인하세요. 달력 파일은 내려받은 때의 일정이며, 그 뒤의 정정은 반영되지 않습니다.";
/** 공고 상세의 '입찰 일정' 카드: 일정표 + 달력에 추가 + (관리 주소 쿠키가 있으면) 서류함에 담기.
 *  save: savedState() 의 결과 또는 null. DB 를 읽지 않는다 */
export function scheduleBox(b, { open = true, canceled = false, save = null, now = new Date() } = {}) {
  const tl = timelineOf(b);
  if (!tl.length) return "";
  const rows = tl.map((t) => `<tr><th scope="row">${esc(t.label)}</th><td><b>${esc(t.at)}</b>${t.est ? ' <span class="muted">(추정)</span>' : ""}${open ? ` <span class="dd${ddayOf(t, now) === "지남" ? " end" : ""}">${esc(ddayOf(t, now))}</span>` : ""}${t.place ? `<br><span class="muted">장소 ${esc(t.place)}</span>` : ""}${t.est ? `<br><span class="muted">${esc(t.basis)}</span>` : ""}</td></tr>`).join("");
  const okNo = isBidNo(b.no) && b.src !== "bizinfo";
  const hidden = `<input type="hidden" name="bid_no" value="${esc(b.no)}"><input type="hidden" name="next" value="${esc(`/bid/${encodeURIComponent(b.id)}`)}">`;
  let saveHtml = "", line = "";
  // 어느 알림의 서류함인지 가린 이메일로 밝힌다 (이 브라우저가 내 것이 아닌 알림에 묶여 있으면 알아볼 수 있게)
  const who = save?.who ? `${esc(save.who)} 알림의 서류함` : "";
  if (okNo && save?.saved) {
    line = `<p class="notice ok" id="saved-state"><b>내 서류함에 담긴 공고입니다</b> (${esc(STATUS[save.status] || STATUS.review)}${who ? ` · ${who}` : ""}). <a href="/saved" rel="nofollow">서류함 열기</a></p>`;
    saveHtml = `<form method="post" action="/api/sub/me/unsave">${hidden}<button class="btn ghost" id="unsave-btn">서류함에서 빼기</button></form>`;
  } else if (okNo && save && open && !canceled) {
    if (save.live) {
      saveHtml = `<form method="post" action="/api/sub/me/save">${hidden}<button class="btn ghost" id="save-btn">서류함에 담기</button></form>`;
      if (who) line = `<p class="muted" id="save-who">[서류함에 담기]를 누르면 ${who}에 담깁니다. 내 알림이 아니라면 받은 메일의 관리 주소에서 서류함을 열어 바꾸세요.</p>`;
    }
    else line = `<p class="muted">이용 기간이 끝나 새로 담을 수 없습니다. <a href="/saved" rel="nofollow">서류함</a>에서 담아 둔 공고는 볼 수 있습니다.</p>`;
  } else if (okNo && !save && open && !canceled) {
    line = `<p class="muted">맞춤 알림을 받고 계시면 메일의 관리 주소를 한 번 연 뒤, 이 화면에서 공고를 서류함에 담을 수 있습니다. 담아 둔 공고는 마감 3일 전과 1일 전에 아침 메일로 다시 알려 드립니다. 처음이라면 <a href="/alerts" rel="nofollow">무료 알림 신청</a></p>`;
  }
  // [투찰 장부] 마감·개찰 뒤에도 적을 수 있다. 관리 주소를 화면에 적지 않으려고 쿠키로 찾아가는 주소(/ledger)로 보낸다
  const led = okNo && save?.live && !canceled && !isPractice(b) ? `<a class="btn ghost" href="/ledger?bid=${encodeURIComponent(b.no)}" rel="nofollow" id="ledger-btn">투찰 장부에 적기</a>` : "";
  // 장부 버튼이 보이면 어느 알림의 장부인지 늘 밝힌다 (마감된 공고에서도: 남의 장부에 내 투찰금액을 적지 않게)
  const ledWho = led && save.who ? `<p class="muted" id="ledger-who" style="margin:8px 0 0">[투찰 장부에 적기]는 <b>${esc(save.who)}</b> 알림의 투찰 장부로 갑니다. 내 이메일이 아니라면 적지 마세요.</p>` : "";
  const ics = open && !canceled ? `<a class="btn ghost" href="/bid/${encodeURIComponent(b.id)}.ics" rel="nofollow" id="ics-btn">달력에 추가 (.ics 파일)</a>` : "";
  return `<section class="card" id="schedule"><h2>입찰 일정</h2>
    ${line}
    <table class="kv"><tbody>${rows}</tbody></table>
    ${ics || saveHtml || led ? `<div class="btns">${ics}${saveHtml}${led}</div>` : ""}${ledWho}
    <p class="disclaimer">${esc(SCHEDULE_NOTE)}</p></section>`;
}

// ---------------------------------------------------------------- 서류함 화면
const ROW_SQL = `SELECT v.bid_no, v.status, v.memo, v.remind, v.checks, v.created_at AS saved_at,
  b.id, b.no, b.ord, b.kind, b.name, b.org, b.dminstt, b.ntce_kind, b.clse_dt, b.openg_dt, b.presmpt, b.qual, b.raw, b.src, b.first_seen, b.attach, b.award_method, b.regions, b.lwlt_rate, b.bssamt, b.bss_open_dt, b.rng_lo, b.rng_hi, b.a_amt, b.a_yn, b.bss_at,
  EXISTS (SELECT 1 FROM ledger l WHERE l.sub_id = v.sub_id AND l.bid_no = v.bid_no) AS in_ledger
  FROM saved_bids v LEFT JOIN bids b ON b.no = v.bid_no AND ${LATEST_B}
  WHERE v.sub_id = ? ORDER BY (b.clse_dt IS NULL OR b.clse_dt = '') ASC, b.clse_dt ASC, v.bid_no LIMIT ${SAVED_MAX}`;
const savedRows = async (env, subId) => (await env.DB.prepare(ROW_SQL).bind(subId).all()).results || [];

const MSG = {
  saved: "서류함에 담았습니다.", removed: "서류함에서 뺐습니다.", updated: "저장했습니다.", checked: "체크 표시를 저장했습니다.",
  bound: "이제 이 브라우저의 공고 화면 [서류함에 담기] 버튼은 이 서류함에 담습니다. [투찰 장부에 적기] 버튼과 바로 알림을 눌렀을 때의 화면도 이 알림으로 열립니다.",
  cal: "달력 주소를 새로 만들었습니다. 예전 주소는 더 이상 열리지 않으니, 달력 앱에 새 주소를 다시 넣어 주세요.",
};
const GROUPS = ["join", "review", "done", "drop"];

// [기초금액] 서류함 한 줄: 등록된 기초금액과 하한가 범위(참고용). 자료가 없으면 아무것도 적지 않는다
function basisHtml(r) {
  const x = basisOfBid(r);
  if (!x) return "";
  if (x.multi) return `<div class="sv-bss muted">기초금액은 분류마다 달라 적지 않았습니다. 나라장터 원문에서 확인하세요.</div>`;
  const extra = basisExtra(r);
  return `<div class="sv-bss">기초금액 <b>${esc(amount(x.amt))}</b>${extra ? ` <span class="muted">(${esc(extra)})</span>` : ""}${x.open ? ` <span class="muted">· 공개 ${esc(x.open.slice(5))}</span>` : ""}</div>`;
}
/** 담아 둔 공고의 기초금액 알림 안내. 자료가 실제로 들어오고 있을 때만 적는다 (has.basis) */
const basisHint = (env) => (hasOf(env).basis ? " 담아 둔 공고의 기초금액이 나라장터에 등록되면 다음 메일에서 한 번 알려 드리고, 금액이 바뀌면 다시 알립니다('하루 3번'을 고르셨다면 낮 메일로도 갑니다)." : "");

/** 개찰 결과 알림 안내. 나라장터 낙찰 자료가 실제로 있을 때만 적는다 (has.awards) */
const resultHint = (env) => (hasOf(env).awards ? " 장부에 적었거나 서류함에서 '참가 예정'·'투찰 완료'로 둔 공고는 나라장터에 낙찰·유찰 결과가 등록되면 다음 메일에서 한 번 알려 드리고, 유찰된 뒤 같은 공고번호의 재입찰이나 재공고로 새 결과가 나오면 다시 알려 드립니다." : "");

function itemHtml(sub, r, canEdit, now, env = null, sums = null) {
  const id = esc(sub.id), no = esc(r.bid_no), a = anchorOf(r.bid_no);
  const unsave = `<form method="post" action="/api/sub/${id}/unsave" class="sv-f"><input type="hidden" name="bid_no" value="${no}"><button class="btn ghost sm">서류함에서 빼기</button></form>`;
  if (!r.id) return `<li id="${a}"><div class="meta">공고번호 ${no}</div><p class="muted" style="margin:4px 0">보관 기간이 지나 공고 내용이 지워졌습니다.${r.memo ? ` 메모: ${esc(r.memo)}` : ""}</p>${unsave}</li>`;
  const nowKst = kstNowStr(now);
  const canceled = r.ntce_kind === "취소공고";
  const closed = !canceled && !!r.clse_dt && r.clse_dt < nowKst;
  const savedKst = Number.isFinite(Date.parse(r.saved_at)) ? kstNowStr(new Date(r.saved_at)) : "";
  const corrected = !canceled && !!savedKst && String(r.first_seen || "") > savedKst;
  const dd = canceled ? "" : dday(r.clse_dt, now);
  const tl = timelineOf(r).filter((t) => ["reg", "begin", "close", "open"].includes(t.k));
  // '담은 뒤 새 차수가 들어왔다'는 사실만 안다 (재공고일 수도 있고, 전후 비교 기록이 없을 수도 있다). 그래서 '정정'이라 단정하지 않고 공고 화면으로만 보낸다
  const tags = [isPractice(r) ? '<b class="sv-x">연습용 공고(가상입찰)</b> · 메일로 알리지 않습니다' : "", canceled ? '<b class="sv-x">취소된 공고</b>' : "", corrected ? `<a href="/bid/${encodeURIComponent(r.id)}">담은 뒤 새 차수가 올라옴 · 공고 보기</a>` : "", closed ? "투찰 마감 지남" : ""].filter(Boolean).join(" · ");
  const edit = canEdit
    ? `<form method="post" action="/api/sub/${id}/status" class="sv-f"><input type="hidden" name="bid_no" value="${no}">
        <label class="sr" for="st-${a}">상태</label><select id="st-${a}" name="status">${STATUS_KEYS.map((k) => `<option value="${k}"${k === r.status ? " selected" : ""}>${STATUS[k]}</option>`).join("")}</select>
        <label class="sr" for="mm-${a}">메모</label><input type="text" id="mm-${a}" name="memo" maxlength="${MEMO_MAX}" value="${esc(r.memo)}" placeholder="메모 (${MEMO_MAX}자 이내)">
        <button class="btn ghost sm">저장</button></form>`
    : (r.memo ? `<p class="muted" style="margin:6px 0 0">메모: ${esc(r.memo)}</p>` : "");
  return `<li id="${a}">
    <div class="meta">${esc(r.kind)} · ${esc(r.dminstt || r.org)} · 공고번호 ${no}${tags ? ` · ${tags}` : ""}</div>
    <a class="sv-name" href="/bid/${encodeURIComponent(r.id)}">${esc(r.name)}</a>
    <div>${dd ? `<span class="dd${dd === "마감" ? " end" : dd === "오늘 마감" ? " today" : ""}">${esc(dd)}</span> ` : ""}${r.presmpt ? `<span class="muted">추정가격 ${esc(won(r.presmpt))}</span>` : ""}</div>${basisHtml(r)}
    ${tl.length ? `<ul class="sv-tl">${tl.map((t) => `<li><span>${esc(t.label)}</span> ${esc(t.at.slice(5))}${t.est ? " (추정)" : ""}</li>`).join("")}</ul>` : ""}
    ${canceled ? "" : savedChecks(r, { action: `/api/sub/${sub.id}/checks`, canEdit, anchor: a })}
    ${edit}${canEdit && !canceled && !isPractice(r) && r.src !== "bizinfo" ? `<p style="margin:8px 0 0"><a href="/manage/${id}/ledger/edit?bid=${encodeURIComponent(r.bid_no)}">${r.in_ledger ? "투찰 장부에 적은 기록 보기" : "투찰 장부에 적기"}</a></p>` : ""}${canEdit ? summaryLine(env, sub.id, r, sums, now) : ""}${unsave}</li>`;
}

export function savedPage(env, sub, rows, { msg = "", now = new Date(), boundOther = "", sums = null } = {}) {
  const live = isLive(sub), id = esc(sub.id);
  const origin = (env.ORIGIN || env.SITE_URL || "").replace(/\/$/, "");
  const groups = GROUPS.map((k) => [k, rows.filter((r) => (STATUS[r.status] ? r.status : "review") === k)]).filter(([, list]) => list.length);
  const hasEst = rows.some((r) => r.id && timelineOf(r).some((t) => t.est));
  const calUrl = sub.cal_token ? `${origin}/cal/${sub.cal_token}.ics` : "";
  const calCard = `<section class="card" id="cal"><h2>달력 앱에서 일정 받기</h2>
    <p>아래 주소를 구글 캘린더·아웃룩·휴대폰 달력의 '주소(URL)로 달력 구독'에 넣으면, 담아 둔 공고의 참가자격 등록마감·투찰 마감·개찰 일정이 달력에 들어갑니다. '포기'로 둔 공고는 빠지고, '투찰 완료'로 둔 공고는 개찰만 들어갑니다.</p>
    ${calUrl && live ? `<label for="cal-url">내 달력 구독 주소</label><input class="cal-url" id="cal-url" type="text" readonly value="${esc(calUrl)}">` : ""}
    ${!live ? `<p class="notice warnbox">이용 기간이 끝나 달력 갱신이 멈췄습니다. 연장하면 같은 주소로 다시 갱신됩니다.</p>`
      : `<form method="post" action="/api/sub/${id}/cal-reset" style="margin:12px 0 0"><button class="btn ghost sm">${calUrl ? "달력 주소 새로 만들기" : "달력 주소 만들기"}</button></form>`}
    <ul class="muted" style="margin-top:14px">
      <li>달력은 보조 수단입니다. 달력 앱은 이 주소를 몇 시간에서 하루에 한 번만 다시 읽으므로 정정이 늦게 반영될 수 있습니다. 기준은 아침 메일과 공고문입니다.</li>
      <li>이 주소를 아는 사람은 담아 둔 공고의 이름과 일정을 볼 수 있습니다(메모와 이메일 주소는 들어가지 않습니다). 주소가 새어 나갔다면 새로 만드세요. 예전 주소는 바로 닫힙니다.</li>
      <li>달력 주소는 관리 주소와 다른 값이라, 달력 주소만으로는 조건 변경이나 수신 중단을 할 수 없습니다.</li>
    </ul></section>`;
  const body = `
  <nav class="crumb" aria-label="현재 위치"><a href="/manage/${id}">내 입찰 알림</a> › <span>내 서류함</span></nav>
  <section class="card">
    <h1>내 서류함 <span class="muted" style="font-size:.6em">${rows.length}건 / 최대 ${SAVED_MAX}건</span></h1>
    ${MSG[msg] ? `<p class="notice ok" role="status">${esc(MSG[msg])}</p>` : ""}
    ${boundOther ? `<div class="notice warnbox" id="bound-other"><p style="margin:0 0 8px">이 브라우저의 공고 화면 [서류함에 담기] 버튼은 지금 <b>다른 알림(${esc(boundOther)})의 서류함</b>에 연결되어 있습니다. 지금 보고 있는 서류함은 <b>${esc(maskEmail(sub.email))}</b> 알림의 것입니다. 링크를 여는 것만으로는 연결을 바꾸지 않습니다.</p>
      <form method="post" action="/api/sub/${id}/bind" style="margin:0"><button class="btn ghost sm" id="bind-btn">이 브라우저에서 이 서류함 쓰기</button></form></div>` : ""}
    ${live ? "" : `<p class="notice warnbox"><b>이용 기간이 끝나 서류함은 읽기만 됩니다.</b> 새로 담기, 상태·메모 변경, 마감 전 다시 알림, 달력 갱신은 이용 기간에만 됩니다. 담아 둔 공고를 빼는 것은 언제든 됩니다. <a href="/manage/${id}#pay-card">연장하기</a></p>`}
    <p class="muted">이 페이지 주소를 아는 사람은 서류함과 메모를 볼 수 있으니 다른 사람에게 전달하지 마세요.</p>
    <p class="links" style="margin:10px 0 0"><a href="/manage/${id}/ledger" id="ledger-link">투찰 장부</a>${live && hasEncKey(env) ? ` · <a href="/manage/${id}#push-card" id="push-top">휴대폰·PC 바로 알림</a>` : ""}</p>
    <details class="more" id="saved-help"${rows.length ? "" : " open"}><summary>쓰는 방법과 주의할 점</summary>
    <p>공고마다 <b>준비서류·확인사항</b>을 펼쳐 항목별로 체크해 둘 수 있습니다(첨부 파일 이름과 공고 등록 항목으로 만든 참고용 목록). 담아 둔 공고는 <b>투찰 마감 3일 전과 1일 전</b>, 그리고 <b>참가자격 등록마감 전날</b>에 아침 메일 맨 위에서 다시 알려 드립니다. '투찰 완료'나 '포기'로 바꾸면 다시 알리지 않습니다. 담아 둔 공고가 정정되거나 취소되면 그것도 아침 메일로 알립니다. 아침 메일을 잠시 멈춘 동안에는 다시 알림도 쉽니다.${basisHint(env)}</p>
    <p>투찰한 공고는 <a href="/manage/${id}/ledger">투찰 장부</a>에 내 사정률과 금액을 적어 두고, 개찰 뒤 예정가격·낙찰금액과 비교할 수 있습니다.${resultHint(env)}</p>
    ${live && hasEncKey(env) ? `<p>담아 둔 공고의 정정·취소${hasOf(env).basis ? "와 기초금액 공개" : ""}는 메일 말고도 <a href="/manage/${id}#push-card" id="push-link">휴대폰·PC 바로 알림</a>으로 받을 수 있습니다.</p>` : ""}
    <ul class="muted">
      <li>메모에는 이름·전화번호 같은 개인정보를 적지 마세요.</li>
      <li>공고번호 기준으로 담기므로 정정으로 차수가 바뀌어도 그대로 남고, 일정은 최신 차수 기준으로 보입니다.</li>
      <li>투찰 마감 후 1년이 지난 공고는 내용이 지워지고, 수신을 중단하면 서류함도 함께 삭제됩니다.</li>
      ${hasEst ? "<li>'(추정)'이 붙은 참가자격 등록마감은 공고에 날짜가 없어 통상 기준(투찰 마감 전날)으로 적은 것입니다. 기관마다 다를 수 있으니 공고문에서 확인하세요.</li>" : ""}
    </ul></details>
  </section>
  ${groups.length ? groups.map(([k, list]) => `<section class="card" data-status="${k}"><h2>${STATUS[k]} <span class="muted">${list.length}건</span></h2><ul class="sv-list">${list.map((r) => itemHtml(sub, r, live, now, env, sums)).join("")}</ul></section>`).join("")
    : `<section class="card"><p class="muted" style="margin:0">아직 담은 공고가 없습니다. 공고 화면의 [서류함에 담기] 버튼이나 아침 메일의 '서류함에 담기'를 누르면 여기에 쌓입니다. <a href="/">공고 검색으로</a></p></section>`}
  ${calCard}`;
  return page(env, "내 서류함", body);
}

async function savedView(req, env, c, id) {
  const sub = await subById(env, id);
  if (!sub) return html(msgPage(env, "알림을 찾을 수 없습니다", `<p>수신을 중단했거나 이메일 확인 전이거나 주소가 잘못되었습니다. <a href="/alerts">새로 신청하기</a></p><p>관리 주소를 잃어버렸다면 <a href="/recover">관리 주소 다시 받기</a>에서 이메일로 다시 받을 수 있습니다.</p>`), 404, PRIVATE);
  // sums: 담아 둔 공고의 AI 요약 상태 (질의 묶음 한 번. 기능이 꺼져 있으면 null)
  const [rows, sums] = await Promise.all([savedRows(env, sub.id), isLive(sub) ? summaryStates(env, sub.id) : null]);
  // 이미 다른 알림에 묶인 브라우저에서는 쿠키를 바꾸지 않고, 바꾸는 버튼을 보여 준다 (subBinding)
  const bind = await subBinding(req, env, sub.id);
  return html(savedPage(env, sub, rows, { msg: c.url.searchParams.get("msg") || "", boundOther: bind.other, sums }), 200, bind.cookie ? { ...PRIVATE, "set-cookie": bind.cookie } : PRIVATE);
}

// 메일의 '서류함에 담기' 링크: GET 은 확인 화면만. 실제로 담는 것은 버튼(POST)
async function saveConfirm(req, env, id, noRaw) {
  let no = "";
  try { no = decodeURIComponent(noRaw); } catch {}
  const sub = await subById(env, id);
  if (!sub || !isBidNo(no)) return html(msgPage(env, "링크가 올바르지 않습니다", `<p>수신을 중단했거나 주소가 잘못되었습니다. <a href="/recover">관리 주소 다시 받기</a></p>`), 404, PRIVATE);
  const sid = esc(sub.id), list = `<a href="/manage/${sid}/saved">내 서류함 열기</a>`;
  // 메일 링크를 여는 것만으로 이미 묶여 있는 다른 알림의 쿠키를 바꾸지 않는다 (subBinding)
  const bind = await subBinding(req, env, sub.id);
  const hdr = bind.cookie ? { ...PRIVATE, "set-cookie": bind.cookie } : PRIVATE;
  const b = await latestBid(env, no);
  if (!b || b.src === "bizinfo") return html(msgPage(env, "공고를 찾을 수 없습니다", `<p>보관 기간이 지났거나 공고번호가 잘못되었습니다. ${list}</p>`), 404, hdr);
  // 누구의 서류함인지 가린 이메일로 밝힌다 (남이 보낸 링크라면 여기서 알아볼 수 있게)
  const head = `<p><b>${esc(b.name)}</b><br><span class="muted">${esc(b.kind)} · ${esc(b.dminstt || b.org)} · 공고번호 ${esc(b.no)}${b.clse_dt ? ` · 투찰 마감 ${esc(String(b.clse_dt).slice(0, 16))}` : ""}</span></p>
    <p class="muted" id="save-who">담기는 곳: <b>${esc(maskEmail(sub.email))}</b> 알림의 서류함. 내 이메일이 아니라면 담지 말고 이 창을 닫으세요.</p>`;
  const view = `<a href="/bid/${encodeURIComponent(b.id)}">공고 보기</a>`;
  if (await env.DB.prepare("SELECT 1 FROM saved_bids WHERE sub_id=? AND bid_no=?").bind(sub.id, no).first())
    return html(msgPage(env, "이미 서류함에 담긴 공고입니다", `${head}<p>${list} · ${view}</p>`), 200, hdr);
  if (!isLive(sub)) return html(msgPage(env, "이용 기간이 끝나 담을 수 없습니다", `${head}<p>서류함에 새로 담기는 이용 기간에만 됩니다. <a href="/manage/${sid}#pay-card">연장하기</a> · ${view}</p>`), 200, hdr);
  if (b.ntce_kind === "취소공고") return html(msgPage(env, "취소된 공고입니다", `${head}<p>취소된 공고는 서류함에 담지 않습니다. ${view}</p>`), 200, hdr);
  return html(msgPage(env, "이 공고를 서류함에 담을까요?", `${head}
    <form method="post" action="/api/sub/${sid}/save"><input type="hidden" name="bid_no" value="${esc(b.no)}">
      <p><button class="btn navy" id="save-confirm">서류함에 담기</button> <a class="btn ghost" href="/bid/${encodeURIComponent(b.id)}">공고 먼저 보기</a></p></form>
    <p class="muted">담아 두면 투찰 마감 3일 전과 1일 전, 참가자격 등록마감 전날에 아침 메일 맨 위에서 다시 알려 드립니다.${basisHint(env)} ${list}</p>`), 200, hdr);
}

// ---------------------------------------------------------------- 쓰기 (POST)
const nextOk = (s) => (/^\/bid\/[A-Za-z0-9%_.~-]{1,200}$/.test(s || "") ? s : "");
const LIMIT_MSG = "요청이 너무 많습니다. 10분 뒤 다시 시도해 주세요.";

async function act(req, env, c, who, op) {
  const isJson = (req.headers.get("content-type") || "").includes("application/json");
  let body = {}, picked = [];
  try {
    if (isJson) body = (await req.json()) || {};
    else { const fd = await formOf(req); body = Object.fromEntries(fd.entries()); picked = fd.getAll("c"); } // c: 체크한 항목(여러 개)
  } catch { body = {}; }
  const fail = (status, error) => (isJson ? json({ error }, status, PRIVATE)
    : html(msgPage(env, "요청을 처리하지 못했습니다", `<p>${esc(error)}</p><p><a href="${who === "me" ? "/saved" : `/manage/${esc(who)}/saved`}">내 서류함으로</a> · <a href="/">공고 검색으로</a></p>`), status, PRIVATE));
  if (await limited(env, req, "saved", 60, 10)) return fail(429, LIMIT_MSG);
  let sub = null;
  if (who === "me") {
    // 쿠키로 구독을 찾는 요청: 다른 사이트가 보낸 요청이 아님을 Origin 으로 확인한다 (Origin 이 없으면 받지 않는다)
    const o = req.headers.get("origin"), site = (env.SITE_URL || "").replace(/\/$/, "");
    if (!o || (o !== c.url.origin && o !== site)) return fail(403, "페이지를 새로고침한 뒤 다시 시도해 주세요.");
    sub = await subFromCookie(req, env);
    if (!sub) return fail(404, "이 브라우저에서 연 알림을 찾지 못했습니다. 받은 메일의 관리 주소를 한 번 연 뒤 다시 시도해 주세요.");
  } else {
    sub = await subById(env, who);
    if (!sub) return fail(404, "알림을 찾을 수 없습니다.");
  }
  // 한 구독으로 들어오는 쓰기도 따로 센다 (IP 를 바꿔 가며 보내는 요청 대비)
  if (await limited(env, req, "savedsub", 120, 10, `s:${sub.id}`)) return fail(429, LIMIT_MSG);
  const home = `/manage/${sub.id}/saved`;
  const done = (msg, extra = {}, no = "") => (isJson ? json({ ok: true, message: MSG[msg], ...extra }, 200, PRIVATE)
    : see(nextOk(body.next) || `${home}?msg=${msg}${no ? `#${anchorOf(no)}` : ""}`));
  const expired = "이용 기간이 끝나 서류함은 읽기만 됩니다. 관리 페이지에서 연장하면 다시 쓸 수 있습니다.";

  if (op === "bind") {
    // 쿠키를 바꾸는 요청: 이 사이트의 화면에서 누른 버튼만 받는다 (Origin 이 없거나 다른 출처면 받지 않는다)
    const o = req.headers.get("origin"), site = (env.SITE_URL || "").replace(/\/$/, "");
    if (!o || (o !== c.url.origin && o !== site)) return fail(403, "페이지를 새로고침한 뒤 다시 시도해 주세요.");
    if (isJson) return json({ ok: true, message: MSG.bound }, 200, { ...PRIVATE, "set-cookie": subCookie(sub.id) });
    // to=ledger|summary: 투찰 장부·AI 요약 화면의 버튼. 보던 화면(적던 공고)으로 돌려보낸다
    const bidNo = String(body.bid_no ?? "").trim(), led = `/manage/${sub.id}/ledger`;
    const sm = `/manage/${sub.id}/summary`;
    const res = see(body.to === "summary" ? (isSummaryNo(bidNo) ? `${sm}?bid=${encodeURIComponent(bidNo)}&r=bound` : sm) : body.to !== "ledger" ? `${home}?msg=bound` : isBidNo(bidNo) ? `${led}/edit?bid=${encodeURIComponent(bidNo)}&msg=bound` : `${led}?msg=bound`);
    res.headers.set("set-cookie", subCookie(sub.id));
    return res;
  }
  if (op === "cal-reset") {
    if (!isLive(sub)) return fail(403, expired);
    const token = randomId();
    await env.DB.prepare("UPDATE subs SET cal_token=? WHERE id=?").bind(token, sub.id).run();
    return isJson ? json({ ok: true, message: MSG.cal }, 200, PRIVATE) : see(`${home}?msg=cal#cal`);
  }
  const no = String(body.bid_no ?? "").trim();
  if (!isBidNo(no)) return fail(400, "공고번호를 확인해 주세요.");

  if (op === "unsave") {
    await env.DB.prepare("DELETE FROM saved_bids WHERE sub_id=? AND bid_no=?").bind(sub.id, no).run();
    return done("removed");
  }
  if (!isLive(sub)) return fail(403, expired);

  if (op === "save") {
    const b = await latestBid(env, no);
    if (!b || b.src === "bizinfo") return fail(404, "공고를 찾을 수 없습니다.");
    if (b.ntce_kind === "취소공고") return fail(400, "취소된 공고는 서류함에 담지 않습니다.");
    // 개수 제한과 넣기를 한 문장으로 (동시에 눌러도 200건을 넘지 않게). 이미 담긴 공고는 그대로 둔다
    // bss_for: 담을 때 이미 공개된 기초금액은 화면에 보이므로 '새로 공개'로 알리지 않는다 (뒤에 바뀌면 알린다)
    const r = await env.DB.prepare(`INSERT INTO saved_bids (sub_id, bid_no, status, memo, remind, created_at, bss_for)
      SELECT ?1, ?2, 'review', '', 0, ?3, ?4 WHERE (SELECT COUNT(*) FROM saved_bids WHERE sub_id=?1) < ${SAVED_MAX}
      ON CONFLICT(sub_id, bid_no) DO NOTHING`).bind(sub.id, b.no, new Date().toISOString(), b.bssamt > 0 ? String(b.bssamt) : "").run();
    if (!r.meta.changes && !(await env.DB.prepare("SELECT 1 FROM saved_bids WHERE sub_id=? AND bid_no=?").bind(sub.id, b.no).first()))
      return fail(409, `서류함에는 ${SAVED_MAX}건까지 담을 수 있습니다. 지난 공고를 빼고 다시 담아 주세요.`);
    // 달력 주소는 처음 담을 때 만들어 둔다 (이미 있으면 그대로)
    if (!sub.cal_token) await env.DB.prepare("UPDATE subs SET cal_token=? WHERE id=? AND cal_token IS NULL").bind(randomId(), sub.id).run();
    return done("saved", {}, b.no);
  }
  if (op === "status") {
    const hasStatus = body.status !== undefined && body.status !== "", hasMemo = body.memo !== undefined;
    if (hasStatus && !STATUS_KEYS.includes(String(body.status))) return fail(400, "상태 값을 확인해 주세요.");
    if (!hasStatus && !hasMemo) return fail(400, "바꿀 내용이 없습니다.");
    const r = await env.DB.prepare("UPDATE saved_bids SET status=COALESCE(?1, status), memo=COALESCE(?2, memo) WHERE sub_id=?3 AND bid_no=?4")
      .bind(hasStatus ? String(body.status) : null, hasMemo ? cleanMemo(body.memo) : null, sub.id, no).run();
    if (!r.meta.changes) return fail(404, "서류함에 없는 공고입니다.");
    return done("updated", {}, no);
  }
  if (op === "checks") {
    // [출시 7] 체크한 항목 전체를 받아 통째로 바꾼다. 알려진 항목 키만 남긴다 (checklist.cleanChecks)
    const list = cleanChecks(isJson ? body.checks : picked);
    const r = await env.DB.prepare("UPDATE saved_bids SET checks=? WHERE sub_id=? AND bid_no=?").bind(JSON.stringify(list), sub.id, no).run();
    if (!r.meta.changes) return fail(404, "서류함에 없는 공고입니다.");
    return done("checked", { checks: list }, no);
  }
  return fail(404, "잘못된 요청");
}

// ---------------------------------------------------------------- 달력 파일
const icsRes = (body, file, cache) => text(body, 200, "text/calendar", { "content-disposition": `attachment; filename="${file}"`, "cache-control": cache, "x-robots-tag": "noindex" });
const hostOf = (env) => { try { return new URL(env.ORIGIN || env.SITE_URL).hostname; } catch { return "bid-alert"; } };
const originOfEnv = (env) => (env.ORIGIN || env.SITE_URL || "").replace(/\/$/, "");

async function bidIcs(env, idRaw) {
  let id = "";
  try { id = decodeURIComponent(idRaw); } catch {}
  const nf = () => text("일정을 찾을 수 없습니다.", 404, "text/plain", { "cache-control": "no-store", "x-robots-tag": "noindex" });
  if (!id || id.length > 200) return nf();
  // 정정된 공고는 최신 차수의 일정을 준다
  const b = await env.DB.prepare("SELECT * FROM bids WHERE no = (SELECT no FROM bids WHERE id=?1) ORDER BY ord DESC LIMIT 1").bind(id).first();
  if (!b || b.src === "bizinfo") return nf();
  const events = eventsOfBid(b, { origin: originOfEnv(env), cancelled: b.ntce_kind === "취소공고" });
  if (!events.length) return nf();
  const file = `bid-${String(b.no).replace(/[^A-Za-z0-9_-]/g, "") || "schedule"}.ics`;
  return icsRes(icsOf(events, { name: `입찰 일정 · ${String(b.name).slice(0, 40)}`, host: hostOf(env) }), file, "public, max-age=3600");
}

async function calIcs(env, token) {
  const sub = isId(token) ? await env.DB.prepare("SELECT id, confirmed, paid_until FROM subs WHERE cal_token=? AND confirmed=1").bind(token).first() : null;
  if (!sub) return text("달력 주소가 올바르지 않습니다.", 404, "text/plain", { ...PRIVATE, "x-robots-tag": "noindex" });
  // 이용 기간이 끝나면 갱신을 멈춘다 (달력 앱은 마지막으로 받은 일정을 그대로 둔다)
  if (!isLive(sub)) return text("이용 기간이 끝나 달력 갱신이 멈췄습니다. 관리 페이지에서 연장하면 같은 주소로 다시 갱신됩니다.", 403, "text/plain", { ...PRIVATE, "x-robots-tag": "noindex" });
  const rows = await savedRows(env, sub.id), origin = originOfEnv(env), events = [];
  for (const r of rows) {
    if (!r.id || r.status === "drop") continue;
    events.push(...eventsOfBid(r, { origin, only: r.status === "done" ? ["open"] : ["reg", "close", "open"], cancelled: r.ntce_kind === "취소공고" }));
  }
  return icsRes(icsOf(events, { name: "입찰알리미 서류함", host: hostOf(env) }), "bid-alert.ics", PRIVATE["cache-control"]);
}

// ---------------------------------------------------------------- 경로
export async function handle(req, env, c) {
  const { p, m } = c;
  if (m === "GET") {
    if (p.startsWith("/bid/") && p.endsWith(".ics")) return bidIcs(env, p.slice(5, -4));
    let mm = /^\/cal\/([0-9a-f]{32})\.ics$/.exec(p);
    if (mm) return calIcs(env, mm[1]);
    if (p.startsWith("/cal/")) return text("달력 주소가 올바르지 않습니다.", 404, "text/plain", { ...SEC, ...PRIVATE });
    mm = /^\/manage\/([^/]+)\/saved$/.exec(p);
    if (mm) return savedView(req, env, c, mm[1]);
    mm = /^\/save\/([^/]+)\/([^/]+)$/.exec(p);
    if (mm) return saveConfirm(req, env, mm[1], mm[2]);
    if (p === "/saved") {
      const sub = await subFromCookie(req, env);
      if (sub) return see(`/manage/${sub.id}/saved`);
      return html(msgPage(env, "서류함을 열 수 없습니다", `<p>이 브라우저에서 연 알림을 찾지 못했습니다. 받은 메일의 관리 주소(조건 변경 · 연장 · 수신 중단)를 한 번 열면 그 뒤로는 바로 열립니다.</p><p><a href="/recover">관리 주소 다시 받기</a> · <a href="/alerts">알림 신청</a></p>`), 404, PRIVATE);
    }
    return null;
  }
  if (m === "POST") {
    const mm = /^\/api\/sub\/([0-9a-f]{32}|me)\/(save|unsave|status|checks|cal-reset|bind)$/.exec(p);
    if (mm) return act(req, env, c, mm[1], mm[2]);
  }
  return null;
}
