// [WS4] 낙찰률·경쟁률 집계 (명세 5.6). 누구나 볼 수 있다.
// PC 에이전트(compute_stats)가 만든 HIST.stats_month 만 읽는다. 페이지를 볼 때 HIST 를 훑지 않는다 (기본키 앞부분 dim,key 로만 읽음).
//   /stats            전체 월별 + 최근 공고에서 고른 분류·기관 바로가기
//   /stats/c/<분류>    분류별
//   /stats/o/<기관코드> 기관별
import { esc, won, NOT_PRACTICE } from "../util.js";
import { statsMonth } from "../collect/read.js";
import { hasBinding } from "../platform.js";
import { html } from "../http.js";
import { page, head, n, pct } from "../feature-pages.js";
import { flags } from "./common.js";

const KINDS = ["물품", "용역", "공사"];
export const sinceYm = (months, now = new Date()) => {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - months + 1, 1));
  return d.toISOString().slice(0, 7);
};

/** 월·구분 행 → 월별 합계와 12개월 요약 (낙찰률은 낙찰 건수로 가중 평균) */
export function summarize(rows, kind = "") {
  const list = rows.filter((r) => !kind || r.kind === kind);
  const byYm = new Map();
  for (const r of list) {
    const m = byYm.get(r.ym) || { ym: r.ym, notices: 0, awards: 0, nobids: 0, rw: 0, rn: 0, pw: 0, pn: 0, p50w: 0, sum_amt: 0 };
    const aw = Number(r.awards) || 0;
    m.notices += Number(r.notices) || 0; m.awards += aw; m.nobids += Number(r.nobids) || 0; m.sum_amt += Number(r.sum_amt) || 0;
    if (r.avg_rate != null && aw) { m.rw += Number(r.avg_rate) * aw; m.rn += aw; }
    if (r.p50 != null && aw) m.p50w += Number(r.p50) * aw;
    if (r.avg_prtcpt != null && aw) { m.pw += Number(r.avg_prtcpt) * aw; m.pn += aw; }
    byYm.set(r.ym, m);
  }
  const months = [...byYm.values()].sort((a, b) => (a.ym < b.ym ? 1 : -1)).map((m) => ({
    ym: m.ym, notices: m.notices, awards: m.awards, nobids: m.nobids, sum_amt: m.sum_amt,
    rate: m.rn ? m.rw / m.rn : null, p50: m.rn ? m.p50w / m.rn : null, prtcpt: m.pn ? m.pw / m.pn : null,
  }));
  const t = months.reduce((a, m) => {
    a.notices += m.notices; a.awards += m.awards; a.nobids += m.nobids; a.sum_amt += m.sum_amt;
    if (m.rate != null) { a.rw += m.rate * m.awards; a.rn += m.awards; }
    if (m.prtcpt != null) { a.pw += m.prtcpt * m.awards; a.pn += m.awards; }
    return a;
  }, { notices: 0, awards: 0, nobids: 0, sum_amt: 0, rw: 0, rn: 0, pw: 0, pn: 0 });
  const total = { notices: t.notices, awards: t.awards, nobids: t.nobids, sum_amt: t.sum_amt, rate: t.rn ? t.rw / t.rn : null, prtcpt: t.pn ? t.pw / t.pn : null,
    nobidRate: t.awards + t.nobids ? (t.nobids / (t.awards + t.nobids)) * 100 : null };
  return { months, total };
}

