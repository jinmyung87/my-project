// [기초금액] 기초금액·예비가격 범위·공사 A값: 응답 읽기, 매시 25분 수집(이어받기·잘못된 응답·몫), 계산기 자동 채움, 사정률 표, 서류함 알림, 안내 문구
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import worker from "../../src/index.js";
import { makeEnv, makeCtx, read } from "./db.mjs";
import { sync, refetchOpen, refetchStateOf } from "../../src/g2b.js";
import { mockFetchUrl } from "../../src/mock.js";
import { collectBasis, planWindow, BASIS_OPS, BASIS_CALLS, BASIS_PAGE, BASIS_MAX_ROWS, PEND_MAX, HOURLY2_CRON } from "../../src/hourly2.js";
import { wonUp, rangeOf, shapeOk, basisOf, avalOf, mergeBasis, mergeAval, BASIS_SQL, AVAL_SQL, MISSING_SQL } from "../../src/collect/basis.js";
import { opName, dateSpan } from "../../src/collect/specs.js";
import { calcRead, floorRange, calcView, rateTable, basisLine } from "../../src/features/calc-core.js";
import { calcBox, CALC_NOTE } from "../../src/features/bidcalc.js";
import { CALC_JS } from "../../src/client/calc-js.js";
import { sendDigests, bidRowHtml, DAY_NOTE, DAY_NOTE_BASIS, DAY_NOTE_FIRST_BASIS, BASIS_NOTE, DAY_D1_BUDGET, DAY_MAX_MAILS } from "../../src/alerts.js";
import { ALERT_GETS, alertGets, BASIS_HINT, bidListItem } from "../../src/pages.js";
import { computeHas, invalidateHas, HAS_NONE } from "../../src/has.js";
import { SERVICE_LABEL } from "../../src/admin-pages.js";

const kst = (d) => new Date(d.getTime() + 9 * 3600e3).toISOString().slice(0, 19).replace("T", " ");
const H = 3600e3, NOW = new Date("2026-12-08T01:25:00Z");
const later = (hours, t = NOW) => new Date(t.getTime() + hours * H);
const VARS = { G2B_MOCK: "1", SESSION_SECRET: "unit-secret", G2B_SERVICE_KEY: "dummy", G2B_API_VERSION: "02" };
const meta = (env, k) => env.DB.q("SELECT v FROM meta WHERE k=?", k)[0]?.v ?? null;
const svc = (env, k) => JSON.parse(meta(env, `svc:basis_${k}`) || "null");
const row = (env, id) => env.DB.q("SELECT * FROM bids WHERE id=?", id)[0];
const addBid = (env, no, extra = {}) => {
  const o = { id: `${no}-000`, no, ord: "000", kind: "용역", name: `${no} 청사 청소 용역`, org: "기관", dminstt: "구청", ntce_kind: "등록공고", award_method: "적격심사제", lwlt_rate: 87.745, presmpt: 100000000,
    ntce_dt: "2026-12-07 10:00:00", clse_dt: "2026-12-30 18:00:00", openg_dt: "2026-12-30 19:00:00", regions: "", first_seen: "2026-12-07 10:07:00", updated_at: "u0", ...extra };
  const k = Object.keys(o);
  env.DB.q(`INSERT INTO bids (${k.join(",")}) VALUES (${k.map(() => "?").join(",")})`, ...k.map((x) => o[x]));
};
const BASIS = { bssamt: 110000000, bss_open_dt: "2026-12-08 14:00:00", rng_lo: -3, rng_hi: 3, bss_at: "2026-12-08T05:25:00.000Z" };
const NOWORDS = /실시간|예측|추천|낙찰 확률/;

// 응답을 직접 정하는 가짜 서버. rowsOf(op, qs) → 그 기간의 모든 행. size: 이 서버가 한 쪽에 주는 최대 수
function server(rowsOf, { size = 999 } = {}) {
  const calls = [];
  const fetchImpl = async (url) => {
    const u = new URL(url), op = u.pathname.split("/").pop(), qs = u.searchParams;
    calls.push({ op, page: Number(qs.get("pageNo")), rows: Number(qs.get("numOfRows")), from: qs.get("inqryBgnDt"), to: qs.get("inqryEndDt"), div: qs.get("inqryDiv") });
    const all = rowsOf(op, qs);
    if (all instanceof Response) return all;
    const n = Math.min(size, Number(qs.get("numOfRows"))), items = all.slice((Number(qs.get("pageNo")) - 1) * n, Number(qs.get("pageNo")) * n);
    return new Response(JSON.stringify({ response: { header: { resultCode: "00", resultMsg: "정상" }, body: { items, totalCount: all.length } } }), { headers: { "content-type": "application/json" } });
  };
  return { fetchImpl, calls };
}
const bRow = (no, amt, extra = {}) => ({ bidNtceNo: no, bidNtceOrd: "000", bidClsfcNo: "0", bssamt: String(amt), bssamtOpenDt: "2026-12-07 14:00:00", rsrvtnPrceRngBgnRate: "-3", rsrvtnPrceRngEndRate: "+3", ...extra });
const OP = { thng: "getBidPblancListInfoThngBsisAmount02", servc: "getBidPblancListInfoServcBsisAmount02", cnstwk: "getBidPblancListInfoCnstwkBsisAmount02", a: "getBidPblancListBidPrceCalclAInfo02" };

// ---------------------------------------------------------------- 읽기
test("operation names match the published ones (02 suffix and none)", () => {
  for (const o of BASIS_OPS) { assert.equal(opName("bid", o.family, o.kind, "02"), OP[o.k]); assert.equal(opName("bid", o.family, o.kind, "current"), OP[o.k].slice(0, -2)); }
});

test("wonUp / rangeOf: decimals round up, both ways of writing a range, implausible values become null", () => {
  assert.deepEqual(["55000000", "55,000,000원", "55000000.0", "55000000.01", "0", "0.4"].map(wonUp), [55000000, 55000000, 55000000, 55000001, 0, 1]);
  for (const bad of ["", null, undefined, "-1", "별도 공고", "1e9", "99999999999999", "NaN"]) assert.equal(wonUp(bad), null, String(bad));
  const r = (a, b) => { const x = rangeOf(a, b); return x && [x.lo, x.hi]; };
  assert.deepEqual(r("-3", "+3"), [-3, 3]); assert.deepEqual(r("97", "103"), [-3, 3]); assert.deepEqual(r("-2.5%", "2.5"), [-2.5, 2.5]);
  assert.deepEqual(r("97.5", "102.3"), [-2.5, 2.3], "no float residue"); assert.deepEqual(r("3", "-3"), [-3, 3], "swapped ends are still clear");
  assert.deepEqual(r("−2", "2"), [-2, 2]); assert.deepEqual(r("0", "3"), [0, 3]); assert.deepEqual(r("-2.001", "2.001"), [-2.01, 2.01], "finer than the unit: widened, never narrowed");
  for (const [a, b] of [["3", "3"], ["2", "3"], ["0", "0"], ["100", "100"], ["-3", ""], ["", ""], ["협의", "3"], ["-30", "30"], ["0.97", "1.03"], ["97", "3"], [null, undefined]]) assert.equal(rangeOf(a, b), null, `${a}/${b}`);
});

test("shapeOk: a bid-list body answered under a wrong name is not taken for a base-amount answer", () => {
  const list = [{ bidNtceNo: "R26BK00000001", bidNtceOrd: "000", bidNtceNm: "x", presmptPrce: "1", bidClseDt: "" }];
  assert.equal(shapeOk("basis", list), false); assert.equal(shapeOk("aval", list), false); assert.equal(shapeOk("basis", []), false);
  assert.equal(shapeOk("basis", [bRow("R1", 1)]), true); assert.equal(shapeOk("aval", [bRow("R1", 1)]), false);
  assert.equal(shapeOk("aval", [{ bidNtceNo: "R1", bidPrceCalclAYn: "N", npnInsrprm: "" }]), true);
});

