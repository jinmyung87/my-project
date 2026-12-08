// [WS2] 로그인·로그아웃·계정 경로. 카카오와 구글을 같은 세션 체계로 쓴다.
//   GET  /login                         로그인 수단 고르기 (?next=)
//   GET  /login/kakao|google            ?next=/경로&reauth=1  → 상태 쿠키(__Host-ks, 5분) + 제공자 인가 화면으로 302
//   GET  /auth/kakao|google/callback    상태 확인(쿠키는 결과와 상관없이 지움) → 코드 교환 → 사용자 저장 → 새 세션 → 303 next
//   POST /logout                        세션 삭제 → 303 /
//   GET  /account                       계정 정보(로그인 수단, 회원번호, 이메일), 알림 연결, 로그아웃, 탈퇴
//   POST /account/link-subs             확인된 이메일과 같은 주소의 이메일 알림(subs)을 이 계정에 연결
//   POST /account/withdraw              탈퇴 (confirm=탈퇴). 계정·세션·회사 정보·관심 목록·제안서와 파일 삭제, 알림 연결 해제
// 다른 워크스트림용: requireUser(env, c, { admin }) → null(통과) | Response(로그인으로 보내기·401·404)
import { html, json, SEC, PRIVATE, limited, isAdmin, mockAllowed, csrfField, parseCookies } from "./http.js";
import { esc, kstNowStr } from "./util.js";
import { layout } from "./layout.js";
import { messagePage } from "./pages.js";
import { logEvent } from "./monitor.js";
import { files } from "./platform.js";
import * as session from "./session.js";
import * as kakao from "./kakao.js";
import * as google from "./google.js";

const PROVIDERS = { kakao, google };
export const PROVIDER_LABEL = { kakao: "카카오", google: "구글" };
export const ID_LABEL = { kakao: "카카오 회원번호", google: "구글 계정 번호(sub)" };
const MOCK_VAR = { kakao: "KAKAO_MOCK", google: "GOOGLE_MOCK" };

const siteOrigin = (env, url) => { try { return new URL(env.SITE_URL).origin; } catch { return url.origin; } };
const isMock = (env, url, provider) => mockAllowed(env, url, MOCK_VAR[provider]);
/** 이 요청에서 쓸 수 있는 로그인 수단 */
export const providersFor = (env, url) => Object.keys(PROVIDERS).filter((p) => isMock(env, url, p) || PROVIDERS[p].configured(env));
export const loginUrl = (provider, next = "", reauth = false) => `/login/${provider}?${new URLSearchParams({ ...(next ? { next } : {}), ...(reauth ? { reauth: "1" } : {}) })}`;

/**
 * 로그인 확인. 통과면 null, 아니면 보낼 Response.
 * 페이지는 /login?next=<지금 주소> 로 303, /api/* 는 401 JSON. admin:true 인데 관리자가 아니면 404.
 */
export function requireUser(env, c, { admin = false } = {}) {
  const u = env.USER;
  const api = c.p.startsWith("/api/") || c.p.startsWith("/admin/api/");
  if (!u) {
    if (admin) return notFound(env, c);
    if (api) return json({ error: "로그인이 필요합니다.", login: `/login?next=${encodeURIComponent(c.p)}` }, 401);
    return new Response(null, { status: 303, headers: { location: `/login?next=${encodeURIComponent(c.p + c.url.search)}`, ...SEC, ...PRIVATE } });
  }
  if (admin && !u.isAdmin) return notFound(env, c);
  return null;
}
export function notFound(env, c) {
  if (c.p.startsWith("/api/") || c.p.startsWith("/admin/api/")) return json({ error: "없는 주소입니다." }, 404);
  return html(messagePage(env, "페이지를 찾을 수 없습니다", '<p>주소가 바뀌었거나 삭제된 페이지입니다. <a href="/">공고 검색으로</a></p>'), 404);
}

const msg = (env, title, body, status = 200, headers = {}) => html(messagePage(env, title, body), status, { ...PRIVATE, ...headers });
const redirect = (loc, status = 303, cookies = []) => {
  const h = new Headers({ location: loc, ...SEC, ...PRIVATE });
  for (const c of cookies) h.append("set-cookie", c);
  return new Response(null, { status, headers: h });
};

