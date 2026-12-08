// [WS4] AI 제안서 요청 흐름 (명세 5.8, 3.6)
//   GET  /proposals                     내 제안서 목록
//   GET  /proposal/new?bid=<id>         요청 화면: 감지한 첨부, 회사 정보 완성도, 경고문, 동의
//   POST /api/proposal                  만들기 (status new). 사용자당 1시간 5번
//   POST /api/proposal/<id>/upload      제안요청서 직접 올리기 (본문 그대로, ?name=, x-csrf 헤더). hwp·hwpx·pdf·docx, 25MB, 5개
//   POST /api/proposal/<id>/submit      요청 보내기 → 관리자면 approved(바로 시작), 아니면 requested(승인 대기)
//   POST /api/proposal/<id>/draft       미리보기를 보고 본문 만들기 (ai_proposal phase=draft)
//   POST /api/proposal/<id>/ack         "AI 초안이며 검토 후 제출" 확인 → 내려받기 열림
//   POST /api/proposal/<id>/cancel      취소
//   GET  /proposal/<id>                 진행 상황과 미리보기
//   GET  /api/proposal/<id>             상태 JSON (/me.js 가 진행 중일 때 30초마다 본다)
//   GET  /proposal/<id>/file/<name>     내려받기: 본인(또는 관리자)·ack_at·files 목록에 있는 이름만
// 관문: ai_enabled, 베타 또는 관리자, AI 동의(consent_ai_at), 사용자 월 한도(기본 3), 월 예산.
import { esc, won } from "../util.js";
import { bidExtras } from "../collect/read.js";
import { isAllowedAttachUrl } from "../collect/urls.js";
import { aiAllowed, aiConfig } from "../admin-settings.js";
import { startProposalPipeline, enqueue, cancel as cancelJob } from "../jobs.js";
import { files as filesOf } from "../platform.js";
import { requireUser, notFound } from "../auth.js";
import { html, json, limited, csrfField, SEC, PRIVATE } from "../http.js";
import { page, head, flash, postForm, mdToHtml, kyul } from "../feature-pages.js";
import { loadProfile, see, bad, formOf, flags } from "./common.js";

const PRIV = { "cache-control": "no-store, private" };
export const STATUS_LABEL = {
  new: "요청 전", requested: "승인 대기", approved: "승인됨", running: "자료 분석 중", preview_ready: "미리보기 준비됨",
  drafting: "본문 작성 중", done: "완성", failed: "멈춤", rejected: "반려", canceled: "취소",
};
export const WARNING = "AI가 만든 초안입니다. 사실과 다른 내용이나 빠진 요건이 있을 수 있습니다. 실적·인력·인증은 실제와 꼭 맞춰 고치세요. 거짓 서류를 내면 국가계약법 시행령 제76조에 따라 입찰참가자격이 제한될 수 있습니다.";
const ACK_TEXT = "이 문서는 AI 초안이며, 내용을 검토하고 고친 뒤에 제출하겠습니다.";
const EXT = ["hwp", "hwpx", "pdf", "docx"];
const MAX_UPLOAD = 25 * 1024 * 1024;
const ACTIVE = ["requested", "approved", "running", "preview_ready", "drafting"];
const ID_RE = /^[0-9a-f]{32}$/;
const newId = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
const parse = (s, d) => { try { return s ? JSON.parse(s) : d; } catch { return d; } };

/** 파일 앞부분 바이트로 형식 확인 */
export function magicOk(ext, b) {
  const h = (i) => b[i];
  if (ext === "pdf") return h(0) === 0x25 && h(1) === 0x50 && h(2) === 0x44 && h(3) === 0x46;
  if (ext === "hwp") return h(0) === 0xd0 && h(1) === 0xcf && h(2) === 0x11 && h(3) === 0xe0;
  if (ext === "hwpx" || ext === "docx") return h(0) === 0x50 && h(1) === 0x4b && h(2) === 0x03 && h(3) === 0x04;
  return false;
}

