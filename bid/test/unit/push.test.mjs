// [바로 알림] 휴대폰·PC 바로 알림: 암호화(RFC 8291)·서명(RFC 8292), 서버 키, 주소 확인, 기기 켜기·지우기·시험, 매시 발송(조건·밤 시간·몫·실패), 화면·문구, 삭제
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import nodeCrypto from "node:crypto";
import worker from "../../src/index.js";
import { makeEnv, makeCtx, read, D1 } from "./db.mjs";
import { b64u, unb64u, cleanEndpoint, cleanKeys, encryptPayload, PLAIN_MAX, vapidKeys, vapidAuth, sendPush, VAPID_NAME } from "../../src/webpush.js";
import { SW_JS, DEVICE_MAX, FAIL_MAX, FAIL_HARD, PUSH_WHEN } from "../../src/features/push.js";
import { sendPushes, messageOf, quietHours, ttlUntilNight, mayMatch, hayOf, PUSH_CALLS, PUSH_JUDGE, PUSH_FRESH } from "../../src/push-send.js";
import { hourly2, BASIS_CALLS, HOURLY2_CRON } from "../../src/hourly2.js";
import { matches, sendDigests } from "../../src/alerts.js";
import { APP_JS, ALERT_GETS, alertGets } from "../../src/pages.js";
import { packChange } from "../../src/collect/diff.js";
import { agentSecrets, putSecret, setAgentReadable } from "../../src/crypto.js";
import { cspFor } from "../../src/http.js";
import { keysPage } from "../../src/admin-pages.js";
import { keyStates } from "../../src/admin-billing.js";
import { invalidateHas } from "../../src/has.js";

const O = "http://127.0.0.1:8790", ENC = "dGVzdC1rZXktMzItYnl0ZXMtZm9yLWRldi1vbmx5ISE=";
const LOCAL = { SITE_URL: O, APP_ENC_KEY: ENC, G2B_MOCK: "1", EMAIL_MOCK: "1", PAYAPP_MOCK: "1", KAKAO_MOCK: "1", GOOGLE_MOCK: "1", AI_MOCK: "1" };
// 발송 시험은 실제 전송 코드를 지난다 (목 모드 아님). 바깥으로 나가는 호출은 pushFetch 로 바꿔 끼운다
const LIVE = { SITE_URL: "https://ai-bidscan.com/", APP_ENC_KEY: ENC };
const ID = (c) => c.repeat(32);
const H = 3600e3, NOW = new Date("2026-12-15T04:25:00Z"); // 12-15(화) 13:25 한국 시각
const kst = (d) => new Date(d.getTime() + 9 * H).toISOString().slice(0, 19).replace("T", " ");
const at = (hours, t = NOW) => new Date(t.getTime() + hours * H);
const NOWORDS = /실시간|예측|추천|낙찰 확률/;

async function call(env, path, init = {}) {
  const ctx = makeCtx();
  const res = await worker.fetch(new Request(O + path, { redirect: "manual", ...init, headers: { "user-agent": "Mozilla/5.0 unit", ...(init.headers || {}) } }), env, ctx);
  await ctx.done();
  return res;
}
const get = async (env, path, headers = {}) => { const res = await call(env, path, { headers }); return { res, h: await res.text() }; };
const post = async (env, path, body, headers = {}) => { const res = await call(env, path, { method: "POST", headers: { "content-type": "application/json", origin: O, ...headers }, body: JSON.stringify(body) }); return { res, j: await res.json().catch(() => ({})) }; };
const form = (env, path, fields, headers = {}) => call(env, path, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", origin: O, ...headers }, body: new URLSearchParams(fields).toString() });

// 브라우저 역할: 구독 열쇠를 만들고 받은 알림을 푼다 (node:crypto 로 따로 구현해 webpush.js 와 코드를 나누지 않는다)
function browser(n, host = "https://fcm.googleapis.com/fcm/send/") {
  const ecdh = nodeCrypto.createECDH("prime256v1"); ecdh.generateKeys();
  const auth = nodeCrypto.randomBytes(16), pub = ecdh.getPublicKey();
  const open = (body) => {
    const buf = Buffer.from(body), salt = buf.subarray(0, 16), rs = buf.readUInt32BE(16), idlen = buf[20], as = buf.subarray(21, 21 + idlen), ct = buf.subarray(21 + idlen);
    assert.equal(rs, 4096); assert.equal(idlen, 65);
    const hk = (ikm, s, info, len) => Buffer.from(nodeCrypto.hkdfSync("sha256", ikm, s, info, len));
    const ikm = hk(ecdh.computeSecret(as), auth, Buffer.concat([Buffer.from("WebPush: info\0"), pub, as]), 32);
    const d = nodeCrypto.createDecipheriv("aes-128-gcm", hk(ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16), hk(ikm, salt, Buffer.from("Content-Encoding: nonce\0"), 12));
    d.setAuthTag(ct.subarray(ct.length - 16));
    const plain = Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()]);
    assert.equal(plain.at(-1), 2, "last-record delimiter");
    return plain.subarray(0, -1).toString("utf8");
  };
  return { endpoint: `${host}device-${n}`, p256dh: pub.toString("base64url"), auth: auth.toString("base64url"), open };
}
/** 푸시 서비스 역할: 기기 주소마다 정한 응답을 돌려주고 받은 것을 적는다 */
function service(status = () => 201) {
  const got = [];
  return { got, pushFetch: async (url, init) => { got.push({ url: String(url), init, body: init.body }); const s = status(String(url)); if (s instanceof Error) throw s; return new Response(null, { status: s }); } };
}
const insert = (env, table, o) => { const k = Object.keys(o); env.DB.q(`INSERT INTO ${table} (${k.join(",")}) VALUES (${k.map(() => "?").join(",")})`, ...k.map((x) => o[x])); };
const addSub = (env, id, o = {}) => insert(env, "subs", { id, email: `${id.slice(0, 3)}@example.com`, keywords: "청소", confirmed: 1, paid_until: "2099-01-01T00:00:00.000Z", created_at: "2026-12-01T00:00:00.000Z", push_mark: at(-1).toISOString(), ...o });
const addDev = (env, sub, b, o = {}) => insert(env, "push_subs", { sub_id: sub, endpoint_hash: nodeCrypto.createHash("sha256").update(b.endpoint).digest("hex"), endpoint: b.endpoint, p256dh: b.p256dh, auth: b.auth, created_at: "2026-12-01T00:00:00.000Z", ...o });
const addBid = (env, no, seen, o = {}) => {
  const ord = o.ord || "000";
  insert(env, "bids", { id: `${no}-${ord}`, no, ord, kind: "용역", name: `${no} 청사 청소 용역`, org: "기관", dminstt: "구청", category: "", ntce_kind: "등록공고", presmpt: 30000000, ntce_dt: kst(seen), clse_dt: "2026-12-30 18:00:00", openg_dt: "2026-12-30 19:00:00", regions: "", first_seen: kst(seen), updated_at: "t", ...o });
};
const sub = (env, id) => env.DB.q("SELECT * FROM subs WHERE id=?", id)[0];
const devs = (env) => env.DB.q("SELECT * FROM push_subs ORDER BY id");
const cursor = (env) => env.DB.q("SELECT v FROM meta WHERE k='push_cursor'")[0]?.v ?? null;
/** 구독 하나 + 기기 하나가 있는 발송 시험용 환경 */
async function ready(o = {}, vars = {}) {
  const env = makeEnv({ vars: { ...LIVE, ...vars } }), b = browser(1);
  assert.ok(await vapidKeys(env, { create: true }));
  addSub(env, ID("a"), o); addDev(env, ID("a"), b);
  return { env, b };
}
const meter = (env) => {
  const n = { d1: 0 };
  const p = env.DB.prepare.bind(env.DB), b = env.DB.batch.bind(env.DB);
  const wrap = (st) => { for (const k of ["first", "all", "run"]) { const f = st[k].bind(st); st[k] = (...x) => { n.d1++; return f(...x); }; } const bd = st.bind.bind(st); st.bind = (...x) => wrap(bd(...x)); return st; };
  env.DB.prepare = (q) => wrap(p(q));
  env.DB.batch = (l) => { n.d1++; return b(l); };
  return n;
};