test("basisOf / avalOf: A is the sum of the listed fees; 품질관리비 only when flagged; an unreadable part makes the sum unknown", () => {
  assert.deepEqual(basisOf(bRow("R26BK00000001", "110000000.2")), { id: "R26BK00000001-000", cls: "0", amt: 110000001, open: "2026-12-07 14:00:00", lo: -3, hi: 3 });
  for (const bad of [bRow("", 1), bRow("R26BK00000001", "별도"), bRow("R26BK00000001", 0), bRow("' OR 1=1", 5), null]) assert.equal(basisOf(bad), null);
  const o = basisOf(bRow("R26BK00000001", 5, { rsrvtnPrceRngBgnRate: "협의", bssamtOpenDt: "-" }));
  assert.deepEqual([o.lo, o.hi, o.open], [null, null, null], "the amount is kept, the unreadable parts are empty");
  const a = (x) => avalOf({ bidNtceNo: "R26BK00000001", bidNtceOrd: "000", bidPrceCalclAYn: "Y", npnInsrprm: "1000", mrfnHealthInsrprm: "2,000", rtrfundNon: "", odsnLngtrmrcprInsrprm: "30.2", sftyMngcst: "400", sftyChckMngcst: "5", qltyMngcst: "700", qltyMngcstAObjYn: "Y", ...x });
  assert.deepEqual([a({}).yn, a({}).a], ["Y", 1000 + 2000 + 31 + 400 + 5 + 700]);
  assert.equal(a({ qltyMngcstAObjYn: "N" }).a, 3436); assert.equal(a({ qltyMngcstAObjYn: "" }).a, null, "amount without a flag: unknown"); assert.equal(a({ qltyMngcstAObjYn: "", qltyMngcst: "0" }).a, 3436);
  assert.equal(a({ sftyMngcst: "별도" }).a, null);
  assert.equal(avalOf({ bidNtceNo: "R26BK00000001", bidPrceCalclAYn: "Y" }).a, null, "applies but no amounts");
  assert.deepEqual([a({ bidPrceCalclAYn: "N" }).yn, a({ bidPrceCalclAYn: "N" }).a], ["N", null]);
  assert.equal(a({ bidPrceCalclAYn: "" }), null);
});

test("merge: the newest row of a class wins; classes with different amounts give no single amount", () => {
  const p = (no, amt, x) => basisOf(bRow(no, amt, x));
  assert.deepEqual(mergeBasis([p("R0000001", 10), p("R0000001", 20, { bssamtOpenDt: "2026-12-08 09:00:00" }), p("R0000001", 15, { bssamtOpenDt: "2026-12-07 15:00:00" })]), [["R0000001-000", 20, "2026-12-08 09:00:00", -3, 3, "0"]]);
  assert.deepEqual(mergeBasis([p("R0000001", 10, { bidClsfcNo: "1" }), p("R0000001", 20, { bidClsfcNo: "2" })]), [["R0000001-000", null, "2026-12-07 14:00:00", null, null, "*"]]);
  assert.deepEqual(mergeBasis([p("R0000001", 10, { bidClsfcNo: "1" }), p("R0000001", 10, { bidClsfcNo: "2", rsrvtnPrceRngBgnRate: "-2", rsrvtnPrceRngEndRate: "2" })]), [["R0000001-000", 10, "2026-12-07 14:00:00", null, null, "*"]]);
  assert.deepEqual(mergeAval([{ id: "a", cls: "1", yn: "Y", a: 5 }, { id: "a", cls: "2", yn: "N", a: null }, { id: "b", cls: "0", yn: "Y", a: 5 }]), [["a", "Y", null], ["b", "Y", 5]]);
});

// ---------------------------------------------------------------- 수집
test("collector on mock data: fills existing notices only, skips the malformed row, writes nothing the second time", async () => {
  const env = makeEnv({ vars: VARS });
  await sync(env, NOW);
  const before = env.DB.q("SELECT id, first_seen, updated_at FROM bids ORDER BY id");
  let batches = 0, single = 0;
  const batch = env.DB.batch.bind(env.DB), prepare = env.DB.prepare.bind(env.DB);
  env.DB.batch = (s) => { batches++; return batch(s); };
  env.DB.prepare = (sql) => { const st = prepare(sql); if (/^SELECT k, v FROM meta WHERE k IN/.test(sql)) single++; return st; };
  const r = await collectBasis(env, { now: NOW });
  assert.equal(r.calls, 4); assert.equal(r.matched, 8); assert.equal(r.changed, 10, "8 base amounts + 2 A rows");
  assert.ok(batches + single <= 10, `D1 calls ${batches + single}`);
  assert.deepEqual(env.DB.q("SELECT id, first_seen, updated_at FROM bids ORDER BY id"), before, "no notice added; first_seen / updated_at untouched, so nothing is mailed again");
  const by = (name) => env.DB.q("SELECT * FROM bids WHERE name LIKE ?", `%${name}%`)[0];
  assert.deepEqual([by("노트북").bssamt, by("노트북").rng_lo, by("노트북").rng_hi], [79750000, -2, 2]);
  assert.deepEqual([by("홈페이지").bssamt, by("홈페이지").rng_lo], [52800001, -3], "a decimal amount is rounded up");
  const sewer = by("하수관로"), paint = by("외벽");
  assert.deepEqual([sewer.bssamt, sewer.rng_lo, sewer.rng_hi, sewer.a_yn, sewer.a_amt], [1375000000, -3, 3, "Y", 18000000 + 14180000 + 9200000 + 1836310 + 24000000 + 3500000 + 6000000]);
  assert.deepEqual([paint.a_yn, paint.a_amt], ["N", null]);
  assert.equal(sewer.bss_at, NOW.toISOString()); assert.equal(sewer.bss_open_dt, "2026-12-05 14:00:00");
  for (const k of ["thng", "servc", "cnstwk", "a"]) assert.equal(svc(env, k).state, "ok", k);
  assert.match(svc(env, "servc").detail, /읽지 못한 행 1건/);
  assert.ok(!meta(env, "basis_fields:servc").includes("ofclNm") && !JSON.stringify(env.DB.q("SELECT v FROM meta")).includes("홍길동"), "field names only, no personal fields");
  const again = await collectBasis(env, { now: later(1) });
  assert.equal(again.changed, 0, "unchanged rows are not written again");
  assert.deepEqual(env.DB.q("SELECT msg FROM logs WHERE area='collect'"), []);
  assert.equal(env.DB.q("SELECT n FROM api_usage WHERE op='getBidPblancListInfoServcBsisAmount'")[0].n, 2, "counted against the daily API limit");
});

test("the updates look notices up by primary key (no table scan)", () => {
  const env = makeEnv();
  for (const [s, ...a] of [[BASIS_SQL, "[]", "t"], [AVAL_SQL, "[]"], [MISSING_SQL, "[]"]]) {
    const plan = env.DB.q("EXPLAIN QUERY PLAN " + s, ...a).map((x) => x.detail).join(" | ");
    assert.ok(/SEARCH (bids|b) USING (COVERING )?INDEX sqlite_autoindex_bids_1/.test(plan) && !/SCAN (bids|b)\b/.test(plan), plan);
  }
});

test("windows: first run 7 calendar days, then 3 hours of overlap; A (asked by posting time) looks back 26 h every 3 h, 7 days every 12 h, and the 7 days before every 2 days", () => {
  const B = BASIS_OPS[0], A = BASIS_OPS[3], days = (w) => [(NOW - Date.parse(w.from)) / 864e5, (NOW - Date.parse(w.to)) / 864e5].map((x) => Math.round(x * 100) / 100);
  assert.deepEqual(days(planWindow(B, {}, NOW)), [6.43, 0], "from 00:00 (KST) six days ago");
  assert.deepEqual(days(planWindow(B, { cur: later(-1).toISOString() }, NOW)), [0.17, 0]);
  assert.deepEqual(days(planWindow(B, { cur: later(-240).toISOString() }, NOW)), [10.13, 3.43], "after an outage it walks forward from the cursor, 7 calendar days at a time");
  assert.deepEqual([planWindow(A, {}, NOW).mark, ...days(planWindow(A, {}, NOW))], ["deep", 6.43, 0]);
  const deep = NOW.toISOString();
  assert.deepEqual([planWindow(A, { deep }, NOW).mark, ...days(planWindow(A, { deep }, NOW))], ["old", 13.43, 6.43]);
  assert.equal(planWindow(A, { deep, old: deep }, NOW), null, "nothing due yet");
  const ago = (h) => later(-h).toISOString();
  assert.deepEqual([planWindow(A, { deep: ago(3), old: deep }, NOW).mark, ...days(planWindow(A, { deep: ago(3), old: deep }, NOW))], ["near", 1.08, 0]);
  assert.equal(planWindow(A, { deep: ago(6), old: deep, near: ago(1) }, NOW), null);
  assert.equal(planWindow(A, { deep: ago(11.9), old: ago(40), near: ago(3) }, NOW).mark, "deep", "a cron that is a few minutes early does not skip a turn");
});

