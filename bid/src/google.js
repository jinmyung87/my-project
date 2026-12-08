// [WS2] 구글 OAuth 2.0 / OpenID Connect
// 인가: https://accounts.google.com/o/oauth2/v2/auth  토큰: https://oauth2.googleapis.com/token  범위: "openid email profile"
// id_token 은 토큰 엔드포인트에서 TLS 로 직접 받으므로 서명 대신 iss·aud·exp·nonce 를 확인한다 (OIDC Core 3.1.3.7).
// 쓰는 값은 sub(고정 사용자 번호), 이름, 확인된 이메일뿐이다. 구글 토큰은 저장하지 않는다.
// 목 모드(GOOGLE_MOCK=1, 내 PC)에서는 /__mock/google/authorize 가 서명한 코드를 풀어 같은 검사를 한다 (src/mock-google.js).
import { readMockCode } from "./mock-kakao.js";
import { decodeJwtPayload } from "./kakao.js";

export const AUTHORIZE = "https://accounts.google.com/o/oauth2/v2/auth";
export const TOKEN = "https://oauth2.googleapis.com/token";
export const SCOPE = "openid email profile";
export const ISSUERS = ["https://accounts.google.com", "accounts.google.com"];

export const configured = (env) => !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);

export function authorizeUrl(env, { state, nonce, reauth = false, redirectUri, mockOrigin = "" }) {
  const u = new URL(mockOrigin ? `${mockOrigin}/__mock/google/authorize` : AUTHORIZE);
  u.searchParams.set("client_id", env.GOOGLE_CLIENT_ID || "mock");
  u.searchParams.set("redirect_uri", redirectUri);
  u.searchParams.set("response_type", "code");
  u.searchParams.set("scope", SCOPE);
  u.searchParams.set("state", state);
  u.searchParams.set("nonce", nonce);
  // 구글 prompt 는 none·consent·select_account 만 받는다 ("login" 은 invalid_request).
  // 다시 로그인: 계정 고르기 + 동의 화면, max_age=0 (OIDC), auth_time 클레임 요청. 새로 로그인했는지는 콜백에서 auth_time 으로 확인한다.
  if (reauth) {
    u.searchParams.set("prompt", "select_account consent");
    u.searchParams.set("max_age", "0");
    u.searchParams.set("claims", JSON.stringify({ id_token: { auth_time: { essential: true } } }));
  } else u.searchParams.set("prompt", "select_account");
  return u.toString();
}

/** 다시 로그인으로 인정하는 auth_time 범위 (초) */
export const REAUTH_MAX_AGE_S = 300;

/** id_token 내용 검사. 통과하면 우리 사용자 모양, 아니면 예외 */
export function validateIdClaims(claims, { clientId, nonce, now = Date.now() / 1000, reauth = false }) {
  if (!claims || typeof claims !== "object") throw new Error("id_token 없음");
  if (!ISSUERS.includes(claims.iss)) throw new Error("iss 불일치");
  const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!clientId || !aud.includes(clientId)) throw new Error("aud 불일치");
  if (Array.isArray(claims.aud) && claims.aud.length > 1 && claims.azp !== clientId) throw new Error("azp 불일치");
  if (!(Number(claims.exp) > now - 60)) throw new Error("만료된 id_token");
  if (!nonce || claims.nonce !== nonce) throw new Error("nonce 불일치");
  const sub = String(claims.sub || "");
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(sub)) throw new Error("sub 없음");
  const email = typeof claims.email === "string" ? claims.email.trim().toLowerCase().slice(0, 120) : "";
  const ok = !!(email && (claims.email_verified === true || claims.email_verified === "true"));
  // 다시 로그인 요청이면 auth_time 이 있고 5분 안이어야 '방금 로그인' 으로 본다. 아니면 로그인은 되지만 reauth_at 은 남기지 않는다.
  const at = Number(claims.auth_time);
  const fresh = reauth && Number.isFinite(at) && at > 0 && at >= now - REAUTH_MAX_AGE_S && at <= now + 60;
  return { provider: "google", provider_id: sub, nickname: String(claims.name || claims.given_name || "").slice(0, 40), email: ok ? email : "", email_ok: ok ? 1 : 0, reauth_ok: fresh };
}

/** 인가 코드 → { provider, provider_id, nickname, email, email_ok } */
export async function exchange(env, code, redirectUri, nonce, { mock = false, fetchImpl = fetch, reauth = false } = {}) {
  if (mock) {
    const c = await readMockCode(env, "google", code);
    return validateIdClaims(c.claims, { clientId: env.GOOGLE_CLIENT_ID || "mock", nonce, reauth });
  }
  if (!configured(env)) throw new Error("GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET 이 없습니다");
  const form = new URLSearchParams({ grant_type: "authorization_code", client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, redirect_uri: redirectUri, code });
  const r = await fetchImpl(TOKEN, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: form, signal: AbortSignal.timeout(10000) });
  const tok = await r.json().catch(() => ({}));
  if (!r.ok || !tok.id_token) throw new Error(`구글 토큰 오류 ${r.status} ${String(tok.error || "").slice(0, 40)}`);
  return validateIdClaims(decodeJwtPayload(tok.id_token), { clientId: env.GOOGLE_CLIENT_ID, nonce, reauth });
}
