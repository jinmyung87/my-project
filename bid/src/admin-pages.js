// [WS2] 관리 페이지 HTML. 시안 A "서류와 관인"(src/layout.js 의 CSS 변수)을 그대로 쓴다.
// 모든 값은 esc() 를 거친다. 스크립트는 /admin.js 하나(같은 출처). 인라인 스크립트·이벤트 속성은 쓰지 않는다.
// 상태를 바꾸는 버튼은 모두 POST 폼(_csrf 포함)이다.
import { layout } from "./layout.js";
import { csrfField, siteIsLocal } from "./http.js";
import { esc, kstNowStr } from "./util.js";
import { AI_MODELS, AI_ENGINES, CLI_AUTHS, AGENCY_SOURCES, FEATURES, QUOTA_SERVICES, QUOTA_HINT, featureKey, overOf } from "./admin-settings.js";
import { KNOWN_SECRETS, SERVER_SECRETS } from "./crypto.js";
import { KEY_CSS, runtimeKeySections, passwordSection, billingBody } from "./admin-billing.js";
import { PROMPT_FILES, PROMPT_LABEL } from "./prompts.js";
import { TYPES, STATUSES } from "./jobs.js";
import { dbUsage } from "./monitor.js";
import { refetchWhere, REFETCH_SIZES } from "./g2b.js";

export const ADMIN_CSS = `
.adm-nav{display:flex;flex-wrap:wrap;gap:2px;margin:20px 0 0;border-bottom:1px solid var(--ink)}
.adm-nav a{padding:8px 14px;text-decoration:none;color:var(--ink-2);font-size:15px;border:1px solid transparent;border-bottom:0;border-radius:var(--r-ctl) var(--r-ctl) 0 0}
.adm-nav a:hover{background:var(--desk)}
.adm-nav a[aria-current=page]{border-color:var(--ink);background:var(--paper);color:var(--ink);font-weight:600;margin-bottom:-1px}
.adm h1{margin-top:24px}
.adm .card h2{font-size:21px}
table.grid{width:100%;border-collapse:collapse;font-size:15px;border-top:1px solid var(--ink)}
table.grid th,table.grid td{padding:8px 10px;border-bottom:1px solid var(--rule);text-align:left;vertical-align:top}
table.grid th{background:var(--desk);font-weight:600;color:var(--ink-2);white-space:nowrap}
table.grid td.n{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.scroll{overflow-x:auto}
.st{display:inline-block;padding:0 8px;border:1px solid var(--rule-2);border-radius:2px;font-size:13px;font-weight:600;white-space:nowrap;line-height:1.6}
.st.ok{border-color:#9fcfae;color:var(--ok);background:#eef6f0}.st.warn{border-color:#e3c46c;color:#5c4000;background:#fff7e0}.st.bad{border-color:var(--seal);color:var(--seal);background:var(--seal-wash)}
form.inline{display:inline-flex;gap:6px;align-items:center;margin:0}
form.inline select,form.inline input{min-height:36px;padding:4px 8px;font-size:14px;width:auto}
.btn.xs{min-height:34px;padding:4px 12px;font-size:14px}
.code,.diff{font-family:ui-monospace,Consolas,"D2Coding",monospace;font-size:13px}
.diff{white-space:pre-wrap;border:1px solid var(--rule);padding:8px;max-height:520px;overflow:auto;margin:0}
.diff span{display:block}.diff .a{background:#eef6f0}.diff .d{background:var(--seal-wash);text-decoration:line-through}
textarea{width:100%;min-height:460px;padding:10px 12px;border:1px solid var(--rule-2);border-radius:var(--r-ctl);font-family:ui-monospace,Consolas,"D2Coding",monospace;font-size:14px;line-height:1.5;color:var(--ink);background:var(--paper)}
textarea.short{min-height:200px}
.opt-group{border:1px solid var(--rule);border-radius:var(--r-ctl);padding:12px 16px;margin:12px 0 0}
.opt-group legend{font-weight:600;padding:0 6px}
.opt-group[hidden]{display:none}
.grid2{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:4px 16px}
#sub-note.strong{border-color:var(--seal);background:var(--seal-wash)}
[hidden]{display:none!important}
.fp-back{position:fixed;inset:0;background:rgba(20,24,32,.55);display:flex;align-items:center;justify-content:center;padding:16px;z-index:50}
.fp{background:var(--paper,#fff);max-width:440px;width:100%;border-radius:10px;padding:22px 22px 8px;box-shadow:0 10px 40px rgba(0,0,0,.25)}
.fp h2{margin:0 0 8px;font-size:21px}.fp p{margin:0 0 10px}.fp label{display:block;font-weight:600;margin-top:10px}.fp input{width:100%;box-sizing:border-box;font:inherit;padding:10px 12px}
.fp input[readonly]{background:var(--desk,#f3f1ea)}
blockquote.legal{margin:8px 0;padding:8px 12px;border-left:3px solid var(--rule-2);color:var(--ink-2);font-size:15px}
`;

const NAV = [["/admin", "자료 상태"], ["/admin/billing", "결제"], ["/admin/keys", "키"], ["/admin/settings", "설정"], ["/admin/prompts", "프롬프트"], ["/admin/data", "자료 쌓기"], ["/admin/jobs", "작업"], ["/admin/users", "사용자"], ["/admin/proposals", "제안서"], ["/admin/optout", "공개 제외"]];
const nav = (cur) => `<nav class="adm-nav" aria-label="관리 메뉴">${NAV.map(([h, t]) => `<a href="${h}"${h === cur ? ' aria-current="page"' : ""}>${t}</a>`).join("")}</nav>`;

const OK_MSG = { saved: "저장했습니다. 1분 안에 사이트에 적용됩니다.", pw: "비밀번호를 바꿨습니다.", deleted: "지웠습니다.", same: "바뀐 것이 없습니다.", reverted: "기본 파일로 되돌렸습니다.", queued: "작업을 넣었습니다.", done: "처리했습니다.", reenc: "다시 암호화했습니다.",
  refetch: "이번 구간을 다시 받았습니다. 남은 구간이 있으니 [이어서 받기]를 눌러 주세요. 이번에 빈 값을 채운 공고:", refetched: "최근 7일 공고를 끝까지 다시 받았습니다. 이번에 빈 값을 채운 공고:",
  changes: "정정 이력을 채웠습니다. 남은 공고가 있으니 [이어서 채우기]를 눌러 주세요. 이번에 채운 공고:", changesdone: "정정 이력을 끝까지 채웠습니다. 이번에 채운 공고:" };