// 실제 나라장터는 달력 날짜로 7일까지만 받는다 (2026-12-28 운영: 6.9일짜리 창이 "07 입력범위값 초과 에러" 로 거절됨)
const RANGE_ERR = () => new Response(JSON.stringify({ response: { header: { resultCode: "07", resultMsg: "입력범위값 초과 에러" }, body: {} } }), { headers: { "content-type": "application/json" } });
const spanOf = (c) => { const d = (s) => Date.parse(`${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`); return (d(c.to) - d(c.from)) / 864e5 + 1; };

test("no window ever covers more than 7 calendar dates, whatever the hour, for every kind of look-back", () => {
  for (let h = 0; h < 48; h++) {
    const now = later(h * 0.51), ago = (x) => later(-x, now).toISOString();
    for (const [op, st] of [[BASIS_OPS[0], {}], [BASIS_OPS[0], { cur: ago(1) }], [BASIS_OPS[0], { cur: ago(24 * 6.9) }], [BASIS_OPS[0], { cur: ago(24 * 20) }], [BASIS_OPS[3], {}], [BASIS_OPS[3], { deep: ago(1) }], [BASIS_OPS[3], { deep: ago(5), old: ago(5) }]]) {
      const w = planWindow(op, st, now), a = Date.parse(w.from), b = Date.parse(w.to);
      assert.ok(a < b && b <= now.getTime() && dateSpan(a, b) <= 7, `${op.k} ${JSON.stringify(st)} ${w.from} ~ ${w.to}`);
    }
  }
});

test("a saved window the API refuses (the first release asked 6.9 days) is thrown away and asked again within 7 dates", async () => {
  const env = makeEnv({ vars: VARS });
  addBid(env, "R26BK00000001");
  const bad = { from: later(-6.9 * 24).toISOString(), to: NOW.toISOString(), mark: "", page: 1, rows: 300, at: NOW.toISOString() };
  env.DB.q("INSERT INTO meta (k,v) VALUES ('basis_state',?)", JSON.stringify({ thng: bad, servc: bad, cnstwk: bad, a: { ...bad, mark: "deep" } }));
  const s = server((op) => (op === OP.servc ? [bRow("R26BK00000001", 110000000)] : []));
  const strict = async (u) => { const r = await s.fetchImpl(u); return spanOf(s.calls.at(-1)) > 7 ? RANGE_ERR() : r; };
  const r = await collectBasis(env, { now: later(1), fetchImpl: strict });
  assert.ok(Object.values(r.results).every((x) => x.state === "ok" && !x.eased), JSON.stringify(r.results));
  assert.equal(row(env, "R26BK00000001-000").bssamt, 110000000);
  assert.ok(s.calls.length >= 4 && s.calls.every((c) => spanOf(c) <= 7 && c.rows === BASIS_PAGE));
});

test("still refused: 100 rows, then one day at a time, without a gap; what worked is remembered and shown", async () => {
  const run = async (refuse) => {
    const env = makeEnv({ vars: VARS });
    addBid(env, "R26BK00000001");
    const s = server((op) => (op === OP.servc ? [bRow("R26BK00000001", 110000000)] : []));
    const f = async (u) => { const r = await s.fetchImpl(u); return refuse(s.calls.at(-1)) ? RANGE_ERR() : r; };
    for (let h = 0; h < 12; h++) await collectBasis(env, { now: later(h), fetchImpl: f });
    return { env, s, st: JSON.parse(meta(env, "basis_state")), good: s.calls.filter((c) => !refuse(c)) };
  };
  const a = await run((c) => c.rows > 100);
  assert.ok(BASIS_OPS.every((o) => a.st[o.k].lim === 1 && svc(a.env, o.k).state === "ok" && svc(a.env, o.k).detail.includes("100건씩")), JSON.stringify(a.st));
  assert.equal(row(a.env, "R26BK00000001-000").bssamt, 110000000);
  assert.equal(a.s.calls.filter((c) => c.rows > 100).length, 4, "each operation asks for 300 only once");
  assert.equal(a.env.DB.q("SELECT msg FROM logs WHERE area='collect'").length, 1);
  const b = await run((c) => c.rows > 100 || spanOf(c) > 1);
  assert.ok(BASIS_OPS.every((o) => b.st[o.k].lim === 2 && svc(b.env, o.k).state === "ok"), JSON.stringify(b.st));
  assert.equal(row(b.env, "R26BK00000001-000").bssamt, 110000000);
  const w = b.good.filter((c) => c.op === OP.servc);
  assert.deepEqual(w.slice(0, 7).map((c) => [c.from, c.to]), [["202612020000", "202612022359"], ["202612030000", "202612032359"], ["202612040000", "202612042359"], ["202612050000", "202612052359"], ["202612060000", "202612062359"], ["202612070000", "202612072359"], ["202612080000", "202612081025"]], "every minute of the 7 days is asked once");
  assert.ok(Date.parse(b.st.servc.cur) >= later(8).getTime() && b.st.a.deep, "caught up and goes on");
});

test("a day the API keeps refusing is skipped after three tries (and says so); later days still arrive; the easing is tried off after a week", async () => {
  const env = makeEnv({ vars: VARS });
  addBid(env, "R26BK00000001"); addBid(env, "R26BK00000002");
  const s = server((op, qs) => (op !== OP.servc ? [] : qs.get("inqryBgnDt").startsWith("20261207") ? [bRow("R26BK00000001", 110000000)] : qs.get("inqryBgnDt").startsWith("20261203") ? [bRow("R26BK00000002", 90000000)] : []));
  const isBad = (c) => c.from.slice(0, 8) <= "20261204" && c.to.slice(0, 8) >= "20261204"; // 12월 4일이 들어가면 늘 거절
  const f = async (u) => { const r = await s.fetchImpl(u); return isBad(s.calls.at(-1)) ? RANGE_ERR() : r; };
  const details = [];
  for (let h = 0; h < 16; h++) { await collectBasis(env, { now: later(h), fetchImpl: f }); details.push(svc(env, "servc").detail); }
  const st = JSON.parse(meta(env, "basis_state")).servc;
  assert.equal(row(env, "R26BK00000001-000").bssamt, 110000000, "a day after the refused one"); assert.equal(row(env, "R26BK00000002-000").bssamt, 90000000, "a day before it");
  assert.ok(details.some((d) => d.includes("2026-12-04 하루치를 건너뜀")), details.join(" | "));
  assert.ok(Date.parse(st.cur) >= later(12).getTime() && st.lim === 2 && !st.bad, JSON.stringify(st));
  assert.equal(s.calls.filter((c) => c.op === OP.servc && isBad(c) && c.from === "202612040000" && c.to === "202612042359").length, 3);
  const n = s.calls.length;
  await collectBasis(env, { now: later(24 * 8), fetchImpl: f });
  assert.ok(s.calls.slice(n).some((c) => c.op === OP.servc && c.rows === BASIS_PAGE), "back to the normal size");
});

test("sync after a long stop: four dates at a time from the cursor, nothing older than the cursor is lost, then it is back to now", async () => {
  const env = makeEnv({ vars: VARS });
  env.DB.q("INSERT INTO meta (k,v) VALUES ('last_sync',?)", later(-24 * 12).toISOString());
  const cur = () => meta(env, "last_sync"), seen = [cur()];
  for (let h = 0; h < 5 && Date.parse(cur()) < later(h - 1).getTime(); h++) { await sync(env, later(h)); seen.push(cur()); }
  assert.deepEqual(seen, [later(-24 * 12).toISOString(), "2026-11-29T14:59:00.000Z", "2026-12-02T14:59:00.000Z", "2026-12-05T14:59:00.000Z", later(3).toISOString()]);
  await sync(env, later(4)); assert.equal(cur(), later(4).toISOString());
});

