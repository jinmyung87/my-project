// [WS4] AI 제안서 안내 (누구나 볼 수 있다)
//   /ai-proposal              무엇을 해 주는지, 순서, 받는 것, 원칙, 이용 조건
//   /ai-proposal/sample       예시 제안서 (가상 회사). 묶음 파일이 없으면 '예시 준비 중'
//   /ai-proposal/sample.docx  예시 워드 파일
// 예시는 scripts/bundle-sample.mjs 가 samples/ydp-2027/ 에서 src/sample-data.js 로 묶는다 (원본은 읽기만).
import { esc } from "../util.js";
import { SEC } from "../http.js";
import { html } from "../http.js";
import { page, mdToHtml } from "../feature-pages.js";
import { SAMPLE } from "../sample-data.js";
import { WARNING } from "./proposals.js";
import { aiConfig } from "../admin-settings.js";

const sampleTitle = () => (SAMPLE?.md?.match(/^::title\s+(.+)$/m) || [])[1]?.trim() || "";
const sampleOrg = () => ((SAMPLE?.md?.match(/^::center\s+발주기관:\s*(.+)$/m) || [])[1] || "").trim();

// 이 페이지 하나의 기억할 장면: 워터마크가 비스듬히 찍힌 제안서 표지와 '초안' 관인
const CSS = `
.ap-hero{display:grid;grid-template-columns:minmax(0,6fr) minmax(0,5fr);gap:clamp(24px,5vw,72px);align-items:center;padding:clamp(32px,6vw,72px) 0 clamp(28px,4vw,48px);border-bottom:3px double var(--ink)}
.ap-hero h1{font-size:clamp(30px,4.6vw,48px);line-height:1.22;letter-spacing:-.02em;margin:0 0 16px}
.ap-hero .lead{font-size:clamp(17px,1.6vw,19px);color:var(--ink-2);max-width:30em;margin:0 0 24px}
.ap-hero .btns{display:flex;flex-wrap:wrap;gap:10px}
@media(max-width:860px){.ap-hero{grid-template-columns:minmax(0,1fr)}.cover{margin:0 auto}}
.cover{position:relative;width:100%;max-width:400px;aspect-ratio:1/1.414;background:var(--paper);border:1px solid var(--rule-2);box-shadow:0 1px 0 var(--rule),0 24px 48px -28px rgba(23,32,51,.45);padding:15% 12% 12%;display:flex;flex-direction:column;overflow:hidden;font-family:var(--serif);color:var(--ink);justify-self:end}
.cover::before{content:"";position:absolute;inset:14px;border:3px double var(--ink);pointer-events:none}
.cover .c-kind{font-size:13px;letter-spacing:.3em;text-align:center;color:var(--ink-2);margin:0 0 14%}
.cover .c-title{font-size:clamp(18px,2.1vw,22px);font-weight:700;line-height:1.45;text-align:center;margin:0;text-wrap:balance}
.cover .c-sub{text-align:center;font-size:14px;margin:6% 0 0;color:var(--ink-2)}
.cover .c-foot{margin-top:auto;text-align:center;font-size:13px;line-height:1.8;color:var(--ink-2)}
.cover .wm{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%) rotate(-32deg);white-space:nowrap;font-family:var(--sans);font-weight:800;font-size:clamp(20px,2.6vw,27px);letter-spacing:.04em;color:rgba(179,20,31,.16);pointer-events:none;border:3px solid rgba(179,20,31,.16);padding:6px 16px}
.cover .seal{position:absolute;right:13%;bottom:19%;--s:74px;transform:rotate(-9deg)}
.cover .seal .seal-n{font-size:19px}
@media (prefers-reduced-motion:no-preference){.cover .seal{animation:stamp .5s .35s cubic-bezier(.2,.9,.3,1.2) both}@keyframes stamp{from{opacity:0;transform:rotate(-9deg) scale(1.6)}to{opacity:1;transform:rotate(-9deg) scale(1)}}}
.ap-sec{padding:clamp(28px,4vw,48px) 0;border-bottom:1px solid var(--rule)}
.ap-sec>h2{font-size:clamp(22px,2.4vw,28px);margin:0 0 18px}
.flow{list-style:none;counter-reset:f;padding:0;margin:0;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));border-top:2px solid var(--ink)}
.flow li{counter-increment:f;padding:16px 18px 18px 0;border-bottom:1px solid var(--rule);min-width:0}
.flow li::before{content:counter(f);display:inline-grid;place-items:center;width:30px;height:30px;margin:0 0 8px;border:2px solid var(--ink);border-radius:2px;font-family:var(--serif);font-weight:700;font-size:15px}
.flow b{display:block;font-family:var(--serif);font-size:17px;margin:0 0 4px}.flow p{margin:0;color:var(--ink-2);font-size:15px}
@media(max-width:760px){.flow{grid-template-columns:minmax(0,1fr)}}
.deliv{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 32px}
.deliv>div{padding:14px 0;border-top:1px solid var(--ink)}.deliv h3{font-size:17px;margin:0 0 4px}.deliv p{margin:0;color:var(--ink-2);font-size:15px}
@media(max-width:640px){.deliv{grid-template-columns:minmax(0,1fr)}}
.rules{list-style:none;padding:0;margin:0}.rules li{padding:12px 0 12px 30px;border-bottom:1px solid var(--rule);position:relative}
.rules li::before{content:"";position:absolute;left:2px;top:17px;width:14px;height:14px;border:2px solid var(--seal);border-radius:1px;transform:rotate(-6deg)}
.terms-ap{display:grid;grid-template-columns:max-content minmax(0,1fr);gap:0 24px;margin:0}.terms-ap dt{font-weight:700;padding:10px 0;border-top:1px solid var(--rule)}.terms-ap dd{margin:0;padding:10px 0;border-top:1px solid var(--rule);color:var(--ink-2)}
.sample-doc{background:var(--paper);border:1px solid var(--rule-2);padding:clamp(20px,5vw,64px);box-shadow:0 18px 40px -30px rgba(23,32,51,.4)}
.sample-band{position:sticky;top:0;z-index:2;background:var(--seal);color:#fff;text-align:center;font-weight:700;padding:8px 12px;font-size:15px;margin:0 0 20px}
`;

