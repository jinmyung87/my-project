// 서버 렌더링 HTML (검색엔진에 잘 잡히도록 공고·분류·지역마다 정적 URL)
import { esc, won, dday, kstNowStr, KIND_LIST, REGIONS, sidosOf, isPractice, bizInfo, iga, AWARD_LABEL, AWARD_KEYS, AWARD_SLUG, cleanMethods, LIC_MAX, kwHas, kwExcept } from "./util.js";
import { bidRowHtml } from "./alerts.js";
import { layout } from "./layout.js";
import { SRC_LABEL, EVENT_LABEL } from "./collect/read.js";
import { hasOf } from "./has.js";
import { CALC_CSS } from "./features/bidcalc.js";
import { CHECK_CSS } from "./features/checklist.js";
import { basisOfBid } from "./features/calc-core.js";
import { pushOn, PUSH_WHEN, DEAD_DAYS as PUSH_DEAD_DAYS } from "./features/push.js";

// layout() 은 src/layout.js 로 옮겼다 (WS0). 예전 import 경로를 위해 다시 내보낸다
export { layout };

// 색인용 키워드 페이지(/k/키워드)와 홈의 바로가기. 입찰이 잦은 업종 위주.
export const SEED_KEYWORDS = ["청소", "방역", "시설관리", "경비", "CCTV", "홈페이지", "소프트웨어", "인쇄", "급식", "조경", "도장", "전기", "소방", "통신", "폐기물", "측량"];


