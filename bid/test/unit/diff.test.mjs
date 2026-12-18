// [출시 3] 정정공고 전후 비교: diffBid·summary·pack/unpack(순수), recordChanges·backfillChanges(DB), 아침 메일의 정정·취소 구역, 공고 상세의 표
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeEnv } from "./db.mjs";
import { diffBid, summary, packChange, unpackChange, changeLine, recordChanges, backfillChanges, DETAIL_MAX, CHANGE_NOTE, CHANGE_NONE, CHANGE_NOPREV } from "../../src/collect/diff.js";
import { sendDigests, matches, bidRowHtml, CANCEL_NOTE } from "../../src/alerts.js";
import { changeBox, bidDecor } from "../../src/features/index.js";
import { EVENT_LABEL } from "../../src/collect/read.js";

const kst = (d) => new Date(d.getTime() + 9 * 3600e3).toISOString().slice(0, 19).replace("T", " ");
const att = (...n) => JSON.stringify(n.map((x) => ({ n: x, u: `https://www.g2b.go.kr/f/${encodeURIComponent(x)}`, k: "spec" })));
const PREV = { id: "N1-000", no: "N1", ord: "000", name: "청사 청소 용역", ntce_kind: "등록공고", clse_dt: "2026-12-22 18:00:00", openg_dt: "2026-12-23 10:00:00", presmpt: 50000000, budget: 55000000,
  regions: "경기도,서울특별시", licenses: "건물위생관리업", lwlt_rate: 87.745, award_method: "적격심사제", qual: JSON.stringify({ qlfctDt: "2026-12-21 18:00" }), attach: att("공고문.hwp", "과업지시서.hwp", "내역서.xlsx") };

test("diffBid: only changed fields, with before/after text", () => {
  const next = { ...PREV, id: "N1-001", ord: "001", ntce_kind: "변경공고", clse_dt: "2026-12-26 18:00:00", presmpt: 48000000, regions: "서울특별시, 경기도", attach: att("공고문.hwp", "과업지시서(정정).hwp", "내역서.xlsx") };
  const d = diffBid(PREV, next);
  assert.deepEqual(d.map((x) => x.k), ["clse_dt", "presmpt", "attach"], "region order alone is not a change");
  assert.deepEqual(d[0], { k: "clse_dt", label: "입찰 마감", before: "2026-12-22 18:00", after: "2026-12-26 18:00" });
  assert.equal(d[1].before, "50,000,000원"); assert.equal(d[1].after, "48,000,000원");
  assert.equal(d[2].n, 2);
  assert.ok(d[2].before.includes("빠진 파일 1개: 과업지시서.hwp") && d[2].after.includes("새 파일 1개: 과업지시서(정정).hwp"));
  assert.equal(summary(d), "마감 12-22 18:00 → 12-26 18:00, 추정가격 변경, 첨부 2개 바뀜");
  assert.deepEqual(diffBid(PREV, { ...PREV }), []);
  assert.deepEqual(diffBid(null, PREV), []);
});

test("diffBid: all fields; one-sided empties are not reported (except region/licence newly registered)", () => {
  const next = { ...PREV, openg_dt: "2026-12-27 11:00:00", budget: 60000000, name: "청사 청소 용역(정정)", regions: "경기도", licenses: "건물위생관리업 / 소독업", lwlt_rate: 88, award_method: "협상에 의한 계약", qual: { qlfctDt: "2026-12-25 18:00" } };
  assert.deepEqual(diffBid(PREV, next).map((x) => x.k), ["openg_dt", "qlfct_dt", "budget", "name", "regions", "licenses", "lwlt_rate", "award_method"]);
  // 한쪽이 비어 있으면(수집 전·보관 기간 정리) 바뀐 것으로 보지 않는다
  const wiped = { ...PREV, clse_dt: "", presmpt: null, budget: null, lwlt_rate: null, award_method: "", qual: null, attach: null, regions: "", licenses: "" };
  assert.deepEqual(diffBid(wiped, PREV).map((x) => x.k), ["regions", "licenses"], "newly registered region/licence is reported");
  assert.equal(diffBid(wiped, PREV)[0].before, "등록된 제한 없음");
  assert.deepEqual(diffBid(PREV, wiped), [], "a restriction that disappears may just be missing child rows: not reported");
  assert.deepEqual(diffBid({ ...PREV, award_method: "적격 심사제" }, PREV), [], "spacing is not a change");
  assert.deepEqual(diffBid({ ...PREV, attach: "{broken" }, PREV), []);
});