test("the mock refuses 8 calendar dates like the real API; 다시 받기 stays within 7 and drops a saved window that does not", async () => {
  const q = (a, b) => mockFetchUrl(`https://apis.data.go.kr/1230000/ad/BidPublicInfoService02/${OP.servc}?inqryDiv=1&inqryBgnDt=${a}&inqryEndDt=${b}`).then((r) => r.json()).then((j) => j.response.header.resultCode);
  assert.deepEqual([await q("202612210825", "202612280825"), await q("202612220000", "202612282359")], ["07", "00"]);
  const old = { from: later(-6.9 * 24).toISOString(), to: NOW.toISOString(), k: 0, page: 1, rows: 999, seen: 0, filled: 0, done: false, at: "" };
  assert.equal(refetchStateOf(old), null); assert.ok(refetchStateOf({ ...old, done: true }), "a finished one is still shown");
  const env = makeEnv({ vars: VARS });
  env.DB.q("INSERT INTO meta (k,v) VALUES ('refetch_state',?)", JSON.stringify(old));
  const r = await refetchOpen(env, { now: later(1) });
  assert.ok(r.ok && r.calls > 0, r.error); assert.ok(refetchStateOf(meta(env, "refetch_state")));
});

test("a base amount that arrives before its notice waits and is filled in on a later run", async () => {
  const env = makeEnv({ vars: VARS });
  let rows = [bRow("R26BK00000001", 110000000)];
  const s = server((op) => (op === OP.servc ? rows : []));
  let r = await collectBasis(env, { now: NOW, fetchImpl: s.fetchImpl });
  assert.deepEqual([r.matched, r.missing], [0, 1]); assert.equal(env.DB.q("SELECT COUNT(*) AS n FROM bids")[0].n, 0, "never creates a notice");
  assert.equal(meta(env, "basis_seen"), null);
  rows = [];
  addBid(env, "R26BK00000001");
  r = await collectBasis(env, { now: later(30), fetchImpl: s.fetchImpl });
  assert.equal(r.matched, 1); assert.equal(row(env, "R26BK00000001-000").bssamt, 110000000); assert.equal(meta(env, "basis_pend"), "[]");
  // 7일이 지나도 공고가 오지 않으면 버린다. 목록은 PEND_MAX 건까지
  rows = Array.from({ length: PEND_MAX + 30 }, (_, i) => bRow(`R26BK1${String(i).padStart(7, "0")}`, 1000 + i));
  await collectBasis(env, { now: later(31), fetchImpl: s.fetchImpl });
  assert.equal(JSON.parse(meta(env, "basis_pend")).length, PEND_MAX);
  rows = [];
  await collectBasis(env, { now: later(31 + 24 * 7), fetchImpl: s.fetchImpl });
  assert.equal(meta(env, "basis_pend"), "[]");
});

test("changed amount is updated, bss_at stays; an amount that splits by class is cleared and stays cleared", async () => {
  const env = makeEnv({ vars: VARS });
  addBid(env, "R26BK00000001");
  let rows = [bRow("R26BK00000001", 100)];
  const s = server((op) => (op === OP.servc ? rows : []));
  await collectBasis(env, { now: NOW, fetchImpl: s.fetchImpl });
  rows = [bRow("R26BK00000001", 200, { bssamtOpenDt: "2026-12-08 09:00:00" })];
  await collectBasis(env, { now: later(1), fetchImpl: s.fetchImpl });
  let b = row(env, "R26BK00000001-000");
  assert.deepEqual([b.bssamt, b.bss_open_dt, b.bss_at, b.updated_at], [200, "2026-12-08 09:00:00", NOW.toISOString(), "u0"]);
  rows = [bRow("R26BK00000001", 200, { bidClsfcNo: "1" }), bRow("R26BK00000001", 300, { bidClsfcNo: "2" })];
  await collectBasis(env, { now: later(2), fetchImpl: s.fetchImpl });
  b = row(env, "R26BK00000001-000");
  assert.deepEqual([b.bssamt, b.rng_lo, b.bss_at], [null, null, NOW.toISOString()]);
  rows = [bRow("R26BK00000001", 300, { bidClsfcNo: "2" })];
  await collectBasis(env, { now: later(3), fetchImpl: s.fetchImpl });
  assert.equal(row(env, "R26BK00000001-000").bssamt, null, "one class alone is not taken for the whole notice");
});

test("amounts of two 분류 that arrive in different runs are not a change: the single amount is cleared, nothing is mailed as 변경", async () => {
  const env = makeEnv({ vars: { ...VARS, EMAIL_MOCK: "1" } }), one = (cls, amt, o = {}) => bRow("R26BK00000001", amt, { bidClsfcNo: cls, ...o });
  addSub(env, SID, "three@example.com", { freq: 3 }); addBid(env, "R26BK00000001", { clse_dt: "2099-01-01 10:00:00" }); save(env, SID, "R26BK00000001");
  let rows = [one("1", 100000000)];
  const s = server((op) => (op === OP.servc ? rows : [])), run = (h) => collectBasis(env, { now: later(h), fetchImpl: s.fetchImpl }), b = () => row(env, "R26BK00000001-000");
  await run(0);
  assert.deepEqual([b().bssamt, b().bss_cls], [100000000, "1"]);
  await sendDigests(env, "https://x", later(1));
  assert.ok(mails(env, "three@example.com").pop().html.includes("기초금액이 공개되었습니다: 100,000,000원"));
  rows = [one("2", 70000000)];
  await run(2);
  assert.deepEqual([b().bssamt, b().rng_lo, b().bss_cls], [null, null, "*"], "분류 2 does not overwrite 분류 1");
  const n = mails(env, "three@example.com").length;
  await sendDigests(env, "https://x", later(3));
  assert.equal(mails(env, "three@example.com").length, n, "no false 기초금액 변경 mail");
  rows = [one("1", 100000000)]; await run(4);
  assert.equal(b().bssamt, null, "and it does not flip back");
  // 같은 금액이면 그대로 둔다. 같은 분류의 정정은 '변경'이다
  const two = makeEnv({ vars: VARS });
  addBid(two, "R26BK00000001");
  const go = async (h, list) => { rows = list; await collectBasis(two, { now: later(h), fetchImpl: s.fetchImpl }); const x = row(two, "R26BK00000001-000"); return [x.bssamt, x.bss_cls]; };
  assert.deepEqual(await go(0, [one("1", 100)]), [100, "1"]);
  assert.deepEqual(await go(1, [one("1", 120, { bssamtOpenDt: "2026-12-08 09:00:00" })]), [120, "1"]);
  assert.deepEqual(await go(2, [one("2", 120)]), [120, "*"]);
  // 이 열이 생기기 전에 적힌 행(NULL)은 같은 분류로 본다
  two.DB.q("UPDATE bids SET bss_cls=NULL");
  assert.deepEqual(await go(3, [one("1", 130, { bssamtOpenDt: "2026-12-09 09:00:00" })]), [130, "1"]);
  // 공고보다 먼저 온 두 분류도 합쳐서 기다린다
  const wait = makeEnv({ vars: VARS });
  rows = [one("1", 100)]; await collectBasis(wait, { now: NOW, fetchImpl: s.fetchImpl });
  rows = [one("2", 70)]; await collectBasis(wait, { now: later(1), fetchImpl: s.fetchImpl });
  addBid(wait, "R26BK00000001"); rows = [];
  await collectBasis(wait, { now: later(2), fetchImpl: s.fetchImpl });
  assert.deepEqual([row(wait, "R26BK00000001-000").bssamt, row(wait, "R26BK00000001-000").bss_cls], [null, "*"]);
});

