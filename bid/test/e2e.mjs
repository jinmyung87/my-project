// 로컬 E2E (wrangler dev --test-scheduled, .dev.vars 의 MOCK=1 상태에서 실행)
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const BASE = process.env.BASE || "http://127.0.0.1:8788";
const ok = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("ok -", m); };
const sql = (q) => JSON.parse(execFileSync("npx", ["wrangler", "d1", "execute", "bid-alert", "--local", "--json", "--command", q], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }))[0].results;
const cron = (c) => fetch(`${BASE}/__scheduled?cron=${encodeURIComponent(c)}`);
const fb = (o) => fetch(`${BASE}/api/payapp/feedback`, { method: "POST", body: new URLSearchParams(o) });

sql("DELETE FROM bids; DELETE FROM subs; DELETE FROM orders; DELETE FROM outbox; DELETE FROM meta;");

// 1) 매시 수집
await cron("7 * * * *");
await new Promise((r) => setTimeout(r, 1500));
const n = sql("SELECT COUNT(*) AS n FROM bids")[0].n;
ok(n === 8, `hourly sync stored ${n} bids`);
const cctv = sql("SELECT * FROM bids WHERE name LIKE '%CCTV%'")[0];
ok(cctv.regions === "부산광역시" && cctv.kind === "물품", "region limit attached to bid");
ok(sql("SELECT licenses FROM bids WHERE name LIKE '%청소%'")[0].licenses === "건물위생관리업", "license limit attached");

// 2) 무료 검색·상세 페이지
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1000, height: 900 } });
page.on("pageerror", (e) => ok(false, "page error " + e.message));
await page.goto(BASE + "/");
ok((await page.locator("a.bid").count()) === 8, "home lists active bids");
await page.goto(BASE + "/?q=" + encodeURIComponent("청소"));
ok((await page.locator("a.bid").count()) === 1, "keyword search");
await page.goto(BASE + "/?region=" + encodeURIComponent("부산"));
const busan = await page.locator("a.bid").count();
ok(busan === 4, `region filter keeps unrestricted + 부산 (${busan})`);
await page.goto(BASE + "/bid/" + cctv.id);
ok((await page.textContent("h1")).includes("CCTV") && (await page.content()).includes("나라장터 원문 공고 보기"), "detail page");
await page.screenshot({ path: process.env.SHOT_DIR ? process.env.SHOT_DIR + "/detail.png" : "detail.png", fullPage: true });

// 3) 알림 신청 → 확인 메일
await page.goto(BASE + "/alerts");
await page.fill("#email", "owner@example.com");
await page.fill("#keywords", "청소, CCTV");
await page.selectOption("#region", "부산");
await page.check("#agree");
await page.click("#submit");
await page.waitForFunction(() => document.getElementById("msg").textContent.includes("확인 메일"));
ok((await page.textContent("#msg")).includes("1건"), "preview: 부산 company matches only CCTV (청소 is 서울-only)");
const sub = sql("SELECT * FROM subs")[0];
ok(sub.confirmed === 0 && !sub.paid_until, "subscription pending until email confirmed");
ok(sql("SELECT html FROM outbox WHERE subject LIKE '%이메일 확인%'")[0].html.includes(`/confirm/${sub.id}`), "confirmation email queued");

// 4) 이메일 확인 → 7일 체험 시작
await page.goto(`${BASE}/confirm/${sub.id}`);
ok(page.url().includes(`/manage/${sub.id}`) && (await page.content()).includes("이용 중"), "confirm starts trial");
const trialUntil = sql(`SELECT paid_until FROM subs WHERE id='${sub.id}'`)[0].paid_until;
ok(Math.round((new Date(trialUntil) - Date.now()) / 864e5) === 7, "trial = 7 days");
await page.screenshot({ path: process.env.SHOT_DIR ? process.env.SHOT_DIR + "/manage.png" : "manage.png", fullPage: true });

// 5) 아침 7시 발송
await cron("0 22 * * *");
await new Promise((r) => setTimeout(r, 1500));
const digest = sql("SELECT * FROM outbox WHERE subject LIKE '%맞춤 공고%'");
ok(digest.length === 1 && digest[0].html.includes("CCTV") && !digest[0].html.includes("청소용역"), "digest has only matching bids");
await cron("0 22 * * *");
await new Promise((r) => setTimeout(r, 1500));
ok(sql("SELECT COUNT(*) AS n FROM outbox WHERE subject LIKE '%맞춤 공고%'")[0].n === 1, "no duplicate digest for already-sent bids");

// 6) 결제 → 30일 연장
await page.goto(`${BASE}/manage/${sub.id}`);
await page.fill("#phone", "01012345678");
await page.click("#pay");
await page.waitForURL(/__mock\/pay/);
const orderId = new URL(page.url()).searchParams.get("order");
await page.click("#pay");
await page.waitForURL(/manage/);
const paidUntil = sql(`SELECT paid_until FROM subs WHERE id='${sub.id}'`)[0].paid_until;
ok(Math.round((new Date(paidUntil) - Date.now()) / 864e5) === 37, "payment extends trial by 30 days (37)");

// 7) 결제 통보 보안 · 중복 · 환불
let r = await fb({ userid: "testuser", linkkey: "bad", linkval: "testval", var1: orderId, pay_state: "4", price: "9900" });
ok(r.status === 403, "forged feedback rejected");
await fb({ userid: "testuser", linkkey: "testkey", linkval: "testval", var1: orderId, pay_state: "4", price: "9900" });
ok(sql(`SELECT paid_until FROM subs WHERE id='${sub.id}'`)[0].paid_until === paidUntil, "duplicate paid feedback does not extend twice");
await fb({ userid: "testuser", linkkey: "testkey", linkval: "testval", var1: orderId, pay_state: "64", price: "9900" });
const afterRefund = sql(`SELECT paid_until FROM subs WHERE id='${sub.id}'`)[0].paid_until;
ok(Math.round((new Date(afterRefund) - Date.now()) / 864e5) === 7, "refund removes the 30 days");

// 8) SEO · 수신거부
r = await fetch(BASE + "/sitemap.xml");
ok((await r.text()).includes(`/bid/${cctv.id}`), "sitemap lists bid pages");
await page.goto(`${BASE}/unsubscribe/${sub.id}`);
ok(sql("SELECT COUNT(*) AS n FROM subs")[0].n === 0, "unsubscribe deletes email");

await browser.close();
console.log("ALL PASSED");
