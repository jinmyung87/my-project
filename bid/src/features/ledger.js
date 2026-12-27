// [투찰 장부] 내가 투찰한 공고의 사정률·금액과 개찰 결과를 적어 두고 비교하는 화면. 서류함(saved.js)처럼 로그인 없이 관리 주소로 쓴다.
//   GET  /manage/<id>/ledger            장부 (성적 요약, 결과별로 걸러 보기). noindex, 캐시 금지
//   GET  /manage/<id>/ledger/edit?bid=  한 건 적기·고치기 (공고에 등록된 기초금액·범위·하한율·A값을 채워 둔다)
//   GET  /manage/<id>/ledger.csv        내려받기 (엑셀에서 바로 열리는 UTF-8 CSV)
//   GET  /ledger?bid=                   쿠키의 관리 주소로 장부를 찾아 보낸다 (공고 화면의 '투찰 장부에 적기'. 관리 주소를 공고 화면에 적지 않기 위해서)
//   POST /api/sub/<id>/ledger           한 건 저장 (폼 전체를 받아 통째로 바꾼다)
//   POST /api/sub/<id>/ledger-del       한 건 지우기
// 적기와 고치기는 이용 기간(체험 포함)에만 된다. 끝난 뒤에는 보기·내려받기·지우기만 된다 (서류함과 같다).
// 사정률과 금액 가운데 하나를 적으면 다른 하나를 계산한다 (calc-core.js: 하한가 계산기와 같은 식). 어떤 값이 좋은지는 말하지 않는다.
// 개찰 결과는 쓰는 사람이 적고, 나라장터 낙찰 자료가 들어오면 빈칸만 저절로 채운다 (ledger-core.js, 메일 발송 때).
import { esc, isPractice, kstNowStr } from "../util.js";
import { PRIVATE, json, html, text, limited } from "../http.js";
import { layout } from "../layout.js";
import { formOf, see, subFromCookie, subBinding, maskEmail } from "./common.js";
import { amount, amtOfRate, rateOfAmt, basisOfBid, rateOf, netCostApplies, NET_COST_NOTE } from "./calc-core.js";
import { isBidNo, isLive, subById, cleanMemo, MEMO_MAX } from "./saved.js";
import { hasOf, loadHas } from "../has.js";
import { RESULTS, RESULT_KEYS, DIFF_MIN, aOf, compare, aUnsure, A_UNSURE, warningsOf, summaryOf, pctText, pp, signed } from "./ledger-core.js";

export const LEDGER_MAX = 500;
const PER = 50; // 한 화면에 보이는 건수

const CSS = `
.lg-list{list-style:none;margin:0;padding:0}
.lg-list>li{padding:16px 0;border-bottom:1px solid var(--rule)}.lg-list>li:last-child{border-bottom:0}
.lg-name{display:block;margin:4px 0;font-weight:700;font-size:17px}
.lg-r{display:inline-block;padding:1px 8px;border:1px solid var(--rule-2);border-radius:2px;font-size:14px;font-weight:700;color:var(--ink-2);margin-right:6px}
.lg-r.win{border-color:var(--ok);color:var(--ok)}.lg-r.under{border-color:var(--seal);color:var(--seal)}
.lg-num{font-variant-numeric:tabular-nums}
.lg-act{display:flex;flex-wrap:wrap;gap:8px 16px;align-items:center;margin:8px 0 0}
.lg-act details form{margin:8px 0 0}
.lg-form fieldset{border:0;border-top:1px solid var(--rule);margin:24px 0 0;padding:16px 0 0;min-width:0}
.lg-form legend{font-weight:700;font-size:17px;padding:0 8px 0 0}
.lg-form .two{align-items:end}
.disclaimer{font-size:14px;color:var(--ink-3);margin:12px 0 0}
.lg-find{display:flex;flex-wrap:wrap;gap:8px;align-items:center}.lg-find input{flex:1 1 220px;width:auto;min-width:0}`;
const page = (env, title, body) => layout(env, { title: `${title} | 입찰알리미`, body, noindex: true, ads: false, extraCss: CSS });
const msgPage = (env, title, inner) => page(env, title, `<section class="card msg"><h1>${esc(title)}</h1>${inner}</section>`);
const anchorOf = (no) => `lg-${String(no).replace(/[^A-Za-z0-9_-]/g, "_")}`;
const editHref = (id, no) => `/manage/${esc(id)}/ledger/edit?bid=${encodeURIComponent(no)}`;

const MSG = { saved: "장부에 저장했습니다.", removed: "장부에서 지웠습니다.", bound: "이제 이 브라우저의 공고 화면 [투찰 장부에 적기] 버튼은 이 장부로 옵니다. [서류함에 담기] 버튼과 바로 알림을 눌렀을 때의 화면도 이 알림으로 열립니다." };
const NET = `실제 하한은 낙찰하한율로 계산한 값입니다. ${NET_COST_NOTE}`; // 공사 기록이 있을 때만 보인다
const NOTE = "적어 주신 값으로 계산한 참고용입니다. 금액은 원 미만을 올렸고, 공고문이 우선합니다. 예정가격은 개찰 때 추첨으로 정해지므로 이 장부는 지난 기록만 보여 줍니다.";
/** 개찰 결과가 저절로 들어오는지: 나라장터 낙찰 자료가 실제로 있을 때만 그렇다고 적는다 (has.awards) */
const autoNote = (env) => (hasOf(env).awards
  ? "나라장터에 낙찰·유찰 결과가 등록되면 비어 있는 칸(결과·낙찰금액·참가 업체 수)만 저절로 채우고, 다음 메일에서 한 번 알려 드립니다. 유찰된 뒤 같은 공고번호의 재입찰이나 재공고로 새 결과가 나오면 저절로 채웠던 칸을 바꾸고 다시 알려 드립니다. 직접 적으신 값은 바꾸지 않습니다. 예정가격은 나라장터 자료에 들어 있지 않아 직접 적으셔야 합니다."
  : "나라장터 개찰 결과를 저절로 가져오는 기능은 아직 연결되지 않았습니다. 지금은 개찰 뒤에 결과를 직접 적어 주세요.");

