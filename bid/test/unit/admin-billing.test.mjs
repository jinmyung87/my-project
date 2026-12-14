// 관리자 비밀번호 로그인, 관리 페이지에서 넣는 운영 키(Cloudflare 없이), 결제 관리
import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "../../src/index.js";
import { makeEnv, makeCtx } from "./db.mjs";
import { client, login } from "./flow.mjs";
import { hashPassword, verifyPassword, pwProblem } from "../../src/admin-login.js";
import { checkKey, invalidateRuntime } from "../../src/runtime-keys.js";
import { bizValue } from "../../src/admin-billing.js";

const BASE = "http://127.0.0.1:8790";
const VARS = { SITE_URL: BASE, G2B_MOCK: "1", EMAIL_MOCK: "1", KAKAO_MOCK: "1", GOOGLE_MOCK: "1", PAYAPP_MOCK: "1", SESSION_SECRET: "unit-secret-123",
  APP_ENC_KEY: "dGVzdC1rZXktMzItYnl0ZXMtZm9yLWRldi1vbmx5ISE=" };
const IP = { "cf-connecting-ip": "203.0.113.9" };
const PW = "owner-pass-2026!";

function setup(vars = {}) {
  invalidateRuntime();
  const env = makeEnv({ vars: { ...VARS, ...vars } });
  const fetchFn = async (url, init = {}) => { const ctx = makeCtx(); const r = await worker.fetch(new Request(url, { ...init, headers: { ...IP, ...(init.headers || {}) } }), env, ctx); await ctx.done(); return r; };
  return { env, fetchFn, cl: client(fetchFn, BASE) };
}
const other = (fetchFn, ip) => client((u, i = {}) => fetchFn(u, { ...i, headers: { "cf-connecting-ip": ip, ...(i.headers || {}) } }), BASE);   // 다른 곳에서 (시도 제한은 IP 마다)
// admin/1234 로 들어와 팝업에서 새 비밀번호를 정한 상태
async function owner(vars = {}) {
  const s = setup(vars);
  assert.equal((await s.cl.form("/admin/login", { op: "login", id: "admin", pw: "1234" })).status, 303);
  const c0 = await s.cl.csrf("/admin");
  const r = await s.cl.form("/admin/api/password", { _csrf: c0, pw: PW, pw2: PW });
  assert.equal(r.headers.get("location"), "/admin?ok=pw");
  return { ...s, csrf: await s.cl.csrf("/admin/keys") };
}

test("비밀번호 도구: PBKDF2 저장 모양, 맞는지 확인, 규칙", async () => {
  const h = await hashPassword("abcdefghij1");
  assert.match(h, /^pbkdf2-sha256\$100000\$[0-9a-f]{32}\$[0-9a-f]{64}$/);
  assert.equal(await verifyPassword("abcdefghij1", h), true);
  assert.equal(await verifyPassword("abcdefghij2", h), false);
  assert.equal(await verifyPassword("x", "garbage"), false);
  assert.ok(pwProblem("short", "short")); assert.ok(pwProblem("aaaaaaaaaaaa", "aaaaaaaaaaaa")); assert.ok(pwProblem("abcdefghij1", "abcdefghij2"));
  assert.equal(pwProblem("abcdefgh", "abcdefgh"), "");
});