// [WS4 디자인] 로그인: 시안 A '서류와 관인'의 출입 신청서. 왼쪽은 로그인하면 열리는 것, 오른쪽은 로그인 수단.
const LOGIN_CSS = `
.login{display:grid;grid-template-columns:minmax(0,6fr) minmax(0,5fr);margin:clamp(24px,5vw,56px) auto 0;max-width:980px;background:var(--paper);border:1px solid var(--rule-2);box-shadow:0 24px 48px -32px rgba(23,32,51,.45);position:relative}
.login::before{content:"";position:absolute;inset:10px;border:3px double var(--ink);pointer-events:none}
.login .lg-l{padding:clamp(28px,5vw,56px);border-right:1px solid var(--rule)}
.login .lg-r{padding:clamp(28px,5vw,56px);display:flex;flex-direction:column;justify-content:center;background:var(--desk);position:relative}
.login .lg-no{font-size:13px;color:var(--ink-3);margin:0 0 18px;font-variant-numeric:tabular-nums}
.login h1{font-size:clamp(26px,3.4vw,36px);line-height:1.25;margin:0 0 12px;letter-spacing:-.02em}
.login .lg-lead{color:var(--ink-2);margin:0 0 24px;max-width:28em}
.login ul.lg-get{list-style:none;padding:0;margin:0;border-top:2px solid var(--ink)}
.login ul.lg-get li{display:grid;grid-template-columns:110px minmax(0,1fr);gap:12px;padding:12px 0;border-bottom:1px solid var(--rule);font-size:15px}
.login ul.lg-get b{font-family:var(--serif);font-size:15px}
.login ul.lg-get span{color:var(--ink-2)}
.login .lg-r h2{font-size:18px;margin:0 0 14px}
.login .btn{width:100%;margin:0 0 10px;min-height:54px;justify-content:center;font-size:17px;gap:10px}
.btn.kakao{background:#FEE500;border-color:#FEE500;color:#191919}.btn.kakao:hover{background:#f5dc00;border-color:#f5dc00;color:#191919}
.btn.google{background:var(--paper);color:#1f1f1f;border-color:#747775}.btn.google:hover{background:#f2f2f2;color:#1f1f1f}
.btn .lg-ico{width:20px;height:20px;flex:none}
.login .lg-fine{font-size:13px;color:var(--ink-3);margin:14px 0 0;line-height:1.6}
.login .lg-seal{position:absolute;right:clamp(16px,3vw,32px);top:clamp(16px,3vw,28px);--s:58px}
.login .lg-none{padding:14px;border:1px dashed var(--rule-2);color:var(--ink-2);background:var(--paper)}
@media(max-width:820px){.login{grid-template-columns:minmax(0,1fr)}.login .lg-l{border-right:0;border-bottom:1px solid var(--rule)}.login .lg-r{order:-1}}
.acct table.kv td code{font-size:15px}
`;
const KAKAO_ICO = `<svg class="lg-ico" viewBox="0 0 24 24" aria-hidden="true"><path fill="#191919" d="M12 3.5c-5.25 0-9.5 3.33-9.5 7.44 0 2.62 1.74 4.93 4.37 6.25l-.9 3.3c-.08.3.26.54.52.37l3.94-2.6c.51.07 1.04.11 1.57.11 5.25 0 9.5-3.33 9.5-7.43S17.25 3.5 12 3.5z"/></svg>`;
const GOOGLE_ICO = `<svg class="lg-ico" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>`;