const GATE_MSG = {
  disabled: "지금은 AI 제안서 요청을 받지 않습니다.",
  not_beta: "AI 제안서는 지금 베타 사용자만 쓸 수 있습니다. 운영자에게 베타 신청을 해 주세요.",
  budget: "이번 달 AI 사용 예산이 다 찼습니다. 다음 달 1일에 다시 열립니다.",
  consent: "AI 초안 작성(해외 전송)에 동의해야 요청할 수 있습니다.",
  limit: "이번 달 요청 한도를 다 썼습니다.",
};
async function monthCount(env, uid, now = new Date()) {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
  try { return Number((await env.DB.prepare("SELECT COUNT(*) AS n FROM proposals WHERE user_id=? AND created_at >= ? AND status NOT IN ('new','rejected','canceled')").bind(uid, start).first())?.n) || 0; } catch { return 0; }
}
/** 관문 → { ok, reason, status } (status: 거절할 때 HTTP 코드) */
export async function gate(env, user, { forSubmit = false } = {}) {
  const a = await aiAllowed(env, user);
  if (!a.ok) return { ok: false, reason: a.reason, status: 403 };
  const prof = await loadProfile(env, user.id);
  if (!prof?.consent_ai_at) return { ok: false, reason: "consent", status: 403, profile: prof };
  if (forSubmit && !user.isAdmin) {
    const cfg = await aiConfig(env);
    if (cfg.userMonthlyLimit > 0 && (await monthCount(env, user.id)) >= cfg.userMonthlyLimit) return { ok: false, reason: "limit", status: 429, profile: prof };
  }
  return { ok: true, reason: "", profile: prof };
}
const gatePage = (env, g, extra = "") => html(page(env, { title: "AI 제안서", body: `${head("AI 제안서 초안")}<p class="notice err" role="alert">${esc(GATE_MSG[g.reason] || "지금은 요청할 수 없습니다.")}</p>${extra}<p class="links"><a href="/ai-proposal">AI 제안서 안내</a><a href="/me">내 정보</a></p>` }), g.status || 403, PRIV);

async function own(env, id) {
  if (!ID_RE.test(id || "")) return null;
  const p = await env.DB.prepare("SELECT * FROM proposals WHERE id=?").bind(id).first().catch(() => null);
  if (!p) return null;
  if (p.user_id !== env.USER.id && !env.USER.isAdmin) return null;
  return p;
}

// ---------------------------------------------------------------- 화면
const STEPS = [["요청", ["new"]], ["승인", ["requested"]], ["자료 수집", ["approved", "running"]], ["미리보기", ["preview_ready"]], ["본문 작성", ["drafting"]], ["완성", ["done"]]];
function stepline(status) {
  const idx = STEPS.findIndex(([, s]) => s.includes(status));
  const failed = ["failed", "rejected", "canceled"].includes(status);
  return `<ol class="stepline" aria-label="진행 단계">${STEPS.map(([t], i) => `<li class="${failed && i === Math.max(0, idx) ? "fail" : i < idx || status === "done" ? "done" : i === idx ? "now" : ""}"${i === idx ? ' aria-current="step"' : ""}>${esc(t)}</li>`).join("")}</ol>`;
}

