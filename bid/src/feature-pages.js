// [WS4] 기능 페이지 공용 부품: CSS(시안 A "서류와 관인"을 잇는다), 페이지 틀, 배지, 결재란, 작은 POST 폼, 안전한 마크다운 렌더러.
// 모든 값은 esc() 를 거친다. 스크립트는 /me.js 하나만 (CSP script-src 'self'), 인라인 스크립트·이벤트 속성은 쓰지 않는다.
import { esc } from "./util.js";
import { layout } from "./layout.js";
import { csrfField } from "./http.js";

export const n = (v) => Number(v || 0).toLocaleString("ko-KR");
export const pct = (v, d = 1) => (v == null || !Number.isFinite(Number(v)) ? "-" : `${Number(v).toFixed(d)}%`);
export const maskBizno = (b) => { const s = String(b || "").replace(/\D/g, ""); return s.length === 10 ? `${s.slice(0, 3)}-${s.slice(3, 5)}-*****` : ""; };
export const qs = (o) => { const s = new URLSearchParams(Object.entries(o).filter(([, v]) => v !== "" && v != null)).toString(); return s ? `?${s}` : ""; };

// 시안 A 의 변수(--ink, --seal, --rule …)만 쓴다. 새 색은 판별 배지의 '확인'(호박색) 하나뿐
export const FEAT_CSS = `
.page-head{padding:clamp(28px,4vw,48px) 0 20px;border-bottom:3px double var(--ink);margin-bottom:24px}
.page-head h1{margin:0}
.page-head .lead{margin:12px 0 0;color:var(--ink-2);max-width:40em}
.page-head .crumb{margin:0 0 12px}
.grid2{display:grid;grid-template-columns:minmax(0,7fr) minmax(0,4fr);gap:24px;align-items:start}
.grid2>*{min-width:0}
@media(max-width:959px){.grid2{grid-template-columns:minmax(0,1fr)}}
.elig{display:inline-flex;align-items:center;gap:4px;padding:0 8px;border:2px solid currentColor;border-radius:2px;font-size:13px;font-weight:700;line-height:1.6;transform:rotate(-2deg);white-space:nowrap;background:var(--paper);box-shadow:inset 0 0 0 1px var(--paper),inset 0 0 0 2px currentColor}
.elig.ok{color:var(--ok)}.elig.check{color:#8a5a00}.elig.no{color:var(--seal)}.elig.unknown{color:var(--ink-3);border-style:dashed;box-shadow:none;transform:none}
.bid .elig{margin-left:6px;vertical-align:1px}
.src-tag{display:inline-block;padding:0 6px;margin-right:6px;border:1px solid var(--ink);border-radius:2px;font-size:13px;font-weight:600;color:var(--ink);line-height:1.5}
ul.labels{list-style:none;padding:0;margin:12px 0 0;border-top:1px solid var(--rule)}
ul.labels li{display:grid;grid-template-columns:28px minmax(0,1fr);gap:8px;padding:10px 0;border-bottom:1px solid var(--rule);font-size:16px}
ul.labels li::before{content:"";width:14px;height:14px;margin-top:6px;border:2px solid currentColor;border-radius:1px;transform:rotate(-4deg)}
ul.labels li.ok::before{color:var(--ok)}ul.labels li.check::before{color:#b07a00}ul.labels li.no::before{color:var(--seal);background:var(--seal)}
.verdict{display:flex;align-items:center;gap:16px;flex-wrap:wrap}
.verdict .seal{--s:64px}
.verdict .seal.ok{border-color:var(--ok);color:var(--ok);box-shadow:inset 0 0 0 2px var(--paper),inset 0 0 0 3px var(--ok)}
.verdict .seal.check{border-color:#b07a00;color:#8a5a00;box-shadow:inset 0 0 0 2px var(--paper),inset 0 0 0 3px #b07a00}
.verdict .seal.unknown{border:1px dashed var(--rule-2);box-shadow:none;color:var(--ink-3);transform:none}
.disclaimer{font-size:14px;color:var(--ink-3);margin:12px 0 0}
/* 결재란: 칸마다 끝났으면 관인, 아니면 빈 점선 칸 */
.kyul{display:grid;grid-template-columns:repeat(var(--cols,6),minmax(0,1fr));border:2px solid var(--ink);border-radius:2px;margin:0 0 24px;list-style:none;padding:0}
.kyul li{display:grid;grid-template-rows:auto 76px auto;border-left:1px solid var(--ink);min-width:0;text-align:center}
.kyul li:first-child{border-left:0}
.kyul .k-h{padding:8px 6px;border-bottom:1px solid var(--ink);font-size:14px;font-weight:600;color:var(--ink-2)}
.kyul .k-b{display:grid;place-items:center}
.kyul .k-b .seal{--s:52px}
.kyul .k-b .empty{width:44px;height:44px;border:1px dashed var(--rule-2);border-radius:2px}
.kyul .k-f{padding:6px;border-top:1px solid var(--rule);font-size:13px;color:var(--ink-3);min-height:32px}
.kyul li.now .k-b .empty{border:2px solid var(--ink);animation:none}
@media(max-width:700px){.kyul{grid-template-columns:repeat(3,minmax(0,1fr))}.kyul li:nth-child(3n+1){border-left:0}.kyul li:nth-child(n+4){border-top:1px solid var(--ink)}}
.formgrid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 16px}
.formgrid .full{grid-column:1/-1}
@media(max-width:640px){.formgrid{grid-template-columns:minmax(0,1fr)}}
textarea{width:100%;min-height:120px;padding:11px 12px;border:1px solid var(--rule-2);border-radius:var(--r-ctl);font:inherit;font-size:16px;color:var(--ink);background:var(--paper);resize:vertical}
textarea:focus-visible{outline:none;border-color:var(--focus);box-shadow:0 0 0 3px rgba(36,80,214,.28)}
fieldset.rows{border:0;padding:0;margin:16px 0 0;min-width:0}
fieldset.rows legend{font-size:14px;font-weight:600;color:var(--ink-2);padding:0}
.rowset{border-top:1px solid var(--ink);margin-top:8px}
.rowset .r{display:grid;grid-template-columns:repeat(var(--rc,6),minmax(0,1fr));gap:8px;padding:10px 0;border-bottom:1px solid var(--rule)}
.rowset .r input{min-height:44px;font-size:15px}
.rowset .r label{margin:0 0 4px;font-size:13px}
@media(max-width:760px){.rowset .r{grid-template-columns:repeat(2,minmax(0,1fr))}}
.warnline{margin:12px 0 0;padding:10px 14px;border-left:3px solid var(--seal);background:var(--seal-wash);color:#7d0e15;font-size:15px}
.inline{display:inline}
.inline .btn{min-height:40px;padding:6px 14px;font-size:15px}
table.ledger{width:100%;border-collapse:collapse;border-top:3px double var(--ink);font-variant-numeric:tabular-nums}
table.ledger th{font-size:14px;font-weight:600;color:var(--ink-3);text-align:left;padding:10px 8px;border-bottom:1px solid var(--ink)}
table.ledger td{padding:10px 8px;border-bottom:1px solid var(--rule);font-size:15px;vertical-align:top}
table.ledger td.num,table.ledger th.num{text-align:right}
.tablewrap{overflow-x:auto}
.bar{display:block;height:8px;background:var(--desk-2);border-radius:1px;margin-top:4px;min-width:60px}
.bar>i{display:block;height:100%;background:var(--ink)}
.feed{list-style:none;padding:0;margin:0;border-top:1px solid var(--ink)}
.feed li{padding:12px 0;border-bottom:1px solid var(--rule)}
.feed .k{font-size:13px;font-weight:600;color:var(--ink-3)}
.feed a{font-family:var(--serif);font-weight:700}
.kv2{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));border-top:1px solid var(--ink);margin:16px 0}
.kv2>div{padding:12px 16px 12px 0;border-bottom:1px solid var(--rule)}
.kv2 span{display:block;font-size:14px;color:var(--ink-3)}.kv2 b{font-size:20px;font-family:var(--serif);font-variant-numeric:tabular-nums}
.empty-note{padding:20px;border:1px dashed var(--rule-2);border-radius:var(--r-sheet);color:var(--ink-2);background:var(--paper)}
.pill-list{display:flex;flex-wrap:wrap;gap:8px;list-style:none;padding:0;margin:8px 0 0}
.pill-list li{display:inline-flex;align-items:center;gap:6px;padding:2px 4px 2px 10px;border:1px solid var(--rule-2);border-radius:var(--r-ctl);font-size:15px}
.pill-list .x{min-height:32px;padding:0 8px;border:0;background:none;color:var(--ink-3);cursor:pointer;font-size:18px;line-height:1}
.pill-list .x:hover{color:var(--seal)}
/* 문서 렌더링 (예시 제안서, 미리보기) */
.md{font-size:16px;line-height:1.75;max-width:46em}
.md h1{font-size:26px;margin:40px 0 12px;padding-top:24px;border-top:3px double var(--ink)}
.md h2{font-size:21px;margin:28px 0 10px}.md h3{font-size:18px;margin:20px 0 8px}.md h4{font-size:16px;margin:16px 0 6px}
.md table{width:100%;border-collapse:collapse;margin:12px 0;font-size:14px}
.md th,.md td{border:1px solid var(--rule);padding:6px 8px;text-align:left;vertical-align:top}
.md th{background:var(--desk)}
.md blockquote{margin:12px 0;padding:8px 14px;border-left:3px solid var(--rule-2);color:var(--ink-2);background:var(--desk)}
.md .mdtitle{font-family:var(--serif);font-size:28px;font-weight:700;text-align:center;margin:24px 0 8px}
.md .mdcenter{text-align:center}.md .mdbanner{padding:10px 14px;border:2px solid var(--seal);color:var(--seal);font-weight:700;text-align:center}
.md .pb{border:0;border-top:1px dashed var(--rule-2);margin:28px 0}
.md .need{background:#fff3cf;padding:0 3px}.md .nobasis{background:var(--seal-wash);color:#7d0e15;padding:0 3px}
.md code{font-size:14px;background:var(--desk);padding:0 4px;border-radius:2px}
.mdwrap{overflow-x:auto}
.toc{columns:2 18em;margin:0;padding-left:20px}
label.check{display:flex;align-items:center;gap:8px;margin:8px 0 0;font-weight:400;font-size:15px;color:var(--ink)}
label.check input{width:18px;height:18px;flex:none}
.search-inline{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center}
.search-inline label{margin:0;font-weight:600}
.search-inline input{flex:1 1 14em;width:auto}.search-inline select{width:auto}
.sec-tags{margin:6px 0 0;display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.ev-banner{border-left:4px solid var(--seal)}
.stepline{display:flex;flex-wrap:wrap;list-style:none;padding:0;margin:0 0 20px;border:2px solid var(--ink);border-radius:2px}
.stepline li{flex:1 1 0;min-width:96px;padding:10px 8px;text-align:center;border-left:1px solid var(--ink);font-size:14px;color:var(--ink-3)}
.stepline li:first-child{border-left:0}
.stepline li.done{color:var(--ink);font-weight:600}.stepline li.done::before{content:"✓ ";color:var(--ok)}
.stepline li.now{background:var(--ink);color:var(--paper);font-weight:700}
.stepline li.fail{background:var(--seal);color:#fff;font-weight:700}
@media(max-width:640px){.stepline li{flex-basis:33%;border-top:1px solid var(--ink)}}
`;

