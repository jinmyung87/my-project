// [WS0] HTTP 공용 도구: 응답 헤더·CSP, 본문 크기 제한, 요청 횟수 제한, 목(mock) 안전장치, CSRF, 쿠키, 관리자 판정.
// 다른 워크스트림은 여기의 함수를 가져다 쓰고, 이 파일은 WS0 만 고친다.
import { hmacHex, ipSecret, ipKey, safeEqual, esc } from "./util.js";

export const SEC = {
  "x-content-type-options": "nosniff", "x-frame-options": "DENY", "referrer-policy": "strict-origin-when-cross-origin",
  "strict-transport-security": "max-age=31536000", "permissions-policy": "geolocation=(), camera=(), microphone=()",
};
// 관리 토큰이 들어간 주소의 페이지와 로그인한 사람의 페이지: 캐시 금지, 외부로 주소가 새지 않게 Referer 차단
export const PRIVATE = { "cache-control": "no-store, private", "referrer-policy": "same-origin" };

export const html = (body, status = 200, extra = {}) => new Response(body, { status, headers: { "content-type": "text/html; charset=utf-8", ...SEC, ...extra } });
export const json = (d, status = 200, extra = {}) => new Response(JSON.stringify(d), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...SEC, ...extra } });
export const text = (t, status = 200, type = "text/plain", extra = {}) => new Response(t, { status, headers: { "content-type": `${type}; charset=utf-8`, ...SEC, ...extra } });
export const originOf = (req, env) => (env.SITE_URL || new URL(req.url).origin).replace(/\/$/, "");

const LOCAL_HOSTS = ["127.0.0.1", "localhost", "[::1]"];
export const isLocal = (url) => LOCAL_HOSTS.includes(url.hostname);

// CSP: 실행 스크립트는 같은 출처 파일(/app.js, /me.js, /calc.js, /admin.js)뿐이다. style 속성과 <style> 을 쓰므로 style-src 만 'unsafe-inline'.
// 애드센스는 여러 도메인의 스크립트·프레임을 불러 script-src 를 좁힐 수 없으므로, 광고를 켠 뒤에는 광고가 없는 페이지(캐시 금지 페이지)에만 엄격한 정책을 건다.
// form-action 에는 SITE_URL 도 넣는다: 확인·멈추기 폼의 303 이동이 SITE_URL 로 가므로, 접속한 주소와 다를 때 브라우저가 막지 않게 한다.
// 공개 페이지에는 Cloudflare 웹 분석(방문 통계) 스크립트 하나만 더 허락한다. Cloudflare 가 응답에 자동으로 끼워 넣으므로
// 막으면 모든 페이지에 콘솔 오류가 남는다. 로그인·관리 페이지(캐시 금지)는 'self' 만 두고, 끼워 넣기 자체를 no-transform 으로 막는다.
// [바로 알림] 홈 화면 정보(/manifest.webmanifest)는 모든 페이지에서 'self' 만. 서비스 워커(/sw.js)는 켜는 단추가 있는 캐시 금지 페이지에서만 등록할 수 있다.
export const CF_BEACON = { script: "https://static.cloudflareinsights.com", connect: "https://cloudflareinsights.com" };
export const isPrivate = (res) => (res.headers.get("cache-control") || "").includes("private");
export function cspFor(env, res) {
  const site = (env.SITE_URL || "").replace(/\/$/, "");
  const formAction = `form-action 'self'${/^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(site) ? " " + site : ""}`;
  const priv = isPrivate(res);
  if (env.ADSENSE_CLIENT && !priv) return `object-src 'none'; base-uri 'none'; ${formAction}; frame-ancestors 'none'`;
  const script = priv ? "'self'" : `'self' ${CF_BEACON.script}`;
  const connect = priv ? "'self'" : `'self' ${CF_BEACON.connect}`;
  return `default-src 'none'; script-src ${script}; worker-src ${priv ? "'self'" : "'none'"}; manifest-src 'self'; style-src 'unsafe-inline'; img-src 'self' data:; connect-src ${connect}; ${formAction}; base-uri 'none'; frame-ancestors 'none'`;
}