// 미리보기 JSON 을 안전하게 그린다 (모르는 모양은 글자로)
function any(v, depth = 0) {
  if (v == null || v === "") return "";
  if (typeof v !== "object") return esc(String(v).slice(0, 4000));
  if (depth > 3) return esc(JSON.stringify(v).slice(0, 400));
  if (Array.isArray(v)) return `<ul>${v.slice(0, 80).map((x) => `<li>${any(x, depth + 1)}</li>`).join("")}</ul>`;
  const title = v.title || v.name || v.item || v.text;
  const rest = Object.entries(v).filter(([k]) => !["title", "name", "item", "text", "id"].includes(k));
  return `${title ? `<b>${esc(String(title).slice(0, 300))}</b>` : ""}${rest.length ? `<dl class="pv">${rest.slice(0, 12).map(([k, x]) => `<dt>${esc(k)}</dt><dd>${any(x, depth + 1)}</dd>`).join("")}</dl>` : ""}`;
}
const PV_PARTS = [["requirements", "제안요청 요건"], ["evaluation", "평가 항목"], ["eligibility", "참가 자격"], ["win_themes", "강조할 점"], ["writing_rules", "작성 규칙"], ["confirm_list", "회사가 확인할 것"], ["open_questions", "발주기관에 물어볼 것"], ["page_budget", "쪽수 배분"]];
export function previewHtml(pv) {
  if (!pv || typeof pv !== "object") return "";
  const sum = pv.summary_md ? mdToHtml(String(pv.summary_md), { maxChars: 60000 }).html : "";
  const chapters = Array.isArray(pv.chapters) ? pv.chapters.slice(0, 40) : [];
  const mock = pv.engine === "mock";
  return `<section class="card" id="preview"><h2>미리보기</h2>
    ${mock ? '<div class="notice warnbox" id="mock-result" role="status"><b>시험용 가짜 결과입니다.</b> 운영자가 AI 엔진을 시험 모드로 두었습니다. 내용은 이 공고의 제안요청서와 상관없습니다.</div>' : ""}
    ${sum ? `<div class="md">${sum}</div>` : ""}
    ${chapters.length ? `<h3>목차</h3><ol class="toc-ch">${chapters.map((ch) => `<li><b>${esc(ch?.no ?? "")} ${esc(ch?.title ?? (typeof ch === "string" ? ch : ""))}</b>${Array.isArray(ch?.sections) && ch.sections.length ? `<ul>${ch.sections.slice(0, 30).map((s) => `<li>${esc(typeof s === "string" ? s : `${s?.no ?? ""} ${s?.title ?? ""}`)}</li>`).join("")}</ul>` : ""}</li>`).join("")}</ol>` : ""}
    ${PV_PARTS.filter(([k]) => pv[k] != null && pv[k] !== "" && !(Array.isArray(pv[k]) && !pv[k].length)).map(([k, t]) => `<details${k === "confirm_list" ? " open" : ""}><summary>${esc(t)}</summary><div class="pvbody">${any(pv[k])}</div></details>`).join("")}
    ${pv.engine || pv.model ? `<p class="muted">엔진 ${esc(pv.engine || "-")} · 모델 ${esc(pv.model || "-")}</p>` : ""}
  </section>`;
}
const PV_CSS = `
.toc-ch{padding-left:22px}.toc-ch li{margin:6px 0}.toc-ch ul{margin:4px 0 0;color:var(--ink-2);font-size:15px}
details{border-top:1px solid var(--rule);padding:10px 0}details summary{cursor:pointer;font-weight:700;font-family:var(--serif)}
.pvbody{padding:8px 0 0;font-size:15px}.pvbody ul{padding-left:20px;margin:4px 0}
dl.pv{display:grid;grid-template-columns:max-content minmax(0,1fr);gap:2px 12px;margin:4px 0}dl.pv dt{color:var(--ink-3);font-size:14px}dl.pv dd{margin:0}
.uplist{list-style:none;padding:0;margin:8px 0;border-top:1px solid var(--rule)}.uplist li{padding:8px 0;border-bottom:1px solid var(--rule);font-size:15px}
.dropzone{display:block;padding:20px;border:2px dashed var(--rule-2);border-radius:var(--r-sheet);text-align:center;background:var(--desk);margin:8px 0}
.dropzone input{margin:8px auto 0;max-width:320px}
`;

async function listPage(req, env) {
  const { results } = await env.DB.prepare("SELECT p.id, p.bid_id, p.status, p.stage, p.created_at, p.updated_at, b.name, b.dminstt FROM proposals p LEFT JOIN bids b ON b.id=p.bid_id WHERE p.user_id=? ORDER BY p.created_at DESC LIMIT 50").bind(env.USER.id).all().catch(() => ({ results: [] }));
  const body = `${head("내 제안서", "요청한 AI 제안서 초안의 진행 상황입니다.", '<a href="/me">내 정보</a> › <span>내 제안서</span>')}
  ${results.length ? `<div class="tablewrap"><table class="ledger"><thead><tr><th>공고</th><th>상태</th><th>요청일</th></tr></thead><tbody>${results.map((x) => `<tr><td><a href="/proposal/${esc(x.id)}"><b>${esc(x.name || x.bid_id)}</b></a><div class="muted">${esc(x.dminstt || "")}</div></td><td>${esc(STATUS_LABEL[x.status] || x.status)}${x.stage ? `<div class="muted">${esc(x.stage)}</div>` : ""}</td><td>${esc(String(x.created_at).slice(0, 10))}</td></tr>`).join("")}</tbody></table></div>`
    : '<p class="empty-note">아직 요청한 제안서가 없습니다. 공고 상세에서 \'AI 제안서 초안 요청\'을 누르세요.</p>'}
  <p class="links"><a href="/ai-proposal">AI 제안서 안내</a></p>`;
  return html(page(env, { title: "내 제안서", body }), 200, PRIV);
}

