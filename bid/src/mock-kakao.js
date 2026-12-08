// [WS2] 카카오 로그인 목 (KAKAO_MOCK=1, 내 PC 에서만: mockAllowed(env, url, "KAKAO_MOCK"))
// 네트워크 없이 동작한다: /__mock/kakao/authorize 가 고른 사용자 정보를 서명한 '인가 코드'로 만들어 콜백으로 돌려보내고,
// kakao.exchange() 가 목 모드에서는 그 코드를 직접 풀어 쓴다.
//   GET /__mock/kakao/authorize?client_id&redirect_uri&state&nonce[&prompt=login][&mock_id=900001&mock_email=..&mock_nick=..]
//     mock_id 가 있으면 바로 콜백으로 302, 없으면 사용자 고르기 화면(폼)을 보여 준다.
//   목 이메일은 기본으로 '확인된 이메일'이다. mock_unverified=1 이면 확인 안 된 이메일로 만든다.
import { mockAllowed, html, text, SEC } from "./http.js";
import { esc } from "./util.js";
import { hmacSha256Hex, b64url, unb64url } from "./crypto.js";
import { safeEqual } from "./util.js";

const mockSecret = (env) => `mock|${env.SESSION_SECRET || "dev"}`;
// 서명한 목 코드 (provider 별로 따로 서명)
export async function mockCode(env, provider, claims) {
  const body = b64url(JSON.stringify({ ...claims, p: provider, exp: Math.floor(Date.now() / 1000) + 300 }));
  return `${body}.${(await hmacSha256Hex(mockSecret(env), `${provider}|${body}`)).slice(0, 32)}`;
}
export async function readMockCode(env, provider, code) {
  const [body, sig] = String(code || "").split(".");
  if (!body || !sig || !safeEqual(sig, (await hmacSha256Hex(mockSecret(env), `${provider}|${body}`)).slice(0, 32))) throw new Error("mock code 서명 오류");
  const c = JSON.parse(unb64url(body));
  if (c.p !== provider || !(c.exp > Date.now() / 1000)) throw new Error("mock code 만료");
  return c;
}

// 콜백 주소는 이 사이트 안이어야 한다 (목이라도 다른 곳으로 코드를 보내지 않는다)
export function localRedirect(url, redirectUri) {
  try { const r = new URL(redirectUri); return r.origin === url.origin || ["127.0.0.1", "localhost", "[::1]"].includes(r.hostname) ? r : null; } catch { return null; }
}

export function pickPage(env, provider, url, fields) {
  const keep = ["client_id", "redirect_uri", "state", "nonce", "prompt", "scope", "response_type", "max_age", "claims"]
    .map((k) => (url.searchParams.has(k) ? `<input type="hidden" name="${k}" value="${esc(url.searchParams.get(k))}">` : "")).join("");
  return `<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><title>테스트 로그인 (${esc(provider)})</title></head><body>
<h1>테스트 로그인 (${esc(provider)})</h1><p>내 PC 테스트 모드입니다. 실제 계정은 쓰지 않습니다.</p>
<form method="get" action="${esc(url.pathname)}">${keep}
${fields.map(([k, label, v]) => `<p><label>${esc(label)} <input name="${k}" value="${esc(v)}"></label></p>`).join("")}
<p><button id="go">로그인</button></p></form></body></html>`;
}

export async function handle(req, env, c) {
  if (!c.p.startsWith("/__mock/kakao/")) return null;
  if (!mockAllowed(env, c.url, "KAKAO_MOCK")) return null;
  if (c.p === "/__mock/kakao/authorize" && c.m === "GET") {
    const sp = c.url.searchParams;
    const redirect = localRedirect(c.url, sp.get("redirect_uri"));
    if (!redirect || !sp.get("state")) return text("bad request", 400);
    if (!sp.get("mock_id")) return html(pickPage(env, "kakao", c.url, [["mock_id", "카카오 회원번호", "900001"], ["mock_nick", "닉네임", "테스트사장"], ["mock_email", "이메일", "owner@example.com"]]));
    const id = String(sp.get("mock_id")).replace(/\D/g, "").slice(0, 20);
    if (!id) return text("bad mock_id", 400);
    const code = await mockCode(env, "kakao", {
      id, nickname: String(sp.get("mock_nick") || `사용자${id.slice(-4)}`).slice(0, 40),
      email: String(sp.get("mock_email") || "").slice(0, 120), verified: sp.get("mock_unverified") !== "1",
      nonce: sp.get("nonce") || "", prompt: sp.get("prompt") || "",
    });
    redirect.searchParams.set("code", code);
    redirect.searchParams.set("state", sp.get("state"));
    return new Response(null, { status: 302, headers: { location: redirect.toString(), ...SEC } });
  }
  return text("not found", 404);
}