test("summary: within 120 chars, drops trailing items; pack/unpack: within the column cap, labels restored", () => {
  const long = "가".repeat(300);
  const items = diffBid(PREV, { ...PREV, clse_dt: "2026-12-26 18:00:00", openg_dt: "2026-12-27 11:00:00", presmpt: 1, budget: 2, name: long, regions: long, licenses: long, lwlt_rate: 88, award_method: long,
    qual: { qlfctDt: "2026-12-25 18:00" }, attach: att(long + "1", long + "2", long + "3", long + "4") });
  assert.equal(items.length, 11);
  const s = summary(items);
  assert.ok(s.length <= 120 && /외 \d+항목$/.test(s), s);
  assert.equal(summary([]), ""); assert.equal(summary(null), "");
  const packed = packChange(items, { from: "N1-000", rsn: "사유 ".repeat(200) });
  assert.ok(packed.length <= DETAIL_MAX, String(packed.length));
  const u = unpackChange(packed);
  assert.equal(u.from, "N1-000"); assert.equal(u.items.length, 11); assert.equal(u.items[0].label, "입찰 마감"); assert.equal(u.items[0].after, "2026-12-26 18:00");
  assert.equal(summary(u.items).split(",")[0], s.split(",")[0], "the mail line survives the round trip");
  assert.equal(unpackChange("not json"), null); assert.equal(unpackChange(""), null); assert.equal(unpackChange('{"d":1}'), null);
  assert.deepEqual(unpackChange('{"v":1,"d":[{"k":"__proto__","b":"x","a":"y"},{"k":"evil","b":"x","a":"y"}]}').items, [], "unknown keys are dropped");
  assert.equal(changeLine(unpackChange(packChange([], { from: "N1-000" }))), CHANGE_NONE);
  assert.equal(changeLine(unpackChange(packChange([], { noPrev: true }))), CHANGE_NOPREV);
  assert.ok(!/예측|추천|낙찰 확률/.test(CHANGE_NOTE + CHANGE_NONE + CHANGE_NOPREV + CANCEL_NOTE));
  assert.equal(EVENT_LABEL.change, "정정");
});

// ---------------------------------------------------------------- DB
const COLS = ["id", "no", "ord", "kind", "name", "org", "dminstt", "ntce_kind", "presmpt", "budget", "category", "ntce_dt", "clse_dt", "openg_dt", "regions", "licenses", "lwlt_rate", "award_method", "qual", "attach", "raw", "re_ntce", "first_seen", "updated_at", "src"];
function addBid(env, o) {
  const [no, ord] = o.id.split(/-(?=[^-]*$)/);
  const r = { no, ord, kind: "용역", name: "청사 청소 용역", org: "경기도", dminstt: "경기도청", ntce_kind: "등록공고", presmpt: 50000000, budget: null, category: "청소", ntce_dt: "2026-12-01 09:00:00",
    clse_dt: "2099-12-22 18:00:00", openg_dt: "2099-12-23 10:00:00", regions: "", licenses: "", lwlt_rate: null, award_method: "", qual: null, attach: null, raw: "{}", re_ntce: 0, first_seen: "2026-12-01 09:00:00", updated_at: "2026-12-01 09:00:00", src: "g2b", ...o };
  env.DB.q(`INSERT INTO bids (${COLS.join(",")}) VALUES (${COLS.map(() => "?").join(",")})`, ...COLS.map((k) => r[k]));
}
const events = (env, type) => env.DB.q("SELECT * FROM bid_events WHERE type=? ORDER BY bid_id", type);