async function newPage(req, env, c) {
  const bidId = String(c.url.searchParams.get("bid") || "").slice(0, 120);
  const b = bidId ? await env.DB.prepare("SELECT id, name, kind, org, dminstt, presmpt, clse_dt, src FROM bids WHERE id=?").bind(bidId).first().catch(() => null) : null;
  if (!b) return notFound(env, c);
  const g = await gate(env, env.USER);
  if (!g.ok && g.reason !== "consent") return gatePage(env, g);
  const f = await flags(env);
  const ex = await bidExtras(env, b.id);
  const att = (Array.isArray(ex.attach) ? ex.attach : []).filter((a) => a && isAllowedAttachUrl(a.u, f.hosts)).slice(0, 20);
  const p = g.profile || {};
  const comp = [["기본정보", !!(p.bizno && p.corp_nm)], ["소재지", !!p.sido], ["면허", !!p.licenses?.length], ["실적", !!p.records?.length], ["인력", !!p.staff?.length], ["AI 동의", !!p.consent_ai_at]];
  const body = `${head("AI 제안서 초안 요청", "공고의 제안요청서와 회사 정보로 제안서 초안을 만듭니다. 운영자가 승인하면 시작합니다.", `<a href="/bid/${encodeURIComponent(b.id)}">공고</a> › <span>AI 제안서 요청</span>`)}
  ${flash(c.url, {})}
  <section class="card"><p class="muted" style="margin:0">${esc(b.kind)} · ${esc(b.dminstt || b.org)}</p><h2 style="margin:4px 0 0">${esc(b.name)}</h2>
    <p class="muted">${b.presmpt ? `추정가격 ${esc(won(b.presmpt))} · ` : ""}마감 ${esc(String(b.clse_dt || "-").slice(0, 16))}</p></section>
  ${kyul(comp.map(([h, d]) => [h, d, d ? "완료" : "입력 전"]))}
  ${!p.consent_ai_at ? `<section class="card"><h2>먼저 동의해 주세요</h2><p>${esc(GATE_MSG.consent)} 회사 정보와 제안요청서를 미국 소재 Anthropic에 보내 초안을 만듭니다.</p>
    ${postForm(env, "/api/me/consent", { op: "give", back: `/proposal/new?bid=${b.id}` }, "동의하기", { cls: "btn sm", id: "consent-give" })}</section>` : ""}
  <section class="card"><h2>제안요청서</h2>
    <p><b>제안요청서를 직접 올리는 것을 권합니다.</b> 요청을 만든 뒤 다음 화면에서 한글(hwp·hwpx)·PDF·워드 파일을 올릴 수 있습니다.</p>
    ${att.length ? `<p class="muted">공고에서 찾은 첨부 ${att.length}개도 함께 읽습니다.</p><ul class="uplist">${att.map((a) => `<li>${esc(a.n || "첨부")}</li>`).join("")}</ul>` : '<p class="muted">공고에서 찾은 첨부가 없습니다. 제안요청서를 꼭 올려 주세요.</p>'}
  </section>
  <section class="card"><h2>요청 만들기</h2>
    <form method="post" action="/api/proposal" id="prop-new">${csrfField(env)}<input type="hidden" name="bid" value="${esc(b.id)}">
      <label for="length_scale">분량</label><select id="length_scale" name="length_scale"><option value="0.8">짧게</option><option value="1" selected>보통</option><option value="1.2">길게</option></select>
      <label for="notes">더 알려 줄 것 <span class="muted" data-count-for="notes" data-max="1000">0 / 1000자</span></label><textarea id="notes" name="notes" maxlength="1000" rows="4" placeholder="예: 유사 실적 중 OO시청 사업을 강조해 주세요."></textarea>
      <p class="warnline">${esc(WARNING)}</p>
      <p style="margin:16px 0 0"><button class="btn"${p.consent_ai_at ? "" : " disabled"}>요청 만들기</button></p></form></section>`;
  return html(page(env, { title: "AI 제안서 요청", body, extraCss: PV_CSS }), 200, PRIV);
}