// 파비콘: /favicon.svg 로 제공한다 (검색 결과에 표시되려면 가져갈 수 있는 주소여야 한다)
export const FAVICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="#16324f"/><path d="M9 21V14a7 7 0 0114 0v7z" fill="#ffc93c"/><rect x="7" y="21" width="18" height="2.6" rx="1.3" fill="#ffc93c"/><circle cx="16" cy="25.6" r="1.9" fill="#fff"/></svg>`;

const adSlot = (env) => env.ADSENSE_CLIENT
  ? `<div class="ad-slot"><ins class="adsbygoogle" style="display:block" data-ad-client="${esc(env.ADSENSE_CLIENT)}" data-ad-slot="${esc(env.ADSENSE_SLOT || "")}" data-ad-format="auto" data-full-width-responsive="true"></ins><script>(adsbygoogle=window.adsbygoogle||[]).push({});</script></div>` : "";

// 마감까지 남은 날 (KST 날짜 기준, dday() 와 같은 계산). 마감·모름은 null
export function daysLeft(clse, now = new Date()) {
  const d = dday(clse, now);
  if (!d || d === "마감") return null;
  return d === "오늘 마감" ? 0 : Number(d.slice(2));
}
const HOT_DAYS = 5; // 이 날수 이내면 빨간 관인

function ddBadge(clse, big = false) {
  const d = dday(clse);
  if (!d) return "";
  const left = daysLeft(clse);
  const cls = d === "마감" ? "end" : d === "오늘 마감" ? "today" : left <= HOT_DAYS ? "hot" : "";
  return `<span class="dd${cls ? " " + cls : ""}${big ? " lg" : ""}">${d}</span>`;
}

// 관인: 마감 5일 이내 빨강, 그 뒤는 먹색, 마감된 공고는 점선 칸, 마감일을 모르면 찍지 않는다
export function sealHtml(clse) {
  const d = dday(clse);
  if (!d) return "";
  if (d === "마감") return `<span class="seal end"><span class="seal-n">마감</span></span>`;
  const left = daysLeft(clse);
  return `<span class="seal${left <= HOT_DAYS ? "" : " far"}"><span class="seal-l">마감</span><span class="seal-n">${left === 0 ? "오늘" : d}</span></span>`;
}

// 목록(장부) 머리줄: 금액·마감 열을 고정해 세로로 비교할 수 있게 한다 (좁은 화면에서는 숨김)
const BID_HEAD = `<div class="bid-head" aria-hidden="true"><span>구분</span><span>공고명과 공고기관</span><span>참가 지역</span><span>추정가격</span><span>마감</span></div>`;
// deco: Map(공고 id → 배지 HTML) — 로그인하고 회사 정보가 있을 때 참가자격 배지 (features.listDecorator)
const bidList = (rows, deco = null) => (rows.length ? BID_HEAD + rows.map((b) => bidListItem(b, deco?.get(b.id) || "")).join("") : "");
const SEAL_KEY = `<span class="key"><i aria-hidden="true"></i>빨간 관인은 마감 ${HOT_DAYS}일 이내, 먹 관인은 그 이후</span>`;

export function bidListItem(b, badge = "") {
  const src = b.src && b.src !== "g2b" ? `<span class="src-tag">${esc(SRC_LABEL[b.src] || b.src)}</span>` : "";
  return `<a class="bid" href="/bid/${encodeURIComponent(b.id)}">
    <span class="bid-kind">${esc(b.kind)}</span>
    <div class="bid-main">
      <div class="t">${src}${esc(b.name)}${badge}</div>
      <div class="meta">${esc(b.dminstt || b.org)}${b.contract_method ? ` · ${esc(b.contract_method)}` : ""}${b.ntce_kind && b.ntce_kind !== "등록공고" ? ` · <b>${esc(b.ntce_kind)}</b>` : ""}${b.category ? ` · ${esc(b.category)}` : ""}${b.bssamt > 0 ? ` · 기초금액 ${won(b.bssamt)}` : ""}</div>
    </div>
    <div class="bid-reg"><span class="lbl">참가 지역 </span>${b.regions ? esc(b.regions) : "제한 없음"}</div>
    <div class="bid-amt"><span class="lbl">추정가격 </span><b>${won(b.presmpt)}</b></div>
    <div class="bid-due">${sealHtml(b.clse_dt)}<span class="time">${b.clse_dt ? `${esc(b.clse_dt.slice(5, 16))} 마감` : "마감일 원문 확인"}</span></div>
  </a>`;
}

const SORTS = { new: "최신순", clse: "마감 임박순", amt: "금액 큰순" };
const n = (v) => Number(v || 0).toLocaleString("ko-KR");
const priceLine = (price, payDays = 30, trial = 7) => `${trial}일 무료 · 카드 등록 없음 · 이후 ${payDays}일 ${n(price)}원 · 자동결제 없음`;

// 요금 조건을 띠 안의 작은 칸으로 (문구는 priceLine 과 같다)
const termsList = (price, payDays = 30, trial = 7) => `<ul class="terms-l" aria-label="요금 조건">${priceLine(price, payDays, trial).split(" · ").map((t) => `<li>${t}</li>`).join("")}</ul>`;

// 이용 방법: 결재란 모양. [제목, 도장 글자, 설명]
/** 목록 머리 아래 한 줄: 검색어가 비켜 간 낱말을 알린다 ("청소" → "청소년"만 든 공고는 뺐음). 그런 낱말이 없으면 "" (키워드 규칙은 collect/keyword.js) */
export function kwHint(q) {
  const ex = [...new Set(String(q || "").split(/\s+/).filter(Boolean).slice(0, 4).flatMap(kwExcept))];
  return ex.length ? `<p class="muted" id="kw-hint">${ex.map((x) => `'${esc(x)}'만 들어 있는 공고는 뺐습니다. <a href="/?q=${encodeURIComponent(x)}" rel="nofollow">${esc(x)} 공고 찾기</a>`).join(" ")}</p>` : "";
}
const howSteps = (steps) => `<ol class="gyeoljae">${steps.map(([h, mark, p], i) => `<li><h3 class="gj-h"><span>${i + 1}</span>${h}</h3><div class="gj-box"><span class="dojang" aria-hidden="true">${mark}</span></div><p class="gj-p">${p}</p></li>`).join("")}</ol>`;

// 첫 화면 무대에 올릴 공고 고르기 (순수 함수): 목록의 최근 공고 가운데, 자주 찾는 업종 키워드 하나로 갈리는 묶음을 찾는다.
// 맞는 공고(hits)는 공고명에 키워드가 있는 것, 조건 밖(outs)은 공고명·분류·기관명 어디에도 키워드가 없는 것만 쓴다 (알림 기준과 어긋나지 않게).
export function pickStage(rows) {
  const pool = rows.slice(0, 16);
  const has = (b, k) => [b.name, b.category, b.dminstt, b.org].some((v) => kwHas(String(v || ""), k));
  let pick = null;
  for (const k of SEED_KEYWORDS) {
    const hits = pool.filter((b) => kwHas(String(b.name || ""), k)).slice(0, 2);
    if (!hits.length) continue;
    const outs = pool.filter((b) => !has(b, k)).slice(0, 6);
    if (outs.length < 3) continue;
    if (!pick || hits.length > pick.hits.length || (hits.length === pick.hits.length && outs.length > pick.outs.length)) pick = { kws: [k], hits, outs };
    if (pick.hits.length === 2 && pick.outs.length === 6) break;
  }
  return pick;
}

// 공고가 모자랄 때 쓰는 예시 (화면에 '예시 화면'으로 밝힌다)
function sampleStage() {
  const at = (d) => kstNowStr(new Date(Date.now() + d * 864e5)).slice(0, 10) + " 10:00:00";
  const s = (kind, name, org, presmpt, d = 9) => ({ kind, name, dminstt: org, presmpt, clse_dt: at(d) });
  return { sample: true, kws: ["청소", "홈페이지"],
    hits: [s("용역", "홈페이지 유지관리 및 보안취약점 점검 용역", "○○시", 48000000, 7), s("용역", "청사 시설물 청소용역", "○○구", 130000000, 4)],
    outs: [s("공사", "하수관로 정비공사", "○○군", 1250000000), s("용역", "홍보영상 제작 용역", "○○구", 27000000), s("물품", "CCTV 카메라 구매설치", "○○시", 154000000),
      s("용역", "가로수 전정 및 병해충 방제 용역", "○○구", 85000000), s("공사", "○○초등학교 외벽 도장공사", "○○교육청", 310000000), s("물품", "사무용 노트북 구매", "○○공사", 72500000)] };
}

/** 제목에서 키워드 자리를 칠한다. 검색과 같은 규칙으로 고르고, 비켜 갈 낱말('청소년' 속의 '청소')은 같은 길이의 빈칸으로 바꾼 글에서 자리를 찾는다 */
export function markKw(name, kws) {
  const low = name.toLowerCase(), k = kws.map((x) => String(x).toLowerCase()).find((x) => x && kwHas(low, x));
  const i = k && low.length === name.length ? kwExcept(k).reduce((h, x) => h.replaceAll(x, " ".repeat(x.length)), low).indexOf(k) : -1;
  return i < 0 ? esc(name) : `${esc(name.slice(0, i))}<span class="kw">${esc(name.slice(i, i + k.length))}</span>${esc(name.slice(i + k.length))}`;
}
function heroStage(rows) {
  const st = pickStage(rows) || sampleStage();
  const { kws, hits, outs } = st;
  const total = hits.length + outs.length;
  const sheet = (b, cls, hit) => `<div class="sheet ${hit ? "hit" : "out"} ${cls}"><span class="k">${esc(b.kind || "")}</span><p class="t">${hit ? markKw(b.name || "", kws) : esc(b.name || "")}</p><p class="o">${esc(b.dminstt || b.org || "")}</p>${b.presmpt ? `<p class="a">${won(b.presmpt)}</p>` : ""}${hit ? sealHtml(b.clse_dt) : ""}</div>`;
  const hitCls = hits.length === 1 ? ["s9"] : ["s7", "s8"];
  const kwText = kws.map(esc).join(", ");
  const cap = st.sample
    ? `예시 화면입니다(실제 공고 아님). 키워드 조건을 저장하면 맞는 공고만 아침 7시 메일로 갑니다.`
    : `예시: 최근 공고 가운데 ${total}건을 골라 키워드 '${kwText}'를 걸면, 맞는 ${hits.length}건만 아침 7시 메일에 담깁니다. 실제 메일에는 새로 올라온 공고가 갑니다.`;
  return `<figure class="stage-fig">
      <div class="stage" id="stage" aria-hidden="true" data-total="${total}" data-hits="${hits.length}">
        <div class="slip"><span>키워드 <b>${kwText}</b></span><span class="slip-count">남은 공고 <span id="stage-count">${hits.length}</span>건</span></div>
        <div class="tray"><span>조건 밖 <b id="stage-out">${outs.length}</b>건</span></div>
        <div class="env-wrap"><div class="env"><svg class="env-flap" viewBox="0 0 62 16" preserveAspectRatio="none"><polygon points="0,16 31,0 62,16"/></svg><div class="env-back"></div></div></div>
        ${outs.map((b, i) => sheet(b, "s" + (i + 1), false)).join("")}
        ${hits.map((b, i) => sheet(b, hitCls[i], true)).join("")}
        <div class="env-wrap front"><div class="env"><div class="env-front">
          <svg viewBox="0 0 62 26" preserveAspectRatio="none"><polygon class="pocket" points="0,0 31,5 62,0 62,26 0,26"/></svg>
          <div class="env-label"><span class="env-time">오전 7:00</span><span class="env-sub">맞는 공고 ${hits.length}건</span></div>
          <div class="env-post">받는 곳<br>우리 회사 메일함</div>
        </div></div></div>
      </div>
      <figcaption class="stage-cap"><span>${cap}</span><button class="replay" type="button" id="replay" hidden>다시 보기</button></figcaption>
    </figure>`;
}

export function homePage(env, { q, kind, region, category, sort, page, rows, total, lastSync, stats, price, perPage, maxPage, landing, ltype = "", agg = null, topCats = [], deco = null, src = "", ev = "", method = "" }) {
  const filtered = !!(q || kind || region || category || src || ev || method);
  // method: 낙찰방법 묶음 (?method=quote, 고정 주소 /m/소액수의). 공고에 적힌 낙찰방법 이름으로 나눈 것이다
  const methodName = method ? AWARD_LABEL[method] || "" : "";
  // src: 다른 기관 공고만 (?src=lh), ev: 최근 30일 유찰·재입찰·재공고 (?ev=nobid)
  const srcName = src ? SRC_LABEL[src] || src : "", evName = ev ? EVENT_LABEL[ev] || ev : "";
  const subject = [srcName, evName, region, category || q, kind, methodName].filter(Boolean).join(" ");
  // 지역 고정 주소는 '그 지역 업체가 참가할 수 있는 공고'(지역 제한 없는 공고 포함)이므로 제목도 그렇게 쓴다
  const isRegion = ltype === "region";
  const h1 = ev ? `최근 30일 ${esc(subject)} 공고` : isRegion ? `${esc(region)} 업체가 참가할 수 있는 입찰공고` : filtered ? `${esc(subject)} 입찰공고` : "나라장터 입찰공고, 우리 회사 것만 골라 보세요";
  const lead = isRegion
    ? `${esc(region)} 소재 업체가 참가할 수 있는 진행 중 나라장터 공고 ${n(total)}건입니다. 조건을 저장하면 새 공고를 매일 아침 메일로 받아볼 수 있습니다.`
    : filtered
    ? `진행 중인 ${esc(subject)} 관련 나라장터 공고 ${n(total)}건입니다. 조건을 저장하면 새 공고를 매일 아침 메일로 받아볼 수 있습니다.`
    : "물품·용역·공사 공고를 매시간 모읍니다. 키워드·지역·금액만 정해 두면, 조건에 맞는 새 공고만 매일 아침 7시 메일로 보내드립니다.";
  // 고정 주소의 현재 위치: 화면 표시와 구조화 데이터(BreadcrumbList)가 같은 단계를 쓴다
  const here = ltype === "kind" ? kind : isRegion ? region : ltype === "k" ? q : ltype === "m" ? methodName : category;
  const trail = !ltype ? [] : [["공고 검색", "/"], ...(ltype === "c" ? [["분류별", "/c"]] : []), [here, ""]];
  const crumb = trail.length ? `<nav class="crumb" aria-label="현재 위치">${trail.map(([t, href]) => href ? `<a href="${href}">${esc(t)}</a>` : `<span>${esc(t)}</span>`).join(" › ")}</nav>` : "";
  // 고정 주소 1쪽에만 보이는 현황: 이 사이트가 직접 집계한 수치
  const A = agg ? { closing: agg.closing || 0, week: agg.week || 0, restricted: agg.restricted || 0, s: agg.s || 0, m: agg.m || 0, l: agg.l || 0 } : null;
  const amtLine = A ? `추정가격 1억 원 미만이 ${n(A.s)}건, 1억~10억 원이 ${n(A.m)}건, 10억 원 이상이 ${n(A.l)}건입니다.` : "";
  const statText = !A ? "" : ltype === "kind"
    ? `나라장터에서 진행 중인 ${esc(kind)} 입찰공고는 ${n(total)}건입니다. 이 가운데 ${n(A.closing)}건이 48시간 안에 마감되고, 최근 7일 동안 ${n(A.week)}건이 새로 올라왔습니다. ${amtLine}`
    : isRegion
    ? `${esc(region)}에 있는 업체가 참가할 수 있는 진행 중 공고는 ${n(total)}건입니다. ${A.restricted > 0
        ? `이 가운데 ${n(A.restricted)}건은 참가 지역에 ${esc(region)}${iga(region)} 들어 있는 지역제한 공고이고, 나머지는 지역 제한이 없는 공고입니다.`
        : "모두 지역 제한이 없는 공고입니다."} ${amtLine}`
    : ltype === "k"
    ? `공고명·분류·수요기관에 '${esc(q)}' 단어가 들어간 진행 중 공고는 ${n(total)}건입니다. ${amtLine}`
    : ltype === "m"
    ? `공고에 적힌 낙찰방법이 '${esc(methodName)}'에 해당하는 진행 중 공고는 ${n(total)}건입니다. ${amtLine} 낙찰방법 이름으로 묶은 목록이므로, 실제 계약 방식과 참가 조건은 공고문에서 확인하세요.`
    : `조달 분류가 '${esc(category)}'인 진행 중 공고는 ${n(total)}건입니다. ${amtLine}`;
  const statBlock = A && landing && page === 1 && total > 0 ? `<section class="card" id="status">
    <h2>${esc(here)} 공고 현황${lastSync ? ` <span class="muted">${esc(lastSync)} 기준</span>` : ""}</h2>
    <div class="sum"><div><span>진행 중</span><b>${n(total)}건</b></div><div><span>48시간 안 마감</span><b>${n(A.closing)}건</b></div><div><span>최근 7일 신규</span><b>${n(A.week)}건</b></div><div><span>1억 원 미만</span><b>${n(A.s)}건</b></div></div>
    <p style="margin:0">${statText}</p>
    ${topCats.length ? `<p class="links" style="margin:10px 0 0"><span class="muted">많이 나오는 분류</span> ${topCats.map((c) => `<a href="/c/${encodeURIComponent(c.category)}">${esc(c.category)} <span class="muted">${n(c.n)}건</span></a>`).join("")}</p>` : ""}
  </section>` : "";
  // 페이지 주소: 고정 주소(landing)는 그 주소를, 아니면 "/" 에 조건을 붙인다
  const qs = (over = {}) => {
    const v = { q: landing ? "" : q, kind: landing ? "" : kind, region: landing ? "" : region, src: landing ? "" : src, ev: landing ? "" : ev, method: landing ? "" : method, sort: sort === "new" ? "" : sort, page: "", ...over };
    const s = Object.entries(v).filter(([, x]) => x).map(([k, x]) => `${k}=${encodeURIComponent(x)}`).join("&");
    return `${landing || "/"}${s ? `?${s}` : ""}`;
  };
  // 검색 조건(키워드·지역·구분)을 알림 신청 폼으로 그대로 넘긴다
  const aq = new URLSearchParams();
  if (q || category) aq.set("q", q || category);
  if (region) aq.set("region", region);
  if (kind) aq.set("kind", kind);
  if (method) aq.set("method", method);
  // 낙찰방법 고르기: 고정 주소가 있는 묶음은 그 주소로(다른 조건이 없을 때), 조건이 있으면 지금 조건에 덧붙인다
  const plainList = !q && !kind && !region && !category && !src && !ev;
  const mHref = (k) => {
    if (k === method) return ltype === "m" ? "/" : qs({ method: "" });
    if (ltype === "m" || (!landing && plainList)) return AWARD_SLUG[k] ? `/m/${encodeURIComponent(AWARD_SLUG[k])}` : `/?method=${k}`;
    if (!landing) return qs({ method: k });
    const u = new URLSearchParams();
    if (q || category) u.set("q", q || category);
    if (kind) u.set("kind", kind);
    if (region) u.set("region", region);
    u.set("method", k);
    return `/?${u}`;
  };
  const methodChips = `<div class="chips" style="margin-top:12px"><span class="lbl">낙찰방법 <span style="font-weight:400">(공고에 적힌 이름 기준)</span></span>${AWARD_KEYS.map((k) => {
    const on = k === method;
    const href = mHref(k);
    return `<a class="chip${on ? " on" : ""}" href="${esc(href)}"${href.includes("?") ? ' rel="nofollow"' : ""}${on ? ' aria-current="true"' : ""}>${esc(AWARD_LABEL[k])}</a>`;
  }).join("")}</div>`;
  const alertsHref = `/alerts${aq.toString() ? `?${aq}` : ""}`;
  const from = (page - 1) * perPage + 1, to = Math.min(page * perPage, total);
  const hasNext = page * perPage < total && page < maxPage;
  const pager = total > perPage ? `<nav class="pager" aria-label="페이지">
      ${page > 1 ? `<a class="btn ghost" href="${esc(qs({ page: page > 2 ? String(page - 1) : "" }))}">← 이전</a>` : "<span></span>"}
      <span class="muted">${n(page)} / ${n(Math.min(maxPage, Math.ceil(total / perPage)))} 쪽</span>
      ${hasNext ? `<a class="btn ghost" href="${esc(qs({ page: String(page + 1) }))}">다음 →</a>` : "<span></span>"}
    </nav>${page >= maxPage && page * perPage < total ? '<p class="muted">더 보려면 키워드나 지역으로 조건을 좁혀 주세요.</p>' : ""}` : "";
  // 정렬: 폼 밖 목록 머리에서 바로 바꾼다 (현재 조건·고정 주소 유지)
  const sortNav = `<span class="sort" role="group" aria-label="정렬">${Object.entries(SORTS).map(([k, v]) => k === sort ? `<b aria-current="true">${v}</b>` : `<a href="${esc(qs({ sort: k === "new" ? "" : k }))}" rel="nofollow">${v}</a>`).join("")}</span>`;
  // 첫 수집 전에는 '0건' 대신 준비 중 안내를 보여 준다
  const empty = !lastSync && !filtered
    ? `<div class="notice">공고 수집을 준비하고 있습니다. 수집이 시작되면 진행 중인 공고가 이 자리에 표시됩니다.</div>`
    : `<div class="notice">조건에 맞는 진행 중 공고가 지금은 없습니다. ${filtered ? `<a href="/">조건 초기화</a> · ` : ""}<a href="${esc(alertsHref)}" rel="nofollow">새 공고가 올라오면 메일로 받기</a></div>`;
  const trial = Number(env.TRIAL_DAYS || 7);
  // 첫 화면 무대: 조건 없는 첫 쪽(최신순)에서만. 목록과 같은 실제 공고로 만들고, 그럴 수 없으면 '예시 화면'으로 표시한다
  const stage = !filtered && !landing && page === 1 && sort === "new" ? heroStage(rows) : "";
  const body = `
  ${crumb}
  <section class="hero${stage ? " split" : ""}">
    <div>
    <h1>${h1}</h1>
    <p class="lead">${lead}</p>
    <form class="search" method="get" action="/" role="search">
      <div class="q"><label for="q">키워드</label><input id="q" name="q" value="${esc(q || category)}" placeholder="예: 청소, CCTV, 홈페이지, 도장공사" autocomplete="off"></div>
      <div><label for="kind">구분</label><select id="kind" name="kind">${["", ...KIND_LIST].map((k) => `<option value="${k}" ${k === kind ? "selected" : ""}>${k || "전체"}</option>`).join("")}</select></div>
      <div><label for="region">참가 가능 지역</label><select id="region" name="region">${["", ...REGIONS].map((r) => `<option value="${r}" ${r === region ? "selected" : ""}>${r || "전국"}</option>`).join("")}</select></div>
      ${sort !== "new" ? `<input type="hidden" name="sort" value="${esc(sort)}">` : ""}${src ? `<input type="hidden" name="src" value="${esc(src)}">` : ""}${ev ? `<input type="hidden" name="ev" value="${esc(ev)}">` : ""}${method ? `<input type="hidden" name="method" value="${esc(method)}">` : ""}
      <div class="go"><button type="submit" class="btn">검색</button></div>
    </form>
    <p class="hero-alt"><a href="${esc(alertsHref)}" rel="nofollow">매일 아침 메일로 받기</a>${trial}일 무료, 카드 등록 없음</p>
    </div>
    ${stage}
  </section>
  <section class="today bleed" aria-label="수집 현황과 많이 찾는 업종">
    <p class="statline">${lastSync
      ? `<span><em>오늘 새 공고</em> <b>${n(stats.today)}</b>건</span><a href="/?sort=clse" rel="nofollow"><em>48시간 안에 마감</em> <b class="hot">${n(stats.closing)}</b>건</a><span class="src">조달청 나라장터 데이터 · ${esc(lastSync.slice(5))} 수집</span>`
      : `<span>나라장터 공고 수집을 준비하고 있습니다. 곧 진행 중인 공고가 여기에 표시됩니다.</span>`}</p>
    <div class="chips"><span class="lbl">많이 찾는 업종</span>${SEED_KEYWORDS.map((k) => `<a class="chip${k === q ? " on" : ""}" href="/k/${encodeURIComponent(k)}">${esc(k)}</a>`).join("")}</div>
    ${lastSync ? methodChips : ""}
  </section>
  ${statBlock ? `<div class="sec">${statBlock}</div>` : ""}
  ${adSlot(env)}
  <section class="sec" id="list">
    <div class="listhead"><h2>${ev ? `최근 30일 ${esc(subject)} 공고` : isRegion ? `${esc(region)} 업체 참가 가능 공고` : filtered ? `${esc(subject)} 진행 중 공고` : "진행 중인 공고"}</h2>
      <span class="muted">${total ? `${n(total)}건 중 ${n(from)}–${n(to)}` : "0건"}${filtered ? ` · <a href="/">조건 초기화</a>` : ""}</span>${total ? sortNav : ""}</div>
    ${kwHint(q)}${rows.length ? bidList(rows, deco) : empty}
    ${rows.length ? `<div class="ledger-foot">${SEAL_KEY}</div>` : ""}
    ${pager}
  </section>
  <section class="cta bleed">
    <div><h2>찾는 공고, 매일 아침 메일로 받으세요</h2>
      <p>지역제한 때문에 참가 못 하는 공고는 빼고, 마감 48시간 전에 한 번 더 알려드립니다.</p>
      ${termsList(price, Number(env.PAY_DAYS || 30), trial)}</div>
    <a class="btn big" href="${esc(alertsHref)}" rel="nofollow">${filtered ? "이 조건으로 알림 받기" : `${trial}일 무료로 시작하기`}</a>
  </section>
  <section class="sec" id="how">
    <h2>이용 방법</h2>
    ${howSteps([["조건 저장", "1분", "키워드, 우리 회사 소재지, 금액 범위를 1분 안에 입력합니다."], ["매일 아침 7시 메일", "07:00", "조건에 맞는 새 공고만 골라 보냅니다. 없는 날은 보내지 않습니다."], ["마감 48시간 전 재알림", "D-2", "놓치기 쉬운 마감을 한 번 더 알려드립니다."]])}
    <p class="after"><a href="/alerts#how">자세히 보기</a> · <a href="/alerts#faq">자주 묻는 질문</a></p>
  </section>
  <section class="sec">
    <div class="card">
    <h2>구분·지역별 공고</h2>
    <div class="links">${KIND_LIST.map((k) => `<a href="/kind/${encodeURIComponent(k)}">${k} 입찰공고</a>`).join("")}</div>
    <div class="links" style="margin-top:8px">${REGIONS.map((r) => `<a href="/region/${encodeURIComponent(r)}">${r} 입찰공고</a>`).join("")}</div>
    <div class="links" style="margin-top:8px">${Object.entries(AWARD_SLUG).map(([k, slug]) => `<a href="/m/${encodeURIComponent(slug)}">${esc(AWARD_LABEL[k])} 공고</a>`).join("")}</div>
    <p style="margin:12px 0 0"><a href="/c">분류별 공고 전체 보기</a></p>
    <div class="links" style="margin-top:12px">${quickLinks(env)}</div>
    </div>
  </section>`;
  const pg = page > 1 ? ` (${page}쪽)` : "";
  const title = isRegion ? `${region} 업체 참가 가능 입찰공고 - 나라장터 지역제한 공고 포함${pg} | 입찰알리미`
    : ltype === "k" ? `${q} 입찰공고 - 나라장터 진행 중 공고 모음${pg} | 입찰알리미`
    : ltype === "kind" ? `${kind} 입찰공고 - 나라장터 진행 중 ${kind} 공고${pg} | 입찰알리미`
    : ltype === "c" ? `${category} 입찰공고 - 나라장터 조달 분류별 공고${pg} | 입찰알리미`
    : ltype === "m" ? `${methodName} 입찰공고 - 나라장터 낙찰방법별 진행 중 공고${pg} | 입찰알리미`
    : filtered ? `${subject} 입찰공고 - 나라장터 진행 중 공고${pg} | 입찰알리미` : "나라장터 입찰공고 검색·맞춤 이메일 알림 | 입찰알리미";
  const desc = isRegion
    ? `${region} 소재 업체가 참가할 수 있는 나라장터 입찰공고 ${n(total)}건${A ? `(지역제한 ${n(A.restricted)}건 포함)` : ""}. 추정가격·마감일을 한눈에 보고 새 공고를 매일 아침 메일로 받아보세요.`
    : filtered
    ? `${subject} 관련 나라장터 입찰공고 ${n(total)}건. 추정가격·마감일·참가 가능 지역을 한눈에 보고, 새 공고를 매일 아침 이메일로 받아보세요.`
    : "조달청 나라장터 물품·용역·공사 입찰공고를 키워드·지역·금액으로 검색하고, 우리 회사 조건에 맞는 새 공고만 매일 아침 이메일로 받아보세요. 7일 무료.";
  // 색인 대상: 홈과 고정 주소만. 검색·조합·2쪽 이후·결과 0건, 공고가 3건 미만인 분류 페이지는 색인 제외
  const simple = sort === "new" && page === 1;
  const canonical = landing ? landing : !filtered ? "/" : "";
  const noindex = !simple || !canonical || (filtered && total === 0) || (ltype === "c" && total < 3);
  const o = env.ORIGIN, biz = bizInfo(env);
  const jsonld = !o ? null : !filtered
    ? { "@context": "https://schema.org", "@graph": [
        { "@type": "Organization", "@id": o + "/#org", name: "입찰알리미", url: o + "/", logo: o + "/favicon.svg", ...(biz.placeholder ? {} : { legalName: biz.name, ...(biz.email ? { email: biz.email } : {}) }) },
        { "@type": "WebSite", "@id": o + "/#site", name: "입찰알리미", alternateName: "나라장터 입찰공고 알림", url: o + "/", inLanguage: "ko", publisher: { "@id": o + "/#org" } } ] }
    : trail.length
    ? { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: trail.map(([t, href], i) => ({ "@type": "ListItem", position: i + 1, name: t, ...(href ? { item: o + href } : {}) })) }
    : null;
  return layout(env, { title, desc, body, canonical: noindex ? "" : canonical, noindex, jsonld });
}

// 분류 허브(/c): 진행 중 공고가 있는 조달 분류 목록 (분류별 고정 주소로 가는 길)
export function hubPage(env, cats) {
  const o = env.ORIGIN;
  const body = `
  <nav class="crumb" aria-label="현재 위치"><a href="/">공고 검색</a> › <span>분류별</span></nav>
  <section class="card">
    <h1>분류별 입찰공고</h1>
    <p class="muted">나라장터에서 진행 중인 공고를 조달 분류로 나눈 목록입니다. 공고가 많은 분류부터 ${n(cats.length)}개를 보여 줍니다.</p>
    ${cats.length
      ? `<div class="links">${cats.map((c) => `<a href="/c/${encodeURIComponent(c.category)}">${esc(c.category)} <span class="muted">${n(c.n)}건</span></a>`).join("")}</div>`
      : `<div class="notice">지금은 분류가 있는 진행 중 공고가 없습니다. <a href="/">공고 검색으로</a></div>`}
  </section>
  <section class="card">
    <h2>구분·지역별 공고</h2>
    <div class="links">${KIND_LIST.map((k) => `<a href="/kind/${encodeURIComponent(k)}">${k} 입찰공고</a>`).join("")}</div>
    <div class="links">${REGIONS.map((r) => `<a href="/region/${encodeURIComponent(r)}">${r} 입찰공고</a>`).join("")}</div>
  </section>`;
  return layout(env, {
    title: "분류별 나라장터 입찰공고 | 입찰알리미",
    desc: "나라장터에서 진행 중인 입찰공고를 조달 분류별로 모았습니다. 분류를 고르면 해당 공고의 추정가격·마감일·참가 가능 지역을 볼 수 있습니다.",
    body, canonical: cats.length ? "/c" : "", noindex: !cats.length,
    jsonld: o && cats.length ? { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [
      { "@type": "ListItem", position: 1, name: "공고 검색", item: o + "/" }, { "@type": "ListItem", position: 2, name: "분류별" } ] } : null,
  });
}

export function bidPage(env, b, related, { state, latestId, relatedOrg = [], extra = {} }) {
  // extra: features.bidDecor 의 부품 { banner, elig, attach, stats, ai, calc, src:{label,url} } (이스케이프 끝난 HTML)
  const X = { banner: "", elig: "", attach: "", stats: "", ai: "", calc: "", sched: "", check: "", src: null, ...extra };
  let raw = {};
  try { raw = JSON.parse(b.raw || "{}"); } catch {}
  const row = (k, v) => (v ? `<tr><th scope="row">${k}</th><td>${v}</td></tr>` : "");
  const open = state === "open", basis = basisOfBid(b);
  // 가상입찰(연습용) 공고: 화면은 열어 두되 맨 위에 밝히고 색인하지 않는다. 목록·건수·메일·sitemap 에는 나오지 않는다 (util.js isPractice)
  const practice = isPractice(b);
  const practiceNote = practice ? '<div class="notice err" id="practice"><b>연습용 공고(가상입찰)입니다.</b> 입찰 방법을 연습하도록 올라온 공고로, 실제 계약으로 이어지지 않습니다. 이 사이트의 공고 목록과 알림 메일에는 나오지 않습니다. 자세한 내용은 나라장터 원문을 확인하세요. <a href="/">진행 중인 공고 보기</a></div>' : "";
  const regionLinks = b.regions
    ? b.regions.split(",").map((r) => {
      // 합쳐진 시·도 전체(전남광주통합특별시)는 광주와 전남 두 목록에 다 나오므로 링크도 둘이다
      const t = esc(r.trim()), list = sidosOf(r).filter((s) => REGIONS.includes(s)), link = (s, label) => `<a href="/region/${encodeURIComponent(s)}">${label}</a>`;
      return list.length === 1 ? link(list[0], t) : list.length ? `${t} (${list.map((s) => link(s, s)).join(" · ")})` : t;
    }).join(", ")
    : "제한 없음(원문 확인)";
  const alertsHref = b.category ? `/alerts?q=${encodeURIComponent(b.category)}` : "/alerts";
  const banner = {
    canceled: `<div class="notice err"><b>취소된 공고입니다.</b>${related.length || relatedOrg.length ? " 아래에서 비슷한 진행 중 공고를 확인하세요." : ""}</div>`,
    superseded: `<div class="notice warnbox"><b>정정된 공고입니다.</b> <a href="/bid/${encodeURIComponent(latestId)}">최신 차수 공고 보기</a></div>`,
    closed: `<div class="notice"><b>마감된 공고입니다.</b> ${esc(b.clse_dt.slice(0, 16))}에 입찰이 마감되었습니다. ${related.length || relatedOrg.length ? "아래에서 비슷한 진행 중 공고를 확인하거나, " : ""}새 공고가 올라오면 메일로 받아보세요. <a href="${esc(alertsHref)}" rel="nofollow">무료 알림 받기</a></div>`,
    open: "",
  }[state];
  const sum = [["추정가격", b.presmpt ? won(b.presmpt) : ""], ["입찰마감", b.clse_dt ? esc(b.clse_dt.slice(0, 16)) : ""], ["참가 지역", b.regions ? esc(b.regions) : "제한 없음"], ["계약방법", esc(b.contract_method)]]
    .filter(([, v]) => v).map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join("");
  const org = b.dminstt || b.org;
  const relatedHtml = (related.length ? `<section class="card"><h2>비슷한 진행 중 공고</h2>${bidList(related)}</section>` : "")
    + (relatedOrg.length ? `<section class="card"><h2>${esc(org)}의 다른 진행 중 공고</h2>${bidList(relatedOrg)}</section>` : "");
  // 마감 후 30일이 지나면 원문 일부가 정리되어 내용이 얇아지므로 색인에서 뺀다 (sitemap 기준과 같다)
  const stale = state === "closed" && b.clse_dt < kstNowStr(new Date(Date.now() - 30 * 864e5));
  const cta = `<section class="card cta">
    <div><h2>${b.category ? "이런 공고를 놓치지 않으려면" : "이런 공고를 매일 아침 메일로 받으세요"}</h2>
      <p>${b.category ? `"${esc(b.category)}" 같은 조건을 저장하면 새 공고를 매일 아침 메일로 보내드립니다.` : "키워드·지역·금액 조건을 저장하면 맞는 공고만 골라 보내드립니다."}</p>
      ${termsList(Number(env.PRICE || 9900), Number(env.PAY_DAYS || 30), Number(env.TRIAL_DAYS || 7))}</div>
    <a class="btn big" href="${esc(alertsHref)}" rel="nofollow">무료 알림 받기</a>
  </section>`;
  const body = `
  <nav class="crumb" aria-label="현재 위치"><a href="/">공고 검색</a> › <a href="/kind/${encodeURIComponent(b.kind)}">${esc(b.kind)}</a>${b.category ? ` › <a href="/c/${encodeURIComponent(b.category)}">${esc(b.category)}</a>` : ""} › <span>${esc(b.name.slice(0, 30))}</span></nav>
  ${practiceNote}${banner}${X.banner}
  <section class="card">
    <div class="meta">${X.src ? `<span class="src-tag">${esc(X.src.label)}</span>` : ""}<a class="tag" href="/kind/${encodeURIComponent(b.kind)}">${esc(b.kind)}</a>${esc(b.ntce_kind)} · 공고번호 ${esc(b.no)}-${esc(b.ord)}</div>
    <h1>${esc(b.name)}</h1>
    <p class="due-line">${ddBadge(b.clse_dt, true)} <span class="muted">${esc(b.dminstt || b.org)}</span></p>
    <div class="sum">${sum}</div>
    <p class="btns">${X.src ? (X.src.url ? `<a class="btn navy" href="${esc(X.src.url)}" target="_blank" rel="noopener nofollow">기관 원문 보기<span class="sr"> (새 창)</span> <span aria-hidden="true">↗</span></a>` : "") : /^https?:\/\//i.test(b.url || "")
      ? `<a class="btn navy" href="${esc(b.url)}" target="_blank" rel="noopener nofollow">나라장터 원문 공고 보기<span class="sr"> (새 창)</span> <span aria-hidden="true">↗</span></a>`
      : `<a class="btn navy" href="https://www.g2b.go.kr" target="_blank" rel="noopener nofollow">나라장터에서 공고번호 ${esc(b.no)} 검색<span class="sr"> (새 창)</span> <span aria-hidden="true">↗</span></a>`}${open ? ` <a class="btn ghost" href="${esc(alertsHref)}" rel="nofollow">비슷한 공고 알림 받기</a>` : ""}${X.ai ? ` ${X.ai}` : ""}${X.sum ? ` ${X.sum}` : ""} <button type="button" class="btn ghost" id="share" data-done="주소를 복사했습니다">공유</button></p>
  </section>
  ${X.elig}
  ${X.sched}
  ${open ? "" : relatedHtml}
  <section class="card">
    <h2>공고 상세</h2>
    <table class="kv">
      ${row("공고기관", esc(b.org))}
      ${row("수요기관", esc(b.dminstt))}
      ${row("추정가격", b.presmpt ? `${n(b.presmpt)}원 (${won(b.presmpt)})` : "")}
      ${row("기초금액", basis ? (basis.multi ? "분류마다 다름 (나라장터 원문 확인)" : `${n(basis.amt)}원${basis.open ? ` <span class="muted">(${esc(basis.open)} 공개, 나라장터 등록값)</span>` : ""}`) : "")}
      ${row("예비가격 범위", basis?.rangeText ? `기초금액의 ${esc(basis.rangeText)}` : "")}
      ${row("배정예산", b.budget ? `${n(b.budget)}원` : "")}
      ${row("계약방법", esc(b.contract_method))}
      ${row("낙찰방법", esc(b.award_method))}
      ${row("낙찰하한율", b.lwlt_rate ? `${b.lwlt_rate}%` : "")}
      ${row("참가가능지역", regionLinks)}
      ${row("업종(면허) 제한", esc(b.licenses))}
      ${row("분류", b.category ? `<a href="/c/${encodeURIComponent(b.category)}">${esc(b.category)}</a>` : "")}
      ${row("공고일시", esc(b.ntce_dt))}
      ${row("입찰참가자격 등록마감", esc(raw.bidQlfctRgstDt))}
      ${row("입찰개시", esc(raw.bidBeginDt))}
      ${row("입찰마감", esc(b.clse_dt))}
      ${row("개찰일시", esc(b.openg_dt))}
      ${row("담당 부서 전화", esc(raw.ntceInsttOfclTelNo))}
    </table>
  </section>
  ${X.calc}
  ${X.attach}${X.check}${X.stats}
  ${adSlot(env)}
  ${cta}
  ${open ? relatedHtml : ""}`;
  // 구조화 데이터의 단계는 화면의 현재 위치 표시와 같게 둔다
  const steps = [["공고 검색", "/"], [b.kind, `/kind/${encodeURIComponent(b.kind)}`], ...(b.category ? [[b.category, `/c/${encodeURIComponent(b.category)}`]] : []), [b.name, ""]];
  const crumbs = env.ORIGIN ? { "@context": "https://schema.org", "@type": "BreadcrumbList",
    itemListElement: steps.map(([t, href], i) => ({ "@type": "ListItem", position: i + 1, name: t, ...(href ? { item: env.ORIGIN + href } : {}) })) } : null;
  return layout(env, {
    title: `${practice ? "[연습용] " : ""}${b.name} - ${org} ${b.kind} 입찰공고 | 입찰알리미`,
    desc: [practice ? "연습용 공고(가상입찰)" : "", `${org} ${b.kind} 입찰공고`, b.presmpt ? `추정가격 ${won(b.presmpt)}` : "", b.clse_dt ? `입찰마감 ${b.clse_dt.slice(0, 16)}` : "", b.contract_method, b.regions ? `참가 지역 ${b.regions}` : ""].filter(Boolean).join(" · "),
    body, jsonld: crumbs,
    // [출시 4] 하한가 범위 계산 카드가 있으면 그 화면 스크립트와 CSS 만 더 싣는다
    ...(X.calc ? { scripts: ["/calc.js"] } : {}), extraCss: (X.calc ? CALC_CSS : "") + (X.check ? CHECK_CSS : ""),
    // 정정 전 차수는 최신 차수를 대표 주소로, 취소 공고와 마감 후 30일이 지난 공고는 색인 제외
    // 연습용 공고도 색인 제외
    canonical: state === "canceled" || stale || practice ? "" : `/bid/${encodeURIComponent(latestId)}`, noindex: state === "canceled" || stale || practice,
  });
}

// 화면에서 실행되는 스크립트는 이 파일 하나(/app.js)뿐이다. 페이지 안에는 실행 스크립트를 넣지 않는다 (CSP script-src 'self').
// 서버 값은 data-* 속성으로 넘긴다: #subform[data-action][data-new], #pay[data-sub], [data-recheck], [data-clean-url]
export const APP_JS = String.raw`(() => {
  const $ = (id) => document.getElementById(id);
  const num = (v) => Number(String(v || "").split(".")[0].replace(/[^0-9]/g, "")) || 0;
  const eok = (m) => !m ? "" : m >= 1e4 ? "= " + (m / 1e4).toLocaleString("ko-KR", { maximumFractionDigits: 2 }) + "억원" : "= " + m.toLocaleString("ko-KR") + "만원";
  // 움직임 (시안 A): 움직임 줄이기 설정이면 아무것도 하지 않는다 (CSS 의 최종 모습이 그대로 보인다).
  // 숨겨 두는 상태는 html.motion 과 이 스크립트가 붙이는 rv 클래스가 함께 있을 때만 걸리므로, 스크립트가 없거나 실패해도 내용은 다 보인다.
  try {
    const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const motion = !reduce && "IntersectionObserver" in window;
    if (motion) {
      document.documentElement.classList.add("motion");
      const onView = (el, fn, threshold) => {
        const io = new IntersectionObserver((es) => { es.forEach((e) => { if (e.isIntersecting) { io.unobserve(e.target); fn(e.target); } }); }, { threshold: threshold || 0.2, rootMargin: "0px 0px -6% 0px" });
        io.observe(el);
      };
      const inView = (el) => { const r = el.getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0; };

      // 첫 화면 무대: 공고 더미가 펼쳐지고 → 조건 쪽지 → 조건 밖은 바구니로 → 맞는 공고에 관인 → 오전 7:00 봉투
      const stage = $("stage");
      if (stage) {
        const T = 4.4, outs = stage.querySelectorAll(".sheet.out").length, total = +stage.dataset.total || 0;
        const cnt = $("stage-count"), out = $("stage-out"), replay = $("replay");
        let timers = [];
        const run = () => {
          timers.forEach(clearTimeout); timers = [];
          stage.classList.remove("play"); stage.classList.add("rewind"); void stage.offsetWidth; stage.classList.remove("rewind"); stage.classList.add("play");
          if (cnt) cnt.textContent = String(total);
          if (out) out.textContent = "0";
          for (let i = 0; i < outs; i++) timers.push(setTimeout(() => { if (cnt) cnt.textContent = String(total - i - 1); if (out) out.textContent = String(i + 1); }, (T * 0.36 + i * 0.08) * 1000));
          if (replay) { replay.hidden = true; timers.push(setTimeout(() => { replay.hidden = false; }, T * 1000 + 300)); }
        };
        if (cnt) cnt.textContent = String(total);
        if (out) out.textContent = "0";
        onView(stage, run, 0.35);
        if (replay) replay.addEventListener("click", run);
      }

      // 장부 줄: 화면 아래 줄은 스크롤해 들어올 때 나타나며 관인이 찍히고, 처음부터 보이는 줄은 관인만 찍힌다
      let batch = 0, frame = 0;
      document.querySelectorAll("a.bid").forEach((row, i) => {
        if (inView(row)) { row.style.setProperty("--i", String(Math.min(i, 10))); row.classList.add("stamp"); return; }
        row.classList.add("rv");
        onView(row, (t) => {
          if (!frame) frame = requestAnimationFrame(() => { batch = 0; frame = 0; });
          t.style.setProperty("--i", String(batch++));
          t.classList.add("in");
        }, 0.15);
      });

      // 공고 상세의 D-day 도장, 이용 방법의 결재 도장
      const dd = document.querySelector(".dd.lg");
      if (dd) dd.classList.add("stamp");
      document.querySelectorAll(".gyeoljae").forEach((g) => { g.classList.add("rv"); onView(g, (t) => t.classList.add("in"), 0.3); });

      // 아침 메일 예시: 시계가 06:58 → 07:00 으로 가면 편지가 올라온다
      const fig = document.querySelector(".letter-fig"), clock = $("clock");
      if (fig) {
        fig.classList.add("rv");
        if (clock) clock.textContent = "06:58";
        onView(fig, (t) => {
          t.classList.add("in");
          if (clock) { setTimeout(() => { clock.textContent = "06:59"; }, 250); setTimeout(() => { clock.textContent = "07:00"; }, 550); }
        }, 0.2);
      }
    }
  } catch (e) { document.documentElement.classList.remove("motion"); }

  for (const id of ["min_amt", "max_amt"]) { const el = $(id), h = $(id + "_h"); if (!el || !h) continue; const up = () => { h.textContent = eok(num(el.value)); }; el.addEventListener("input", up); up(); }

  // 알림 신청(data-new="1") · 조건 저장(data-new="0")
  const form = $("subform");
  if (form) {
    const isNew = form.dataset.new === "1";
    // 신청 폼에 처음 손을 댄 순간 한 번만 알린다 (어느 단계에서 그만두는지 보기 위한 집계, 입력 내용은 보내지 않는다)
    if (isNew && navigator.sendBeacon) form.addEventListener("focusin", () => { navigator.sendBeacon("/api/e", JSON.stringify({ n: "form_started" })); }, { once: true });
    form.onsubmit = async (e) => {
      e.preventDefault();
      const f = new FormData(form), msg = $("msg"), btn = $("submit"), label = btn.textContent;
      const say = (cls, html) => { msg.className = "notice " + cls; msg.innerHTML = html; };
      const bad = (el, text) => { say("err", text); const box = el.closest("details"); if (box) box.open = true; el.setAttribute("aria-invalid", "true"); const d = el.getAttribute("aria-describedby") || ""; if (!d.includes("msg")) el.setAttribute("aria-describedby", (d + " msg").trim()); el.focus(); el.addEventListener("input", () => el.removeAttribute("aria-invalid"), { once: true }); };
      if (!String(f.get("keywords") || "").trim()) return bad(form.keywords, "키워드를 하나 이상 입력해 주세요.");
      const min = num(f.get("min_amt")), max = num(f.get("max_amt"));
      if (min && max && min > max) return bad(form.min_amt, "최소 추정가격이 최대 추정가격보다 큽니다.");
      if (isNew) {
        if (!form.email.checkValidity()) return bad(form.email, "이메일 주소를 확인해 주세요.");
        const a = ["agree", "agree2"].map((i) => $(i)).find((x) => !x.checked);
        if (a) { say("err", "이용약관과 개인정보 수집·이용에 동의해 주세요."); a.focus(); return; }
      }
      const data = { email: f.get("email"), keywords: f.get("keywords"), excludes: f.get("excludes"), kinds: f.getAll("kinds").join(","),
        region: f.get("region"), min_amt: min * 1e4, max_amt: max * 1e4,
        detail: 1, methods: f.getAll("methods").join(","), sigungu: f.get("sigungu") || "", lic: f.get("lic") || "", lic_complete: f.get("lic_complete") ? 1 : 0, elig: f.get("elig") ? 1 : 0, freq: f.get("freq") === "3" ? 3 : 1 };
      btn.disabled = true; btn.textContent = "처리 중…";
      const r = await fetch(form.dataset.action, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data) }).then((r) => r.json()).catch(() => ({}));
      let out = r.message || r.error || "연결에 문제가 있습니다. 잠시 후 다시 시도해 주세요.";
      if (r.ok && r.preview != null) out += "<br>지금 조건에 맞는 진행 중 공고: <b>" + Number(r.preview) + "건</b>" + (r.preview === 0 ? " (키워드를 넓히면 더 많은 공고를 받을 수 있습니다)" : "");
      say(r.ok ? (isNew ? "warnbox" : "ok") : "err", out);
      // 관리 페이지: 저장한 받는 횟수를 위쪽 상태 줄에도 바로 반영한다 (새로고침 전까지 예전 값이 보이지 않게)
      const fnow = $("freq-now"), fnext = $("freq-next"), fck = form.querySelector('input[name="freq"]:checked');
      if (r.ok && !isNew && fck) {
        if (fnow) fnow.textContent = "받는 횟수: " + fck.parentNode.textContent.trim();
        if (fnext) fnext.textContent = fnext.getAttribute("data-n" + (data.freq === 3 ? 3 : 1)) || fnext.textContent;
      }
      btn.textContent = label;
      if (r.ok && isNew) { btn.className = "btn ghost"; btn.textContent = "메일이 안 왔나요? 다시 보내기"; setTimeout(() => { btn.disabled = false; }, 30000); } else btn.disabled = false;
    };
    // 면허 이름 찾아 넣기: 목록에서 고른 이름을 '보유 면허' 칸 끝에 덧붙인다 (이미 있으면 넣지 않는다)
    const la = $("lic_add"), lic = $("lic");
    if (la && lic) la.addEventListener("change", () => { const v = la.value.trim(); if (!v) return; const cur = lic.value.split(",").map((x) => x.trim()).filter(Boolean); if (!cur.includes(v)) cur.push(v); lic.value = cur.join(", "); la.value = ""; });
    if (isNew && form.email) {
      const TYPO = {"gmial.com":"gmail.com","gmai.com":"gmail.com","gmail.con":"gmail.com","gmail.co":"gmail.com","naver.con":"naver.com","naver.co":"naver.com","naber.com":"naver.com","hanmail.com":"hanmail.net","daum.com":"daum.net","nate.net":"nate.com"};
      const M = $("msg");
      form.email.addEventListener("blur", () => { const [l, d] = form.email.value.trim().toLowerCase().split("@"); if (l && TYPO[d]) { M.className = "notice warnbox"; M.textContent = "혹시 " + l + "@" + TYPO[d] + " 아닌가요? 맞다면 주소를 고쳐 주세요."; } });
    }
  }

  // 결제 버튼 (관리 페이지). 테스트 결제창의 id="pay" 버튼에는 data-sub 가 없어 걸리지 않는다
  const pay = $("pay");
  if (pay && pay.dataset.sub) pay.onclick = async () => {
    const m = $("paymsg"), label = pay.textContent;
    const phone = $("phone").value.replace(/\D/g, "");
    if (!/^01\d{8,9}$/.test(phone)) { m.className = "notice err"; m.textContent = "휴대폰 번호를 확인해 주세요. (예: 01012345678)"; $("phone").focus(); return; }
    pay.disabled = true; pay.textContent = "결제창을 여는 중…"; m.className = "notice"; m.textContent = "";
    const r = await fetch("/api/order", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sub: pay.dataset.sub, phone }) }).then((r) => r.json()).catch(() => ({}));
    if (r.payurl) { location.href = r.payurl; return; }
    m.className = "notice err"; m.textContent = r.error || "연결에 문제가 있습니다. 잠시 후 다시 시도해 주세요."; pay.disabled = false; pay.textContent = label;
  };

  // 휴대폰·PC 바로 알림 (관리 페이지). 알림 권한은 [이 기기에서 켜기]를 누른 뒤에만 묻는다. 서비스 워커도 그때 처음 등록한다
  const pu = $("push");
  if (pu) (async () => {
    const m = $("push-msg"), no = $("push-no"), onBtn = $("push-on"), offBtn = $("push-off"), box = (id, v) => { $(id).hidden = !v; };
    const say = (cls, t) => { m.className = "notice " + cls; m.textContent = t; };
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    if (!("serviceWorker" in navigator && "PushManager" in window && "Notification" in window && window.isSecureContext)) { no.textContent = ios ? no.dataset.ios : no.dataset.no; no.hidden = false; return; }
    const post = (path, d) => fetch(pu.dataset.api + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(d) }).then((r) => r.json()).catch(() => ({}));
    const back = (q) => { location.replace(pu.dataset.back + "?push=" + q + "&r=" + Date.now() + "#push-card"); };
    const NET = "연결에 문제가 있습니다. 잠시 후 다시 시도해 주세요.", DENIED = "이 브라우저에서 이 사이트의 알림이 차단되어 있습니다. 브라우저 설정에서 알림을 허용으로 바꾼 뒤 이 페이지를 새로고침해 주세요.";
    const key = Uint8Array.from(atob(pu.dataset.key.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
    const hex = async (s) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))), (b) => b.toString(16).padStart(2, "0")).join("");
    // 서버의 열쇠가 바뀌었으면 예전 열쇠로 켠 것은 쓸 수 없다
    const sameKey = (s) => { const k = s.options && s.options.applicationServerKey; if (!k) return true; const a = new Uint8Array(k); return a.length === key.length && a.every((x, i) => x === key[i]); };
    let cur = null;
    try {
      const reg = await navigator.serviceWorker.getRegistration("/");
      cur = reg ? await reg.pushManager.getSubscription() : null;
    } catch (e) {}
    const li = cur && sameKey(cur) ? document.querySelector('[data-dev="' + (await hex(cur.endpoint)).slice(0, 16) + '"]') : null;
    if (li) li.querySelector("[data-me]").textContent = "(지금 이 기기)";
    box("push-offbox", !!li); box("push-onbox", !li || !!li.querySelector(".warn"));
    if (Notification.permission === "denied") say("warnbox", DENIED);
    onBtn.onclick = async () => {
      const label = onBtn.textContent;
      onBtn.disabled = true; onBtn.textContent = "켜는 중…"; say("", "");
      try {
        const p = await Notification.requestPermission();
        if (p !== "granted") { say("warnbox", p === "denied" ? DENIED : "알림을 허용해야 켤 수 있습니다. 단추를 다시 누르고 [허용]을 골라 주세요."); return; }
        const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
        await navigator.serviceWorker.ready;
        let s = await reg.pushManager.getSubscription();
        if (s && !sameKey(s)) { await s.unsubscribe(); s = null; }
        if (!s) s = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
        const j = s.toJSON(), r = await post("", { endpoint: s.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth });
        if (r.ok) { back((r.moved ? "moved" : "on") + (r.bound ? "&b=1" : "")); return; }
        say("err", r.error || NET);
      } catch (e) { say("err", "이 브라우저에서 알림을 켜지 못했습니다. 비공개(시크릿) 창이면 일반 창에서 다시 시도해 주세요."); }
      finally { onBtn.disabled = false; onBtn.textContent = label; }
    };
    offBtn.onclick = async () => {
      offBtn.disabled = true;
      const r = await post("-del", { endpoint: cur.endpoint });
      if (!r.ok) { say("err", r.error || NET); offBtn.disabled = false; return; }
      try { await cur.unsubscribe(); } catch (e) {}
      back("off");
    };
  })();

  // 공유 버튼 (공고 상세): 휴대폰은 기본 공유 창, 그 밖에는 주소 복사. 공유 주소에는 출처 표시(src=share)를 붙인다
  const share = $("share");
  if (share) share.onclick = async () => {
    const u = location.origin + location.pathname + "?src=share";
    if (navigator.share) { try { await navigator.share({ title: document.title, url: u }); } catch (e) {} return; }
    try { await navigator.clipboard.writeText(u); share.textContent = share.dataset.done; }
    catch (e) { window.prompt("아래 주소를 복사해 주세요", u); }
  };

  // 결제 확인 중: 4초 간격으로 5번까지 다시 확인
  if (document.querySelector("[data-recheck]")) { const u = new URL(location), r = +u.searchParams.get("r") || 0; if (r < 5) setTimeout(() => { u.searchParams.set("r", r + 1); location.replace(u); }, 4000); }
  // 이메일 확인 직후: 주소의 ?welcome=1 을 지워 즐겨찾기에 남지 않게 한다
  if (document.querySelector("[data-clean-url]")) history.replaceState(null, "", location.pathname);
})();
`;

// [낮 발송] 받는 횟수 고르기의 글 (신청 폼·관리 페이지 공통). 낮 메일은 새 소식(새 공고·정정·취소, 서류함 공고의 기초금액)이 있을 때만 가고, 분 단위 시각을 약속하지 않는다
export const FREQ_LABEL = { 1: "하루 1번 (아침 7시)", 3: "하루 3번 (아침 7시 + 낮 12시·오후 4시, 새 소식이 있을 때만)" };
export const FREQ_HINT = "낮 메일은 지난 메일 뒤에 조건에 맞는 새 공고(정정·취소 포함)가 있을 때만 보냅니다. 마감 임박 알림과 서류함 일정은 아침 7시 메일에만 들어갑니다. 발송 시각은 몇 분쯤 늦어질 수 있습니다. 받는 분이 많은 날에는 낮 메일이 다음 발송(오후 4시 또는 다음 날 아침 7시)으로 넘어갈 수 있습니다.";
// [기초금액] 기초금액이 실제로 수집되고 있을 때만 덧붙인다 (has.basis)
export const BASIS_HINT = "서류함에 담은 공고의 기초금액이 새로 등록되거나 바뀌면 새 공고가 없어도 그 소식으로 낮 메일이 갑니다.";
// [투찰 장부] 나라장터 낙찰 자료가 실제로 있을 때만 덧붙인다 (has.awards)
export const RESULT_HINT = "투찰 장부에 적었거나 서류함에서 '참가 예정'·'투찰 완료'로 둔 공고의 낙찰·유찰 결과가 등록되어도 그 소식으로 낮 메일이 갑니다.";
/** 받는 횟수 안내 뒤에 붙는 글: 지금 실제로 되는 것만 */
const freqMore = (h) => `${h.basis ? ` ${BASIS_HINT}` : ""}${h.awards ? ` ${RESULT_HINT}` : ""}`;
// 관리 페이지 상태 줄의 끝 문장 (저장한 뒤 화면에서 바로 바꿀 수 있게 두 가지를 모두 넣어 둔다)
export const FREQ_NEXT = { 1: "조건에 맞는 새 공고가 올라오면 그다음 아침 7시에 보내드립니다", 3: "조건에 맞는 새 공고가 올라오면 그다음 발송(아침 7시·낮 12시·오후 4시) 때 보내드립니다" };
export function subForm(s = {}, action = "subscribe", trial = 7, { lics = [], has = {} } = {}) {
  const kinds = (s.kinds || "물품,용역,공사").split(",");
  const sub = action === "subscribe";
  // [출시 2] 상세 조건: 낙찰방법 묶음, 시·군·구, 보유 면허. 값이 있으면 펼쳐서 보여 준다
  const methods = cleanMethods(s.methods);
  const detailed = !!(methods.length || s.lic || s.sigungu || s.elig);
  const detail = `<details class="more" id="detail"${detailed ? " open" : ""}><summary>낼 수 있는 공고만 받기: 낙찰방법 · 시·군·구 · 보유 면허 (선택)</summary>
    <fieldset class="chk"><legend>받을 낙찰방법</legend>${AWARD_KEYS.map((k) => `<label class="ck"><input type="checkbox" name="methods" value="${k}" ${methods.includes(k) ? "checked" : ""}> ${esc(AWARD_LABEL[k])}</label>`).join("")}
      <span class="hint">하나도 고르지 않으면 모든 공고를 받습니다. 공고에 적힌 낙찰방법 이름으로 나눈 것이며, 이름이 비어 있는 공고는 '그 밖의 방법'에 들어갑니다.</span></fieldset>
    <label for="sigungu">회사 소재지 시·군·구 <span class="hint">위에서 시·도를 고른 경우에만 씁니다. 예: 수원시, 해운대구</span></label>
    <input id="sigungu" name="sigungu" maxlength="20" autocomplete="off" spellcheck="false" value="${esc(s.sigungu || "")}" placeholder="예: 수원시">
    <label for="lic">보유 면허·업종 <span class="hint">쉼표로 여러 개, 최대 ${LIC_MAX}개. 공고의 면허 제한과 이름으로 비교합니다</span></label>
    <input id="lic" name="lic" maxlength="900" autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(s.lic || "")}" placeholder="예: 건물위생관리업, 소독업">
    ${lics.length ? `<label for="lic_add">자주 나오는 면허 이름에서 찾아 넣기 <span class="hint">고르면 위 칸에 덧붙습니다</span></label>
    <input id="lic_add" list="liclist" autocomplete="off" spellcheck="false" placeholder="면허 이름 일부를 입력"><datalist id="liclist">${lics.map((x) => `<option value="${esc(x)}">`).join("")}</datalist>` : ""}
    <p style="margin:10px 0 0"><label class="ck"><input type="checkbox" name="lic_complete" value="1" ${s.lic_complete ? "checked" : ""}> <span>보유 면허를 전부 적었습니다</span></label><br>
    <label class="ck"><input type="checkbox" name="elig" value="1" ${s.elig ? "checked" : ""}> <span>'참가 어려움'으로 판별된 공고는 메일에서 빼기</span></label></p>
    <p class="muted" style="margin:4px 0 0">시·군·구나 면허를 적으면 메일의 공고마다 '참가 가능해 보임 · 확인 필요 · 참가 어려움'과 이유를 붙입니다. 면허가 맞지 않는 공고는 '전부 적었습니다'에 체크한 경우에만 '참가 어려움'으로 보고, 아니면 '확인 필요'로 표시합니다. 실적·신용등급·직접생산·시공능력은 판별하지 않습니다. 공고에 등록된 정보로 만든 참고용이므로 입찰 전에 공고문 원문을 꼭 확인하세요.</p>
  </details>`;
  // [낮 발송] 받는 횟수: 1 = 아침 7시만(기본), 3 = 아침 7시 + 낮 12시·오후 4시. 낮 메일은 새 공고가 있을 때만 간다고 적는다
  const f3 = Number(s.freq) === 3;
  const freq = `<fieldset class="chk" id="freq"><legend>받는 횟수</legend>
      <label class="ck"><input type="radio" name="freq" value="1" ${f3 ? "" : "checked"}> ${FREQ_LABEL[1]}</label><br>
      <label class="ck"><input type="radio" name="freq" value="3" ${f3 ? "checked" : ""}> ${FREQ_LABEL[3]}</label>
      <span class="hint">${FREQ_HINT}${freqMore(has)}</span></fieldset>`;
  // 신청 폼에서는 선택 항목(제외 키워드·구분·금액)을 접어 두고, 값이 미리 채워져 있으면 펼쳐서 보여 준다
  const narrowed = !!(s.excludes || s.min_amt || s.max_amt || (s.kinds && s.kinds !== "물품,용역,공사"));
  const extra = `    <label for="excludes">제외 키워드 <span class="hint">이 단어가 들어간 공고는 빼고 보냅니다 (선택)</span></label>
    <input id="excludes" name="excludes" autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(s.excludes || "")}" placeholder="예: 학교, 교육청">
    <fieldset class="chk"><legend>구분</legend>${KIND_LIST.map((k) => `<label class="ck"><input type="checkbox" name="kinds" value="${k}" ${kinds.includes(k) ? "checked" : ""}> ${k}</label>`).join("")}</fieldset>
    <div class="two">
      <div><label for="min_amt">최소 추정가격 <span class="hint">선택</span></label>
        <span class="unit"><input id="min_amt" name="min_amt" type="text" inputmode="numeric" pattern="[0-9,]*" autocomplete="off" placeholder="1,000" value="${s.min_amt ? Math.round(s.min_amt / 1e4).toLocaleString("ko-KR") : ""}" aria-describedby="min_amt_h"><span aria-hidden="true">만원</span></span>
        <span class="hint" id="min_amt_h"></span></div>
      <div><label for="max_amt">최대 추정가격 <span class="hint">선택</span></label>
        <span class="unit"><input id="max_amt" name="max_amt" type="text" inputmode="numeric" pattern="[0-9,]*" autocomplete="off" placeholder="50,000" value="${s.max_amt ? Math.round(s.max_amt / 1e4).toLocaleString("ko-KR") : ""}" aria-describedby="max_amt_h"><span aria-hidden="true">만원</span></span>
        <span class="hint" id="max_amt_h"></span></div>
    </div>