test("recordChanges: one change event per corrected notice, compared with the previous ord; idempotent; cancel/renotice skipped", async () => {
  const env = makeEnv();
  const now = new Date("2026-12-08T01:00:00Z");
  addBid(env, { id: "A-000" });
  addBid(env, { id: "A-001", ntce_kind: "변경공고", clse_dt: "2099-12-26 18:00:00", raw: JSON.stringify({ chgNtceRsn: "입찰 마감일시 연장" }) });
  addBid(env, { id: "A-002", ntce_kind: "변경공고", clse_dt: "2099-12-28 18:00:00" });
  addBid(env, { id: "B-001", ntce_kind: "변경공고" });                       // 이전 차수가 없다
  addBid(env, { id: "C-000" }); addBid(env, { id: "C-001", ntce_kind: "취소공고" });
  addBid(env, { id: "D-000" }); addBid(env, { id: "D-001", ntce_kind: "재공고", re_ntce: 1 });
  addBid(env, { id: "E-000" });
  const ids = env.DB.q("SELECT id FROM bids").map((r) => r.id);
  const r = await recordChanges(env, ids, { now });
  assert.deepEqual(r, { checked: 5, written: 3 });
  const ev = events(env, "change");
  assert.deepEqual(ev.map((e) => [e.bid_id, e.ref, e.at]), [["A-001", "A-000", now.toISOString()], ["A-002", "A-001", now.toISOString()], ["B-001", "", now.toISOString()]]);
  const a1 = unpackChange(ev[0].detail);
  assert.equal(a1.rsn, "입찰 마감일시 연장"); assert.equal(summary(a1.items), "마감 12-22 18:00 → 12-26 18:00");
  assert.equal(summary(unpackChange(ev[1].detail).items), "마감 12-26 18:00 → 12-28 18:00", "compared with the ord just before, not the first one");
  assert.equal(unpackChange(ev[2].detail).noPrev, true);
  // 다시 돌려도 그대로 (이미 있는 공고는 다시 비교하지 않는다)
  env.DB.q("UPDATE bids SET clse_dt='2099-12-30 18:00:00' WHERE id='A-001'");
  assert.deepEqual(await recordChanges(env, ids, { now: new Date("2026-12-08T02:00:00Z") }), { checked: 5, written: 0 });
  assert.deepEqual(events(env, "change").map((e) => e.detail), ev.map((e) => e.detail));
  assert.deepEqual(await recordChanges(env, ["E-000", null, 5, "x"], { now }), { checked: 0, written: 0 });
});

test("recordChanges: more ids than one D1 query can bind (100)", async () => {
  const env = makeEnv();
  for (let i = 0; i < 120; i++) { addBid(env, { id: `M${i}-000` }); addBid(env, { id: `M${i}-001`, ntce_kind: "변경공고", presmpt: 60000000 }); }
  const r = await recordChanges(env, env.DB.q("SELECT id FROM bids").map((x) => x.id), { now: new Date("2026-12-08T01:00:00Z") });
  assert.deepEqual(r, { checked: 120, written: 120 });
  assert.equal(events(env, "change").filter((e) => summary(unpackChange(e.detail).items) === "추정가격 변경").length, 120);
});

test("backfillChanges: fills old corrected notices in steps; event time = when the notice first arrived", async () => {
  const env = makeEnv();
  for (let i = 0; i < 5; i++) { addBid(env, { id: `K${i}-000` }); addBid(env, { id: `K${i}-001`, ntce_kind: "변경공고", presmpt: 70000000, first_seen: "2026-11-20 10:00:00" }); }
  const now = new Date("2026-12-08T01:00:00Z");
  const a = await backfillChanges(env, { limit: 3, now });
  assert.deepEqual([a.written, a.left, a.done], [3, 2, false]);
  const b = await backfillChanges(env, { limit: 3, now });
  assert.deepEqual([b.written, b.left, b.done], [2, 0, true]);
  assert.deepEqual((await backfillChanges(env, { limit: 3, now })).written, 0);
  assert.ok(events(env, "change").every((e) => e.at === "2026-11-20T01:00:00.000Z"), "old corrections do not look recent");
  assert.equal(JSON.parse(env.DB.q("SELECT v FROM meta WHERE k='change_backfill'")[0].v).done, true);
});

// ---------------------------------------------------------------- 아침 메일
const addSub = (env, id, email, extra = {}) => {
  const o = { id, email, keywords: "청소", confirmed: 1, paid_until: "2099-01-01T00:00:00.000Z", created_at: "2026-11-01T00:00:00.000Z", ...extra };
  const k = Object.keys(o);
  env.DB.q(`INSERT INTO subs (${k.join(",")}) VALUES (${k.map(() => "?").join(",")})`, ...k.map((x) => o[x]));
};
const mailTo = (env, to) => env.DB.q("SELECT subject, html FROM outbox WHERE to_email=? ORDER BY id DESC", to)[0];