// ---------------------------------------------------------------- 목(mock) 안전장치
// *_MOCK 값이 켜져 있는데 SITE_URL 이 내 PC 주소가 아니면 모든 요청을 500 으로 막는다 (운영에 테스트 모드가 섞여 배포되는 사고 방지).
const OFF = new Set(["", "0", "false", "off", "no"]);
export const mockVars = (env) => Object.keys(env || {}).filter((k) => /_MOCK$/.test(k) && !OFF.has(String(env[k] ?? "").trim().toLowerCase()));
export function siteIsLocal(env) {
  try { return LOCAL_HOSTS.includes(new URL(env.SITE_URL).hostname); } catch { return false; }
}
// 문제가 없으면 null, 있으면 이유 문자열
export function assertSafeEnv(env) {
  const on = mockVars(env);
  if (!on.length || siteIsLocal(env)) return null;
  return `테스트 모드(${on.join(",")})가 켜져 있는데 SITE_URL 이 내 PC 주소가 아닙니다`;
}
// 목 경로(/__mock/...)를 열어도 되는지: 해당 *_MOCK 이 켜져 있고, SITE_URL 과 요청 주소가 모두 내 PC 일 때만
export const mockAllowed = (env, url, name) => !OFF.has(String(env[name] ?? "").trim().toLowerCase()) && siteIsLocal(env) && isLocal(url);

// ---------------------------------------------------------------- 본문 크기
export const BODY_MAX = 4096;
// 경로별 본문 한도. stream:true 인 경로는 route() 가 본문을 미리 읽지 않으며, 처리기가 content-length 를 직접 확인해야 한다.
export function bodyCap(p, m = "POST") {
  if (p === "/api/payapp/feedback") return { max: 4 * BODY_MAX, stream: false };
  if (p === "/api/agent/files") return { max: 95 * 1024 * 1024, stream: true };      // PUT, content-length 필수(411)
  if (p === "/api/agent/rows") return { max: 2 * 1024 * 1024, stream: false };
  if (p.startsWith("/api/agent/proposal/")) return { max: 1024 * 1024, stream: false };
  if (/^\/api\/agent\/bids\/[^/]+\/summary$/.test(p)) return { max: 256 * 1024, stream: false }; // PUT, AI 공고 요약 (한글 글자당 3바이트)
  if (p.startsWith("/api/agent/")) return { max: 64 * 1024, stream: false };
  if (p === "/admin/api/prompts" || p.startsWith("/admin/api/prompts/")) return { max: 256 * 1024, stream: false }; // 프롬프트 본문은 16KB 를 넘을 수 있다
  if (p.startsWith("/admin/api/")) return { max: 16 * 1024, stream: false };
  if (/^\/api\/proposal\/[^/]+\/upload$/.test(p)) return { max: 25 * 1024 * 1024, stream: true };
  if (p.startsWith("/api/me/") || p === "/api/proposal" || p.startsWith("/api/proposal/")) return { max: 64 * 1024, stream: false };
  return { max: BODY_MAX, stream: false };
}

// 요청 본문을 정해진 크기까지만 읽는다. Content-Length 가 없는 요청(chunked)도 여기서 걸린다. 넘으면 null
export async function readCapped(req, max) {
  if (!req.body) return new Uint8Array(0);
  const reader = req.body.getReader(), chunks = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.byteLength;
    if (n > max) { await reader.cancel().catch(() => {}); return null; }
    chunks.push(value);
  }
  const out = new Uint8Array(n);
  let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.byteLength; }
  return out;
}

// ---------------------------------------------------------------- 요청 횟수 제한
// IP 원문은 저장하지 않고 비밀값을 섞은 해시만 rl 테이블에 센다. key 를 주면 IP 대신 그 값(예: 'u:<user id>')으로 센다.
export async function limited(env, req, name, max, minutes, key = "") {
  const ip = key || req.headers.get("cf-connecting-ip");
  if (!ip) return false;
  const slot = Math.floor(Date.now() / (minutes * 60e3));
  const h = (await hmacHex(ipSecret(env), key ? `k:${key}` : ipKey(ip))).slice(0, 24);
  const r = await env.DB.prepare("INSERT INTO rl (k,n,exp) VALUES (?1,1,?2) ON CONFLICT(k) DO UPDATE SET n=n+1 RETURNING n")
    .bind(`${name}:${h}:${slot}`, new Date(Date.now() + 2 * minutes * 60e3).toISOString()).first();
  return (r?.n || 0) > max;
}

