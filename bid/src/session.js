// [WS2] 로그인 세션 (쿠키 __Host-s) 과 OAuth 상태 쿠키 (__Host-ks)
//
// current(req, env) 는 로그인한 사람이면 아래 모양의 객체, 아니면 null 을 돌려준다. 예외를 던지면 route() 가 null 로 처리한다.
// env.USER = {
//   id: number,                 users.id
//   provider: "kakao"|"google", provider_id: string (카카오 회원번호 / 구글 sub),
//   nickname, email: string, email_ok: 0|1 (제공자가 확인한 이메일), role: "user"|"admin"(표시용), ai_beta: 0|1, status: "active"|"blocked",
//   created_at, last_login_at, reauth_at: string|null (ISO),
//   sid: string (sessions.id_hash), csrf: string (sessions.csrf), expires_at: string (ISO),
//   isAdmin: boolean            route() 가 요청마다 ADMIN_KAKAO_IDS / ADMIN_GOOGLE_SUBS 로 다시 계산해 덮어쓴다 (session.js 가 정하지 않는다)
// }
// 쿠키 값: <sid 32hex>.<HMAC(SESSION_SECRET, "s|"+sid) 앞 32hex>. DB 에는 sid 의 SHA-256 만 둔다 (DB 가 새도 쿠키를 만들 수 없다).
// 차단(status='blocked')된 사람은 손님으로 본다. /api/agent/* 에서는 쿠키를 읽지 않는다.
import { parseCookies, serializeCookie } from "./http.js";
import { safeEqual } from "./util.js";
import { sha256Hex, hmacSha256Hex, randomHex, b64url, unb64url } from "./crypto.js";

export const COOKIE = "__Host-s";
export const STATE_COOKIE = "__Host-ks";
export const TTL_USER_S = 30 * 86400;     // 30일
export const TTL_ADMIN_S = 12 * 3600;     // 관리자 12시간
export const STATE_TTL_S = 5 * 60;        // OAuth 상태 쿠키 5분
export const REAUTH_MS = 10 * 60 * 1000;  // 키·설정·프롬프트 저장은 10분 안에 다시 로그인한 경우만

const SID_RE = /^[0-9a-f]{32}$/;
const secret = (env) => String(env?.SESSION_SECRET || "");
export const sessionsEnabled = (env) => secret(env).length >= 8;
const sign = async (env, kind, v) => (await hmacSha256Hex(secret(env), `${kind}|${v}`)).slice(0, 32);

// ---------------------------------------------------------------- 세션
/** 요청의 세션 쿠키를 확인하고 로그인 사용자를 돌려준다 (없으면 null) */
export async function current(req, env) {
  if (!sessionsEnabled(env)) return null;
  const path = new URL(req.url).pathname;
  if (path.startsWith("/api/agent/")) return null;                 // 에이전트 API 는 세션 쿠키를 읽지 않는다
  const raw = parseCookies(req)[COOKIE];
  const sid = await verifyCookie(env, raw);
  if (!sid) return null;
  const idHash = await sha256Hex(sid);
  const row = await env.DB.prepare(`SELECT u.id, u.provider, u.provider_id, u.nickname, u.email, u.email_ok, u.role, u.ai_beta, u.status,
      u.created_at, u.last_login_at, u.reauth_at, s.id_hash AS sid, s.csrf, s.expires_at
    FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id_hash = ? AND s.expires_at > ?`).bind(idHash, new Date().toISOString()).first();
  if (!row || row.status === "blocked") return null;
  return { ...row, provider_id: String(row.provider_id), email_ok: row.email_ok ? 1 : 0, ai_beta: row.ai_beta ? 1 : 0 };
}

/** 쿠키 값의 서명을 확인한다. 맞으면 sid, 아니면 null */
export async function verifyCookie(env, raw) {
  if (!sessionsEnabled(env) || typeof raw !== "string") return null;
  const m = /^([0-9a-f]{32})\.([0-9a-f]{32})$/.exec(raw);
  if (!m) return null;
  return safeEqual(m[2], await sign(env, "s", m[1])) ? m[1] : null;
}

/**
 * 로그인 성공 뒤 새 세션을 만든다. 같은 브라우저의 예전 세션(oldRaw 쿠키)은 지운다 (세션 고정 방지: 매번 새 id).
 * → { setCookie, csrf, expiresAt }
 */
export async function create(env, userId, { admin = false, oldRaw = null } = {}) {
  if (!sessionsEnabled(env)) throw new Error("SESSION_SECRET 이 없습니다");
  const old = await verifyCookie(env, oldRaw);
  if (old) await env.DB.prepare("DELETE FROM sessions WHERE id_hash=?").bind(await sha256Hex(old)).run();
  const sid = randomHex(16), csrf = randomHex(16), ttl = admin ? TTL_ADMIN_S : TTL_USER_S;
  const now = new Date(), expiresAt = new Date(now.getTime() + ttl * 1000).toISOString();
  await env.DB.prepare("INSERT INTO sessions (id_hash, user_id, csrf, created_at, expires_at) VALUES (?,?,?,?,?)")
    .bind(await sha256Hex(sid), userId, csrf, now.toISOString(), expiresAt).run();
  return { setCookie: serializeCookie(COOKIE, `${sid}.${await sign(env, "s", sid)}`, { maxAge: ttl, sameSite: "Lax" }), csrf, expiresAt };
}