test("matches: ignoreState skips only the cancel/closed checks; bidRowHtml takes several escaped note lines", () => {
  const sub = { keywords: "청소", kinds: "용역" };
  const b = { kind: "용역", name: "청사 청소", category: "", dminstt: "", ntce_kind: "취소공고", clse_dt: "2000-01-01 00:00:00" };
  assert.equal(matches(sub, b, "2026-12-08 00:00:00"), false);
  assert.equal(matches(sub, b, "2026-12-08 00:00:00", { ignoreState: true }), true);
  assert.equal(matches({ ...sub, keywords: "도로" }, b, "2026-12-08 00:00:00", { ignoreState: true }), false);
  const h = bidRowHtml({ id: "x", kind: "용역", name: "n", clse_dt: "" }, "https://x", "", ["정정: <b>", "", "참가자격: 확인"]);
  assert.ok(h.includes("정정: &lt;b&gt;") && h.includes("참가자격: 확인") && !h.includes("<b>정정"));
  assert.ok(bidRowHtml({ id: "x", kind: "용역", name: "n", clse_dt: "" }, "https://x", "", "한 줄").includes("한 줄"));
});

test("digest: corrected notices get their own section with the before/after line; cancelled notices are announced once", async () => {
  const env = makeEnv({ vars: { EMAIL_MOCK: "1" } });
  const now = new Date();
  const ago = (h) => new Date(now.getTime() - h * 3600e3);
  const last = ago(24).toISOString();
  const old = kst(ago(48)), fresh = kst(ago(2));
  // 새 공고 1건, 정정 1건(이전 차수는 지난 메일 전에 들어옴)
  addBid(env, { id: "NEW-000", name: "새 청소 용역", first_seen: fresh });
  addBid(env, { id: "CH-000", name: "도서관 청소 용역", first_seen: old, clse_dt: "2099-12-22 18:00:00" });
  addBid(env, { id: "CH-001", name: "도서관 청소 용역", ntce_kind: "변경공고", first_seen: fresh, clse_dt: "2099-12-26 18:00:00", raw: JSON.stringify({ chgNtceRsn: "마감 <연장>" }) });
  await recordChanges(env, ["CH-001"], { now: ago(2) });
  // 취소: 지난 메일 전에 들어온 공고가 그 뒤에 취소됨 (새 차수로)
  addBid(env, { id: "CA-000", name: "체육관 청소 <용역>", first_seen: old });
  addBid(env, { id: "CA-001", name: "체육관 청소 <용역>", ntce_kind: "취소공고", first_seen: fresh });
  // 취소: 같은 행이 취소공고로 바뀐 경우 (새 차수 없음)
  addBid(env, { id: "CB-000", name: "수영장 청소 용역", ntce_kind: "취소공고", first_seen: old });
  // 지난 메일 뒤에 올라왔다가 바로 취소된 공고 (보낸 적 없음), 조건에 안 맞는 취소, 지난 메일 전에 이미 취소된 공고
  addBid(env, { id: "CC-000", name: "주차장 청소 용역", first_seen: fresh }); addBid(env, { id: "CC-001", name: "주차장 청소 용역", ntce_kind: "취소공고", first_seen: fresh });
  addBid(env, { id: "CD-000", name: "도로 포장 공사", category: "포장", first_seen: old }); addBid(env, { id: "CD-001", name: "도로 포장 공사", category: "포장", ntce_kind: "취소공고", first_seen: fresh });
  addBid(env, { id: "CE-000", name: "옛 청소 용역", first_seen: old }); addBid(env, { id: "CE-001", name: "옛 청소 용역", ntce_kind: "취소공고", first_seen: old });
  const ev = (id, at) => env.DB.q("INSERT INTO bid_events (bid_id, type, at) VALUES (?, 'cancel', ?)", id, at.toISOString());
  ev("CA-001", ago(2)); ev("CB-000", ago(2)); ev("CC-001", ago(1)); ev("CD-001", ago(2)); ev("CE-001", ago(30));
  addSub(env, "reg", "reg@example.com", { last_sent: last });
  addSub(env, "first", "first@example.com");                                   // 한 번도 받지 않은 구독
  addSub(env, "late", "late@example.com", { last_sent: last, created_at: ago(30).toISOString(), confirmed_at: ago(30).toISOString(), keywords: "체육관" }); // 취소 전 공고가 구독 시작 3일 전보다 오래되지 않음
  addSub(env, "only", "only@example.com", { last_sent: last, keywords: "수영장" }); // 새 공고 없이 취소만

  assert.equal(await sendDigests(env, "https://x", now), 4);
  const m = mailTo(env, "reg@example.com");
  assert.ok(m.subject.includes("정정 1건") && m.subject.includes("취소 2건"), m.subject);
  const h = m.html;
  assert.ok(h.includes("오늘의 맞춤 입찰공고 2건") && h.includes("새 공고 1건") && h.includes("정정된 공고 1건"), "sections split");
  assert.ok(h.indexOf("새 청소 용역") < h.indexOf("정정된 공고 1건") && h.indexOf("정정된 공고 1건") < h.indexOf("도서관 청소 용역"), "corrected notice sits under its own heading");
  assert.ok(h.includes("정정: 마감 12-22 18:00 → 12-26 18:00 (공고에 적힌 사유: 마감 &lt;연장&gt;)"), "before/after line, escaped reason");
  assert.ok(h.includes(CHANGE_NOTE) && h.includes("공고문과 발주기관에 확인하세요"));
  assert.ok(h.includes("취소된 공고 2건") && h.includes("체육관 청소 &lt;용역&gt;") && h.includes("수영장 청소 용역") && h.includes(CANCEL_NOTE));
  assert.ok(h.includes("/bid/CA-001?utm_source=bid-alert"), "links to the cancel notice");
  assert.ok(!h.includes("옛 청소 용역") && !h.includes("도로 포장") && !h.includes("<용역>"));
  assert.ok(!h.includes("주차장 청소"), "a notice that came and went between two mails is neither new nor announced as cancelled");
  assert.ok(!/예측|추천|낙찰 확률/.test(h));
  assert.ok(!mailTo(env, "first@example.com").html.includes("취소된 공고"), "never-mailed sub gets no cancel section");
  assert.ok(mailTo(env, "late@example.com").html.includes("취소된 공고 1건"));
  const o = mailTo(env, "only@example.com");
  assert.equal(o.subject, "[입찰알리미] 취소된 공고 1건 · 수영장 청소 용역");
  assert.ok(o.html.includes("오늘의 입찰 소식") && o.html.includes("수영장 청소 용역"));

  // 다음 날: 같은 취소·정정이 다시 나가지 않는다
  assert.equal(await sendDigests(env, "https://x", new Date(now.getTime() + 60e3)), 0);
  assert.deepEqual(env.DB.q("SELECT msg FROM logs WHERE level='error'"), []);
});

