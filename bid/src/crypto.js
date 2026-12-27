// [WS2] 암호화·해시 도구와, 관리 페이지에 저장하는 비밀값(settings_secrets)
//
// 비밀값은 AES-GCM 으로 암호화한다. 키: APP_ENC_KEY (base64 32바이트 권장. 다른 모양이면 SHA-256 으로 32바이트를 만든다).
// additionalData = utf8(name + "|" + kv) 이라 이름이나 키 버전을 바꿔 끼운 암호문은 풀리지 않는다.
// 키 바꾸기: APP_ENC_KEY_OLD = 예전 값, APP_ENC_KEY = 새 값, APP_ENC_KEY_VERSION = 예전 버전 + 1 로 넣고 배포한 뒤
//   /admin/keys 의 "모두 다시 암호화" 를 누른다. 그 뒤 APP_ENC_KEY_OLD 를 지운다.
// 전체 값은 어디로도 돌려주지 않는다. 화면에는 끝 4자리(last4)만 보인다. 에이전트에는 agent_readable=1 인 것만 준다(agent-api).

const enc = new TextEncoder(), dec = new TextDecoder();

// ---------------------------------------------------------------- 작은 도구
export const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
export const randomHex = (bytes = 16) => hex(crypto.getRandomValues(new Uint8Array(bytes)));
export async function sha256Hex(s) {
  return hex(await crypto.subtle.digest("SHA-256", typeof s === "string" ? enc.encode(s) : s));
}
export async function hmacSha256Hex(secret, msg) {
  const key = await crypto.subtle.importKey("raw", enc.encode(String(secret)), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", key, enc.encode(String(msg))));
}
// 길이가 달라도 시간 차이가 나지 않게, 두 값의 SHA-256 을 비교한다
export async function safeEqualHash(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || !a || !b) return false;
  const [x, y] = await Promise.all([sha256Hex(a), sha256Hex(b)]);
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return d === 0;
}
export const b64 = (u8) => btoa(String.fromCharCode(...u8));
export const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export const b64url = (s) => btoa(String.fromCharCode(...enc.encode(s))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export const unb64url = (s) => dec.decode(Uint8Array.from(atob(String(s).replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)));

// ---------------------------------------------------------------- 키
export const keyVersion = (env) => {
  const n = parseInt(env?.APP_ENC_KEY_VERSION, 10);
  return Number.isInteger(n) && n >= 1 && n <= 1000 ? n : 1;
};
export const hasEncKey = (env) => !!String(env?.APP_ENC_KEY || "").trim();

async function aesKey(raw) {
  let bytes = null;
  try { const b = unb64(String(raw).trim()); if (b.byteLength === 32) bytes = b; } catch {}
  if (!bytes) bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(String(raw))));
  return crypto.subtle.importKey("raw", bytes, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}
const aad = (name, kv) => enc.encode(`${name}|${kv}`);
// 끝 4자리만 남긴다. 4자 이하 값은 끝 1자리만
export const last4 = (plain) => { const s = String(plain); return s.length > 8 ? s.slice(-4) : s.length > 4 ? s.slice(-2) : s.slice(-1); };

/** 평문 → { ct, iv, kv, last4 } (base64). APP_ENC_KEY 가 없으면 예외 */
export async function encryptSecret(env, name, plain, kv = keyVersion(env)) {
  if (!hasEncKey(env)) throw new Error("APP_ENC_KEY 가 없습니다");
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: aad(name, kv) }, await aesKey(env.APP_ENC_KEY), enc.encode(String(plain)));
  return { ct: b64(new Uint8Array(ct)), iv: b64(iv), kv, last4: last4(plain) };
}
/** settings_secrets 행 → 평문. 현재 키 버전이면 APP_ENC_KEY, 아니면 APP_ENC_KEY_OLD 로 푼다. 실패하면 예외 */
export async function decryptSecret(env, row) {
  const kv = Number(row.kv) || 1;
  const raw = kv === keyVersion(env) ? env.APP_ENC_KEY : env.APP_ENC_KEY_OLD;
  if (!raw) throw new Error(`키 버전 ${kv} 를 풀 키가 없습니다`);
  const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(row.iv), additionalData: aad(row.name, kv) }, await aesKey(raw), unb64(row.ct));
  return dec.decode(pt);
}

// ---------------------------------------------------------------- 저장된 비밀값
export const SECRET_NAME_RE = /^[A-Z][A-Z0-9_]{1,47}$/;
// 관리 페이지에서 고르기 쉽게 보여 주는 이름 (다른 이름도 규칙만 맞으면 넣을 수 있다)
export const KNOWN_SECRETS = {
  ANTHROPIC_API_KEY: { label: "Anthropic API 키 (AI 제안서)", agent: true },
  BIZINFO_KEY: { label: "기업마당 API 키 (지원사업)", agent: true },
  LH_SERVICE_KEY: { label: "LH 공고 API 키 (비우면 조달청 키 사용)", agent: true },
  D2B_SERVICE_KEY: { label: "국방전자조달 API 키 (비우면 조달청 키 사용)", agent: true },
  KOGAS_SERVICE_KEY: { label: "가스공사 API 키 (비우면 조달청 키 사용)", agent: true },
  KWATER_SERVICE_KEY: { label: "수자원공사 API 키 (비우면 조달청 키 사용)", agent: true },
};