/** 기능 페이지 틀: layout + 이 파일의 CSS. 로그인한 사람에게는 /me.js 를 싣는다 */
export function page(env, { title, desc = "", body, canonical = "", noindex = true, extraCss = "", scripts = [] }) {
  return layout(env, { title: `${title} | 입찰알리미`, desc, body, canonical, noindex, ads: false, extraCss: FEAT_CSS + extraCss, scripts: env.USER ? ["/me.js", ...scripts] : scripts });
}

export const head = (title, lead = "", crumb = "") => `<header class="page-head">${crumb ? `<nav class="crumb" aria-label="현재 위치">${crumb}</nav>` : ""}<h1>${title}</h1>${lead ? `<p class="lead">${lead}</p>` : ""}</header>`;

/** 판별 배지 (목록·상세) */
export const eligBadge = (verdict, text) => (verdict ? `<span class="elig ${esc(verdict)}">${esc(text)}</span>` : "");

/** 작은 POST 폼 (CSRF 칸 포함). confirm 이 있으면 /me.js 가 한 번 묻는다 */
export function postForm(env, action, fields, label, { cls = "btn ghost sm", id = "", confirm = "", aria = "" } = {}) {
  return `<form method="post" action="${esc(action)}" class="inline"${confirm ? ` data-confirm="${esc(confirm)}"` : ""}>${csrfField(env)}${Object.entries(fields).map(([k, v]) => `<input type="hidden" name="${esc(k)}" value="${esc(v)}">`).join("")}<button class="${esc(cls)}"${id ? ` id="${esc(id)}"` : ""}${aria ? ` aria-label="${esc(aria)}"` : ""}>${esc(label)}</button></form>`;
}