async function viewPage(req, env, c, id) {
  const p = await own(env, id);
  if (!p) return notFound(env, c);
  const b = await env.DB.prepare("SELECT id, name, kind, org, dminstt, presmpt, clse_dt FROM bids WHERE id=?").bind(p.bid_id).first().catch(() => null);
  const ups = parse(p.uploads, []), files = parse(p.files, []), pv = parse(p.preview, null);
  const mine = p.user_id === env.USER.id;
  const canUpload = mine && ["new", "requested"].includes(p.status);
  const polling = ["requested", "approved", "running", "drafting"].includes(p.status);
  const msg = {
    new: "제안요청서를 올리고 '요청 보내기'를 누르세요.", requested: "운영자 승인을 기다리고 있습니다.", approved: "승인되었습니다. 곧 자료를 모읍니다.",
    running: "제안요청서를 읽고 분석하고 있습니다.", preview_ready: "미리보기가 준비되었습니다. 확인하고 본문을 만드세요.", drafting: env.USER?.email_ok && env.USER?.email ? "본문을 쓰고 있습니다. 끝나면 메일로 알려 드립니다." : "본문을 쓰고 있습니다. 확인된 이메일이 없어 메일은 가지 않습니다. 이 화면에서 확인해 주세요.",
    done: "초안이 완성되었습니다.", failed: "작성이 멈췄습니다.", rejected: "운영자가 요청을 반려했습니다.", canceled: "취소한 요청입니다.",
  }[p.status] || "";
  const FL = { ok: { created: "요청을 만들었습니다. 제안요청서를 올려 주세요.", submitted: "요청을 보냈습니다.", started: "요청을 보냈습니다. 바로 시작합니다.", draft: "본문 작성을 시작했습니다.", ack: "확인했습니다. 이제 내려받을 수 있습니다.", canceled: "취소했습니다." },
    err: { need_file: "제안요청서를 먼저 올려 주세요.", state: "지금 상태에서는 할 수 없습니다.", consent: GATE_MSG.consent, limit: GATE_MSG.limit, budget: GATE_MSG.budget, not_beta: GATE_MSG.not_beta, disabled: GATE_MSG.disabled, ack: "확인란에 표시해 주세요.", start: "작업을 넣지 못했습니다. 잠시 뒤에 다시 해 주세요." } };
  const fl = c.url.searchParams.get("err") ? flash(c.url, FL.err) : flash(c.url, FL.ok);
  const body = `${head("AI 제안서 초안", b ? `${esc(b.dminstt || b.org)} · ${esc(b.name)}` : esc(p.bid_id), '<a href="/proposals">내 제안서</a> › <span>진행 상황</span>')}
  ${fl}
  ${stepline(p.status)}
  <section class="card" data-poll="${polling ? `/api/proposal/${esc(p.id)}` : ""}" data-status="${esc(p.status)}" id="status">
    <h2>${esc(STATUS_LABEL[p.status] || p.status)}</h2>
    <p>${esc(msg)}${p.stage ? ` <span class="muted">(${esc(p.stage)})</span>` : ""}</p>
    ${p.error && ["failed", "rejected"].includes(p.status) ? `<p class="notice err">${esc(p.error)}</p>` : ""}
    <p class="btns">${p.status === "new" && mine ? postForm(env, `/api/proposal/${p.id}/submit`, {}, "요청 보내기", { cls: "btn", id: "submit-btn" }) : ""}
      ${p.status === "preview_ready" && mine ? postForm(env, `/api/proposal/${p.id}/draft`, {}, "본문 만들기", { cls: "btn", id: "draft-btn" }) : ""}
      ${["new", ...ACTIVE].includes(p.status) && mine ? postForm(env, `/api/proposal/${p.id}/cancel`, {}, "요청 취소", { confirm: "이 요청을 취소할까요?" }) : ""}</p>
  </section>
  <section class="card" id="uploads"><h2>올린 제안요청서</h2>
    ${ups.length ? `<ul class="uplist">${ups.map((u) => `<li>${esc(u.name || u.key)} <span class="muted">${u.size ? `${Math.ceil(u.size / 1024)}KB` : ""}</span></li>`).join("")}</ul>` : '<p class="muted">아직 올린 파일이 없습니다.</p>'}
    ${canUpload ? (filesOf(env) ? `<label class="dropzone" for="upfile">한글(hwp·hwpx)·PDF·워드 파일, 25MB까지, 5개까지<input type="file" id="upfile" accept=".hwp,.hwpx,.pdf,.docx" data-upload="/api/proposal/${esc(p.id)}/upload"></label><p class="muted" id="upmsg" role="status" aria-live="polite"></p>`
      : '<p class="notice">파일 보관소가 아직 연결되지 않아 지금은 올릴 수 없습니다. 공고의 첨부만 읽습니다.</p>') : ""}
  </section>
  ${previewHtml(pv)}
  ${p.status === "done" ? `<section class="card" id="files"><h2>내려받기</h2>
    ${!p.ack_at ? (mine ? `<form method="post" action="/api/proposal/${esc(p.id)}/ack">${csrfField(env)}<p class="warnline">${esc(WARNING)}</p>
      <label class="check"><input type="checkbox" name="agree" value="1" required> ${esc(ACK_TEXT)}</label><p style="margin:12px 0 0"><button class="btn" id="ack-btn">확인하고 내려받기 열기</button></p></form>` : '<p class="muted">요청한 사람이 확인해야 내려받을 수 있습니다.</p>')
      : files.length ? `<ul class="uplist">${files.map((f) => `<li><a href="/proposal/${esc(p.id)}/file/${encodeURIComponent(f.name)}" download>${esc(f.name)}</a> <span class="muted">${f.size ? `${Math.ceil(f.size / 1024)}KB` : ""}</span></li>`).join("")}</ul><p class="disclaimer">${esc(WARNING)}</p>` : '<p class="muted">파일이 아직 없습니다.</p>'}
  </section>` : ""}`;
  return html(page(env, { title: "AI 제안서 진행 상황", body, extraCss: PV_CSS }), 200, PRIV);
}