const ERR_MSG = { pw: "비밀번호를 바꾸지 못했습니다.", invalid: "입력값을 확인해 주세요.", notfound: "대상을 찾을 수 없습니다.", nokey: "APP_ENC_KEY 가 없어 비밀값을 저장할 수 없습니다.", failed: "처리하지 못했습니다.", confirm: "확인 칸을 채워 주세요." };
function flash(url) {
  const ok = url.searchParams.get("ok"), err = url.searchParams.get("err"), f = (url.searchParams.get("f") || "").slice(0, 60);
  if (ok && OK_MSG[ok]) return `<div class="notice ok" role="status">${OK_MSG[ok]}${url.searchParams.get("n") ? ` (${esc(String(Number(url.searchParams.get("n")) || 0))}건)` : ""}</div>`;
  if (err && ERR_MSG[err]) return `<div class="notice err" role="alert">${ERR_MSG[err]}${f ? ` <span class="code">${esc(f)}</span>` : ""}</div>`;
  return "";
}
// 키·설정·프롬프트 저장 전 재인증 상태
export function reauthBanner(env, next) {
  const u = env.USER, at = u?.reauth_at ? Date.parse(u.reauth_at) : 0;
  const left = at ? Math.ceil((at + 10 * 60e3 - Date.now()) / 60e3) : 0;
  const href = esc(u.provider === "local" ? `/admin/login?reauth=1&next=${encodeURIComponent(next)}` : `/login/${encodeURIComponent(u.provider)}?reauth=1&next=${encodeURIComponent(next)}`);
  return left > 0
    ? `<div class="notice ok" role="status">다시 로그인 확인됨. ${left}분 동안 저장할 수 있습니다.</div>`
    : `<div class="notice warnbox" role="status">키·결제·설정을 저장하려면 한 번 더 ${u.provider === "local" ? "비밀번호를 넣어야" : "로그인해야"} 합니다 (10분 유지). <a class="btn sm" href="${href}" id="reauth">다시 확인</a></div>`;
}

export function adminLayout(env, url, cur, title, body) {
  return layout(env, { title: `${title} | 관리 | 입찰알리미`, body: `<div class="adm">${nav(cur)}<h1>${esc(title)}</h1>${flash(url)}${body}</div>`, noindex: true, ads: false, extraCss: ADMIN_CSS + KEY_CSS, scripts: ["/admin.js"] });
}
const dt = (iso) => (iso ? esc(kstNowStr(new Date(iso)).slice(0, 16)) : "-");
const yes = (b) => (b ? '<span class="st ok">예</span>' : '<span class="st">아니오</span>');
const num = (n) => (n == null ? "-" : esc(Number(n).toLocaleString("ko-KR")));
const opt = (v, cur, label) => `<option value="${esc(v)}"${String(v) === String(cur) ? " selected" : ""}>${esc(label)}</option>`;
const post = (env, action, fields, label, { cls = "btn xs ghost", confirm = "" } = {}) =>
  `<form class="inline" method="post" action="${esc(action)}"${confirm ? ` data-confirm="${esc(confirm)}"` : ""}>${csrfField(env)}${Object.entries(fields).map(([k, v]) => `<input type="hidden" name="${esc(k)}" value="${esc(v)}">`).join("")}<button class="${cls}">${esc(label)}</button></form>`;

// ---------------------------------------------------------------- 자료 상태 (/admin)
export const SERVICE_LABEL = { bid: "입찰공고", basis_thng: "기초금액(물품)", basis_servc: "기초금액(용역)", basis_cnstwk: "기초금액(공사)", basis_a: "공사 A값", scsbid: "낙찰·개찰", cntrct: "계약", prespec: "사전규격", plan: "발주계획", usr: "조달업체 정보", ind: "업종 코드", lh: "LH", d2b: "국방전자조달", kogas: "가스공사", kwater: "수자원공사", self: "자체 전자조달", bizinfo: "기업마당" };
const STATE = { ok: ["ok", "정상"], not_enabled: ["warn", "활용신청 필요"], quota: ["warn", "오늘 한도 도달"], error: ["bad", "오류"], off: ["", "꺼짐"], none: ["", "기록 없음"] };
const stBadge = (s) => { const [c, t] = STATE[s] || ["", s]; return `<span class="st ${c}">${esc(t)}</span>`; };
const AGENT_STATE = { ok: ["ok", "정상"], late: ["warn", "늦음"], down: ["bad", "끊김"], old: ["bad", "업데이트 필요 (코드 해시가 다름)"], none: ["warn", "연결된 적 없음"], unknown: ["", "알 수 없음"] };
const GB = 1024 ** 3;
const size = (b) => (b == null ? "알 수 없음" : b >= GB ? `${(b / GB).toFixed(2)} GB` : `${(b / 1024 ** 2).toFixed(1)} MB`);
const sizeBadge = (b) => (b == null ? "" : b >= 8 * GB ? ' <span class="st bad">8GB 넘음: 옮길 때</span>' : b >= 6 * GB ? ' <span class="st warn">6GB 넘음</span>' : "");

// 무료 요금제 한도(DB 하나 500MB) 대비. HIST·HISTB 도 같은 한도다
const usageCell = (b) => { const u = dbUsage(b); return !u ? "-" : `${esc(String(u.pct))}%${u.level === "bad" ? ' <span class="st bad">90% 넘음</span>' : u.level === "warn" ? ' <span class="st warn">70% 넘음</span>' : ""}`; };
function refetchCard(env, s) {
  const going = !!(s && !s.done);
  const state = !s ? "아직 실행한 적이 없습니다."
    : s.done ? `마지막 실행 ${dt(s.at)}: ${num(s.seen)}건 확인, ${num(s.filled)}건의 빈 값을 채웠습니다.`
    : `진행 중 (${dt(s.at)}): 다음은 ${esc(refetchWhere(s))}. 지금까지 ${num(s.seen)}건 확인, ${num(s.filled)}건 채움.`;
  return `<section class="card" id="refetch"><h2>열린 공고 다시 받기</h2>
    <p>최근 7일에 등록된 물품·용역·공사 공고 목록을 한 번 더 받아, 저장된 공고의 <b>빈 값만</b> 채웁니다 (공사 배정예산, 물품·공사 분류, 입찰 일정 항목). 이미 있는 값은 바꾸지 않고, 공고를 새로 만들지 않으므로 알림 메일도 다시 나가지 않습니다.</p>
    <p class="muted">한 번 누를 때 약 4천 건(나라장터 호출 4회)까지만 처리합니다. 7일치는 보통 여러 번 눌러야 끝납니다. 7일보다 오래된 공고는 채우지 못합니다. 누른 뒤 오류 화면이 나오면 한 번 더 눌러 보고, 계속 같으면 아래에서 한 쪽 크기를 줄여 처음부터 다시 받으세요.</p>
    <p id="refetch-state">${state}</p>
    <p>${post(env, "/admin/api/refetch", { op: "run" }, going ? "이어서 받기" : "열린 공고 다시 받기", { cls: "btn" })}</p>
    <form class="inline" method="post" action="/admin/api/refetch" data-confirm="지금 시각 기준으로 7일 구간을 처음부터 다시 받을까요?">${csrfField(env)}<input type="hidden" name="op" value="restart">
      <label for="refetch-rows">한 쪽 크기</label><select id="refetch-rows" name="rows">${Object.keys(REFETCH_SIZES).sort((a, b) => b - a).map((v) => opt(v, s?.rows || 999, `${v}건`)).join("")}</select>
      <button class="btn xs ghost">처음부터 다시</button></form></section>`;
}