const NOT_READY = `<p class="empty-note">예시 준비 중입니다. 가상 회사로 만든 예시 제안서를 곧 올립니다.</p>`;

async function landing(env) {
  let limit = 3, open = false;
  try { const c = await aiConfig(env); limit = c.userMonthlyLimit; open = c.enabled; } catch {}
  const limitText = limit > 0 ? `한 사람이 한 달에 ${limit}건까지 (운영자가 정합니다).` : "운영자가 정한 건수까지.";
  const title = sampleTitle() || "OO시 정보시스템 통합유지관리 용역";
  const org = sampleOrg();
  const body = `
  <section class="ap-hero">
    <div>
      <h1>제안요청서를 넣으면 제안서 초안이 나옵니다</h1>
      <p class="lead">공고의 제안요청서와 우리 회사 실적을 읽고, 평가 항목에 맞춘 목차와 본문을 씁니다. 사람이 고쳐서 내는 초안입니다.</p>
      <p class="btns"><a class="btn" href="/ai-proposal/sample">예시 제안서 보기</a>${open ? '<a class="btn ghost" href="/">공고에서 요청하기</a>' : '<span class="muted" id="ap-soon">베타 준비 중입니다. 지금은 요청을 받지 않습니다.</span>'}</p>
    </div>
    <div class="cover" role="img" aria-label="AI 초안 제안서 표지 예시. 검토 전 제출 금지 표시가 찍혀 있습니다.">
      <p class="c-kind">기술제안서</p>
      <p class="c-title">${esc(title)}</p>
      <p class="c-sub">AI 작성 초안</p>
      <p class="c-foot">${org ? `발주기관 ${esc(org)}<br>` : ""}제출사 (가상) 예시 회사</p>
      <span class="wm" aria-hidden="true">AI 초안 – 검토 전 제출 금지</span>
      <span class="seal" aria-hidden="true"><span class="seal-n">초안</span></span>
    </div>
  </section>
  <section class="ap-sec"><h2>만드는 순서</h2>
    <ol class="flow">
      <li><b>제안요청서 읽기</b><p>올린 파일과 공고 첨부에서 글을 뽑습니다. 개인정보는 지우고 보냅니다.</p></li>
      <li><b>요건과 평가 항목 정리</b><p>요구사항 번호마다 대응할 절을 정하고, 평가 배점에 맞춰 쪽수를 나눕니다.</p></li>
      <li><b>미리보기 확인</b><p>목차와 강조할 점을 먼저 보여 드립니다. 마음에 들면 본문을 만듭니다.</p></li>
      <li><b>장별 본문 쓰기</b><p>회사 정보에 있는 실적·인력·인증만 씁니다. 근거가 없으면 [확인 필요]로 남깁니다.</p></li>
      <li><b>사실 확인</b><p>숫자·기관명·요건 번호를 원문과 다시 맞춰 보고, 고칠 곳을 목록으로 냅니다.</p></li>
      <li><b>파일로 받기</b><p>워드(docx) 파일과 확인할 것 목록을 내려받습니다.</p></li>
    </ol></section>
  <section class="ap-sec"><h2>받는 것</h2>
    <div class="deliv">
      <div><h3>요구사항 대응표</h3><p>요구사항마다 어느 절에서 답하는지 한 표로 봅니다.</p></div>
      <div><h3>제안서 본문</h3><p>평가 항목 순서의 장별 본문을 워드 파일로 받습니다.</p></div>
      <div><h3>회사가 확인할 것</h3><p>실적·인력·수치 가운데 사람이 맞춰야 할 곳을 모았습니다.</p></div>
      <div><h3>발주기관 질의 목록</h3><p>제안요청서에서 모호한 부분을 질문으로 정리했습니다.</p></div>
    </div></section>
  <section class="ap-sec"><h2>지키는 원칙</h2>
    <ul class="rules">
      <li>회사 정보에 없는 실적·인력·인증은 지어내지 않습니다. 근거가 없는 문장은 표시해 둡니다.</li>
      <li>직원 이름·연락처는 받지 않습니다. 인력은 역할과 등급만 씁니다.</li>
      <li>초안은 미국 소재 Anthropic의 AI로 만듭니다. 요청 전에 동의를 받습니다.</li>
      <li>${esc(WARNING)}</li>
    </ul></section>
  <section class="ap-sec"><h2>이용 조건</h2>
    <dl class="terms-ap">
      <dt>누가</dt><dd>${open ? "" : "지금은 베타 준비 중이라 요청을 받지 않습니다. 열리면 "}로그인한 베타 사용자. 운영자가 요청을 확인하고 시작합니다.</dd>
      <dt>얼마나</dt><dd id="ap-limit">${esc(limitText)}</dd>
      <dt>걸리는 시간</dt><dd>미리보기까지 보통 수십 분, 본문은 그 뒤 한두 시간입니다.</dd>
      <dt>준비할 것</dt><dd><a href="/me">내 정보</a>의 회사 정보(면허·실적·인력)와 제안요청서 파일.</dd>
    </dl></section>
  <section class="ap-sec"><h2>예시</h2>
    ${SAMPLE ? `<p>가상 회사로 만든 실제 크기의 예시입니다. 실제 회사·인력·실적이 아닙니다.</p><p class="btns"><a class="btn ghost" href="/ai-proposal/sample">예시 제안서 읽기</a>${SAMPLE.docx_b64 ? ' <a class="btn ghost" href="/ai-proposal/sample.docx">워드 파일 받기</a>' : ""}</p>` : NOT_READY}
  </section>`;
  return html(page(env, { title: "AI 제안서 초안", desc: "나라장터 공고의 제안요청서와 회사 실적으로 기술제안서 초안을 만듭니다. 검토 후 제출하는 초안입니다.", body, canonical: "/ai-proposal", noindex: false, extraCss: CSS }), 200, env.USER ? { "cache-control": "no-store, private" } : { "cache-control": "public, max-age=600" });
}