// ---------------------------------------------------------------- 동작
async function create(req, env) {
  const f = await formOf(req);
  const bidId = String(f.get("bid") || "").slice(0, 120);
  const back = `/proposal/new?bid=${encodeURIComponent(bidId)}`;
  const g = await gate(env, env.USER);
  if (!g.ok) return g.reason === "consent" ? see(`${back}&err=consent`) : gatePage(env, g);
  if (await limited(env, req, "proposal", 5, 60, `u:${env.USER.id}`)) return gatePage(env, { reason: "rate", status: 429 }, '<p>1시간에 5번까지 만들 수 있습니다. 잠시 뒤에 다시 해 주세요.</p>');
  const b = await env.DB.prepare("SELECT id FROM bids WHERE id=?").bind(bidId).first();
  if (!b) return see("/proposals?err=bid");
  const p = g.profile || {};
  const snap = { corp_nm: p.corp_nm || "", sido: p.sido || "", sigungu: p.sigungu || "", licenses: p.licenses || [], industries: p.industries || [], products: p.products || [], certs: p.certs || [], records: p.records || [], staff: p.staff || [], intro: p.intro || "" };
  const ls = [0.8, 1, 1.2].includes(Number(f.get("length_scale"))) ? Number(f.get("length_scale")) : 1;
  const notes = String(f.get("notes") || "").replace(/\r\n?/g, "\n").trim().slice(0, 1000);
  const id = newId(), now = new Date().toISOString();
  await env.DB.prepare("INSERT INTO proposals (id, user_id, bid_id, status, stage, profile_snap, options, uploads, files, created_at, updated_at) VALUES (?,?,?,'new','',?,?,'[]','[]',?,?)")
    .bind(id, env.USER.id, b.id, JSON.stringify(snap), JSON.stringify({ length_scale: ls, notes }), now, now).run();
  return see(`/proposal/${id}?ok=created`);
}

