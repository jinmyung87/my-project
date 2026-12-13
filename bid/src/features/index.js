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
import { hasBinding } from "../platform.js";
import { logEvent } from "../monitor.js";
import { ME_JS } from "../client/me-js.js";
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

const MODULES = [me, competitors, expiry, stats, concentration, agencies, proposals, landing];

export async function handle(req, env, c) {
  if (c.p === "/me.js" && c.m === "GET") return text(ME_JS, 200, "text/javascript", { "cache-control": "public, max-age=3600" });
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

const EV_TEXT = {
  nobid: (e) => `<b>유찰된 공고입니다.</b>${e.detail ? ` 사유: ${esc(String(e.detail).slice(0, 120))}.` : ""} 재공고가 나오면 이 화면과 아침 메일에서 알려 드립니다.`,
  rebid: (e) => `<b>재입찰 공고입니다.</b>${e.detail ? ` 사유: ${esc(String(e.detail).slice(0, 120))}.` : ""}`,
  renotice: (e) => `<b>재공고입니다.</b>${e.ref ? ` 이전 공고번호 ${esc(e.ref)}.` : ""} 앞선 공고가 유찰되어 다시 나온 공고일 수 있습니다.`,
};

/** 공고 상세에 붙일 부품 → { banner, elig, attach, stats, ai, src } (모두 HTML 문자열, 이스케이프 끝난 상태) */
export async function bidDecor(env, b, { open = true } = {}) {
  const out = { banner: "", elig: "", attach: "", stats: "", ai: "", src: null };
  try {
    const f = await flags(env);
    const ex = await bidExtras(env, b.id);
    // 출처: 다른 기관 공고면 출처 표시와 '기관 원문 보기' (허용 목록을 통과한 주소만)
    if (b.src && b.src !== "g2b") out.src = { label: SRC_LABEL[b.src] || b.src, url: isAllowedAttachUrl(b.url, [...f.hosts, ...(SOURCE_HOSTS[b.src] || [])]) ? b.url : "" };
    if (f.on("rebid")) {
      const evs = (ex.events || []).filter((e) => EV_TEXT[e.type]);
      if (evs.length) out.banner = evs.map((e) => `<div class="notice warnbox ev-banner" data-ev="${esc(e.type)}">${EV_TEXT[e.type](e)}</div>`).join("");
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
      if (list.length) out.attach = `<section class="card" id="attach"><h2>첨부 파일</h2><ul class="feed">${list.map((a) => `<li><a href="${esc(a.u)}" target="_blank" rel="noopener nofollow">${esc(a.n || "첨부 파일")}<span class="sr"> (새 창)</span></a>${a.k === "spec" ? ' <span class="muted">규격서</span>' : ""}</li>`).join("")}</ul><p class="disclaimer">원문 사이트의 파일입니다. 받기 전에 파일 이름을 확인하세요.</p></section>`;
    }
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
  return ["/ai-proposal", ...(SAMPLE ? ["/ai-proposal/sample"] : []), ...((await statsIndexable(env)) ? ["/stats"] : []), ...((await concentration.concentrationIndexable(env)) ? ["/concentration"] : []), ...((await agencies.agenciesIndexable(env)) ? ["/agencies"] : [])];
}
