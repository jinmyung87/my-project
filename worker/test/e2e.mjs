// 로컬 E2E: wrangler dev (PAYAPP_MOCK=1) 를 띄운 상태에서 실행. BASE 기본값 http://127.0.0.1:8787
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const BASE = process.env.BASE || "http://127.0.0.1:8787";
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("ok -", m); };
const form = (o) => new URLSearchParams(o);

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1100, height: 900 } });
page.on("pageerror", (e) => assert(false, "page error " + e.message));

// 1) 무료 계산기
await page.goto(BASE + "/");
await page.selectOption("#ins", "33");
assert((await page.textContent("#r_total")) === "1,115,857원", "free calculator matches Excel (3.3%, 20h)");

// 2) 구매 → 가짜 결제 → 이용권 자동 발급
await page.goto(BASE + "/pro.html");
await page.fill("#buy-phone", "010-1234-5678");
await page.check("#buy-agree");
await page.click("#buy-btn");
await page.waitForURL(/__mock\/pay/);
const orderId = new URL(page.url()).searchParams.get("order");
await page.click("#pay");
await page.waitForSelector("#v-issued:not(.hidden)", { timeout: 15000 });
const key = (await page.textContent("#issued-key")).trim();
assert(/^PRO-\w{4}-\w{4}-\w{4}$/.test(key), "license issued " + key);

// 3) PRO 앱 동작
await page.click("text=PRO 시작하기");
await page.waitForSelector("#v-app:not(.hidden)");
await page.fill("#biz", "테스트식당");
await page.fill("#payday", "2027-01-10");
await page.click("#add-emp");
assert((await page.locator("#emp-body tr").count()) === 2, "employee added");
assert((await page.textContent("#s-count")) === "2명", "summary count");
const slip = await page.evaluate(() => { window.print = () => {}; document.querySelector('[data-a="slip"]').click(); return document.getElementById("print-area").innerText; });
assert(slip.includes("임 금 명 세 서") && slip.includes("테스트식당") && slip.includes("1,115,857원"), "payslip rendered");
await page.screenshot({ path: process.env.SHOT || "pro.png", fullPage: true });

// 4) 엑셀 다운로드 (이용권 필요)
let r = await fetch(`${BASE}/api/download?key=${key}`);
assert(r.status === 200 && (await r.arrayBuffer()).byteLength > 10000, "xlsx download with license");
r = await fetch(`${BASE}/api/download?key=PRO-AAAA-BBBB-CCCC`);
assert(r.status === 403, "xlsx blocked without license");

// 5) 결제 통보 보안 · 환불 처리
r = await fetch(`${BASE}/api/payapp/feedback`, { method: "POST", body: form({ userid: "testuser", linkkey: "wrong", linkval: "testval", var1: orderId, pay_state: "4", price: "9900" }) });
assert(r.status === 403, "forged feedback rejected");
r = await fetch(`${BASE}/api/payapp/feedback`, { method: "POST", body: form({ userid: "testuser", linkkey: "testkey", linkval: "testval", var1: orderId, pay_state: "4", price: "9900", mul_no: "1" }) });
assert((await r.text()) === "SUCCESS", "duplicate paid feedback is idempotent");
let v = await (await fetch(`${BASE}/api/license/verify`, { method: "POST", body: JSON.stringify({ key }) })).json();
assert(v.valid && v.key === key, "license still same after duplicate feedback");
r = await fetch(`${BASE}/api/payapp/feedback`, { method: "POST", body: form({ userid: "testuser", linkkey: "testkey", linkval: "testval", var1: orderId, pay_state: "64", price: "9900", mul_no: "1" }) });
assert((await r.text()) === "SUCCESS", "refund feedback accepted");
v = await (await fetch(`${BASE}/api/license/verify`, { method: "POST", body: JSON.stringify({ key }) })).json();
assert(!v.valid, "license revoked after refund");

// 6) 금액 위변조 주문은 발급 안 됨
const o2 = await (await fetch(`${BASE}/api/order`, { method: "POST", body: JSON.stringify({ phone: "01099998888" }) })).json();
await fetch(`${BASE}/api/payapp/feedback`, { method: "POST", body: form({ userid: "testuser", linkkey: "testkey", linkval: "testval", var1: o2.orderId, pay_state: "4", price: "100" }) });
const s2 = await (await fetch(`${BASE}/api/order/${o2.orderId}`)).json();
assert(s2.status === "pending" && !s2.license, "price-mismatch payment not issued");

await browser.close();
console.log("ALL PASSED");