test("처음 접속: admin/1234 → 비밀번호 정하기 팝업만, 다른 기능은 막힘 → 정하면 1234 는 끝", async () => {
  const { env, cl, fetchFn } = setup();
  const g = await cl.get("/admin");
  assert.equal(g.status, 303); assert.equal(g.headers.get("location"), "/admin/login?next=%2Fadmin");
  const p = await (await cl.get("/admin/login")).text();
  assert.ok(p.includes('name="id"') && p.includes('name="pw"'));
  assert.equal((await cl.form("/admin/login", { op: "login", id: "root", pw: "1234" })).status, 401, "아이디가 틀리면 거절");
  assert.equal((await cl.form("/admin/login", { op: "login", id: "admin", pw: "12345" })).status, 401);
  const li = await cl.form("/admin/login", { op: "login", id: "Admin ", pw: "1234", next: "/admin/billing" });
  assert.equal(li.status, 303); assert.equal(li.headers.get("location"), "/admin", "처음에는 팝업이 있는 /admin 으로");
  // 어느 관리 화면이든 팝업만
  for (const path of ["/admin", "/admin/keys", "/admin/billing", "/admin/settings"]) {
    const t = await (await cl.get(path)).text();
    assert.ok(t.includes('id="fp-save"') && t.includes('aria-modal="true"') && !t.includes('id="grp-g2b"') && !t.includes('id="sales"'), path);
  }
  const c0 = await cl.csrf("/admin");
  // 저장·작업 요청은 막힘
  assert.equal((await cl.form("/admin/api/keys", { _csrf: c0, op: "save", group: "login", ADMIN_KAKAO_IDS: "1" })).headers.get("location"), "/admin");
  assert.equal(env.DB.q("SELECT COUNT(*) n FROM settings_secrets")[0].n, 0);
  // 쉬운 비밀번호·다른 확인값은 거절
  assert.match((await cl.form("/admin/api/password", { _csrf: c0, pw: "1234", pw2: "1234" })).headers.get("location"), /^\/admin\?err=pw/);
  assert.match((await cl.form("/admin/api/password", { _csrf: c0, pw: PW, pw2: PW + "x" })).headers.get("location"), /^\/admin\?err=pw/);
  // 다른 브라우저도 1234 로 들어와 있었다면, 정하는 순간 끊긴다
  const b2 = other(fetchFn, "203.0.113.10");
  await b2.form("/admin/login", { op: "login", id: "admin", pw: "1234" });
  assert.equal((await cl.form("/admin/api/password", { _csrf: c0, pw: PW, pw2: PW })).headers.get("location"), "/admin?ok=pw");
  assert.equal((await b2.get("/admin")).status, 303, "다른 1234 세션은 끊김");
  const t = await (await cl.get("/admin")).text();
  assert.ok(!t.includes('id="fp-save"'), "팝업 사라짐");
  const stored = env.DB.q("SELECT v FROM settings WHERE k='admin_pw'")[0].v;
  assert.ok(stored.startsWith("pbkdf2-sha256$") && !stored.includes(PW));
  // 이제 1234 는 안 되고 새 비밀번호만
  const b3 = other(fetchFn, "203.0.113.11");
  assert.equal((await b3.form("/admin/login", { op: "login", id: "admin", pw: "1234" })).status, 401);
  const ok = await b3.form("/admin/login", { op: "login", id: "admin", pw: PW, next: "/admin/billing" });
  assert.equal(ok.headers.get("location"), "/admin/billing");
  assert.equal((await b3.get("/admin/billing")).status, 200);
  const b4 = other(fetchFn, "203.0.113.12");
  assert.equal((await b4.form("/admin/login", { op: "login", id: "admin", pw: PW, next: "https://evil.example/" })).headers.get("location"), "/admin", "밖으로 보내지 않음");
  // 로그인한 상태의 다시 확인 폼은 CSRF 토큰이 있어야 한다
  assert.equal((await b4.form("/admin/login", { op: "login", id: "admin", pw: PW })).status, 403);
});

test("로그인 시도 제한: 15분에 8번까지", async () => {
  const { env, cl } = setup();
  env.DB.q("INSERT INTO settings (k, v, updated_at) VALUES ('admin_pw', ?, '')", await hashPassword(PW));
  let last;
  for (let i = 0; i < 9; i++) last = await cl.form("/admin/login", { op: "login", id: "admin", pw: "wrong-password" });
  assert.equal(last.status, 429);
  assert.ok((await last.text()).includes("15분 뒤"));
});

