// [WS6] 발주기관 분석 · 경쟁 낮은 기관 찾기. PC 에이전트(compute_stats)가 만든 HIST.org_profile 을 읽는다.
//   /agencies           기관 찾기·비교 (구분, 정렬: 낙찰 많은 순 / 경쟁 적은 순 / 단독 응찰 많은 순, 최소 낙찰, 이름 검색)
//   /agency/<기관코드>   기관 분석 (요약, 입찰 전에 볼 점, 구분별·연도별, 상위 수주 업체, 최근 낙찰)
//   공고 상세: 발주기관 한눈에 상자 (agencyBox)
// 누구나 요약을 본다. 이용권이 살아 있는 계정(무료 체험 포함)은 전체 목록·상위 수주 업체 10곳·최근 낙찰 30건을 본다.
// 사업자번호는 보여 주지 않는다. company_optout 업체는 이름을 가린다. 화면을 볼 때 큰 표를 훑지 않는다 (색인·기본키로만 읽음).
import { esc, won } from "../util.js";
import { hasBinding } from "../platform.js";
import { html, limited } from "../http.js";
import { cidOf } from "../collect/tables.js";
import { orgNotes, KIND_ALL, ORG_MIN, WINDOW_YEARS } from "../collect/orgprofile.js";
import { page, head, n, pct, qs } from "../feature-pages.js";
import { flags, optedOut, memberOf } from "./common.js";

const KINDS = ["물품", "용역", "공사"];
const MINS = [3, 5, 10, 30];
const SORTS = { awards: "낙찰 많은 순", low: "경쟁 적은 순", sole: "단독 응찰 많은 순" };
const PER = 50, FREE_ROWS = 10, FREE_TOPS = 3, RECENT = 30;
const CACHE = { "cache-control": "public, max-age=300" };
const HIDDEN = "(비공개 업체)";

export const AG_CSS = `
.ag-filter{display:flex;flex-wrap:wrap;gap:10px 16px;align-items:end;margin:0 0 20px}
.ag-filter>div{display:flex;flex-direction:column;gap:4px;min-width:0}
.ag-filter label{margin:0;font-size:14px;font-weight:600;color:var(--ink-2)}
.ag-filter .q{flex:1 1 14em}.ag-filter select,.ag-filter input{width:100%}
.ag-tabs{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 14px;padding:0;list-style:none}
.ag-tabs a,.ag-tabs b{display:inline-block;padding:6px 12px;border:1px solid var(--rule-2);border-radius:2px;font-size:14px;color:var(--ink-2);text-decoration:none}
.ag-tabs b{border-color:var(--ink);background:var(--ink);color:var(--paper)}
ol.ag{list-style:none;margin:0;padding:0;border-top:3px double var(--ink)}
ol.ag>li{padding:16px 0;border-bottom:1px solid var(--rule)}
.ag .nm{margin:0 0 6px;font-family:var(--serif);font-size:18px;font-weight:700;line-height:1.4;word-break:keep-all;overflow-wrap:anywhere}
.ag .nm .rk{margin-right:8px;font-family:var(--sans,inherit);font-size:13px;font-weight:400;color:var(--ink-3);font-variant-numeric:tabular-nums}
.ag .nm a{color:inherit}
.metrics{display:grid;grid-template-columns:repeat(auto-fit,minmax(96px,1fr));gap:6px 16px;margin:0;font-variant-numeric:tabular-nums}
.metrics div{display:flex;flex-direction:column;min-width:0}
.metrics dt{font-size:12px;color:var(--ink-3)}.metrics dd{margin:0;font-size:16px;font-weight:700;color:var(--ink)}
.metrics dd.hi{color:var(--seal)}.metrics dd.lo{color:#1d6b3a}
.lock{margin:16px 0 0;padding:16px 18px;border:1px dashed var(--ink-3);border-radius:2px;background:var(--paper)}
.lock p{margin:0 0 8px}.lock p:last-child{margin:0}
.notes{margin:0;padding-left:1.2em}.notes li{margin:0 0 4px}
.kbar{display:grid;grid-template-columns:4em minmax(0,1fr) max-content;gap:6px 10px;align-items:center;margin:0;font-variant-numeric:tabular-nums}
.kbar .track{height:10px;background:var(--rule);border-radius:1px;overflow:hidden}.kbar .track i{display:block;height:100%;background:var(--ink)}
.toplist{list-style:none;margin:0;padding:0;counter-reset:t}
.toplist li{display:grid;grid-template-columns:2em minmax(0,1fr) max-content;gap:8px;padding:8px 0;border-bottom:1px solid var(--rule);counter-increment:t;align-items:baseline}
.toplist li::before{content:counter(t);color:var(--ink-3);font-variant-numeric:tabular-nums}
.toplist .who{word-break:keep-all;overflow-wrap:anywhere}.toplist .num{font-variant-numeric:tabular-nums;color:var(--ink-2);text-align:right}
.recent{list-style:none;margin:0;padding:0}
.recent li{padding:10px 0;border-bottom:1px solid var(--rule)}
.recent .t{display:block;font-weight:600;word-break:keep-all;overflow-wrap:anywhere}
.recent .m{display:flex;flex-wrap:wrap;gap:2px 12px;font-size:14px;color:var(--ink-2);font-variant-numeric:tabular-nums}
.recent .solo{color:var(--seal);font-weight:600}
.ag-box .metrics{margin:0 0 8px}
@media(max-width:560px){.toplist li{grid-template-columns:2em minmax(0,1fr);row-gap:2px}.toplist .num{grid-column:2;text-align:left;font-size:14px}}
`;