// [출시 3] 정정 이력 채우기: 예전에 들어온 정정공고(차수가 000 이 아닌 공고)의 전후 비교를 한 번 만든다
function changesCard(env, s) {
  const state = !s ? "아직 실행한 적이 없습니다."
    : s.done ? `마지막 실행 ${dt(s.at)}: 남은 공고가 없습니다.`
    : `마지막 실행 ${dt(s.at)}: ${num(s.written)}건을 채웠고 ${num(s.left)}건이 남았습니다.`;
  return `<section class="card" id="changes"><h2>정정 이력 채우기</h2>
    <p>이 기능을 넣기 전에 들어온 정정공고를 직전 차수와 비교해 '무엇이 바뀌었는지'를 만들어 둡니다 (공고 상세의 표, <a href="/?ev=change">최근 정정된 공고</a> 목록). 새로 들어오는 정정공고는 매시 수집 때 자동으로 처리되므로, 이 버튼은 처음 한 번 끝까지만 누르면 됩니다.</p>
    <p class="muted">한 번에 200건씩 처리합니다. 나라장터를 호출하지 않고, 알림 메일도 다시 나가지 않습니다. 이전 차수가 이미 지워진 공고는 '비교하지 못함'으로 남습니다.</p>
    <p id="changes-state">${state}</p>
    <p>${post(env, "/admin/api/changes", {}, s && !s.done ? "이어서 채우기" : "정정 이력 채우기", { cls: "btn" })}</p></section>`;
}

const capsText = (raw) => { try { const c = JSON.parse(raw || "[]"); return Array.isArray(c) && c.length ? c.join(", ") : "-"; } catch { return "-"; } };
// 이번 달 AI 비용 (UTC 월, 에이전트가 보고한 값의 합). 실패한 작업에 든 비용도 들어 있다
const usd = (v) => `$${(Number(v) || 0).toFixed(2)}`;
const spentText = (x, budget) => `이번 달 AI 비용 <b>${usd(x.total)}</b> / 월 예산 ${Number(budget) > 0 ? `$${esc(String(budget))}` : "한도 없음"} (제안서 ${usd(x.proposals)} · 공고 요약 ${usd(x.summary)})`;
// 준비는 됐지만 새 요약을 받지 않는 이유 ("" = 받는다). has.js 의 summary 표시와 같은 기준
const noRoom = (lim, spent) => (overOf(lim, spent.total) ? "이번 달 AI 예산을 다 씀" : lim.monthly === 0 || lim.daily === 0 ? "요약 한도가 0" : "");
/** [AI 공고 요약] 자료 상태 화면의 카드: 비용, 건수, 최근 실패와 이유 */
export function aiCard({ spent, sum, lim }, feature) {
  const full = noRoom(lim, spent);
  const st = !feature?.on ? '<span class="st">꺼짐</span>' : feature.ready && full ? `<span class="st bad">${esc(full)}</span> <span class="muted">새 요청을 받지 않고, 만들어 둔 요약만 보여 줍니다</span>` : feature.ready ? `<span class="st ${feature.test ? "warn" : "ok"}">${feature.test ? "시험 모드" : "준비됨"}</span>` : `<span class="st warn">잠듦</span> <span class="muted">${esc(feature.reason)}</span>`;
  return `<section class="card" id="ai-card"><h2>AI 비용·공고 요약</h2>
    <p id="ai-spent">${spentText(spent, lim.budget)}</p>
    <p>공고 요약 ${st} · 새 요약 오늘 ${num(sum.today)} / ${num(lim.daily)}건 · <a href="/admin/settings#ai-summary">설정</a></p>
    <table class="grid" id="ai-sum-counts"><tr><th>대기·만드는 중</th><th>완성</th><th>글자를 읽지 못함</th><th>실패</th></tr><tr><td class="n">${num(sum.queued)}</td><td class="n">${num(sum.done)}</td><td class="n">${num(sum.no_text)}</td><td class="n">${num(sum.failed)}</td></tr></table>
    <p class="muted">대기는 지금 값, 나머지는 최근 30일에 요청된 공고입니다.${sum.oldest ? ` 가장 오래 기다린 요청: ${dt(sum.oldest)}.` : ""} 비용은 에이전트가 보고한 값이라 AI 제공사의 청구액과 조금 다를 수 있습니다.</p>
    ${sum.fails.length ? `<h3>최근 실패</h3><div class="scroll"><table class="grid" id="ai-sum-fails"><tr><th>시각</th><th>공고</th><th>시도</th><th>이유</th></tr>${sum.fails.map((f) => `<tr><td>${dt(f.done_at)}</td><td><a href="/bid/${encodeURIComponent(f.bid_id)}">${esc(String(f.name || f.bid_no).slice(0, 60))}</a></td><td class="n">${num(f.tries)}</td><td>${esc(String(f.error || "").slice(0, 200))}</td></tr>`).join("")}</table></div>` : ""}</section>`;
}
export function healthPage(env, url, d) {
  const svc = Object.keys(SERVICE_LABEL).map((k) => { const s = d.services[k]; return `<tr><td>${esc(SERVICE_LABEL[k])} <span class="muted code">${esc(k)}</span></td><td>${stBadge(s?.state || "none")}</td><td>${s?.at ? dt(s.at) : "-"}</td><td>${esc(s?.detail || "")}</td></tr>`; }).join("");
  const notEnabled = Object.values(d.services).some((s) => s?.state === "not_enabled");
  const [ac, at] = AGENT_STATE[d.agent.state] || ["", d.agent.state];
  const usage = d.usage.length ? d.usage.map((u) => `<tr><td>${esc(u.service)}</td><td class="code">${esc(u.op)}</td><td class="n">${num(u.n)}</td><td class="n">${u.limit ? num(u.limit) : "-"}</td></tr>`).join("") : `<tr><td colspan="4" class="muted">오늘 호출 기록이 없습니다.</td></tr>`;
  const feats = Object.entries(d.features).map(([k, f]) => `<tr><td>${esc(f.label)}</td><td>${f.on ? '<span class="st ok">켜짐</span>' : '<span class="st">꺼짐</span>'}</td><td>${f.ready ? (f.test ? '<span class="st warn">시험 모드</span>' : f.note ? '<span class="st warn">준비됨 (대체)</span>' : '<span class="st ok">준비됨</span>') + (f.note ? ` <span class="muted" id="feat-note-${esc(k)}">${esc(f.note)}</span>` : "") : `<span class="st warn">잠듦</span> <span class="muted">${esc(f.reason)}</span>`}</td></tr>`).join("");
  const logs = d.logs.length ? d.logs.map((l) => `<tr><td>${dt(l.at)}</td><td>${l.level === "error" ? '<span class="st bad">오류</span>' : '<span class="st warn">경고</span>'}</td><td class="code">${esc(l.area)}</td><td>${esc(String(l.msg).slice(0, 240))}</td></tr>`).join("") : `<tr><td colspan="4" class="muted">최근 기록이 없습니다.</td></tr>`;
  const rows24 = Object.entries(d.rows24).map(([k, v]) => `<tr><td class="code">${esc(k)}</td><td class="n">${v == null ? "-" : num(v)}</td></tr>`).join("");
  const body = `
  <section class="card"><h2>저장소</h2><table class="grid"><tr><th>바인딩</th><th>상태</th><th>크기</th><th>무료 한도 500MB 대비</th></tr>
    ${["DB", "HIST", "HISTB", "FILES"].map((b) => `<tr><td class="code">${b}</td><td>${d.bindings[b] ? '<span class="st ok">연결됨</span>' : '<span class="st warn">없음: 관련 기능 꺼짐</span>'}</td><td>${b === "FILES" ? "-" : esc(size(d.sizes[b])) + sizeBadge(d.sizes[b])}</td><td class="n" id="db-pct-${b}">${b === "FILES" ? "-" : usageCell(d.sizes[b])}</td></tr>`).join("")}</table>
    <p class="muted">한도 대비 값은 Cloudflare 무료 요금제의 DB 하나 500MB 를 기준으로 계산한 참고 값입니다. 운영 DB 가 차면 <a href="/admin/settings#retain">마감 공고 보관 기간</a>을 줄이거나 요금제를 바꿔야 합니다.</p>
    <p class="muted" id="d1-writes">D1 쓰기(수집분만): 이번 달 Worker 수집 ${num(d.rowsWritten)}행 · PC 에이전트 ${num(d.agentRows || 0)}행 (오늘 UTC ${num(d.agentRowsToday || 0)}행).
      로그인·알림 등 다른 쓰기는 세지 않습니다. 한도: 무료 요금제는 하루(UTC) 10만 행, 유료 요금제는 월 5천만 행까지 포함입니다. 정확한 값은 Cloudflare 대시보드의 D1 지표를 보세요.</p></section>
  ${refetchCard(env, d.refetch)}
  ${changesCard(env, d.changes)}
  <section class="card"><h2>수집 서비스</h2>${notEnabled ? '<div class="notice warnbox">"활용신청 필요"는 공공데이터포털에서 그 서비스를 아직 신청하지 않았다는 뜻입니다. 신청 후 승인되면 다음 수집부터 자동으로 정상이 됩니다.</div>' : ""}
    <div class="scroll"><table class="grid"><tr><th>서비스</th><th>상태</th><th>마지막 확인</th><th>내용</th></tr>${svc}</table></div></section>
  <section class="card"><h2>오늘 API 호출</h2><div class="scroll"><table class="grid"><tr><th>서비스</th><th>상세기능</th><th>호출</th><th>한도</th></tr>${usage}</table></div><p class="muted">한도는 <a href="/admin/settings#quota">설정</a>에서 바꿉니다.</p></section>
  <section class="card"><h2>PC 에이전트</h2><p><span class="st ${ac}">${esc(at)}</span> 마지막 연결 ${dt(d.agent.last_seen)}</p>
    ${d.agent.agents.length ? `<table class="grid"><tr><th>이름</th><th>PC</th><th>버전</th><th>코드 해시</th><th>할 수 있는 일</th><th>마지막 연결</th></tr>${d.agent.agents.map((a) => `<tr><td class="code">${esc(a.id)}</td><td>${esc(a.host || "")}</td><td>${esc(a.version || "")}</td><td class="code">${esc(String(a.code_hash || "").slice(0, 12))}</td><td class="code agent-caps">${esc(capsText(a.caps))}</td><td>${dt(a.last_seen)}</td></tr>`).join("")}</table>` : '<p class="muted">아직 연결된 에이전트가 없습니다.</p>'}
    <p>작업: 대기 ${num(d.jobs.queued)} · 실행 ${num(d.jobs.running)} · 완료 ${num(d.jobs.done)} · 실패 ${num(d.jobs.failed)} · 취소 ${num(d.jobs.canceled)} <a href="/admin/jobs">작업 보기</a></p></section>
  ${d.ai ? aiCard(d.ai, d.features.summary) : ""}
  <section class="card"><h2>기능</h2><table class="grid"><tr><th>기능</th><th>설정</th><th>상태</th></tr>${feats}</table></section>
  <section class="card"><h2>최근 24시간 새 행</h2><table class="grid">${rows24}</table>
    <p class="muted">버린 첨부 주소(허용 목록 밖): ${num(d.meta.attach_rejected || 0)}건 · 투찰업체 수집 범위: ${esc(d.meta.bidder_coverage || "기록 없음")}</p>
    ${d.meta.status_values_seen ? `<details class="more"><summary>처음 보는 상태값</summary><pre class="diff">${esc(d.meta.status_values_seen)}</pre></details>` : ""}</section>
  <section class="card"><h2>최근 오류·경고</h2><div class="scroll"><table class="grid"><tr><th>시각</th><th>수준</th><th>영역</th><th>내용</th></tr>${logs}</table></div></section>`;
  return adminLayout(env, url, "/admin", "자료 상태", body);
}

