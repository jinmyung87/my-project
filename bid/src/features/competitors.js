// [WS4] 경쟁사 추적 (명세 5.4). 로그인한 사람만, 색인 제외, 사이트맵 없음.
//   /competitors        관심 업체와 최근 낙찰
//   /company?q=         이름 앞부분 검색(없으면 포함 검색). 사업자번호 10자리 검색은 관리자 말고는 1시간 30번
//   /company/<cid>      업체 요약. 사업자번호는 가리고, 대표자·주소·전화는 보여 주지 않는다. company_optout 이면 404
import { esc, won, bizInfo } from "../util.js";
import { companyByCid, searchCompanies, winsOf, bidCountOf } from "../collect/read.js";
import { cidOf } from "../collect/tables.js";
import { hasBinding, metaGet } from "../platform.js";
import { requireUser, notFound } from "../auth.js";
import { html, limited } from "../http.js";
import { page, head, n, pct, maskBizno, postForm } from "../feature-pages.js";
import { optedOut, watchesOf, flags } from "./common.js";

const PRIV = { "cache-control": "no-store, private" };
const crumb = (t) => `<a href="/me">내 정보</a> › <a href="/competitors">경쟁사</a>${t ? ` › <span>${esc(t)}</span>` : ""}`;
const off = (env, title) => html(page(env, { title, body: `${head(esc(title), "", crumb(""))}<p class="notice">이 기능은 지금 쓸 수 없습니다. 과거 낙찰 자료가 연결되면 열립니다.</p>` }), 200, PRIV);
const searchForm = (q = "") => `<form class="card search-inline" method="get" action="/company" role="search">
  <label for="cq">업체 이름</label><input id="cq" name="q" value="${esc(q)}" placeholder="예: 한빛환경 또는 사업자번호 10자리" autocomplete="off" maxlength="40">
  <button class="btn sm">찾기</button></form>`;

/** 낙찰 목록 → 연도별·분류별·기관별 묶음과 평균 낙찰률 (순수) */
export function summarizeWins(wins) {
  const byYear = new Map(), byCat = new Map(), byOrg = new Map();
  let rw = 0, rn = 0, amt = 0;
  for (const w of wins) {
    const y = String(w.openg_dt || "").slice(0, 4) || "-";
    const a = Number(w.amt) || 0;
    const yy = byYear.get(y) || { n: 0, amt: 0 }; yy.n++; yy.amt += a; byYear.set(y, yy);
    if (w.category) byCat.set(w.category, (byCat.get(w.category) || 0) + 1);
    if (w.org) byOrg.set(w.org, (byOrg.get(w.org) || 0) + 1);
    if (w.rate != null && Number.isFinite(Number(w.rate))) { rw += Number(w.rate); rn++; }
    amt += a;
  }
  const top = (m) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  return { years: [...byYear.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1)), cats: top(byCat), orgs: top(byOrg), rate: rn ? rw / rn : null, amt, n: wins.length };
}