// ---------------------------------------------------------------- 읽기
const COLS = "bid_no,name,org,kind,openg_dt,base,rng_lo,rng_hi,rate,a_yn,a_amt,my_s,my_amt,result,plan_price,win_amt,win_rate,bidders,result_src,notified,memo,created_at,updated_at";
// 공고 행이 남아 있으면 최신 차수의 주소·개찰일시·취소 여부를 함께 읽는다 (없으면 장부에 옮겨 둔 값으로 보인다)
const rowsOf = async (env, subId) => (await env.DB.prepare(`SELECT ${COLS.split(",").map((c) => `l.${c}`).join(", ")}, b.id AS bid_id, b.openg_dt AS now_openg, b.ntce_kind
  FROM ledger l LEFT JOIN bids b ON b.id = (SELECT x.id FROM bids x WHERE x.no = l.bid_no ORDER BY x.ord DESC LIMIT 1)
  WHERE l.sub_id = ? ORDER BY COALESCE(NULLIF(b.openg_dt, ''), l.openg_dt) DESC, l.bid_no LIMIT ${LEDGER_MAX}`).bind(subId).all()).results || [];
const rowOf = (env, subId, no) => env.DB.prepare(`SELECT ${COLS} FROM ledger WHERE sub_id=? AND bid_no=?`).bind(subId, no).first();
const bidOf = (env, no) => env.DB.prepare("SELECT id,no,ord,kind,name,org,dminstt,ntce_kind,clse_dt,openg_dt,src,lwlt_rate,bssamt,bss_open_dt,rng_lo,rng_hi,a_amt,a_yn,bss_at FROM bids WHERE no=? ORDER BY ord DESC LIMIT 1").bind(no).first();
export async function ledgerCount(env, subId) {
  try { return Number((await env.DB.prepare("SELECT COUNT(*) AS n FROM ledger WHERE sub_id=?").bind(subId).first())?.n || 0); } catch { return 0; }
}
/** 수신 중단(구독 삭제) 때 장부도 함께 지운다 */
export async function purgeLedger(env, subId) {
  try { await env.DB.prepare("DELETE FROM ledger WHERE sub_id=?").bind(subId).run(); } catch {}
}

// ---------------------------------------------------------------- 장부 목록
const label = (r) => RESULTS[r.result] || "결과 미입력";
const opengOf = (r) => String(r.now_openg || r.openg_dt || "").slice(0, 16);

/** 개찰 뒤 비교 줄들 (적은 값으로 계산할 수 있는 것만) */
function compareLines(r) {
  const c = compare(r), out = [];
  if (r.plan_price) out.push(`예정가격 <b>${esc(amount(r.plan_price))}</b>${c.s != null ? ` · 실제 사정률 <b>${esc(pctText(c.s))}</b>${c.diff != null ? ` (내 사정률과의 차이 ${esc(pp(c.diff))})` : ""}` : ""}`);
  if (c.floor != null) out.push(`실제 하한 <b>${esc(amount(c.floor))}</b>${aUnsure(r) ? ` (${esc(A_UNSURE)})` : ""}${c.under == null || (!c.under && aUnsure(r)) ? "" : c.under ? ` · <b class="warn">내 금액이 하한보다 ${esc(amount(c.floor - r.my_amt))} 낮음 (하한 미달)</b>` : " · 내 금액은 낙찰하한율 기준 하한 이상"}${c.over ? ' · <b class="warn">내 금액이 예정가격보다 높음</b>' : ""}`);
  if (r.win_amt) out.push(`낙찰금액 <b>${esc(amount(r.win_amt))}</b>${c.gap != null ? ` · 내 금액과의 차이 ${esc(signed(c.gap))}${c.gapPct != null ? ` (${esc(c.gapBase)} ${esc(pp(c.gapPct))})` : ""}` : ""}${r.win_rate != null ? ` · 낙찰률 ${esc(pctText(r.win_rate))}` : ""}`);
  if (r.bidders != null) out.push(`참가 업체 ${esc(Number(r.bidders).toLocaleString("ko-KR"))}곳`);
  if (r.result_src === "g2b") out.push('<span class="muted">비어 있던 칸을 나라장터 개찰 결과로 채웠습니다.</span>');
  return out;
}
const mineLine = (r) => `내 투찰금액 <b>${r.my_amt ? esc(amount(r.my_amt)) : "-"}</b> · 내 사정률 <b>${r.my_s ? esc(pctText(r.my_s)) : "-"}</b>`;

function itemHtml(sub, r, live, nowKst) {
  const no = esc(r.bid_no), openg = opengOf(r), opened = !!openg && openg < nowKst, lines = compareLines(r), warns = r.result || r.plan_price ? [] : warningsOf(r);
  const tags = [r.ntce_kind === "취소공고" ? '<b class="warn">취소된 공고</b>' : "", !r.result && opened ? "개찰 시각 지남 · 결과를 적어 두세요" : ""].filter(Boolean).join(" · ");
  return `<li id="${anchorOf(r.bid_no)}">
    <div class="meta">${esc(r.kind)} · ${esc(r.org)} · 공고번호 ${no}${openg ? ` · 개찰 ${esc(openg)}` : ""}${tags ? ` · ${tags}` : ""}</div>
    ${r.bid_id ? `<a class="lg-name" href="/bid/${encodeURIComponent(r.bid_id)}">${esc(r.name)}</a>` : `<span class="lg-name">${esc(r.name || r.bid_no)}</span>`}
    <div class="lg-num"><span class="lg-r ${esc(r.result || "none")}">${esc(label(r))}</span>${mineLine(r)}</div>
    ${lines.map((t) => `<div class="lg-num">${t}</div>`).join("")}
    ${warns.map((t) => `<p class="notice warnbox" style="margin:8px 0 0">${esc(t)}</p>`).join("")}
    ${r.memo ? `<p class="muted" style="margin:6px 0 0">메모: ${esc(r.memo)}</p>` : ""}
    <div class="lg-act">${live ? `<a href="${editHref(sub.id, r.bid_no)}">${r.result ? "고치기" : "고치기 · 결과 적기"}</a>` : ""}
      <details><summary class="muted">지우기</summary><form method="post" action="/api/sub/${esc(sub.id)}/ledger-del"><input type="hidden" name="bid_no" value="${no}"><button class="btn danger sm">이 기록 지우기 (되돌릴 수 없음)</button></form></details></div></li>`;
}