async function upload(req, env, c, id) {
  const p = await own(env, id);
  if (!p || p.user_id !== env.USER.id) return bad(404, "없는 제안서입니다.");
  if (!["new", "requested"].includes(p.status)) return bad(409, "지금 상태에서는 올릴 수 없습니다.");
  const r2 = filesOf(env);
  if (!r2) return bad(503, "파일 보관소가 연결되지 않았습니다.");
  const name = String(c.url.searchParams.get("name") || "").replace(/[\u0000-\u001f\u007f/\\]/g, "").trim().slice(-80);
  const ext = (name.match(/\.([a-z0-9]{2,5})$/i) || ["", ""])[1].toLowerCase();
  if (!EXT.includes(ext)) return bad(415, "한글(hwp·hwpx)·PDF·워드(docx) 파일만 올릴 수 있습니다.");
  const len = Number(req.headers.get("content-length") || "");
  if (!Number.isFinite(len) || len <= 0) return bad(411, "파일 크기를 알 수 없습니다.");
  if (len > MAX_UPLOAD) return bad(413, "25MB까지 올릴 수 있습니다.");
  const ups = parse(p.uploads, []);
  if (ups.length >= 5) return bad(409, "5개까지 올릴 수 있습니다.");
  if (await limited(env, req, "upload", 10, 60, `u:${env.USER.id}`)) return bad(429, "잠시 뒤에 다시 올려 주세요.");
  // 본문을 크기 한도까지만 읽는다 (content-length 를 속여도 넘치면 멈춘다)
  const reader = req.body?.getReader();
  if (!reader) return bad(400, "파일이 비어 있습니다.");
  const chunks = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.byteLength;
    if (n > MAX_UPLOAD) { await reader.cancel().catch(() => {}); return bad(413, "25MB까지 올릴 수 있습니다."); }
    chunks.push(value);
  }
  const buf = new Uint8Array(n);
  { let o = 0; for (const ch of chunks) { buf.set(ch, o); o += ch.byteLength; } }
  if (n < 8 || !magicOk(ext, buf)) return bad(415, "파일 형식이 이름과 맞지 않습니다.");
  const key = `upl/${p.id}/${ups.length + 1}.${ext}`;
  await r2.put(key, buf, { httpMetadata: { contentType: "application/octet-stream" } });
  ups.push({ key, name, ext, size: n, scan: "pending" });
  const r = await env.DB.prepare("UPDATE proposals SET uploads=?, updated_at=? WHERE id=? AND uploads=? RETURNING id").bind(JSON.stringify(ups), new Date().toISOString(), p.id, p.uploads || "[]").first();
  if (!r) { await r2.delete(key).catch(() => {}); return bad(409, "동시에 올리는 중입니다. 다시 해 주세요."); }
  return json({ ok: true, uploads: ups.map((u) => ({ name: u.name, size: u.size })) }, 200, PRIV);
}

async function submit(req, env, id) {
  const p = await own(env, id);
  if (!p || p.user_id !== env.USER.id) return see("/proposals");
  if (p.status !== "new") return see(`/proposal/${p.id}?err=state`);
  const g = await gate(env, env.USER, { forSubmit: true });
  if (!g.ok) return see(`/proposal/${p.id}?err=${g.reason}`);
  const ups = parse(p.uploads, []);
  if (!ups.length) {
    const ex = await bidExtras(env, p.bid_id);
    if (!(Array.isArray(ex.attach) && ex.attach.length)) return see(`/proposal/${p.id}?err=need_file`);
  }
  const now = new Date().toISOString();
  if (env.USER.isAdmin) {
    await env.DB.prepare("UPDATE proposals SET status='approved', updated_at=? WHERE id=? AND status='new'").bind(now, p.id).run();
    const j = await startProposalPipeline(env, p.id, { createdBy: env.USER.id });
    if (!j.ok) return see(`/proposal/${p.id}?err=start`);
    return see(`/proposal/${p.id}?ok=started`);
  }
  await env.DB.prepare("UPDATE proposals SET status='requested', updated_at=? WHERE id=? AND status='new'").bind(now, p.id).run();
  return see(`/proposal/${p.id}?ok=submitted`);
}

async function draft(req, env, id) {
  const p = await own(env, id);
  if (!p || p.user_id !== env.USER.id) return see("/proposals");
  if (p.status !== "preview_ready") return see(`/proposal/${p.id}?err=state`);
  const a = await aiAllowed(env, env.USER);
  if (!a.ok) return see(`/proposal/${p.id}?err=${a.reason}`);
  const j = await enqueue(env, { type: "ai_proposal", payload: { proposal_id: p.id, phase: "draft" }, priority: 7, dedupe: `prop:${p.id}:draft`, created_by: env.USER.id });
  if (!j.ok) return see(`/proposal/${p.id}?err=start`);
  await env.DB.prepare("UPDATE proposals SET status='drafting', job_id=?, updated_at=? WHERE id=? AND status='preview_ready'").bind(j.id, new Date().toISOString(), p.id).run();
  return see(`/proposal/${p.id}?ok=draft`);
}