// ---------------------------------------------------------------- 암호화·서명
test("aes128gcm: the RFC 8291 Appendix A example comes out byte for byte", async () => {
  const pub = "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8", raw = unb64u(pub), EC = { name: "ECDH", namedCurve: "P-256" };
  const jwk = { kty: "EC", crv: "P-256", x: b64u(raw.slice(1, 33)), y: b64u(raw.slice(33)) };
  const pair = { publicKey: await crypto.subtle.importKey("jwk", jwk, EC, true, []), privateKey: await crypto.subtle.importKey("jwk", { ...jwk, d: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw" }, EC, true, ["deriveBits"]) };
  const out = await encryptPayload("When I grow up, I want to be a watermelon",
    { p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4", auth: "BTBZMqHH6r4Tts7J_aSIgg" }, { pair, salt: unb64u("DGv6ra1nlYgDCS1FRnbzlw") });
  assert.equal(b64u(out), "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN");
});

test("aes128gcm: only the browser's own key opens it; a new salt and key pair every time; too long a message is refused", async () => {
  const b = browser(1), msg = JSON.stringify({ t: "새 공고 2건", b: "청사 청소 용역 외 1건", u: "/manage" });
  const [x, y] = [await encryptPayload(msg, b), await encryptPayload(msg, b)];
  assert.equal(b.open(x), msg); assert.equal(b.open(y), msg);
  assert.notDeepEqual(x.slice(0, 16), y.slice(0, 16)); assert.notDeepEqual(x.slice(21, 86), y.slice(21, 86));
  assert.throws(() => browser(2).open(x));
  const max = await encryptPayload("x".repeat(PLAIN_MAX), b);
  assert.equal(max.byteLength, 4096, "never over the 4096 bytes that push services accept"); assert.equal(b.open(max).length, PLAIN_MAX);
  await assert.rejects(encryptPayload("x".repeat(PLAIN_MAX + 1), b));
});

test("VAPID: ES256 token for the push service's origin, sub = the site address, 12 hours, reused until shortly before it ends", async () => {
  const env = makeEnv({ vars: LIVE }), k = await vapidKeys(env, { create: true }), now = new Date("2026-12-15T04:00:00Z"), ep = "https://fcm.googleapis.com/fcm/send/abc";
  const h = await vapidAuth(k, ep, "https://ai-bidscan.com", now), [, t, pub] = /^vapid t=([^,]+), k=(.+)$/.exec(h);
  const [head, claims, sig] = t.split("."), J = (s) => JSON.parse(Buffer.from(s, "base64url").toString());
  assert.deepEqual(J(head), { typ: "JWT", alg: "ES256" });
  assert.deepEqual(J(claims), { aud: "https://fcm.googleapis.com", exp: now.getTime() / 1000 + 12 * 3600, sub: "https://ai-bidscan.com" });
  assert.equal(pub, k.pub);
  const key = await crypto.subtle.importKey("raw", unb64u(pub), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
  assert.ok(await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, key, unb64u(sig), new TextEncoder().encode(`${head}.${claims}`)));
  assert.equal(await vapidAuth(k, "https://fcm.googleapis.com/fcm/send/other", "https://ai-bidscan.com", at(11, now)), h, "one token per push origin");
  assert.notEqual(await vapidAuth(k, "https://web.push.apple.com/x", "https://ai-bidscan.com", now), h);
  assert.notEqual(await vapidAuth(k, ep, "https://ai-bidscan.com", at(11.9, now)), h, "renewed before it runs out");
});

test("server key: made once, encrypted, race-safe, never shown; without APP_ENC_KEY nothing is made; an unreadable key is not overwritten", async () => {
  const none = makeEnv({ vars: { SITE_URL: "https://x.kr" } });
  assert.equal(await vapidKeys(none, { create: true }), null);
  assert.equal(none.DB.q("SELECT COUNT(*) AS n FROM settings_secrets")[0].n, 0);

  const env = makeEnv({ vars: LIVE });
  assert.equal(await vapidKeys(env), null, "reading alone does not create it");
  // 같은 DB 를 쓰는 실행 단위 둘 (메모리에 둔 값을 나누지 않게 DB 껍데기를 따로 만든다)
  const units = [0, 1, 2].map(() => ({ ...env, DB: new D1(env.DB.sync) }));
  const got = await Promise.all(units.map((u) => vapidKeys(u, { create: true })));
  assert.equal(new Set(got.map((x) => x.pub)).size, 1, "everyone uses the key that was stored first");
  const rows = env.DB.q("SELECT * FROM settings_secrets");
  assert.equal(rows.length, 1);
  assert.deepEqual([rows[0].name, rows[0].last4, rows[0].agent_readable], [VAPID_NAME, "자동", 0]);
  assert.ok(!JSON.stringify(rows).includes(got[0].pub), "stored encrypted");
  assert.equal(unb64u(got[0].pub).byteLength, 65);
  await assert.rejects(crypto.subtle.exportKey("jwk", got[0].key), "the signing key in memory cannot be exported");
  // PC 에이전트나 관리 화면으로 나가지 않는다
  assert.equal(await setAgentReadable(env, VAPID_NAME, true), false);
  env.DB.q("UPDATE settings_secrets SET agent_readable=1");
  assert.deepEqual(await agentSecrets(env), {});
  await assert.rejects(putSecret(env, VAPID_NAME, "x".repeat(20)));

  const lost = { ...env, DB: new D1(env.DB.sync), APP_ENC_KEY: "another-key-material" };
  assert.equal(await vapidKeys(lost, { create: true }), null);
  assert.deepEqual(env.DB.q("SELECT ct FROM settings_secrets"), [{ ct: rows[0].ct }]);
});

test("admin keys page: the server-made key can only be deleted, and the page says what that does", () => {
  const row = (name) => ({ name, last4: "자동", agent_readable: 0, kv: 1, updated_at: "2026-12-15T00:00:00.000Z" });
  const cells = (name) => { const env = { USER: { id: 1, csrf: "x" } }, h = keysPage(env, new URL(`${O}/admin/keys`), { secrets: [row(name)], states: keyStates(env, [row(name)]), hasKey: true, kv: 1, fetches: [] }), i = h.indexOf(`<td class="code">${name}`); return h.slice(i, h.indexOf("</tr>", i)); };
  const own = cells(VAPID_NAME), other = cells("RESEND_API_KEY");
  assert.ok(own.includes("지우면 켜 둔 기기가 모두 다시 켜야 합니다") && own.includes('value="delete"') && !own.includes('value="readable"'));
  assert.ok(other.includes('value="readable"') && !other.includes("바로 알림"));
});

test("push addresses: only https addresses of known push services; key shapes are checked", async () => {
  for (const ok of ["https://fcm.googleapis.com/fcm/send/abc:DEF-1_2", "https://updates.push.services.mozilla.com/wpush/v2/gAAA", "https://web.push.apple.com/QKx", "https://wns2-par02p.notify.windows.com/w/?token=BQY%2ba"]) assert.equal(cleanEndpoint(ok), ok);
  for (const bad of ["http://fcm.googleapis.com/fcm/send/abc", "https://127.0.0.1/fcm/send/abcdef", "https://localhost/aaaaaaaaaaaaaa", "https://169.254.169.254/latest/meta-data", "https://evil.com/fcm.googleapis.com/x", "https://fcm.googleapis.com.evil.com/abc",
    "https://evilfcm.googleapis.com/abcdefgh", "https://push.apple.com.evil.kr/abcdef", "https://evilpush.apple.com/abcdefgh", "https://fcm.googleapis.com:8443/fcm/send/abc", "https://u:p@fcm.googleapis.com/fcm/send/abc", "https://fcm.googleapis.com@evil.com/abcdef",
    "https://fcm.googleapis.com/", "https://fcm.googleapis.com/a#b-long-enough", "https://fcm.googleapis.com/a b c d e f", `https://fcm.googleapis.com/${"a".repeat(1100)}`, "", null, 5, {}, ["https://fcm.googleapis.com/fcm/send/abc"]]) assert.equal(cleanEndpoint(bad), "", String(bad).slice(0, 60));
  const b = browser(1);
  assert.deepEqual(await cleanKeys(b.p256dh, b.auth), { p256dh: b.p256dh, auth: b.auth });
  assert.deepEqual(await cleanKeys(`${Buffer.from(b.p256dh, "base64url").toString("base64")}`, b.auth), { p256dh: b.p256dh, auth: b.auth }, "plain base64 is normalised");
  const off = Buffer.from(b.p256dh, "base64url"); off[40] ^= 1;
  for (const [p, a] of [["", b.auth], [b.p256dh, ""], [b.p256dh.slice(0, -4), b.auth], [b.p256dh, `${b.auth}AA`], [off.toString("base64url"), b.auth], ["!".repeat(87), b.auth], [null, null], [{}, []]]) assert.equal(await cleanKeys(p, a), null);
});

test("sendPush: standard headers, no redirects, and what each answer means", async () => {
  const env = makeEnv({ vars: LIVE }), k = await vapidKeys(env, { create: true }), b = browser(1), msg = { t: "a", b: "b", u: "/manage" };
  const go = (st) => { const s = service(() => st); return sendPush(k, b, msg, { site: "https://ai-bidscan.com", ttl: 3600, fetchImpl: s.pushFetch }).then((r) => ({ r, got: s.got })); };
  const { r, got } = await go(201);
  assert.deepEqual(r, { ok: true, gone: false, hard: false, status: 201 });
  const { url, init } = got[0], h = new Headers(init.headers);
  assert.equal(url, b.endpoint); assert.equal(init.method, "POST"); assert.equal(init.redirect, "manual"); assert.ok(init.signal);
  assert.deepEqual([h.get("content-encoding"), h.get("ttl"), h.get("urgency")], ["aes128gcm", "3600", "high"]);
  assert.match(h.get("authorization"), /^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=[\w-]+$/);
  assert.deepEqual(JSON.parse(b.open(init.body)), msg);
  const kind = async (st) => { const x = (await go(st)).r; return [x.ok, x.gone, x.hard]; };
  for (const s of [404, 410]) assert.deepEqual(await kind(s), [false, true, true], String(s));
  for (const s of [301, 400, 401, 403, 413]) assert.deepEqual(await kind(s), [false, false, true], String(s));
  for (const s of [429, 500, 503, new TypeError("network")]) assert.deepEqual(await kind(s), [false, false, false], String(s));
  const bad = service(); // 표에 이상한 주소가 있어도 부르지 않는다
  assert.equal((await sendPush(k, { ...b, endpoint: "https://127.0.0.1/x-long-enough" }, msg, { site: "https://x.kr", fetchImpl: bad.pushFetch })).gone, true);
  assert.equal(bad.got.length, 0);
});

// ---------------------------------------------------------------- 켜기·지우기·시험
test("turning on for alert B in a browser bound to alert A: the cookie moves to B, so a tapped notification opens B; the page says so", async () => {
  const env = makeEnv({ vars: LOCAL }), a = ID("a"), b = ID("b"), dev = browser(1), keys = { endpoint: dev.endpoint, p256dh: dev.p256dh, auth: dev.auth }, mine = { cookie: `__Host-m=${a}` };
  addSub(env, a, { push_mark: null }); addSub(env, b, { push_mark: null });
  const on = await post(env, `/api/sub/${b}/push`, keys, mine), ck = on.res.headers.get("set-cookie");
  assert.deepEqual(on.j, { ok: true, moved: false, bound: true });
  assert.ok(ck.startsWith(`__Host-m=${b};`) && /HttpOnly/i.test(ck) && /Secure/i.test(ck));
  const open = await call(env, "/manage", { headers: { cookie: ck.split(";")[0] } });
  assert.deepEqual([open.status, open.headers.get("location")], [303, `/manage/${b}`], "what a tap on the notification opens");
  const { h } = await get(env, `/manage/${b}?push=on&b=1`, { cookie: ck.split(";")[0] });
  assert.ok(h.includes("다른 알림에 연결되어 있던 이 브라우저의 서류함·투찰 장부 버튼도 이제 이 알림으로 열립니다"));
  assert.ok(!(await get(env, `/manage/${b}?push=on`)).h.includes("다른 알림에 연결되어 있던"));
  // 쿠키가 없던 브라우저도 심는다. 화면의 버튼이 아닌 요청(Origin 없음)은 쿠키를 바꾸지 않는다
  const fresh = await post(env, `/api/sub/${b}/push`, keys);
  assert.ok(fresh.res.headers.get("set-cookie").startsWith(`__Host-m=${b};`)); assert.equal(fresh.j.bound, false);
  const bare = await call(env, `/api/sub/${a}/push`, { method: "POST", headers: { "content-type": "application/json", ...mine, cookie: `__Host-m=${b}` }, body: JSON.stringify(keys) });
  assert.equal(bare.headers.get("set-cookie"), null);
  assert.equal((await post(env, `/api/sub/${a}/push`, keys, { origin: "https://evil.example" })).res.headers.get("set-cookie"), null);
  // 개인정보 안내에도 이 쿠키가 하는 일을 적는다
  const terms = (await get(env, "/terms")).h;
  assert.ok(terms.includes("관리 주소 쿠키") && terms.includes("바로 알림을 눌러 들어올 때") && terms.includes("이 기기에서 바로 알림을 켜면 그 알림의 쿠키로 바뀝니다"));
});

test("기초금액 is promised in the push texts only while base amounts are really collected (has.basis)", async () => {
  const env = makeEnv({ vars: LOCAL }), id = ID("a");
  addSub(env, id);
  const set = (basis) => { env.DB.q("INSERT INTO meta (k,v) VALUES ('has',?1) ON CONFLICT(k) DO UPDATE SET v=?1", JSON.stringify({ basis })); invalidateHas(); };
  const texts = async () => {
    const card = /<section[^>]*id="push-card"[\s\S]*?<\/section>/.exec((await get(env, `/manage/${id}`)).h)[0];
    const sv = /<p>[^<]*<a href="[^"]*" id="push-link"/.exec((await get(env, `/manage/${id}/saved`)).h)[0];
    const get1 = (await get(env, "/alerts")).h.split("\n").find((l) => l.includes("<b>휴대폰·PC 바로 알림</b>"));
    return [card, sv, get1];
  };
  try {
    set(false);
    for (const t of await texts()) assert.ok(/정정·취소/.test(t) && !t.includes("기초금액"), t);
    set(true);
    for (const t of await texts()) assert.ok(t.includes("기초금액 공개"), t);
  } finally { invalidateHas(); }
});

test("turning on: stores the device, sets push_mark only for the first one, same browser updates, at most 5, and the page lists them", async () => {
  const env = makeEnv({ vars: LOCAL }), id = ID("a"), api = `/api/sub/${id}/push`;
  addSub(env, id, { push_mark: null });
  const t0 = new Date().toISOString(), b = browser(1);
  const a = await post(env, api, { endpoint: b.endpoint, p256dh: b.p256dh, auth: b.auth });
  assert.equal(a.res.status, 200); assert.deepEqual(a.j, { ok: true, moved: false, bound: false }); assert.match(a.res.headers.get("cache-control"), /no-store/);
  const mark = sub(env, id).push_mark;
  assert.ok(mark >= t0, "only news from now on");
  const [d] = devs(env);
  assert.deepEqual([d.sub_id, d.endpoint, d.p256dh, d.auth, d.fails, d.last_ok], [id, b.endpoint, b.p256dh, b.auth, 0, null]);
  assert.equal(d.endpoint_hash, nodeCrypto.createHash("sha256").update(b.endpoint).digest("hex"));

  env.DB.q("UPDATE subs SET push_mark='2026-12-01T00:00:00.000Z'"); env.DB.q("UPDATE push_subs SET fails=3");
  const again = { ...browser(9), endpoint: b.endpoint };
  await post(env, api, { endpoint: b.endpoint, p256dh: again.p256dh, auth: again.auth });
  assert.deepEqual(devs(env).map((x) => [x.p256dh, x.fails]), [[again.p256dh, 0]], "same browser: one row, new keys");
  assert.equal(sub(env, id).push_mark, "2026-12-01T00:00:00.000Z", "a live device was there: waiting news is not skipped");

  for (let i = 2; i <= DEVICE_MAX; i++) assert.equal((await post(env, api, browser(i, "https://web.push.apple.com/"))).res.status, 200);
  const six = await post(env, api, browser(6));
  assert.equal(six.res.status, 409); assert.match(six.j.error, /5대까지/); assert.equal(devs(env).length, DEVICE_MAX);
  assert.equal((await post(env, api, b)).res.status, 200, "a listed browser can still renew");

  const { h } = await get(env, `/manage/${id}`);
  assert.ok(h.includes("바로 알림 (휴대폰·PC)") && h.includes("5대 / 최대 5대") && h.includes(PUSH_WHEN));
  assert.ok(h.includes(`data-dev="${d.endpoint_hash.slice(0, 16)}"`) && h.includes("애플 기기") && h.includes("시험 알림 보내기"));
  assert.ok(!h.includes(b.endpoint) && !h.includes(b.auth), "addresses and keys are not printed");
  assert.equal(h.match(/data-key="([^"]+)"/)[1], (await vapidKeys(env)).pub);
  assert.ok(!NOWORDS.test(h));

  // 한 기기는 구독 하나에만: 다른 구독에서 켜면 옮겨 간다
  addSub(env, ID("b"));
  const mv = await post(env, `/api/sub/${ID("b")}/push`, b);
  assert.deepEqual(mv.j, { ok: true, moved: true, bound: false });
  assert.deepEqual(env.DB.q("SELECT sub_id, COUNT(*) AS n FROM push_subs GROUP BY sub_id ORDER BY sub_id"), [{ sub_id: ID("a"), n: 4 }, { sub_id: ID("b"), n: 1 }]);
});

test("turning on is refused: bad address or keys, other origins, unknown/unconfirmed/expired subs; other methods do nothing", async () => {
  const env = makeEnv({ vars: LOCAL }), id = ID("a"), b = browser(1), n = () => devs(env).length;
  addSub(env, id); addSub(env, ID("b"), { confirmed: 0 }); addSub(env, ID("c"), { paid_until: "2026-01-01T00:00:00.000Z" });
  for (const bad of [{}, { ...b, endpoint: "https://evil.com/hook/aaaaaaaa" }, { ...b, endpoint: "http://169.254.169.254/latest/meta" }, { ...b, auth: "AAAA" }, { ...b, p256dh: "BAAA" }, { ...b, endpoint: [b.endpoint] }, null])
    assert.equal((await post(env, `/api/sub/${id}/push`, bad)).res.status, 400);
  assert.equal((await post(env, `/api/sub/${id}/push`, b, { origin: "https://evil.com" })).res.status, 403);
  assert.equal((await post(env, `/api/sub/${ID("9")}/push`, b)).res.status, 404);
  assert.equal((await post(env, `/api/sub/${ID("b")}/push`, b)).res.status, 404);
  assert.equal((await post(env, `/api/sub/${ID("c")}/push`, b)).res.status, 403);
  assert.equal((await get(env, `/api/sub/${id}/push`)).res.status, 404);
  assert.equal(n(), 0);
  // 요청 횟수: IP 마다 10분에 60번
  const ip = { "cf-connecting-ip": "203.0.113.7" };
  let last = 0;
  for (let i = 0; i < 61; i++) last = (await post(env, `/api/sub/${ID("9")}/push`, b, ip)).res.status;
  assert.equal(last, 429);
});

test("without APP_ENC_KEY the feature is hidden everywhere: no card, no route, no promise", async () => {
  const env = makeEnv({ vars: { ...LOCAL, APP_ENC_KEY: "" } }), id = ID("a");
  addSub(env, id); insert(env, "saved_bids", { sub_id: id, bid_no: "S1", created_at: "2026-12-01T00:00:00.000Z" });
  for (const p of [`/manage/${id}`, `/manage/${id}/saved`, "/alerts", `/unsubscribe/${id}`]) assert.ok(!(await get(env, p)).h.includes("바로 알림"), p);
  assert.equal((await post(env, `/api/sub/${id}/push`, browser(1))).res.status, 404);
  assert.deepEqual(await sendPushes(env, { now: NOW }), { off: "key" });
  assert.ok(!alertGets(env).includes("바로 알림") && alertGets({ APP_ENC_KEY: ENC }).includes("휴대폰·PC 바로 알림"));
  // 표가 아직 없으면(마이그레이션 전) 카드만 빠지고 관리 페이지는 열린다
  const old = makeEnv({ vars: LOCAL });
  addSub(old, id); old.DB.sync.exec("DROP TABLE push_subs");
  const { res, h } = await get(old, `/manage/${id}`);
  assert.equal(res.status, 200); assert.ok(!h.includes('id="push-card"'));
});

test("removing a device: from the list or from this browser, only one's own, also after the paid period; the test notice goes to live devices and is limited", async () => {
  const env = makeEnv({ vars: LOCAL }), id = ID("a"), [b1, b2, b3] = [1, 2, 3].map((n) => browser(n));
  addSub(env, id); addSub(env, ID("b"));
  addDev(env, id, b1); addDev(env, id, b2, { fails: FAIL_MAX }); addDev(env, ID("b"), b3);
  const t = await form(env, `/api/sub/${id}/push-test`, {});
  assert.equal(t.status, 303); assert.equal(t.headers.get("location"), `/manage/${id}?push=test&n=1&f=0#push-card`);
  assert.deepEqual(env.DB.q("SELECT to_email, subject, status FROM outbox"), [{ to_email: "push:1", subject: "시험 알림", status: "mock" }], "mock mode sends nothing out; stopped devices are skipped");
  assert.ok(devs(env)[0].last_ok);
  assert.ok((await get(env, `/manage/${id}?push=test&n=1&f=0`)).h.includes("시험 알림을 1대에 보냈습니다"));
  assert.ok(!(await get(env, `/manage/${id}?push=<script>&n=9999`)).h.includes('role="status">시험'));
  for (let i = 0; i < 2; i++) await form(env, `/api/sub/${id}/push-test`, {});
  assert.equal((await form(env, `/api/sub/${id}/push-test`, {})).status, 429, "3 in 10 minutes");

  assert.equal((await form(env, `/api/sub/${id}/push-del`, { id: "3" })).status, 303);
  assert.equal(devs(env).length, 3, "another sub's device stays");
  env.DB.q("UPDATE subs SET paid_until='2026-01-01T00:00:00.000Z' WHERE id=?", id);
  const h = (await get(env, `/manage/${id}`)).h;
  assert.ok(h.includes("이용 기간이 끝나 바로 알림을 보내지 않습니다") && !h.includes('id="push-on"') && h.includes("멈췄습니다") && h.includes("이 기기 지우기"));
  await form(env, `/api/sub/${id}/push-del`, { id: "2" });
  assert.equal((await post(env, `/api/sub/${id}/push-del`, { endpoint: b1.endpoint })).j.ok, true);
  assert.deepEqual(devs(env).map((d) => d.sub_id), [ID("b")]);
  assert.equal((await form(env, `/api/sub/${id}/push-del`, { id: "x" })).status, 400);
});

test("the test notice through the real sending path: a vanished device is deleted, a refusing one gets a mark", async () => {
  const env = makeEnv({ vars: { SITE_URL: "https://ai-bidscan.com", APP_ENC_KEY: ENC } }), id = ID("a"), l = [1, 2, 3].map((n) => browser(n));
  addSub(env, id); l.forEach((b) => addDev(env, id, b));
  const s = service((u) => (u.endsWith("-2") ? 410 : u.endsWith("-3") ? 403 : 201)), keep = globalThis.fetch;
  globalThis.fetch = s.pushFetch;
  try {
    const { j } = await post(env, `/api/sub/${id}/push-test`, {});
    assert.deepEqual(j, { ok: true, sent: 1, failed: 2 });
  } finally { globalThis.fetch = keep; }
  assert.deepEqual(devs(env).map((d) => [d.id, d.fails]), [[1, 0], [3, FAIL_HARD]]);
  assert.equal(JSON.parse(l[0].open(s.got[0].body)).t, "시험 알림");
  assert.ok(!l[0].open(s.got[0].body).includes(id));
});

// ---------------------------------------------------------------- 매시 발송
test("hourly send: one notification per sub with the new matching notices since push_mark; the mail's own state is untouched", async () => {
  const { env, b } = await ready({ last_sent: at(-6).toISOString(), closing_upto: "x", sent_bids: 4 });
  addDev(env, ID("a"), browser(2));
  addBid(env, "OLD", at(-2)); addBid(env, "N1", at(-0.3)); addBid(env, "N2", at(-0.3), { clse_dt: "2026-12-18 18:00:00" }); addBid(env, "X", at(-0.3), { name: "도로 포장 공사" });
  addBid(env, "P", at(-0.3), { name: "청소 가상 입찰 연습" }); addBid(env, "Z", at(-0.3), { src: "bizinfo" }); addBid(env, "E", at(-0.3), { clse_dt: kst(at(-0.1)) });
  const s = service(), r = await sendPushes(env, { now: NOW, pushFetch: s.pushFetch });
  assert.deepEqual(r, { subs: 1, sent: 1, devices: 2, failed: 0, gone: 0, carried: 0 });
  const msg = JSON.parse(b.open(s.got[0].body));
  assert.deepEqual(msg, { t: "새 공고 2건", b: "N2 청사 청소 용역 외 1건", u: `/manage?since=${Math.floor(at(-1).getTime() / 60e3)}` });
  assert.ok(!JSON.stringify(msg).includes(ID("a")), "the management id is a secret and is never sent");
  assert.equal(new Headers(s.got[0].init.headers).get("ttl"), String(7.5 * 3600 + 300), "kept by the push service only until 21:00");
  const x = sub(env, ID("a"));
  assert.deepEqual([x.push_mark, x.last_sent, x.day_sent, x.closing_upto, x.sent_bids], [NOW.toISOString(), at(-6).toISOString(), null, "x", 4]);
  assert.ok(devs(env).every((d) => d.last_ok === NOW.toISOString()));
  assert.match(env.DB.q("SELECT msg FROM logs WHERE area='push'")[0].msg, /구독 1건\(기기 2대\)에 보냄$/);

  // 다음 시각: 새 소식이 없으면 조용하고, 시각만 옮긴다. 한 건이면 그 공고로 바로 간다
  assert.equal((await sendPushes(env, { now: at(1), pushFetch: s.pushFetch })).sent, 0);
  assert.equal(s.got.length, 2); assert.equal(sub(env, ID("a")).push_mark, at(1).toISOString());
  addBid(env, "N3", at(1.7));
  await sendPushes(env, { now: at(2), pushFetch: s.pushFetch });
  assert.deepEqual(JSON.parse(b.open(s.got[2].body)), { t: "새 공고 1건", b: "N3 청사 청소 용역", u: "/bid/N3-000" });

  // 메일은 바로 알림과 상관없이 모두 싣는다
  const keep = globalThis.fetch; let mail = "";
  globalThis.fetch = async (u, i) => { mail = i.body; return new Response("{}", { status: 200 }); };
  try { assert.equal(await sendDigests(env, "https://x", at(18)), 1); } finally { globalThis.fetch = keep; }
  for (const no of ["N1", "N2", "N3"]) assert.ok(mail.includes(`/bid/${no}-000`), no);
});

test("night: from 21:00 to 07:00 nothing is read or sent and the mark stays; the 07:25 run covers the night", async () => {
  for (const [z, q] of [["T11:59:00Z", false], ["T12:00:00Z", true], ["T15:25:00Z", true], ["T21:59:00Z", true], ["T22:00:00Z", false], ["T22:25:00Z", false], ["T04:00:00Z", false]]) assert.equal(quietHours(new Date(`2026-12-15${z}`)), q, z);
  assert.equal(ttlUntilNight(new Date("2026-12-15T11:25:00Z")), 35 * 60); assert.equal(ttlUntilNight(new Date("2026-12-14T22:25:00Z")), (13 * 60 + 35) * 60);
  const mark = "2026-12-15T11:25:00.000Z", { env, b } = await ready({ push_mark: mark }), s = service();
  addBid(env, "N1", new Date("2026-12-15T12:07:00Z")); addBid(env, "N2", new Date("2026-12-15T20:07:00Z"));
  const n = meter(env);
  for (const z of ["15T12:25:00Z", "15T18:25:00Z", "15T21:25:00Z"]) assert.deepEqual(await sendPushes(env, { now: new Date(`2026-12-${z}`), pushFetch: s.pushFetch }), { quiet: true });
  assert.equal(n.d1, 0); assert.equal(s.got.length, 0); assert.equal(sub(env, ID("a")).push_mark, mark);
  await sendPushes(env, { now: new Date("2026-12-15T22:25:00Z"), pushFetch: s.pushFetch });
  assert.equal(s.got.length, 1); assert.equal(JSON.parse(b.open(s.got[0].body)).t, "새 공고 2건");
});

test("who gets it: confirmed, paid, not paused, with a live device; the same conditions and eligibility filter as the mail", async () => {
  const { env } = await ready({ keywords: "청소", region: "서울", max_amt: 40000000, excludes: "제주" });
  const other = { b: { confirmed: 0 }, c: { paid_until: at(-1).toISOString() }, d: { paused_until: at(10).toISOString() }, e: {}, f: {} };
  let n = 10;
  for (const [k, o] of Object.entries(other)) { addSub(env, ID(k), o); if (k !== "f") addDev(env, ID(k), browser(n++), k === "e" ? { fails: FAIL_MAX } : {}); }
  addBid(env, "OK", at(-0.3), { regions: "서울특별시" }); addBid(env, "BUSAN", at(-0.3), { regions: "부산광역시" }); addBid(env, "BIG", at(-0.3), { presmpt: 90000000 }); addBid(env, "JEJU", at(-0.3), { name: "제주 청소" });
  const s = service(), r = await sendPushes(env, { now: NOW, pushFetch: s.pushFetch });
  assert.deepEqual([r.subs, r.sent, s.got.length], [1, 1, 1]);
  assert.equal(env.DB.q("SELECT COUNT(*) AS n FROM subs WHERE push_mark=?", NOW.toISOString())[0].n, 1);
  for (const k of "bcdef") assert.equal(sub(env, ID(k)).push_mark, at(-1).toISOString(), k);

  // elig=1: '참가 어려움' 공고는 빠진다. elig=0 이면 그대로 (메일과 같다)
  const e = await ready({ keywords: "청소", lic: "건물위생관리업", lic_complete: 1, elig: 1 });
  addBid(e.env, "NO", at(-0.3), { licenses: "정보통신공사업", qual: JSON.stringify({ indstrytyLmtYn: "Y" }) }); addBid(e.env, "YES", at(-0.3));
  insert(e.env, "bid_licenses", { bid_id: "NO-000", grp: "1", sno: "1", name: "정보통신공사업" });
  const s2 = service(); await sendPushes(e.env, { now: NOW, pushFetch: s2.pushFetch });
  assert.equal(JSON.parse(e.b.open(s2.got[0].body)).u, "/bid/YES-000");
  e.env.DB.q("UPDATE subs SET elig=0, push_mark=?", at(-1).toISOString());
  await sendPushes(e.env, { now: NOW, pushFetch: s2.pushFetch });
  assert.equal(JSON.parse(e.b.open(s2.got[1].body)).t, "새 공고 2건");
});

test("the quick keyword check never drops a notice that matches() would take", () => {
  const bids = ["청사 청소 용역", "CCTV 설치 공사", "홈페이지 유지보수", "학교 급식 재료", "Clean Room 청소"].map((name, i) => ({ name, category: i % 2 ? "시설관리" : "", dminstt: "서울 구청", kind: "용역", regions: "", clse_dt: "", ntce_kind: "등록공고", award_method: "" }));
  for (const keywords of ["청소", "청사 청소", " cctv ,급식", "시설관리", "구청 홈페이지", "", " , ", "clean 청소", "없는말,재료 학교"]) {
    const may = mayMatch({ keywords });
    for (const b of bids) if (matches({ keywords }, b, "2026-12-15 13:25:00")) assert.ok(may(hayOf(b)), `${keywords} / ${b.name}`);
  }
  assert.ok(!mayMatch({ keywords: "청소" })(hayOf(bids[3])));
});

test("corrected, cancelled and 서류함 news: base price once it is out, new rounds and cancellations of saved notices even outside the conditions", async () => {
  const { env, b } = await ready(), id = ID("a"), s = service(), iso = (h) => at(h).toISOString();
  const save = (no, o = {}) => insert(env, "saved_bids", { sub_id: id, bid_no: no, created_at: iso(-30), ...o });
  // 조건에 맞는 정정(새 차수 + change 사건)
  addBid(env, "C1", at(-20)); addBid(env, "C1", at(-0.3), { ord: "001", ntce_kind: "변경공고" });
  insert(env, "bid_events", { bid_id: "C1-001", type: "change", at: iso(-0.3), detail: packChange([], { from: "C1-000" }) });
  // 취소: 지난번 시각 전에 올라와 있던 것만. 조건에 맞지 않는 공고의 취소는 알리지 않는다
  addBid(env, "D1", at(-20)); addBid(env, "D1", at(-0.3), { ord: "001", ntce_kind: "취소공고" });
  addBid(env, "D2", at(-20), { name: "도로 공사" }); addBid(env, "D2", at(-0.3), { ord: "001", name: "도로 공사", ntce_kind: "취소공고" });
  for (const x of ["D1-001", "D2-001"]) insert(env, "bid_events", { bid_id: x, type: "cancel", at: iso(-0.3) });
  await sendPushes(env, { now: NOW, pushFetch: s.pushFetch });
  assert.deepEqual(JSON.parse(b.open(s.got[0].body)), { t: "정정 공고 1건 · 취소 공고 1건", b: "C1 청사 청소 용역 외 1건", u: `/manage?since=${Math.floor(at(-1).getTime() / 60e3)}` });

  // 서류함 공고(조건 밖): 기초금액 공개, 새 차수, 취소
  const T2 = at(1);
  for (const [no, o] of [["S1", { bssamt: 55000000, bss_at: T2.toISOString() }], ["S2", {}], ["S3", {}], ["S4", { bssamt: 7, bss_at: iso(0.5) }], ["S5", { bssamt: 7, bss_at: iso(-5) }], ["S6", { bssamt: 7, bss_at: iso(0.5), clse_dt: kst(at(0.2)) }]]) addBid(env, no, at(-40), { name: `${no} 조경 공사`, ...o });
  save("S1"); save("S2"); save("S3"); save("S4", { status: "drop" }); save("S5"); save("S6");
  addBid(env, "S2", at(0.5), { ord: "001", name: "S2 조경 공사", ntce_kind: "변경공고" });
  addBid(env, "S3", at(0.5), { ord: "001", name: "S3 조경 공사", ntce_kind: "취소공고" }); insert(env, "bid_events", { bid_id: "S3-001", type: "cancel", at: iso(0.5) });
  const before = env.DB.q("SELECT * FROM saved_bids");
  await sendPushes(env, { now: T2, pushFetch: s.pushFetch });
  assert.deepEqual(JSON.parse(b.open(s.got[1].body)), { t: "정정 공고 1건 · 취소 공고 1건 · 기초금액 공개 1건", b: "S2 조경 공사 외 2건", u: "/saved" });
  assert.deepEqual(env.DB.q("SELECT * FROM saved_bids"), before, "bss_for, remind and res_at belong to the mail");

  // 같은 금액이 새 차수에 다시 적힌 것은 새 소식이 아니다. 금액이 처음 나온 공고 한 건이면 그 공고로 간다
  addBid(env, "S1", at(-50), { ord: "001", name: "S1 조경 공사", bssamt: 55000000, bss_at: iso(1.5) });
  env.DB.q("UPDATE bids SET bssamt=1000, bss_at=? WHERE id='S2-001'", iso(1.6));
  await sendPushes(env, { now: at(2), pushFetch: s.pushFetch });
  assert.deepEqual(JSON.parse(b.open(s.got[2].body)), { t: "기초금액 공개 1건", b: "S2 조경 공사", u: "/bid/S2-001" });
  assert.equal(messageOf({ fresh: [], changed: [], canceled: [], basis: [] }, 0), null);
  assert.equal(messageOf({ fresh: [{ id: "a", name: "x\n<b>" }, { id: "b", name: "y" }], changed: [], canceled: [], basis: [] }, 0, true).t, "새 공고 2건 이상");
});

test("failures: the mark stays until one device accepts; 404/410 deletes; soft and hard failures add up and stop the device", async () => {
  const { env, b } = await ready(), id = ID("a"), b2 = browser(2);
  addDev(env, id, b2); addBid(env, "N1", at(-0.3));
  const run = (h, f) => { const s = service(f); return sendPushes(env, { now: at(h), pushFetch: s.pushFetch }).then((r) => ({ r, got: s.got })); };
  let x = await run(0, () => new TypeError("network"));
  assert.deepEqual([x.r.sent, x.r.failed], [0, 2]); assert.equal(sub(env, id).push_mark, at(-1).toISOString()); assert.deepEqual(devs(env).map((d) => d.fails), [1, 1]);
  assert.ok(!env.DB.q("SELECT msg FROM logs WHERE area='push'").some((l) => /https?:|device-/.test(l.msg)), "no addresses in the log");
  // 다음 시각에 같은 공고를 다시 보낸다. 한 대만 받아도 전달한 것으로 본다
  x = await run(1, (u) => (u.endsWith("-2") ? 410 : 201));
  assert.equal(JSON.parse(b.open(x.got[0].body)).u, "/bid/N1-000");
  assert.deepEqual([x.r.sent, x.r.gone], [1, 1]); assert.equal(sub(env, id).push_mark, at(1).toISOString());
  assert.deepEqual(devs(env).map((d) => [d.id, d.fails]), [[1, 0]], "success clears the marks; the vanished device is gone");
  // 거절(403)이 이어지면 멈추고, 멈춘 기기만 남은 구독은 더 보지 않는다
  addBid(env, "N2", at(1.5));
  for (let i = 0; i < FAIL_MAX / FAIL_HARD; i++) assert.equal((await run(2, () => 403)).got.length, 1, String(i));
  assert.equal(devs(env)[0].fails, FAIL_MAX);
  x = await run(2, () => 201);
  assert.deepEqual([x.r.subs, x.got.length], [0, 0]);
  assert.equal(sub(env, id).push_mark, at(1).toISOString());
});

test("a very old mark looks back 3 days only; an empty mark starts now", async () => {
  const { env, b } = await ready({ push_mark: "2026-01-01T00:00:00.000Z" }), s = service();
  addSub(env, ID("b"), { push_mark: null }); addDev(env, ID("b"), browser(2));
  addBid(env, "FOUR", at(-96)); addBid(env, "TWO", at(-48));
  const r = await sendPushes(env, { now: NOW, pushFetch: s.pushFetch });
  assert.deepEqual([r.subs, r.sent], [2, 1]); assert.equal(JSON.parse(b.open(s.got[0].body)).u, "/bid/TWO-000");
  assert.equal(sub(env, ID("b")).push_mark, NOW.toISOString());
});

test("one run stays inside the free plan: external calls and D1 calls are capped, and the rest goes first next time", async () => {
  assert.ok(BASIS_CALLS + PUSH_CALLS <= 45 && PUSH_CALLS >= DEVICE_MAX && 1 + Math.ceil(PUSH_FRESH / 50) <= PUSH_JUDGE);
  // 기기 두 대씩 가진 구독 15건: 한 번에 10건(20대)까지
  const env = makeEnv({ vars: LIVE }), ids = [..."0123456789abcde"].map(ID);
  await vapidKeys(env, { create: true });
  ids.forEach((id, i) => { addSub(env, id); addDev(env, id, browser(i * 2)); addDev(env, id, browser(i * 2 + 1)); });
  addBid(env, "N1", at(-0.3));
  const s = service(), a = await sendPushes(env, { now: NOW, pushFetch: s.pushFetch });
  assert.deepEqual([a.sent, a.carried, s.got.length, cursor(env)], [10, 5, PUSH_CALLS, ids[9]]);
  assert.equal(sub(env, ids[12]).push_mark, at(-1).toISOString());
  addBid(env, "N2", at(0.7));
  const c = await sendPushes(env, { now: at(1), pushFetch: s.pushFetch });
  assert.equal(c.sent, 10);
  assert.deepEqual(ids.map((id) => sub(env, id).push_mark === at(1).toISOString()), ids.map((_, i) => i >= 10 || i < 5), "starts after the last one looked at");

  // 참가자격을 판별하는 구독이 많아도 (수집 포함) 실행 한 번의 D1 호출은 50 아래다
  const e2 = makeEnv({ vars: { ...LIVE, G2B_SERVICE_KEY: "k", G2B_API_VERSION: "02" } });
  await vapidKeys(e2, { create: true });
  ids.forEach((id, i) => { addSub(e2, id, { user_id: i + 1, lic: "건물위생관리업", elig: 1 }); addDev(e2, id, browser(i)); });
  for (let i = 0; i < 260; i++) addBid(e2, `B${i}`, at(-0.3));
  const n = meter(e2), s2 = service();
  let calls = 0;
  const r = await hourly2(e2, { now: NOW, pushFetch: s2.pushFetch, fetchImpl: async () => { calls++; return new Response("bad gateway", { status: 502 }); } });
  assert.ok(r.push.sent >= 3 && r.push.carried > 0, JSON.stringify(r.push));
  assert.ok(n.d1 <= 48, `D1 calls ${n.d1}`); assert.ok(calls + s2.got.length <= 48, `external ${calls + s2.got.length}`);
  assert.match(env.DB.q("SELECT msg FROM logs WHERE area='push' ORDER BY id")[0].msg, /넘긴 구독 5건/);
});

test("a sub with a flood of new notices is judged for the latest ones and told 'or more', so it cannot block the queue", async () => {
  const { env, b } = await ready({ lic: "건물위생관리업", elig: 1 }), s = service();
  for (let i = 0; i < PUSH_FRESH + 30; i++) addBid(env, `B${i}`, at(-0.5 + i / 1000));
  const r = await sendPushes(env, { now: NOW, pushFetch: s.pushFetch });
  assert.equal(r.sent, 1);
  const m = JSON.parse(b.open(s.got[0].body));
  assert.equal(m.t, `새 공고 ${PUSH_FRESH}건 이상`); assert.match(m.b, /외 199건 이상$/);
});

test("cron 25 * * * *: the base price collected a moment ago is in the same run's notice; one side failing does not stop the other", async () => {
  assert.equal(HOURLY2_CRON, "25 * * * *");
  const { env, b } = await ready(), id = ID("a"), s = service();
  addBid(env, "R26BK01", at(-40), { name: "조경 공사" }); insert(env, "saved_bids", { sub_id: id, bid_no: "R26BK01", created_at: at(-30).toISOString() });
  Object.assign(env, { G2B_SERVICE_KEY: "k", G2B_API_VERSION: "02" });
  const row = { bidNtceNo: "R26BK01", bidNtceOrd: "000", bidClsfcNo: "0", bssamt: "110000000", bssamtOpenDt: "2026-12-15 13:00:00", rsrvtnPrceRngBgnRate: "-3", rsrvtnPrceRngEndRate: "+3" };
  const api = async (u) => { const l = /ServcBsisAmount/.test(String(u)) ? [row] : []; return new Response(JSON.stringify({ response: { header: { resultCode: "00", resultMsg: "정상" }, body: { items: l, totalCount: l.length } } }), { headers: { "content-type": "application/json" } }); };
  const r = await hourly2(env, { now: NOW, pushFetch: s.pushFetch, fetchImpl: api });
  assert.equal(r.basis.matched, 1); assert.equal(r.push.sent, 1);
  assert.deepEqual(JSON.parse(b.open(s.got[0].body)), { t: "기초금액 공개 1건", b: "조경 공사", u: "/bid/R26BK01-000" });

  // 바로 알림이 실패해도 수집은 끝나고 기록이 남는다
  const e2 = (await ready()).env; e2.DB.sync.exec("DROP TABLE push_subs");
  const r2 = await hourly2(e2, { now: NOW, fetchImpl: api });
  assert.ok(r2.basis && r2.push === null); assert.equal(e2.DB.q("SELECT COUNT(*) AS n FROM logs WHERE area='push' AND level='error'")[0].n, 1);
  // 수집이 실패해도 바로 알림은 나가고, 수집 오류는 그대로 위로 간다
  const f = await ready(), s3 = service(); addBid(f.env, "N1", at(-0.3));
  const prep = f.env.DB.prepare.bind(f.env.DB); f.env.DB.prepare = (q) => { if (q.startsWith("SELECT k, v FROM meta WHERE k IN (")) throw new Error("boom"); return prep(q); };
  await assert.rejects(hourly2(f.env, { now: NOW, pushFetch: s3.pushFetch, fetchImpl: api }), /boom/);
  assert.equal(s3.got.length, 1);
});

test("no readable key or no site address: nothing is sent, the mark stays, and it is reported once a day", async () => {
  const { env } = await ready(); addBid(env, "N1", at(-0.3));
  const s = service(), lost = { ...env, DB: new D1(env.DB.sync), APP_ENC_KEY: "changed" };
  for (let i = 0; i < 2; i++) assert.deepEqual(await sendPushes(lost, { now: NOW, pushFetch: s.pushFetch }), { off: "vapid" });
  assert.equal(env.DB.q("SELECT COUNT(*) AS n FROM logs WHERE area='push'")[0].n, 1);
  assert.deepEqual(await sendPushes({ ...env, SITE_URL: "" }, { now: NOW, pushFetch: s.pushFetch }), { off: "site" });
  assert.equal(s.got.length, 0); assert.equal(sub(env, ID("a")).push_mark, at(-1).toISOString());
  // 관리 페이지: 켜기는 막고, 이미 있는 기기를 지우는 것은 된다
  const page = await get({ ...lost, SITE_URL: O }, `/manage/${ID("a")}`);
  assert.ok(page.h.includes("지금은 바로 알림을 쓸 수 없습니다") && !page.h.includes('id="push-on"') && page.h.includes("이 기기 지우기"));
});

// ---------------------------------------------------------------- 화면과 파일
test("files: service worker, web manifest and icons; CSP lets private pages register the worker and every page read the manifest", async () => {
  const env = makeEnv({ vars: LOCAL }), id = ID("a");
  addSub(env, id);
  const sw = await get(env, "/sw.js");
  assert.equal(sw.res.status, 200); assert.match(sw.res.headers.get("content-type"), /^text\/javascript/); assert.equal(sw.res.headers.get("cache-control"), "no-cache");
  assert.ok(!/addEventListener\("fetch"|caches\./.test(sw.h), "no page caching");
  const mf = JSON.parse((await get(env, "/manifest.webmanifest")).h), here = JSON.parse((await get(env, "/manifest.webmanifest?here=1")).h);
  assert.deepEqual([mf.name, mf.start_url, mf.scope, mf.display], ["입찰알리미", "/", "/", "standalone"]); assert.ok(!("start_url" in here) && here.display === "standalone");
  for (const i of mf.icons) {
    const r = await call(env, i.src), u = new Uint8Array(await r.arrayBuffer()), v = new DataView(u.buffer);
    assert.equal(r.headers.get("content-type"), "image/png"); assert.deepEqual([...u.slice(1, 4)], [80, 78, 71]);
    assert.equal(`${v.getUint32(16)}x${v.getUint32(20)}`, i.sizes);
  }
  const m = await get(env, `/manage/${id}`), home = await get(env, "/terms");
  assert.ok(m.h.includes('<link rel="manifest" href="/manifest.webmanifest?here=1">') && home.h.includes('<link rel="manifest" href="/manifest.webmanifest">'));
  const csp = (r) => r.res.headers.get("content-security-policy");
  assert.match(csp(m), /worker-src 'self'; manifest-src 'self';/); assert.match(csp(home), /worker-src 'none'; manifest-src 'self';/);
  assert.match(cspFor({}, new Response("")), /default-src 'none'/);
  assert.ok(!/<script(?![^>]*src=)[^>]*>[^<]/.test(m.h), "no inline script");
});

test("service worker: always shows a notification, opens only this site's addresses", async () => {
  const on = {}, shown = [], opened = [];
  const self = { addEventListener: (k, f) => { on[k] = f; }, location: { origin: "https://ai-bidscan.com" }, skipWaiting() {}, registration: { showNotification: async (t, o) => { shown.push([t, o]); } },
    clients: { matchAll: async () => [], openWindow: async (u) => { opened.push(u); } } };
  vm.runInNewContext(SW_JS, { self, URL, String });
  assert.deepEqual(Object.keys(on).sort(), ["install", "notificationclick", "push"]);
  const ev = (o) => { const w = []; return { ...o, waitUntil: (p) => w.push(p), done: () => Promise.all(w) }; };
  for (const data of [{ json: () => ({ t: "새 공고 1건", b: "청소", u: "/bid/N1-000" }) }, { json: () => { throw new Error("bad"); } }, null, { json: () => null }]) { const e = ev({ data }); on.push(e); await e.done(); }
  assert.deepEqual(shown.map(([t, o]) => [t, o.body, o.data.u]), [["새 공고 1건", "청소", "/bid/N1-000"], ...Array(3).fill(["입찰알리미", "새 소식이 있습니다.", "/manage"])]);
  for (const u of ["/bid/N1-000", "https://evil.com/x", "//evil.com/x", "javascript:alert(1)", undefined]) { const e = ev({ notification: { close() {}, data: { u } } }); on.notificationclick(e); await e.done(); }
  assert.deepEqual(opened, ["https://ai-bidscan.com/bid/N1-000", ...Array(4).fill("https://ai-bidscan.com/manage")]);
});

/** /app.js 를 가짜 화면에서 돌린다 */
async function client({ support = true, perm = "granted", had = false, listed = false, ua = "Mozilla/5.0 (Windows NT 10.0)", answer = { ok: true } } = {}) {
  const el = (o = {}) => ({ hidden: true, textContent: "", className: "", dataset: {}, disabled: false, ...o });
  const els = { push: el({ dataset: { key: "BAAA", api: "/api/sub/x/push", back: "/manage/x" } }), "push-on": el({ textContent: "이 기기에서 켜기" }), "push-off": el(), "push-onbox": el(), "push-offbox": el(), "push-msg": el(), "push-no": el({ dataset: { no: "미지원", ios: "홈 화면에 추가" } }) };
  const log = [], sub = { endpoint: "https://fcm.googleapis.com/fcm/send/1", options: {}, toJSON: () => ({ keys: { p256dh: "P", auth: "A" } }), unsubscribe: async () => { log.push("unsubscribe"); } };
  const reg = { pushManager: { getSubscription: async () => (had ? sub : null), subscribe: async (o) => { log.push(["subscribe", o.userVisibleOnly, o.applicationServerKey.length]); return sub; } } };
  const navigator = { userAgent: ua, ...(support ? { serviceWorker: { getRegistration: async () => (had ? reg : undefined), register: async (u, o) => { log.push(["register", u, o.scope]); return reg; }, ready: Promise.resolve(reg) } } : {}) };
  const Notification = { permission: "default", requestPermission: async () => { log.push("ask"); return perm; } };
  const me = el();
  const document = { getElementById: (id) => els[id] || null, querySelector: (q) => (listed && q.startsWith("[data-dev=") ? { querySelector: (x) => (x === "[data-me]" ? me : null) } : null), querySelectorAll: () => [], documentElement: { classList: { add() {}, remove() {} } } };
  const window = { isSecureContext: true, ...(support ? { PushManager: class {}, Notification } : {}) };
  const fetch = async (u, i) => { log.push(["fetch", u, JSON.parse(i.body)]); return { json: async () => answer }; };
  vm.runInNewContext(APP_JS, { document, window, navigator, Notification, fetch, location: { replace: (u) => log.push(["go", u.replace(/&r=\d+/, "")]) }, atob, crypto, TextEncoder, Uint8Array, Array, URL, Date, setTimeout, history: {} });
  await new Promise((r) => setTimeout(r, 20));
  return { els, log, me };
}
test("client: asks for permission only after the button; registers, subscribes and tells the server; hides the button where push is not supported", async () => {
  let c = await client();
  assert.deepEqual(c.log, [], "opening the page asks nothing and registers nothing");
  assert.deepEqual([c.els["push-onbox"].hidden, c.els["push-offbox"].hidden], [false, true]);
  await c.els["push-on"].onclick();
  assert.deepEqual(c.log.map((x) => JSON.parse(JSON.stringify(x))), ["ask", ["register", "/sw.js", "/"], ["subscribe", true, 3], ["fetch", "/api/sub/x/push", { endpoint: "https://fcm.googleapis.com/fcm/send/1", p256dh: "P", auth: "A" }], ["go", "/manage/x?push=on#push-card"]]);
  c = await client({ perm: "denied" }); await c.els["push-on"].onclick();
  assert.deepEqual(c.log, ["ask"]); assert.match(c.els["push-msg"].textContent, /차단/); assert.equal(c.els["push-on"].disabled, false);
  c = await client({ answer: { error: "바로 알림은 5대까지" } }); await c.els["push-on"].onclick();
  assert.equal(c.els["push-msg"].textContent, "바로 알림은 5대까지");
  c = await client({ had: true, listed: true });
  assert.deepEqual([c.els["push-onbox"].hidden, c.els["push-offbox"].hidden, c.me.textContent], [true, false, "(지금 이 기기)"]);
  await c.els["push-off"].onclick();
  assert.deepEqual(c.log.map((x) => (Array.isArray(x) ? x[1] : x)), ["/api/sub/x/push-del", "unsubscribe", "/manage/x?push=off#push-card"]);
  c = await client({ support: false });
  assert.deepEqual([c.els["push-onbox"].hidden, c.els["push-no"].hidden, c.els["push-no"].textContent], [true, false, "미지원"]);
  assert.equal((await client({ support: false, ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)" })).els["push-no"].textContent, "홈 화면에 추가");
});

test("opening a notification: /manage finds the sub through the cookie and shows what came in since; the 서류함 page links to the card", async () => {
  const env = makeEnv({ vars: LOCAL }), id = ID("a"), now = new Date(), ago = (h) => new Date(now.getTime() - h * H);
  addSub(env, id); const clse = kst(new Date(now.getTime() + 9 * 24 * H));
  addBid(env, "OLD", ago(9), { clse_dt: clse }); addBid(env, "NEW", ago(1), { clse_dt: clse });
  const since = Math.floor(ago(2).getTime() / 60e3), ck = { cookie: `__Host-m=${id}` };
  const r = await get(env, `/manage?since=${since}`, ck);
  assert.equal(r.res.status, 303); assert.equal(r.res.headers.get("location"), `/manage/${id}?since=${since}#fresh`); assert.match(r.res.headers.get("cache-control"), /no-store/);
  assert.equal((await get(env, "/manage?since=//evil.com", ck)).res.headers.get("location"), `/manage/${id}`);
  const lost = await get(env, "/manage"); assert.equal(lost.res.status, 404); assert.ok(lost.h.includes("/recover"));
  const card = (h) => /<section class="card" id="fresh">.*?<\/section>/s.exec(h)?.[0] || "";
  const h = card((await get(env, `/manage/${id}?since=${since}`)).h);
  assert.ok(h.includes("/bid/NEW-000") && !h.includes("/bid/OLD-000") && h.includes("1건"));
  for (const bad of ["", "abc", "1", "99999999", String(since - 60 * 24 * 30)]) assert.equal(card((await get(env, `/manage/${id}?since=${bad}`)).h), "", bad);
  assert.ok((await get(env, `/manage/${id}/saved`)).h.includes(`href="/manage/${id}#push-card"`));
  assert.ok((await get(env, "/robots.txt")).h.includes("\nDisallow: /manage?\n"));
});

test("texts: plain promises only (benefit list, FAQ, privacy page)", async () => {
  const env = makeEnv({ vars: LOCAL }), g = ALERT_GETS.find((x) => x.need === "push");
  assert.ok(g.html.includes("공고를 받아 온 뒤 보통 한 시간 안에") && g.html.includes("밤 9시부터 아침 7시까지는 모아서 아침에"));
  assert.equal(PUSH_WHEN, "공고를 받아 온 뒤 보통 한 시간 안에 알려 드립니다. 밤 9시부터 아침 7시까지는 모아서 아침에 보냅니다.");
  const a = (await get(env, "/alerts")).h, t = (await get(env, "/terms")).h;
  assert.ok(a.includes("휴대폰 알림으로도 받을 수 있나요?") && a.includes(PUSH_WHEN));
  for (const s of [g.html, PUSH_WHEN, SW_JS]) assert.ok(!NOWORDS.test(s) && !/즉시|정각/.test(s));
  for (const s of ["바로 알림을 켠 기기(켠 경우만)", "그 기기에 바로 알림을 보내는 데만", "관리 페이지에서 그 기기를 지우거나 수신을 중단하면 즉시 삭제", "30일 뒤 삭제합니다", "Google·Apple·Mozilla·Microsoft"]) assert.ok(t.includes(s), s);
  assert.match(read("README.md"), /0012_push\.sql/);
});

// ---------------------------------------------------------------- 삭제
test("deleting a sub deletes its devices: unsubscribe and the daily cleanup; long-stopped devices go too, expired subs keep theirs", async () => {
  const env = makeEnv({ vars: LOCAL }), id = ID("a"), old = new Date(Date.now() - 40 * 864e5).toISOString();
  addSub(env, id); addSub(env, ID("b"), { paid_until: "2026-01-01T00:00:00.000Z" });
  addDev(env, id, browser(1)); addDev(env, ID("b"), browser(2)); addDev(env, ID("b"), browser(3), { fails: FAIL_MAX, last_ok: old }); addDev(env, ID("b"), browser(4), { fails: FAIL_MAX, last_ok: new Date().toISOString() }); addDev(env, ID("d"), browser(5));
  assert.ok((await get(env, `/unsubscribe/${id}`)).h.includes("바로 알림을 켠 기기의 기록도 지워지고"));
  await form(env, `/unsubscribe/${id}`, {});
  assert.deepEqual(devs(env).map((d) => d.id), [2, 3, 4, 5]);
  const ctx = makeCtx();
  await worker.scheduled({ cron: "0 22 * * *", scheduledTime: Date.now() }, env, ctx); await ctx.done();
  assert.deepEqual(devs(env).map((d) => d.id), [2, 4]);
});
