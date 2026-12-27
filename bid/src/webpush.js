// [바로 알림] 표준 웹 푸시를 보내는 도구. 외부 서비스 가입도 라이브러리도 없이 WebCrypto 만 쓴다.
//   - 본문 암호화: RFC 8291 + RFC 8188 (aes128gcm). 푸시 서비스(구글·애플·모질라·MS)는 내용을 읽을 수 없다
//   - 보내는 쪽 증명: RFC 8292 (VAPID, ES256 서명)
//   - VAPID 키 한 쌍은 처음 쓸 때 서버가 만들어 settings_secrets 에 암호화해 둔다(src/crypto.js). 비밀키는 화면·로그에 내보내지 않는다.
//     APP_ENC_KEY 가 없으면 키를 만들지 않고 기능 전체를 숨긴다 (vapidKeys() 가 null)
//   - 받는 주소(endpoint)는 브라우저가 보낸 값이라 그대로 믿지 않는다: 알려진 푸시 서비스 호스트의 https 주소만 받는다
// 이 파일은 DB 표(push_subs)를 모른다. 기기 등록은 src/features/push.js, 매시 발송은 src/push-send.js 에 있다.
import { encryptSecret, decryptSecret, hasEncKey, b64, unb64 } from "./crypto.js";

const enc = new TextEncoder();
export const b64u = (u8) => b64(u8).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
/** base64url(또는 base64) → Uint8Array. 모양이 아니면 null */
export function unb64u(s) {
  const t = String(s ?? "").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
  if (!t || t.length > 2048 || t.length % 4 === 1 || !/^[A-Za-z0-9_-]+$/.test(t)) return null;
  try { return unb64(t.replace(/-/g, "+").replace(/_/g, "/")); } catch { return null; }
}
const cat = (...parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.byteLength, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.byteLength; }
  return out;
};
const EC = { name: "ECDH", namedCurve: "P-256" }, ES = { name: "ECDSA", namedCurve: "P-256" };

// ---------------------------------------------------------------- 받는 주소와 기기 키 확인
// 주소의 호스트를 고정 목록으로 묶는다: 여기 없는 주소를 받으면 이 서버가 남의(또는 내부) 주소를 대신 부르는 통로가 된다 (SSRF)
const PUSH_HOST = [
  { is: (h) => h === "fcm.googleapis.com", name: "크롬·삼성 인터넷 계열 브라우저" },
  { is: (h) => h.endsWith(".push.services.mozilla.com"), name: "파이어폭스" },
  { is: (h) => h.endsWith(".push.apple.com"), name: "애플 기기(아이폰·아이패드·맥)" },
  { is: (h) => h.endsWith(".notify.windows.com"), name: "엣지(윈도우)" },
];
export const ENDPOINT_MAX = 1024;
/** 푸시 서비스 주소면 정리한 주소, 아니면 "" (https · 기본 포트 · 허용 호스트 · 아이디/비밀번호와 # 없음) */
export function cleanEndpoint(v) {
  if (typeof v !== "string" || v.length < 20 || v.length > ENDPOINT_MAX || !/^https:\/\/[\x21-\x7e]+$/.test(v)) return "";
  let u;
  try { u = new URL(v); } catch { return ""; }
  if (u.protocol !== "https:" || u.port || u.username || u.password || u.hash || u.pathname.length < 2) return "";
  return PUSH_HOST.some((x) => x.is(u.hostname)) && u.href.length <= ENDPOINT_MAX ? u.href : "";
}
/** 기기 목록에 적을 이름. 기기 정보를 따로 받지 않고 어느 회사의 푸시 서비스인지만 본다 */
export function deviceName(endpoint) {
  let h = "";
  try { h = new URL(endpoint).hostname; } catch {}
  return PUSH_HOST.find((x) => x.is(h))?.name || "기기";
}
/** 브라우저가 준 공개키(65바이트, 0x04 로 시작하는 P-256 점)와 인증값(16바이트) → 정리한 { p256dh, auth }, 틀리면 null.
 *  곡선 위의 점이 아닌 값은 importKey 가 거절한다 */