async function ack(req, env, id) {
  const p = await own(env, id);
  if (!p || p.user_id !== env.USER.id) return see("/proposals");
  if (p.status !== "done") return see(`/proposal/${p.id}?err=state`);
  const f = await formOf(req);
  if (!f.get("agree")) return see(`/proposal/${p.id}?err=ack#files`);
  await env.DB.prepare("UPDATE proposals SET ack_at=COALESCE(ack_at, ?) WHERE id=?").bind(new Date().toISOString(), p.id).run();
  return see(`/proposal/${p.id}?ok=ack#files`);
}

async function cancelP(req, env, id) {
  const p = await own(env, id);
  if (!p || p.user_id !== env.USER.id) return see("/proposals");
  if (!["new", ...ACTIVE].includes(p.status)) return see(`/proposal/${p.id}?err=state`);
  await env.DB.prepare("UPDATE proposals SET status='canceled', updated_at=? WHERE id=?").bind(new Date().toISOString(), p.id).run();
  if (p.job_id) { try { await cancelJob(env, p.job_id); } catch {} }
  return see(`/proposal/${p.id}?ok=canceled`);
}

async function download(req, env, c, id, name) {
  const p = await own(env, id);
  if (!p) return notFound(env, c);
  if (!p.ack_at) return html(page(env, { title: "내려받기", body: `${head("내려받기 전에 확인이 필요합니다")}<p>${esc(WARNING)}</p><p><a class="btn" href="/proposal/${esc(p.id)}#files">확인하러 가기</a></p>` }), 403, PRIV);
  const f = parse(p.files, []).find((x) => x && x.name === name);
  if (!f) return notFound(env, c);
  const r2 = filesOf(env);
  const obj = r2 ? await r2.get(f.key) : null;
  if (!obj) return notFound(env, c);
  return new Response(obj.body, { status: 200, headers: {
    ...SEC, ...PRIVATE, "content-type": "application/octet-stream", "x-content-type-options": "nosniff",
    "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(f.name)}`, "cache-control": "private, no-store",
  } });
}

export async function handle(req, env, c) {
  const { p, m } = c;
  if (!(p === "/proposals" || p.startsWith("/proposal/") || p === "/api/proposal" || p.startsWith("/api/proposal/"))) return null;
  const need = requireUser(env, c);
  if (need) return need;
  let mm;
  if (m === "GET") {
    if (p === "/proposals") return listPage(req, env);
    if (p === "/proposal/new") return newPage(req, env, c);
    if ((mm = /^\/proposal\/([0-9a-f]{32})$/.exec(p))) return viewPage(req, env, c, mm[1]);
    if ((mm = /^\/proposal\/([0-9a-f]{32})\/file\/([^/]{1,200})$/.exec(p))) { let name = ""; try { name = decodeURIComponent(mm[2]); } catch { return notFound(env, c); } return download(req, env, c, mm[1], name); }
    if ((mm = /^\/api\/proposal\/([0-9a-f]{32})$/.exec(p))) {
      const x = await own(env, mm[1]);
      if (!x) return bad(404, "없는 제안서입니다.");
      return json({ status: x.status, stage: x.stage || "", label: STATUS_LABEL[x.status] || x.status, updated_at: x.updated_at }, 200, PRIV);
    }
    return notFound(env, c);
  }
  if (m !== "POST") return null;
  if (p === "/api/proposal") return create(req, env);
  if ((mm = /^\/api\/proposal\/([0-9a-f]{32})\/(upload|submit|draft|ack|cancel)$/.exec(p))) {
    const [, id, op] = mm;
    if (op === "upload") return upload(req, env, c, id);
    if (op === "submit") return submit(req, env, id);
    if (op === "draft") return draft(req, env, id);
    if (op === "ack") return ack(req, env, id);
    return cancelP(req, env, id);
  }
  return notFound(env, c);
}