test("wrong body with 200: stores nothing, keeps the window, records field names only, warns once a day", async () => {
  const env = makeEnv({ vars: VARS });
  addBid(env, "R26BK00000001");
  const s = server(() => [{ bidNtceNo: "R26BK00000001", bidNtceOrd: "000", bidNtceNm: "비밀 공고 이름", presmptPrce: "777777", ntceInsttOfclNm: "홍길동" }]);
  await collectBasis(env, { now: NOW, fetchImpl: s.fetchImpl });
  await collectBasis(env, { now: later(1), fetchImpl: s.fetchImpl });
  assert.equal(row(env, "R26BK00000001-000").bssamt, null); assert.equal(row(env, "R26BK00000001-000").bss_at, null);
  for (const k of ["thng", "servc", "cnstwk", "a"]) assert.equal(svc(env, k).state, "error", k);
  assert.match(svc(env, "a").detail, /온 칸 이름: .*presmptPrce/);
  const all = JSON.stringify(env.DB.q("SELECT k, v FROM meta")) + JSON.stringify(env.DB.q("SELECT msg FROM logs"));
  assert.ok(!all.includes("777777") && !all.includes("비밀 공고") && !all.includes("홍길동") && !all.includes("ntceInsttOfclNm"), "names, not values");
  assert.equal(env.DB.q("SELECT COUNT(*) AS n FROM logs WHERE level='warn'")[0].n, 1);
  assert.equal(s.calls.length, 8, "one page per operation and run");
  assert.equal(s.calls[4].from, s.calls[0].from, "the same window is asked again");
  assert.equal(JSON.parse(meta(env, "basis_state")).servc.cur, undefined);
});

test("not enabled / quota / server error: recorded per operation, others go on, a refused key is retried once a day", async () => {
  const env = makeEnv({ vars: VARS });
  addBid(env, "R26BK00000001");
  const gate = (m, c) => new Response(`<OpenAPI_ServiceResponse><cmmMsgHeader><returnAuthMsg>${m}</returnAuthMsg><returnReasonCode>${c}</returnReasonCode></cmmMsgHeader></OpenAPI_ServiceResponse>`);
  const s = server((op) => (op === OP.thng ? gate("SERVICE_KEY_IS_NOT_REGISTERED_ERROR", "30") : op === OP.cnstwk ? gate("LIMITED_NUMBER_OF_SERVICE_REQUESTS_EXCEEDS_ERROR", "22") : op === OP.a ? new Response("x", { status: 502 }) : [bRow("R26BK00000001", 100)]));
  await collectBasis(env, { now: NOW, fetchImpl: s.fetchImpl });
  assert.deepEqual(["thng", "servc", "cnstwk", "a"].map((k) => svc(env, k).state), ["not_enabled", "ok", "quota", "error"]);
  assert.equal(row(env, "R26BK00000001-000").bssamt, 100);
  await collectBasis(env, { now: later(1), fetchImpl: s.fetchImpl });
  assert.equal(s.calls.filter((c) => c.op === OP.thng).length, 1, "not asked again within the day");
  await collectBasis(env, { now: later(24), fetchImpl: s.fetchImpl });
  assert.equal(s.calls.filter((c) => c.op === OP.thng).length, 2);
});

test("backlog: pages and rows per run are capped, the next runs go on from the same page, every operation gets its turn", async () => {
  const env = makeEnv({ vars: VARS });
  const N = 1000, no = (i) => `R26BK2${String(i).padStart(7, "0")}`;
  const many = Array.from({ length: N }, (_, i) => bRow(no(i), 1000 + i));
  addBid(env, no(0)); addBid(env, no(N - 1));
  const s = server((op) => (op === OP.thng ? many : op === OP.servc ? [bRow("R26BK00000001", 5)] : []));
  let r = await collectBasis(env, { now: NOW, fetchImpl: s.fetchImpl });
  assert.ok(r.calls <= BASIS_CALLS && r.calls === BASIS_MAX_ROWS / BASIS_PAGE, `calls ${r.calls}`);
  assert.match(svc(env, "thng").detail, /600건 확인.*이어받음 \(3쪽부터\)/);
  assert.equal(row(env, `${no(0)}-000`).bssamt, 1000); assert.equal(row(env, `${no(N - 1)}-000`).bssamt, null);
  assert.equal(svc(env, "servc"), null, "no share left this time: nothing is claimed about it");
  r = await collectBasis(env, { now: later(1), fetchImpl: s.fetchImpl });
  assert.equal(svc(env, "servc").state, "ok"); assert.equal(row(env, `${no(N - 1)}-000`).bssamt, 1000 + N - 1);
  const t = s.calls.filter((c) => c.op === OP.thng);
  assert.deepEqual(t.slice(0, 4).map((c) => c.page), [1, 2, 3, 4]); assert.equal(new Set(t.slice(0, 4).map((c) => c.from + c.to)).size, 1, "one window, resumed by page");
  assert.ok(s.calls.every((c) => c.div === "1" && c.rows <= 999));
});

test("a server that gives smaller pages than asked: the page size follows the first page and no row is skipped", async () => {
  const env = makeEnv({ vars: VARS });
  const no = (i) => `R26BK2${String(i).padStart(7, "0")}`, many = Array.from({ length: 250 }, (_, i) => bRow(no(i), 1000 + i));
  for (let i = 0; i < 250; i += 1) addBid(env, no(i));
  const s = server((op) => (op === OP.cnstwk ? many : []), { size: 100 });
  await collectBasis(env, { now: NOW, fetchImpl: s.fetchImpl });
  assert.equal(env.DB.q("SELECT COUNT(*) AS n FROM bids WHERE bssamt > 0")[0].n, 250);
  assert.deepEqual(s.calls.filter((c) => c.op === OP.cnstwk).map((c) => [c.page, c.rows]), [[1, 300], [2, 100], [3, 100]]);
});

test("a failed write does not move the cursor", async () => {
  const env = makeEnv({ vars: VARS });
  addBid(env, "R26BK00000001");
  const s = server((op) => (op === OP.servc ? [bRow("R26BK00000001", 100)] : [])), batch = env.DB.batch.bind(env.DB);
  env.DB.batch = (st) => (st.some((x) => x.sql === BASIS_SQL) ? Promise.reject(new Error("D1_ERROR: daily limit")) : batch(st));
  await collectBasis(env, { now: NOW, fetchImpl: s.fetchImpl });
  assert.equal(meta(env, "basis_state"), null); assert.equal(svc(env, "servc").state, "error");
  env.DB.batch = batch;
  await collectBasis(env, { now: later(1), fetchImpl: s.fetchImpl });
  assert.equal(row(env, "R26BK00000001-000").bssamt, 100); assert.equal(svc(env, "servc").state, "ok");
});

test("cron '25 * * * *' runs only this collector; /admin lists each operation", async () => {
  const crons = JSON.parse(read("wrangler.toml").match(/^crons = (\[.*\])\s*$/m)[1]);
  assert.ok(crons.includes(HOURLY2_CRON) && crons.length <= 5, "spelled exactly like HOURLY2_CRON; at most 5 triggers on the free plan");
  const env = makeEnv({ vars: { ...VARS, SITE_URL: "http://127.0.0.1:8790", EMAIL_MOCK: "1", PAYAPP_MOCK: "1" } });
  await sync(env, NOW);
  env.DB.q("DELETE FROM api_usage");
  env.DB.q("INSERT INTO subs (id,email,keywords,confirmed,paid_until,created_at,freq) VALUES ('three','t@example.com','청소',1,'2099-01-01T00:00:00.000Z','2026-12-01T00:00:00.000Z',3)");
  const ctx = makeCtx();
  await worker.scheduled({ cron: HOURLY2_CRON, scheduledTime: NOW.getTime() }, env, ctx);
  await ctx.done();
  assert.equal(env.DB.q("SELECT COUNT(*) AS n FROM bids WHERE bssamt > 0")[0].n, 8);
  assert.equal(env.DB.q("SELECT COUNT(*) AS n FROM outbox")[0].n, 0, "no mail");
  assert.deepEqual(env.DB.q("SELECT op FROM api_usage ORDER BY op").map((x) => x.op), Object.values(OP).map((x) => x.slice(0, -2)).sort(), "no notice collection");
  for (const o of BASIS_OPS) assert.ok(SERVICE_LABEL[`basis_${o.k}`], o.k);
});

