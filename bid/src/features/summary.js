// [AI 공고 요약] 화면과 요청. 로그인 없이 관리 주소로 쓴다 (서류함·투찰 장부와 같은 방식).
//   GET  /summary[?bid=<공고번호>]              쿠키의 관리 주소로 요약 화면을 찾아 보낸다 (공고 화면의 버튼과 바로 알림이 여는 주소)
//   GET  /manage/<id>/summary?bid=<공고번호>    요청할 수 있음 / 기다리는 중 / 완성 / 글자를 읽지 못함 / 실패. noindex, 캐시 금지
//   GET  /manage/<id>/summary                  내가 요청한 요약 목록
//   POST /api/sub/<id>/summary { bid_no }      요청 (같은 요약을 기다리는 사람으로 올리는 것도 같다)
// 요약은 이용 기간(체험 포함)에만 보고 요청할 수 있다. 공개되는 공고 화면에는 버튼 하나만 나온다 (사람마다 다른 내용은 여기에만).
// AI·첨부에서 온 글은 모두 esc() 를 거친다. 저장할 때 이미 모양과 길이를 다시 검사했다 (src/summaries.js).
import { esc, dday, kstNowStr, isPractice, latestOf } from "../util.js";
import { PRIVATE, json, html, limited } from "../http.js";
import { layout } from "../layout.js";
import { hasOf } from "../has.js";
import { aiOverBudget, summaryLimits } from "../admin-settings.js";
import { isAllowedAttachUrl, SOURCE_HOSTS } from "../collect/urls.js";
import { gateStmts, gateOf, SUMMARY_WAIT_H } from "../summary-gate.js";
import { BID_RE } from "../jobs.js";
import { SECTIONS, WHY, MAX_TRIES, START_X, parseData, requestSummary, usageStmt } from "../summaries.js";
import { flags, formOf, see, subFromCookie, subBinding, maskEmail } from "./common.js";
import { isLive, subById } from "./saved.js";
import { pushOn, hasDevice } from "./push.js";

const CSS = `
.sm-list{list-style:none;margin:0;padding:0}
.sm-list>li{padding:14px 0;border-bottom:1px solid var(--rule)}.sm-list>li:first-child{padding-top:0}.sm-list>li:last-child{border-bottom:0;padding-bottom:0}
.sm-t{margin:0 0 6px;font-weight:600}
.sm-q{margin:0;padding:6px 0 6px 14px;border-left:3px solid var(--rule-2);color:var(--ink-2);font-size:16px}
.sm-q footer{margin:4px 0 0;padding:0;border:0;background:none;font-size:14px;color:var(--ink-3)}
.sm-files li{margin:6px 0}
.disclaimer{font-size:14px;color:var(--ink-3);margin:12px 0 0}`;
const page = (env, title, body) => layout(env, { title: `${title} | 입찰알리미`, body, noindex: true, ads: false, extraCss: CSS });
const msgPage = (env, title, inner) => page(env, title, `<section class="card msg"><h1>${esc(title)}</h1>${inner}</section>`);

export const LABEL = "AI가 만든 요약입니다. 틀릴 수 있으니 투찰 전에 공고문 원문을 확인하세요.";
const LIMIT_MSG = "요청이 너무 많습니다. 10분 뒤 다시 시도해 주세요.";
const OFF_MSG = "지금은 AI 공고 요약을 제공하지 않습니다.";
// 공고번호. 다른 기관 공고는 lh:123 처럼 ':' 가 든다
export const isNo = (s) => /^[A-Za-z0-9가-힣_.:-]{1,60}$/.test(s || "");
const parse = (s, d) => { try { return JSON.parse(s) ?? d; } catch { return d; } };
const when = (iso) => (Number.isFinite(Date.parse(iso || "")) ? kstNowStr(new Date(iso)).slice(0, 16) : "");
const hrefOf = (id, no) => `/manage/${esc(id)}/summary?bid=${encodeURIComponent(no)}`;
const bidHref = (id) => `/bid/${encodeURIComponent(id)}`;