test("운영 키: 관리 페이지에서 넣으면 Cloudflare 값 없이 바로 쓰인다 (관리자 번호·공공데이터 키), 끝자리만 보임", async () => {
  const { env, cl, csrf, fetchFn } = await owner();
  const page = await (await cl.get("/admin/keys")).text();
  for (const id of ["grp-g2b", "grp-mail", "grp-login", "grp-site", "grp-other", "pw-card"]) assert.ok(page.includes(`id="${id}"`), id);
  // 형식이 틀리면 거절하고 아무것도 저장하지 않음
  const bad = await cl.form("/admin/api/keys", { _csrf: csrf, op: "save", group: "mail", back: "/admin/keys", RESEND_API_KEY: "nope" });
  assert.match(bad.headers.get("location"), /err=invalid/);
  assert.equal(env.DB.q("SELECT COUNT(*) n FROM settings_secrets")[0].n, 0);
  // CSRF 없이 거절
  assert.equal((await cl.form("/admin/api/keys", { op: "save", group: "g2b", G2B_SERVICE_KEY: "abcdEFGH1234zzzz9999" })).status, 403);
  const r = await cl.form("/admin/api/keys", { _csrf: csrf, op: "save", group: "g2b", back: "/admin/keys", G2B_SERVICE_KEY: "abcdEFGH1234zzzz9999" });
  assert.equal(r.headers.get("location"), "/admin/keys?ok=saved");
  const row = env.DB.q("SELECT ct, last4 FROM settings_secrets WHERE name='G2B_SERVICE_KEY'")[0];
  assert.ok(row && !row.ct.includes("abcdEFGH") && row.last4 === "9999");
  const after = await (await cl.get("/admin/keys")).text();
  assert.ok(after.includes("…9999") && !after.includes("abcdEFGH1234"), "전체 값은 화면에 나오지 않음");
  // 관리자 카카오 번호를 넣으면 그 카카오 계정이 관리자가 된다 (Cloudflare 비밀값 없이)
  await cl.form("/admin/api/keys", { _csrf: csrf, op: "save", group: "login", back: "/admin/keys", ADMIN_KAKAO_IDS: "777001, 777002" });
  const kakao = client(fetchFn, BASE);
  await login(kakao, "kakao", "777002");
  assert.equal((await kakao.get("/admin")).status, 200);
  // 지우면 다시 관리자 아님
  await cl.form("/admin/api/keys", { _csrf: csrf, op: "delete", name: "ADMIN_KAKAO_IDS", back: "/admin/keys" });
  assert.equal((await kakao.get("/admin")).status, 404);
  // 목록에 없는 이름은 받지 않음
  assert.match((await cl.form("/admin/api/keys", { _csrf: csrf, op: "delete", name: "SESSION_SECRET" })).headers.get("location"), /err=invalid/);
});

test("재인증: 10분이 지나면 저장 전에 비밀번호를 다시 묻는다", async () => {
  const { env, cl, csrf } = await owner();
  env.DB.q("UPDATE users SET reauth_at=? WHERE provider='local'", new Date(Date.now() - 11 * 60e3).toISOString());
  const r = await cl.form("/admin/api/billing", { _csrf: csrf, op: "keys", set: "price", PRICE: "12000" });
  assert.equal(r.headers.get("location"), "/admin/login?reauth=1&next=%2Fadmin%2Fbilling");
  const p = await (await cl.get("/admin/billing")).text();
  assert.ok(p.includes('href="/admin/login?reauth=1&amp;next=%2Fadmin%2Fbilling"'));
  const re = await cl.form("/admin/login", { _csrf: csrf, op: "login", id: "admin", pw: PW, next: "/admin/billing" });
  assert.equal(re.headers.get("location"), "/admin/billing");
  const csrf2 = await cl.csrf("/admin/billing");   // 다시 로그인하면 새 세션(새 CSRF 토큰)
  assert.equal((await cl.form("/admin/api/billing", { _csrf: csrf2, op: "keys", set: "price", PRICE: "12000" })).headers.get("location"), "/admin/billing?ok=saved");
});