/** 이 요청의 세션을 지운다 (로그아웃) */
export async function destroy(env, req) {
  const sid = await verifyCookie(env, parseCookies(req)[COOKIE]);
  if (sid) await env.DB.prepare("DELETE FROM sessions WHERE id_hash=?").bind(await sha256Hex(sid)).run();
}
export const clearCookie = () => serializeCookie(COOKIE, "", { maxAge: 0 });
/** 한 사람의 모든 세션을 지운다 (탈퇴·차단) */
export async function destroyAll(env, userId) {
  await env.DB.prepare("DELETE FROM sessions WHERE user_id=?").bind(userId).run();
}
/** 마지막 재인증이 10분 안인지 */
export const reauthFresh = (user, now = Date.now()) => !!(user?.reauth_at && now - Date.parse(user.reauth_at) <= REAUTH_MS && Date.parse(user.reauth_at) <= now + 60e3);

// ---------------------------------------------------------------- 로그인 뒤 돌아갈 주소
export const DEFAULT_NEXT = "/account";
/**
 * 같은 사이트 안의 경로만 받는다. 제어 문자(URL 해독 후 포함)·역슬래시·"//" 로 시작하는 주소는 기본값으로.
 * → pathname + search
 */
export function safeNext(next, env, def = DEFAULT_NEXT) {
  if (typeof next !== "string" || !next || next.length > 512) return def;
  let decoded = next;
  try { decoded = decodeURIComponent(next); } catch { return def; }
  if (/[\x00-\x20\x7f\\]/.test(next) || /[\x00-\x20\x7f\\]/.test(decoded)) return def;
  if (!next.startsWith("/") || next.startsWith("//") || decoded.startsWith("//")) return def;
  try {
    const base = new URL(env?.SITE_URL || "http://127.0.0.1");
    const u = new URL(next, base.origin);
    if (u.origin !== base.origin) return def;
    if (u.pathname.startsWith("/auth/") || u.pathname.startsWith("/login") || u.pathname === "/logout") return def;
    return u.pathname + u.search;
  } catch { return def; }
}

// ---------------------------------------------------------------- OAuth 상태 쿠키 (__Host-ks, 5분, 한 번만)
// 값: <provider>.<state>.<nonce>.<exp>.<reauth 0|1>.<next b64url>.<hmac>
const PROVIDERS = ["kakao", "google"];
export async function makeState(env, provider, { next = DEFAULT_NEXT, reauth = false } = {}) {
  if (!PROVIDERS.includes(provider)) throw new Error("bad provider");
  const state = randomHex(16), nonce = randomHex(16), exp = Math.floor(Date.now() / 1000) + STATE_TTL_S;
  const body = [provider, state, nonce, exp, reauth ? 1 : 0, b64url(safeNext(next, env))].join(".");
  const value = `${body}.${await sign(env, "ks", body)}`;
  return { state, nonce, setCookie: serializeCookie(STATE_COOKIE, value, { maxAge: STATE_TTL_S, sameSite: "Lax" }) };
}
export const clearStateCookie = () => serializeCookie(STATE_COOKIE, "", { maxAge: 0 });
/**
 * 콜백에서 상태 쿠키를 확인한다. → { ok:true, nonce, next, reauth } | { ok:false, error }
 * provider·state·만료·서명이 모두 맞아야 한다.
 */
export async function readState(env, req, provider, state) {
  const raw = parseCookies(req)[STATE_COOKIE];
  if (!raw) return { ok: false, error: "no_state" };
  const parts = String(raw).split(".");
  if (parts.length !== 7) return { ok: false, error: "bad_state" };
  const body = parts.slice(0, 6).join(".");
  if (!safeEqual(parts[6], await sign(env, "ks", body))) return { ok: false, error: "bad_sig" };
  const [p, st, nonce, exp, reauth, nextB] = parts;
  if (p !== provider) return { ok: false, error: "provider_mismatch" };
  if (!(Number(exp) > Date.now() / 1000)) return { ok: false, error: "expired" };
  if (typeof state !== "string" || !safeEqual(st, state)) return { ok: false, error: "state_mismatch" };
  let next = DEFAULT_NEXT;
  try { next = safeNext(unb64url(nextB), env); } catch {}
  return { ok: true, nonce, next, reauth: reauth === "1" };
}
export const isSid = (s) => SID_RE.test(String(s || ""));