function statsBody(title, sub, rows, kind, base) {
  const { months, total } = summarize(rows, kind);
  if (!months.length) return `<p class="empty-note">이 조건의 집계가 아직 없습니다. 과거 자료를 모으는 중입니다.</p>`;
  const maxP = Math.max(1, ...months.map((m) => m.prtcpt || 0));
  const kindNav = `<p class="links" role="group" aria-label="구분">${["", ...KINDS].map((k) => k === kind ? `<b aria-current="true">${k || "전체"}</b>` : `<a href="${esc(base + (k ? `?kind=${encodeURIComponent(k)}` : ""))}" rel="nofollow">${k || "전체"}</a>`).join(" ")}</p>`;
  return `${kindNav}
  <div class="kv2" aria-label="최근 12개월 요약">
    <div><span>공고</span><b>${n(total.notices)}건</b></div>
    <div><span>낙찰</span><b>${n(total.awards)}건</b></div>
    <div><span>평균 낙찰률</span><b>${pct(total.rate, 2)}</b></div>
    <div><span>평균 참가 업체</span><b>${total.prtcpt == null ? "-" : `${total.prtcpt.toFixed(1)}곳`}</b></div>
    <div><span>유찰 비율</span><b>${pct(total.nobidRate)}</b></div>
  </div>
  <div class="tablewrap"><table class="ledger"><caption class="sr">${esc(title)} 월별 집계</caption>
    <thead><tr><th scope="col">월</th><th scope="col" class="num">공고</th><th scope="col" class="num">낙찰</th><th scope="col" class="num">유찰</th><th scope="col">평균 낙찰률 (중앙값)</th><th scope="col">평균 참가 업체 (경쟁률)</th><th scope="col" class="num">낙찰 금액</th></tr></thead>
    <tbody>${months.slice(0, 24).map((m) => `<tr><th scope="row">${esc(m.ym)}</th><td class="num">${n(m.notices)}</td><td class="num">${n(m.awards)}</td><td class="num">${n(m.nobids)}</td>
      <td>${pct(m.rate, 2)}${m.p50 != null ? ` <span class="muted">(${pct(m.p50, 2)})</span>` : ""}<span class="bar" aria-hidden="true"><i style="width:${m.rate == null ? 0 : Math.max(0, Math.min(100, (m.rate - 70) / 30 * 100)).toFixed(0)}%"></i></span></td>
      <td>${m.prtcpt == null ? "-" : `${m.prtcpt.toFixed(1)}곳`}<span class="bar" aria-hidden="true"><i style="width:${m.prtcpt == null ? 0 : ((m.prtcpt / maxP) * 100).toFixed(0)}%"></i></span></td>
      <td class="num">${m.sum_amt ? esc(won(m.sum_amt)) : "-"}</td></tr>`).join("")}</tbody></table></div>
  <p class="disclaimer">${esc(sub)} 개찰 결과를 모은 범위 안의 집계입니다. 낙찰률 막대는 70~100% 구간을 그립니다.</p>`;
}

// 최근 공고 400건에서 많이 나온 분류·기관 (idx_bids_ntce 를 따라 400행만 읽는다)
async function recentKeys(env) {
  try {
    const { results } = await env.DB.prepare(`SELECT category, org_cd, dminstt, org FROM bids INDEXED BY idx_bids_ntce WHERE ${NOT_PRACTICE} ORDER BY ntce_dt DESC LIMIT 400`).all();
    const cats = new Map(), orgs = new Map();
    for (const r of results) {
      if (r.category) cats.set(r.category, (cats.get(r.category) || 0) + 1);
      if (r.org_cd) { const o = orgs.get(r.org_cd) || { name: r.dminstt || r.org || r.org_cd, n: 0 }; o.n++; orgs.set(r.org_cd, o); }
    }
    return {
      cats: [...cats.entries()].sort((a, b) => b[1] - a[1]).slice(0, 30).map(([k]) => k),
      orgs: [...orgs.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 20).map(([k, v]) => [k, v.name]),
    };
  } catch { return { cats: [], orgs: [] }; }
}

const notReady = (env, title) => html(page(env, { title, noindex: true, body: `${head(esc(title))}<p class="empty-note">데이터를 모으는 중입니다. 과거 개찰 결과가 쌓이면 이곳에 낙찰률과 경쟁률이 나옵니다.</p><p><a href="/">진행 중인 공고 보기</a></p>` }));

async function orgName(env, code) {
  try { return (await env.HIST.prepare("SELECT org FROM notices WHERE org_cd=? ORDER BY ntce_dt DESC LIMIT 1").bind(code).first())?.org || ""; } catch { return ""; }
}

/** 사이트맵에 /stats 를 넣어도 되나: 기능이 켜져 있고 전체 집계가 한 줄이라도 있을 때만 (없으면 /stats 는 noindex) */
export async function statsIndexable(env) {
  try {
    if (!hasBinding(env, "HIST") || !(await flags(env)).on("stats")) return false;
    return (await statsMonth(env, "all", "*", sinceYm(24), 1)).length > 0;
  } catch { return false; }
}