test("결제 관리: 사업자 정보·페이앱·요금 저장이 사이트에 반영되고, 신청·결제 내역과 기간 조정", async () => {
  const { env, cl, csrf, fetchFn } = await owner();
  let page = await (await cl.get("/admin/billing")).text();
  assert.ok(page.includes("아직 결제를 받지 않습니다"));
  const guest = client(fetchFn, BASE);
  assert.ok((await (await guest.get("/")).text()).includes("사업자 정보 등록 준비 중"));
  assert.match((await cl.form("/admin/api/billing", { _csrf: csrf, op: "biz", name: "한빛상사", owner: "홍길동", regno: "1234567890", email: "bad" })).headers.get("location"), /err=invalid/);
  const biz = await cl.form("/admin/api/billing", { _csrf: csrf, op: "biz", name: "한빛|상사", owner: "홍길동", regno: "1234567890", mailorder: "", email: "help@example.com", tel: "02-000-0000", addr: "서울" });
  assert.equal(biz.headers.get("location"), "/admin/billing?ok=saved");
  const home = await (await guest.get("/")).text();
  assert.ok(home.includes("한빛 상사") && home.includes("123-45-67890"), "하단에 사업자 정보");
  await cl.form("/admin/api/billing", { _csrf: csrf, op: "keys", set: "payapp", PAYAPP_USERID: "myshop", PAYAPP_LINKKEY: "linkkey-abcdef-1234", PAYAPP_LINKVAL: "linkval-abcdef-5678" });
  await cl.form("/admin/api/billing", { _csrf: csrf, op: "keys", set: "price", PRICE: "12000", PAY_DAYS: "30", TRIAL_DAYS: "7" });
  assert.match((await cl.form("/admin/api/billing", { _csrf: csrf, op: "keys", set: "price", PRICE: "5" })).headers.get("location"), /err=invalid/);
  assert.ok((await (await guest.get("/alerts")).text()).includes("12,000원"), "요금 페이지에 새 가격");
  page = await (await cl.get("/admin/billing")).text();
  assert.ok(page.includes("결제를 받을 수 있습니다") && page.includes("…5678") && !page.includes("linkval-abcdef"));
  // 신청 → 주문(시험 결제) → 결제 내역에 보임
  const sub = await guest.req("/api/subscribe", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "buyer@example.com", keywords: "청소" }) });
  assert.equal(sub.status, 200, await sub.clone().text());
  const sid = env.DB.q("SELECT id FROM subs WHERE email='buyer@example.com'")[0].id;
  const ord = await guest.req("/api/order", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sub: sid, phone: "01012345678" }) });
  assert.equal(ord.status, 200, await ord.clone().text());
  assert.equal(env.DB.q("SELECT price FROM orders")[0].price, 12000);
  page = await (await cl.get("/admin/billing?q=buyer")).text();
  assert.ok(page.includes("buyer@example.com") && page.includes("010-****-5678") && page.includes("결제 대기"));
  // 기간 더하기·끝내기: 메일 확인 전 신청은 조정하지 않는다 (확인 안 된 주소로 메일이 가지 않게)
  assert.equal((await cl.form("/admin/api/billing", { _csrf: csrf, op: "extend", id: sid, days: "30" })).headers.get("location"), "/admin/billing?err=notfound");
  assert.equal(env.DB.q("SELECT confirmed FROM subs WHERE id=?", sid)[0].confirmed, 0);
  env.DB.q("UPDATE subs SET confirmed=1 WHERE id=?", sid);
  assert.equal((await cl.form("/admin/api/billing", { _csrf: csrf, op: "extend", id: sid, days: "30" })).headers.get("location"), "/admin/billing?ok=done");
  const until = Date.parse(env.DB.q("SELECT paid_until FROM subs WHERE id=?", sid)[0].paid_until);
  assert.ok(until > Date.now() + 29 * 864e5);
  assert.match((await cl.form("/admin/api/billing", { _csrf: csrf, op: "extend", id: sid, days: "999" })).headers.get("location"), /err=invalid/);
  assert.equal((await cl.form("/admin/api/billing", { _csrf: csrf, op: "end", id: sid })).headers.get("location"), "/admin/billing?ok=done");
  assert.ok(Date.parse(env.DB.q("SELECT paid_until FROM subs WHERE id=?", sid)[0].paid_until) <= Date.now());
  // 바꾼 내용은 감사 기록에 (값 없이)
  const acts = env.DB.q("SELECT action, target FROM audit ORDER BY id").map((a) => `${a.action}:${a.target}`).join(" ");
  assert.ok(acts.includes("billing_set:BIZ_INFO") && acts.includes("billing_set:PAYAPP_USERID,PAYAPP_LINKKEY,PAYAPP_LINKVAL") && acts.includes("sub_extend") && !acts.includes("linkval"));
});