test("digest: a sub that started after the notice appeared does not get its cancellation", async () => {
  const env = makeEnv({ vars: { EMAIL_MOCK: "1" } });
  const now = new Date(), ago = (h) => new Date(now.getTime() - h * 3600e3);
  addBid(env, { id: "CA-000", first_seen: kst(ago(24 * 20)) });
  addBid(env, { id: "CA-001", ntce_kind: "취소공고", first_seen: kst(ago(2)) });
  env.DB.q("INSERT INTO bid_events (bid_id, type, at) VALUES ('CA-001', 'cancel', ?)", ago(2).toISOString());
  addSub(env, "newer", "newer@example.com", { last_sent: ago(24).toISOString(), created_at: ago(24 * 5).toISOString() });
  assert.equal(await sendDigests(env, "https://x", now), 0);
});

// ---------------------------------------------------------------- 공고 상세
test("bid page: '이번 정정에서 바뀐 것' table, escaped, with the fixed note", async () => {
  const box = changeBox({ detail: packChange([{ k: "name", before: "<script>a</script>", after: "b & c" }], { from: "N1-000", rsn: "<i>사유</i>" }) });
  assert.ok(box.includes("이번 정정에서 바뀐 것") && box.includes("&lt;script&gt;a&lt;/script&gt;") && box.includes("b &amp; c") && box.includes("&lt;i&gt;사유&lt;/i&gt;"));
  assert.ok(!box.includes("<script>") && box.includes('href="/bid/N1-000"') && box.includes(CHANGE_NOTE));
  assert.ok(changeBox({ detail: packChange([], { from: "N1-000" }) }).includes(CHANGE_NONE));
  assert.ok(!changeBox({ detail: packChange([], { from: '"><x', noPrev: true }) }).includes("<x"));
  assert.equal(changeBox({ detail: "" }), ""); assert.equal(changeBox(null), "");
  const env = makeEnv();
  addBid(env, { id: "A-000" });
  addBid(env, { id: "A-001", ntce_kind: "변경공고", clse_dt: "2099-12-26 18:00:00" });
  await recordChanges(env, ["A-001"], {});
  const d = await bidDecor(env, env.DB.q("SELECT * FROM bids WHERE id='A-001'")[0]);
  assert.ok(d.banner.includes('id="changes"') && d.banner.includes("입찰 마감") && d.banner.includes("2099-12-22 18:00") && d.banner.includes("2099-12-26 18:00"), d.banner);
  assert.equal((await bidDecor(env, env.DB.q("SELECT * FROM bids WHERE id='A-000'")[0])).banner, "");
});