/** 맨 위의 성적 요약: 내가 적은 기록만으로 센다 */
function summaryHtml(rows) {
  const s = summaryOf(rows), cell = (k, v) => `<div><span>${k}</span><b>${v}</b></div>`, cnt = (n) => `${n.toLocaleString("ko-KR")}건`;
  return `<div class="sum" id="ledger-sum">${cell("투찰", cnt(s.total))}${cell("낙찰", cnt(s.win))}${cell("하한 미달", cnt(s.under))}${cell("유찰", cnt(s.fail))}${cell("총 낙찰금액", esc(amount(s.winSum)))}${
    cell("내 사정률 − 실제 사정률", s.diff == null ? "-" : `평균 ${esc(pp(s.diff))}`)}</div>
    <p class="muted" style="margin:0 0 12px">${s.diff == null ? `사정률 차이의 평균은 내 사정률과 예정가격이 모두 적힌 기록이 ${DIFF_MIN}건 이상일 때 보입니다 (지금 ${s.n}건).`
      : `사정률 차이는 비교할 수 있는 ${s.n}건의 평균입니다. 부호를 빼고 차이의 크기만 평균하면 ${esc(String(s.abs))}%p입니다.`} 이 장부에 적힌 지난 기록만 센 값입니다.</p>`;
}

const expiredBox = (id) => `<p class="notice warnbox"><b>이용 기간이 끝나 장부는 보기만 됩니다.</b> 새로 적기와 고치기는 이용 기간에만 됩니다. 적어 둔 기록을 보고, 내려받고, 지우는 것은 언제든 됩니다. <a href="/manage/${esc(id)}#pay-card">연장하기</a></p>`;

/** 누구의 장부인지 가린 이메일로 밝히고, 이 브라우저가 다른 알림에 묶여 있으면 알리고 바꾸는 버튼을 보인다 (서류함의 안내와 같은 방식) */
function ownerHtml(sub, boundOther, bidNo = "") {
  const who = esc(maskEmail(sub.email));
  return `<p class="muted" id="ledger-who">적는 곳: <b>${who}</b> 알림의 투찰 장부. 내 이메일이 아니라면 적지 마세요.</p>
    ${boundOther ? `<div class="notice warnbox" id="bound-other"><p style="margin:0 0 8px">이 브라우저의 공고 화면 [투찰 장부에 적기] 버튼은 지금 <b>다른 알림(${esc(boundOther)})의 투찰 장부</b>에 연결되어 있습니다. 지금 보고 있는 장부는 <b>${who}</b> 알림의 것입니다. 링크를 여는 것만으로는 연결을 바꾸지 않습니다.</p>
      <form method="post" action="/api/sub/${esc(sub.id)}/bind" style="margin:0"><input type="hidden" name="to" value="ledger">${bidNo ? `<input type="hidden" name="bid_no" value="${esc(bidNo)}">` : ""}<button class="btn ghost sm" id="bind-btn">이 브라우저에서 이 장부 쓰기</button></form></div>` : ""}`;
}

export function ledgerPage(env, sub, rows, { msg = "", filter = "", p = 1, now = new Date(), boundOther = "" } = {}) {
  const live = isLive(sub), id = esc(sub.id), nowKst = kstNowStr(now);
  const f = filter === "none" || RESULT_KEYS.includes(filter) ? filter : "";
  const list = !f ? rows : rows.filter((r) => (f === "none" ? !r.result : r.result === f));
  const pages = Math.max(1, Math.ceil(list.length / PER)), at = Math.min(Math.max(1, p), pages), shown = list.slice((at - 1) * PER, at * PER);
  const href = (r, n = 1) => `/manage/${id}/ledger${r || n > 1 ? `?${[r ? `r=${r}` : "", n > 1 ? `p=${n}` : ""].filter(Boolean).join("&amp;")}` : ""}`;
  const chip = (k, t, n) => `<a class="chip${f === k ? " on" : ""}" href="${href(k)}"${f === k ? ' aria-current="true"' : ""}>${t} ${n}</a>`;
  const cnt = (k) => rows.filter((r) => (k === "none" ? !r.result : r.result === k)).length;
  const body = `
  <nav class="crumb" aria-label="현재 위치"><a href="/manage/${id}">내 입찰 알림</a> › <span>투찰 장부</span></nav>
  <section class="card">
    <h1>투찰 장부 <span class="muted" style="font-size:.6em">${rows.length}건 / 최대 ${LEDGER_MAX}건</span></h1>
    ${MSG[msg] ? `<p class="notice ok" role="status">${esc(MSG[msg])}</p>` : ""}
    ${ownerHtml(sub, boundOther)}
    ${live ? "" : expiredBox(sub.id)}
    ${rows.length ? summaryHtml(rows) : ""}
    ${rows.some((r) => netCostApplies(r.kind, r.plan_price || r.base)) ? `<p class="muted" id="ledger-net">${esc(NET)}</p>` : ""}
    ${live ? `<form class="lg-find" method="get" action="/manage/${id}/ledger/edit"><label class="sr" for="lg-bid">공고번호</label><input id="lg-bid" name="bid" type="text" maxlength="64" required placeholder="공고번호로 적기 (예: R26BK01234567)"><button class="btn ghost sm">장부에 적기</button></form>` : ""}
    ${rows.length ? `<p class="links" style="margin:14px 0 0"><a href="/manage/${id}/ledger.csv" id="ledger-csv">엑셀용 파일(CSV)로 내려받기</a></p>` : ""}
    <p class="muted">이 페이지 주소를 아는 사람은 장부를 볼 수 있으니 다른 사람에게 전달하지 마세요.</p>
    <details class="more" id="ledger-help"${rows.length ? "" : " open"}><summary>쓰는 방법과 주의할 점</summary>
    <p>투찰한 공고마다 내 사정률과 금액을 적어 두고, 개찰 뒤 예정가격과 낙찰금액을 적으면 <b>실제 사정률, 실제 하한, 낙찰금액과의 차이</b>를 계산해 보여 줍니다.</p>
    <p class="muted" id="ledger-auto">${esc(autoNote(env))}</p>
    ${live ? `<p class="muted"><a href="/manage/${id}/saved">서류함</a>이나 공고 화면의 [투찰 장부에 적기]로도 적을 수 있습니다.</p>` : ""}
    <ul class="muted" style="margin-top:14px">
      <li>메모에는 이름·전화번호 같은 개인정보를 적지 마세요.</li>
      <li>공고가 오래되어 지워져도 장부의 기록은 남습니다. 수신을 중단하면 장부도 함께 삭제되니 필요하면 먼저 내려받으세요.</li>
    </ul></details>
  </section>
  ${rows.length ? `<section class="card"><h2 class="sr">기록</h2>
    <nav class="chips" aria-label="결과로 걸러 보기">${chip("", "전체", rows.length)}${chip("none", "결과 미입력", cnt("none"))}${RESULT_KEYS.map((k) => chip(k, RESULTS[k], cnt(k))).join("")}</nav>
    ${shown.length ? `<ul class="lg-list">${shown.map((r) => itemHtml(sub, r, live, nowKst)).join("")}</ul>` : '<p class="muted" style="margin:16px 0 0">이 결과로 적은 기록이 없습니다.</p>'}
    ${pages > 1 ? `<nav class="pager" aria-label="쪽">${at > 1 ? `<a href="${href(f, at - 1)}">이전</a>` : "<span></span>"}<span>${at} / ${pages}쪽</span>${at < pages ? `<a href="${href(f, at + 1)}">다음</a>` : "<span></span>"}</nav>` : ""}
    <p class="disclaimer">${esc(NOTE)}</p></section>`
    : `<section class="card"><p class="muted" style="margin:0">아직 적은 기록이 없습니다.${live ? " 투찰한 공고의 번호를 위에 넣거나, 서류함에서 [투찰 장부에 적기]를 누르세요." : ""}</p></section>`}`;
  return page(env, "투찰 장부", body);
}