test("비밀번호 바꾸기: 지금 비밀번호 확인, 다른 세션 끊김, 카카오 관리자는 쓸 수 없음", async () => {
  const { env, cl, csrf, fetchFn } = await owner({ ADMIN_KAKAO_IDS: "900001" });
  const second = other(fetchFn, "203.0.113.20");
  await second.form("/admin/login", { op: "login", id: "admin", pw: PW });
  assert.equal((await second.get("/admin")).status, 200);
  assert.match((await cl.form("/admin/api/password", { _csrf: csrf, cur: "wrong-password", pw: "new-pass-2027!", pw2: "new-pass-2027!" })).headers.get("location"), /err=pw/);
  assert.equal((await cl.form("/admin/api/password", { _csrf: csrf, cur: PW, pw: "new-pass-2027!", pw2: "new-pass-2027!" })).headers.get("location"), "/admin/keys?ok=pw");
  assert.equal((await second.get("/admin")).status, 303, "다른 기기 세션은 끊김");
  assert.equal((await cl.get("/admin")).status, 200, "지금 세션은 유지");
  assert.equal((await other(fetchFn, "203.0.113.21").form("/admin/login", { op: "login", id: "admin", pw: "new-pass-2027!" })).status, 303);
  const k = client(fetchFn, BASE);
  await login(k, "kakao", "900001", { reauth: true });
  const kc = await k.csrf("/admin/keys");
  assert.ok(!(await (await k.get("/admin/keys")).text()).includes('id="pw-card"'));
  assert.match((await k.form("/admin/api/password", { _csrf: kc, cur: PW, pw: "x-new-pass-1", pw2: "x-new-pass-1" })).headers.get("location"), /err=invalid/);
});

test("페이앱 VALUE 를 관리 페이지에서 넣어도 체험 중복 확인 소금은 그대로, 에이전트 읽기 설정은 다시 저장해도 유지", async () => {
  const { env, cl, csrf } = await owner();
  const { applyRuntime } = await import("../../src/runtime-keys.js");
  const before = (await applyRuntime({ ...env })).TRIAL_SALT;
  await cl.form("/admin/api/billing", { _csrf: csrf, op: "keys", set: "payapp", PAYAPP_LINKVAL: "linkval-new-999999" });
  const after = await applyRuntime({ ...env });
  assert.equal(after.PAYAPP_LINKVAL, "linkval-new-999999");
  assert.equal(after.TRIAL_SALT, before, "소금은 바뀌지 않음");
  await cl.form("/admin/api/keys", { _csrf: csrf, op: "save", group: "other", back: "/admin/keys", ANTHROPIC_API_KEY: "sk-ant-test-1234567" });
  assert.equal(env.DB.q("SELECT agent_readable FROM settings_secrets WHERE name='ANTHROPIC_API_KEY'")[0].agent_readable, 1);
  env.DB.q("UPDATE settings_secrets SET agent_readable=0 WHERE name='ANTHROPIC_API_KEY'");
  await cl.form("/admin/api/keys", { _csrf: csrf, op: "save", group: "other", back: "/admin/keys", ANTHROPIC_API_KEY: "sk-ant-test-7654321" });
  assert.equal(env.DB.q("SELECT agent_readable FROM settings_secrets WHERE name='ANTHROPIC_API_KEY'")[0].agent_readable, 0, "꺼 둔 설정 유지");
});

test("키 검사·사업자 정보 정리 (순수)", () => {
  assert.equal(checkKey("PRICE", "09900"), "9900");
  assert.equal(checkKey("PRICE", "999"), null);
  assert.equal(checkKey("ADMIN_KAKAO_IDS", "1, 2 3"), "1,2,3");
  assert.equal(checkKey("ADSENSE_CLIENT", "ca-pub-1234567890123456"), "ca-pub-1234567890123456");
  assert.equal(checkKey("ADSENSE_CLIENT", "pub-1"), null);
  assert.equal(checkKey("SESSION_SECRET", "anything"), null, "Cloudflare 에만 두는 값은 받지 않음");
  const f = new URLSearchParams({ name: "가|나", owner: "대표", regno: "123-45-67890", email: "a@b.co", addr: "줄\n바꿈" });
  assert.deepEqual(bizValue(f), { ok: true, value: "가 나|대표|123-45-67890||a@b.co||줄 바꿈" });
  assert.equal(bizValue(new URLSearchParams({ name: "가" })).ok, false);
});