`;
  return `<form id="subform" novalidate data-action="${sub ? "/api/subscribe" : "/api/sub/" + esc(s.id || "")}" data-new="${sub ? 1 : 0}">
    <label for="keywords">키워드 <span class="req" aria-hidden="true">*</span><span class="hint">쉼표로 여러 개. 공고명·분류·기관명에 하나라도 들어 있으면 알림. 한 항목 안에서 띄어 쓴 단어는 모두 들어 있어야 합니다</span></label>
    <input id="keywords" name="keywords" required autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(s.keywords || "")}" placeholder="예: 청소, 방역, 시설관리">
    ${sub ? "" : extra}
    <label for="region">우리 회사 소재지 <span class="hint">다른 지역 업체만 참가할 수 있는 공고를 빼고 보냅니다</span></label>
    <select id="region" name="region">${["", ...REGIONS].map((r) => `<option value="${r}" ${r === (s.region || "") ? "selected" : ""}>${r || "선택 안 함 (전체 공고 받기)"}</option>`).join("")}</select>
    ${sub ? `<label for="email">받을 이메일 <span class="req" aria-hidden="true">*</span></label><input id="email" name="email" type="email" required autocomplete="email" inputmode="email" spellcheck="false" autocapitalize="off" placeholder="you@company.com">` : ""}
    ${freq}
    ${sub ? `<details class="more"${narrowed ? " open" : ""}><summary>더 좁히기: 제외 키워드 · 구분 · 금액 (선택)</summary>${extra}</details>` : ""}
    ${detail}
    ${sub ? `<p style="margin:12px 0 0"><label class="ck"><input type="checkbox" id="agree" required> <span><a href="/terms" target="_blank" rel="noopener">이용약관</a>에 동의합니다 (필수)</span></label><br>
    <label class="ck"><input type="checkbox" id="agree2" required> <span><a href="/terms#privacy" target="_blank" rel="noopener">개인정보 수집·이용</a>에 동의합니다 (필수)</span></label></p>
    <p class="muted" style="margin:0 0 4px">수집 항목: 이메일 주소 · 목적: 맞춤 공고 알림 발송 · 보유: 수신 중단 시 즉시 삭제</p>` : ""}
    <p class="notice" id="msg" role="status" aria-live="polite"></p>
    <p><button type="submit" class="btn navy${sub ? " big" : ""}" id="submit">${sub ? `${trial}일 무료 체험 시작` : "조건 저장"}</button></p>
    ${sub ? `<p class="muted">카드 등록 없이 이메일만으로 시작합니다. 체험이 끝나면 알림만 멈추고 요금은 청구되지 않습니다.</p>` : ""}
  </form>`;
}

// 홈의 바로가기: 자료가 한 건이라도 있는 것만 보인다 (src/has.js 가 매시 확인). 빈 목록으로 보내지 않는다
export function quickLinks(env) {
  const h = hasOf(env);
  return `${h.ev.nobid ? '<a href="/?ev=nobid" rel="nofollow">최근 유찰 공고</a>' : ""}${h.ev.renotice ? '<a href="/?ev=renotice" rel="nofollow">재공고</a>' : ""}${h.ev.change ? '<a href="/?ev=change" rel="nofollow">최근 정정된 공고</a>' : ""}${["lh", "d2b", "kogas", "bizinfo"].filter((s) => h.src[s]).map((s) => `<a href="/?src=${s}" rel="nofollow">${esc(SRC_LABEL[s])} 공고</a>`).join("")}${h.stats ? '<a href="/stats">낙찰률·경쟁률 통계</a>' : ""}<a href="/ai-proposal">AI 제안서 초안</a>`;
}

// /alerts '받는 것'. 지금 되는 것만 적는다. 항목을 빼거나 바꿀 때는 이 표만 고친다 (HTML 그대로 들어가므로 고정 문구만)
//   need: 이 값이 있으면 hasOf(env)[need] 가 참일 때만 보인다 (자료가 비어 있는 동안에는 약속하지 않는다)
//   withBasis: 기초금액 자료가 실제로 있을 때(has.basis) html 대신 쓰는 글
// [AI 공고 요약] 횟수 안내만 바꿔 쓴다 (무료 체험의 한도가 0 이면 whenPaid)
const SUM_GET = (limit) => `<b>AI 공고 요약</b>: 첨부 파일을 읽어 참가 자격·낼 서류·일정·금액·평가 방법으로 정리하고, 항목마다 원문 문장을 같이 표시. 마감 전이고 첨부가 있는 공고에서 요청할 수 있고 ${limit} (AI가 만든 참고용, 투찰 전 공고문 확인)`;
const PUSH_GET = (basis) => `<b>휴대폰·PC 바로 알림</b>: 관리 페이지에서 켠 기기에 새 공고·정정·취소${basis ? "와 서류함 공고의 기초금액 공개" : ""}를 화면 알림으로 표시. 공고를 받아 온 뒤 보통 한 시간 안에 알리고, 밤 9시부터 아침 7시까지는 모아서 아침에 발송`;
export const ALERT_GETS = [
  { html: "물품·용역·공사 나라장터 공고를 <b>매시간 수집</b>" },
  { html: "키워드·제외어·금액·지역제한으로 걸러 <b>우리 회사 것만</b>" },
  { html: "<b>마감 48시간 전</b> 한 번 더 알림" },
  { html: "원하면 <b>하루 3번 받기</b>: 아침 7시에 더해 낮 12시·오후 4시에도 받기. 낮 메일은 조건에 맞는 새 공고(정정·취소 포함) 같은 새 소식이 있을 때만 발송" },
  { html: "<b>낙찰방법·보유 면허·시·군·구</b> 조건으로 낼 수 있는 공고만 받기. 공고마다 참가자격 판별 결과와 이유를 함께 표시 (참고용, 공고문 우선)" },
  { html: "<b>정정·취소 알림</b>: 받은 공고가 정정되면 마감·금액·첨부처럼 바뀐 항목을 전후로 비교해 알리고, 취소된 공고도 알림" },
  { html: "<b>관심공고 서류함</b>: 담아 둔 공고의 입찰 일정, 달력 구독, 마감 3일·1일 전 다시 알림" },
  { html: "<b>투찰 장부</b>: 내 사정률과 투찰금액을 적어 두고, 개찰 뒤 예정가격·낙찰금액을 적으면 실제 사정률·실제 하한과 비교. 지난 기록 요약과 엑셀용 파일(CSV) 내려받기 (참고용)" },
  { html: "<b>개찰 결과 알림</b>: 장부에 적었거나 서류함에서 '참가 예정'·'투찰 완료'로 둔 공고의 낙찰·유찰 결과가 나라장터에 등록되면 다음 메일에서 한 번 알리고, 장부의 빈칸을 채움. 유찰된 뒤 같은 공고번호의 재입찰·재공고 결과도 알림", need: "awards" },
  { html: PUSH_GET(false), withBasis: PUSH_GET(true), need: "push" },
  { html: SUM_GET("한 달 요청 횟수에 한도가 있음"), whenPaid: SUM_GET("한 달 요청 횟수에 한도가 있음. 새 요청은 이용권을 결제한 뒤부터 되고, 무료 체험 중에는 이미 만들어진 요약만 볼 수 있음"), need: "summary" },
  { html: "<b>준비서류·확인사항 목록</b>: 첨부 파일 이름과 공고에 등록된 자격 항목으로 만든 목록 (참고용, 공고문 우선)" },
  { html: "공고 상세의 <b>투찰 하한가 범위 계산기</b>: 기초금액을 넣으면 공고에 적힌 하한율로 계산 (누구나 무료, 참고용)" },
  { html: "<b>기초금액 자동 채움과 공개 알림</b>: 나라장터에 기초금액이 등록된 공고는 하한가 계산기에 금액·예비가격 범위를 채워 두고, 서류함에 담은 공고는 기초금액이 등록되거나 바뀌면 다음 메일에서 알림 (참고용, 공고문 우선)", need: "basis" },
  { html: '로그인 없이 메일 링크로 조건 변경·수신 중단. 관리 주소를 잃어버리면 <a href="/recover">이메일로 다시 받기</a>' },
  { html: '계정에 연결하면 <b>발주기관 분석</b> 전체: 상위 수주 업체, 최근 개찰 결과, <a href="/agencies">경쟁 적은 기관 찾기</a>', need: "agencies" },
];
//   push: 자료가 아니라 서버 준비(암호화 키)에 달린 기능이라 pushOn 으로 본다
const gotNeed = (env, need) => (need === "push" ? pushOn(env) : hasOf(env)[need] === true);
export const alertGets = (env) => ALERT_GETS.filter((g) => !g.need || gotNeed(env, g.need)).map((g) => `<li>${g.withBasis && hasOf(env).basis ? g.withBasis : g.whenPaid && hasOf(env).summary_paid ? g.whenPaid : g.html}</li>`).join("\n      ");

export function alertsPage(env, pre, { price, payDays, trialDays, sample, kw = "", kwCount = 0, lics = [] }) {
  // 키워드를 달고 들어온 경우(/alerts?q=청소): 그 키워드의 진행 중 공고가 있을 때만 제목·안내·예시를 키워드에 맞춘다
  const byKw = !!(kw && kwCount > 0);
  const carried = [pre.region, pre.kinds, pre.keywords, ...cleanMethods(pre.methods).map((k) => AWARD_LABEL[k])].filter(Boolean);
  const perDay = Math.round(price / payDays);
  const sampleRows = sample.length ? sample : [];
  const subj = `[입찰알리미] ${sampleRows[0] ? esc(sampleRows[0].name.slice(0, 22)) : "청사 시설물 청소용역"}${sampleRows.length > 1 ? ` 외 ${sampleRows.length - 1}건` : ""}`;
  // 아침 메일 예시: 실제 메일과 같은 공고 줄(bidRowHtml)을 편지지 위에 놓는다
  const mail = `<figure class="letter-fig" id="sample" aria-labelledby="sample-cap">
      <div class="letter-desk">
        <p class="clock" aria-hidden="true"><span class="clock-t" id="clock">07:00</span><span>매일 아침 도착</span></p>
        <article class="letter" aria-label="알림 메일 예시">
          <dl class="letter-meta"><dt>보낸 사람</dt><dd translate="no">입찰알리미</dd><dt>받은 시각</dt><dd>오전 7:00</dd>${byKw ? `<dt>내 조건</dt><dd>키워드 ${esc(kw)}</dd>` : ""}<dt>제목</dt><dd class="subj">${subj}</dd></dl>
          <div class="body">${sampleRows.length
            ? `<table style="width:100%;border-collapse:collapse">${sampleRows.map((b) => bidRowHtml(b, "")).join("")}</table>`
            : `<p class="muted">조건에 맞는 공고가 공고명·추정가격·마감일·참가 지역과 함께 이렇게 정리되어 도착합니다.</p>`}</div>
        </article>
      </div>
      <figcaption class="letter-cap" id="sample-cap">${byKw ? `지금 진행 중인 ${esc(kw)} 공고로 만든 예시입니다. 실제 메일에는 내 지역·금액 조건까지 반영됩니다. <a href="/?q=${encodeURIComponent(kw)}" rel="nofollow">${esc(kw)} 공고 ${n(kwCount)}건 모두 보기</a>`
          : sampleRows.length ? "지금 진행 중인 실제 공고로 만든 예시입니다. 실제 메일에는 내 조건에 맞는 공고만 담깁니다." : "알림 메일 예시입니다."}</figcaption>
    </figure>`;
  const faq = [
    ["무료 체험이 끝나면 자동으로 결제되나요?", `아니요. 카드 정보를 받지 않으므로 자동결제가 없습니다. ${trialDays}일 뒤 직접 결제하지 않으면 알림만 멈추고 요금은 청구되지 않습니다.`],
    ["어떤 공고가 오나요?", "나라장터에 올라오는 물품·용역·공사 입찰공고 가운데, 입력한 키워드가 공고명·분류·수요기관명에 들어 있고 금액·지역 조건에 맞는 공고만 보냅니다."],
    ["지역 조건은 어떻게 쓰이나요?", "우리 회사 소재지를 고르면, 다른 지역 업체만 참가할 수 있는 지역제한 공고를 빼고 보냅니다. 지역 제한이 없는 공고는 그대로 받습니다."],
    ["메일은 언제 오나요?", "조건에 맞는 새 공고나 마감이 가까운 공고가 있는 날 아침 7시에 한 번 옵니다. 둘 다 없는 날은 보내지 않습니다. 이미 보내드린 공고는 마감 48시간 안에 들어온 날 아침에 한 번 더 알려드립니다. 받는 횟수를 '하루 3번'으로 고르면 낮 12시와 오후 4시 무렵에도, 지난 메일 뒤에 조건에 맞는 새 공고(정정·취소 포함)가 있을 때만 한 번씩 더 보냅니다. 발송 시각은 몇 분쯤 늦어질 수 있습니다. 아침 메일은 7시부터 차례로 보내므로 받는 분이 많은 날에는 8시 무렵에 도착할 수도 있습니다. 받는 분이 많은 날에는 낮 메일이 다음 발송(오후 4시 또는 다음 날 아침 7시)으로 넘어갈 수 있습니다." + freqMore(hasOf(env))],
    ...(pushOn(env) ? [["휴대폰 알림으로도 받을 수 있나요?", `네. 메일의 관리 페이지에서 [이 기기에서 켜기]를 누르면 앱 설치 없이 휴대폰이나 PC 화면의 알림으로 받습니다. ${PUSH_WHEN} 메일은 그대로 가고, 기기는 5대까지 켤 수 있습니다. 아이폰·아이패드(iOS 16.4 이상)는 관리 페이지를 홈 화면에 추가한 뒤 그 아이콘으로 열어야 켤 수 있습니다.`]] : []),
    ...(hasOf(env).summary ? [["AI 공고 요약은 무엇인가요?", "공고에 붙은 첨부 파일을 AI가 읽고 참가 자격, 낼 서류, 일정, 금액 등으로 나눠 정리한 것입니다. 항목마다 근거가 된 원문 문장과 파일 이름을 같이 보여 드립니다. 공고 화면의 [AI 요약 보기·요청]을 누르면 되고, 보통 몇 분, 만드는 프로그램이 꺼져 있을 때는 더 오래 걸립니다. 한 달에 요청할 수 있는 횟수에는 한도가 있으며 남은 횟수는 요청 화면에 나옵니다." + (hasOf(env).summary_paid ? " 새 요청은 이용권을 결제한 뒤부터 되고, 무료 체험 중에는 이미 만들어진 요약만 볼 수 있습니다." : "") + " AI가 만든 글이라 틀릴 수 있으니 투찰 전에 공고문 원문을 확인하세요."]] : []),
    ["조건을 바꾸거나 그만 받으려면요?", "메일 하단의 관리 페이지 링크에서 언제든 조건을 바꾸거나 [알림 수신 중단]을 누르면 됩니다. 로그인·비밀번호가 없습니다."],
    ["관리 페이지 주소를 잃어버렸어요.", '<a href="/recover">관리 주소 다시 받기</a>에 신청할 때 쓴 이메일 주소를 넣으면, 그 주소로 관리 주소를 다시 보내드립니다.'],
    ["환불이 되나요?", `결제 후 7일 이내에 요청하시면 남은 기간을 일할 계산해 환불합니다. 자세한 내용은 환불정책을 확인하세요.`],
    ["나라장터에서 직접 보면 되지 않나요?", "매일 직접 검색하면 됩니다. 입찰알리미는 그 반복 작업을 대신해, 저장한 조건(키워드·소재지·금액)에 맞는 공고만 추려서 아침마다 보내드리는 서비스입니다. 업종(면허)·실적 같은 참가 자격은 등록된 정보로 미리 가려 볼 뿐 확정이 아니므로 공고 원문에서 확인해야 하고, 입찰 참가 자체는 나라장터에서 하셔야 합니다."],
  ];
  const body = `
  <section class="hero split a-hero">
    <div>
    <h1>${kw ? `${esc(kw)} 입찰공고, 매일 아침 7시 메일로 받으세요` : "매일 아침 7시, 우리 회사 조건에 맞는 새 공고만"}</h1>
    <p class="lead">${byKw ? `지금 진행 중인 ${esc(kw)} 관련 나라장터 공고가 ${n(kwCount)}건 있습니다. ` : ""}키워드·소재지·금액을 한 번 저장해 두면, 새로 올라온 나라장터 공고 가운데 조건에 맞는 것만 추려 보내드립니다. 마감 48시간 전에는 한 번 더 알려드립니다.</p>
    <p class="statline"><span><em>처음 ${trialDays}일</em>무료</span><span><em>카드 등록</em>없음</span><span><em>자동결제</em>없음</span><span><em>이후 요금</em>${payDays}일 ${n(price)}원</span></p>
    <div class="actions"><a class="btn" href="#start">알림 조건 저장하기</a><a class="text" href="#sample">어떤 메일이 오나요</a></div>
    </div>
    ${mail}
  </section>
  <section class="sec-alt bleed" id="start">
    <div class="signup">
      <div class="signup-copy">
        <h2>알림 조건 저장하기</h2>
        <p>필수는 키워드와 이메일 두 가지입니다. 나머지는 나중에 바꿀 수 있습니다.</p>
        ${carried.length ? `<p class="notice ok">검색하신 조건(${carried.map(esc).join(" · ")})을 미리 채워 두었습니다. 이메일만 넣으면 됩니다.</p>` : ""}
      </div>
      <div>${subForm(pre, "subscribe", trialDays, { lics, has: hasOf(env) })}</div>
    </div>
  </section>
  <section class="sec">
    <h2>받는 것</h2>
    <ul class="gets">
      ${alertGets(env)}
    </ul>
  </section>
  <section class="sec" id="how">
    <h2>이용 방법</h2>
    ${howSteps([["조건 입력 (1분)", "1분", "키워드, 회사 소재지, 금액 범위를 입력하고 이메일을 확인합니다."], ["아침 7시에 메일 도착", "07:00", "조건에 맞는 새 공고가 있는 날만 보냅니다. 공고명·금액·마감일·참가 지역이 한눈에 보입니다."], ["원문 확인 후 입찰", "원문<br>확인", "메일에서 공고를 누르면 상세 내용과 나라장터 원문 링크로 바로 이동합니다."]])}
  </section>
  <section class="sec" id="price">
    <h2>요금</h2>
    <div class="price-grid">
      <div class="statement">
        <h3>맞춤 알림 이용권</h3>
        <dl class="st-rows">
          <div><dt>처음 ${trialDays}일</dt><dd><b>무료</b>, 카드 등록 없음</dd></div>
          <div><dt>결제 방식</dt><dd><b>자동결제 없음</b>: 필요할 때만 ${payDays}일씩 결제</dd></div>
          <div><dt>기간 연장</dt><dd>남은 기간이 있을 때 결제하면 그 뒤에 ${payDays}일이 더해짐</dd></div>
          <div><dt>환불</dt><dd>결제 후 7일 이내 요청 시 남은 기간 일할 환불</dd></div>
        </dl>
        <div class="st-total"><span class="lbl">${payDays}일 이용료</span><span class="amt">${n(price)}<small>원</small></span><span class="st-day">하루 약 ${n(perDay)}원</span></div>
        <a class="btn navy" href="#start">${trialDays}일 무료로 시작하기</a>
      </div>
      <div class="price-side">
        <h3>공고 검색은 계속 무료입니다</h3>
        <p>알림 없이도 <a href="/">공고 검색</a>과 공고 상세 페이지는 누구나 무료로 이용할 수 있습니다. 유료 이용권은 매일 아침 맞춤 메일과 마감 임박 알림에 대한 요금입니다.${hasOf(env).agencies ? " 이용 기간(무료 체험 포함)에는 로그인한 계정에서 발주기관 분석의 전체 내용도 볼 수 있습니다." : ""}</p>
      </div>
    </div>
  </section>
  <section class="sec" id="faq">
    <h2>자주 묻는 질문</h2>
    <div class="faqs">${faq.map(([a, b]) => `<details class="faq"><summary>${a}</summary><p>${b}</p></details>`).join("")}</div>
  </section>`;
  return layout(env, {
    title: "나라장터 입찰공고 맞춤 알림 - 매일 아침 이메일 | 입찰알리미",
    desc: `키워드·지역·금액 조건에 맞는 나라장터 입찰공고만 매일 아침 7시 이메일로 받아보세요. ${trialDays}일 무료, 카드 등록·자동결제 없음. 이후 ${payDays}일 ${n(price)}원.`,
    // 주소에 붙은 키워드가 제목에 그대로 들어가는 화면은 색인하지 않는다 (대표 주소는 키워드 없는 /alerts 하나)
    body, canonical: kw ? "" : "/alerts", noindex: !!kw,
    jsonld: { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: faq.map(([a, b]) => ({ "@type": "Question", name: a, acceptedAnswer: { "@type": "Answer", text: b } })) },
  });
}

export function managePage(env, s, matched, { price, payDays, paid, welcome, lastOrder, hasPaid, lics = [], savedCount = 0, ledgerCount = 0, boundOther = "", pushHtml = "", since = 0 }) {
  const nowMs = Date.now();
  const active = !!(s.paid_until && Date.parse(s.paid_until) > nowMs);
  const daysLeft = active ? Math.ceil((Date.parse(s.paid_until) - nowMs) / 864e5) : 0;
  const until = s.paid_until ? kstNowStr(new Date(s.paid_until)).slice(0, 10) : "";
  const soonStr = kstNowStr(new Date(nowMs + 2 * 864e5));
  const closing = matched.filter((b) => b.clse_dt && b.clse_dt <= soonStr).length;
  const urgent = !active || daysLeft <= 3; // 결제 카드를 맨 위로 올릴지
  // [낮 발송] 받는 횟수와 마지막 메일(아침·낮 가운데 나중 것)
  const f3 = Number(s.freq) === 3;
  const lastMail = s.day_sent && s.day_sent > (s.last_sent || "") ? s.day_sent : s.last_sent;
  const status = !s.confirmed
    ? `<p class="notice warnbox"><b>이메일 확인 전입니다.</b> ${esc(s.email)} 메일함(스팸함 포함)에서 확인 버튼을 눌러야 알림이 시작됩니다.</p>`
    : active
      ? `<p class="notice ${daysLeft <= 3 ? "warnbox" : "ok"}"><b>${hasPaid ? "이용 중" : "무료 체험 중"} · ${daysLeft}일 남음</b> (${esc(until)}까지) · 자동결제 없음${s.sent_bids > 0 ? ` · 지금까지 메일로 보낸 공고 ${n(s.sent_bids)}건` : ""}${daysLeft <= 3 ? "<br>지금 연장해도 남은 기간 뒤에 " + payDays + "일이 더해집니다." : ""}<br>${lastMail ? `마지막 메일 ${esc(kstNowStr(new Date(lastMail)).slice(5, 10))}` : "아직 보낸 메일 없음"} · <span id="freq-now">받는 횟수: ${esc(FREQ_LABEL[f3 ? 3 : 1])}</span> · <span id="freq-next" data-n1="${esc(FREQ_NEXT[1])}" data-n3="${esc(FREQ_NEXT[3])}">${esc(FREQ_NEXT[f3 ? 3 : 1])}</span></p>`
      : s.paid_until
        ? `<p class="notice err"><b>이용 기간이 끝나 알림이 멈췄습니다.</b> 지금 조건에 맞는 진행 중 공고가 ${matched.length}건${closing ? `, 그중 ${closing}건은 48시간 안에 마감` : ""}입니다. 연장하면 다음 아침부터 다시 보내드립니다.</p>`
        : `<p class="notice warnbox"><b>이 이메일은 무료 체험을 이미 사용했습니다.</b> 결제하면 알림이 시작됩니다.</p>`;
  const paidBanner = !paid ? "" : lastOrder === "paid"
    ? '<p class="notice ok"><b>결제가 확인되었습니다. 감사합니다.</b> 이용 기간이 연장되었습니다.</p>'
    : `<p class="notice" data-recheck="1">결제를 확인하고 있습니다. 20초쯤 자동으로 다시 확인합니다. 그 뒤에도 바뀌지 않으면 1~2분 뒤 새로고침해 주세요. 결제를 취소했다면 이 안내는 무시하셔도 됩니다.</p>`;
  // 방금 이메일 확인을 마친 사람에게만 보이는 안내. 주소의 ?welcome=1 은 바로 지워 즐겨찾기에 남지 않게 한다
  const welcomeBanner = welcome && active && !hasPaid ? `<div class="notice ok" data-clean-url="1"><b>알림이 시작되었습니다.</b> ${f3 ? "조건에 맞는 새 공고가 있으면 다음 발송(아침 7시·낮 12시·오후 4시) 때 첫 메일이 갑니다. 없을 때는 보내지 않습니다." : "조건에 맞는 새 공고가 있으면 다음 아침 7시에 첫 메일이 갑니다. 없는 날은 보내지 않습니다."}<br>${matched.length
    ? `지금 조건에 맞는 진행 중 공고가 <b>${matched.length}건</b> 있습니다. <a href="#now">바로 보기 ↓</a>`
    : "지금은 조건에 맞는 진행 중 공고가 없습니다. 아래에서 키워드를 하나 더 넣어 두면 받을 공고가 늘어납니다."}<br>방금 보낸 "알림 시작 · 내 관리 링크 (보관용)" 메일에 이 페이지 주소가 들어 있습니다. 지우지 말고 보관해 주세요.</div>` : "";
  // 잠시 멈춤: 알림 메일(아침·낮)을 쉬고 이용 기간은 그대로 지나간다
  const paused = active && !!(s.paused_until && Date.parse(s.paused_until) > nowMs);
  const pauseEnd = paused ? kstNowStr(new Date(Math.min(Date.parse(s.paused_until), Date.parse(s.paid_until)))).slice(0, 10) : "";
  const pausedBanner = paused ? `<div class="notice warnbox"><b>알림 메일을 잠시 멈춘 상태입니다</b> (${esc(pauseEnd)}까지). 멈춘 동안에도 이용 기간은 그대로 지나가며 늘어나지 않습니다.
    <form method="post" action="/resume/${esc(s.id)}" style="margin:8px 0 0"><button class="btn ghost" id="resume">지금 다시 받기</button></form></div>` : "";
  const formCard = `<section class="card"><h2>알림 조건</h2>${subForm(s, "update", 7, { lics, has: hasOf(env) })}</section>`;
  const listCard = `<section class="card" id="now"><h2>지금 조건에 맞는 진행 중 공고 <span class="muted">${matched.length}건${matched.length > 30 ? " 중 마감 임박 30건" : ""}</span></h2>
    ${bidList(matched.slice(0, 30)) || '<p class="muted">지금은 조건에 맞는 진행 중 공고가 없습니다. 키워드를 넓히거나 제외 키워드를 줄여 보세요.</p>'}</section>`;
  const listFirst = !!welcomeBanner && matched.length > 0;
  // [바로 알림] 알림을 눌러 들어온 경우: 지난번 알림 뒤에 올라온 공고를 먼저 보여 준다
  const sinceKst = since ? kstNowStr(new Date(since)) : "", fresh = since ? matched.filter((b) => String(b.first_seen || "") > sinceKst) : [];
  const freshCard = since ? `<section class="card" id="fresh"><h2>새로 올라온 공고 <span class="muted">${fresh.length}건</span></h2>
    <p class="muted">${esc(sinceKst.slice(5, 16))} 뒤에 들어온 공고(정정 포함) 가운데 지금 조건에 맞고 아직 마감되지 않은 것입니다. 취소된 공고와 서류함 소식은 여기에 없습니다.${s.elig ? " '참가 어려움'으로 판별되어 알림에서 뺀 공고가 섞여 있을 수 있습니다." : ""}</p>
    ${bidList(fresh.slice(0, 50)) || '<p class="muted">보여 드릴 공고가 없습니다. 그사이 마감되었거나 조건을 바꾸셨을 수 있습니다.</p>'}</section>` : "";
  // [출시 5] 관심공고 서류함과 투찰 장부로 가는 카드 (이메일 확인을 마친 구독만)
  const savedCard = s.confirmed ? `<section class="card" id="saved-card"><h2>내 서류함 <span class="muted">${n(savedCount)}건</span></h2>
    <p>관심 있는 공고를 담아 두면 투찰 마감 3일 전과 1일 전에 아침 메일 맨 위에서 다시 알려 드리고, 달력 앱에서 일정을 받아 볼 수 있습니다. 공고 화면이나 아침 메일의 [서류함에 담기]로 담습니다.</p>
    ${boundOther ? `<p class="notice warnbox" id="bound-other">이 브라우저의 공고 화면 [서류함에 담기]·[투찰 장부에 적기] 버튼은 지금 다른 알림(${esc(boundOther)})의 서류함과 장부에 연결되어 있습니다. 이 알림으로 바꾸려면 서류함을 열어 [이 브라우저에서 이 서류함 쓰기]를 누르세요.</p>` : ""}
    <p class="links" style="margin:0"><a href="/manage/${esc(s.id)}/saved">서류함 열기</a></p></section>
  <section class="card" id="ledger-card"><h2>투찰 장부 <span class="muted">${n(ledgerCount)}건</span></h2>
    <p>투찰한 공고의 내 사정률과 금액을 적어 두고, 개찰 뒤 예정가격·낙찰금액을 적으면 실제 사정률과 실제 하한을 계산해 비교합니다. 엑셀용 파일(CSV)로 내려받을 수 있습니다.</p>
    <p class="links" style="margin:0"><a href="/manage/${esc(s.id)}/ledger">투찰 장부 열기</a></p></section>${hasOf(env).summary ? `
  <section class="card" id="summary-card"><h2>AI 공고 요약</h2>
    <p>공고에 붙은 첨부 파일을 AI가 읽고 참가 자격·낼 서류·일정·금액으로 정리합니다. 항목마다 원문 문장을 같이 보여 드립니다. 공고 화면의 [AI 요약 보기·요청]이나 서류함에서 요청합니다.</p>
    <p class="links" style="margin:0"><a href="/manage/${esc(s.id)}/summary">요청한 요약 보기</a></p></section>` : ""}` : "";
  const payCard = `<section class="card" id="pay-card">
    <h2>${s.paid_until ? "이용 기간 연장" : "알림 시작하기"}</h2>
    <div class="price"><b style="font-size:1.5rem">${n(price)}원</b><span>/ ${payDays}일 · 1회 결제 · 자동결제 없음</span></div>
    <label for="phone">휴대폰 번호 <span class="hint">결제 요청·확인·환불에만 쓰며 결제대행사 PayApp에 전달됩니다. 광고 문자는 보내지 않습니다.</span></label>
    <input id="phone" name="phone" type="tel" inputmode="numeric" autocomplete="tel" placeholder="01012345678" style="max-width:320px">
    <p class="notice" id="paymsg" role="status" aria-live="polite"></p>
    <p><button type="button" class="btn" id="pay" data-sub="${esc(s.id)}">${s.paid_until ? `${payDays}일 연장 · ${n(price)}원 결제` : `${payDays}일 이용권 결제 · ${n(price)}원`}</button></p>
    <p class="muted">${active ? `남은 ${daysLeft}일 뒤에 ${payDays}일이 더해집니다. ` : ""}결제 후 7일 이내 요청 시 남은 기간을 일할 환불합니다. <a href="/terms#refund" target="_blank" rel="noopener">환불정책</a></p>
  </section>`;
  const body = `
  <section class="card">
    <h1>내 입찰 알림</h1>
    <p class="muted" style="margin:0 0 12px">${esc(s.email)}</p>
    ${paidBanner}${welcomeBanner}${pausedBanner}${status}
    <p class="muted">이 페이지 주소가 로그인 대신입니다. 즐겨찾기에 추가하거나, 받은 메일의 관리 링크를 보관해 두세요. 주소를 다른 사람에게 공유하지 마세요. 주소를 잃어버리면 <a href="/recover">관리 주소 다시 받기</a>에서 이메일로 다시 받을 수 있습니다.</p>
  </section>
  ${freshCard}
  ${urgent ? payCard : ""}
  ${listFirst ? listCard + formCard : formCard + listCard}
  ${savedCard}
  ${pushHtml}
  ${urgent ? "" : payCard}
  <section class="card"><details><summary class="muted" style="cursor:pointer">알림 수신 중단</summary>
    <p class="muted">중단하면 저장한 조건과 이메일 주소${active ? `, 남은 이용 기간 ${daysLeft}일이` : "가"} 삭제되며 되돌릴 수 없습니다. 서류함과 투찰 장부${pushHtml ? ", 바로 알림을 켠 기기" : ""}${hasOf(env).summary ? ", AI 공고 요약을 요청한 기록" : ""}도 함께 삭제됩니다.</p>
    ${active && s.confirmed && !paused ? `<p class="muted">지우지 않고 쉬어 갈 수도 있습니다. 조건과 이메일은 그대로 두고 알림 메일(아침·낮)을 30일 쉽니다. 멈춘 동안에도 이용 기간은 그대로 지나가며 늘어나지 않습니다.</p>
    <form method="post" action="/pause/${esc(s.id)}" style="margin:0 0 12px"><button class="btn ghost">30일 동안만 멈추기</button></form>` : ""}
    <p><a class="btn danger" href="/unsubscribe/${esc(s.id)}">수신 중단 절차로 이동</a></p></details></section>`;
  // 홈 화면에 추가하면 이 페이지가 그대로 열리게, 시작 주소를 적지 않은 홈 화면 정보를 쓴다 (아이폰은 홈 화면 아이콘으로 열어야 바로 알림을 켤 수 있다)
  return layout(env, { title: "내 입찰 알림 | 입찰알리미", body, noindex: true, ads: false, manifest: "/manifest.webmanifest?here=1" });
}

export function messagePage(env, title, html) {
  return layout(env, { title: `${title} | 입찰알리미`, body: `<section class="card msg"><h1>${esc(title)}</h1>${html}</section>`, noindex: true, ads: false });
}

// [출시 6] 관리 주소 다시 받기. 화면 문구는 그 주소가 등록되어 있는지와 무관하게 같다 (가입 여부를 알려 주지 않는다)
export const RECOVER_DAILY = 3;
export const RECOVER_SENT = `입력하신 주소로 확인을 마친 알림이 있으면, 그 주소로 관리 주소를 보냈습니다. 몇 분 안에 오지 않으면 스팸함을 확인해 주세요. 같은 주소로는 하루 ${RECOVER_DAILY}번까지만 보냅니다.`;
export function recoverPage(env, { notice = "", err = "" } = {}) {
  const csrf = env.USER?.csrf ? `<input type="hidden" name="_csrf" value="${esc(env.USER.csrf)}">` : "";
  return layout(env, { title: "관리 주소 다시 받기 | 입찰알리미", noindex: true, ads: false, body: `
  <section class="card msg"><h1>관리 주소 다시 받기</h1>
    ${notice ? `<p class="notice ok" role="status">${esc(notice)}</p>` : ""}${err ? `<p class="notice err" role="alert">${esc(err)}</p>` : ""}
    <p>알림을 신청할 때 쓴 이메일 주소를 넣으면, 그 주소로 내 알림 관리 주소(조건 변경·연장·수신 중단)를 다시 보내드립니다.</p>
    <form method="post" action="/api/recover">${csrf}
      <label for="rc-email">이메일 주소</label>
      <input id="rc-email" name="email" type="email" required maxlength="120" autocomplete="email" placeholder="name@company.co.kr">
      <p style="margin:14px 0 0"><button class="btn">관리 주소 메일로 받기</button></p>
    </form>
    <ul class="muted" style="margin-top:16px">
      <li>관리 주소는 입력한 이메일 주소로만 보냅니다. 이 화면에는 표시하지 않습니다.</li>
      <li>그 주소가 등록되어 있는지는 화면에서 알려 드리지 않습니다. 다른 사람이 가입 여부를 알아내지 못하게 하기 위해서입니다.</li>
      <li>이메일 확인을 마치지 않은 신청은 보내지 않습니다. <a href="/alerts">알림 신청</a>을 다시 하면 확인 메일이 새로 갑니다.</li>
      <li>같은 주소로는 하루 ${RECOVER_DAILY}번까지만 보냅니다.</li>
    </ul>
  </section>` });
}

// 약관을 바꿀 때: 시행일은 실제로 배포하는 날에서 7일 넘게 뒤로 적는다 (약관 6조. 불리한 변경은 30일). 새 기능(AI 공고 요약)은 시행일부터 켠다
const TERMS = { from: "2027-01-05", fromText: "2027년 1월 5일", prevText: "2026년 12월 7일", what: "투찰 장부, 바로 알림(켠 경우만), AI 공고 요약(제공하는 경우)에 관한 내용과 그 기능에 필요한 개인정보 항목을 더했습니다." };
export function termsPage(env, price, now = new Date()) {
  const b = bizInfo(env), payDays = Number(env.PAY_DAYS || 30), trial = Number(env.TRIAL_DAYS || 7);
  const contact = b.placeholder ? "(운영자 연락처 입력 예정)" : `${esc(b.email)}${b.tel ? ` / ${esc(b.tel)}` : ""}`;
  const seller = b.placeholder ? "(사업자 정보 입력 예정)" : `${esc(b.name)} (대표 ${esc(b.owner)}, 사업자등록번호 ${esc(b.regno)}${b.mailorder ? `, 통신판매업신고 ${esc(b.mailorder)}` : ""})`;
  return layout(env, { title: "이용약관·환불정책·개인정보처리방침 | 입찰알리미", desc: "입찰알리미 이용약관, 환불정책, 개인정보처리방침", canonical: "/terms", body: `
  <section class="card legal"><h1>이용약관·환불정책·개인정보처리방침</h1>
    <p class="muted">운영자: ${seller} · 문의: ${contact}</p>
    ${b.placeholder ? `<p class="muted">운영자 정보 등록을 마치기 전에는 알림 신청과 결제를 받지 않습니다.</p>` : ""}
    ${kstNowStr(now).slice(0, 10) < TERMS.from ? `<p class="notice" id="terms-change"><b>${TERMS.fromText}부터 바뀌는 내용:</b> ${TERMS.what} 그 밖의 내용은 이전과 같습니다. 시행 전까지는 이전 약관(${TERMS.prevText} 시행)이 적용됩니다.</p>` : ""}
    <p class="links"><a href="#terms">이용약관</a><a href="#refund">환불정책</a><a href="#privacy">개인정보처리방침</a></p></section>
  <section class="card legal" id="terms"><h2>이용약관</h2>
    <h3>1. 서비스 내용</h3>
    <p>입찰알리미(이하 "서비스")는 공공데이터포털이 제공하는 조달청 나라장터 입찰공고정보를 모아 공고 검색과 맞춤 이메일 알림을 제공합니다. 서비스는 조달청·나라장터와 제휴하거나 그 기관을 대리하지 않으며, 입찰 참가는 나라장터에서 직접 하셔야 합니다.</p>
    <h3>2. 무료 체험과 이용권</h3>
    <p>이메일 주소를 확인하면 ${trial}일 동안 무료로 알림을 받을 수 있습니다. 무료 체험은 이메일 주소 하나에 한 번 제공됩니다. 유료 이용권은 ${payDays}일 ${price.toLocaleString("ko-KR")}원(부가세 포함)이며 결제가 확인되는 즉시 적용됩니다. 남은 이용 기간이 있으면 그 뒤에 ${payDays}일이 더해집니다. 정기 자동결제는 없습니다.</p>
    <h3>3. 알림 발송</h3>
    <p>알림 메일은 조건에 맞는 새 공고 또는 마감이 임박한 공고가 있는 날 아침에 발송합니다. 해당 공고가 없는 날은 발송하지 않습니다. 조건 변경과 수신 중단은 메일에 포함된 관리 페이지에서 언제든 할 수 있습니다.</p>
    <h3>4. 정보의 정확성과 책임</h3>
    <p>공고 정보는 원천 데이터의 지연·누락·변경(정정·취소 공고 포함)이 있을 수 있습니다. 입찰 참가 전 반드시 나라장터 원문 공고를 확인해야 합니다. 서비스는 고의 또는 중대한 과실이 없는 한 정보의 지연·누락·오류나 메일 미수신으로 생긴 입찰상 손해에 대해 책임지지 않습니다.</p>
    <p>AI 공고 요약(제공하는 경우)은 공고에 붙은 공개 첨부 파일을 AI가 읽고 자동으로 만든 참고 자료입니다. 틀리거나 빠진 내용이 있을 수 있으므로 투찰 전에 공고문 원문을 확인해야 합니다. 요약은 공고마다 하나를 만들어 요청한 이용자들이 함께 보며, 요청할 수 있는 횟수에 한도가 있고, 첨부를 읽을 수 없으면 만들지 못할 수 있습니다.</p>
    <h3>5. 이용 제한</h3>
    <p>자동화된 수단으로 서비스를 과도하게 수집·이용하거나, 타인의 이메일 주소로 신청하는 등 정상적인 운영을 방해하는 경우 이용을 제한할 수 있습니다.</p>
    <h3>6. 약관의 변경</h3>
    <p>약관을 바꿀 때에는 시행 7일 전(이용자에게 불리한 변경은 30일 전)부터 이 페이지에 알립니다.</p></section>
  <section class="card legal" id="refund"><h2>환불정책</h2>
    <p>결제 후 7일 이내에 요청하시면 남은 기간을 일할 계산해 환불합니다. 서비스 장애로 알림을 받지 못한 기간은 이용 기간 연장 또는 환불로 보상합니다. 환불은 결제한 수단으로 처리되며, 처리 기간은 결제대행사·카드사 사정에 따라 영업일 기준 3~7일이 걸릴 수 있습니다.</p>
    <p>환불·결제 문의: ${contact}</p></section>
  <section class="card legal" id="privacy"><h2>개인정보처리방침</h2>
    <h3>1. 수집하는 항목과 목적</h3>
    <ul><li>이메일 주소: 맞춤 공고 알림과 서비스 안내 메일 발송</li><li>휴대폰 번호(결제할 때만): 결제 요청·확인, 환불 처리</li><li>알림 조건(키워드·지역·금액): 맞춤 공고 선별</li>
      <li>서류함(담아 둔 공고번호·상태·메모·준비서류 체크 표시): 마감 전 다시 알림과 달력 구독. 메모에는 개인정보를 적지 마세요.</li>
      <li>투찰 장부(직접 적은 공고번호·사정률·투찰금액·개찰 결과·메모): 개찰 결과와의 비교 계산과 내려받기. 다른 이용자에게 보이지 않으며, 낙찰 업체 이름은 저장하지 않습니다.</li>
      <li>AI 공고 요약을 요청한 기록(요청한 경우만: 공고번호·요청한 때): 요청한 요약을 보여 드리고 이용 횟수를 세는 데 씁니다.</li>
      <li>바로 알림을 켠 기기(켠 경우만): 브라우저가 준 알림 수신 주소와 암호화용 공개키·인증값, 켠 날과 마지막 알림 시각. 그 기기에 바로 알림을 보내는 데만 씁니다. 기기 이름이나 전화번호는 받지 않습니다.</li>
      <li>관리 주소 쿠키: 알림 관리 페이지를 연 브라우저에 30일 동안 두는 쿠키 하나로, 공고 화면에서 서류함에 담거나 투찰 장부에 적을 때, AI 공고 요약을 열 때, 바로 알림을 눌러 들어올 때 내 알림을 알아보는 데만 씁니다. 이 기기에서 바로 알림을 켜면 그 알림의 쿠키로 바뀝니다. 광고·통계에는 쓰지 않습니다.</li>
      <li>방문 통계: 쿠키를 쓰지 않습니다. 접속 IP와 브라우저 정보를 매일 바뀌는 값과 섞어 되돌릴 수 없게 바꾼 뒤 하루 단위 방문 수를 세는 데만 쓰며, IP 주소 자체는 저장하지 않습니다. 이 통계는 90일 뒤 삭제합니다.</li>
      <li>유입 경로(검색·링크 출처)와 선택 문항 응답(알게 된 경로): 서비스 개선을 위한 통계. 알림 신청 기록과 함께 보관하고 수신 중단 시 함께 삭제합니다. 수신 중단 사유는 이메일 주소 없이 사유 항목만 남깁니다.</li></ul>
    <h3>2. 보유 기간과 파기</h3>
    <ul><li>이메일 주소·알림 조건·서류함·투찰 장부: 수신 중단 시 즉시 삭제합니다. 확인되지 않은 신청은 7일 뒤 삭제합니다.</li>
      <li>AI 공고 요약을 요청한 기록: 수신 중단 시 즉시, 또는 보관 기간이 지난 그 공고를 지울 때 함께 삭제합니다.</li>
      <li>바로 알림을 켠 기기: 관리 페이지에서 그 기기를 지우거나 수신을 중단하면 즉시 삭제합니다. 푸시 서비스가 없는 기기라고 답하면 바로, 알림이 계속 전달되지 않아 멈춘 기기는 마지막 알림 ${PUSH_DEAD_DAYS}일 뒤 삭제합니다.</li>
      <li>메일 발송 기록(수신 주소·제목·결과): 30일 뒤 삭제합니다.</li>
      <li>결제 기록(휴대폰 번호 포함): 전자상거래법에 따라 5년간 보관합니다. 결제가 완료되지 않은 주문의 휴대폰 번호는 30일 뒤 삭제합니다.</li>
      <li>무료 체험 중복 방지를 위해, 이메일 주소를 복원할 수 없도록 변환한 식별값을 1년간 보관합니다.</li>
      <li>파기 방법: 데이터베이스에서 해당 기록을 복구할 수 없게 삭제합니다.</li></ul>
    <h3>3. 처리 위탁과 국외 이전</h3>
    <ul><li>결제: 페이앱(PayApp) · 휴대폰 번호, 결제 금액</li>
      <li>메일 발송: Resend (미국) · 이메일 주소, 메일 내용</li>
      <li>바로 알림 전달(켠 경우만): 쓰는 브라우저의 푸시 서비스인 Google·Apple·Mozilla·Microsoft (미국 등) · 알림 수신 주소, 그 기기만 풀 수 있게 암호화한 알림 내용</li>
      <li>AI 공고 요약(제공하는 경우, 요청이 있는 공고만): Anthropic (미국) · 공고에 공개된 첨부 파일의 글과 파일 이름만 보냅니다. 이메일 주소·알림 조건처럼 이용자를 알 수 있는 정보는 보내지 않습니다.</li>
      <li>서버·데이터베이스: Cloudflare (미국 등 해외 서버) · 위 수집 항목 전체</li></ul>
    <p>위 해외 사업자에게는 서비스를 이용하는 동안 통신망을 통해 정보가 전송·보관되며, 이용 종료 또는 위 보유 기간이 지나면 삭제합니다.</p>
    ${env.ADSENSE_CLIENT ? "<h3>4. 광고와 쿠키</h3><p>공고 검색·상세 페이지에는 Google 애드센스 광고가 표시되며, Google은 광고 제공을 위해 쿠키를 사용할 수 있습니다. 브라우저 설정이나 Google 광고 설정에서 맞춤 광고를 끌 수 있습니다. 알림 관리 페이지에는 광고를 표시하지 않습니다.</p>" : ""}
    <h3>${env.ADSENSE_CLIENT ? 5 : 4}. 이용자의 권리와 문의</h3>
    <p>이용자는 언제든 자신의 정보 열람·정정·삭제를 요청할 수 있으며, 관리 페이지에서 직접 수신을 중단(삭제)할 수 있습니다. 개인정보 보호책임자: ${b.placeholder ? "(입력 예정)" : esc(b.owner)} · 문의: ${contact}</p>
    <p class="muted">시행일: ${TERMS.fromText}</p></section>` });
}
