// [WS5] 기관-업체 수주 집중도. 누구나 볼 수 있다 (업체 상세 /company/<cid> 는 여전히 로그인 필요).
// PC 에이전트(compute_stats)가 만든 HIST.concentration 만 읽는다. 가장 최근 계산(run)의 행만 보인다.
//   /concentration                 순위 (구분·최소 낙찰 건수·이름 검색, 50개씩)
//   /concentration/o/<기관코드>     한 기관에서 낙찰이 몰린 업체
//   공고 상세: 같은 기관에서 점수 50 이상인 업체 상자 (concentrationBox)
// 사업자번호는 보여 주지 않는다. company_optout 에 든 업체는 빼고 보여 준다. 점수는 위법·부정을 뜻하지 않는다고 모든 화면에 적는다.
import { esc, won, bizInfo } from "../util.js";
import { hasBinding } from "../platform.js";
import { html } from "../http.js";
import { cidOf } from "../collect/tables.js";
import { reasons, levelOf, MIN_WINS, WINDOW_YEARS } from "../collect/concentration.js";
import { page, head, n, qs } from "../feature-pages.js";
import { flags, optedOut } from "./common.js";

const KINDS = ["물품", "용역", "공사"];
const MINS = [3, 5, 10, 20];
const PER = 50;
export const DISCLAIMER = "나라장터 개찰 결과를 통계로 정리한 값입니다. 점수가 높다는 것은 '드문 조합'이라는 뜻일 뿐, 특정 기관이나 업체의 위법·부정을 뜻하지 않습니다. 전문성·지역·장비처럼 정당한 이유가 있는 경우가 많습니다.";
const CACHE = { "cache-control": "public, max-age=600" };
// 정정·삭제 요청: 운영자 메일이 있으면 메일, 없으면 약관의 문의처
const fixHref = (env, what) => { const m = bizInfo(env).email; return m ? `mailto:${m}?subject=${encodeURIComponent(`[정정·삭제 요청] 수주 집중도 ${what}`)}` : "/terms"; };

export const CONC_CSS = `
.conc-filter{display:flex;flex-wrap:wrap;gap:10px 16px;align-items:end;margin:0 0 20px}
.conc-filter>div{display:flex;flex-direction:column;gap:4px;min-width:0}
.conc-filter label{margin:0;font-size:14px;font-weight:600;color:var(--ink-2)}
.conc-filter .q{flex:1 1 16em}
.conc-filter select,.conc-filter input{width:100%}
ol.conc{list-style:none;margin:0;padding:0;border-top:3px double var(--ink)}
ol.conc>li{display:grid;grid-template-columns:72px minmax(0,1fr);gap:16px;padding:18px 0;border-bottom:1px solid var(--rule)}
.score{--c:var(--ink-3);display:grid;place-content:center;justify-items:center;width:64px;height:64px;border:2px solid var(--c);border-radius:2px;box-shadow:inset 0 0 0 2px var(--paper),inset 0 0 0 3px var(--c);color:var(--c);background:var(--paper);font-family:var(--serif);line-height:1.05;transform:rotate(-3deg)}
.score b{font-size:24px;font-variant-numeric:tabular-nums}.score small{font-size:11px;font-weight:700;letter-spacing:.02em}
.score.lv4{--c:var(--seal)}.score.lv3{--c:#a3410e}.score.lv2{--c:#8a5a00}.score.lv1{--c:var(--ink-3);box-shadow:none;border-style:dashed;transform:none}
.conc .rank{font-size:13px;color:var(--ink-3);font-variant-numeric:tabular-nums}
.conc .pair{margin:2px 0 6px;font-family:var(--serif);font-size:18px;font-weight:700;line-height:1.45;word-break:keep-all;overflow-wrap:anywhere}
.conc .pair .nm{display:inline-block}
.conc .pair .arr{margin:0 6px;color:var(--ink-3);font-family:var(--sans,inherit);font-weight:400}
.conc .pair a{color:inherit}
.conc .facts{display:flex;flex-wrap:wrap;gap:4px 14px;margin:0;font-size:15px;color:var(--ink-2);font-variant-numeric:tabular-nums}
.conc .facts b{color:var(--ink)}
.conc .why{display:flex;flex-wrap:wrap;gap:6px;list-style:none;margin:8px 0 0;padding:0}
.conc .why li{padding:1px 8px;border:1px solid var(--rule-2);border-radius:2px;font-size:13px;color:var(--ink-2);background:var(--paper)}
.conc .kind{display:inline-block;margin-right:6px;padding:0 6px;border:1px solid var(--ink);border-radius:2px;font-size:12px;font-weight:600;vertical-align:2px}
.conc-box li{grid-template-columns:56px minmax(0,1fr)!important;padding:12px 0!important}
.conc-box .score{width:50px;height:50px}.conc-box .score b{font-size:19px}.conc-box .score small{font-size:10px}
.conc-box .pair{font-size:16px}
.howto{margin:24px 0 0;font-size:15px;color:var(--ink-2)}
.howto dl{display:grid;grid-template-columns:max-content minmax(0,1fr);gap:4px 16px;margin:8px 0 0}
.howto dt{font-weight:600;color:var(--ink)}.howto dd{margin:0}
@media(max-width:560px){ol.conc>li{grid-template-columns:56px minmax(0,1fr);gap:12px}.score{width:52px;height:52px}.score b{font-size:20px}.conc .pair{font-size:16px}}
`;