// ---------------------------------------------------------------- 적기·고치기 폼
const FIELDS = ["base", "rng_lo", "rng_hi", "rate", "a_amt", "my_s", "my_amt", "result", "plan_price", "win_amt", "bidders", "memo"];
const money = (n) => (n == null || n === "" ? "" : Number(n).toLocaleString("ko-KR"));
const plain = (n) => (n == null || n === "" ? "" : String(Math.round(Number(n) * 10000) / 10000));
/** 폼에 채울 글자 값: 장부에 적힌 값, 비어 있으면 공고에 등록된 값. 모르는 칸은 비워 둔다 */
function rawOf(row, bid) {
  const x = bid ? basisOfBid(bid) : null, r = row || {};
  const fromBid = r.base == null && x?.amt > 0; // 기초금액이 아직 없을 때만 공고 값으로 채운다 (직접 적은 값 우선)
  const rng = r.rng_lo == null && r.rng_hi == null && x?.range ? [bid.rng_lo, bid.rng_hi] : [r.rng_lo, r.rng_hi];
  return {
    base: money(fromBid ? x.amt : r.base), rng_lo: plain(rng[0]), rng_hi: plain(rng[1]), rate: r.rate != null ? plain(r.rate) : bid ? rateOf(bid) : "",
    a_amt: r.a_amt != null ? money(r.a_amt) : x?.a ? money(x.a) : "", my_s: plain(r.my_s), my_amt: money(r.my_amt), result: r.result || "",
    plan_price: money(r.plan_price), win_amt: money(r.win_amt), bidders: money(r.bidders), memo: r.memo || "",
  };
}
const ynOf = (row, bid) => (bid?.a_yn === "Y" || bid?.a_yn === "N" ? bid.a_yn : row?.a_yn || null);

/** 공고에 등록된 값에 대한 안내 (자료가 있을 때만) */
function factHtml(row, bid) {
  const x = bid ? basisOfBid(bid) : null, out = [];
  if (x?.multi) out.push("나라장터에 기초금액이 등록되어 있지만 분류마다 금액이 달라 채우지 않았습니다. 해당 분류의 기초금액을 직접 넣어 주세요.");
  else if (x?.amt && row?.base && row.base !== x.amt) out.push(`나라장터에 등록된 기초금액은 지금 ${amount(x.amt)}입니다. 장부에는 ${amount(row.base)}으로 적혀 있습니다.`);
  else if (x?.amt) out.push(`나라장터에 등록된 값으로 채운 칸: 기초금액${x.range ? ", 예비가격 범위" : ""}${x.a ? ", A값" : ""}. 공고문과 다르면 고치세요.`);
  const yn = ynOf(row, bid), kind = bid?.kind || row?.kind;
  if (yn === "Y" && !x?.a && row?.a_amt == null) out.push("이 공고는 A값을 적용한다고 등록되어 있지만 금액을 읽지 못했습니다. 공고문에서 A값을 찾아 넣어 주세요. 비워 두면 사정률과 하한을 계산하지 않습니다.");
  else if (kind === "공사" && !yn) out.push("이 공고가 A값을 적용하는지는 확인하지 못했습니다. 공고문이 A값을 적었다면 꼭 넣으세요. 비워 두면 A값 없이 계산합니다.");
  if (netCostApplies(kind, row?.plan_price || row?.base || x?.amt)) out.push(NET);
  return out.map((t) => `<p class="notice">${esc(t)}</p>`).join("");
}