// ---------------------------------------------------------------- 설정
const LEGAL_URL = "https://code.claude.com/docs/en/legal-and-compliance";
export function settingsPage(env, url, d) {
  const s = d.s;
  const radio = (name, map, cur) => Object.entries(map).map(([v, t]) => `<label class="ck"><input type="radio" name="${name}" value="${esc(v)}"${v === cur ? " checked" : ""}> ${esc(t)}</label>`).join("<br>");
  const chk = (name, on, label) => `<label class="ck"><input type="checkbox" name="${name}" value="1"${on ? " checked" : ""}> ${esc(label)}</label>`;
  const body = `${reauthBanner(env, "/admin/settings")}
  <form method="post" action="/admin/api/settings" id="settings-form">${csrfField(env)}
  <section class="card"><h2>AI 제안서</h2>
    ${chk("ai_enabled", s.ai_enabled === "1", "AI 제안서 사용 (관리자와 베타 사용자만)")}
    <fieldset class="opt-group"><legend>엔진</legend>${radio("ai_engine", siteIsLocal(env) || s.ai_engine === "mock" ? AI_ENGINES : Object.fromEntries(Object.entries(AI_ENGINES).filter(([k]) => k !== "mock")), s.ai_engine)}
      ${s.ai_engine === "mock" ? '<div class="notice warnbox" id="mock-engine-note">지금 엔진이 시험용(mock)입니다. 사용자가 받는 제안서가 가짜 결과입니다. 시험이 끝나면 API 나 CLI 로 바꿔 주세요.</div>' : ""}</fieldset>
    <fieldset class="opt-group" id="cli-auth"><legend>CLI 인증 방식 (엔진이 CLI 일 때)</legend>${radio("ai_cli_auth", CLI_AUTHS, s.ai_cli_auth)}
      <div class="notice warnbox" id="sub-note"><b>구독 방식 안내.</b> Anthropic 의 Claude Code 법률·준수 문서는 Free·Pro·Max 요금제 인증으로 다른 사용자를 대신해 요청을 보내는 것을 허용하지 않습니다. 원문:
        <blockquote class="legal" lang="en">"Anthropic does not permit … to route requests through Free, Pro, Max, or Ultra plan credentials on behalf of their users."</blockquote>
        출처: Claude Code 문서 "Legal and compliance" <span class="code">${esc(LEGAL_URL)}</span><br>이 선택을 막지는 않습니다. 결정은 사장님이 합니다. 구독 방식은 PC 에이전트가 --bare 없이 실행하며, 운영자 PC 에 Claude 에 로그인된 상태여야 합니다.</div></fieldset>
    <label for="ai_model">모델</label><select id="ai_model" name="ai_model">${AI_MODELS.map((m) => opt(m, s.ai_model, m)).join("")}</select>
    <div class="two"><div><label for="ai_monthly_budget_usd">월 예산 (USD) <span class="hint">제안서와 공고 요약을 합친 값. 0 은 한도 없음</span></label><input id="ai_monthly_budget_usd" name="ai_monthly_budget_usd" inputmode="decimal" value="${esc(s.ai_monthly_budget_usd)}"></div>
    <div><label for="ai_step_budget_usd">단계별 최대 비용 (USD)</label><input id="ai_step_budget_usd" name="ai_step_budget_usd" inputmode="decimal" value="${esc(s.ai_step_budget_usd)}"></div></div>
    <label for="ai_user_monthly_limit">사용자 한 명의 월 제안서 수</label><input id="ai_user_monthly_limit" name="ai_user_monthly_limit" inputmode="numeric" value="${esc(s.ai_user_monthly_limit)}" style="max-width:160px">
    <p class="muted">베타 사용자 ${d.beta.length}명${d.beta.length ? `: ${d.beta.map((u) => esc(u.nickname || `${u.provider}:${u.provider_id}`)).join(", ")}` : ""}. <a href="/admin/users">사용자에서 바꾸기</a></p></section>
  <section class="card" id="ai-summary"><h2>AI 공고 요약</h2>
    <p>알림을 받는 분(체험 포함)이 공고 하나를 골라 첨부 파일 요약을 요청합니다. PC 에이전트가 파일을 받아 글을 뽑고 AI가 정리합니다. 요약은 공고마다 하나만 만들어 함께 봅니다.</p>
    ${chk("feat_summary", s.feat_summary === "1", "AI 공고 요약 사용 (처음에는 꺼져 있습니다)")}
    <p class="muted" id="ai-summary-state">${d.summary?.ready ? "필요한 준비가 되어 있습니다. 켜거나 끄면 공고 화면의 버튼과 판매 페이지의 안내가 몇 분 안에 바뀝니다. 이번 달 예산을 다 쓰거나 한도가 0이면 안내도 내려갑니다." : `켜 두어도 아직 화면에 나오지 않습니다. 없는 것: ${esc(d.summary?.reason || "상태를 읽지 못함")}`} 위의 'AI 제안서 사용'이 AI 기능 전체의 스위치이므로 함께 켜야 합니다.</p>
    <label for="ai_summary_model">요약 모델</label><select id="ai_summary_model" name="ai_summary_model">${AI_MODELS.map((m) => opt(m, s.ai_summary_model, m)).join("")}</select>
    <div class="two"><div><label for="summary_monthly">구독 하나의 월 새 요약 <span class="hint">기본 30</span></label><input id="summary_monthly" name="summary_monthly" inputmode="numeric" value="${esc(s.summary_monthly)}"></div>
    <div><label for="summary_trial_monthly">무료 체험 중 월 새 요약 <span class="hint">기본 5</span></label><input id="summary_trial_monthly" name="summary_trial_monthly" inputmode="numeric" value="${esc(s.summary_trial_monthly)}"></div></div>
    <label for="summary_daily">서비스 전체의 하루 새 요약 <span class="hint">기본 100. 한국 시각 하루 기준, 실패한 요청도 셉니다</span></label><input id="summary_daily" name="summary_daily" inputmode="numeric" value="${esc(s.summary_daily)}" style="max-width:160px">
    <p class="muted">한 건에 드는 비용은 AI 제공사의 요금표와 첨부 글의 길이로 정해집니다. 처음에는 한도와 월 예산을 작게 잡고, 며칠 써 본 뒤 아래 값을 보며 늘리세요. 예산을 다 쓰면 새 요청을 받지 않고 이미 만든 요약만 보여 줍니다.</p>
    ${d.spent ? `<p id="ai-spent">${spentText(d.spent, s.ai_monthly_budget_usd)}. 건수와 실패 이유는 <a href="/admin#ai-card">자료 상태</a>에서 봅니다.</p>` : ""}</section>
  <section class="card"><h2>기능 켜기·끄기</h2><div class="grid2">${Object.entries(FEATURES).filter(([k]) => k !== "summary").map(([k, f]) => chk(featureKey(k), s[featureKey(k)] !== "0", f.label)).join("")}</div>
    <p class="muted">키나 PC 에이전트가 없으면 켜 두어도 잠든 상태로 있습니다. 상태는 <a href="/admin">자료 상태</a>에서 봅니다. AI 공고 요약은 위의 <a href="#ai-summary">AI 공고 요약</a>에서 켭니다.</p></section>
  <section class="card" id="retain"><h2>자료 보관</h2>
    <label for="retain_days">마감된 공고 보관 기간 (일) <span class="hint">30~365. 기본 180</span></label><input id="retain_days" name="retain_days" inputmode="numeric" value="${esc(s.retain_days || "180")}" style="max-width:160px">
    <p class="muted">마감일에서 이 날수가 지난 공고와 그 면허·지역·첨부 기록을 지웁니다. 줄이면 운영 DB 가 덜 차지만, 검색엔진에 잡힌 지난 공고 페이지(/bid/…)가 그만큼 빨리 사라집니다. 지운 공고는 되돌릴 수 없습니다. 지금 크기는 <a href="/admin">자료 상태</a>의 저장소 칸에서 봅니다.</p></section>
  <section class="card"><h2>다른 기관</h2><div class="grid2">${Object.entries(AGENCY_SOURCES).map(([k, t]) => `<label class="ck"><input type="checkbox" name="agency_sources" value="${k}"${String(s.agency_sources).split(",").includes(k) ? " checked" : ""}> ${esc(t)}</label>`).join("")}</div></section>
  <section class="card" id="quota"><h2>하루 호출 한도</h2><p class="muted">공공데이터포털 마이페이지의 상세기능별 한도를 옮겨 적습니다. 비우면 한도를 따로 두지 않습니다.</p>
    <div class="grid2">${QUOTA_SERVICES.map((k) => `<div><label for="q-${k}">${esc(k)} 전체</label><input id="q-${k}" name="quota_${k}" inputmode="numeric" value="${esc(d.quotas[k] ?? "")}"></div>`).join("")}</div>
    <label for="quota_ops">상세기능별 한도 <span class="hint">한 줄에 하나: 서비스_상세기능=숫자 (예: scsbid_OpengCompt=500, 투찰업체 수집 상한)</span></label>
    <textarea class="short" id="quota_ops" name="quota_ops" spellcheck="false">${esc(d.opLines)}</textarea>
    <details class="more"><summary>권장 시작값</summary><pre class="diff">${esc(QUOTA_HINT)}</pre></details></section>
  <section class="card"><h2>자료 쌓기·첨부</h2>
    <label for="backfill_years">과거 자료 기간 (년)</label><select id="backfill_years" name="backfill_years" style="max-width:160px">${[1, 2, 3, 4, 5].map((y) => opt(y, s.backfill_years, `${y}년`)).join("")}</select>
    <label for="attach_hosts_extra">첨부 허용 도메인 추가 <span class="hint">쉼표나 줄바꿈으로 구분. https 주소만 받습니다</span></label><textarea class="short" id="attach_hosts_extra" name="attach_hosts_extra" spellcheck="false">${esc(String(s.attach_hosts_extra || "").split(",").join("\n"))}</textarea>
    <label for="agent_code_hash">PC 에이전트 공용 코드 해시 <span class="hint">SHA-256. 비우면 검사하지 않습니다. 다르면 에이전트에 "업데이트 필요"를 알립니다</span></label><input id="agent_code_hash" name="agent_code_hash" class="code" value="${esc(s.agent_code_hash || "")}" spellcheck="false"></section>
  <p><button class="btn big" id="save-settings">설정 저장</button></p></form>`;
  return adminLayout(env, url, "/admin/settings", "설정", body);
}