// 서버가 스스로 만들어 이 표에 두는 값 (이름 → 관리 화면의 설명). 사람이 넣거나 에이전트에 내주지 않는다. 지우기만 된다
export const SERVER_SECRETS = { VAPID_KEYS: "바로 알림(휴대폰·PC)의 서명 키. 지우면 켜 둔 기기가 모두 다시 켜야 합니다" };

/** 저장. 이미 있으면 바꾼다. → { name, last4 } */
export async function putSecret(env, name, plain, { agentReadable = false, userId = null } = {}) {
  if (!SECRET_NAME_RE.test(String(name))) throw new Error("이름은 영문 대문자·숫자·밑줄만 씁니다");
  if (Object.hasOwn(SERVER_SECRETS, name)) throw new Error("서버가 만드는 값이라 직접 넣을 수 없습니다");
  const v = String(plain ?? "").trim();
  if (!v || v.length > 4096) throw new Error("값이 비었거나 너무 깁니다");
  const e = await encryptSecret(env, name, v);
  await env.DB.prepare(`INSERT INTO settings_secrets (name, ct, iv, kv, last4, agent_readable, updated_by, updated_at) VALUES (?1,?2,?3,?4,?5,?6,?7,?8)
    ON CONFLICT(name) DO UPDATE SET ct=?2, iv=?3, kv=?4, last4=?5, agent_readable=?6, updated_by=?7, updated_at=?8`)
    .bind(name, e.ct, e.iv, e.kv, e.last4, agentReadable ? 1 : 0, userId, new Date().toISOString()).run();
  return { name, last4: e.last4 };
}
export async function setAgentReadable(env, name, on) {
  if (on && Object.hasOwn(SERVER_SECRETS, name)) return false;
  const r = await env.DB.prepare("UPDATE settings_secrets SET agent_readable=? WHERE name=?").bind(on ? 1 : 0, name).run();
  return !!r.meta?.changes;
}
export async function deleteSecret(env, name) {
  const r = await env.DB.prepare("DELETE FROM settings_secrets WHERE name=?").bind(name).run();
  return !!r.meta?.changes;
}
/** 값 없이 목록만: [{ name, last4, kv, agent_readable, updated_at, updated_by }] (테이블이 없으면 []) */
export async function listSecrets(env) {
  try {
    const { results } = await env.DB.prepare("SELECT name, last4, kv, agent_readable, updated_by, updated_at FROM settings_secrets ORDER BY name").all();
    return results;
  } catch { return []; }
}
/** 평문 하나. 없거나 풀 수 없으면 null (기능은 꺼진 상태로 동작) */
export async function getSecret(env, name) {
  try {
    const row = await env.DB.prepare("SELECT name, ct, iv, kv FROM settings_secrets WHERE name=?").bind(name).first();
    return row ? await decryptSecret(env, row) : null;
  } catch { return null; }
}
/** 관리 페이지 값 → 없으면 같은 이름의 Worker 비밀값(env) → 없으면 null. 다른 워크스트림은 이 함수로 키를 읽는다 */
export async function secretOrEnv(env, name) {
  return (await getSecret(env, name)) || (typeof env?.[name] === "string" && env[name].trim() ? env[name].trim() : null);
}
/** 에이전트에 줄 값: agent_readable=1 인 것만 { name: 평문 } */
export async function agentSecrets(env) {
  const out = {};
  try {
    const { results } = await env.DB.prepare("SELECT name, ct, iv, kv FROM settings_secrets WHERE agent_readable=1").all();
    for (const r of results) { if (Object.hasOwn(SERVER_SECRETS, r.name)) continue; try { out[r.name] = await decryptSecret(env, r); } catch {} }
  } catch {}
  return out;
}
/** 지금 키 버전이 아닌 행을 모두 다시 암호화한다. → { done, failed } */
export async function reencryptAll(env) {
  const kv = keyVersion(env);
  let done = 0, failed = 0;
  const { results } = await env.DB.prepare("SELECT * FROM settings_secrets WHERE kv <> ?").bind(kv).all();
  for (const r of results) {
    try {
      const e = await encryptSecret(env, r.name, await decryptSecret(env, r), kv);
      await env.DB.prepare("UPDATE settings_secrets SET ct=?, iv=?, kv=? WHERE name=?").bind(e.ct, e.iv, e.kv, r.name).run();
      done++;
    } catch { failed++; }
  }
  return { done, failed };
}
