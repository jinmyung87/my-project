// [WS1] 조달청 공통 클라이언트: 응답 읽기·오류 분류, numOfRows 999→100, totalCount 로 창 나누기, 호출 예산·한도
import { test } from "node:test";
import assert from "node:assert/strict";
import * as C from "../../src/collect/g2b-client.js";
import { windowParams, opName, opKey, kstStamp, dateSpan, windowEnd, windowStart } from "../../src/collect/specs.js";
import { mockFetcher } from "../../src/mock.js";

const ok = (items, total = items.length) => new Response(JSON.stringify({ response: { header: { resultCode: "00", resultMsg: "NORMAL SERVICE." }, body: { items, totalCount: total, numOfRows: 999, pageNo: 1 } } }));
const gw = (reason, code) => new Response(`<OpenAPI_ServiceResponse><cmmMsgHeader><errMsg>SERVICE ERROR</errMsg><returnAuthMsg>${reason}</returnAuthMsg><returnReasonCode>${code}</returnReasonCode></cmmMsgHeader></OpenAPI_ServiceResponse>`);
const qsOf = (u) => new URL(u).searchParams;

test("parseResponse: JSON, single item object, XML list, gateway error, bizinfo array", () => {
  assert.deepEqual(C.parseResponse('{"response":{"header":{"resultCode":"00","resultMsg":"ok"},"body":{"items":{"item":{"a":"1"}},"totalCount":1}}}').items, [{ a: "1" }]);
  const x = C.parseResponse("<response><header><resultCode>00</resultCode><resultMsg>OK</resultMsg></header><body><items><item><a>1 &amp; 2</a><b/></item></items><totalCount>1</totalCount></body></response>");
  assert.deepEqual(x, { code: "00", msg: "OK", items: [{ a: "1 & 2", b: "" }], total: 1 });
  assert.equal(C.parseResponse("<OpenAPI_ServiceResponse><cmmMsgHeader><returnAuthMsg>SERVICE_KEY_IS_NOT_REGISTERED_ERROR</returnAuthMsg><returnReasonCode>30</returnReasonCode></cmmMsgHeader></OpenAPI_ServiceResponse>").code, "30");
  assert.equal(C.parseResponse('{"jsonArray":[{"pblancId":"1"}]}').items.length, 1);
  assert.equal(C.parseResponse("upstream down").code, "?");
});

test("classify: not enabled / quota / range / empty / other", () => {
  assert.throws(() => C.classify({ code: "30", msg: "SERVICE_KEY_IS_NOT_REGISTERED_ERROR", items: [] }), C.NotEnabledError);
  assert.throws(() => C.classify({ code: "?", msg: "NO_OPENAPI_SERVICE_ERROR", items: [] }), C.NotEnabledError);
  assert.throws(() => C.classify({ code: "22", msg: "LIMITED_NUMBER_OF_SERVICE_REQUESTS_EXCEEDS_ERROR", items: [] }), C.QuotaError);
  assert.throws(() => C.classify({ code: "00", msg: "", items: [] }, 429), C.QuotaError);
  assert.throws(() => C.classify({ code: "07", msg: "입력범위값 초과", items: [] }), C.G2BRangeError);
  assert.deepEqual(C.classify({ code: "03", msg: "NO DATA", items: [] }), { items: [], total: 0 });
  const e = (() => { try { C.classify({ code: "?", msg: "x", items: [] }, 502); } catch (x) { return x; } })();
  assert.ok(e instanceof C.G2BError && e.retryable === true);
});

test("specs: op names per version, window params, opKey without the 02 suffix", () => {
  assert.equal(opName("bid", "list", "servc", "02"), "getBidPblancListInfoServc02");
  assert.equal(opName("bid", "list", "servc", "current"), "getBidPblancListInfoServc");
  assert.equal(opName("bid", "list", "nope"), null);
  assert.equal(opName("scsbid", "compt"), "getOpengResultListInfoOpengCompt");
  assert.equal(opKey("getBidPblancListInfoServc02"), "getBidPblancListInfoServc");
  const p = windowParams("plan", "list", new Date("2026-12-07T15:00:00Z"), new Date("2026-12-08T15:00:00Z"));
  assert.deepEqual(p, { inqryDiv: "1", inqryBgnDt: "202612080000", inqryEndDt: "202612090000", orderBgnYm: "202612", orderEndYm: "202712" });
  assert.equal(kstStamp(new Date("2026-12-31T15:30:00Z")), "202701010030");
});