// ---------------------------------------------------------------- 키
export function keysPage(env, url, d) {
  const own = (s) => (Object.hasOwn(SERVER_SECRETS, s.name) ? SERVER_SECRETS[s.name] : "");
  const rows = d.secrets.length ? d.secrets.map((s) => `<tr><td class="code">${esc(s.name)}${own(s) ? `<br><span class="muted">${esc(own(s))}</span>` : ""}</td><td class="code">…${esc(s.last4)}</td><td>${yes(s.agent_readable)}</td><td class="n">${esc(s.kv)}${s.kv !== d.kv ? ' <span class="st warn">옛 키</span>' : ""}</td><td>${dt(s.updated_at)}</td>
    <td>${own(s) ? "" : post(env, "/admin/api/secrets", { op: "readable", name: s.name, on: s.agent_readable ? "0" : "1" }, s.agent_readable ? "에이전트 못 읽게" : "에이전트 읽게")}
    ${post(env, "/admin/api/secrets", { op: "delete", name: s.name }, "지우기", { cls: "btn xs danger", confirm: `${s.name} 키를 지울까요?${own(s) ? ` ${own(s)}.` : ""}` })}</td></tr>`).join("")
    : `<tr><td colspan="6" class="muted">저장한 키가 없습니다.</td></tr>`;
  const fetches = d.fetches.length ? d.fetches.map((f) => `<tr><td>${dt(f.at)}</td><td class="code">${esc(f.ip)}</td><td>${esc(f.country)}</td><td>${esc(f.target)}</td></tr>`).join("") : `<tr><td colspan="4" class="muted">기록이 없습니다.</td></tr>`;
  const body = `${reauthBanner(env, "/admin/keys")}
  ${runtimeKeySections(env, d.states || {})}
  ${d.tokensSame ? '<div class="notice err" id="tokens-same">AGENT_TOKEN 과 AGENT_SECRETS_TOKEN 이 같은 값입니다. 작업 토큰만 새어도 키가 새므로 에이전트 API 를 막았습니다. 아래 "토큰 바꾸기" 대로 서로 다른 값을 넣어 주세요.</div>' : ""}
  ${d.hasKey ? "" : '<div class="notice err">APP_ENC_KEY 비밀값이 없어 키를 저장할 수 없습니다. <span class="code">npx wrangler secret put APP_ENC_KEY</span> 로 넣어 주세요.</div>'}
  <section class="card"><h2>저장한 키 전체</h2><p class="muted">값은 암호화해 저장하고 끝 4자리만 보여 줍니다. 전체 값은 어디에도 다시 나오지 않습니다.</p>
    <div class="scroll"><table class="grid"><tr><th>이름</th><th>끝자리</th><th>에이전트</th><th>키 판</th><th>바꾼 때</th><th></th></tr>${rows}</table></div>
    ${d.secrets.some((s) => s.kv !== d.kv) ? post(env, "/admin/api/secrets", { op: "reencrypt" }, "모두 다시 암호화", { cls: "btn sm" }) : ""}</section>
  <section class="card"><h2>다른 키 직접 넣기</h2>
    <form method="post" action="/admin/api/secrets" autocomplete="off">${csrfField(env)}<input type="hidden" name="op" value="set">
      <label for="sec-name">이름</label><select id="sec-name" name="name">${Object.entries(KNOWN_SECRETS).map(([k, v]) => opt(k, "", `${k} · ${v.label}`)).join("")}<option value="_custom">직접 입력</option></select>
      <label for="sec-custom">직접 입력한 이름 <span class="hint">영문 대문자·숫자·밑줄</span></label><input id="sec-custom" name="custom" class="code" spellcheck="false">
      <label for="sec-value">값</label><input id="sec-value" name="value" type="password" autocomplete="new-password" spellcheck="false">
      <label class="ck"><input type="checkbox" name="agent_readable" value="1" checked> PC 에이전트가 읽을 수 있게 (Anthropic·기관 API 키는 켭니다)</label>
      <p><button class="btn" id="save-secret">저장</button></p></form></section>
  <section class="card"><h2>에이전트가 키를 가져간 기록</h2><div class="scroll"><table class="grid"><tr><th>시각</th><th>IP</th><th>국가</th><th>내용</th></tr>${fetches}</table></div>
    <p class="muted">처음 보는 IP 에서 가져가면 운영자 메일로 알립니다.</p></section>
  <section class="card"><h2>토큰 바꾸기</h2><ol>
    <li>새 임의값 두 개를 만듭니다 (서로 다르게).</li>
    <li><span class="code">npx wrangler secret put AGENT_TOKEN</span>, <span class="code">npx wrangler secret put AGENT_SECRETS_TOKEN</span></li>
    <li>PC 의 <span class="code">C:\\bidagent\\.env</span> 에 같은 값을 넣고 BidAgent 작업을 다시 시작합니다.</li>
    <li>키가 샜다고 의심되면 Anthropic 콘솔에서 API 키도 새로 만들어 위에서 바꿉니다.</li></ol></section>
  ${passwordSection(env)}`;
  return adminLayout(env, url, "/admin/keys", "키", body);
}