// ---------------------------------------------------------------- 판단
/** 이 공고로는 요약을 만들 수 없는 이유 ("" = 만들 수 있음). links: 허용된 주소의 첨부 */
export function whyNot(b, links, now = new Date()) {
  if (b.ntce_kind === "취소공고") return "취소된 공고라 요약을 만들지 않습니다.";
  if (isPractice(b)) return "연습용 공고(가상입찰)라 요약을 만들지 않습니다.";
  if (b.src === "bizinfo") return "지원사업 공고는 요약을 만들지 않습니다.";
  if (b.clse_dt && b.clse_dt < kstNowStr(now)) return "입찰이 마감된 공고라 새 요약을 만들지 않습니다.";
  if (!BID_RE.test(b.id)) return "이 공고는 요약을 만들 수 없습니다. 원문 공고 화면을 확인해 주세요.";
  if (!links.length) return "첨부 파일이 없는 공고라 요약할 글이 없습니다. 원문 공고 화면을 확인해 주세요.";
  return "";
}
const CLOSED_MSG = "지금은 새 요약 요청을 받지 않습니다.";
/** 이 구독의 이용 횟수를 다 썼을 때의 말 ("" = 남아 있음) */
function limitWhy(v) {
  if (v.used < v.max) return "";
  if (v.paid) return v.max === 0 ? CLOSED_MSG : `이번 달에 만들 수 있는 새 요약 ${v.max}번을 다 쓰셨습니다. 다음 달 1일에 다시 채워집니다.`;
  if (v.lim.monthly === 0) return CLOSED_MSG;
  return `${v.max === 0 ? "무료 체험 중에는 새 요약을 요청할 수 없습니다." : `무료 체험 중에 만들 수 있는 새 요약 ${v.max}번을 다 쓰셨습니다.`} 이용권을 결제하시면 한 달에 ${v.lim.monthly}번까지 만들 수 있습니다.`;
}
/** 실패한 요청까지 합해 너무 많이 시작했을 때의 말 */
const startsWhy = (v) => `이번 달에 요약 만들기를 시작할 수 있는 횟수(실패한 요청 포함) ${START_X * v.max}번을 다 쓰셨습니다. 다음 달 1일에 다시 채워집니다.`;
// 받지 못한 파일이 있는 채로 완성된 이 차수의 요약: 다시 요청할 수 있다
const isPartial = (r, b) => r?.status === "done" && r.data_id === b.id && !!r.missed;
/** 지금 새로 요청할 수 없는 이유 ("" = 요청할 수 있음). v = load() 의 결과. counts=false 면 횟수는 보지 않는다 */
function blockOf(v, now = new Date(), counts = true) {
  const bad = whyNot(v.bid, v.links, now);
  if (bad) return bad;
  if (!v.gate.ready) return "지금은 새 요약을 만들 수 없습니다. 준비되면 이 화면에서 바로 요청할 수 있습니다.";
  if (v.over) return "이번 달에 쓸 수 있는 AI 비용을 다 써서 새 요약을 받지 않습니다. 다음 달에 다시 요청해 주세요.";
  if (v.lim.daily === 0) return CLOSED_MSG;
  if (!counts) return "";
  const lim = limitWhy(v);
  if (lim) return lim;
  if (v.starts >= START_X * v.max) return startsWhy(v);
  if (v.today >= v.lim.daily) return "오늘 서비스 전체에서 만들 수 있는 요약이 다 찼습니다. 내일 다시 요청해 주세요.";
  const r = v.row, partial = isPartial(r, v.bid);
  if ((partial || (r?.status === "failed" && r.bid_id === v.bid.id)) && r.tries >= MAX_TRIES && now.getTime() - Date.parse(r.requested_at) < 864e5) return `${partial ? "파일을 여러 번 받지 못한" : "여러 번 만들지 못한"} 공고입니다. 하루 뒤에 다시 요청해 주세요.`;
  return "";
}