/** 결재란: [[머리글, 끝났는지, 바닥글]] — 끝난 칸에는 관인을 찍는다 */
export function kyul(items, stampText = "완") {
  return `<ol class="kyul" style="--cols:${items.length}">${items.map(([h, done, foot, now]) => `<li class="${done ? "done" : now ? "now" : ""}"><span class="k-h">${esc(h)}</span><span class="k-b">${done ? `<span class="seal far"><span class="seal-n">${esc(stampText)}</span></span>` : '<span class="empty" aria-hidden="true"></span>'}<span class="sr">${done ? "완료" : "아직"}</span></span><span class="k-f">${esc(foot || "")}</span></li>`).join("")}</ol>`;
}

/** 주소 ?ok= / ?err= 를 안내 문구로 */
export function flash(url, map = {}) {
  const ok = url.searchParams.get("ok"), err = url.searchParams.get("err");
  if (ok && map[ok]) return `<p class="notice ok" role="status">${esc(map[ok])}</p>`;
  if (err) return `<p class="notice err" role="alert">${esc(map[err] || "처리하지 못했습니다. 입력을 확인해 주세요.")}</p>`;
  return "";
}

// ---------------------------------------------------------------- 마크다운 (안전한 부분만)
// 모든 글자를 먼저 이스케이프한 뒤 굵게·코드·표시만 태그로 바꾼다. 원문 HTML 은 태그를 지우고 글자만 남긴다. 링크는 만들지 않는다.
function inline(s) {
  let t = esc(s);
  t = t.replace(/`([^`]{1,200})`/g, "<code>$1</code>");
  t = t.replace(/\*\*([^*]{1,400})\*\*/g, "<b>$1</b>");
  t = t.replace(/\[확인 필요:([^\]]{0,300})\]/g, '<span class="need">[확인 필요:$1]</span>');
  t = t.replace(/⟦근거 없음⟧/g, '<span class="nobasis">⟦근거 없음⟧</span>');
  return t;
}
const stripTags = (s) => String(s).replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").trim();
export function mdToHtml(md, { maxChars = 600000 } = {}) {
  const lines = String(md || "").slice(0, maxChars).replace(/\r\n?/g, "\n").split("\n");
  const out = [], toc = [];
  let i = 0, para = [];
  const flush = () => { if (para.length) { out.push(`<p>${inline(para.join(" "))}</p>`); para = []; } };
  while (i < lines.length) {
    const l = lines[i];
    let m;
    if (!l.trim()) { flush(); i++; continue; }
    if ((m = /^(#{1,4})\s+(.*)$/.exec(l))) {
      flush();
      const lv = m[1].length, txt = m[2].trim();
      const id = lv === 1 ? `s${toc.length + 1}` : "";
      if (lv === 1) toc.push([id, txt]);
      out.push(`<h${lv}${id ? ` id="${id}"` : ""}>${inline(txt)}</h${lv}>`); i++; continue;
    }
    if ((m = /^::(\w+)\s*(.*)$/.exec(l))) {
      flush();
      const [, k, v] = m;
      if (k === "pagebreak") out.push('<hr class="pb">');
      else if (k === "title") out.push(`<p class="mdtitle">${inline(v)}</p>`);
      else if (k === "banner") out.push(`<p class="mdbanner">${inline(v)}</p>`);
      else out.push(`<p class="mdcenter">${inline(v)}</p>`);
      i++; continue;
    }
    if (/^\s*</.test(l)) { flush(); const t = stripTags(l); if (t) out.push(`<p class="mdcenter">${inline(t)}</p>`); i++; continue; }
    if (/^\s*\|/.test(l)) {
      flush();
      const rows = [];
      while (i < lines.length && /^\s*\|/.test(lines[i])) { rows.push(lines[i]); i++; }
      const cells = (r) => r.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
      const body = rows.filter((r) => !/^\s*\|[\s:|-]+\|?\s*$/.test(r));
      const [h, ...rest] = body;
      out.push(`<div class="mdwrap"><table><thead><tr>${cells(h || "").map((c) => `<th>${inline(stripTags(c))}</th>`).join("")}</tr></thead><tbody>${rest.map((r) => `<tr>${cells(r).map((c) => `<td>${inline(stripTags(c))}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`);
      continue;
    }
    if (/^>\s?/.test(l)) {
      flush();
      const q = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) { q.push(lines[i].replace(/^>\s?/, "")); i++; }
      out.push(`<blockquote>${inline(q.join(" "))}</blockquote>`); continue;
    }
    if (/^\s*([-*]|\d+[.)])\s+/.test(l)) {
      flush();
      const ordered = /^\s*\d/.test(l), items = [];
      while (i < lines.length && /^\s*([-*]|\d+[.)])\s+/.test(lines[i])) { items.push(lines[i].replace(/^\s*([-*]|\d+[.)])\s+/, "")); i++; }
      const tag = ordered ? "ol" : "ul";
      out.push(`<${tag}>${items.map((x) => `<li>${inline(x)}</li>`).join("")}</${tag}>`); continue;
    }
    para.push(l.trim()); i++;
  }
  flush();
  return { html: out.join("\n"), toc };
}