const scoreSeal = (score) => {
  const [, label, cls] = levelOf(score);
  return `<span class="score ${cls}" role="img" aria-label="집중도 ${Number(score)}점, ${label}"><b>${Number(score)}</b><small>${label}</small></span>`;
};

/** 가장 최근 계산한 날 (없으면 "") */
export async function latestRun(env) {
  if (!hasBinding(env, "HIST")) return "";
  try { return (await env.HIST.prepare("SELECT MAX(run) AS r FROM concentration").first())?.r || ""; } catch { return ""; }
}

async function withoutOptOut(env, rows) {
  if (!rows.length) return rows;
  const out = await optedOut(env, rows.map((r) => r.bizno));
  return out.size ? rows.filter((r) => !out.has(r.bizno)) : rows;
}

/** 한 행 → 목록 항목 HTML. companyLink: 로그인한 사람에게만 업체 상세 링크 */
async function item(env, r, rank, { orgLink = true } = {}) {
  const cid = env.USER ? await cidOf(env, r.bizno) : null;
  const nm = cid ? `<a href="/company/${esc(cid)}">${esc(r.nm)}</a>` : esc(r.nm);
  const org = orgLink ? `<a href="/concentration/o/${encodeURIComponent(r.org_cd)}">${esc(r.org || r.org_cd)}</a>` : esc(r.org || r.org_cd);
  const why = reasons(r);
  const yrs = String(r.years || "").split(",").filter(Boolean);
  return `<li>${scoreSeal(r.score)}<div>
    ${rank ? `<span class="rank">${n(rank)}위</span>` : ""}
    <p class="pair"><span class="kind">${esc(r.kind)}</span>${org}<span class="arr" aria-label="에서 낙찰">↔</span><span class="nm">${nm}</span></p>
    <p class="facts"><span>낙찰 <b>${n(r.wins)}건</b></span><span>금액 <b>${esc(won(r.amt))}</b></span>${yrs.length ? `<span>${esc(yrs[0])}${yrs.length > 1 ? `~${esc(yrs[yrs.length - 1])}` : ""}년</span>` : ""}</p>
    ${why.length ? `<ul class="why">${why.map((w) => `<li>${esc(w)}</li>`).join("")}</ul>` : ""}
  </div></li>`;
}

const howto = `<section class="howto card"><h2>점수는 이렇게 매깁니다</h2>
  <p>최근 ${WINDOW_YEARS}년 개찰 결과에서 같은 기관에 낙찰이 ${MIN_WINS}건 이상인 업체를 골라 100점 만점으로 매깁니다.</p>
  <dl><dt>단독 응찰 25점</dt><dd>참가 업체가 1곳뿐이던 낙찰의 비율</dd>
  <dt>기관 안 점유율 20점</dt><dd>그 기관의 같은 구분 낙찰 중 이 업체 몫 (50% 이상이면 만점)</dd>
  <dt>연속 수주 15점</dt><dd>해마다 끊기지 않고 낙찰한 햇수</dd>
  <dt>높은 낙찰률 15점</dt><dd>예정가격의 99% 이상으로 낙찰한 비율</dd>
  <dt>반복 낙찰 15점</dt><dd>낙찰 건수 (20건이면 만점)</dd>
  <dt>금액 규모 10점</dt><dd>낙찰 금액 합계</dd></dl>
  <p>공공기관·협회·조합 같은 단체가 받은 낙찰과, 기관 이름과 업체 이름이 같은 경우는 뺍니다.</p></section>`;

const notReady = (env, title, crumb = "") => html(page(env, { title, noindex: true, extraCss: CONC_CSS, body: `${head(esc(title), "", crumb)}
  <p class="empty-note">과거 낙찰 결과를 모으는 중입니다. 낙찰 자료가 쌓이면 기관마다 낙찰이 몰린 업체를 이곳에 보여 드립니다.</p>
  <p class="links"><a href="/">진행 중인 공고 보기</a><a href="/stats">낙찰률·경쟁률 통계</a></p>${howto}` }), 200, CACHE);