function editPage(env, sub, no, row, bid, { raw = null, err = "", msg = "", boundOther = "" } = {}) {
  const id = esc(sub.id), v = raw || rawOf(row, bid), val = (k) => esc(String(v[k] ?? "").slice(0, k === "memo" ? MEMO_MAX : 40));
  const name = bid?.name || row?.name || no, org = bid?.dminstt || bid?.org || row?.org || "", openg = String(bid?.openg_dt || row?.openg_dt || "").slice(0, 16);
  const unit = (k, lab, hint, u, ph, mode = "numeric", max = 20) => `<div><label for="lg-${k}">${lab}${hint ? ` <span class="hint">${hint}</span>` : ""}</label>
      <span class="unit"><input id="lg-${k}" name="${k}" type="text" inputmode="${mode}" autocomplete="off" maxlength="${max}" placeholder="${ph}" value="${val(k)}"><span aria-hidden="true">${u}</span></span></div>`;
  const calc = row && !err ? `<div id="ledger-calc"><p class="lg-num" style="margin:0 0 6px"><span class="lg-r ${esc(row.result || "none")}">${esc(label(row))}</span>${mineLine(row)}</p>
      ${compareLines(row).map((t) => `<p class="lg-num" style="margin:0 0 6px">${t}</p>`).join("")}${warningsOf(row).map((t) => `<p class="notice warnbox">${esc(t)}</p>`).join("")}</div>` : "";
  const body = `
  <nav class="crumb" aria-label="현재 위치"><a href="/manage/${id}">내 입찰 알림</a> › <a href="/manage/${id}/ledger">투찰 장부</a> › <span>${row ? "고치기" : "적기"}</span></nav>
  <section class="card">
    <h1>투찰 장부에 ${row ? "적은 기록" : "적기"}</h1>
    ${MSG[msg] && (row || msg === "bound") ? `<p class="notice ok" role="status">${esc(MSG[msg])} <a href="/manage/${id}/ledger">장부로 가기</a></p>` : ""}
    ${err ? `<p class="notice err" role="alert">${esc(err)}</p>` : ""}
    ${ownerHtml(sub, boundOther, no)}
    <p>${bid ? `<a class="lg-name" href="/bid/${encodeURIComponent(bid.id)}">${esc(name)}</a>` : `<b class="lg-name">${esc(name)}</b>`}<span class="muted">${esc([bid?.kind || row?.kind, org, `공고번호 ${no}`, openg ? `개찰 ${openg}` : ""].filter(Boolean).join(" · "))}${bid?.ntce_kind === "취소공고" ? ' · <b class="warn">취소된 공고</b>' : ""}</span></p>
    ${calc}
    <form class="lg-form" method="post" action="/api/sub/${id}/ledger"><input type="hidden" name="bid_no" value="${esc(no)}">
      <fieldset><legend>내 투찰</legend>
        <p class="muted" style="margin:4px 0 0">사정률과 투찰금액 가운데 하나만 적으면 다른 하나를 계산합니다. 둘 다 고치면 금액을 기준으로 사정률을 다시 계산합니다. 사정률을 계산하려면 아래 기초금액과 낙찰하한율이 있어야 하고, 없으면 적으신 값을 그대로 둡니다.</p>
        <div class="two">${unit("my_s", "내 사정률", "기초금액을 100으로 본 값", "%", "99.8765", "decimal", 9)}${unit("my_amt", "내 투찰금액", "", "원", "")}</div></fieldset>
      <fieldset><legend>계산에 쓰는 값</legend>${factHtml(row, bid)}
        <div class="two">${unit("base", "기초금액", "", "원", "55,000,000")}${unit("rate", "낙찰하한율", "공고문에 적힌 값", "%", "89.745", "decimal", 7)}</div>
        <div class="two">${unit("rng_lo", "예비가격 범위 낮은 쪽", "기초금액 대비", "%", "-3", "text", 6)}${unit("rng_hi", "높은 쪽", "", "%", "3", "text", 6)}</div>
        <div class="two">${unit("a_amt", "A값", "공사에서 공고문이 적은 경우만", "원", "")}</div></fieldset>
      <fieldset><legend>개찰 결과</legend><p class="muted" style="margin:4px 0 0">개찰 뒤에 아는 것만 적으세요. 예정가격을 적으면 실제 사정률과 실제 하한을 계산합니다. 결과를 고르지 않았는데 내 금액이 실제 하한보다 낮으면 '하한 미달'로 적어 두고, 금액을 고쳐 하한 이상이 되면 그 표시를 지웁니다. ${esc(autoNote(env))}</p>
        <div class="two"><div><label for="lg-result">결과</label><select id="lg-result" name="result"><option value="">아직 (결과 미입력)</option>${RESULT_KEYS.map((k) => `<option value="${k}"${k === v.result ? " selected" : ""}>${RESULTS[k]}</option>`).join("")}</select></div>
          ${unit("plan_price", "예정가격", "", "원", "")}</div>
        <div class="two">${unit("win_amt", "낙찰금액", "", "원", "")}${unit("bidders", "참가 업체 수", "", "곳", "", "numeric", 6)}</div></fieldset>
      <label for="lg-memo">메모 <span class="hint">${MEMO_MAX}자 이내. 이름·전화번호 같은 개인정보는 적지 마세요</span></label>
      <input id="lg-memo" name="memo" type="text" maxlength="${MEMO_MAX}" value="${val("memo")}">
      <p class="btns"><button class="btn" id="ledger-save">저장</button> <a class="btn ghost" href="/manage/${id}/ledger">장부로 돌아가기</a></p>
    </form>
    <p class="disclaimer">${esc(NOTE)}</p>
  </section>`;
  return page(env, row ? "투찰 장부 고치기" : "투찰 장부에 적기", body);
}

// ---------------------------------------------------------------- 입력 읽기 (서버 검사)
/** prev: 저장되어 있던 줄. 금액으로 계산해 둔 사정률은 50~150 을 벗어날 수 있으므로, 폼에서 그대로 돌아온 값은 범위를 따지지 않는다.
 *  폼 글자 → { ok:true, v } 또는 { ok:false, err }. v: base, rng_lo, rng_hi, rate, a_amt, my_s, my_amt, result, plan_price, win_amt, bidders, memo (빈칸은 null) */