const intParam = (v, list, dflt) => { const x = Number(v); return list.includes(x) ? x : dflt; };
const ok = async (env) => hasBinding(env, "HIST") && (await flags(env)).on("agencies");

async function anyRow(env) {
  try { return !!(await env.HIST.prepare("SELECT 1 AS x FROM org_profile INDEXED BY idx_orgp_awards WHERE kind=?1 AND awards>0 LIMIT 1").bind(KIND_ALL).first()); } catch { return false; }
}

/** 이용권 안내 (잠긴 칸) */
export function lockBox(env, what, next) {
  const act = !env.USER
    ? `<a class="btn sm" href="/login?next=${encodeURIComponent(next)}">로그인</a> <a href="/alerts#price">이용권 안내</a>`
    : `<a class="btn sm" href="/alerts#start">무료 체험으로 시작</a> <a href="/account">이미 신청했다면 계정에 연결</a>`;
  return `<div class="lock" role="note"><p><b>${esc(what)}</b>: 맞춤 알림 이용권을 쓰는 계정(무료 체험 기간 포함)에서 볼 수 있습니다.</p><p class="links" style="margin:0">${act}</p></div>`;
}

const metric = (label, value, cls = "") => `<div><dt>${label}</dt><dd${cls ? ` class="${cls}"` : ""}>${value}</dd></div>`;
const prtcptCls = (v) => (v == null ? "" : v <= 3 ? "lo" : v >= 50 ? "hi" : "");
const solePctCls = (v) => (v != null && v >= 40 ? "hi" : "");
const nobidPct = (p) => { const t = (Number(p.awards) || 0) + (Number(p.nobids) || 0); return t ? (Number(p.nobids) / t) * 100 : null; };

function metricsOf(p) {
  return `<dl class="metrics">
    ${metric("낙찰", `${n(p.awards)}건`)}
    ${metric("낙찰 금액", esc(won(p.amt)))}
    ${metric("평균 참가 업체", p.avg_prtcpt == null ? "-" : `${Number(p.avg_prtcpt).toFixed(1)}곳`, prtcptCls(p.avg_prtcpt))}
    ${metric("단독 응찰", pct(p.sole_pct), solePctCls(p.sole_pct))}
    ${metric("1위 업체 비중", pct(p.top_pct))}
    ${metric("유찰", pct(nobidPct(p)))}
  </dl>`;
}

const notReady = (env, title, crumb = "") => html(page(env, { title, noindex: true, extraCss: AG_CSS, body: `${head(esc(title), "", crumb)}
  <p class="empty-note">과거 개찰 결과를 모으는 중입니다. 자료가 쌓이면 기관마다 평균 참가 업체, 단독 응찰 비율, 주로 낙찰받는 업체를 이곳에 보여 드립니다.</p>
  <p class="links"><a href="/">진행 중인 공고 보기</a><a href="/stats">낙찰률·경쟁률 통계</a></p>` }), 200, CACHE);