function loginPage(env, url, next, reauth) {
  const list = providersFor(env, url);
  const q = (p) => esc(loginUrl(p, next, reauth));
  const day = kstNowStr().slice(0, 10).replace(/-/g, ". ");
  const body = `<section class="login" aria-labelledby="lg-h">
    <div class="lg-l">
      <p class="lg-no">입찰알리미 회원 · ${esc(day)}</p>
      <h1 id="lg-h">${reauth ? "한 번 더 로그인해 주세요" : "로그인하면 공고가 우리 회사 기준으로 보입니다"}</h1>
      <p class="lg-lead">${reauth ? "키·설정을 바꾸려면 다시 로그인해야 합니다. 10분 동안 유지됩니다." : "이메일 알림만 쓰려면 로그인하지 않아도 됩니다."}</p>
      ${reauth ? "" : `<ul class="lg-get">
        <li><b>참가 자격</b><span>소재지·면허를 넣으면 공고마다 참가 가능 여부를 표시합니다.</span></li>
        <li><b>사전규격</b><span>공고 전에 나오는 사전규격·발주계획을 아침 메일에 모읍니다.</span></li>
        <li><b>경쟁사</b><span>관심 업체의 낙찰 소식과 계약 만료 예정을 봅니다.</span></li>
        <li><b>AI 제안서</b><span>제안요청서로 기술제안서 초안을 만듭니다 (베타).</span></li>
      </ul>`}
    </div>
    <div class="lg-r">
      <span class="seal far lg-seal" aria-hidden="true"><span class="seal-n">회원</span></span>
      <h2>로그인 수단</h2>
      ${list.includes("kakao") ? `<a class="btn kakao" href="${q("kakao")}" rel="nofollow" id="login-kakao">${KAKAO_ICO}카카오 로그인</a>` : ""}
      ${list.includes("google") ? `<a class="btn google" href="${q("google")}" rel="nofollow" id="login-google">${GOOGLE_ICO}Google 계정으로 로그인</a>` : ""}
      ${list.length ? "" : '<p class="lg-none">로그인 준비 중입니다. 잠시 후 다시 시도해 주세요.</p>'}
      <p class="lg-fine">회원번호, 이름(닉네임), 확인된 이메일만 받습니다. 로그인하면 <a href="/terms#privacy">개인정보처리방침</a>에 동의한 것으로 봅니다.</p>
    </div></section>`;
  return layout(env, { title: "로그인 | 입찰알리미", body, noindex: true, ads: false, extraCss: LOGIN_CSS });
}

// ---------------------------------------------------------------- 로그인 시작
async function start(req, env, c, provider) {
  if (!providersFor(env, c.url).includes(provider)) return notFound(env, c);
  if (!session.sessionsEnabled(env)) return msg(env, "로그인 준비 중입니다", "<p>운영자가 로그인 설정을 마치는 중입니다. 잠시 후 다시 시도해 주세요.</p>", 503);
  if (await limited(env, req, "login", 30, 10)) return msg(env, "요청이 너무 많습니다", "<p>10분 뒤 다시 시도해 주세요.</p>", 429);
  const sp = c.url.searchParams;
  const reauth = sp.get("reauth") === "1";
  const st = await session.makeState(env, provider, { next: sp.get("next") || session.DEFAULT_NEXT, reauth });
  const mock = isMock(env, c.url, provider);
  const loc = PROVIDERS[provider].authorizeUrl(env, {
    state: st.state, nonce: st.nonce, reauth, redirectUri: `${mock ? c.url.origin : siteOrigin(env, c.url)}/auth/${provider}/callback`, mockOrigin: mock ? c.url.origin : "",
  });
  return redirect(loc, 302, [st.setCookie]);
}