export async function handle(req, env, c) {
  if (c.m !== "GET" || !(c.p === "/stats" || c.p.startsWith("/stats/"))) return null;
  const f = await flags(env);
  if (!f.on("stats") || !hasBinding(env, "HIST")) return notReady(env, "낙찰률·경쟁률 통계");
  const kind = KINDS.includes(c.url.searchParams.get("kind")) ? c.url.searchParams.get("kind") : "";
  const since = sinceYm(24);
  const crumb = (t) => `<a href="/">공고 검색</a> › <a href="/stats">낙찰 통계</a> › <span>${esc(t)}</span>`;
  if (c.p === "/stats") {
    const [rows, keys] = await Promise.all([statsMonth(env, "all", "*", since, 120), recentKeys(env)]);
    if (!rows.length && !keys.cats.length) return notReady(env, "낙찰률·경쟁률 통계");
    const body = `${head("낙찰률·경쟁률 통계", "나라장터 개찰 결과를 월별로 모았습니다. 분류나 기관을 골라 평균 낙찰률과 참가 업체 수를 보세요.")}
    <div class="grid2"><section class="card"><h2>전체</h2>${statsBody("전체", "전체", rows, kind, "/stats")}</section>
    <aside><section class="card"><h2>분류별</h2>${keys.cats.length ? `<p class="links">${keys.cats.map((k) => `<a href="/stats/c/${encodeURIComponent(k)}">${esc(k)}</a>`).join("")}</p>` : '<p class="muted">최근 공고가 없습니다.</p>'}</section>
    <section class="card"><h2>발주기관 분석</h2><p>기관마다 평균 참가 업체·단독 응찰·주요 수주 업체를 보고, 경쟁이 적은 기관을 찾습니다.</p><p class="links" style="margin:0"><a href="/agencies">발주기관 찾기·비교</a><a href="/concentration">수주 집중도</a></p></section>
    <section class="card"><h2>기관별</h2>${keys.orgs.length ? `<p class="links">${keys.orgs.map(([k, v]) => `<a href="/stats/o/${encodeURIComponent(k)}">${esc(v)}</a>`).join("")}</p>` : '<p class="muted">기관 코드가 있는 공고가 아직 없습니다.</p>'}</section></aside></div>`;
    return html(page(env, { title: "낙찰률·경쟁률 통계", desc: "나라장터 개찰 결과로 만든 월별 평균 낙찰률과 참가 업체 수.", body, canonical: rows.length && !kind ? "/stats" : "", noindex: !rows.length || !!kind }), 200, { "cache-control": "public, max-age=600" });
  }
  let dim = "", key = "";
  try {
    if (c.p.startsWith("/stats/c/")) { dim = "cat"; key = decodeURIComponent(c.p.slice(9)).slice(0, 120); }
    else if (c.p.startsWith("/stats/o/")) { dim = "org"; key = decodeURIComponent(c.p.slice(9)).slice(0, 40); }
  } catch { return null; }
  if (!dim || !key) return null;
  const rows = await statsMonth(env, dim, key, since, 120);
  const label = dim === "org" ? (await orgName(env, key)) || key : key;
  const title = `${label} 낙찰률·경쟁률`;
  if (!rows.length) return html(page(env, { title, noindex: true, body: `${head(esc(title), "", crumb(label))}<p class="empty-note">이 ${dim === "org" ? "기관" : "분류"}의 집계가 아직 없습니다. 데이터를 모으는 중입니다.</p>` }), 404);
  const base = c.p;
  const body = `${head(esc(title), `${esc(label)} ${dim === "org" ? "기관" : "분류"}의 최근 24개월 개찰 결과입니다.`, crumb(label))}
  <section class="card">${statsBody(label, `${label}`, rows, kind, base)}</section>
  <p class="links">${dim === "cat" ? `<a href="/c/${encodeURIComponent(key)}">${esc(key)} 진행 중 공고</a>` : `<a href="/agency/${encodeURIComponent(key)}">이 기관 입찰 분석</a><a href="/concentration/o/${encodeURIComponent(key)}">이 기관 수주 집중도</a>`}<a href="/stats">다른 분류·기관 보기</a></p>`;
  return html(page(env, { title, desc: `${label}의 월별 평균 낙찰률과 참가 업체 수 (나라장터 개찰 결과).`, body, canonical: kind ? "" : c.p, noindex: !!kind }), 200, { "cache-control": "public, max-age=600" });
}

/** 공고 상세의 작은 상자: 같은 분류의 최근 12개월 (기본키 앞부분으로만 읽는다) */
export async function statsBox(env, category) {
  if (!category || !hasBinding(env, "HIST")) return "";
  const rows = await statsMonth(env, "cat", category, sinceYm(12), 60);
  const { total } = summarize(rows);
  if (!total.awards) return "";
  return `<section class="card" id="stats-box"><h2>${esc(category)} 최근 12개월 낙찰</h2>
    <div class="kv2"><div><span>낙찰</span><b>${n(total.awards)}건</b></div><div><span>평균 낙찰률</span><b>${pct(total.rate, 2)}</b></div><div><span>평균 참가 업체</span><b>${total.prtcpt == null ? "-" : `${total.prtcpt.toFixed(1)}곳`}</b></div><div><span>유찰 비율</span><b>${pct(total.nobidRate)}</b></div></div>
    <p class="links" style="margin:0"><a href="/stats/c/${encodeURIComponent(category)}">월별로 자세히 보기</a></p></section>`;
}