function intParam(v, list, dflt) { const x = Number(v); return list.includes(x) ? x : dflt; }

async function listPage(env, c) {
  const title = "기관-업체 수주 집중도";
  const f = await flags(env);
  if (!f.on("concentration") || !hasBinding(env, "HIST")) return notReady(env, title);
  const run = await latestRun(env);
  if (!run) return notReady(env, title);
  const sp = c.url.searchParams;
  const kind = KINDS.includes(sp.get("kind")) ? sp.get("kind") : "";
  const min = intParam(sp.get("min"), MINS, 5);
  const q = String(sp.get("q") || "").trim().slice(0, 30);
  const pg = Math.max(1, Math.min(40, Number.parseInt(sp.get("page") || "1", 10) || 1));
  const where = ["run = ?1", "wins >= ?2"], args = [run, min];
  if (kind) { where.push(`kind = ?${args.length + 1}`); args.push(kind); }
  if (q.length >= 2) { const like = `%${q.replace(/[%_\\]/g, "\\$&")}%`; where.push(`(org LIKE ?${args.length + 1} ESCAPE '\\' OR nm LIKE ?${args.length + 1} ESCAPE '\\')`); args.push(like); }
  const index = kind ? "idx_conc_kind" : "idx_conc_rank";
  let rows = [];
  try {
    rows = (await env.HIST.prepare(`SELECT * FROM concentration INDEXED BY ${index} WHERE ${where.join(" AND ")} ORDER BY score DESC, wins DESC LIMIT ${PER + 1} OFFSET ${(pg - 1) * PER}`).bind(...args).all()).results || [];
  } catch { rows = []; }
  const more = rows.length > PER;
  rows = await withoutOptOut(env, rows.slice(0, PER));
  const filtered = !!(kind || q || min !== 5 || pg > 1);
  const self = { kind, min: min === 5 ? "" : min, q };
  const form = `<form class="conc-filter card" method="get" action="/concentration" role="search">
    <div><label for="ck">구분</label><select id="ck" name="kind"><option value="">전체</option>${KINDS.map((k) => `<option${k === kind ? " selected" : ""}>${k}</option>`).join("")}</select></div>
    <div><label for="cm">최소 낙찰</label><select id="cm" name="min">${MINS.map((m) => `<option value="${m}"${m === min ? " selected" : ""}>${m}건 이상</option>`).join("")}</select></div>
    <div class="q"><label for="cq">기관·업체 이름</label><input id="cq" name="q" value="${esc(q)}" placeholder="예: 국토교통부, 한빛" maxlength="30" autocomplete="off"></div>
    <div><button class="btn">보기</button></div></form>`;
  const list = rows.length
    ? `<ol class="conc">${(await Promise.all(rows.map((r, i) => item(env, r, (pg - 1) * PER + i + 1)))).join("")}</ol>`
    : `<p class="empty-note">이 조건에 맞는 조합이 없습니다.${q && q.length < 2 ? " 이름은 두 글자 이상 넣어 주세요." : ""}</p>`;
  const pager = (pg > 1 || more) ? `<nav class="pager" aria-label="쪽">${pg > 1 ? `<a href="/concentration${qs({ ...self, page: pg - 1 > 1 ? pg - 1 : "" })}" rel="prev nofollow">이전</a>` : ""}<span>${n(pg)}쪽</span>${more ? `<a href="/concentration${qs({ ...self, page: pg + 1 })}" rel="next nofollow">다음</a>` : ""}</nav>` : "";
  const body = `${head(title, `한 기관에서 같은 업체에 낙찰이 몰린 조합을 점수로 보여 줍니다. 들어갈 공고를 고를 때 '이 기관은 특정 업체가 계속 가져가는지' 미리 확인하세요.`)}
    <p class="warnline">${esc(DISCLAIMER)}</p>
    ${form}${list}${pager}
    <p class="disclaimer">${esc(run)} 계산 · 최근 ${WINDOW_YEARS}년 개찰 결과 · 업체 상세는 로그인하면 볼 수 있습니다. 내용이 틀렸거나 빼기를 원하면 <a href="${esc(fixHref(env, "목록"))}">정정 요청</a>을 보내 주세요.</p>
    ${howto}`;
  return html(page(env, { title, desc: "나라장터 개찰 결과로 본 기관별 낙찰 집중 업체. 단독 응찰, 점유율, 연속 수주로 매긴 점수.", body, canonical: filtered ? "" : "/concentration", noindex: filtered, extraCss: CONC_CSS }), 200, CACHE);
}

