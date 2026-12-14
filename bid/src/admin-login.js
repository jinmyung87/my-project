// 관리자 아이디·비밀번호 로그인 (/admin/login). 카카오·구글 키가 없어도 운영자가 관리 페이지에 들어올 수 있게 한다.
//
//   처음: 아이디 admin / 비밀번호 1234 로 들어온다. 비밀번호를 새로 정하기 전에는 모든 관리 화면이 "비밀번호 정하기" 팝업만 보이고,
//         저장·작업 요청은 비밀번호 바꾸기 말고 모두 막힌다 (admin.js). 새 비밀번호를 정하면 1234 는 더 이상 통하지 않는다.
//   그 뒤: admin / 정한 비밀번호 → users(provider='local', provider_id='owner') 로 관리자 세션 12시간. 로그인할 때마다 재인증 시각도 새로 찍는다.
//   잊었을 때: npm run admin:reset (운영 DB 에서 비밀번호를 지움) → 다시 admin / 1234 로 들어와 새로 정한다.
//
// 저장: settings.admin_pw = "pbkdf2-sha256$<반복>$<salt hex>$<hash hex>". 관리 설정 화면(SETTINGS 목록)에 없어서 화면으로는 읽거나 바꿀 수 없다.
import { html, SEC, PRIVATE, limited, csrfField, parseCookies } from "./http.js";
import { layout } from "./layout.js";
import { esc } from "./util.js";
import { hex, randomHex, safeEqualHash } from "./crypto.js";
import * as session from "./session.js";
import { audit, auditAndNotify } from "./notify-admin.js";
import { logEvent } from "./monitor.js";

export const PW_ITER = 100000;     // Workers 의 PBKDF2 최대 반복 수
export const PW_MIN = 8;
export const ADMIN_ID = "admin";
export const FIRST_PW = "1234";    // 비밀번호를 정하기 전 처음 한 번만
export const OWNER = { provider: "local", provider_id: "owner" };
const enc = new TextEncoder();

export async function hashPassword(pw, salt = randomHex(16), iter = PW_ITER) {
  const key = await crypto.subtle.importKey("raw", enc.encode(String(pw)), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: enc.encode(salt), iterations: iter }, key, 256);
  return `pbkdf2-sha256$${iter}$${salt}$${hex(bits)}`;
}
export async function verifyPassword(pw, stored) {
  const [alg, iter, salt, h] = String(stored || "").split("$");
  if (alg !== "pbkdf2-sha256" || !salt || !h || !(Number(iter) >= 1000 && Number(iter) <= PW_ITER)) return false;
  return safeEqualHash(await hashPassword(pw, salt, Number(iter)), stored);
}
export function pwProblem(pw, pw2) {
  if (typeof pw !== "string" || pw.length < PW_MIN) return `비밀번호는 ${PW_MIN}자 이상으로 정해 주세요.`;
  if (pw.length > 200) return "비밀번호가 너무 깁니다.";
  if (pw !== pw2) return "두 번 넣은 비밀번호가 다릅니다.";
  if (pw === FIRST_PW || new Set(pw).size < 4) return "너무 쉬운 비밀번호입니다. 다른 비밀번호로 정해 주세요.";
  return "";
}

const getS = async (env, k) => (await env.DB.prepare("SELECT v FROM settings WHERE k=?").bind(k).first())?.v || "";
const putS = (env, k, v) => env.DB.prepare("INSERT INTO settings (k, v, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT(k) DO UPDATE SET v=?2, updated_at=?3").bind(k, v, new Date().toISOString()).run();
/** 비밀번호를 이미 정했는지 (안 정했으면 admin/1234 + 첫 접속 팝업) */
export const hasAdminPassword = async (env) => !!(await getS(env, "admin_pw").catch(() => ""));

const nextOf = (env, v) => { const n = session.safeNext(String(v || ""), env, "/admin"); return n.startsWith("/admin") ? n : "/admin"; };
const redirect = (loc, cookies = []) => { const h = new Headers({ location: loc, ...SEC, ...PRIVATE }); for (const c of cookies) h.append("set-cookie", c); return new Response(null, { status: 303, headers: h }); };

const CSS = `.al{max-width:420px;margin:40px auto}.al h1{font-size:26px;margin:0 0 6px}.al .lead{color:var(--ink-2);margin:0 0 18px}
.al form{display:grid;gap:6px}.al label{font-weight:600;margin-top:8px}.al input{font:inherit;padding:10px 12px;border:1px solid var(--rule-2,#c9c2b2);border-radius:var(--r-ctl,6px)}
.al button{margin-top:14px}.al .err{color:#a1261b;background:#fff1ef;border:1px solid #f2c2bb;padding:10px 12px;border-radius:6px}.al .hint{color:var(--ink-2);font-size:14px}`;

