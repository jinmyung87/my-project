// 가상입찰(연습용) 공고: 메일·목록·건수·고정 주소·sitemap 에서 빠지고, 상세 페이지만 '연습용'이라고 밝힌 채 열린다
import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "../../src/index.js";
import { makeEnv, makeCtx } from "./db.mjs";
import { isPractice, NOT_PRACTICE } from "../../src/util.js";
import { matches, sendDigests, digestEvents, digestSaved } from "../../src/alerts.js";
import { sectionsFor } from "../../src/features/digest-sections.js";
import { computeHas } from "../../src/has.js";
import { refreshCounts } from "../../src/counts.js";

const BASE = "http://127.0.0.1:8790", E = encodeURIComponent;
const kst = (d) => new Date(d.getTime() + 9 * 3600e3).toISOString().slice(0, 19).replace("T", " ");
const days = (n) => new Date(Date.now() + n * 864e5);
async function page(env, path) {
  const ctx = makeCtx();
  const res = await worker.fetch(new Request(BASE + path, { headers: { "user-agent": "Mozilla/5.0 unit" } }), env, ctx);
  await ctx.done();
  return { status: res.status, h: await res.text() };
}
const addBid = (env, no, name, o = {}) => env.DB.q(
  "INSERT INTO bids (id,no,ord,kind,name,org,dminstt,ntce_kind,award_method,presmpt,category,ntce_dt,clse_dt,regions,first_seen,updated_at,src) VALUES (?,?,'000','용역',?,'기관','가온구청',?,'소액수의견적',30000000,'청소용역',?,?,'',?,'t',?)",
  `${no}-000`, no, name, o.kind || "등록공고", kst(days(-1)), o.clse || kst(days(5)), kst(new Date(Date.now() - 3600e3)), o.src || "g2b");
const setup = () => {
  const env = makeEnv({ vars: { SITE_URL: BASE, EMAIL_MOCK: "1" } });
  addBid(env, "REAL", "청사 청소 용역");
  addBid(env, "PRAC", "(가상입찰) 청사 청소 용역 연습");
  return env;
};

test("isPractice (JS) and NOT_PRACTICE (SQL) are the same rule", () => {
  const env = makeEnv({ hist: false, histb: false });
  const names = ["(가상입찰) 청소 용역", "가상입찰 연습", "[가상 입찰] 공사", "청소 용역(가상입찰)", "(가 상 입 찰) 물품", "가상현실 입찰 시스템 구축", "가상 자산 입찰", "청소 용역", ""];
  names.forEach((n, i) => addBid(env, "P" + i, n));
  assert.deepEqual(env.DB.q(`SELECT name FROM bids WHERE ${NOT_PRACTICE} ORDER BY rowid`).map((r) => r.name), names.filter((n) => !isPractice(n)));
  assert.deepEqual(names.map((n) => isPractice({ name: n })), [true, true, true, true, true, false, false, false, false]);
  assert.equal(isPractice(null), false);
});

test("lists, counts, landing pages, the alerts sample and sitemaps leave practice notices out", async () => {
  const env = setup();
  env.DB.q("INSERT INTO bid_events (bid_id,type,at) VALUES ('REAL-000','nobid',?),('PRAC-000','nobid',?),('REAL-000','renotice',?),('PRAC-000','renotice',?)", ...Array(4).fill(days(-1).toISOString()));
  const paths = ["/", "/?sort=clse", "/?sort=amt", `/?q=${E("청소")}`, "/?ev=nobid", "/?ev=renotice", "/?method=quote", `/?kind=${E("용역")}`, `/kind/${E("용역")}`, `/region/${E("부산")}`, `/k/${E("청소")}`, `/m/${E("소액수의")}`, `/c/${E("청소용역")}`, "/alerts", `/alerts?q=${E("청소")}`, "/bid/REAL-000", "/sitemap-bids-1.xml"];
  for (const stored of [false, true]) {
    if (stored) {
      assert.deepEqual(await refreshCounts(env), { active: 1, today: 0, closing: 0 });
      const n = JSON.parse(env.DB.q("SELECT v FROM meta WHERE k='counts'")[0].v).n;
      assert.deepEqual([n["k:용역"][0], n["r:부산"][0], n["m:quote"][0], n["q:청소"][0]], [1, 1, 1, 1]);
      assert.deepEqual(JSON.parse(env.DB.q("SELECT v FROM meta WHERE k='cats'")[0].v).list, [["청소용역", 1]]);
    }
    for (const p of paths) {
      const { status, h } = await page(env, p);
      assert.equal(status, 200, p);
      assert.ok(!h.includes("PRAC-000") && !h.includes("가상입찰"), `${decodeURIComponent(p)} stored=${stored}`);
      assert.ok(h.includes("REAL-000"), `${decodeURIComponent(p)} keeps the real notice`);
    }
    assert.ok((await page(env, `/kind/${E("용역")}`)).h.includes("진행 중인 용역 입찰공고는 1건입니다"));
    assert.ok((await page(env, "/c")).h.includes("청소용역"));
  }
  // 연습용 공고만 있는 분류는 고정 주소로 열어도 공고가 없다
  env.DB.q("UPDATE bids SET category='연습분류' WHERE id='PRAC-000'");
  assert.ok((await page(env, `/c/${E("연습분류")}`)).h.includes('content="noindex'));
});

