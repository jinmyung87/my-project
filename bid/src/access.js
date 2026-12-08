// [WS2] Cloudflare Access 확인 (ADMIN_ACCESS_REQUIRED=1 일 때 /admin* 앞에서)
// cf-access-authenticated-user-email 헤더는 아무나 보낼 수 있으므로 믿지 않는다.
// 대신 Access 가 붙여 주는 서명 토큰 Cf-Access-Jwt-Assertion 을 확인한다:
//   https://<팀>.cloudflareaccess.com/cdn-cgi/access/certs 의 공개키로 RS256 서명, aud = ACCESS_AUD, exp·nbf, iss = 팀 주소.
// 변수: ACCESS_TEAM_DOMAIN (예: myteam 또는 myteam.cloudflareaccess.com), ACCESS_AUD (Access 앱의 Application Audience 태그),
//       ACCESS_EMAILS (선택, 쉼표 목록. 있으면 토큰의 email 이 이 안에 있어야 한다)
// 둘 중 하나라도 없으면 통과시키지 않는다 (켜 놓고 설정을 빠뜨리면 닫힌 쪽으로).

const CERT_TTL_MS = 60 * 60 * 1000;
let certCache = { url: "", at: 0, keys: [] };

export const teamOrigin = (v) => {
  const t = String(v || "").trim().replace(/^https?:\/\//, "").replace(/\/.*$/, "").toLowerCase();
  if (!t || !/^[a-z0-9.-]+$/.test(t)) return "";
  return `https://${t.includes(".") ? t : `${t}.cloudflareaccess.com`}`;
};

const b64urlBytes = (s) => {
  const b = atob(String(s).replace(/-/g, "+").replace(/_/g, "/") + "===".slice((String(s).length + 3) % 4));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
};
const b64urlJson = (s) => JSON.parse(new TextDecoder().decode(b64urlBytes(s)));

async function certs(origin, fetchImpl, now, force = false) {
  const url = `${origin}/cdn-cgi/access/certs`;
  if (!force && certCache.url === url && now - certCache.at < CERT_TTL_MS && certCache.keys.length) return certCache.keys;
  const r = await fetchImpl(url, { signal: AbortSignal.timeout(5000) });
  if (!r.ok) throw new Error(`certs ${r.status}`);
  const j = await r.json();
  const keys = Array.isArray(j?.keys) ? j.keys.filter((k) => k && k.kty === "RSA" && k.kid) : [];
  certCache = { url, at: now, keys };
  return keys;
}

/** 시험용: 공개키 캐시 비우기 */
export const resetAccessCache = () => { certCache = { url: "", at: 0, keys: [] }; };

/**
 * → { ok:true, email } | { ok:false, error }
 */
export async function verifyAccess(env, req, { fetchImpl = fetch, now = Date.now() } = {}) {
  const origin = teamOrigin(env.ACCESS_TEAM_DOMAIN);
  const aud = String(env.ACCESS_AUD || "").trim();
  if (!origin || !aud) return { ok: false, error: "ACCESS_TEAM_DOMAIN / ACCESS_AUD 미설정" };
  const tok = req.headers.get("cf-access-jwt-assertion") || "";
  const parts = tok.split(".");
  if (parts.length !== 3 || tok.length > 8192) return { ok: false, error: "토큰 없음" };
  let header, claims;
  try { header = b64urlJson(parts[0]); claims = b64urlJson(parts[1]); } catch { return { ok: false, error: "토큰 형식" }; }
  if (header?.alg !== "RS256" || typeof header.kid !== "string") return { ok: false, error: "알고리즘" };
  let keys;
  try {
    keys = await certs(origin, fetchImpl, now);
    if (!keys.some((k) => k.kid === header.kid)) keys = await certs(origin, fetchImpl, now, true); // 키가 바뀐 직후
  } catch (e) { return { ok: false, error: `공개키를 받지 못함: ${String(e?.message || e).slice(0, 60)}` }; }
  const jwk = keys.find((k) => k.kid === header.kid);
  if (!jwk) return { ok: false, error: "모르는 kid" };
  let valid = false;
  try {
    const key = await crypto.subtle.importKey("jwk", { kty: "RSA", n: jwk.n, e: jwk.e, alg: "RS256", ext: true }, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    valid = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64urlBytes(parts[2]), new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
  } catch { valid = false; }
  if (!valid) return { ok: false, error: "서명 불일치" };
  const s = now / 1000;
  const auds = Array.isArray(claims?.aud) ? claims.aud : [claims?.aud];
  if (!auds.includes(aud)) return { ok: false, error: "aud 불일치" };
  if (!(Number(claims.exp) > s)) return { ok: false, error: "만료" };
  if (claims.nbf !== undefined && Number(claims.nbf) > s + 60) return { ok: false, error: "아직 유효하지 않음" };
  if (claims.iss !== undefined && claims.iss !== origin) return { ok: false, error: "iss 불일치" };
  const email = String(claims.email || "").toLowerCase();
  const allow = String(env.ACCESS_EMAILS || "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
  if (allow.length && !allow.includes(email)) return { ok: false, error: "허용 목록에 없는 이메일" };
  return { ok: true, email };
}