// ---------------------------------------------------------------- Worker 를 거쳐: 수집, 목록, 관리 화면 버튼
import worker from "../../src/index.js";
import { makeCtx } from "./db.mjs";
import { client, login } from "./flow.mjs";
import { sync } from "../../src/g2b.js";
import { refreshHas, invalidateHas } from "../../src/has.js";
import { _resetRowsPref } from "../../src/collect/g2b-client.js";

const BASE = "http://127.0.0.1:8790";
const VARS = { SITE_URL: BASE, G2B_MOCK: "1", EMAIL_MOCK: "1", KAKAO_MOCK: "1", GOOGLE_MOCK: "1", SESSION_SECRET: "unit-secret-123", G2B_SERVICE_KEY: "dummy", ADMIN_KAKAO_IDS: "900001" };

test("worker: sync reports changes, /?ev=change lists corrected notices, bid page shows the table, admin backfill button (admin + CSRF)", async () => {
  _resetRowsPref();
  const env = makeEnv({ vars: VARS });
  const fetchFn = (url, init) => worker.fetch(new Request(url, init), env, makeCtx());
  const cl = client(fetchFn, BASE);
  const r = await sync(env, new Date());
  assert.equal(typeof r.changes, "number", "sync result carries the number of change events written");
  addBid(env, { id: "Z9-000", name: "정정 시험 청소 용역" });
  addBid(env, { id: "Z9-001", name: "정정 시험 청소 용역", ntce_kind: "변경공고", clse_dt: "2099-12-26 18:00:00", first_seen: "2026-01-20 10:00:00" });

  assert.equal((await fetchFn(`${BASE}/admin/api/changes`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: "" })).status, 404, "guest");
  const other = client(fetchFn, BASE);
  await login(other, "kakao", "123456");
  assert.equal((await other.form("/admin/api/changes", { _csrf: await other.csrf("/account") })).status, 404, "non-admin");
  await login(cl, "kakao", "900001");
  const h0 = await (await cl.get("/admin")).text();
  assert.ok(h0.includes('id="changes"') && h0.includes("정정 이력 채우기") && h0.includes("아직 실행한 적이 없습니다"));
  assert.equal((await cl.form("/admin/api/changes", {})).status, 403, "CSRF token required");
  assert.equal(events(env, "change").filter((e) => e.bid_id === "Z9-001").length, 0);
  const res = await cl.form("/admin/api/changes", { _csrf: await cl.csrf("/admin") });
  assert.equal(res.status, 303);
  assert.match(res.headers.get("location"), /^\/admin\?ok=changesdone&n=\d+$/);
  const e = events(env, "change").find((x) => x.bid_id === "Z9-001");
  assert.ok(e && e.ref === "Z9-000" && e.at === "2026-01-20T01:00:00.000Z");
  assert.equal(env.DB.q("SELECT COUNT(*) n FROM audit WHERE action='change_backfill'")[0].n, 1);
  assert.ok((await (await cl.get("/admin")).text()).includes("남은 공고가 없습니다"));

  // 공고 상세의 표
  const det = await (await cl.get("/bid/Z9-001")).text();
  assert.ok(det.includes("이번 정정에서 바뀐 것") && det.includes("2099-12-22 18:00") && det.includes("2099-12-26 18:00") && det.includes("공고문과 발주기관에 확인하세요"));
  // 최근 30일 정정 목록: 사건 시각이 30일 안일 때만, 진행 중인 공고만
  assert.ok(!(await (await cl.get("/?ev=change")).text()).includes("/bid/Z9-001"), "an old correction is not 'recent'");
  env.DB.q("UPDATE bid_events SET at=? WHERE bid_id='Z9-001'", new Date().toISOString());
  const list = await (await cl.get("/?ev=change")).text();
  assert.ok(list.includes("/bid/Z9-001") && list.includes("최근 30일 정정 공고"), "listed");
  // 홈 바로가기는 자료가 있을 때만
  await refreshHas(env); invalidateHas(env);
  assert.ok((await (await cl.get("/")).text()).includes('href="/?ev=change"'));
});