test("callPaged: numOfRows 999 rejected -> falls back to 100 (remembered per op)", async () => {
  C._resetRowsPref();
  const seen = [], logs = [];
  const fetchImpl = async (u) => {
    const q = qsOf(u); seen.push(q.get("numOfRows"));
    if (q.get("numOfRows") === "999") return new Response(JSON.stringify({ response: { header: { resultCode: "10", resultMsg: "잘못된 요청 파라메터 에러" } } }));
    return ok([{ i: q.get("pageNo") }], 1);
  };
  const r = await C.callPaged({ service: "bid", op: "opA", fetchImpl, base: "https://apis.data.go.kr/x", log: async (lv, m) => logs.push(m) });
  assert.equal(r.rows, 100);
  assert.deepEqual(seen, ["999", "100"]);
  await C.callPaged({ service: "bid", op: "opA", fetchImpl, base: "https://apis.data.go.kr/x" });
  assert.deepEqual(seen, ["999", "100", "100"], "second call starts at 100");
  assert.equal(logs.length, 1);
});

test("callPaged: fewer rows than asked on page 1 while totalCount is larger -> 100 rows and all pages", async () => {
  C._resetRowsPref();
  const fetchImpl = async (u) => {
    const q = qsOf(u), rows = Number(q.get("numOfRows")), page = Number(q.get("pageNo"));
    const n = rows === 999 ? 100 : Math.min(rows, 250 - (page - 1) * rows);
    return ok(Array.from({ length: n }, (_, i) => ({ k: `${page}-${i}` })), 250);
  };
  const r = await C.callPaged({ service: "bid", op: "opB", fetchImpl, base: "https://apis.data.go.kr/x" });
  assert.equal(r.rows, 100); assert.equal(r.items.length, 250); assert.equal(r.pages, 3);
});

test("callPaged: totalCount > maxPages x numOfRows -> WindowTooLarge (never truncates)", async () => {
  C._resetRowsPref();
  const fetchImpl = async () => ok(Array.from({ length: 999 }, () => ({})), 30000);
  await assert.rejects(C.callPaged({ service: "bid", op: "opC", fetchImpl, base: "https://apis.data.go.kr/x" }), (e) => e instanceof C.WindowTooLarge && e.total === 30000);
});

test("collectWindow: adaptive split 7d -> 1d -> 6h -> 1h on totalCount", async () => {
  const calls = [];
  // 6시간보다 긴 창은 너무 크다고 답한다
  const fetchWindow = async (a, b) => {
    calls.push((b - a) / 3600e3);
    if (b - a > 6 * 3600e3) throw new C.WindowTooLarge("big", { total: 30000 });
    return [{ a: a.toISOString() }];
  };
  const from = new Date("2026-12-01T00:00:00Z"), to = new Date("2026-12-03T00:00:00Z");
  const r = await C.collectWindow({ from, to, fetchWindow });
  assert.ok(r.splits.length >= 2);
  assert.ok(r.splits.some((s) => s.size === 24) && r.splits.some((s) => s.size === 6));
  assert.ok(r.windows >= 8);
  assert.ok(calls.every((h) => h <= 7 * 24));
  // 1시간 창도 너무 크면 그대로 오류
  await assert.rejects(C.collectWindow({ from, to, fetchWindow: async () => { throw new C.WindowTooLarge("x", { total: 1e6 }); } }), C.WindowTooLarge);
});

