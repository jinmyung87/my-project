// [WS4] 기능 페이지 경로 묶음 (/me, /company, /competitors, /expiring, /stats, /proposal…, /ai-proposal)
// 처리기 규약 (WS0 route): handle(req, env, c) → Response | null
//   c = { url, p: url.pathname, m: "GET"(HEAD 포함)|"POST"|"PUT"|"DELETE", head: boolean, ctx }
//   env.USER: 로그인 사용자 또는 null (모양은 src/session.js 주석). null 을 돌려주면 다음 처리기로 넘어간다.
//   POST 본문은 route() 가 이미 크기 제한·CSRF 검사를 마친 상태로 넘어온다.
// 기존 페이지(목록·상세)에 붙이는 부품도 여기서 만든다: listDecorator(목록 배지), bidDecor(상세의 판별·첨부·통계·사건).
import { esc } from "../util.js";
import { text } from "../http.js";
import { bidExtras, childrenFor, SRC_LABEL, EVENT_LABEL } from "../collect/read.js";
import { isAllowedAttachUrl, SOURCE_HOSTS } from "../collect/urls.js";
import { unpackChange, CHANGE_NOTE, CHANGE_NONE, CHANGE_NOPREV } from "../collect/diff.js";
import { hasBinding } from "../platform.js";
import { logEvent } from "../monitor.js";
import { ME_JS } from "../client/me-js.js";
import { CALC_JS } from "../client/calc-js.js";
import * as bidcalc from "./bidcalc.js";
import * as saved from "./saved.js";
import * as ledger from "./ledger.js";
import * as push from "./push.js";
import * as summary from "./summary.js";
import { checklistBox, classifyAttach } from "./checklist.js";
import { eligBadge } from "../feature-pages.js";
import { judge, VERDICT_LABEL, DISCLAIMER } from "./eligibility.js";
import { loadProfile, flags } from "./common.js";
import { statsBox, statsIndexable } from "./stats.js";
import { SAMPLE } from "../sample-data.js";
import * as me from "./me.js";
import * as competitors from "./competitors.js";
import * as expiry from "./expiry.js";
import * as stats from "./stats.js";
import * as proposals from "./proposals.js";
import * as landing from "./landing.js";
import * as concentration from "./concentration.js";
import * as agencies from "./agencies.js";

const MODULES = [me, competitors, expiry, stats, concentration, agencies, proposals, landing, bidcalc, saved, ledger, push, summary];
// [출시 5] 서류함: 공고 화면·관리 화면·수신 중단이 쓰는 부품
export const savedState = saved.savedState, savedCount = saved.savedCount, ledgerCount = ledger.ledgerCount;
// [바로 알림] 관리 화면의 '바로 알림' 카드와 정리 기준
export const pushOn = push.pushOn, pushInfo = push.pushInfo, pushCard = push.pushCard, PUSH_FAIL_MAX = push.FAIL_MAX, PUSH_DEAD_DAYS = push.DEAD_DAYS;
/** 수신 중단(구독 삭제) 때 함께 지우는 것: 서류함, 투찰 장부, 바로 알림을 켠 기기, AI 요약을 요청한 기록 */
export async function purgeSaved(env, subId) { await saved.purgeSaved(env, subId); await ledger.purgeLedger(env, subId); await push.purgePush(env, subId); await summary.purgeSummaryReqs(env, subId); }

export async function handle(req, env, c) {
  if (c.p === "/me.js" && c.m === "GET") return text(ME_JS, 200, "text/javascript", { "cache-control": "public, max-age=3600" });
  if (c.p === "/calc.js" && c.m === "GET") return text(CALC_JS, 200, "text/javascript", { "cache-control": "public, max-age=3600" });
  for (const mod of MODULES) {
    const r = await mod.handle(req, env, c);
    if (r) return r;
  }
  return null;
}

/** 목록 배지: 로그인했고 회사 정보가 있으면 Map(id → 배지 HTML). 아니면 null (질의 2번: 면허·지역 행) */
export async function listDecorator(env, rows) {
  if (!env.USER || !rows?.length) return null;
  try {
    const f = await flags(env);
    if (!f.on("eligibility")) return null;
    const profile = await loadProfile(env, env.USER.id);
    if (!profile) return null;
    const kids = await childrenFor(env, rows.slice(0, 50).map((b) => b.id));
    const out = new Map();
    for (const b of rows.slice(0, 50)) {
      const v = judge(b, profile, kids.get(b.id) || {}).verdict;
      if (v !== "unknown") out.set(b.id, eligBadge(v, VERDICT_LABEL[v]));
    }
    return out;
  } catch { return null; }
}