// ---------------------------------------------------------------- /agencies
async function listPage(req, env, c) {
  const title = "발주기관 찾기·비교";
  if (!(await ok(env)) || !(await anyRow(env))) return notReady(env, title);
  const sp = c.url.searchParams;
  const kind = KINDS.includes(sp.get("kind")) ? sp.get("kind") : "";
  const sort = Object.hasOwn(SORTS, sp.get("sort") || "") ? sp.get("sort") : "awards";
  const min = intParam(sp.get("min"), MINS, 5);
  const q = String(sp.get("q") || "").trim().slice(0, 30);
  const mem = await memberOf(env);
  const pg = mem.on ? Math.max(1, Math.min(40, Number.parseInt(sp.get("page") || "1", 10) || 1)) : 1;
  let note = "";
  if (q && q.length < 2) note = "기관 이름은 두 글자 이상 넣어 주세요.";
  // 이름 검색은 표를 훑으므로 사람마다 1시간 60번까지
  if (q.length >= 2 && !env.USER?.isAdmin && (await limited(env, req, "agsearch", 60, 60, env.USER ? `u:${env.USER.id}` : ""))) {
    return html(page(env, { title, noindex: true, extraCss: AG_CSS, body: `${head(title)}<p class="notice err" role="alert">기관 이름 검색은 1시간에 60번까지입니다. 잠시 뒤에 다시 해 주세요.</p><p><a href="/agencies">처음으로</a></p>` }), 429, { "cache-control": "no-store" });
  }
  const where = ["kind = ?1", "awards >= ?2"], args = [kind || KIND_ALL, min];
  let index = "idx_orgp_awards", order = "awards DESC, org_cd";
  if (sort === "low") { index = "idx_orgp_prtcpt"; order = "avg_prtcpt ASC, awards DESC"; where.push("avg_prtcpt IS NOT NULL"); }
  if (sort === "sole") { index = "idx_orgp_sole"; order = "sole_pct DESC, awards DESC"; where.push("sole_pct IS NOT NULL"); }
  if (q.length >= 2) { where.push(`org LIKE ?3 ESCAPE '\\'`); args.push(`%${q.replace(/[%_\\]/g, "\\$&")}%`); }
  const limit = mem.on ? PER + 1 : FREE_ROWS + 1;
  let rows = [];
  try {
    rows = (await env.HIST.prepare(`SELECT org_cd, kind, org, awards, nobids, amt, sole_pct, avg_prtcpt, firms, top_pct FROM org_profile INDEXED BY ${index}
      WHERE ${where.join(" AND ")} ORDER BY ${order} LIMIT ${limit} OFFSET ${(pg - 1) * PER}`).bind(...args).all()).results || [];
  } catch { rows = []; }
  const shown = mem.on ? PER : FREE_ROWS;
  const more = rows.length > shown;
  rows = rows.slice(0, shown);
  const self = { kind, sort: sort === "awards" ? "" : sort, min: min === 5 ? "" : min, q };
  const tabs = `<ul class="ag-tabs" aria-label="정렬">${Object.entries(SORTS).map(([k, v]) => k === sort ? `<li><b aria-current="true">${v}</b></li>` : `<li><a href="/agencies${qs({ ...self, sort: k === "awards" ? "" : k })}" rel="nofollow">${v}</a></li>`).join("")}</ul>`;
  const form = `<form class="ag-filter card" method="get" action="/agencies" role="search">
    <input type="hidden" name="sort" value="${esc(self.sort)}">
    <div><label for="ak">구분</label><select id="ak" name="kind"><option value="">전체</option>${KINDS.map((k) => `<option${k === kind ? " selected" : ""}>${k}</option>`).join("")}</select></div>
    <div><label for="am">최소 낙찰</label><select id="am" name="min">${MINS.map((m) => `<option value="${m}"${m === min ? " selected" : ""}>${m}건 이상</option>`).join("")}</select></div>
    <div class="q"><label for="aq">기관 이름</label><input id="aq" name="q" value="${esc(q)}" placeholder="예: 교육청, 국토관리청" maxlength="30" autocomplete="off"></div>
    <div><button class="btn">보기</button></div></form>`;
  const list = rows.length ? `<ol class="ag">${rows.map((r, i) => `<li>
      <p class="nm"><span class="rk">${n((pg - 1) * PER + i + 1)}</span><a href="/agency/${encodeURIComponent(r.org_cd)}">${esc(r.org || r.org_cd)}</a></p>
      ${metricsOf(r)}</li>`).join("")}</ol>`
    : `<p class="empty-note">${esc(note || "이 조건에 맞는 기관이 없습니다.")}</p>`;
  const lock = !mem.on && more ? lockBox(env, `나머지 기관 목록과 다음 쪽`, c.p + c.url.search) : "";
  const pager = mem.on && (pg > 1 || more) ? `<nav class="pager" aria-label="쪽">${pg > 1 ? `<a href="/agencies${qs({ ...self, page: pg - 1 > 1 ? pg - 1 : "" })}" rel="prev nofollow">이전</a>` : ""}<span>${n(pg)}쪽</span>${more ? `<a href="/agencies${qs({ ...self, page: pg + 1 })}" rel="next nofollow">다음</a>` : ""}</nav>` : "";
  const filtered = !!(kind || q || min !== 5 || sort !== "awards" || pg > 1);
  const body = `${head(title, `최근 ${WINDOW_YEARS}년 개찰 결과로 기관마다 경쟁 정도를 비교합니다. '경쟁 적은 순'으로 평균 참가 업체가 적은 기관을, '단독 응찰 많은 순'으로 참가 업체가 한 곳뿐인 입찰이 잦은 기관을 찾을 수 있습니다.`)}
    ${tabs}${form}${note && rows.length ? `<p class="notice warnbox">${esc(note)}</p>` : ""}${list}${lock}${pager}
    <p class="disclaimer">낙찰 ${ORG_MIN}건 이상인 기관만 싣습니다. 평균 참가 업체는 참가 수가 알려진 낙찰만으로 셉니다. 적격심사·추첨 방식이 많은 기관은 참가 업체가 많게 나옵니다.</p>`;
  return html(page(env, { title, desc: "나라장터 개찰 결과로 비교한 발주기관별 평균 참가 업체, 단독 응찰 비율, 1위 업체 비중.", body, canonical: filtered ? "" : "/agencies", noindex: filtered, extraCss: AG_CSS }), 200, mem.on ? {} : CACHE);
}