async function companyPage(req, env, c, cid) {
  const co = await companyByCid(env, cid);
  if (!co) return notFound(env, c);
  if ((await optedOut(env, [co.bizno])).size) return notFound(env, c);
  const [wins, tries, cov, watches] = await Promise.all([winsOf(env, co.bizno, 200), bidCountOf(env, co.bizno), metaGet(env, "bidder_coverage", ""), watchesOf(env, env.USER.id)]);
  const s = summarizeWins(wins);
  const watched = watches.some((w) => w.type === "company" && w.value === co.bizno);
  const covN = Number(String(cov || "").replace(/[^\d.]/g, "")) || 0;
  const partial = !cov || covN < 95;
  const mail = bizInfo(env).email;
  const reqHref = mail ? `mailto:${mail}?subject=${encodeURIComponent(`[정정·삭제 요청] 업체 페이지 ${cid}`)}` : "/terms#contact";
  const maxY = Math.max(1, ...s.years.map(([, v]) => v.n));
  const body = `${head(esc(co.nm), `사업자번호 ${esc(maskBizno(co.bizno))} · 나라장터 개찰 결과로 만든 요약입니다.`, crumb(co.nm))}
  <p>${watched ? postForm(env, "/api/me/watch", { op: "del", type: "company", value: cid, back: `/company/${cid}` }, "관심 업체에서 빼기", { id: "watch-btn" })
    : postForm(env, "/api/me/watch", { op: "add", type: "company", value: cid, back: `/company/${cid}` }, "관심 업체로 추가", { cls: "btn sm", id: "watch-btn" })}</p>
  <div class="kv2">
    <div><span>낙찰 (수집 범위)</span><b>${n(co.wins || s.n)}건</b></div>
    <div><span>낙찰 금액 합계</span><b>${esc(won(co.win_amt || s.amt))}</b></div>
    <div><span>평균 낙찰률</span><b>${pct(s.rate, 2)}</b></div>
    <div><span>투찰한 공고${partial ? " (부분 집계)" : ""}</span><b>${tries == null ? "-" : `${n(tries)}건`}</b></div>
  </div>
  ${partial ? `<p class="disclaimer">투찰 건수는 부분 집계 (수집 범위 내)입니다. 모든 개찰 결과를 모으기 전이라 실제보다 적을 수 있습니다.</p>` : ""}
  <div class="grid2">
    <section class="card"><h2>최근 낙찰 20건</h2>${wins.length ? `<div class="tablewrap"><table class="ledger"><thead><tr><th>공고</th><th>개찰일</th><th class="num">금액</th><th class="num">낙찰률</th><th class="num">참가</th></tr></thead><tbody>${wins.slice(0, 20).map((w) => `<tr><td><b>${esc(w.name)}</b><div class="muted">${esc(w.org)}${w.category ? ` · ${esc(w.category)}` : ""}</div></td><td>${esc(String(w.openg_dt || "").slice(0, 10))}</td><td class="num">${w.amt ? esc(won(w.amt)) : "-"}</td><td class="num">${pct(w.rate, 2)}</td><td class="num">${w.prtcpt_n == null ? "-" : n(w.prtcpt_n)}</td></tr>`).join("")}</tbody></table></div>` : '<p class="empty-note">수집 범위 안의 낙찰 기록이 없습니다.</p>'}</section>
    <aside>
      <section class="card"><h2>연도별 낙찰</h2>${s.years.length ? `<table class="ledger"><tbody>${s.years.map(([y, v]) => `<tr><th scope="row">${esc(y)}</th><td class="num">${n(v.n)}건<span class="bar" aria-hidden="true"><i style="width:${((v.n / maxY) * 100).toFixed(0)}%"></i></span></td><td class="num">${esc(won(v.amt))}</td></tr>`).join("")}</tbody></table>` : '<p class="muted">기록 없음</p>'}</section>
      <section class="card"><h2>자주 낙찰한 분류</h2>${s.cats.length ? `<ul class="feed">${s.cats.map(([k, v]) => `<li><a href="/stats/c/${encodeURIComponent(k)}">${esc(k)}</a> <span class="muted">${n(v)}건</span></li>`).join("")}</ul>` : '<p class="muted">기록 없음</p>'}</section>
      <section class="card"><h2>자주 낙찰한 기관</h2>${s.orgs.length ? `<ul class="feed">${s.orgs.map(([k, v]) => `<li>${esc(k)} <span class="muted">${n(v)}건</span></li>`).join("")}</ul>` : '<p class="muted">기록 없음</p>'}</section>
    </aside>
  </div>
  <p class="disclaimer">조달청 공개 자료로 만든 요약입니다. 대표자 이름·주소·전화번호는 싣지 않습니다. 이 업체의 관계자라면 <a href="${esc(reqHref)}">정정·삭제 요청</a>을 보내 주세요. 받아들이면 이 페이지를 내립니다.</p>`;
  return html(page(env, { title: `${co.nm} 낙찰 요약`, body }), 200, PRIV);
}