// ---------------------------------------------------------------- 처음 접속: 비밀번호 정하기 팝업 (닫을 수 없음)
export function firstPasswordPage(env, url) {
  const modal = `<div class="fp-back" role="presentation"><div class="fp" role="dialog" aria-modal="true" aria-labelledby="fp-h">
    <h2 id="fp-h">처음 접속: 비밀번호를 새로 정해 주세요</h2>
    <p>지금은 처음 비밀번호(1234)로 들어와 있습니다. 새 비밀번호를 정해야 관리 화면을 쓸 수 있고, 정하고 나면 1234 로는 들어올 수 없습니다.</p>
    <form method="post" action="/admin/api/password" autocomplete="off">${csrfField(env)}
      <label for="fp-id">아이디</label><input id="fp-id" value="admin" readonly autocomplete="username">
      <label for="fp-pw">새 비밀번호 <span class="hint">8자 이상</span></label><input id="fp-pw" name="pw" type="password" autocomplete="new-password" required minlength="8" autofocus>
      <label for="fp-pw2">새 비밀번호 확인</label><input id="fp-pw2" name="pw2" type="password" autocomplete="new-password" required minlength="8">
      <p><button class="btn big" id="fp-save">비밀번호 정하기</button></p></form></div></div>`;
  return adminLayout(env, url, "/admin", "관리", `<p class="muted">비밀번호를 정하면 이 화면이 열립니다.</p>${modal}`);
}

// ---------------------------------------------------------------- 결제 관리
export function billingPage(env, url, d, states) {
  return adminLayout(env, url, "/admin/billing", "결제 관리", `${reauthBanner(env, "/admin/billing")}${billingBody(env, url, d, states)}`);
}