// ---------------------------------------------------------------- 계산기
test("rateTable: ceil((base × s − A) × rate + A) at every step, the ends equal floorRange, a typed value is added", () => {
  const q = calcRead({ base: "110000001", range: "n:-3:3", rate: "87.745", a: "7000000" }), r = floorRange(q.args), v = calcView(q, r), t = rateTable(q, "99.8765");
  assert.deepEqual(t.rows.map((x) => x.s), ["97%", "97.5%", "98%", "98.5%", "99%", "99.5%", "99.8765%", "100%", "100.5%", "101%", "101.5%", "102%", "102.5%", "103%"]);
  assert.equal(t.err, ""); assert.deepEqual(t.rows.filter((x) => x.own).map((x) => x.s), ["99.8765%"]);
  assert.equal(`${t.rows[0].bid} ~ ${t.rows.at(-1).bid}`, v.floor, "the table and the range agree");
  const num = (s) => BigInt(s.replace(/[,원]/g, ""));
  for (const x of t.rows) {
    const s = BigInt(Math.round(parseFloat(x.s) * 10000)), n = (110000001n * s - 7000000n * 1000000n) * 87745n, want = n / 100000000000n + (n % 100000000000n ? 1n : 0n) + 7000000n;
    assert.equal(num(x.bid), want, x.s); assert.equal(num(x.price), 110000001n * s / 1000000n); assert.ok(num(x.bid) <= num(x.price));
  }
  assert.deepEqual(rateTable(calcRead({ base: "1000000", range: "n:-0.75:1.25", rate: "88" }), "").rows.map((x) => x.s), ["99.25%", "99.5%", "100%", "100.5%", "101%", "101.25%"], "uneven range: both ends are kept");
  for (const bad of ["96.9", "103.1", "abc", "1e2", "99.12345", "-1", "<b>"]) { const x = rateTable(q, bad); assert.match(x.err, /97에서 103 사이/); assert.equal(x.rows.length, 13); assert.ok(!/[<>]/.test(x.err)); }
  assert.equal(rateTable(calcRead({}), ""), null);
  assert.equal(rateTable(calcRead({ base: "1000000", range: "c", rng: "0", rate: "88" }), "").rows.length, 1);
  assert.ok(rateTable(calcRead({ base: "1000000", range: "n:-10:10", rate: "88" }), "").rows.length <= 25);
});

test("calcRead: the notice's own range, uneven ends allowed; other text is refused", () => {
  const f = (range) => calcRead({ base: "1000000", range, rate: "88" });
  assert.deepEqual(f("n:-3:3"), { ok: true, pm: 3, args: { base: 1000000, lo: -3, hi: 3, rate: 88, a: 0 } });
  assert.deepEqual([f("n:-2:3").args.lo, f("n:-2:3").args.hi], [-2, 3]);
  assert.match(calcView(f("n:-2:3"), floorRange(f("n:-2:3").args)).basis, /예비가격 범위 -2% ~ \+3% ·/);
  for (const bad of ["n:", "n:3:-3", "n:-11:3", "n:-3:3:1", "n:-3", "n:-3:3;", "n:a:b"]) assert.equal(f(bad).ok, false, bad);
  assert.equal(calcRead({ base: "1000000", range: "n:-2:3", rate: "88", a: "980000" }).ok, false, "A is checked against the lower end");
});

