// 로컬 E2E (wrangler dev --test-scheduled, .dev.vars 의 MOCK=1 상태에서 실행). 브라우저 없이 HTTP 요청만으로 검사한다.
//   BASE     서버 주소 (기본 http://127.0.0.1:8788)
//   PERSIST  wrangler dev 를 --persist-to 로 띄웠다면 같은 경로
import { execSync } from "node:child_process";
const BASE = process.env.BASE || "http://127.0.0.1:8788";
const PERSIST = process.env.PERSIST ? ` --persist-to "${process.env.PERSIST}"` : "";
let passed = 0;
const ok = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } passed++; console.log("ok -", m); };
const sql = (q) => JSON.parse(execSync(`npx wrangler d1 execute bid-alert --local --json${PERSIST} --command "${q.replace(/"/g, '\\"')}"`, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }))[0].results;
const get = (p, init) => fetch(BASE + p, { redirect: "manual", ...init });
const page = async (p) => (await get(p)).text();
const post = (p, body, headers = {}) => get(p, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
const form = (p, o = {}) => get(p, { method: "POST", body: new URLSearchParams(o) });
const cron = async (c) => { await fetch(`${BASE}/__scheduled?cron=${encodeURIComponent(c)}`); await new Promise((r) => setTimeout(r, 1500)); };
const fb = (o) => form("/api/payapp/feedback", o);
const bids = (html) => (html.match(/class="bid"/g) || []).length;
const days = (iso) => Math.round((new Date(iso) - Date.now()) / 864e5);
const paidUntil = (id) => sql(`SELECT paid_until FROM subs WHERE id='${id}'`)[0].paid_until;
const E = encodeURIComponent;

sql("DELETE FROM bids; DELETE FROM subs; DELETE FROM orders; DELETE FROM outbox; DELETE FROM meta; DELETE FROM trials; DELETE FROM logs; DELETE FROM searches; DELETE FROM daily;");

// 1) 매시 수집
await cron("7 * * * *");
const n = sql("SELECT COUNT(*) AS n FROM bids")[0].n;
ok(n === 8, `hourly sync stored ${n} bids`);
const cctv = sql("SELECT * FROM bids WHERE name LIKE '%CCTV%'")[0];
ok(cctv.regions === "부산광역시" && cctv.kind === "물품", "region limit attached to bid");
ok(sql("SELECT licenses FROM bids WHERE name LIKE '%청소%'")[0].licenses === "건물위생관리업", "license limit attached");

// 2) 무료 검색·상세·색인용 페이지
let h = await page("/");
ok(bids(h) === 8, "home lists active bids");
ok(h.includes('rel="canonical"') && h.includes("application/ld+json"), "home has canonical + structured data");
ok(bids(await page("/?q=" + E("청소"))) === 1, "keyword search");
ok(bids(await page("/?region=" + E("부산"))) === 4, "region filter keeps unrestricted + 부산");
ok(bids(await page("/?region=" + E("충남"))) === 4, "short region name matches 충청남도");
ok(bids(await page("/kind/" + E("공사"))) === 2 && bids(await page("/region/" + E("부산"))) === 4, "kind / region landing pages");
ok(bids(await page("/k/" + E("청소"))) === 1 && (await get("/k/" + E("없는키워드"))).status === 404, "keyword landing page (whitelist only)");
ok(bids(await page("/c/" + E("도장공사"))) === 1 && (await get("/c/" + E("없는분류"))).status === 404, "category landing page");
ok((await page("/?kind=" + E("용역") + "&sort=amt")).includes('content="noindex'), "filter combinations are not indexed");
h = await page("/bid/" + cctv.id);
ok(h.includes("CCTV") && h.includes("나라장터 원문 공고 보기") && h.includes(`/bid/${cctv.id}"`), "detail page");
ok((await get("/bid/" + cctv.id, { method: "HEAD" })).status === 200, "HEAD request works");
const hd = (await get("/")).headers;
ok(hd.get("x-content-type-options") === "nosniff" && hd.get("x-frame-options") === "DENY", "security headers");
h = await page("/alerts");
ok(h.includes('id="faq"') && h.includes('id="price"') && h.includes("FAQPage"), "alerts landing has how-to, pricing, FAQ");

// 3) 알림 신청 → 확인 메일
const input = { email: "owner@example.com", keywords: "청소, CCTV", kinds: "물품,용역,공사", region: "부산" };
ok((await post("/api/subscribe", input, { origin: "https://evil.example" })).status === 403, "cross-site subscribe rejected");
let r = await (await post("/api/subscribe", input)).json();
ok(r.ok && r.preview === 1, "preview: 부산 company matches only CCTV (청소 is 서울-only)");
const sub = sql("SELECT * FROM subs")[0];
ok(sub.confirmed === 0 && !sub.paid_until, "subscription pending until email confirmed");
ok(sql("SELECT html FROM outbox WHERE subject LIKE '%이메일 확인%'")[0].html.includes(`/confirm/${sub.id}`), "confirmation email queued");
for (let i = 0; i < 4; i++) await post("/api/subscribe", input);
ok(sql("SELECT COUNT(*) AS n FROM outbox WHERE subject LIKE '%이메일 확인%'")[0].n === 3, "confirmation emails capped at 3 per day per address");
sql(`DELETE FROM subs WHERE id <> '${sub.id}'`);

// 4) 이메일 확인: 링크(GET)는 버튼만, 버튼(POST)으로 체험 시작
h = await page(`/confirm/${sub.id}`);
ok(h.includes('method="post"') && sql("SELECT confirmed FROM subs")[0].confirmed === 0, "opening the link alone does not confirm (mail scanners)");
r = await form(`/confirm/${sub.id}`);
ok(r.status === 303 && r.headers.get("location").endsWith(`/manage/${sub.id}`), "confirm redirects to manage page");
h = await page(`/manage/${sub.id}`);
ok(h.includes("무료 체험 중") && days(paidUntil(sub.id)) === 7, "confirm starts 7-day trial");
ok((await get(`/manage/${sub.id}`)).headers.get("cache-control").includes("no-store"), "manage page is not cached");
ok(sql("SELECT COUNT(*) AS n FROM outbox WHERE subject LIKE '%설정이 완료%'")[0].n === 1, "welcome email sent");

// 5) 아침 7시 발송
await cron("0 22 * * *");
const digest = sql("SELECT * FROM outbox WHERE subject LIKE '%CCTV%'");
ok(digest.length === 1 && digest[0].html.includes("CCTV") && !digest[0].html.includes("청소용역"), "digest has only matching bids");
await cron("0 22 * * *");
ok(sql("SELECT COUNT(*) AS n FROM outbox WHERE subject LIKE '%CCTV%'")[0].n === 1, "no duplicate digest for already-sent bids");

// 6) 결제 → 30일 연장
r = await (await post("/api/order", { sub: sub.id, phone: "01012345678" })).json();
const orderId = new URL(r.payurl).searchParams.get("order");
ok(/^[0-9a-f]{32}$/.test(orderId), "order created, mock pay url returned");
await form("/__mock/complete", { order: orderId });
const paid = paidUntil(sub.id);
ok(days(paid) === 37, "payment extends trial by 30 days (37)");
ok((await page(`/manage/${sub.id}?paid=1`)).includes("결제가 확인되었습니다"), "manage page shows payment confirmation");

// 7) 결제 통보 보안 · 중복 · 환불 · 환불 뒤 재통보
const good = { userid: "testuser", linkkey: "testkey", linkval: "testval", var1: orderId, price: "9900" };
r = await fb({ ...good, linkkey: "bad", pay_state: "4" });
ok(r.status === 403, "forged feedback rejected");
await Promise.all([fb({ ...good, pay_state: "4" }), fb({ ...good, pay_state: "4" })]);
ok(paidUntil(sub.id) === paid, "duplicate paid feedback does not extend twice");
await fb({ ...good, pay_state: "64" });
ok(days(paidUntil(sub.id)) === 7, "refund removes the 30 days");
await fb({ ...good, pay_state: "64" });
await fb({ ...good, pay_state: "4" });
ok(days(paidUntil(sub.id)) === 7, "repeated refund / late paid notice after refund change nothing");

// 8) 정정 공고가 나오면 이전 차수는 목록에서 빠진다
const raw = cctv.id.split("-")[0];
sql(`INSERT INTO bids (id,no,ord,kind,name,ntce_kind,clse_dt,ntce_dt,regions,first_seen,updated_at) SELECT '${raw}-001',no,'001',kind,name,'변경공고',clse_dt,ntce_dt,regions,first_seen,updated_at FROM bids WHERE id='${cctv.id}'`);
h = await page("/?q=CCTV");
ok(!h.includes(`/bid/${cctv.id}"`) && h.includes(`/bid/${raw}-001"`) && (await page("/bid/" + cctv.id)).includes("정정된 공고입니다"), "older revision hidden, detail points to latest");
sql(`DELETE FROM bids WHERE id='${raw}-001'`);

// 9) SEO · 수신 중단 · 체험 재사용 방지
h = await page("/sitemap.xml");
ok(h.includes(`/bid/${cctv.id}`) && h.includes("/kind/") && h.includes("/region/"), "sitemap lists bid + landing pages");
await page(`/unsubscribe/${sub.id}`);
ok(sql("SELECT COUNT(*) AS n FROM subs")[0].n === 1, "opening unsubscribe link alone does not delete");
await form(`/unsubscribe/${sub.id}`);
ok(sql("SELECT COUNT(*) AS n FROM subs")[0].n === 0 && sql("SELECT COUNT(*) AS n FROM outbox WHERE to_email='owner@example.com'")[0].n === 0, "unsubscribe deletes email and its send log");
await post("/api/subscribe", { ...input, email: "Owner+again@example.com" });
const again = sql("SELECT * FROM subs")[0];
await form(`/confirm/${again.id}`);
ok(!paidUntil(again.id), "no second free trial after unsubscribing (even with +alias)");

// 10) 운영 감시: 검색어 집계와 일일 성과 스냅샷
ok(sql("SELECT n, hits FROM searches WHERE q='cctv'")[0].n >= 1, "search terms are counted");
const dailyRow = JSON.parse(sql("SELECT json FROM daily ORDER BY day DESC LIMIT 1")[0].json);
ok(dailyRow.bids_new >= 8 && dailyRow.subs_new >= 1 && Array.isArray(dailyRow.alerts), "daily metrics snapshot saved by morning job");
ok(sql("SELECT COUNT(*) AS n FROM logs WHERE level='error'")[0].n === 0, "no errors logged during the run");

console.log(`ALL PASSED (${passed})`);