function sample(env) {
  if (!SAMPLE) return html(page(env, { title: "AI 제안서 예시", noindex: true, body: `<h1>AI 제안서 예시</h1>${NOT_READY}<p><a href="/ai-proposal">AI 제안서 안내</a></p>` }), 200);
  const { html: doc, toc } = mdToHtml(SAMPLE.md);
  const body = `<nav class="crumb" aria-label="현재 위치"><a href="/ai-proposal">AI 제안서</a> › <span>예시</span></nav>
  <p class="sample-band">AI 작성 예시 · 가상 회사 · 실제 제출본 아님</p>
  ${toc.length ? `<details class="card"><summary><b>목차 (${toc.length}장)</b></summary><ol class="toc">${toc.map(([id, t]) => `<li><a href="#${esc(id)}">${esc(t)}</a></li>`).join("")}</ol></details>` : ""}
  <article class="sample-doc md">${doc}</article>
  <p class="btns" style="margin-top:24px">${SAMPLE.docx_b64 ? '<a class="btn ghost" href="/ai-proposal/sample.docx">워드 파일 받기</a> ' : ""}<a class="btn" href="/ai-proposal">AI 제안서 안내로</a></p>`;
  return html(page(env, { title: `AI 제안서 예시 - ${sampleTitle()}`, desc: "가상 회사로 만든 AI 기술제안서 초안 예시.", body, canonical: "/ai-proposal/sample", noindex: false, extraCss: CSS }), 200, env.USER ? { "cache-control": "no-store, private" } : { "cache-control": "public, max-age=3600" });
}

function sampleDocx() {
  if (!SAMPLE?.docx_b64) return null;
  const bin = Uint8Array.from(atob(SAMPLE.docx_b64), (ch) => ch.charCodeAt(0));
  return new Response(bin, { headers: { ...SEC, "content-type": "application/octet-stream", "x-content-type-options": "nosniff",
    "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent("AI제안서_예시_가상회사.docx")}`, "cache-control": "public, max-age=3600" } });
}

export async function handle(req, env, c) {
  if (c.m !== "GET") return null;
  if (c.p === "/ai-proposal") return landing(env);
  if (c.p === "/ai-proposal/sample") return sample(env);
  if (c.p === "/ai-proposal/sample.docx") return sampleDocx();
  return null;
}