/** 화면에 필요한 것을 읽는다 (D1: 묶음 1번 + 기능 스위치 1번 + 한도 1번 + 예산 확인 2번). 공고가 없으면 bid 가 null */
async function load(env, sub, no, now = new Date()) {
  const D = env.DB;
  const [f, lim, over, res] = await Promise.all([flags(env), summaryLimits(env), aiOverBudget(env, now), D.batch([
    D.prepare("SELECT id,no,ord,kind,name,org,dminstt,ntce_kind,clse_dt,src,url,attach FROM bids WHERE no=? ORDER BY ord DESC LIMIT 1").bind(no),
    D.prepare("SELECT * FROM bid_summaries WHERE bid_no=?").bind(no),
    usageStmt(D, sub.id, now),
    D.prepare("SELECT r.at FROM summary_reqs r JOIN bid_summaries s ON s.bid_id = r.bid_id WHERE r.sub_id=?1 AND s.bid_no=?2").bind(sub.id, no),
    ...gateStmts(D),
  ])]);
  const bid = res[0].results?.[0] || null, u = res[2].results?.[0] || {}, paid = !!u.paid;
  const list = bid ? parse(bid.attach, []) : [], g2b = !bid?.src || bid.src === "g2b";
  return {
    bid, row: res[1].results?.[0] || null, mine: res[3].results?.[0]?.at || "", gate: gateOf(env, res.slice(4).map((r) => r.results || []), now), lim, over, paid,
    used: Number(u.used) || 0, starts: Number(u.starts) || 0, max: paid ? lim.monthly : lim.trial, today: Number(u.today) || 0,
    // 원문 주소: 나라장터 공고는 그대로, 다른 기관 공고는 허용한 주소만 (공고 화면과 같은 기준)
    orig: !bid ? null : g2b ? { label: "나라장터 원문 공고", url: /^https?:\/\//i.test(bid.url || "") ? bid.url : "" } : { label: "기관 원문", url: isAllowedAttachUrl(bid.url, [...f.hosts, ...(SOURCE_HOSTS[bid.src] || [])]) ? bid.url : "" },
    links: (Array.isArray(list) ? list : []).filter((a) => a && isAllowedAttachUrl(a.u, f.hosts)).slice(0, 30),
  };
}

// ---------------------------------------------------------------- 화면 조각
const MSG = {
  started: "요약을 요청했습니다.", joined: "이미 만들고 있는 요약입니다. 다 되면 이 화면에서 보실 수 있고, 이용 횟수에는 세지 않습니다.",
  done: "이미 만들어 둔 요약입니다. 이용 횟수에 세지 않았습니다.", bound: "이제 이 브라우저의 공고 화면 버튼과 바로 알림은 이 알림의 화면으로 열립니다.",
};
/** 누구의 이용 횟수로 요청하는지 가린 이메일로 밝히고, 이 브라우저가 다른 알림에 묶여 있으면 바꾸는 버튼을 보인다 (투찰 장부와 같은 방식) */
function ownerHtml(sub, boundOther, no) {
  const who = esc(maskEmail(sub.email));
  return `<p class="muted" id="summary-who"><b>${who}</b> 알림의 화면입니다. 요청하면 이 알림의 이용 횟수로 셉니다.</p>
    ${boundOther ? `<div class="notice warnbox" id="bound-other"><p style="margin:0 0 8px">이 브라우저의 공고 화면 [AI 요약 보기·요청] 버튼은 지금 <b>다른 알림(${esc(boundOther)})</b>에 연결되어 있습니다. 링크를 여는 것만으로는 연결을 바꾸지 않습니다.</p>
      <form method="post" action="/api/sub/${esc(sub.id)}/bind" style="margin:0"><input type="hidden" name="to" value="summary"><input type="hidden" name="bid_no" value="${esc(no)}"><button class="btn ghost sm" id="bind-btn">이 브라우저에서 이 알림 쓰기</button></form></div>` : ""}`;
}
const form = (sub, no, text, cls = "navy") => `<form method="post" action="/api/sub/${esc(sub.id)}/summary" style="margin:12px 0 0"><input type="hidden" name="bid_no" value="${esc(no)}"><button class="btn ${cls}" id="summary-req">${esc(text)}</button></form>`;
const usageHtml = (v) => `<p class="muted" id="summary-usage">이번 달에 새로 만든 요약 <b>${v.used}번</b> / ${v.max}번${v.paid ? "" : " (무료 체험 중)"}. 이미 만들어져 있거나 만들고 있는 요약, 실패한 요청은 세지 않습니다.${v.max > 0 ? ` 실패한 요청까지 합하면 한 달에 ${START_X * v.max}번까지 시작할 수 있습니다.` : ""}</p>`;
const HOW = `<p>공고에 붙은 첨부 파일(공고문·제안요청서·과업지시서 등)을 AI가 읽고 참가 자격, 낼 서류, 일정, 금액, 평가 방법, 할 일, 주의할 조건으로 나누어 정리합니다. <b>항목마다 원문 문장을 같이 보여 드립니다.</b></p>`;
const SENT = `<p class="disclaimer">공고에 공개된 첨부 파일의 글만 AI 제공사(Anthropic)에 보냅니다. 이메일·알림 조건 같은 이용자 정보는 보내지 않습니다. 요약은 같은 공고를 보는 이용자가 함께 봅니다.</p>`;
/** 요청 버튼, 또는 요청할 수 없는 이유 */
function askHtml(sub, v, text, now) {
  const why = blockOf(v, now), pay = why && why === limitWhy(v) && !v.paid && v.lim.monthly > 0 ? ` <a href="/manage/${esc(sub.id)}#pay-card">이용권 보기</a>` : "";
  return why ? `<p class="notice" id="summary-block">${esc(why)}${pay}</p>` : `${form(sub, v.bid.no, text)}${usageHtml(v)}${SENT}`;
}
function originalHtml(v) {
  const links = [v.orig?.url ? `<a href="${esc(v.orig.url)}" target="_blank" rel="noopener nofollow">${esc(v.orig.label)}<span class="sr"> (새 창)</span></a>` : "", `<a href="${bidHref(v.bid.id)}">공고 상세</a>`].filter(Boolean).join(" · ");
  return `<p style="margin:0">원문: ${links}</p>${v.links.length ? `<ul class="sm-files" id="summary-attach">${v.links.map((a) => `<li><a href="${esc(a.u)}" target="_blank" rel="noopener nofollow">${esc(a.n || "첨부 파일")}<span class="sr"> (새 창)</span></a></li>`).join("")}</ul>` : ""}`;
}
function filesHtml(row) {
  const list = parse(row.files, []);
  if (!Array.isArray(list) || !list.length) return "";
  return `<section class="card" id="summary-files"><h2>AI가 읽은 파일</h2><ul class="sm-files">${list.map((f) => `<li><b>${f?.used ? "읽음" : "읽지 않음"}</b> ${esc(f?.n)}${f?.why ? ` <span class="muted">· ${esc(f.why)}</span>` : ""}</li>`).join("")}</ul></section>`;
}
/** 요약에 들어가지 않은 것을 맨 위에서 알린다: 받지 못한 파일(redo = 다시 요청하기), 읽지 않은 파일의 이름 */
function gapsHtml(row, redo) {
  const files = parse(row.files, []), left = (Array.isArray(files) ? files : []).filter((f) => f && !f.used && f.n).map((f) => String(f.n));
  return `${row.missed ? `<div class="notice warnbox" id="summary-missed"><b>내려받지 못한 파일이 있어 빠진 내용이 있습니다.</b>${redo.includes("<form") ? " 다시 요청하면 파일을 다시 받아 새로 만듭니다." : ""}${redo}</div>` : ""}
      ${left.length ? `<p class="notice warnbox" id="summary-unread"><b>읽지 않은 파일이 있습니다: ${esc(left.slice(0, 5).join(", "))}${left.length > 5 ? ` 외 ${left.length - 5}개` : ""}.</b> 이 요약에는 그 파일의 내용이 없습니다. 이유는 아래 'AI가 읽은 파일'에 있습니다.</p>` : ""}`;
}
/** 완성된 요약 본문. row 에 남아 있는 요약(data)을 그린다 */
function dataHtml(row, v, redo = "") {
  const d = parseData(row.data);
  if (!d) return "";
  const part = (s) => {
    const items = (Array.isArray(s?.items) ? s.items : []).filter((i) => i?.t && i?.q);
    return Object.hasOwn(SECTIONS, s?.key) && items.length ? `<section class="card" data-sec="${s.key}"><h2>${SECTIONS[s.key]}</h2><ul class="sm-list">${items.map((i) => `<li><p class="sm-t">${esc(i.t)}</p>
      <blockquote class="sm-q"><span class="sr">원문 문장: </span>“${esc(i.q)}”${i.f ? `<footer>파일: ${esc(i.f)}</footer>` : ""}</blockquote></li>`).join("")}</ul></section>` : "";
  };
  const check = (Array.isArray(d.check) ? d.check : []).filter((x) => typeof x === "string" && x);
  const parts = d.sections.map((s) => [s?.key, part(s)]).filter(([, h]) => h), empty = Object.keys(SECTIONS).filter((k) => !parts.some(([p]) => p === k));
  return `<section class="card" id="summary-label"><div class="notice warnbox" role="note"><b>${esc(LABEL)}</b></div>
      ${row.engine === "mock" ? `<p class="notice err">시험용 가짜 결과입니다. 실제 공고 내용이 아닙니다.</p>` : ""}
      ${gapsHtml(row, redo)}
      ${originalHtml(v)}
      ${row.truncated ? `<p class="notice" id="summary-cut">첨부 글이 길어 일부만 읽고 만든 요약입니다. 빠진 내용이 있을 수 있습니다. 아래 'AI가 읽은 파일'에서 무엇을 읽었는지 확인하세요.</p>` : ""}
      ${d.overview ? `<h2 style="margin-top:20px">한눈에 보기</h2><p id="summary-overview">${esc(d.overview)}</p>` : ""}
      <p class="muted">항목마다 아래에 붙은 따옴표 안의 글이 첨부 파일에 적힌 원문 문장입니다. ${d.overview || check.length ? `<span id="summary-nosrc">${[d.overview ? "'한눈에 보기'" : "", check.length ? "'공고문에서 직접 확인할 것'" : ""].filter(Boolean).join("와 ")}${check.length ? "은" : "는"} AI가 쓴 글이라 원문 문장이 붙어 있지 않습니다.</span> ` : ""}만든 때 ${esc(when(row.data_at))}${row.model ? ` · 모델 ${esc(row.model)}` : ""}</p></section>
    ${parts.map(([, h]) => h).join("")}
    ${empty.length ? `<section class="card" id="summary-empty"><h2>첨부 글에서 찾지 못한 항목</h2><p style="margin:0"><b>${empty.map((k) => SECTIONS[k]).join(", ")}</b>: 첨부 글에서 찾지 못했습니다. 공고문에서 확인하세요.</p></section>` : ""}
    ${check.length ? `<section class="card" id="summary-check"><h2>공고문에서 직접 확인할 것</h2><ul>${check.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></section>` : ""}
    ${filesHtml(row)}`;
}

/** 요약 화면 하나 → { body, refresh }. v = load() 의 결과 */
export function summaryPage(env, sub, v, { msg = "", boundOther = "", now = new Date() } = {}) {
  const b = v.bid, id = esc(sub.id), row = v.row, has = !!(row && parseData(row.data)), current = !!row && row.bid_id === b.id, state = row ? row.status : "";
  const stale = has && row.data_id !== b.id, canceled = b.ntce_kind === "취소공고", push = pushOn(env);
  // 내가 기다리던 요청이 정정·취소로 끝났을 때 (요약 줄은 앞 차수의 것이라 아래의 '실패' 화면에 걸리지 않는다)
  const ended = state === "failed" && !current && row.error === WHY.moved && v.mine ? `<p class="notice" id="summary-moved">${esc(WHY.moved)} 이용 횟수에는 세지 않았습니다.</p>` : "";
  let main = "", refresh = 0;
  if (state === "queued") {
    const min = Math.max(0, (now.getTime() - Date.parse(row.requested_at)) / 60e3);
    // 오래 기다릴수록 뜸하게. 앞서 만든 요약을 읽고 있는 동안에는 스스로 다시 열지 않는다 (읽던 자리를 잃는다)
    refresh = has ? 0 : min < 60 ? 60 : 600;
    const again = current ? "" : blockOf(v, now, false), next = current ? "" : `<div class="notice warnbox" id="summary-moving"><b>기다리는 동안 공고가 ${canceled ? "취소" : "정정"}되었습니다.</b> 앞 공고의 요청은 곧 끝내고 이용 횟수를 돌려 드립니다.${again ? ` ${esc(again)}` : form(sub, b.no, "정정된 공고로 다시 요청하기")}</div>`;
    main = `<section class="card" id="summary-wait"><h2>요약을 만들고 있습니다</h2>
      ${next}
      <p>${v.mine ? `${esc(when(v.mine))}에 요청하셨습니다` : `${esc(when(row.requested_at))}에 다른 분이 요청했습니다`}. 첨부 파일을 받아 글을 뽑은 뒤 정리하므로 보통 몇 분이 걸립니다.</p>
      <p>요약은 따로 돌아가는 프로그램이 순서대로 만듭니다. ${v.gate.away ? "<b>지금은 그 프로그램이 꺼져 있는 것 같습니다.</b> 다시 켜지면 이어서 만들므로 몇 시간 이상 걸릴 수 있습니다." : "프로그램이 꺼져 있는 시간에는 더 오래 걸릴 수 있습니다."} ${SUMMARY_WAIT_H}시간 안에 만들지 못하면 요청을 끝내고 이용 횟수를 돌려 드립니다.</p>
      <p>${refresh ? "이 화면은 스스로 다시 열립니다. 닫았다가 나중에 다시 여셔도 됩니다." : "다 됐는지는 이 화면을 다시 열면 볼 수 있습니다."} <a href="${hrefOf(sub.id, b.no)}">지금 다시 확인</a></p>
      ${!v.mine && current ? form(sub, b.no, v.device ? "다 되면 바로 알림 받기" : "내 요약 목록에 넣기", "ghost") : ""}
      ${push ? `<p class="muted">${v.device ? `요청하신 요약이 다 되면 <a href="/manage/${id}#push-card">바로 알림</a>을 켜 두신 기기로 알려 드립니다.` : `<a href="/manage/${id}#push-card">휴대폰·PC 바로 알림</a>을 켜시면 요청하신 요약이 다 됐을 때 알려 드립니다. 지금은 켜 둔 기기가 없습니다.`} 밤 9시부터 아침 7시 사이에 끝나면 알림은 보내지 않습니다.</p>` : ""}</section>`;
  } else if (state === "no_text" && current) {
    main = `<section class="card" id="summary-notext"><h2>원문에서 글자를 읽지 못했습니다</h2>
      <p>첨부 파일이 스캔한 그림이거나, 암호가 걸려 있거나, 읽을 수 없는 형식인 것 같습니다. 이용 횟수에는 세지 않았습니다. 아래 첨부 파일을 직접 열어 확인해 주세요. 공고가 정정되면 다시 요청할 수 있습니다.</p>
      ${has ? "" : originalHtml(v)}</section>${has ? "" : filesHtml(row)}`;
  } else if (state === "failed" && current) {
    const why = Object.values(WHY).includes(row.error) ? row.error : "이번에는 요약을 만들지 못했습니다.";
    main = `<section class="card" id="summary-failed"><h2>요약을 만들지 못했습니다</h2><p>${esc(why)} 이용 횟수에는 세지 않았습니다.</p>${askHtml(sub, v, "다시 요청하기", now)}${has ? "" : originalHtml(v)}</section>`;
  } else if (!has) {
    main = `<section class="card" id="summary-ask"><h2>아직 요약이 없는 공고입니다</h2>${ended}${HOW}${askHtml(sub, v, "AI 요약 요청하기", now)}${originalHtml(v)}</section>`;
  }
  // 정정: 새 차수로 다시 요청할 수 있게 한다 (이미 다시 만드는 중이거나 실패한 상태면 위의 안내로 충분하다)
  const corrected = stale ? `<section class="card" id="summary-stale"><div class="notice warnbox"><b>이 요약을 만든 뒤 공고가 ${canceled ? "취소" : "정정"}되었습니다.</b> 아래 내용은 ${canceled ? "취소" : "정정"} 전 공고(${esc(row.data_id)}) 기준입니다. <a href="${bidHref(b.id)}">${canceled ? "취소 공고" : "정정된 공고"} 보기</a></div>${main ? "" : ended}${main || canceled ? "" : askHtml(sub, v, "정정된 공고로 다시 요청하기", now)}</section>` : "";
  const dd = canceled ? "취소된 공고" : dday(b.clse_dt, now);
  const body = `
  <nav class="crumb" aria-label="현재 위치"><a href="/manage/${id}">내 입찰 알림</a> › <a href="/manage/${id}/summary">AI 공고 요약</a> › <span>${esc(b.name.slice(0, 30))}</span></nav>
  <section class="card"><div class="meta">AI 공고 요약 · ${esc(b.kind)} · ${esc(b.dminstt || b.org)} · 공고번호 ${esc(b.no)}</div>
    <h1>${esc(b.name)}</h1>
    <p>${dd ? `<b>${esc(dd)}</b> ` : ""}${b.clse_dt ? `<span class="muted">입찰마감 ${esc(b.clse_dt.slice(0, 16))}</span>` : ""}</p>
    ${Object.hasOwn(MSG, msg) ? `<p class="notice ok" role="status">${esc(MSG[msg])}</p>` : ""}
    ${ownerHtml(sub, boundOther, b.no)}</section>
  ${main}${corrected}${has ? dataHtml(row, v, isPartial(row, b) ? askHtml(sub, v, "다시 요청하기", now) : "") : ""}`;
  return { body: page(env, `AI 공고 요약 · ${b.name.slice(0, 40)}`, body), refresh };
}

const STATE = { queued: "만드는 중", done: "완성", no_text: "원문에서 글자를 읽지 못함", failed: "만들지 못함" };
function listPage(env, sub, rows, u, lim, boundOther) {
  const id = esc(sub.id), paid = !!u.paid, max = paid ? lim.monthly : lim.trial;
  return page(env, "AI 공고 요약", `
  <nav class="crumb" aria-label="현재 위치"><a href="/manage/${id}">내 입찰 알림</a> › <span>AI 공고 요약</span></nav>
  <section class="card"><h1>AI 공고 요약</h1>${HOW}
    <p>공고 화면의 [AI 요약 보기·요청] 버튼이나 <a href="/manage/${id}/saved">내 서류함</a>에서 요청할 수 있습니다.</p>
    ${usageHtml({ used: Number(u.used) || 0, max, paid })}${ownerHtml(sub, boundOther, "")}</section>
  <section class="card"><h2>요청한 요약 <span class="muted">${rows.length}건</span></h2>
    ${rows.length ? `<ul class="sm-list">${rows.map((r) => `<li><a class="sm-t" href="${hrefOf(sub.id, r.bid_no)}">${esc(r.name || `공고번호 ${r.bid_no}`)}</a><div class="muted">${esc(STATE[r.status] || "")}${r.clse_dt ? ` · 입찰마감 ${esc(r.clse_dt.slice(0, 16))}` : ""} · 요청 ${esc(when(r.at))}</div></li>`).join("")}</ul>`
      : `<p class="muted" style="margin:0">아직 요청한 요약이 없습니다. <a href="/">공고 검색으로</a></p>`}</section>`);
}

// ---------------------------------------------------------------- 다른 화면이 쓰는 부품
/** 공고 화면(공개, 보관되는 화면)의 버튼. 사람마다 다른 것은 넣지 않는다 */
export const summaryButton = (no) => `<a class="btn ghost" href="/summary?bid=${encodeURIComponent(no)}" rel="nofollow" id="summary-btn">AI 요약 보기·요청</a>`;
/** 이 공고의 버튼을 보일지: 새로 요청할 수 있거나, 이미 만들어 둔 요약이 있을 때. 기능이 꺼져 있으면 부르지 않는다 (D1: 요청할 수 없는 공고일 때만 1번) */
export async function summaryLink(env, b, links, open) {
  if (!isNo(b.no)) return "";
  if (open && hasOf(env).summary && !whyNot(b, links)) return summaryButton(b.no);
  try { return (await env.DB.prepare("SELECT 1 FROM bid_summaries WHERE bid_no=? AND data IS NOT NULL").bind(b.no).first()) ? summaryButton(b.no) : ""; } catch { return ""; }
}
/** 서류함용: 담아 둔 공고들의 요약 상태 → Map(공고번호 → { status, bid_id, data_id }) 또는 null(기능 꺼짐). D1 한 번 */
export async function summaryStates(env, subId) {
  try {
    const [s, r] = await env.DB.batch([
      env.DB.prepare("SELECT v FROM settings WHERE k='feat_summary'"),
      env.DB.prepare("SELECT bid_no, bid_id, status, data_id FROM bid_summaries WHERE bid_no IN (SELECT bid_no FROM saved_bids WHERE sub_id=?)").bind(subId),
    ]);
    return s.results?.[0]?.v === "1" ? new Map((r.results || []).map((x) => [x.bid_no, x])) : null;
  } catch { return null; }
}
/** 서류함 한 줄: 요약 상태와 링크. r = 서류함의 행(id 는 최신 차수), st = summaryStates() */
export function summaryLine(env, subId, r, st, now = new Date()) {
  if (!st) return "";
  const x = st.get(r.bid_no), a = (t) => `<p class="sv-sum" style="margin:8px 0 0"><a href="${hrefOf(subId, r.bid_no)}">${t}</a></p>`;
  if (x?.status === "queued") return a("AI 요약 만드는 중");
  if (x?.data_id) return a(x.data_id === r.id ? "AI 요약 보기" : `AI 요약 보기 (${r.ntce_kind === "취소공고" ? "취소" : "정정"} 전 공고 기준)`);
  if (x?.status === "no_text" && x.bid_id === r.id) return a("AI 요약: 원문에서 글자를 읽지 못함");
  const list = parse(r.attach, []);
  if (!hasOf(env).summary || whyNot(r, (Array.isArray(list) ? list : []).filter((l) => l?.u), now)) return "";
  return a(x?.status === "failed" && x.bid_id === r.id ? "AI 요약을 만들지 못했습니다. 다시 요청하기" : "AI 요약 요청하기");
}
export async function purgeSummaryReqs(env, subId) {
  try { await env.DB.prepare("DELETE FROM summary_reqs WHERE sub_id=?").bind(subId).run(); } catch {}
}

// ---------------------------------------------------------------- 경로
const withCookie = (bind, extra = {}) => ({ ...PRIVATE, ...extra, ...(bind.cookie ? { "set-cookie": bind.cookie } : {}) });
const notFound = (env) => html(msgPage(env, "알림을 찾을 수 없습니다", `<p>수신을 중단했거나 이메일 확인 전이거나 주소가 잘못되었습니다. <a href="/alerts">새로 신청하기</a></p><p>관리 주소를 잃어버렸다면 <a href="/recover">관리 주소 다시 받기</a>에서 이메일로 다시 받을 수 있습니다.</p>`), 404, PRIVATE);
const isOn = async (env) => { try { return (await env.DB.prepare("SELECT v FROM settings WHERE k='feat_summary'").first())?.v === "1"; } catch { return false; } };

async function view(req, env, c, id) {
  const sub = await subById(env, id);
  if (!sub) return notFound(env);
  const bind = await subBinding(req, env, sub.id), home = `<a href="/manage/${esc(sub.id)}">내 입찰 알림</a>`;
  if (!(await isOn(env))) return html(msgPage(env, "지금은 쓸 수 없는 기능입니다", `<p>${OFF_MSG}</p><p>${home}</p>`), 404, withCookie(bind));
  if (!isLive(sub)) return html(msgPage(env, "이용 기간이 끝났습니다", `<p id="summary-expired">AI 공고 요약은 이용 기간에만 보고 요청할 수 있습니다. <a href="/manage/${esc(sub.id)}#pay-card">연장하기</a></p><p>${home}</p>`), 200, withCookie(bind));
  const s = c.url.searchParams, no = String(s.get("bid") || "").trim(), now = new Date();
  if (!no) {
    const [l, u] = await env.DB.batch([
      env.DB.prepare(`SELECT r.bid_no, r.at, s.status, b.name, b.clse_dt FROM summary_reqs r LEFT JOIN bid_summaries s ON s.bid_no = r.bid_no LEFT JOIN bids b ON b.no = r.bid_no AND ${latestOf("b")}
        WHERE r.sub_id=? ORDER BY r.at DESC LIMIT 100`).bind(sub.id),
      usageStmt(env.DB, sub.id, now),
    ]);
    const seen = new Set(), rows = (l.results || []).filter((r) => !seen.has(r.bid_no) && seen.add(r.bid_no));
    return html(listPage(env, sub, rows, u.results?.[0] || {}, await summaryLimits(env), bind.other), 200, withCookie(bind));
  }
  const v = isNo(no) ? await load(env, sub, no, now) : { bid: null };
  if (!v.bid) return html(msgPage(env, "공고를 찾을 수 없습니다", `<p>공고번호가 잘못되었거나 보관 기간이 지나 지워진 공고입니다.</p><p>${home} · <a href="/">공고 검색으로</a></p>`), 404, withCookie(bind));
  if (v.row?.status === "queued") v.device = await hasDevice(env, sub.id);
  const r = summaryPage(env, sub, v, { msg: s.get("r") || "", boundOther: bind.other, now });
  // 기다리는 동안만 스스로 다시 연다 (주소에 붙은 결과 안내는 떼고). 스크립트 없이 머리글로 한다
  return html(r.body, 200, withCookie(bind, r.refresh ? { refresh: `${r.refresh}; url=/manage/${sub.id}/summary?bid=${encodeURIComponent(v.bid.no)}` } : {}));
}

async function act(req, env, id) {
  const isJson = (req.headers.get("content-type") || "").includes("application/json");
  let body = {};
  try { body = isJson ? (await req.json()) || {} : Object.fromEntries((await formOf(req)).entries()); } catch { body = {}; }
  const fail = (status, error) => (isJson ? json({ error }, status, PRIVATE)
    : html(msgPage(env, "요청을 처리하지 못했습니다", `<p>${esc(error)}</p><p><a href="/manage/${esc(id)}/summary">AI 공고 요약으로</a> · <a href="/">공고 검색으로</a></p>`), status, PRIVATE));
  if (await limited(env, req, "summary", 30, 10)) return fail(429, LIMIT_MSG);
  const sub = await subById(env, id);
  if (!sub) return fail(404, "알림을 찾을 수 없습니다.");
  // 한 구독으로 들어오는 요청도 따로 센다 (IP 를 바꿔 가며 보내는 요청 대비)
  if (await limited(env, req, "summarysub", 30, 10, `s:${sub.id}`)) return fail(429, LIMIT_MSG);
  const no = String(body.bid_no ?? "").trim();
  if (!isNo(no)) return fail(400, "공고번호를 확인해 주세요.");
  const home = `/manage/${sub.id}/summary?bid=${encodeURIComponent(no)}`;
  // 막힌 이유는 화면이 스스로 보여 준다: 폼으로 온 요청은 늘 요약 화면으로 돌려보낸다
  const back = (state, message = "") => (isJson ? json({ ok: Object.hasOwn(MSG, state), state, ...(message ? { message } : {}) }, 200, PRIVATE) : see(`${home}${Object.hasOwn(MSG, state) ? `&r=${state}` : ""}`));
  if (!(await isOn(env))) return isJson ? fail(404, OFF_MSG) : see(home);
  if (!isLive(sub)) return isJson ? fail(403, "이용 기간이 끝났습니다. 연장하면 다시 쓸 수 있습니다.") : see(home);
  const now = new Date(), v = await load(env, sub, no, now);
  if (!v.bid) return fail(404, "공고를 찾을 수 없습니다.");
  const r = v.row;
  if (r && r.status === "done" && r.data_id === v.bid.id && !r.missed) return back("done");
  if (r?.status === "no_text" && r.bid_id === v.bid.id) return back("no_text", "원문에서 글자를 읽지 못한 공고입니다.");
  // 만들고 있는 요약을 함께 기다리는 것은 언제나 된다. 앞 차수의 요청이 기다리고 있으면 이 차수로 바꿔 요청하는 것이라, 받을 수 있는 공고인지는 본다 (횟수는 앞 요청 몫을 빼고 트랜잭션에서 센다)
  const why = r?.status !== "queued" ? blockOf(v, now) : r.bid_id !== v.bid.id ? blockOf(v, now, false) : "";
  if (why) return back("blocked", why);
  const out = await requestSummary(env, sub, v.bid, v.lim, now, r);
  return back(out.state, MSG[out.state] || (out.state === "starts" ? startsWhy(v) : "지금은 새 요약을 요청할 수 없습니다."));
}

export async function handle(req, env, c) {
  const { p, m } = c;
  if (m === "GET") {
    if (p === "/summary") {
      const no = String(c.url.searchParams.get("bid") || "").trim(), sub = await subFromCookie(req, env);
      if (sub) return see(`/manage/${sub.id}/summary${isNo(no) ? `?bid=${encodeURIComponent(no)}` : ""}`);
      if (!(await isOn(env))) return html(msgPage(env, "지금은 쓸 수 없는 기능입니다", `<p>${OFF_MSG}</p><p><a href="/">공고 검색으로</a></p>`), 404, PRIVATE);
      return html(msgPage(env, "AI 공고 요약", `${HOW}
        <p>맞춤 알림을 받는 분(무료 체험 포함)만 볼 수 있습니다. 이미 받고 계시면 메일의 관리 주소(조건 변경 · 연장 · 수신 중단)를 한 번 여신 뒤 다시 눌러 주세요.</p>
        <p class="btns"><a class="btn" href="/alerts">무료로 시작하기</a> <a class="btn ghost" href="/recover">관리 주소 다시 받기</a></p>
        <p class="disclaimer">${esc(LABEL)}</p>`), 200, PRIVATE);
    }
    const mm = /^\/manage\/([^/]+)\/summary$/.exec(p);
    return mm ? view(req, env, c, mm[1]) : null;
  }
  if (m === "POST") {
    const mm = /^\/api\/sub\/([0-9a-f]{32})\/summary$/.exec(p);
    if (mm) return act(req, env, mm[1]);
  }
  return null;
}