// ---------------------------------------------------------------- 콜백
async function callback(req, env, c, provider) {
  if (!providersFor(env, c.url).includes(provider)) return notFound(env, c);
  const clear = session.clearStateCookie();
  const fail = (title, body, status) => msg(env, title, body, status, { "set-cookie": clear });
  if (await limited(env, req, "login", 30, 10)) return fail("요청이 너무 많습니다", "<p>10분 뒤 다시 시도해 주세요.</p>", 429);
  const sp = c.url.searchParams;
  const again = `<p><a class="btn" href="/login">다시 로그인</a></p>`;
  if (sp.get("error")) return fail("로그인하지 않았습니다", `<p>로그인을 취소했거나 동의하지 않았습니다.</p>${again}`, 400);
  const st = await session.readState(env, req, provider, sp.get("state"));
  if (!st.ok) return fail("로그인 요청이 올바르지 않습니다", `<p>로그인 요청이 만료되었거나 다른 창에서 시작되었습니다. 처음부터 다시 해 주세요.</p>${again}`, 400);
  const code = sp.get("code");
  if (!code || code.length > 4096) return fail("로그인 요청이 올바르지 않습니다", again, 400);
  const mock = isMock(env, c.url, provider);
  let prof;
  try {
    prof = await PROVIDERS[provider].exchange(env, code, `${mock ? c.url.origin : siteOrigin(env, c.url)}/auth/${provider}/callback`, st.nonce, { mock, reauth: st.reauth });
  } catch (e) {
    await logEvent(env, "warn", "auth", `${provider}: ${String(e?.message || e).slice(0, 200)}`);
    return fail("로그인하지 못했습니다", `<p>${esc(PROVIDER_LABEL[provider])}에서 정보를 받지 못했습니다. 잠시 후 다시 시도해 주세요.</p>${again}`, 502);
  }
  const now = new Date().toISOString();
  // 다시 로그인 인정: 카카오는 prompt=login 으로 로그인 화면을 강제한다. 구글은 prompt=login 이 없어서 id_token 의 auth_time 이 5분 안일 때만 (google.validateIdClaims).
  const reauthOk = st.reauth && (provider === "google" ? prof.reauth_ok === true : true);
  const admin = isAdmin(env, { provider, provider_id: prof.provider_id, status: "active" });
  const row = await env.DB.prepare(`INSERT INTO users (provider, provider_id, nickname, email, email_ok, role, created_at, last_login_at, reauth_at)
      VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7, CASE WHEN ?8 = 1 THEN ?7 END)
    ON CONFLICT(provider, provider_id) DO UPDATE SET
      nickname = CASE WHEN ?3 <> '' THEN ?3 ELSE users.nickname END,
      email = CASE WHEN ?5 = 1 THEN ?4 ELSE users.email END, email_ok = CASE WHEN ?5 = 1 THEN 1 ELSE users.email_ok END,
      role = ?6, last_login_at = ?7, reauth_at = CASE WHEN ?8 = 1 THEN ?7 ELSE users.reauth_at END
    RETURNING id, status`).bind(provider, prof.provider_id, prof.nickname, prof.email, prof.email_ok, admin ? "admin" : "user", now, reauthOk ? 1 : 0).first();
  if (!row) return fail("로그인하지 못했습니다", again, 500);
  if (row.status === "blocked") return fail("이용이 제한된 계정입니다", "<p>운영자에게 문의해 주세요.</p>", 403);
  const s = await session.create(env, row.id, { admin, oldRaw: parseCookies(req)[session.COOKIE] });
  if (st.reauth && !reauthOk) {
    await logEvent(env, "warn", "auth", `${provider}: reauth not confirmed (auth_time missing or old)`);
    const r = html(messagePage(env, "다시 로그인을 확인하지 못했습니다", `<p>로그인은 되었지만, 방금 비밀번호로 다시 로그인했다는 기록(auth_time)을 ${esc(PROVIDER_LABEL[provider])}에서 받지 못했습니다. 키·설정은 아직 저장할 수 없습니다.</p>
      <p>${esc(PROVIDER_LABEL[provider])} 계정에서 로그아웃한 뒤 다시 시도해 주세요. 그래도 안 되면 Google Cloud 콘솔의 OAuth 설정에서 auth_time 클레임을 켜야 합니다.</p>
      <p><a class="btn" href="${esc(st.next)}">돌아가기</a></p>`), 200, PRIVATE);
    r.headers.append("set-cookie", clear); r.headers.append("set-cookie", s.setCookie);
    return r;
  }
  return redirect(st.next, 303, [clear, s.setCookie]);
}