// ---------------------------------------------------------------- 쿠키
export function parseCookies(req) {
  const out = {};
  for (const part of String(req.headers.get("cookie") || "").split(";")) {
    const i = part.indexOf("=");
    if (i < 1) continue;
    const k = part.slice(0, i).trim(), v = part.slice(i + 1).trim();
    if (!(k in out)) { try { out[k] = decodeURIComponent(v); } catch { out[k] = v; } }
  }
  return out;
}
// Set-Cookie 값. __Host- 이름은 Secure·Path=/·Domain 없음이 필수라 그렇게 맞춘다. maxAge 0 이면 삭제
export function serializeCookie(name, value, { maxAge, httpOnly = true, secure = true, sameSite = "Lax", path = "/" } = {}) {
  const parts = [`${name}=${encodeURIComponent(value ?? "")}`, `Path=${name.startsWith("__Host-") ? "/" : path}`];
  if (maxAge !== undefined) parts.push(`Max-Age=${Math.max(0, Math.floor(maxAge))}`);
  if (httpOnly) parts.push("HttpOnly");
  if (secure || name.startsWith("__Host-") || name.startsWith("__Secure-")) parts.push("Secure");
  if (sameSite) parts.push(`SameSite=${sameSite}`);
  return parts.join("; ");
}

// ---------------------------------------------------------------- 관리자
// 관리자는 비밀값 목록으로만 정한다(요청마다 다시 확인). ADMIN_KAKAO_IDS: 카카오 회원번호, ADMIN_GOOGLE_SUBS: 구글 sub. 쉼표 구분
const idList = (s) => String(s || "").split(",").map((x) => x.trim()).filter(Boolean);
export function isAdmin(env, user) {
  if (!user || user.status === "blocked") return false;
  const id = String(user.provider_id ?? "");
  if (!id) return false;
  if (user.provider === "kakao") return idList(env.ADMIN_KAKAO_IDS).includes(id);
  if (user.provider === "google") return idList(env.ADMIN_GOOGLE_SUBS).includes(id);
  // 관리자 비밀번호 로그인(admin-login.js)으로만 만들어지는 운영자 계정
  if (user.provider === "local") return id === "owner";
  return false;
}
// 로그인 수단이 하나라도 준비됐는지 (키가 없으면 머리말에 로그인 링크를 내지 않는다)
export const loginProviders = (env) => [
  ...(env.KAKAO_REST_KEY || !OFF.has(String(env.KAKAO_MOCK ?? "").toLowerCase()) ? ["kakao"] : []),
  ...(env.GOOGLE_CLIENT_ID || !OFF.has(String(env.GOOGLE_MOCK ?? "").toLowerCase()) ? ["google"] : []),
];

// ---------------------------------------------------------------- CSRF
// 로그인 세션(env.USER)이 있는 상태의 상태 변경 요청에는 동기화 토큰이 꼭 있어야 한다: x-csrf 헤더 또는 폼의 _csrf.
// 아래 경로는 세션을 쓰지 않는 흐름이라 제외한다(주소 자체가 토큰인 메일 흐름, 익명 신청, 결제 통보, PC 에이전트, 내 PC 목).
// 이 경로들도 기존 Origin 검사는 그대로 받는다. 세션을 쓰게 되는 경로는 이 목록에서 빼고 x-csrf 를 보내야 한다.
export const CSRF_EXEMPT = ["/api/payapp/feedback", "/api/agent/", "/confirm/", "/unsubscribe/", "/pause/", "/resume/", "/api/sub/", "/api/subscribe", "/api/order", "/api/e", "/__mock/"];
export const csrfExempt = (p) => CSRF_EXEMPT.some((x) => (x.endsWith("/") ? p.startsWith(x) : p === x));
// 요청에서 토큰 찾기. buf 는 route() 가 미리 읽은 본문(없으면 헤더만 본다)
export function csrfToken(req, buf) {
  const h = req.headers.get("x-csrf");
  if (h) return h;
  if (!buf || !buf.byteLength) return "";
  const ct = (req.headers.get("content-type") || "").toLowerCase();
  if (ct.startsWith("application/x-www-form-urlencoded")) {
    try { return new URLSearchParams(new TextDecoder().decode(buf)).get("_csrf") || ""; } catch { return ""; }
  }
  if (ct.startsWith("multipart/form-data")) {
    // 작은 멀티파트 본문에서 _csrf 칸만 찾는다 (업로드는 stream 경로라 x-csrf 헤더를 써야 한다)
    const m = /name="_csrf"\r\n\r\n([^\r\n]{1,200})\r\n/.exec(new TextDecoder().decode(buf));
    return m ? m[1] : "";
  }
  return "";
}
// 통과면 true. 세션이 없거나 제외 경로면 검사하지 않는다
export function csrfOk(req, env, p, buf) {
  if (!env.USER || csrfExempt(p)) return true;
  return !!env.USER.csrf && safeEqual(csrfToken(req, buf), env.USER.csrf);
}
// 폼에 넣는 숨은 칸 (로그인 상태일 때만)
export const csrfField = (env) => (env.USER?.csrf ? `<input type="hidden" name="_csrf" value="${esc(env.USER.csrf)}">` : "");