export function readEntry(body, prev = null) {
  const t = (k) => String(body?.[k] ?? "").trim().slice(0, 60), v = {};
  const fail = (err) => ({ ok: false, err });
  for (const [k, name] of [["base", "기초금액"], ["a_amt", "A값"], ["my_amt", "내 투찰금액"], ["plan_price", "예정가격"], ["win_amt", "낙찰금액"]]) {
    const s = t(k).replace(/[,\s원]/g, "");
    if (!s) { v[k] = null; continue; }
    if (!/^[0-9]{1,14}$/.test(s) || Number(s) > 1e13 || (Number(s) < 1 && k !== "a_amt")) return fail(`${name}은 원 단위 숫자로 넣어 주세요. 예: 55,000,000`);
    v[k] = Number(s);
  }
  const rate = t("rate").replace(/[\s%]/g, "");
  if (rate && (!/^[0-9]{1,3}(\.[0-9]{1,3})?$/.test(rate) || !(Number(rate) > 0 && Number(rate) <= 100))) return fail("낙찰하한율은 0보다 크고 100 이하인 숫자로 넣어 주세요. 예: 89.745");
  v.rate = rate ? Number(rate) : null;
  const lo = t("rng_lo").replace(/[\s%]/g, "").replace(/^−/, "-"), hi = t("rng_hi").replace(/[\s%+]/g, "");
  if (!lo !== !hi) return fail("예비가격 범위는 낮은 쪽과 높은 쪽을 모두 넣거나 모두 비워 주세요.");
  if (lo && !(/^-?[0-9]{1,2}(\.[0-9]{1,2})?$/.test(lo) && /^[0-9]{1,2}(\.[0-9]{1,2})?$/.test(hi) && Number(lo) <= 0 && Number(lo) >= -10 && Number(hi) <= 10 && Number(lo) < Number(hi))) return fail("예비가격 범위는 낮은 쪽 -10에서 0, 높은 쪽 0에서 10 사이 숫자로 넣어 주세요. 예: -3 과 3");
  v.rng_lo = lo ? Number(lo) || 0 : null; v.rng_hi = hi ? Number(hi) : null;
  const s = t("my_s").replace(/[\s%]/g, "");
  const kept = !!s && prev?.my_s != null && s === plain(prev.my_s);
  if (s && !kept && (!/^[0-9]{1,3}(\.[0-9]{1,4})?$/.test(s) || !(Number(s) >= 50 && Number(s) <= 150))) return fail("사정률은 기초금액을 100으로 본 값으로 넣어 주세요 (소수 넷째 자리까지). 예: 99.8765 는 기초금액보다 0.1235% 낮은 자리입니다.");
  v.my_s = s ? Number(s) : null;
  const n = t("bidders").replace(/[,\s곳]/g, "");
  if (n && !/^[0-9]{1,5}$/.test(n)) return fail("참가 업체 수는 숫자로 넣어 주세요.");
  v.bidders = n ? Number(n) : null;
  v.result = t("result");
  if (v.result && !RESULT_KEYS.includes(v.result)) return fail("결과 값을 확인해 주세요.");
  if (v.base && v.a_amt && v.a_amt * 100 >= v.base * (100 + (v.rng_lo ?? 0))) return fail("A값이 예정가격보다 크거나 같습니다. 금액을 다시 확인해 주세요.");
  v.memo = cleanMemo(body?.memo);
  return { ok: true, v };
}

/** 사정률과 금액 맞추기: 바뀐 쪽을 기준으로 다른 쪽을 계산한다. 둘 다 바뀌었거나 둘 다 새로 적었으면 실제로 낸 '금액'이 기준이다
 *  prev: 저장되어 있던 줄 (없으면 null) → { ok, err?, my_s, my_amt } */
export function settle(v, aYn, prev = null) {
  const { a, missing } = aOf({ a_amt: v.a_amt, a_yn: aYn }), can = !!v.base && !!v.rate && !missing;
  const sameBase = !!prev && prev.base === v.base && prev.rate === v.rate && (prev.a_amt ?? null) === v.a_amt;
  const sNew = v.my_s != null && v.my_s !== (prev?.my_s ?? null), aNew = v.my_amt != null && v.my_amt !== (prev?.my_amt ?? null);
  if (v.my_s == null && v.my_amt == null) return { ok: false, err: "내 사정률이나 내 투찰금액 가운데 하나는 적어 주세요." };
  if (prev && !sNew && !aNew && sameBase && v.my_s != null && v.my_amt != null) return { ok: true, my_s: v.my_s, my_amt: v.my_amt };
  // 둘 사이를 계산할 수 없으면(기초금액·하한율이 없거나 A값을 모름) 적은 사정률과 금액을 그대로 둔다. 금액만 고친 경우에는 예전 금액의 사정률이므로 비운다
  if (v.my_amt != null && (aNew || !sNew || !can)) return { ok: true, my_amt: v.my_amt, my_s: can ? rateOfAmt({ base: v.base, amt: v.my_amt, rate: v.rate, a }) : prev && aNew && !sNew ? null : v.my_s };
  if (missing) return { ok: false, err: "이 공고는 A값을 적용합니다. A값을 넣거나, 사정률 대신 투찰금액을 적어 주세요. A값 없이 계산하면 금액이 실제 하한보다 낮게 나옵니다." };
  if (!can) return { ok: false, err: "사정률로 금액을 계산하려면 기초금액과 낙찰하한율이 있어야 합니다. 모르시면 사정률은 비우고 투찰금액을 적어 주세요." };
  const amt = amtOfRate({ base: v.base, s: v.my_s, rate: v.rate, a });
  return amt ? { ok: true, my_s: v.my_s, my_amt: amt } : { ok: false, err: "계산할 수 없는 값입니다. 금액을 다시 확인해 주세요." };
}

// ---------------------------------------------------------------- 쓰기 (POST)
const LIMIT_MSG = "요청이 너무 많습니다. 10분 뒤 다시 시도해 주세요.";
const NOT_FOUND = `<p>수신을 중단했거나 이메일 확인 전이거나 주소가 잘못되었습니다. <a href="/alerts">새로 신청하기</a></p><p>관리 주소를 잃어버렸다면 <a href="/recover">관리 주소 다시 받기</a>에서 이메일로 다시 받을 수 있습니다.</p>`;