test("calcBox: registered values are filled in and computed on the server; anything unknown is asked for", () => {
  const b = { id: "Q1-000", kind: "용역", award_method: "적격심사제", lwlt_rate: 87.745, presmpt: 100000000, raw: "{}", ...BASIS };
  const full = calcBox(b);
  assert.ok(full.includes("나라장터에 등록된 기초금액 <b>110,000,000원</b> · 공개일시 2026-12-08 14:00 · 예비가격 범위 ±3%"));
  assert.ok(full.includes('name="base"') && full.includes('value="110,000,000"') && full.includes('name="range" value="n:-3:3" checked'));
  const q = calcRead({ base: "110000000", range: "3", rate: "87.745" }), v = calcView(q, floorRange(q.args));
  assert.ok(full.includes(`<td data-o="floor">${v.floor}</td>`) && !/data-o="res" hidden/.test(full) && /data-o="err" hidden/.test(full));
  assert.ok(full.includes('<th scope="row">100%</th>') && full.includes("추첨해 정하므로 미리 알 수 없고") && full.includes("참고용") && full.includes("공고문이 우선") && full.includes(CALC_NOTE));
  assert.ok(!NOWORDS.test(full) && !full.includes("100,000,000원"), "추정가격 is never the base");

  const cons = { ...b, kind: "공사" };
  const y = calcBox({ ...cons, a_yn: "Y", a_amt: 7000000 });
  const qa = calcRead({ base: "110000000", range: "3", rate: "87.745", a: "7000000" });
  assert.ok(y.includes(`<td data-o="floor">${calcView(qa, floorRange(qa.args)).floor}</td>`) && y.includes('value="7,000,000"') && y.includes("A값 7,000,000원"));
  const no = calcBox({ ...cons, a_yn: "N", a_amt: 7000000 });
  assert.ok(no.includes(`<td data-o="floor">${v.floor}</td>`) && !no.includes('value="7,000,000"') && no.includes("A값 적용하지 않음"), "not flagged Y: never applied, even with an amount");
  const unknown = calcBox({ ...cons, a_yn: null });
  assert.ok(unknown.includes(`<td data-o="floor">${v.floor}</td>`) && unknown.includes("A값을 적용하는지는 아직 확인하지 못했습니다") && unknown.includes("실제보다 낮게"));
  const miss = calcBox({ ...cons, a_yn: "Y", a_amt: null });
  assert.ok(/data-o="res" hidden/.test(miss) && miss.includes("금액을 읽지 못했습니다") && miss.includes('value="110,000,000"'), "applies but unknown: no result that would be too low");

  const noRange = calcBox({ ...b, rng_lo: null, rng_hi: null }), noRate = calcBox({ ...b, lwlt_rate: null });
  assert.ok(noRange.includes('value="110,000,000"') && !/name="range"[^>]*checked/.test(noRange) && /data-o="res" hidden/.test(noRange) && /data-o="err" hidden/.test(noRange));
  assert.ok(/name="range" value="n:-3:3" checked/.test(noRate) && /data-o="res" hidden/.test(noRate));
  const multi = calcBox({ ...b, bssamt: null, rng_lo: null, rng_hi: null });
  assert.ok(multi.includes("분류마다 금액이 달라") && !/name="base"[^>]*value="[0-9]/.test(multi));
  const old = calcBox({ id: "Q1-000", kind: "용역", award_method: "적격심사제", lwlt_rate: 87.745, presmpt: 100000000, raw: "{}", bssamt: null, bss_open_dt: null, rng_lo: null, rng_hi: null, a_amt: null, a_yn: null, bss_at: null });
  assert.ok(!old.includes("basis-fact") && !/name="range"[^>]*checked/.test(old) && /data-o="res" hidden/.test(old), "no data: exactly as before");
  assert.ok(calcBox(b, { open: false }).includes("basis-fact"));
});

test("/calc.js rebuilds the same table in the browser without innerHTML", () => {
  assert.ok(!CALC_JS.includes("innerHTML"));
  const mk = () => ({ textContent: "", hidden: true, className: "", kids: [], attr: {}, appendChild(x) { this.kids.push(x); }, setAttribute(k, v) { this.attr[k] = v; } });
  const out = Object.fromEntries(["err", "res", "price", "floor", "plain", "plainrow", "basis", "over", "serr", "rows"].map((k) => [k, mk()]));
  let text = "x"; Object.defineProperty(out.rows, "textContent", { get: () => text, set(v) { text = v; this.kids = []; } });
  let onSubmit = null, values = {};
  const form = { parentNode: { querySelector: () => ({ querySelector: (s) => out[/data-o="(\w+)"/.exec(s)[1]] }) }, querySelector: () => null, addEventListener: (t, f) => { if (t === "submit") onSubmit = f; } };
  class FormData { get(k) { return values[k] ?? null; } }
  vm.runInNewContext(CALC_JS, { document: { querySelectorAll: () => [form], createElement: mk }, FormData });
  const submit = (v) => { values = v; onSubmit({ preventDefault() {} }); };
  submit({ base: "110,000,000", range: "n:-3:3", rate: "87.745", s: "99.8765" });
  const t = rateTable(calcRead(values), "99.8765");
  assert.deepEqual(out.rows.kids.map((tr) => tr.kids.map((c) => c.textContent)), t.rows.map((x) => [x.s + (x.own ? " (직접 넣은 값)" : ""), x.price, x.bid]));
  assert.ok(out.serr.hidden && out.rows.kids.some((tr) => tr.className === "own"));
  submit({ base: "110,000,000", range: "2", rate: "87.745", s: "97" });
  assert.ok(!out.serr.hidden && /98에서 102/.test(out.serr.textContent) && out.rows.kids.length === 9, "the old rows are replaced");
});

// ---------------------------------------------------------------- 화면
const BASE = "http://127.0.0.1:8790", SITE = { SITE_URL: BASE, G2B_MOCK: "1", EMAIL_MOCK: "1", PAYAPP_MOCK: "1" };
async function call(env, path, init = {}) {
  const ctx = makeCtx();
  const res = await worker.fetch(new Request(BASE + path, { redirect: "manual", ...init, headers: { "user-agent": "Mozilla/5.0 unit", ...(init.headers || {}) } }), env, ctx);
  await ctx.done();
  return res;
}
const page = async (env, path) => (await call(env, path)).text();
const soon = () => ({ ntce_dt: kst(new Date(Date.now() - H)), clse_dt: kst(new Date(Date.now() + 9 * 864e5)), openg_dt: "", first_seen: kst(new Date(Date.now() - H)) });

test("pages: bid page, list row and /tools/bid-calc?bid= show the registered amount; the typed 사정률 works without scripts", async () => {
  const env = makeEnv({ vars: SITE });
  addBid(env, "Q1", { ...soon(), ...BASIS }); addBid(env, "Q2", soon());
  let h = await page(env, "/bid/Q1-000");
  assert.ok(h.includes('<th scope="row">기초금액</th><td>110,000,000원') && h.includes("(2026-12-08 14:00 공개, 나라장터 등록값)") && h.includes("기초금액의 ±3%") && h.includes('id="basis-fact"') && h.includes('data-o="rows"><tr>'));
  h = await page(env, "/bid/Q2-000");
  assert.ok(!h.includes('<th scope="row">기초금액</th>') && !h.includes("basis-fact") && h.includes('data-o="rows"></tbody>'));
  h = await page(env, "/");
  assert.equal(h.split("기초금액 1.1억원").length - 1, 1, "only the notice that has one");
  h = await page(env, "/tools/bid-calc?bid=Q1-000");
  const q = calcRead({ base: "110000000", range: "3", rate: "87.745" }), v = calcView(q, floorRange(q.args));
  assert.ok(h.includes(`<td data-o="floor">${v.floor}</td>`) && h.includes("나라장터에 등록된 기초금액") && !NOWORDS.test(h.replace(/<footer>.*<\/footer>/s, "")));
  h = await page(env, "/tools/bid-calc?bid=Q1-000&base=110000000&range=n%3A-3%3A3&rate=87.745&s=99.8765");
  assert.ok(h.includes('<tr class="own"><th scope="row">99.8765% (직접 넣은 값)</th>') && h.includes('name="range" value="n:-3:3" checked') && h.includes('value="99.8765"'));
  h = await page(env, "/tools/bid-calc?base=110000000&range=3&rate=87.745&s=" + encodeURIComponent('"><script>alert(1)</script>'));
  assert.ok(h.includes("사정률은 97에서 103 사이") && !h.includes("<script>alert") && h.includes(`<td data-o="floor">${v.floor}</td>`), "a bad 사정률 does not take the result away");
  h = await page(env, "/tools/bid-calc?bid=Q2-000");
  assert.ok(!/name="range"[^>]*checked/.test(h) && /data-o="res" hidden/.test(h), "no base amount: ask as before");
});

test("has.basis: only while amounts are really being matched; the /alerts promise and the form hint follow it", async () => {
  const env = makeEnv({ vars: { ...SITE, BIZ_INFO: "" } });
  assert.equal((await computeHas(env, NOW)).basis, false);
  const seen = (t) => env.DB.q("INSERT INTO meta (k,v) VALUES ('basis_seen',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v", t.toISOString());
  seen(later(-24 * 8)); assert.equal((await computeHas(env, NOW)).basis, false, "collection stopped a week ago");
  seen(later(-1)); assert.equal((await computeHas(env, NOW)).basis, true);
  const line = ALERT_GETS.find((g) => g.need === "basis").html;
  assert.ok(line.includes("참고용, 공고문 우선") && !NOWORDS.test(line + BASIS_HINT + BASIS_NOTE + DAY_NOTE_BASIS + DAY_NOTE_FIRST_BASIS));
  assert.ok(!alertGets({ HAS: HAS_NONE }).includes(line) && alertGets({ HAS: { ...HAS_NONE, basis: true } }).includes(line));
  invalidateHas();
  assert.ok(!(await page(env, "/alerts")).includes(BASIS_HINT));
  env.DB.q("INSERT INTO meta (k,v) VALUES ('has','{\"basis\":true}')"); invalidateHas();
  const h = await page(env, "/alerts");
  assert.ok(h.includes(BASIS_HINT) && h.includes(line));
  invalidateHas();
});

// ---------------------------------------------------------------- 서류함 알림
const M0 = new Date("2026-12-14T22:00:00Z"), D1 = new Date("2026-12-15T03:00:00Z"), D2 = new Date("2026-12-15T07:00:00Z"), M1 = new Date("2026-12-15T22:00:00Z"), M2 = new Date("2026-12-16T22:00:00Z");
const DAY = { slot: "day" }, SID = "c".repeat(32), ONE = "d".repeat(32);
const addSub = (env, id, email, extra = {}) => {
  const o = { id, email, keywords: "없는말", confirmed: 1, paid_until: "2099-01-01T00:00:00.000Z", created_at: "2026-12-01T00:00:00.000Z", last_sent: M0.toISOString(), ...extra }, k = Object.keys(o);
  env.DB.q(`INSERT INTO subs (${k.join(",")}) VALUES (${k.map(() => "?").join(",")})`, ...k.map((x) => o[x]));
};
const save = (env, id, no, status = "review") => env.DB.q("INSERT INTO saved_bids (sub_id,bid_no,status,created_at) VALUES (?,?,?,'2026-12-10T00:00:00.000Z')", id, no, status);
const mails = (env, to) => env.DB.q("SELECT subject, html, status FROM outbox WHERE to_email=? ORDER BY id", to);
const bssFor = (env, id, no) => env.DB.q("SELECT bss_for FROM saved_bids WHERE sub_id=? AND bid_no=?", id, no)[0].bss_for;
const setAmt = (env, no, amt) => env.DB.q("UPDATE bids SET bssamt=?, bss_open_dt='2026-12-15 11:00:00', rng_lo=-3, rng_hi=3, bss_at='x' WHERE no=?", amt, no);

test("서류함: a new base amount goes out once, in the next mail of either slot; a later change goes out once more", async () => {
  const env = makeEnv({ vars: { EMAIL_MOCK: "1" } });
  addSub(env, SID, "three@example.com", { freq: 3 }); addSub(env, ONE, "one@example.com");
  for (const no of ["S1", "S2", "S3", "S4", "S5"]) addBid(env, no, { first_seen: "2026-12-08 10:00:00", ...(no === "S4" ? { ntce_kind: "취소공고" } : no === "S5" ? { clse_dt: "2026-12-15 09:00:00" } : {}) });
  for (const id of [SID, ONE]) { save(env, id, "S1"); save(env, id, "S2", "drop"); save(env, id, "S3", "done"); save(env, id, "S4"); save(env, id, "S5"); }
  assert.equal(await sendDigests(env, "https://x", D1, DAY), 0, "nothing registered yet");
  for (const no of ["S1", "S2", "S3", "S4", "S5"]) setAmt(env, no, 110000000);
  assert.equal(await sendDigests(env, "https://x", D2, DAY), 1);
  const [m] = mails(env, "three@example.com");
  assert.equal(m.subject, "[입찰알리미 낮 소식] 기초금액 공개 · S1 청사 청소 용역");
  const q = calcRead({ base: "110000000", range: "3", rate: "87.745" }), floor = calcView(q, floorRange(q.args)).floor;
  assert.ok(m.html.includes(`기초금액이 공개되었습니다: 110,000,000원 (하한가 범위 ${floor}, 참고용)`) && m.html.includes("공개일시 2026-12-15 11:00") && m.html.includes(BASIS_NOTE) && m.html.includes("서류함 공고의 기초금액 공개 1건"));
  assert.ok(m.html.includes(DAY_NOTE_BASIS) && !m.html.includes(DAY_NOTE), "the note at the top stays true");
  for (const no of ["S2", "S3", "S4", "S5"]) assert.ok(!m.html.includes(`/bid/${no}-000`), `${no}: dropped, done, cancelled and closed notices are not announced`);
  assert.ok(!NOWORDS.test(m.html + m.subject));
  assert.deepEqual([bssFor(env, SID, "S1"), bssFor(env, SID, "S2"), bssFor(env, ONE, "S1")], ["110000000", "", ""]);
  assert.equal(env.DB.q("SELECT last_sent FROM subs WHERE id=?", SID)[0].last_sent, M0.toISOString());

  assert.equal(await sendDigests(env, "https://x", M1), 1, "the once-a-day sub hears it in the morning; the other one is not told twice");
  const [o] = mails(env, "one@example.com");
  assert.equal(o.subject, "[입찰알리미] 기초금액 공개 · S1 청사 청소 용역");
  assert.equal(mails(env, "three@example.com").length, 1);
  setAmt(env, "S1", 121000000);
  assert.equal(await sendDigests(env, "https://x", M2), 2);
  const c = mails(env, "one@example.com")[1];
  assert.equal(c.subject, "[입찰알리미] 기초금액 변경 · S1 청사 청소 용역");
  assert.ok(c.html.includes("기초금액이 변경되었습니다: 110,000,000원 → 121,000,000원 (하한가 범위 "));
  assert.equal(await sendDigests(env, "https://x", new Date(M2.getTime() + 5 * H), DAY), 0);
  assert.deepEqual(env.DB.q("SELECT msg FROM logs WHERE level='error'"), []);
});

test("서류함: on a reminder day the amount joins the schedule row; a failed or paused mail keeps it for the next one", async () => {
  const env = makeEnv({ vars: { EMAIL_MOCK: "0", RESEND_API_KEY: "k", MAIL_FROM: "a@example.com" } });
  addSub(env, SID, "three@example.com", { freq: 3 }); addSub(env, ONE, "paused@example.com", { paused_until: "2026-12-16T12:00:00.000Z" });
  addBid(env, "S1", { first_seen: "2026-12-08 10:00:00", clse_dt: "2026-12-18 18:00:00", kind: "공사" });
  save(env, SID, "S1"); save(env, ONE, "S1"); setAmt(env, "S1", 110000000);
  const orig = globalThis.fetch, timer = globalThis.setTimeout, sent = [];
  let ok = false;
  globalThis.fetch = async (_u, init) => { if (ok) sent.push(JSON.parse(init.body)); return ok ? new Response("{}", { status: 200 }) : new Response("bad", { status: 400 }); };
  globalThis.setTimeout = (f) => timer(f, 0);
  try {
    await sendDigests(env, "https://x", D1, DAY);
    assert.equal(bssFor(env, SID, "S1"), "", "not delivered: not marked");
    ok = true;
    assert.equal(await sendDigests(env, "https://x", M1), 1);
    assert.equal(sent.length, 1);
    assert.match(sent[0].subject, /^\[입찰알리미\] 서류함 일정 · S1 .* · 기초금액 공개 1건$/);
    assert.ok(sent[0].html.includes("기초금액이 공개되었습니다: 110,000,000원") && sent[0].html.includes("A값은 확인하지 못해 넣지 않음") && !sent[0].html.includes("서류함 공고의 기초금액"), "one row, not two boxes");
    assert.deepEqual(env.DB.q("SELECT remind, bss_for FROM saved_bids WHERE sub_id=?", SID)[0], { remind: 5, bss_for: "110000000" }, "reminder bits and the amount are written together");
    assert.equal(bssFor(env, ONE, "S1"), "", "paused: kept");
    assert.equal(await sendDigests(env, "https://x", M2), 2);
    assert.ok(sent.some((x) => x.to[0] === "paused@example.com" && x.html.includes("기초금액이 공개되었습니다")));
  } finally { globalThis.fetch = orig; globalThis.setTimeout = timer; }
});

test("서류함: more than one mail can hold go on in the next mail; the marks cost no extra write, so a day run holds DAY_MAX_MAILS of them", async () => {
  const env = makeEnv({ vars: { EMAIL_MOCK: "1" } });
  addSub(env, SID, "three@example.com", { freq: 3 });
  for (let i = 0; i < 35; i++) { const no = `S${10 + i}`; addBid(env, no, { first_seen: "2026-12-08 10:00:00" }); save(env, SID, no); setAmt(env, no, 1000000 + i); }
  await sendDigests(env, "https://x", D1, DAY); await sendDigests(env, "https://x", D2, DAY); await sendDigests(env, "https://x", M1);
  const m = mails(env, "three@example.com");
  assert.equal(m.length, 2);
  assert.ok(m[0].html.includes("외 5건은 다음 메일에서") && m[0].html.split("기초금액이 공개되었습니다").length - 1 >= 30);
  assert.equal(env.DB.q("SELECT COUNT(*) AS n FROM saved_bids WHERE bss_for=''")[0].n, 0);
  // 발송 기록·구독 갱신·서류함 표시가 batch 하나라 한 통을 2번(다시 적기까지)으로 센다: 40번 몫에 20통
  const many = makeEnv({ vars: { EMAIL_MOCK: "1" } });
  addBid(many, "S1", { first_seen: "2026-12-08 10:00:00" }); setAmt(many, "S1", 5000000);
  for (let i = 0; i < 25; i++) { const id = `sub${String(i).padStart(2, "0")}`; addSub(many, id, `${id}@example.com`, { freq: 3 }); save(many, id, "S1"); }
  assert.equal(await sendDigests(many, "https://x", D1, DAY), Math.min(DAY_MAX_MAILS, DAY_D1_BUDGET / 2));
  assert.equal(await sendDigests(many, "https://x", D2, DAY), 5);
  assert.equal(many.DB.q("SELECT COUNT(DISTINCT to_email) AS n FROM outbox")[0].n, 25);
  assert.equal(many.DB.q("SELECT COUNT(*) AS n FROM outbox")[0].n, 25, "everyone once");
});

test("saving a notice whose amount is already public does not announce it as new; the saved list shows it", async () => {
  const env = makeEnv({ vars: SITE });
  invalidateHas();
  addSub(env, SID, "three@example.com", { freq: 3 });
  addBid(env, "Q1", { ...soon(), ...BASIS }); addBid(env, "Q2", soon());
  for (const no of ["Q1", "Q2"]) assert.equal((await call(env, `/api/sub/${SID}/save`, { method: "POST", headers: { origin: BASE, "content-type": "application/x-www-form-urlencoded" }, body: `bid_no=${no}` })).status, 303);
  assert.deepEqual([bssFor(env, SID, "Q1"), bssFor(env, SID, "Q2")], ["110000000", ""]);
  const h = await page(env, `/manage/${SID}/saved`);
  assert.equal(h.split('class="sv-bss"').length - 1, 1);
  assert.ok(h.includes("기초금액 <b>110,000,000원</b>") && h.includes("하한가 범위 ") && h.includes("참고용") && !h.includes("금액이 바뀌면 다시 알립니다"), "the promise is not made while nothing is collected");
  env.DB.q("INSERT INTO meta (k,v) VALUES ('has','{\"basis\":true}')"); invalidateHas();
  assert.ok((await page(env, `/manage/${SID}/saved`)).includes("금액이 바뀌면 다시 알립니다"));
  invalidateHas();
});

test("rows without the new values render as before", () => {
  const b = { id: "Q1-000", kind: "용역", name: "x", dminstt: "구청", presmpt: 30000000, clse_dt: "2099-01-01 10:00:00", bssamt: null };
  assert.ok(!bidRowHtml(b, "https://x").includes("기초금액") && !bidListItem(b).includes("기초금액"));
  assert.ok(bidRowHtml({ ...b, bssamt: 33000000 }, "https://x").includes("기초금액 <b>3,300만원</b>"));
  assert.equal(basisLine(b), "");
  assert.equal(basisLine({ ...b, bssamt: 33000000 }), "기초금액이 공개되었습니다: 33,000,000원", "no rate and no range: the amount alone");
});