export async function cleanKeys(p256dh, auth) {
  const p = unb64u(p256dh), a = unb64u(auth);
  if (!p || p.byteLength !== 65 || p[0] !== 4 || !a || a.byteLength !== 16) return null;
  try { await crypto.subtle.importKey("raw", p, EC, false, []); } catch { return null; }
  return { p256dh: b64u(p), auth: b64u(a) };
}

// ---------------------------------------------------------------- 본문 암호화 (RFC 8291 3.4, RFC 8188 2)
const RS = 4096;                                     // 한 조각 크기. 푸시 서비스가 받는 본문 한도(4096바이트)와 같다
export const PLAIN_MAX = RS - 86 - 17;               // 머리 86바이트 + 꼬리(구분 1 + 인증 16)를 뺀 나머지
const INFO_KEY = enc.encode("WebPush: info\0"), INFO_CEK = enc.encode("Content-Encoding: aes128gcm\0"), INFO_NONCE = enc.encode("Content-Encoding: nonce\0");
async function hkdf(salt, ikm, info, len) {
  const k = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, k, len * 8));
}
/** 평문(글자 또는 바이트) → 보낼 본문. keys = { p256dh, auth }. opts.salt · opts.pair 는 표준의 예시 값으로 시험할 때만 준다 */
export async function encryptPayload(plain, keys, opts = {}) {
  const body = typeof plain === "string" ? enc.encode(plain) : plain;
  if (body.byteLength > PLAIN_MAX) throw new Error("알림 내용이 너무 깁니다");
  const ua = unb64u(keys.p256dh), auth = unb64u(keys.auth);
  const pair = opts.pair || (await crypto.subtle.generateKey(EC, true, ["deriveBits"])), salt = opts.salt || crypto.getRandomValues(new Uint8Array(16));
  const as = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  const secret = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: await crypto.subtle.importKey("raw", ua, EC, false, []) }, pair.privateKey, 256));
  const ikm = await hkdf(auth, secret, cat(INFO_KEY, ua, as), 32);
  const [cek, nonce] = await Promise.all([hkdf(salt, ikm, INFO_CEK, 16), hkdf(salt, ikm, INFO_NONCE, 12)]);
  const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  // 마지막(하나뿐인) 조각이라는 표시 0x02 를 끝에 붙인다
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, key, cat(body, new Uint8Array([2]))));
  const head = new Uint8Array(21);
  head.set(salt, 0); new DataView(head.buffer).setUint32(16, RS); head[20] = as.byteLength;
  return cat(head, as, ct);
}

// ---------------------------------------------------------------- VAPID 키 (서버가 한 번 만들어 암호화해 둔다)
export const VAPID_NAME = "VAPID_KEYS";
const SHOWN = "자동";                                // 관리 화면의 '끝자리' 칸(last4). 비밀키의 글자는 한 자도 적지 않는다
const KEY_TTL = 3600e3;                              // 관리 화면에서 키를 지웠을 때 옛 키를 오래 들고 있지 않게
const keyCache = new WeakMap();                      // env.DB → { at, ek, pub, key } (실행 단위 안에서만)
const readKeys = (env) => env.DB.prepare("SELECT name, ct, iv, kv FROM settings_secrets WHERE name=?").bind(VAPID_NAME).first();

async function makeKeys(env) {
  const pair = await crypto.subtle.generateKey(ES, true, ["sign", "verify"]);
  const pub = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey)), jwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
  const e = await encryptSecret(env, VAPID_NAME, JSON.stringify({ d: jwk.d, x: jwk.x, y: jwk.y, pub: b64u(pub) }));
  // 두 요청이 동시에 만들어도 먼저 들어간 하나만 남는다. 쓰는 쪽은 언제나 다시 읽은 값을 쓴다
  await env.DB.prepare("INSERT OR IGNORE INTO settings_secrets (name, ct, iv, kv, last4, agent_readable, updated_by, updated_at) VALUES (?1,?2,?3,?4,?5,0,NULL,?6)")
    .bind(VAPID_NAME, e.ct, e.iv, e.kv, SHOWN, new Date().toISOString()).run();
}
/** → { pub: 공개키(base64url), key: 서명용 CryptoKey } 또는 null (APP_ENC_KEY 없음, 아직 안 만듦, 풀 수 없음).
 *  opts.create: 없으면 만든다. 저장된 키를 풀 수 없을 때 덮어쓰지는 않는다 (등록된 기기가 모두 못 쓰게 되므로) */