async function act(req, env, id, op) {
  const isJson = (req.headers.get("content-type") || "").includes("application/json");
  let body = {};
  try { body = isJson ? (await req.json()) || {} : Object.fromEntries((await formOf(req)).entries()); } catch { body = {}; }
  const fail = (status, error) => (isJson ? json({ error }, status, PRIVATE)
    : html(msgPage(env, "요청을 처리하지 못했습니다", `<p>${esc(error)}</p><p><a href="/manage/${esc(id)}/ledger">투찰 장부로</a> · <a href="/">공고 검색으로</a></p>`), status, PRIVATE));
  if (await limited(env, req, "ledger", 60, 10)) return fail(429, LIMIT_MSG);
  const sub = await subById(env, id);
  if (!sub) return fail(404, "알림을 찾을 수 없습니다.");
  // 한 구독으로 들어오는 쓰기도 따로 센다 (IP 를 바꿔 가며 보내는 요청 대비)
  if (await limited(env, req, "ledgersub", 120, 10, `s:${sub.id}`)) return fail(429, LIMIT_MSG);
  const no = String(body.bid_no ?? "").trim();
  if (!isBidNo(no)) return fail(400, "공고번호를 확인해 주세요.");
  const home = `/manage/${sub.id}/ledger`;

  if (op === "ledger-del") {
    await env.DB.prepare("DELETE FROM ledger WHERE sub_id=? AND bid_no=?").bind(sub.id, no).run();
    return isJson ? json({ ok: true, message: MSG.removed }, 200, PRIVATE) : see(`${home}?msg=removed`);
  }
  if (!isLive(sub)) return fail(403, "이용 기간이 끝나 장부는 보기만 됩니다. 관리 페이지에서 연장하면 다시 쓸 수 있습니다.");
  const [bid, prev] = await Promise.all([bidOf(env, no), rowOf(env, sub.id, no)]);
  // 공고 행이 지워진 뒤에도 이미 적어 둔 기록은 고칠 수 있다
  if (!prev && (!bid || bid.src === "bizinfo" || isPractice(bid))) return fail(404, "장부에 적을 수 있는 공고를 찾지 못했습니다.");
  const again = async (err) => {
    if (isJson) return json({ error: err }, 400, PRIVATE);
    if (!env.HAS) env.HAS = await loadHas(env); // 화면(GET)이 아니라서 자료 표시를 아직 읽지 않았다
    return html(editPage(env, sub, no, prev, bid, { raw: body, err }), 400, PRIVATE);
  };
  const q = readEntry(body, prev);
  if (!q.ok) return again(q.err);
  const v = q.v, aYn = ynOf(prev, bid), m = settle(v, aYn, prev);
  if (!m.ok) return again(m.err);
  // 결과를 고르지 않았고, 적은 예정가격으로 계산한 하한보다 내 금액이 낮으면 '하한 미달' (고른 결과는 바꾸지 않는다)
  // 앞서 계산과 맞아 '하한 미달'이던 줄을 그대로 둔 채 금액을 고쳐 더는 미달이 아니게 되면 그 표시를 지운다 (계산과 상관없이 직접 고른 '하한 미달'은 둔다)
  const under = compare({ ...v, a_yn: aYn, my_s: m.my_s, my_amt: m.my_amt }).under;
  if (!v.result && under) v.result = "under";
  else if (v.result === "under" && prev?.result === "under" && !under && compare(prev).under) v.result = "";
  // 나라장터 자료로 채운 낙찰금액·참가 업체 수를 그대로 두었으면 출처도 그대로 둔다. 고쳤으면 '직접 적음'
  const keepAuto = prev?.result_src === "g2b" && v.win_amt === prev.win_amt && v.bidders === prev.bidders && (v.result === prev.result || (!prev.result && !!v.result));
  const src = keepAuto ? "g2b" : v.result || v.win_amt || v.bidders != null || v.plan_price ? "me" : "";
  const winRate = prev && v.win_amt != null && v.win_amt === prev.win_amt ? prev.win_rate : null;
  const snap = bid ? [bid.name, bid.dminstt || bid.org || "", bid.kind || "", bid.openg_dt || ""] : [prev.name, prev.org, prev.kind, prev.openg_dt];
  // 개수 제한과 넣기를 한 문장으로 (동시에 눌러도 500건을 넘지 않게). 이미 적은 공고는 내용만 바꾼다. notified(알린 시각)는 건드리지 않는다
  const names = ["name", "org", "kind", "openg_dt", "base", "rng_lo", "rng_hi", "rate", "a_yn", "a_amt", "my_s", "my_amt", "result", "plan_price", "win_amt", "win_rate", "bidders", "result_src", "memo", "updated_at"];
  const now = new Date().toISOString();
  const vals = [...snap, v.base, v.rng_lo, v.rng_hi, v.rate, aYn, v.a_amt, m.my_s, m.my_amt, v.result, v.plan_price, v.win_amt, winRate, v.bidders, src, v.memo, now];
  const r = await env.DB.prepare(`INSERT INTO ledger (sub_id, bid_no, ${names.join(", ")}, created_at)
    SELECT ?1, ?2, ${names.map((_, i) => `?${i + 3}`).join(", ")}, ?${names.length + 2}
    WHERE (SELECT COUNT(*) FROM ledger WHERE sub_id=?1) < ${LEDGER_MAX} OR EXISTS (SELECT 1 FROM ledger WHERE sub_id=?1 AND bid_no=?2)
    ON CONFLICT(sub_id, bid_no) DO UPDATE SET ${names.map((c) => `${c}=excluded.${c}`).join(", ")}`).bind(sub.id, no, ...vals).run();
  if (!r.meta.changes) return again(`장부에는 ${LEDGER_MAX}건까지 적을 수 있습니다. 내려받은 뒤 지난 기록을 지우고 다시 적어 주세요.`);
  return isJson ? json({ ok: true, message: MSG.saved, my_s: m.my_s, my_amt: m.my_amt }, 200, PRIVATE) : see(`${home}/edit?bid=${encodeURIComponent(no)}&msg=saved`);
}