// 면허가 다른 면허를 포함하는 경우 (HIST.indstryty.incl, 기본키로만 읽는다)
async function inclusions(env, profile) {
  const codes = [...new Set(profile.licenses.map((l) => l.code).filter(Boolean))].slice(0, 60);
  if (!codes.length || !hasBinding(env, "HIST")) return {};
  try {
    const { results } = await env.HIST.prepare(`SELECT code, incl FROM indstryty WHERE code IN (${codes.map(() => "?").join(",")})`).bind(...codes).all();
    const byCode = new Map(results.map((r) => [r.code, String(r.incl || "").split(/[,/|]/).map((s) => s.trim()).filter(Boolean)]));
    return Object.fromEntries(profile.licenses.filter((l) => byCode.get(l.code)?.length).map((l) => [l.name, byCode.get(l.code)]));
  } catch { return {}; }
}

// [출시 7] 첨부 파일 이름으로 알아본 종류 꼬리표 (알 수 없으면 붙이지 않는다)
const tagOf = (a) => { const c = a.k === "std" ? { label: "공고문" } : classifyAttach(a.n); return c ? ` <span class="muted att-kind">${esc(c.label)}</span>` : ""; };

const EV_TEXT = {
  nobid: (e) => `<b>유찰된 공고입니다.</b>${e.detail ? ` 사유: ${esc(String(e.detail).slice(0, 120))}.` : ""} 재공고가 나오면 이 화면과 아침 메일에서 알려 드립니다.`,
  rebid: (e) => `<b>재입찰 공고입니다.</b>${e.detail ? ` 사유: ${esc(String(e.detail).slice(0, 120))}.` : ""}`,
  renotice: (e) => `<b>재공고입니다.</b>${e.ref ? ` 이전 공고번호 ${esc(e.ref)}.` : ""} 앞선 공고가 유찰되어 다시 나온 공고일 수 있습니다.`,
};

/** [출시 3] 정정공고의 '이번 정정에서 바뀐 것' 표 (change 사건의 detail). 값은 모두 esc() 를 거친다.
 *  기능 스위치와 상관없이 보인다: 정정 사실은 공고 자체의 정보다 */
export function changeBox(e) {
  const c = unpackChange(e?.detail);
  if (!c) return "";
  const fromOk = /^[A-Za-z0-9가-힣_.-]{1,60}$/.test(c.from);
  const rows = c.items.map((i) => `<tr><th scope="row">${esc(i.label)}</th><td>${esc(i.before)}</td><td>${esc(i.after)}</td></tr>`).join("");
  return `<section class="card" id="changes" data-ev="change"><h2>이번 정정에서 바뀐 것</h2>
    <p><b>정정된 공고입니다.</b> ${fromOk ? `<a href="/bid/${encodeURIComponent(c.from)}" rel="nofollow">이전 차수</a>와 비교했습니다.` : ""}${c.rsn ? ` 공고에 적힌 정정 사유: ${esc(c.rsn)}` : ""}</p>
    ${rows ? `<table class="kv"><thead><tr><th scope="col">항목</th><th scope="col">정정 전</th><th scope="col">정정 후</th></tr></thead><tbody>${rows}</tbody></table>` : `<p>${esc(c.noPrev ? CHANGE_NOPREV : CHANGE_NONE)}</p>`}
    <p class="disclaimer">${esc(CHANGE_NOTE)}</p></section>`;
}

/** 공고 상세에 붙일 부품 → { banner, elig, attach, check, stats, ai, sum, src, calc, sched } (모두 HTML 문자열, 이스케이프 끝난 상태)
 *  save: 관리 주소 쿠키로 알아본 구독의 서류함 상태 (saved.savedState 의 결과, 없으면 null) */