async function searchPage(req, env, c) {
  const raw = String(c.url.searchParams.get("q") || "").trim().slice(0, 40);
  const digits = raw.replace(/[-\s]/g, "");
  let list = [], note = "";
  if (/^\d{10}$/.test(digits)) {
    if (!env.USER.isAdmin && (await limited(env, req, "bizno", 30, 60, `u:${env.USER.id}`))) {
      return html(page(env, { title: "업체 찾기", body: `${head("업체 찾기", "", crumb("찾기"))}${searchForm(raw)}<p class="notice err" role="alert">사업자번호 검색은 1시간에 30번까지입니다. 잠시 뒤에 다시 해 주세요.</p>` }), 429, PRIV);
    }
    const blocked = (await optedOut(env, [digits])).size > 0;
    const cid = blocked ? null : await cidOf(env, digits);
    const co = cid ? await companyByCid(env, cid) : null;
    if (co) list = [co]; else note = "이 사업자번호의 낙찰 기록이 없습니다.";
  } else if (raw) {
    const rows = await searchCompanies(env, raw, 50);
    const out = await optedOut(env, rows.map((r) => r.bizno));
    list = rows.filter((r) => !out.has(r.bizno) && r.cid);
    if (!list.length) note = "찾는 이름의 업체가 없습니다. 이름 앞부분만 넣어 보세요.";
  }
  const body = `${head("업체 찾기", "업체 이름으로 낙찰 기록을 찾습니다.", crumb("찾기"))}${searchForm(raw)}
  ${list.length ? `<section class="card"><h2>${n(list.length)}곳</h2><div class="tablewrap"><table class="ledger"><thead><tr><th>업체</th><th>사업자번호</th><th class="num">낙찰</th><th class="num">낙찰 금액</th><th>마지막 낙찰</th></tr></thead><tbody>${list.map((r) => `<tr><td><a href="/company/${esc(r.cid)}"><b>${esc(r.nm)}</b></a></td><td>${esc(maskBizno(r.bizno))}</td><td class="num">${n(r.wins)}</td><td class="num">${esc(won(r.win_amt))}</td><td>${esc(String(r.last_win || "").slice(0, 10))}</td></tr>`).join("")}</tbody></table></div></section>` : note ? `<p class="empty-note">${esc(note)}</p>` : ""}`;
  return html(page(env, { title: "업체 찾기", body }), 200, PRIV);
}

async function competitorsPage(req, env, c) {
  const watches = (await watchesOf(env, env.USER.id)).filter((w) => w.type === "company").slice(0, 20);
  const out = await optedOut(env, watches.map((w) => w.value));
  const items = [];
  for (const w of watches.filter((x) => !out.has(x.value)).slice(0, 10)) {
    const cid = await cidOf(env, w.value);
    const wins = await winsOf(env, w.value, 5);
    items.push({ w, cid, wins });
  }
  // 아침 메일의 '관심 업체 낙찰' 구역은 이 계정에 연결된 이메일 알림(구독)에만 붙는다
  const linked = await env.DB.prepare("SELECT COUNT(*) AS n FROM subs WHERE user_id=? AND confirmed=1").bind(env.USER.id).first().then((r) => Number(r?.n) || 0).catch(() => 0);
  const mailNote = linked ? "새 낙찰은 아침 메일에도 넣어 드립니다." : "아침 메일로도 받으려면 이메일 알림을 신청하고 계정에 연결해 주세요 (계정 화면).";
  const body = `${head("경쟁사", `관심 업체로 추가한 곳의 최근 낙찰을 모아 봅니다. ${mailNote}`, crumb(""))}
  ${searchForm()}
  ${items.length ? items.map(({ w, cid, wins }) => `<section class="card"><h2>${cid ? `<a href="/company/${esc(cid)}">${esc(w.label || "업체")}</a>` : esc(w.label || "업체")} <span class="muted">${esc(maskBizno(w.value))}</span></h2>
    ${wins.length ? `<ul class="feed">${wins.map((x) => `<li><span class="k">${esc(String(x.openg_dt || "").slice(0, 10))} · ${esc(x.org)}</span><br>${esc(x.name)} <span class="muted">${x.amt ? esc(won(x.amt)) : ""}${x.rate != null ? ` · 낙찰률 ${pct(x.rate, 2)}` : ""}</span></li>`).join("")}</ul>` : '<p class="muted">수집 범위 안의 낙찰 기록이 없습니다.</p>'}
    <p style="margin:12px 0 0">${postForm(env, "/api/me/watch", { op: "del", type: "company", value: cid || "", back: "/competitors" }, "관심 업체에서 빼기")}</p></section>`).join("")
    : `<p class="empty-note">관심 업체가 없습니다. 위에서 업체를 찾아 '관심 업체로 추가'를 누르세요.</p>`}`;
  return html(page(env, { title: "경쟁사", body }), 200, PRIV);
}

export async function handle(req, env, c) {
  if (c.m !== "GET") return null;
  const isCo = c.p === "/company" || /^\/company\/[0-9a-f]{16}$/.test(c.p);
  if (c.p !== "/competitors" && !isCo) return null;
  const need = requireUser(env, c);
  if (need) return need;
  const f = await flags(env);
  if (!f.on("competitors") || !hasBinding(env, "HIST")) return off(env, c.p === "/competitors" ? "경쟁사" : "업체 찾기");
  if (c.p === "/competitors") return competitorsPage(req, env, c);
  if (c.p === "/company") return searchPage(req, env, c);
  return companyPage(req, env, c, c.p.slice(9));
}
