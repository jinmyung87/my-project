// [WS2] 구글 로그인 목 (GOOGLE_MOCK=1, 내 PC 에서만: mockAllowed(env, url, "GOOGLE_MOCK"))
// 카카오 목과 같은 방식: /__mock/google/authorize 가 id_token 내용(iss, aud, sub, email, email_verified, name, nonce, exp)을
// 서명한 코드로 만들어 콜백에 보내고, google.exchange() 가 목 모드에서 그 코드를 풀어 실제와 같은 검사(validateIdClaims)를 한다.
//   GET /__mock/google/authorize?client_id&redirect_uri&state&nonce[&prompt=select_account|consent][&max_age][&claims][&mock_sub=mock-google-900001&mock_email&mock_name]
//   mock_bad=iss|aud|exp|nonce 로 잘못된 토큰을 만들어 검사가 거절하는지 시험할 수 있다.
import { mockAllowed, html, text, SEC } from "./http.js";
import { mockCode, localRedirect, pickPage } from "./mock-kakao.js";

export async function handle(req, env, c) {
  if (!c.p.startsWith("/__mock/google/")) return null;
  if (!mockAllowed(env, c.url, "GOOGLE_MOCK")) return null;
  if (c.p === "/__mock/google/authorize" && c.m === "GET") {
    const sp = c.url.searchParams;
    const redirect = localRedirect(c.url, sp.get("redirect_uri"));
    if (!redirect || !sp.get("state")) return text("bad request", 400);
    // 실제 구글처럼: prompt 는 none·consent·select_account 만 (공백으로 여러 개). 그 밖의 값은 invalid_request
    const prompts = String(sp.get("prompt") || "").split(" ").filter(Boolean);
    if (prompts.some((x) => !["none", "consent", "select_account"].includes(x))) return text("Error 400: invalid_request (prompt)", 400);
    if (!sp.get("mock_sub")) return html(pickPage(env, "google", c.url, [["mock_sub", "구글 sub", "mock-google-900001"], ["mock_name", "이름", "테스트사장"], ["mock_email", "이메일", "owner@gmail.example"]]));
    const sub = String(sp.get("mock_sub")).replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64);
    if (!sub) return text("bad mock_sub", 400);
    const bad = sp.get("mock_bad") || "";
    const now = Math.floor(Date.now() / 1000);
    const claims = {
      iss: bad === "iss" ? "https://evil.example" : "https://accounts.google.com",
      aud: bad === "aud" ? "someone-else" : String(sp.get("client_id") || ""),
      sub, email: String(sp.get("mock_email") || "").slice(0, 120), email_verified: sp.get("mock_unverified") !== "1",
      name: String(sp.get("mock_name") || "").slice(0, 40),
      nonce: bad === "nonce" ? "wrong-nonce" : sp.get("nonce") || "",
      iat: now, exp: bad === "exp" ? now - 3600 : now + 3600, prompt: sp.get("prompt") || "",
    };
    // claims 로 auth_time 을 요청하면 넣는다. mock_auth_age=초 로 오래전 로그인을, mock_no_auth_time=1 로 빠진 경우를 흉내 낸다
    let wantAuthTime = false;
    try { wantAuthTime = !!JSON.parse(sp.get("claims") || "{}")?.id_token?.auth_time; } catch {}
    if (wantAuthTime && sp.get("mock_no_auth_time") !== "1") claims.auth_time = now - Math.max(0, Number(sp.get("mock_auth_age")) || 0);
    redirect.searchParams.set("code", await mockCode(env, "google", { claims }));
    redirect.searchParams.set("state", sp.get("state"));
    return new Response(null, { status: 302, headers: { location: redirect.toString(), ...SEC } });
  }
  return text("not found", 404);
}