// ---------------------------------------------------------------- 프롬프트
export function promptsPage(env, url, d) {
  const rows = PROMPT_FILES.map((n) => { const def = d.defaults[n], o = d.overrides[n]; return `<tr><td><a href="/admin/prompts/${esc(encodeURIComponent(n))}">${esc(n)}</a></td><td>${esc(PROMPT_LABEL[n])}</td>
    <td>${def ? `<span class="st ok">있음</span> <span class="muted">${dt(def.updated_at)}</span>` : '<span class="st warn">기본 파일 없음</span>'}</td><td>${o ? `<span class="st warn">수정본 사용</span> <span class="muted">${dt(o.updated_at)}</span>` : '<span class="st">기본</span>'}</td></tr>`; }).join("");
  const body = `<section class="card"><p>기본 파일은 PC 에이전트가 <span class="code">agent/prompts</span> 에서 읽어 올려 둡니다. 여기서 고친 내용(수정본)이 있으면 에이전트는 기본 파일 대신 수정본을 씁니다.</p>
    <div class="scroll"><table class="grid"><tr><th>파일</th><th>단계</th><th>기본 파일</th><th>사용 중</th></tr>${rows}</table></div>
    <p class="muted">수정본 판 번호: <span class="code">${esc(d.version || "없음")}</span></p></section>`;
  return adminLayout(env, url, "/admin/prompts", "프롬프트", body);
}
export function promptEditPage(env, url, d) {
  const { name, def, ovr, hist, diff } = d;
  const cur = ovr ? ovr.body : def ? def.body : "";
  const diffHtml = !ovr ? "" : !def ? '<p class="muted">기본 파일이 아직 올라오지 않아 비교할 수 없습니다.</p>'
    : diff ? `<pre class="diff">${diff.map((x) => `<span class="${x.op === "+" ? "a" : x.op === "-" ? "d" : ""}">${esc(x.op)} ${esc(x.line)}</span>`).join("")}</pre>` : '<p class="muted">파일이 커서 비교를 생략했습니다.</p>';
  const histRows = hist.length ? hist.map((h) => `<tr><td>${dt(h.at)}</td><td>${h.action === "revert" ? "기본으로 되돌림" : "저장"}</td><td class="code">${esc(String(h.sha).slice(0, 10))}</td><td class="n">${h.len == null ? "-" : num(h.len)}</td>
    <td>${h.action === "set" ? post(env, "/admin/api/prompts", { op: "restore", name, hid: h.id }, "이 판으로", { confirm: "이 판으로 되돌릴까요?" }) : ""}</td></tr>`).join("") : `<tr><td colspan="5" class="muted">이력이 없습니다.</td></tr>`;
  const body = `${reauthBanner(env, `/admin/prompts/${encodeURIComponent(name)}`)}
  <p class="crumb"><a href="/admin/prompts">프롬프트 목록</a> · ${esc(PROMPT_LABEL[name] || "")}</p>
  <section class="card"><h2>${esc(name)} ${ovr ? '<span class="st warn">수정본 사용 중</span>' : '<span class="st">기본 파일 사용 중</span>'}</h2>
    ${def ? "" : '<div class="notice warnbox">기본 파일이 아직 올라오지 않았습니다. PC 에이전트가 연결되면 자동으로 올라옵니다. 여기서 저장하면 그 내용이 수정본으로 쓰입니다.</div>'}
    <form method="post" action="/admin/api/prompts">${csrfField(env)}<input type="hidden" name="op" value="set"><input type="hidden" name="name" value="${esc(name)}">
      <label for="prompt-body">내용</label><textarea id="prompt-body" name="body" spellcheck="false">${esc(cur)}</textarea>
      <p class="btns"><button class="btn" id="save-prompt">수정본 저장</button></p></form>
    ${ovr ? post(env, "/admin/api/prompts", { op: "revert", name }, "기본 파일로 되돌리기", { cls: "btn sm danger", confirm: "수정본을 지우고 기본 파일을 쓸까요?" }) : ""}</section>
  ${ovr ? `<section class="card"><h2>기본 파일과 다른 점</h2>${diffHtml}</section>` : ""}
  <section class="card"><h2>이력</h2><table class="grid"><tr><th>시각</th><th>내용</th><th>해시</th><th>글자 수</th><th></th></tr>${histRows}</table></section>`;
  return adminLayout(env, url, "/admin/prompts", "프롬프트 고치기", body);
}

// ---------------------------------------------------------------- 자료 쌓기
export function dataPage(env, url, d) {
  const c = d.backfill;
  const total = Object.values(c).reduce((a, b) => a + b, 0);
  const body = `<section class="card"><h2>과거 자료 쌓기 (나라장터)</h2>
    <p>입찰공고·낙찰·계약·사전규격·발주계획을 달마다 나눠 PC 에이전트가 가져옵니다. 최근 달부터 쌓습니다.</p>
    <p>진행: 전체 ${num(total)} · 완료 ${num(c.done)} · 대기 ${num(c.queued)} · 실행 ${num(c.running)} · 실패 ${num(c.failed)}${d.eta ? ` · 남은 기간 약 ${esc(d.eta)}` : ""}</p>
    <form method="post" action="/admin/api/backfill" data-confirm="과거 자료 쌓기 작업을 넣을까요? 이미 넣은 달은 다시 넣지 않습니다.">${csrfField(env)}
      <label for="years">기간</label><select id="years" name="years" style="max-width:160px">${[1, 2, 3, 4, 5].map((y) => opt(y, d.years, `${y}년`)).join("")}</select>
      <p><button class="btn" id="backfill">데이터 쌓기 시작</button></p></form>
    ${d.histOk ? "" : '<div class="notice warnbox">HIST 바인딩이 없어 과거 공고·낙찰·계약은 저장되지 않습니다. bid-hist DB 를 만든 뒤 시작하세요.</div>'}</section>
  <section class="card"><h2>통계 다시 계산</h2><p>낙찰률·경쟁률 통계(stats_month)와 업체 요약(companies)을 다시 만듭니다. 대기 ${num(d.stats.queued)} · 실행 ${num(d.stats.running)}</p>
    <form method="post" action="/admin/api/stats">${csrfField(env)}<label for="stats-years">기간</label><select id="stats-years" name="years" style="max-width:160px">${[1, 2, 3, 4, 5].map((y) => opt(y, 1, `${y}년`)).join("")}</select>
      <p><button class="btn ghost" id="stats">통계 다시 계산</button></p></form></section>
  <section class="card"><h2>투찰업체 수집</h2><p>하루 상한은 <a href="/admin/settings#quota">설정</a>의 <span class="code">scsbid_OpengCompt</span> 입니다 (기본 500). 운영계정 승인 뒤 올리면 빠진 공고를 거꾸로 채웁니다.</p>
    <p>대기 ${num(d.bidders.queued)} · 실행 ${num(d.bidders.running)} · 완료 ${num(d.bidders.done)} · 실패 ${num(d.bidders.failed)}</p></section>`;
  return adminLayout(env, url, "/admin/data", "자료 쌓기", body);
}