// ---------------------------------------------------------------- 계정 페이지
async function accountPage(env, c) {
  const u = env.USER;
  const [linked, unlinked] = await Promise.all([
    env.DB.prepare("SELECT id, email, keywords, confirmed, paid_until FROM subs WHERE user_id=? ORDER BY created_at DESC LIMIT 20").bind(u.id).all().then((r) => r.results).catch(() => []),
    u.email_ok && u.email
      ? env.DB.prepare("SELECT COUNT(*) AS n FROM subs WHERE email=? AND user_id IS NULL").bind(u.email).first().then((r) => r?.n || 0).catch(() => 0) : 0,
  ]);
  const ok = c.url.searchParams.get("ok");
  const notice = ok === "linked" ? `<div class="notice ok" role="status">이메일 알림을 이 계정에 연결했습니다.</div>`
    : ok === "nolink" ? `<div class="notice" role="status">연결할 이메일 알림이 없습니다.</div>` : "";
  const subsHtml = linked.length
    ? `<ul>${linked.map((s) => `<li><a href="/manage/${esc(s.id)}">${esc(String(s.keywords).slice(0, 60))}</a> <span class="muted">${esc(s.email)}${s.paid_until ? ` · ${esc(kstNowStr(new Date(s.paid_until)).slice(0, 10))}까지` : ""}</span></li>`).join("")}</ul>`
    : `<p class="muted">연결된 이메일 알림이 없습니다.</p>`;
  const linkForm = unlinked > 0
    ? `<form method="post" action="/account/link-subs">${csrfField(env)}<p>${esc(u.email)} 주소로 신청한 이메일 알림 ${unlinked}건이 있습니다.</p><button class="btn sm" id="link-subs">이 계정에 연결</button></form>`
    : !u.email_ok ? `<p class="muted">로그인 수단에서 확인된 이메일이 없어 이메일 알림을 연결할 수 없습니다.</p>` : "";
  const adminHint = u.isAdmin ? `<p class="ok">관리자 계정입니다. <a href="/admin">관리 페이지</a></p>`
    : `<p class="muted">운영자라면 위 번호를 ${u.provider === "kakao" ? "ADMIN_KAKAO_IDS" : "ADMIN_GOOGLE_SUBS"} 비밀값에 넣으면 관리 페이지가 열립니다.</p>`;
  const body = `<section class="card acct"><h1>계정</h1>${notice}
    <table class="kv"><tr><th>로그인 수단</th><td>${esc(PROVIDER_LABEL[u.provider] || u.provider)}</td></tr>
    <tr><th>${esc(ID_LABEL[u.provider] || "회원번호")}</th><td><code id="provider-id">${esc(u.provider_id)}</code></td></tr>
    <tr><th>이름</th><td>${esc(u.nickname || "-")}</td></tr>
    <tr><th>이메일</th><td>${u.email_ok && u.email ? `${esc(u.email)} <span class="muted">(확인됨)</span>` : '<span class="muted">없음</span>'}</td></tr>
    <tr><th>가입일</th><td>${esc(kstNowStr(new Date(u.created_at)).slice(0, 10))}</td></tr></table>
    ${adminHint}
    <div class="btns"><a class="btn ghost sm" href="/me">내 정보</a><form method="post" action="/logout">${csrfField(env)}<button class="btn sm" id="logout">로그아웃</button></form></div></section>
  <section class="card"><h2>이메일 알림</h2>${subsHtml}${linkForm}</section>
  <section class="card"><h2>탈퇴</h2>
    <p>계정, 회사 정보, 관심 목록, AI 제안서와 그 파일을 지웁니다. 이메일 알림은 지우지 않고 연결만 끊습니다. 되돌릴 수 없습니다.</p>
    <form method="post" action="/account/withdraw">${csrfField(env)}
      <label for="confirm">확인을 위해 <b>탈퇴</b>라고 입력해 주세요</label><input id="confirm" name="confirm" autocomplete="off" style="max-width:240px">
      <p><button class="btn danger" id="withdraw">탈퇴하기</button></p></form></section>`;
  return html(layout(env, { title: "계정 | 입찰알리미", body, noindex: true, ads: false, extraCss: LOGIN_CSS }), 200, PRIVATE);
}

async function formOf(req) {
  try { return Object.fromEntries((await req.formData()).entries()); } catch { return {}; }
}