export async function bidDecor(env, b, { open = true, canceled = false, save = null } = {}) {
  const out = { banner: "", elig: "", attach: "", stats: "", ai: "", sum: "", src: null, calc: "", sched: "", check: "" };
  // [출시 5] 입찰 일정 카드: DB 를 읽지 않는다. 기능 스위치와 상관없이 보인다 (일정은 공고 자체의 정보다)
  try { out.sched = saved.scheduleBox(b, { open, canceled, save }); } catch {}
  // [출시 4] 하한가 범위 계산 카드: DB 를 읽지 않으므로 아래가 실패해도 남는다. 기능 스위치와 상관없이 보인다
  try { out.calc = bidcalc.calcBox(b, { open }); } catch {}
  // [출시 7] '이 공고에서 챙길 것': 공고 행의 첨부 이름·등록 항목·낙찰방법만 본다 (DB 를 더 읽지 않는다)
  try { out.check = checklistBox(b, { open, canceled, save }); } catch {}
  try {
    const f = await flags(env);
    const ex = await bidExtras(env, b.id);
    // 출처: 다른 기관 공고면 출처 표시와 '기관 원문 보기' (허용 목록을 통과한 주소만)
    if (b.src && b.src !== "g2b") out.src = { label: SRC_LABEL[b.src] || b.src, url: isAllowedAttachUrl(b.url, [...f.hosts, ...(SOURCE_HOSTS[b.src] || [])]) ? b.url : "" };
    const chg = (ex.events || []).find((e) => e.type === "change");
    if (chg) out.banner = changeBox(chg);
    if (f.on("rebid")) {
      const evs = (ex.events || []).filter((e) => EV_TEXT[e.type]);
      if (evs.length) out.banner += evs.map((e) => `<div class="notice warnbox ev-banner" data-ev="${esc(e.type)}">${EV_TEXT[e.type](e)}</div>`).join("");
    }
    if (f.on("eligibility")) {
      if (!env.USER) {
        out.elig = `<section class="card" id="elig"><h2>우리 회사가 참가할 수 있을까요</h2><p>로그인하고 회사 정보(소재지·면허)를 넣으면 공고마다 참가 가능 여부를 표시합니다.</p><p class="links" style="margin:0"><a href="/login?next=${encodeURIComponent(`/bid/${b.id}`)}" rel="nofollow">로그인하고 확인하기</a></p></section>`;
      } else {
        const profile = await loadProfile(env, env.USER.id);
        if (!profile) {
          out.elig = `<section class="card" id="elig"><h2>참가 자격</h2><p>회사 정보를 넣으면 이 공고의 지역·면허 조건과 비교해 드립니다.</p><p class="links" style="margin:0"><a href="/me#profile">회사 정보 넣기</a></p><p class="disclaimer">${esc(DISCLAIMER)}</p></section>`;
        } else {
          const incl = await inclusions(env, profile);
          const r = judge({ ...b, qual: ex.qual ?? b.qual }, profile, { licenses: ex.licenses, regions: ex.regions, incl });
          if (r.partial) await logEvent(env, "info", "elig", `partial ${b.id}`);
          const seal = { ok: "가능", check: "확인", no: "어려움", unknown: "정보 부족" }[r.verdict];
          out.elig = `<section class="card" id="elig"><h2>참가 자격</h2>
            <div class="verdict"><span class="seal ${r.verdict === "no" ? "" : esc(r.verdict)}" aria-hidden="true"><span class="seal-n">${esc(seal)}</span></span><div><b class="verdict-t">${esc(VERDICT_LABEL[r.verdict])}</b><p class="muted" style="margin:2px 0 0">${esc(profile.corp_nm || "우리 회사")} 정보로 판별했습니다. <a href="/me#profile">회사 정보 고치기</a></p></div></div>
            ${r.labels.length ? `<ul class="labels">${r.labels.map((l) => `<li class="${esc(l.k)}">${esc(l.t)}</li>`).join("")}</ul>` : ""}
            <p class="disclaimer">${esc(DISCLAIMER)}</p></section>`;
        }
      }
    }
    if (f.on("attachments")) {
      const list = (Array.isArray(ex.attach) ? ex.attach : []).filter((a) => a && isAllowedAttachUrl(a.u, f.hosts)).slice(0, 30);
      if (list.length) out.attach = `<section class="card" id="attach"><h2>첨부 파일</h2><ul class="feed">${list.map((a) => `<li><a href="${esc(a.u)}" target="_blank" rel="noopener nofollow">${esc(a.n || "첨부 파일")}<span class="sr"> (새 창)</span></a>${tagOf(a)}</li>`).join("")}</ul><p class="disclaimer">원문 사이트의 파일입니다. 받기 전에 파일 이름을 확인하세요. 이름 옆의 종류는 파일 이름으로 알아본 것입니다.</p></section>`;
    }
    // [AI 공고 요약] 버튼 하나. 이 화면은 보관되므로 사람마다 다른 내용은 넣지 않는다
    if (f.on("summary")) out.sum = await summary.summaryLink(env, b, (Array.isArray(ex.attach) ? ex.attach : []).filter((a) => a && isAllowedAttachUrl(a.u, f.hosts)), open && !canceled);
    if (f.on("stats")) out.stats = await statsBox(env, b.category);
    if (f.on("agencies") && b.org_cd) out.stats += await agencies.agencyBox(env, b.org_cd);
    if (f.on("concentration") && b.org_cd) out.stats += await concentration.concentrationBox(env, b.org_cd);
    if (env.USER && open && f.on("proposals") && f.s.ai_enabled === "1") out.ai = `<a class="btn ghost" href="/proposal/new?bid=${encodeURIComponent(b.id)}" id="ai-proposal-btn">AI 제안서 초안 요청</a>`;
  } catch (e) {
    try { await logEvent(env, "warn", "features", `bidDecor ${String(e?.message || e).slice(0, 160)}`); } catch {}
  }
  return out;
}
export { EVENT_LABEL };

/** 사이트맵에 넣을 WS4 공개 경로 (색인 가능한 것만) */
export async function sitemapPaths(env) {
  return ["/ai-proposal", "/tools/bid-calc", ...(SAMPLE ? ["/ai-proposal/sample"] : []), ...((await statsIndexable(env)) ? ["/stats"] : []), ...((await concentration.concentrationIndexable(env)) ? ["/concentration"] : []), ...((await agencies.agenciesIndexable(env)) ? ["/agencies"] : [])];
}