function page(env, { reauth, next, err = "" }) {
  const errHtml = err ? `<p class="err" role="alert">${esc(err)}</p>` : "";
  const body = `<div class="al"><h1>${reauth ? "비밀번호를 한 번 더 넣어 주세요" : "관리자 로그인"}</h1><p class="lead">${reauth ? "키·결제 설정을 저장하려면 다시 확인합니다. 10분 동안 유지됩니다." : "운영자 아이디와 비밀번호로 들어갑니다."}</p>${errHtml}
    <form method="post" action="/admin/login">${csrfField(env)}<input type="hidden" name="op" value="login"><input type="hidden" name="next" value="${esc(next)}">
      <label for="al-id">아이디</label><input id="al-id" name="id" autocomplete="username" required autocapitalize="off" spellcheck="false" value="${reauth ? ADMIN_ID : ""}">
      <label for="al-pw">비밀번호</label><input id="al-pw" name="pw" type="password" autocomplete="current-password" required${reauth ? " autofocus" : ""}>
      <button class="btn big" id="al-go">로그인</button></form>
    <p class="hint">비밀번호를 잊으면 운영 담당에게 초기화를 부탁합니다 (초기화하면 처음 비밀번호로 돌아갑니다).</p></div>`;
  return layout(env, { title: "관리자 로그인 | 입찰알리미", body, noindex: true, ads: false, extraCss: CSS });
}
const show = (env, o, status = 200) => html(page(env, o), status, PRIVATE);

async function signIn(env, req) {
  const now = new Date().toISOString();
  const row = await env.DB.prepare(`INSERT INTO users (provider, provider_id, nickname, email, email_ok, role, created_at, last_login_at, reauth_at)
      VALUES (?1, ?2, '운영자', '', 0, 'admin', ?3, ?3, ?3)
      ON CONFLICT(provider, provider_id) DO UPDATE SET role='admin', status='active', last_login_at=?3, reauth_at=?3 RETURNING id`)
    .bind(OWNER.provider, OWNER.provider_id, now).first();
  const s = await session.create(env, row.id, { admin: true, oldRaw: parseCookies(req)[session.COOKIE] });
  return { id: row.id, cookie: s.setCookie };
}

export async function handle(req, env, c) {
  if (c.p !== "/admin/login") return null;
  if (!session.sessionsEnabled(env)) return show(env, { next: "/admin", err: "SESSION_SECRET 이 없어 로그인할 수 없습니다." }, 503);
  if (c.m === "GET") {
    const reauth = c.url.searchParams.get("reauth") === "1";
    const next = nextOf(env, c.url.searchParams.get("next"));
    if (env.USER?.isAdmin && !reauth) return redirect(next);
    return show(env, { reauth, next });
  }
  if (c.m !== "POST") return null;
  const f = new URLSearchParams(await req.text());
  const next = nextOf(env, f.get("next"));
  const reauth = !!env.USER;
  if (await limited(env, req, "adminlogin", 8, 15)) return show(env, { reauth, next, err: "시도가 너무 많습니다. 15분 뒤 다시 해 주세요." }, 429);
  const id = String(f.get("id") || "").trim().toLowerCase(), pw = String(f.get("pw") || "");
  const stored = await getS(env, "admin_pw");
  const ok = id === ADMIN_ID && (stored ? await verifyPassword(pw, stored) : await safeEqualHash(pw, FIRST_PW));
  if (!ok) {
    await logEvent(env, "warn", "admin", "관리자 로그인 실패");
    return show(env, { reauth, next, err: "아이디나 비밀번호가 맞지 않습니다." }, 401);
  }
  const s = await signIn(env, req);
  await audit(env, req, s.id, "admin_login", stored ? "password" : "first");
  return redirect(stored ? next : "/admin", [s.cookie]);
}

/** 비밀번호 정하기·바꾸기 (admin.js 가 부른다). 처음(아직 안 정함)이면 지금 비밀번호를 묻지 않는다. → "" 또는 오류 문구 */
export async function changePassword(env, req, f) {
  const stored = await getS(env, "admin_pw");
  if (stored && !(await verifyPassword(String(f.get("cur") || ""), stored))) return "지금 비밀번호가 맞지 않습니다.";
  const bad = pwProblem(f.get("pw"), f.get("pw2"));
  if (bad) return bad;
  await putS(env, "admin_pw", await hashPassword(f.get("pw")));
  // 다른 곳에 열려 있던 운영자 세션은 끊는다 (지금 세션만 남김). 처음 1234 로 들어와 있던 다른 브라우저도 여기서 끊긴다
  if (env.USER?.sid) await env.DB.prepare("DELETE FROM sessions WHERE user_id=? AND id_hash<>?").bind(env.USER.id, env.USER.sid).run();
  await auditAndNotify(env, req, env.USER, "admin_pw_set", stored ? "변경" : "처음 설정");
  return "";
}