// ---------------------------------------------------------------- /agency/<code>
const parse = (s, d) => { try { const v = JSON.parse(s || ""); return Array.isArray(v) ? v : d; } catch { return d; } };

async function namesFor(env, list) {
  const out = await optedOut(env, list.map((x) => x.b || x.winner_bizno));
  return (b) => out.has(b);
}

async function agencyPage(req, env, c, code) {
  const crumb = (t) => `<a href="/">공고 검색</a> › <a href="/agencies">발주기관</a> › <span>${esc(t)}</span>`;
  if (!(await ok(env))) return notReady(env, "발주기관 분석", crumb("기관"));
  let rows = [];
  try { rows = (await env.HIST.prepare("SELECT * FROM org_profile WHERE org_cd=?1 AND awards>0").bind(code).all()).results || []; } catch { rows = []; }
  const all = rows.find((r) => r.kind === KIND_ALL);
  if (!all) {
    const t = "발주기관 분석";
    return html(page(env, { title: t, noindex: true, extraCss: AG_CSS, body: `${head(t, "", crumb(code))}<p class="empty-note">이 기관의 낙찰이 ${ORG_MIN}건 미만이거나 아직 자료가 모이지 않았습니다.</p><p class="links"><a href="/stats/o/${encodeURIComponent(code)}">이 기관 월별 통계</a><a href="/agencies">다른 기관 찾기</a></p>` }), 404, CACHE);
  }
  const mem = await memberOf(env);
  const name = all.org || code;
  const title = `${name} 입찰 분석`;
  const years = parse(all.years, []);
  const kinds = parse(all.kinds, []);
  const tops = parse(all.tops, []);
  const hidden = await namesFor(env, tops);
  const notes = orgNotes(all);
  const maxY = Math.max(1, ...years.map((y) => y.n || 0));
  const kindRows = KINDS.map((k) => rows.find((r) => r.kind === k)).filter(Boolean);
  // 상위 수주 업체: 이용 중이면 10곳(로그인했으니 업체 상세 링크), 아니면 3곳
  const showTops = mem.on ? tops : tops.slice(0, FREE_TOPS);
  const topItems = await Promise.all(showTops.map(async (t) => {
    const hide = hidden(t.b);
    const cid = !hide && mem.on ? await cidOf(env, t.b) : null;
    const nm = hide ? HIDDEN : cid ? `<a href="/company/${esc(cid)}">${esc(t.nm || "업체")}</a>` : esc(t.nm || "업체");
    return `<li><span class="who">${nm}</span><span class="num">${n(t.n)}건 · ${esc(won(t.amt))}${t.n ? ` · 단독 ${Math.round(((t.sole || 0) / t.n) * 100)}%` : ""}</span></li>`;
  }));
  // 최근 낙찰: 이용 중인 계정만, 기관 코드 색인으로 30건만 읽는다
  let recent = "";
  if (mem.on) {
    let list = [];
    try { list = (await env.HIST.prepare(`SELECT name, kind, category, openg_dt, prtcpt_n, winner_bizno, winner_nm, amt, rate, status FROM awards INDEXED BY idx_awards_org WHERE org_cd=?1 ORDER BY openg_dt DESC LIMIT ${RECENT}`).bind(code).all()).results || []; } catch { list = []; }
    const hid = await namesFor(env, list);
    recent = list.length ? `<ul class="recent">${list.map((a) => {
      const who = a.status === "awarded" ? (hid(a.winner_bizno) ? HIDDEN : esc(a.winner_nm || "-")) : a.status === "nobid" ? "유찰" : esc(a.status || "-");
      return `<li><span class="t">${esc(a.name || "(공고명 없음)")}</span><span class="m"><span>${esc(String(a.openg_dt || "").slice(0, 10))}</span>${a.kind ? `<span>${esc(a.kind)}</span>` : ""}<span>${who}</span>${a.amt ? `<span>${esc(won(a.amt))}</span>` : ""}${a.rate != null ? `<span>낙찰률 ${pct(a.rate, 2)}</span>` : ""}${a.prtcpt_n != null ? `<span${Number(a.prtcpt_n) === 1 ? ' class="solo"' : ""}>참가 ${n(a.prtcpt_n)}곳</span>` : ""}</span></li>`;
    }).join("")}</ul>` : '<p class="muted">수집 범위 안의 개찰 기록이 없습니다.</p>';
  }
  const next = c.p;
  const body = `${head(esc(title), `${esc(name)}의 최근 ${WINDOW_YEARS}년 개찰 결과를 정리했습니다. 입찰에 들어가기 전에 경쟁 정도와 주로 낙찰받는 업체를 확인하세요.`, crumb(name))}
  <section class="card"><h2>한눈에 보기</h2>${metricsOf(all)}
    <p class="muted" style="margin:10px 0 0">거래 업체 ${n(all.firms)}곳 · 마지막 개찰 ${esc(all.last_dt || "-")}</p></section>
  ${notes.length ? `<section class="card"><h2>입찰 전에 볼 점</h2><ul class="notes">${notes.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></section>` : ""}
  <div class="grid2">
    <section class="card"><h2>상위 수주 업체</h2>${topItems.length ? `<ol class="toplist">${topItems.join("")}</ol>` : '<p class="muted">기록 없음</p>'}
      ${!mem.on && tops.length > FREE_TOPS ? lockBox(env, `상위 수주 업체 ${tops.length}곳 전체`, next) : ""}</section>
    <aside>
      <section class="card"><h2>구분별</h2>${kinds.length ? `<div class="kbar">${kinds.map((k) => `<span>${esc(k.k)}</span><span class="track" aria-hidden="true"><i style="width:${((k.n / Math.max(1, all.awards)) * 100).toFixed(0)}%"></i></span><span>${n(k.n)}건 · ${esc(won(k.amt))}</span>`).join("")}</div>` : '<p class="muted">기록 없음</p>'}
        ${kindRows.length > 1 ? `<p class="muted" style="margin:10px 0 0">${kindRows.map((r) => `${esc(r.kind)} 평균 참가 ${r.avg_prtcpt == null ? "-" : `${Number(r.avg_prtcpt).toFixed(1)}곳`}`).join(" · ")}</p>` : ""}</section>
      <section class="card"><h2>연도별</h2>${years.length ? `<table class="ledger"><thead><tr><th scope="col">연도</th><th scope="col" class="num">낙찰</th><th scope="col" class="num">금액</th><th scope="col" class="num">단독</th></tr></thead><tbody>${years.slice().reverse().map((y) => `<tr><th scope="row">${esc(y.y)}</th><td class="num">${n(y.n)}건<span class="bar" aria-hidden="true"><i style="width:${((y.n / maxY) * 100).toFixed(0)}%"></i></span></td><td class="num">${esc(won(y.amt))}</td><td class="num">${y.known ? `${Math.round((y.sole / y.known) * 100)}%` : "-"}</td></tr>`).join("")}</tbody></table>` : '<p class="muted">기록 없음</p>'}</section>
    </aside>
  </div>
  <section class="card"><h2>최근 개찰 ${RECENT}건</h2>${mem.on ? recent : lockBox(env, "이 기관의 최근 개찰 결과 (낙찰 업체·금액·참가 업체 수)", next)}</section>
  <p class="links"><a href="/stats/o/${encodeURIComponent(code)}">월별 낙찰률·경쟁률</a><a href="/concentration/o/${encodeURIComponent(code)}">이 기관 수주 집중도</a><a href="/agencies">다른 기관 비교</a></p>
  <p class="disclaimer">나라장터 개찰 결과를 모은 범위 안의 집계입니다 (${esc(all.updated || "")} 갱신). 사업자번호와 대표자 정보는 싣지 않습니다.</p>`;
  return html(page(env, { title, desc: `${name}의 낙찰 건수, 평균 참가 업체, 단독 응찰 비율, 주요 수주 업체 (나라장터 개찰 결과).`, body, canonical: c.p, noindex: false, extraCss: AG_CSS }), 200, mem.on ? {} : CACHE);
}

export async function handle(req, env, c) {
  if (c.m !== "GET") return null;
  if (c.p === "/agencies") return listPage(req, env, c);
  if (c.p.startsWith("/agency/")) {
    let code = "";
    try { code = decodeURIComponent(c.p.slice(8)).trim(); } catch { return null; }
    if (!/^[A-Za-z0-9]{1,20}$/.test(code)) return null;
    return agencyPage(req, env, c, code);
  }
  return null;
}

/** 공고 상세의 작은 상자: 발주기관 한눈에. 없으면 "" */
export async function agencyBox(env, orgCd) {
  if (!orgCd || !hasBinding(env, "HIST")) return "";
  let p = null;
  try { p = await env.HIST.prepare("SELECT * FROM org_profile WHERE org_cd=?1 AND kind=?2 AND awards>0").bind(orgCd, KIND_ALL).first(); } catch { return ""; }
  if (!p) return "";
  const note = orgNotes(p)[0];
  return `<style>${AG_CSS}</style><section class="card ag-box" id="agency-box"><h2>발주기관 한눈에 <span class="muted" style="font-size:14px;font-weight:400">최근 ${WINDOW_YEARS}년</span></h2>
    ${metricsOf(p)}${note ? `<p style="margin:0 0 8px">${esc(note)}</p>` : ""}
    <p class="links" style="margin:0"><a href="/agency/${encodeURIComponent(orgCd)}">${esc(p.org || "이 기관")} 입찰 분석 보기</a></p></section>`;
}

/** 사이트맵에 /agencies 를 넣어도 되나 */
export async function agenciesIndexable(env) {
  try { return (await ok(env)) && (await anyRow(env)); } catch { return false; }
}
