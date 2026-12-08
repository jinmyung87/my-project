// [WS2] 카카오 OAuth 2.0 (REST API 키 + 클라이언트 시크릿)
// 인가: https://kauth.kakao.com/oauth/authorize  토큰: https://kauth.kakao.com/oauth/token  사용자: https://kapi.kakao.com/v2/user/me
// 쓰는 값은 회원번호(id), 닉네임, '확인된' 이메일뿐이다. 카카오 토큰은 저장하지 않는다.
// 목 모드(KAKAO_MOCK=1, 내 PC)에서는 네트워크 없이 /__mock/kakao/authorize 가 서명한 코드를 푼다 (src/mock-kakao.js).
import { readMockCode } from "./mock-kakao.js";

export const AUTHORIZE = "https://kauth.kakao.com/oauth/authorize";
export const TOKEN = "https://kauth.kakao.com/oauth/token";
export const ME = "https://kapi.kakao.com/v2/user/me";
export const UNLINK = "https://kapi.kakao.com/v1/user/unlink";
export const SCOPE = "profile_nickname,account_email";

export const configured = (env) => !!env.KAKAO_REST_KEY;

/** 인가 주소. mockOrigin 이 있으면 내 PC 목 주소로 보낸다 */
export function authorizeUrl(env, { state, nonce, reauth = false, redirectUri, mockOrigin = "" }) {
  const u = new URL(mockOrigin ? `${mockOrigin}/__mock/kakao/authorize` : AUTHORIZE);
  u.searchParams.set("client_id", env.KAKAO_REST_KEY || "mock");
  u.searchParams.set("redirect_uri", redirectUri);
  u.searchParams.set("response_type", "code");
  u.searchParams.set("scope", SCOPE);
  u.searchParams.set("state", state);
  u.searchParams.set("nonce", nonce);
  if (reauth) u.searchParams.set("prompt", "login");
  return u.toString();
}

// /v2/user/me 응답 → 우리 사용자 모양. 확인되고 유효한 이메일만 email_ok=1
export function profileFromMe(me) {
  const id = me?.id;
  if (id === undefined || id === null || !/^\d{1,20}$/.test(String(id))) throw new Error("카카오 회원번호가 없습니다");
  const acc = me.kakao_account || {};
  const email = typeof acc.email === "string" ? acc.email.trim().toLowerCase().slice(0, 120) : "";
  const ok = !!(email && acc.is_email_verified === true && acc.is_email_valid !== false);
  return {
    provider: "kakao", provider_id: String(id),
    nickname: String(acc.profile?.nickname || me.properties?.nickname || "").slice(0, 40),
    email: ok ? email : "", email_ok: ok ? 1 : 0,
  };
}

/**
 * 인가 코드 → { provider, provider_id, nickname, email, email_ok }
 * id_token 이 함께 오면(OIDC 를 켠 앱) iss·aud·exp·nonce 를 확인한다.
 */
export async function exchange(env, code, redirectUri, nonce, { mock = false, fetchImpl = fetch } = {}) {
  if (mock) {
    const c = await readMockCode(env, "kakao", code);
    if (nonce && c.nonce !== nonce) throw new Error("nonce 불일치");
    return profileFromMe({ id: c.id, kakao_account: { email: c.email, is_email_verified: !!c.verified, is_email_valid: true, profile: { nickname: c.nickname } } });
  }
  if (!configured(env)) throw new Error("KAKAO_REST_KEY 가 없습니다");
  const form = new URLSearchParams({ grant_type: "authorization_code", client_id: env.KAKAO_REST_KEY, redirect_uri: redirectUri, code });
  if (env.KAKAO_CLIENT_SECRET) form.set("client_secret", env.KAKAO_CLIENT_SECRET);
  const tr = await fetchImpl(TOKEN, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded;charset=utf-8" }, body: form, signal: AbortSignal.timeout(10000) });
  const tok = await tr.json().catch(() => ({}));
  if (!tr.ok || !tok.access_token) throw new Error(`카카오 토큰 오류 ${tr.status} ${String(tok.error_code || tok.error || "").slice(0, 40)}`);
  if (tok.id_token) {
    const claims = decodeJwtPayload(tok.id_token);
    if (claims.iss !== "https://kauth.kakao.com" || claims.aud !== env.KAKAO_REST_KEY || !(claims.exp > Date.now() / 1000) || (nonce && claims.nonce !== nonce))
      throw new Error("카카오 id_token 검사 실패");
  }
  const mr = await fetchImpl(ME, { headers: { authorization: `Bearer ${tok.access_token}` }, signal: AbortSignal.timeout(10000) });
  if (!mr.ok) throw new Error(`카카오 사용자 정보 오류 ${mr.status}`);
  return profileFromMe(await mr.json());
}

/**
 * 탈퇴 시 연결 끊기. 토큰을 저장하지 않으므로 어드민 키(KAKAO_ADMIN_KEY)가 있을 때만 서버에서 끊는다.
 * → "done" | "skipped" | "failed"
 */
export async function unlink(env, providerId, { mock = false, fetchImpl = fetch } = {}) {
  if (mock) return "done";
  if (!env.KAKAO_ADMIN_KEY) return "skipped";
  try {
    const r = await fetchImpl(UNLINK, {
      method: "POST", headers: { authorization: `KakaoAK ${env.KAKAO_ADMIN_KEY}`, "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ target_id_type: "user_id", target_id: String(providerId) }), signal: AbortSignal.timeout(10000),
    });
    return r.ok ? "done" : "failed";
  } catch { return "failed"; }
}

// 서명 확인 없이 내용만 읽는다. 토큰 엔드포인트에서 TLS 로 직접 받은 토큰에만 쓴다 (OIDC Core 3.1.3.7)
export function decodeJwtPayload(jwt) {
  const part = String(jwt || "").split(".")[1];
  if (!part) throw new Error("id_token 모양 오류");
  const s = atob(part.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(part.length / 4) * 4, "="));
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(s, (ch) => ch.charCodeAt(0))));
}