// ---------------------------------------------------------------- 작업
const JOB_ST = { queued: ["", "대기"], running: ["ok", "실행"], done: ["ok", "완료"], failed: ["bad", "실패"], canceled: ["", "취소"] };
export function jobsPage(env, url, d) {
  const f = d.filter;
  const rows = d.rows.length ? d.rows.map((j) => { const [c, t] = JOB_ST[j.status] || ["", j.status]; return `<tr><td class="code">${esc(j.id.slice(0, 8))}</td><td class="code">${esc(j.type)}</td><td><span class="st ${c}">${esc(t)}</span></td>
    <td class="n">${esc(j.priority)}</td><td class="n">${esc(j.attempts)}/${esc(j.max_attempts)}</td><td class="code">${esc(String(j.payload).slice(0, 120))}</td>
    <td>${esc(String(j.progress || "").slice(0, 80))}${j.error ? `<br><span class="warn">${esc(String(j.error).slice(0, 160))}</span>` : ""}</td><td>${dt(j.run_after)}</td><td class="code">${esc(j.claimed_by || "")}</td>
    <td>${["queued", "running"].includes(j.status) ? post(env, "/admin/api/jobs", { op: "cancel", id: j.id }, "취소", { cls: "btn xs danger", confirm: "이 작업을 취소할까요?" }) : ""}
    ${["failed", "canceled"].includes(j.status) ? post(env, "/admin/api/jobs", { op: "retry", id: j.id }, "다시") : ""}
    ${j.status === "queued" ? `<form class="inline" method="post" action="/admin/api/jobs">${csrfField(env)}<input type="hidden" name="op" value="priority"><input type="hidden" name="id" value="${esc(j.id)}"><select name="priority" aria-label="우선순위">${[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((p) => opt(p, j.priority, String(p))).join("")}</select><button class="btn xs ghost">바꾸기</button></form>` : ""}</td></tr>`; }).join("")
    : `<tr><td colspan="10" class="muted">작업이 없습니다.</td></tr>`;
  const body = `<section class="card"><p>대기 ${num(d.counts.queued)} · 실행 ${num(d.counts.running)} · 완료 ${num(d.counts.done)} · 실패 ${num(d.counts.failed)} · 취소 ${num(d.counts.canceled)}</p>
    <form method="get" action="/admin/jobs" class="inline"><select name="status" aria-label="상태">${opt("", f.status, "모든 상태")}${STATUSES.map((s) => opt(s, f.status, JOB_ST[s][1])).join("")}</select>
      <select name="type" aria-label="종류">${opt("", f.type, "모든 종류")}${TYPES.map((t) => opt(t, f.type, t)).join("")}</select><button class="btn xs">보기</button></form></section>
  <section class="card"><div class="scroll"><table class="grid"><tr><th>id</th><th>종류</th><th>상태</th><th>우선</th><th>시도</th><th>내용</th><th>진행·오류</th><th>실행 예정</th><th>에이전트</th><th></th></tr>${rows}</table></div>
    <p class="muted">최근 100개까지 보입니다.</p></section>`;
  return adminLayout(env, url, "/admin/jobs", "작업", body);
}

// ---------------------------------------------------------------- 사용자
export function usersPage(env, url, d) {
  const rows = d.rows.length ? d.rows.map((u) => `<tr><td class="n">${esc(u.id)}</td><td>${esc(u.provider)}</td><td class="code">${esc(u.provider_id)}</td><td>${esc(u.nickname || "")}</td><td>${esc(u.email || "")}${u.email_ok ? "" : ""}</td>
    <td>${u.admin ? '<span class="st ok">관리자</span>' : ""}${u.status === "blocked" ? '<span class="st bad">차단</span>' : ""}</td><td>${dt(u.created_at)}</td><td>${dt(u.last_login_at)}</td>
    <td>${post(env, "/admin/api/users", { op: "beta", id: u.id, on: u.ai_beta ? "0" : "1" }, u.ai_beta ? "AI 베타 끄기" : "AI 베타 켜기", { cls: u.ai_beta ? "btn xs" : "btn xs ghost" })}
    ${u.admin ? "" : post(env, "/admin/api/users", { op: "block", id: u.id, on: u.status === "blocked" ? "0" : "1" }, u.status === "blocked" ? "차단 풀기" : "차단", { cls: "btn xs danger", confirm: u.status === "blocked" ? "차단을 풀까요?" : "이 사용자를 차단할까요? 로그인이 바로 끊깁니다." })}</td></tr>`).join("")
    : `<tr><td colspan="9" class="muted">가입한 사용자가 없습니다.</td></tr>`;
  const body = `<section class="card"><p class="muted">관리자는 비밀값 ADMIN_KAKAO_IDS / ADMIN_GOOGLE_SUBS 로만 정합니다. 최근 가입 200명까지 보입니다.</p>
    <div class="scroll"><table class="grid"><tr><th>번호</th><th>수단</th><th>회원번호</th><th>이름</th><th>이메일</th><th>권한</th><th>가입</th><th>마지막 로그인</th><th></th></tr>${rows}</table></div></section>`;
  return adminLayout(env, url, "/admin/users", "사용자", body);
}

// ---------------------------------------------------------------- 제안서
const PROP_ST = { requested: ["warn", "승인 대기"], approved: ["", "승인됨"], running: ["ok", "작성 중"], preview_ready: ["ok", "미리보기"], drafting: ["ok", "본문 작성"], done: ["ok", "완료"], failed: ["bad", "실패"], rejected: ["bad", "거절"], canceled: ["", "취소"] };
export function proposalsPage(env, url, d) {
  const rows = d.rows.length ? d.rows.map((p) => { const [c, t] = PROP_ST[p.status] || ["", p.status]; return `<tr><td class="code">${esc(p.id.slice(0, 8))}</td><td>${esc(p.nickname || p.user_id)}</td><td><a href="/bid/${esc(encodeURIComponent(p.bid_id))}">${esc(p.bid_name || p.bid_id)}</a></td>
    <td><span class="st ${c}">${esc(t)}</span> <span class="muted">${esc(p.stage || "")}</span>${p.error ? `<br><span class="warn">${esc(String(p.error).slice(0, 120))}</span>` : ""}</td><td class="code">${esc(p.engine || "-")}</td><td class="n">$${esc(Number(p.cost_usd || 0).toFixed(2))}</td><td>${dt(p.created_at)}</td>
    <td>${p.status === "requested" ? post(env, "/admin/api/proposals", { op: "approve", id: p.id }, "승인", { cls: "btn xs" }) + post(env, "/admin/api/proposals", { op: "reject", id: p.id }, "거절", { cls: "btn xs danger", confirm: "이 요청을 거절할까요?" }) : ""}</td></tr>`; }).join("")
    : `<tr><td colspan="8" class="muted">제안서 요청이 없습니다.</td></tr>`;
  const body = `<section class="card"><p>이번 달 AI 비용 $${esc(d.spent.toFixed(2))} / 예산 $${esc(String(d.budget))}</p>
    <div class="scroll"><table class="grid"><tr><th>id</th><th>사용자</th><th>공고</th><th>상태</th><th>쓴 엔진</th><th>비용</th><th>요청</th><th></th></tr>${rows}</table></div></section>`;
  return adminLayout(env, url, "/admin/proposals", "제안서", body);
}

// ---------------------------------------------------------------- 공개 제외 (업체 페이지)
export function optoutPage(env, url, d) {
  const rows = d.rows.length ? d.rows.map((r) => `<tr><td class="code">${esc(r.bizno)}</td><td>${esc(r.note || "")}</td><td>${dt(r.created_at)}</td><td>${post(env, "/admin/api/optout", { op: "delete", bizno: r.bizno }, "지우기", { cls: "btn xs danger", confirm: "공개 제외를 풀까요?" })}</td></tr>`).join("")
    : `<tr><td colspan="4" class="muted">공개 제외한 업체가 없습니다.</td></tr>`;
  const body = `<section class="card"><p>여기 있는 사업자번호는 업체 페이지·검색·관심 업체 알림에서 보이지 않습니다.</p>
    <form method="post" action="/admin/api/optout">${csrfField(env)}<input type="hidden" name="op" value="add">
      <div class="two"><div><label for="bizno">사업자등록번호 (숫자 10자리)</label><input id="bizno" name="bizno" inputmode="numeric" maxlength="12"></div>
      <div><label for="note">메모</label><input id="note" name="note" maxlength="200"></div></div><p><button class="btn" id="optout-add">추가</button></p></form></section>
  <section class="card"><table class="grid"><tr><th>사업자번호</th><th>메모</th><th>추가</th><th></th></tr>${rows}</table></section>`;
  return adminLayout(env, url, "/admin/optout", "공개 제외", body);
}