test("collectWindow: a long range is cut into windows under the 7-day limit, onWindow streams", async () => {
  const spans = [], got = [];
  await C.collectWindow({ from: new Date("2026-11-01T00:00:00Z"), to: new Date("2026-11-30T23:59:00Z"), fetchWindow: async (a, b) => { spans.push(b - a); return [1]; }, onWindow: async (items) => got.push(...items) });
  assert.ok(spans.every((s) => s < 7 * 864e5), "every window is shorter than 7 days");
  // 어느 시각에서 시작해도 날짜로 7일을 넘지 않고, 사이가 비지 않는다 (PC 의 과거 자료 받기는 한 달을 이렇게 나눈다)
  for (const [from, to, maxDays] of [["2026-11-30T15:00:00Z", "2026-12-31T14:59:00Z", 7], ["2026-12-01T01:25:00Z", "2026-12-20T23:25:00Z", 7], ["2026-12-05T14:59:30Z", "2026-12-08T01:25:00Z", 1]]) {
    const w = [];
    await C.collectWindow({ from: new Date(from), to: new Date(to), maxDays, fetchWindow: async (a, b) => { w.push([+a, +b]); return []; } });
    assert.equal(w[0][0], Date.parse(from)); assert.equal(w.at(-1)[1], Date.parse(to));
    assert.ok(w.every(([a, b]) => a <= b && dateSpan(a, b) <= maxDays), "calendar dates");
    assert.ok(w.every(([a], i) => !i || (a > w[i - 1][1] && a - w[i - 1][1] <= 60e3)), "no gap, no overlap");
  }
  const t = Date.parse("2026-12-27T23:25:35Z"); // KST 12-28 08:25
  assert.deepEqual([kstStamp(new Date(windowStart(t))), kstStamp(new Date(windowEnd(t)))], ["202612220000", "202701032359"]);
  assert.equal(dateSpan(t - 6.9 * 864e5, t), 8, "6.9 days touch 8 dates: that is what the API refused");
  assert.equal(got.length, spans.length);
});

test("fetchFamily with the mock: _force=big splits, then returns rows; budget and meter stop calls", async () => {
  C._resetRowsPref();
  const fetchImpl = mockFetcher({ bid: "big" });
  const logs = [];
  const r = await C.fetchFamily({ service: "bid", family: "list", kind: "servc", from: new Date("2026-12-01T00:00:00Z"), to: new Date("2026-12-03T00:00:00Z"), fetchImpl, log: async (lv, m) => logs.push(m) });
  assert.ok(r.splits.length >= 1 && r.items.length > 0);
  assert.ok(logs.some((m) => m.includes("나눔")));
  const budget = { left: 1 };
  await assert.rejects(C.fetchFamily({ service: "bid", family: "list", kind: "servc", from: new Date("2026-12-01T00:00:00Z"), to: new Date("2026-12-03T00:00:00Z"), fetchImpl: mockFetcher({ bid: "big" }), budget }), C.BudgetError);
  await assert.rejects(C.fetchFamily({ service: "bid", family: "list", kind: "servc", from: new Date("2026-12-01T00:00:00Z"), to: new Date("2026-12-02T00:00:00Z"), fetchImpl: mockFetcher(), meter: async () => false }), (e) => e instanceof C.QuotaError && e.local === true);
  await assert.rejects(C.fetchFamily({ service: "scsbid", family: "award", kind: "servc", from: new Date("2026-12-01T00:00:00Z"), to: new Date("2026-12-02T00:00:00Z"), fetchImpl: mockFetcher({ scsbid: "not_enabled" }) }), C.NotEnabledError);
});

test("serviceKey is sent as issued and never appears in error messages from the client", async () => {
  let url = "";
  const fetchImpl = async (u) => { url = u; throw new Error("network down"); };
  const e = await C.callPage({ service: "bid", op: "x", key: "AbC%2Bkey", fetchImpl, base: "https://apis.data.go.kr/x" }).catch((x) => x);
  assert.ok(url.includes("serviceKey=AbC%2Bkey&"));
  assert.ok(e instanceof C.G2BError && e.retryable && !e.message.includes("AbC"));
});