test("detail page stays reachable, says it is a practice notice, and is not indexed", async () => {
  const env = setup();
  const { status, h } = await page(env, "/bid/PRAC-000");
  assert.equal(status, 200);
  assert.ok(h.includes('id="practice"') && h.includes("연습용 공고(가상입찰)입니다") && h.includes("실제 계약으로 이어지지 않습니다"));
  assert.match(h, /<meta name="robots" content="noindex/);
  assert.ok(!h.includes('rel="canonical"') && h.includes("<title>[연습용] "));
  const real = (await page(env, "/bid/REAL-000")).h;
  assert.ok(!real.includes('id="practice"') && real.includes('rel="canonical"') && !/<meta name="robots" content="noindex/.test(real));
});

test("mail: no practice notice as a new, canceled, saved or re-announced notice", async () => {
  const env = setup(), now = new Date();
  env.DB.q("INSERT INTO subs (id,email,keywords,confirmed,paid_until,created_at) VALUES ('s','s@example.com','청소',1,'2099-01-01T00:00:00.000Z',?)", days(-2).toISOString());
  env.DB.q("INSERT INTO saved_bids (sub_id,bid_no,created_at) VALUES ('s','PRAC',?),('s','REAL',?)", days(-1).toISOString(), days(-1).toISOString());
  env.DB.q("UPDATE bids SET clse_dt=?", kst(days(0.8)));
  assert.equal(matches({ keywords: "청소" }, { name: "(가상입찰) 청소", kind: "용역" }), false);
  assert.equal(matches({ keywords: "청소" }, { name: "(가상입찰) 청소", kind: "용역" }, undefined, { ignoreState: true }), false);
  assert.deepEqual([...(await digestSaved(env, now, kst(days(-3)))).get("s")].map((r) => r.no), ["REAL"]);
  assert.equal(await sendDigests(env, BASE, now), 1);
  const [m] = env.DB.q("SELECT subject, html FROM outbox");
  assert.ok(m.html.includes("REAL-000") && !m.html.includes("PRAC-000") && !(m.subject + m.html).includes("가상입찰"));
  // 취소된 연습용 공고
  addBid(env, "PX", "(가상입찰) 청소 취소", { kind: "취소공고" }); addBid(env, "RX", "실제 청소 취소", { kind: "취소공고" });
  env.DB.q("INSERT INTO bid_events (bid_id,type,at) VALUES ('PX-000','cancel',?),('RX-000','cancel',?)", now.toISOString(), now.toISOString());
  assert.deepEqual((await digestEvents(env, days(-1).toISOString())).cancels.map((x) => x.row.no), ["RX"]);
  // 유찰·재공고 구역
  const ev = (name) => ({ bid_id: name, type: "nobid", at: now.toISOString(), name, kind: "용역", org: "", dminstt: "", clse_dt: "", detail: "" });
  const ctx = { f: { on: (k) => k === "rebid" }, byUser: new Map(), events: [ev("실제 청소"), ev("(가상입찰) 청소")], since: "", sinceIso: "", today: kst(now).slice(0, 10) };
  const [sec] = sectionsFor(ctx, { keywords: "청소", kinds: "용역", user_id: 1 });
  assert.equal(sec.count, 1);
});

test("a practice notice saved in the 서류함 is labelled; a source with only practice notices is not advertised", async () => {
  const env = setup();
  env.DB.q("INSERT INTO subs (id,email,keywords,confirmed,paid_until,created_at) VALUES (?,'s@example.com','청소',1,'2099-01-01T00:00:00.000Z',?)", "a".repeat(32), days(-2).toISOString());
  env.DB.q("INSERT INTO saved_bids (sub_id,bid_no,created_at) VALUES (?,'PRAC',?)", "a".repeat(32), days(-1).toISOString());
  assert.ok((await page(env, `/manage/${"a".repeat(32)}/saved`)).h.includes("연습용 공고(가상입찰)</b> · 메일로 알리지 않습니다"));
  addBid(env, "lh:1", "(가상입찰) LH 연습", { src: "lh" });
  assert.equal((await computeHas(env)).src.lh, undefined);
  addBid(env, "lh:2", "LH 실제 공고", { src: "lh" });
  assert.equal((await computeHas(env)).src.lh, true);
});