async function withdraw(req, env, c) {
  const u = env.USER;
  const f = await formOf(req);
  if (String(f.confirm || "").trim() !== "탈퇴") return msg(env, "탈퇴하지 않았습니다", '<p>확인 칸에 "탈퇴"라고 입력해야 합니다. <a href="/account">계정으로</a></p>', 400);
  // 먼저 이 사용자의 제안서를 맡은 작업(대기·실행 중)을 취소한다. 돌던 에이전트는 다음 하트비트에서 멈추고, 파일 PUT 도 막힌다
  try {
    await env.DB.prepare(`UPDATE jobs SET status='canceled', finished_at=?2, error='회원 탈퇴로 취소' WHERE status IN ('queued','running')
      AND json_extract(payload, '$.proposal_id') IN (SELECT id FROM proposals WHERE user_id=?1)`).bind(u.id, new Date().toISOString()).run();
  } catch {}
  const props = await env.DB.prepare("SELECT id FROM proposals WHERE user_id=?").bind(u.id).all().then((r) => r.results).catch(() => []);
  const r2 = files(env);
  if (r2) for (const p of props) for (const prefix of [`prop/${p.id}/`, `upl/${p.id}/`]) {
    try { const l = await r2.list({ prefix }); const keys = l.objects.map((o) => o.key); if (keys.length) await r2.delete(keys); } catch {}
  }
  const stmts = [
    "DELETE FROM company_profiles WHERE user_id=?1", "DELETE FROM watches WHERE user_id=?1", "DELETE FROM proposals WHERE user_id=?1",
    "UPDATE subs SET user_id=NULL WHERE user_id=?1", "DELETE FROM sessions WHERE user_id=?1", "DELETE FROM users WHERE id=?1",
  ].map((s) => env.DB.prepare(s).bind(u.id));
  await env.DB.batch(stmts);
  // [WS4] 조달청 자동 채우기에서 얻은 제재 정보 (표가 없는 DB 에서도 탈퇴가 막히지 않게 따로)
  try { await env.DB.prepare("DELETE FROM profile_extra WHERE user_id=?").bind(u.id).run(); } catch {}
  let note = "";
  if (u.provider === "kakao") {
    const r = await kakao.unlink(env, u.provider_id, { mock: isMock(env, c.url, "kakao") });
    if (r !== "done") note = "<p class=\"muted\">카카오 계정의 연결은 카카오톡 설정 &gt; 카카오계정 &gt; 연결된 서비스 관리에서 끊을 수 있습니다.</p>";
  } else note = "<p class=\"muted\">구글 계정의 연결은 Google 계정 &gt; 보안 &gt; 서드파티 앱 및 서비스에서 끊을 수 있습니다.</p>";
  await logEvent(env, "info", "auth", `withdraw ${u.provider}`);
  return msg(env, "탈퇴했습니다", `<p>계정과 관련 정보를 지웠습니다.</p>${note}<p><a href="/">처음으로</a></p>`, 200, { "set-cookie": session.clearCookie() });
}

async function linkSubs(req, env) {
  const u = env.USER;
  if (!u.email_ok || !u.email) return redirect("/account?ok=nolink");
  const r = await env.DB.prepare("UPDATE subs SET user_id=? WHERE email=? AND user_id IS NULL").bind(u.id, u.email).run();
  return redirect(`/account?ok=${r.meta?.changes ? "linked" : "nolink"}`);
}

// ---------------------------------------------------------------- 처리기
export async function handle(req, env, c) {
  const { p, m } = c;
  if (m === "GET") {
    if (p === "/login") {
      // 로그인 키를 아직 넣지 않았으면 404 대신 안내를 보여 준다 (로그인이 필요한 화면이 이리로 보낸다)
      if (!providersFor(env, c.url).length) return msg(env, "로그인 준비 중", `<p>카카오·구글 로그인을 준비하고 있습니다. 곧 열립니다.</p><p>공고 검색과 아침 메일 알림 신청은 로그인 없이 쓸 수 있습니다.</p><p><a class="btn" href="/">공고 보러 가기</a> <a href="/alerts">메일 알림 신청</a></p>`, 200, PRIVATE);
      const next = session.safeNext(c.url.searchParams.get("next") || "", env);
      return html(loginPage(env, c.url, next, c.url.searchParams.get("reauth") === "1"), 200, PRIVATE);
    }
    if (p === "/login/kakao") return start(req, env, c, "kakao");
    if (p === "/login/google") return start(req, env, c, "google");
    if (p === "/auth/kakao/callback") return callback(req, env, c, "kakao");
    if (p === "/auth/google/callback") return callback(req, env, c, "google");
    if (p === "/account") return requireUser(env, c) || accountPage(env, c);
    if (p === "/logout") return redirect(env.USER ? "/account" : "/");
  }
  if (m === "POST") {
    if (p === "/logout") {
      await session.destroy(env, req);
      return redirect("/", 303, [session.clearCookie()]);
    }
    if (p === "/account/withdraw") return requireUser(env, c) || withdraw(req, env, c);
    if (p === "/account/link-subs") return requireUser(env, c) || linkSubs(req, env);
  }
  return null;
}