export async function vapidKeys(env, opts = {}) {
  if (!hasEncKey(env)) return null;
  const hit = keyCache.get(env.DB);
  if (hit && hit.ek === env.APP_ENC_KEY && Date.now() - hit.at < KEY_TTL) return hit;
  try {
    let row = await readKeys(env);
    if (!row && opts.create) { await makeKeys(env); row = await readKeys(env); }
    if (!row) return null;
    const j = JSON.parse(await decryptSecret(env, row)), raw = unb64u(j.pub);
    if (!raw || raw.byteLength !== 65) return null;
    const key = await crypto.subtle.importKey("jwk", { kty: "EC", crv: "P-256", d: j.d, x: j.x, y: j.y }, ES, false, ["sign"]);
    const out = { at: Date.now(), ek: env.APP_ENC_KEY, pub: j.pub, key };
    keyCache.set(env.DB, out);
    return out;
  } catch { return null; }
}

// 서명한 증명(JWT)은 푸시 서비스 주소(origin)마다 하나씩, 만료 10분 전까지 다시 쓴다 (서명도 CPU 를 쓴다)
const JWT_SEC = 12 * 3600, JWT_MAX = 50;
const jwtCache = new Map();
export async function vapidAuth(keys, endpoint, sub, now = new Date()) {
  const aud = new URL(endpoint).origin, id = `${aud}|${sub}|${keys.pub}`, sec = Math.floor(now.getTime() / 1000), hit = jwtCache.get(id);
  if (hit && hit.exp - sec > 600 && hit.exp - sec <= JWT_SEC) return hit.value;
  const exp = sec + JWT_SEC, part = (o) => b64u(enc.encode(JSON.stringify(o)));
  const head = `${part({ typ: "JWT", alg: "ES256" })}.${part({ aud, exp, sub })}`;
  const sig = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, keys.key, enc.encode(head)));
  const value = `vapid t=${head}.${b64u(sig)}, k=${keys.pub}`;
  if (jwtCache.size >= JWT_MAX) jwtCache.clear();
  jwtCache.set(id, { exp, value });
  return value;
}

// ---------------------------------------------------------------- 보내기
export const PUSH_TIMEOUT = 8000;
/** 기기 하나에 보낸다. device = { endpoint, p256dh, auth }, msg = 알림 내용(객체).
 *  opts = { site: 우리 사이트 주소(VAPID sub), ttl: 초, now, fetchImpl } → { ok, gone, hard, status }
 *    gone: 푸시 서비스가 없는 기기라고 답함(404·410) → 지운다,  hard: 다시 보내도 같을 거절(그 밖의 4xx).  주소와 내용은 로그에 남기지 않는다 */
export async function sendPush(keys, device, msg, opts = {}) {
  const now = opts.now || new Date(), to = cleanEndpoint(device.endpoint);
  if (!to) return { ok: false, gone: true, hard: true, status: "bad-endpoint" };
  try {
    const body = await encryptPayload(JSON.stringify(msg), device);
    const res = await (opts.fetchImpl || fetch)(to, {
      method: "POST", body, redirect: "manual", signal: AbortSignal.timeout(PUSH_TIMEOUT),
      headers: { authorization: await vapidAuth(keys, to, opts.site, now), "content-encoding": "aes128gcm", "content-type": "application/octet-stream", ttl: String(Math.max(60, Math.floor(opts.ttl || 3600))), urgency: "high" },
    });
    try { await res.body?.cancel(); } catch {}
    const s = res.status;
    return { ok: s >= 200 && s < 300, gone: s === 404 || s === 410, hard: s >= 300 && s < 500 && s !== 429 && s !== 408, status: s };
  } catch (e) {
    return { ok: false, gone: false, hard: false, status: String(e?.name || "error").slice(0, 40) };
  }
}