// ---------------------------------------------------------------- 내려받기 (CSV)
/** CSV 한 칸 (RFC 4180). 글자 칸이 = + - @ 탭 줄바꿈으로 시작하면 엑셀이 식으로 읽으므로 앞에 ' 를 붙인다. 숫자는 우리가 만든 값이라 그대로 둔다 */
export function csvCell(v) {
  if (v == null) return "";
  if (typeof v === "number") return Number.isFinite(v) ? String(v) : "";
  let s = String(v);
  if (/^[\s]*[=+\-@＝＋－＠]/.test(s) || /^[\t\r\n]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
const CSV_COLS = [
  ["공고번호", (r) => r.bid_no], ["공고명", (r) => r.name], ["발주기관", (r) => r.org], ["구분", (r) => r.kind], ["개찰일시", (r) => opengOf(r)],
  ["기초금액", (r) => r.base], ["예비가격 범위 낮은 쪽(%)", (r) => r.rng_lo], ["예비가격 범위 높은 쪽(%)", (r) => r.rng_hi], ["낙찰하한율(%)", (r) => r.rate], ["A값", (r) => r.a_amt],
  ["내 사정률(%)", (r) => r.my_s], ["내 투찰금액", (r) => r.my_amt], ["결과", (r) => label(r)], ["예정가격", (r) => r.plan_price],
  ["실제 사정률(%)", (r, c) => c.s], ["실제 하한(낙찰하한율 기준)", (r, c) => c.floor], ["하한 미달", (r, c) => (c.under == null ? "" : c.under ? "예" : aUnsure(r) ? "확인 필요" : "아니오")],
  ["하한 계산 참고", (r, c) => (c.floor == null ? "" : [aUnsure(r) ? A_UNSURE : "", netCostApplies(r.kind, r.plan_price) ? "순공사원가 98% 기준은 계산하지 않음" : ""].filter(Boolean).join(", "))],
  ["낙찰금액", (r) => r.win_amt], ["내 금액 - 낙찰금액", (r, c) => c.gap], ["참가 업체 수", (r) => r.bidders],
  ["결과 출처", (r) => (r.result_src === "g2b" ? "나라장터" : r.result_src === "me" ? "직접 적음" : "")], ["메모", (r) => r.memo], ["적은 날", (r) => dayOf(r.created_at)], ["고친 날", (r) => dayOf(r.updated_at)],
];
const dayOf = (iso) => (Number.isFinite(Date.parse(iso)) ? kstNowStr(new Date(iso)).slice(0, 10) : "");
export const csvOf = (rows) => `\uFEFF${[CSV_COLS.map(([h]) => csvCell(h)), ...rows.map((r) => { const c = compare(r); return CSV_COLS.map(([, f]) => csvCell(f(r, c))); })].map((l) => l.join(",")).join("\r\n")}\r\n`;

// ---------------------------------------------------------------- 경로
const withCookie = (bind) => (bind.cookie ? { ...PRIVATE, "set-cookie": bind.cookie } : PRIVATE);
const notFound = (env) => html(msgPage(env, "알림을 찾을 수 없습니다", NOT_FOUND), 404, PRIVATE);
/** 붙여 넣은 공고번호 정리: 앞뒤 빈칸을 빼고, 그대로는 없는데 끝에 차수(-000)가 붙어 있으면 떼어 본다 */
async function findBid(env, rawNo) {
  const no = String(rawNo || "").trim();
  if (!isBidNo(no)) return { no: "", bid: null };
  const bid = await bidOf(env, no), cut = no.replace(/-[0-9]{2,3}$/, "");
  if (bid || cut === no || !isBidNo(cut)) return { no, bid };
  const b2 = await bidOf(env, cut);
  return b2 ? { no: cut, bid: b2 } : { no, bid: null };
}

async function editView(req, env, c, id) {
  const sub = await subById(env, id);
  if (!sub) return notFound(env);
  const bind = await subBinding(req, env, sub.id), hdr = withCookie(bind), home = `<a href="/manage/${esc(sub.id)}/ledger">투찰 장부로 돌아가기</a>`;
  if (!isLive(sub)) return html(msgPage(env, "이용 기간이 끝나 적을 수 없습니다", `${expiredBox(sub.id)}<p>${home}</p>`), 200, hdr);
  const { no, bid } = await findBid(env, c.url.searchParams.get("bid"));
  const row = no ? await rowOf(env, sub.id, no) : null;
  if (!row && !bid) return html(msgPage(env, "공고를 찾을 수 없습니다", `<p>공고번호가 잘못되었거나 이 사이트에 없는 공고입니다. 공고 화면에 적힌 공고번호를 그대로 넣어 주세요.</p><p>${home} · <a href="/">공고 검색으로</a></p>`), 404, hdr);
  if (!row && (bid.src === "bizinfo" || isPractice(bid))) return html(msgPage(env, "장부에 적지 않는 공고입니다", `<p>지원사업 공고와 연습용 공고(가상입찰)는 투찰 장부에 적지 않습니다.</p><p>${home}</p>`), 400, hdr);
  return html(editPage(env, sub, no, row, bid, { msg: c.url.searchParams.get("msg") || "", boundOther: bind.other }), 200, hdr);
}

export async function handle(req, env, c) {
  const { p, m } = c;
  if (m === "GET") {
    if (p === "/ledger") {
      const sub = await subFromCookie(req, env), no = String(c.url.searchParams.get("bid") || "");
      if (sub) return see(`/manage/${sub.id}/ledger${isBidNo(no) ? `/edit?bid=${encodeURIComponent(no)}` : ""}`);
      return html(msgPage(env, "투찰 장부를 열 수 없습니다", `<p>이 브라우저에서 연 알림을 찾지 못했습니다. 받은 메일의 관리 주소(조건 변경 · 연장 · 수신 중단)를 한 번 열면 그 뒤로는 바로 열립니다.</p><p><a href="/recover">관리 주소 다시 받기</a> · <a href="/alerts">알림 신청</a></p>`), 404, PRIVATE);
    }
    const mm = /^\/manage\/([^/]+)\/ledger(\/edit|\.csv)?$/.exec(p);
    if (!mm) return null;
    if (mm[2] === "/edit") return editView(req, env, c, mm[1]);
    const sub = await subById(env, mm[1]);
    if (!sub) return mm[2] ? text("알림을 찾을 수 없습니다.", 404, "text/plain", { ...PRIVATE, "x-robots-tag": "noindex" }) : notFound(env);
    const rows = await rowsOf(env, sub.id);
    if (mm[2]) return text(csvOf(rows), 200, "text/csv", { ...PRIVATE, "content-disposition": `attachment; filename="bid-ledger-${kstNowStr().slice(0, 10)}.csv"`, "x-robots-tag": "noindex" });
    const s = c.url.searchParams, n = Number(s.get("p")), bind = await subBinding(req, env, sub.id);
    return html(ledgerPage(env, sub, rows, { msg: s.get("msg") || "", filter: s.get("r") || "", p: Number.isSafeInteger(n) && n > 0 ? n : 1, boundOther: bind.other }), 200, withCookie(bind));
  }
  if (m === "POST") {
    const mm = /^\/api\/sub\/([0-9a-f]{32})\/(ledger|ledger-del)$/.exec(p);
    if (mm) return act(req, env, mm[1], mm[2]);
  }
  return null;
}