// 한 기관의 행만 읽는다: +run 은 순위용 인덱스(run, score)를 고르지 못하게 하는 표시다.
// 이 표시가 없으면 SQLite 가 그 인덱스를 골라 모든 기관의 행(수만 건)을 훑는다. 기본 키(org_cd, …)를 타면 그 기관의 몇 줄만 읽는다
async function orgPage(env, c, code) {
  const crumb = (t) => `<a href="/">공고 검색</a> › <a href="/concentration">수주 집중도</a> › <span>${esc(t)}</span>`;
  const f = await flags(env);
  if (!f.on("concentration") || !hasBinding(env, "HIST")) return notReady(env, "기관별 수주 집중도", crumb("기관"));
  const run = await latestRun(env);
  if (!run) return notReady(env, "기관별 수주 집중도", crumb("기관"));
  let rows = [];
  try { rows = (await env.HIST.prepare("SELECT * FROM concentration WHERE org_cd = ?1 AND +run = ?2 ORDER BY score DESC, wins DESC LIMIT 50").bind(code, run).all()).results || []; } catch { rows = []; }
  rows = await withoutOptOut(env, rows);
  const orgName = rows.find((r) => r.org)?.org || code;
  const title = `${orgName} 수주 집중도`;
  if (!rows.length) return html(page(env, { title, noindex: true, extraCss: CONC_CSS, body: `${head(esc(title), "", crumb(orgName))}<p class="empty-note">이 기관에서 낙찰이 ${MIN_WINS}건 이상 몰린 업체가 없거나, 아직 자료가 모이지 않았습니다.</p><p class="links"><a href="/concentration">전체 순위 보기</a></p>` }), 404, CACHE);
  const body = `${head(esc(title), `${esc(orgName)}에서 최근 ${WINDOW_YEARS}년 동안 낙찰을 여러 번 받은 업체입니다.`, crumb(orgName))}
    <p class="warnline">${esc(DISCLAIMER)}</p>
    <ol class="conc">${(await Promise.all(rows.map((r, i) => item(env, r, i + 1, { orgLink: false })))).join("")}</ol>
    <p class="links"><a href="/agency/${encodeURIComponent(code)}">이 기관 입찰 분석</a><a href="/stats/o/${encodeURIComponent(code)}">이 기관 낙찰률·경쟁률</a><a href="/concentration">전체 순위</a></p>
    <p class="disclaimer">${esc(run)} 계산 · 내용이 틀렸거나 빼기를 원하면 <a href="${esc(fixHref(env, code))}">정정 요청</a>을 보내 주세요.</p>`;
  return html(page(env, { title, desc: `${orgName}에서 낙찰이 몰린 업체와 단독 응찰·연속 수주 현황 (나라장터 개찰 결과).`, body, canonical: c.p, noindex: false, extraCss: CONC_CSS }), 200, CACHE);
}

export async function handle(req, env, c) {
  if (c.m !== "GET") return null;
  if (c.p === "/concentration") return listPage(env, c);
  if (c.p.startsWith("/concentration/o/")) {
    let code = "";
    try { code = decodeURIComponent(c.p.slice(17)).trim(); } catch { return null; }
    if (!/^[A-Za-z0-9]{1,20}$/.test(code)) return null;
    return orgPage(env, c, code);
  }
  return null;
}

/** 공고 상세의 작은 상자: 같은 기관에서 점수 50 이상인 업체 (최대 3곳). 없으면 "" */
export async function concentrationBox(env, orgCd) {
  if (!orgCd || !hasBinding(env, "HIST")) return "";
  const run = await latestRun(env);
  if (!run) return "";
  let rows = [];
  try { rows = (await env.HIST.prepare("SELECT * FROM concentration WHERE org_cd = ?1 AND +run = ?2 AND score >= 50 ORDER BY score DESC, wins DESC LIMIT 5").bind(orgCd, run).all()).results || []; } catch { return ""; }
  rows = (await withoutOptOut(env, rows)).slice(0, 3);
  if (!rows.length) return "";
  // 공고 상세는 기능 페이지 CSS 를 싣지 않으므로 상자에 필요한 CSS 를 함께 넣는다 (CSP 는 style 을 허락한다)
  return `<style>${CONC_CSS}</style><section class="card conc-box" id="conc-box"><h2>이 기관에서 낙찰이 몰린 업체</h2>
    <ol class="conc">${(await Promise.all(rows.map((r) => item(env, r, 0, { orgLink: false })))).join("")}</ol>
    <p class="links" style="margin:8px 0 0"><a href="/concentration/o/${encodeURIComponent(orgCd)}">이 기관 전체 보기</a></p>
    <p class="disclaimer">통계로 본 드문 조합일 뿐, 위법·부정을 뜻하지 않습니다.</p></section>`;
}

/** 사이트맵에 /concentration 을 넣어도 되나 */
export async function concentrationIndexable(env) {
  try { return hasBinding(env, "HIST") && (await flags(env)).on("concentration") && !!(await latestRun(env)); } catch { return false; }
}
