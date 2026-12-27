// [출시 4] 투찰 하한가 범위 계산기: 순수 계산, 입력 검사, 낙찰방법 한 줄 규칙, /tools/bid-calc, 공고 상세 카드, /calc.js
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import worker from "../../src/index.js";
import { floorRange, calcRead, calcView, ruleText, calcBox, calcApplies, CALC_NOTE } from "../../src/features/bidcalc.js";
import { NET_COST_NOTE, netCostApplies, basisExtra } from "../../src/features/calc-core.js";
import { won } from "../../src/util.js";
import { CALC_JS } from "../../src/client/calc-js.js";
import { makeEnv, makeCtx } from "./db.mjs";

test("floorRange: 89.745% / 87.745% / 88% on round base amounts", () => {
  let r = floorRange({ base: 100000000, lo: -2, hi: 2, rate: 89.745 });
  assert.deepEqual([r.priceLo, r.priceHi, r.floorLo, r.floorHi], [98000000, 102000000, 87950100, 91539900]);
  assert.deepEqual([r.plainLo, r.plainHi, r.a], [87950100, 91539900, 0], "without A the plain values equal the floor");
  r = floorRange({ base: 100000000, lo: -2, hi: 2, rate: 87.745 });
  assert.deepEqual([r.floorLo, r.floorHi], [85990100, 89499900]);
  r = floorRange({ base: 100000000, lo: -3, hi: 3, rate: 88 });
  assert.deepEqual([r.priceLo, r.priceHi, r.floorLo, r.floorHi], [97000000, 103000000, 85360000, 90640000]);
});

test("floorRange: A값 식 = (예정가격 − A) × 하한율 + A, and the plain value is kept beside it", () => {
  const r = floorRange({ base: 100000000, lo: -2, hi: 2, rate: 89.745, a: 10000000 });
  assert.deepEqual([r.floorLo, r.floorHi], [88975600, 92565400]);
  assert.deepEqual([r.plainLo, r.plainHi], [87950100, 91539900]);
  assert.ok(r.floorLo > r.plainLo && r.floorHi > r.plainHi, "excluding A never lowers the floor");
  assert.equal(floorRange({ base: 100000000, lo: -2, hi: 2, rate: 89.745, a: 98000000 }), null, "A >= lowest 예정가격");
  assert.ok(floorRange({ base: 100000000, lo: -2, hi: 2, rate: 89.745, a: 97999999 }));
});

test("floorRange: rounds up below 1 won, never bumps an exact value, no float drift", () => {
  assert.equal(floorRange({ base: 1000001, lo: 0, hi: 0, rate: 87.745 }).floorLo, 877451); // 877,450.877…
  assert.equal(floorRange({ base: 1000, lo: 0, hi: 0, rate: 88 }).floorLo, 880);
  assert.equal(floorRange({ base: 100000, lo: 0, hi: 0, rate: 89.745 }).floorLo, 89745);
  assert.equal(floorRange({ base: 100001, lo: 0, hi: 0, rate: 89.745 }).floorLo, 89746); // 89,745.897…
  assert.equal(floorRange({ base: 3, lo: 0, hi: 0, rate: 33.333 }).floorLo, 1); // 0.99999 → 1
  // 큰 금액: 부동소수로는 틀어지는 자리까지 정수로 맞는다
  const big = floorRange({ base: 9999999999999, lo: -3, hi: 3, rate: 89.745 });
  assert.equal(BigInt(big.floorHi), (9999999999999n * 10300n * 89745n + 999999999n) / 1000000000n);
  // 예정가격 범위는 바깥쪽으로: 아래는 버림, 위는 올림
  const odd = floorRange({ base: 1234567, lo: -2, hi: 2, rate: 88 });
  assert.deepEqual([odd.priceLo, odd.priceHi], [1209875, 1259259]);
  assert.ok(odd.floorLo <= odd.floorHi);
});

test("floorRange: bad input -> null", () => {
  const ok = { base: 1000000, lo: -2, hi: 2, rate: 88 };
  for (const bad of [{ base: 0 }, { base: -1 }, { base: 1.5 }, { base: 2e13 }, { base: NaN }, { rate: 0 }, { rate: 100.1 }, { rate: NaN }, { lo: 3, hi: 2 }, { lo: -11 }, { hi: 11 }, { a: -1 }, { a: 1.5 }, { lo: NaN }])
    assert.equal(floorRange({ ...ok, ...bad }), null, JSON.stringify(bad));
  assert.equal(floorRange(null), null);
  assert.equal(floorRange({}), null);
  assert.ok(floorRange({ ...ok, a: undefined }));
  assert.ok(floorRange({ ...ok, rate: 100 }));
});

test("calcRead: the range has no default and every field is checked", () => {
  const ok = { base: "55,000,000", range: "2", rate: "89.745" };
  assert.deepEqual(calcRead(ok), { ok: true, pm: 2, args: { base: 55000000, lo: -2, hi: 2, rate: 89.745, a: 0 } });
  assert.deepEqual(calcRead({ ...ok, base: " 55000000원 ", range: "3", a: "1,000" }).args, { base: 55000000, lo: -3, hi: 3, rate: 89.745, a: 1000 });
  assert.deepEqual(calcRead({ ...ok, range: "c", rng: "2.5" }).args, { base: 55000000, lo: -2.5, hi: 2.5, rate: 89.745, a: 0 });
  assert.equal(calcRead({ ...ok, range: "c", rng: "0" }).pm, 0);
  assert.match(calcRead({ ...ok, range: "" }).err, /예비가격 범위를 골라/);
  assert.match(calcRead({ base: "1000", rate: "88" }).err, /예비가격 범위를 골라/);
  for (const bad of [{ base: "" }, { base: "5천만" }, { base: "1e9" }, { base: "-5" }, { base: "0" }, { base: "55000000.5" }, { base: "99999999999999" }, { base: "<script>" },
    { range: "9" }, { range: "c", rng: "" }, { range: "c", rng: "5.1" }, { range: "c", rng: "-2" }, { range: "c", rng: "2.555" },
    { rate: "" }, { rate: "0" }, { rate: "100.5" }, { rate: "88%" }, { rate: "89.7455" }, { a: "abc" }, { a: "1.5" }, { a: "55000000" }]) {
    const q = calcRead({ ...ok, ...bad });
    assert.equal(q.ok, false, JSON.stringify(bad));
    assert.ok(q.err && !/[<>]/.test(q.err));
  }
  assert.equal(calcRead(null).ok, false);
  // calcRead 를 통과한 값은 floorRange 가 계산할 수 있다 (A값 경계 포함)
  for (const a of ["53899999", "1", ""]) { const q = calcRead({ ...ok, a }); assert.ok(q.ok && floorRange(q.args), a); }
  assert.equal(calcRead({ ...ok, a: "53900000" }).ok, false);
});

test("calcView: amounts with separators, and the values used are always shown", () => {
  let q = calcRead({ base: "100000000", range: "2", rate: "89.745" });
  let v = calcView(q, floorRange(q.args));
  assert.deepEqual(v, { price: "98,000,000원 ~ 102,000,000원", floor: "87,950,100원 ~ 91,539,900원", plain: "", basis: "계산에 쓴 값: 기초금액 100,000,000원 · 예비가격 범위 ±2% · 낙찰하한율 89.745%", over: "" });
  // 하한율이 높아 하한가 범위의 높은 쪽이 예정가격 범위의 낮은 쪽을 넘으면 경고 글이 붙는다 (두 금액을 함께 적는다)
  q = calcRead({ base: "55000000", range: "3", rate: "95" });
  v = calcView(q, floorRange(q.args));
  assert.ok(v.over.includes("53,817,500원") && v.over.includes("53,350,000원") && v.over.includes("예정가격을 넘는 금액은 낙찰되지 않으므로"), v.over);
  assert.ok(!/예측|추천|확률/.test(v.over));
  q = calcRead({ base: "55000000", range: "3", rate: "94" });
  assert.equal(calcView(q, floorRange(q.args)).over, "", "floorHi 53,251,000 <= priceLo 53,350,000");
  q = calcRead({ base: "55000000", range: "c", rng: "0", rate: "100" });
  assert.equal(calcView(q, floorRange(q.args)).over, "", "no range: never over");
  q = calcRead({ base: "100000000", range: "2", rate: "89.745", a: "10000000" });
  v = calcView(q, floorRange(q.args));
  assert.equal(v.floor, "88,975,600원 ~ 92,565,400원");
  assert.equal(v.plain, "87,950,100원 ~ 91,539,900원");
  assert.match(v.basis, /A값 10,000,000원$/);
  q = calcRead({ base: "1000", range: "c", rng: "0", rate: "88" });
  assert.equal(calcView(q, floorRange(q.args)).floor, "880원", "a zero range is one amount");
  assert.equal(calcView({ ok: false, err: "x" }, null), null);
  assert.equal(calcView(q, null), null);
});

test("ruleText: one line per award method; the tech:price split only when the notice has it", () => {
  assert.match(ruleText("quote"), /^소액수의 견적: 예정가격 이하이면서 낙찰하한율 이상/);
  assert.match(ruleText("low"), /^제한적 최저가: .*가장 낮은 금액/);
  assert.match(ruleText("qual"), /^적격심사: .*통과 점수/);
  assert.match(ruleText("sidam"), /^수의시담: .*협의/);
  assert.ok(!/기술 \d/.test(ruleText("nego")), "no ratio is invented");
  assert.match(ruleText("nego", { techAbltEvlRt: "80", bidPrceEvlRt: "20" }), /이 공고에 적힌 비율은 기술 80 : 가격 20입니다\.$/);
  assert.ok(!/비율은/.test(ruleText("nego", { techAbltEvlRt: "<b>", bidPrceEvlRt: "20" })));
  assert.ok(!/비율은/.test(ruleText("nego", { techAbltEvlRt: "", bidPrceEvlRt: "" })));
  assert.equal(ruleText("etc"), ruleText("nope"));
  assert.match(ruleText("etc"), /공고문을 확인/);
  for (const g of ["quote", "low", "qual", "nego", "sidam", "etc"]) assert.ok(!/예측|추천|확률/.test(ruleText(g)), g);
});

test("calcBox: form only where a floor rate applies; values are escaped; no amount from 추정가격", () => {
  const X = `"><script>alert(1)</script>`;
  const q = calcBox({ id: "Q1-000", award_method: "소액수의견적-2인 이상 견적 제출", lwlt_rate: 89.745, presmpt: 50000000, raw: "{}" });
  assert.ok(q.includes('id="calc"') && q.includes("data-calc") && q.includes('name="rate"') && q.includes('value="89.745"'));
  assert.ok(q.includes('name="bid" value="Q1-000"') && q.includes('action="/tools/bid-calc"') && q.includes('method="get"'));
  assert.ok(!/name="range"[^>]*checked/.test(q), "no default range");
  assert.ok(q.includes(CALC_NOTE) && q.includes("참고용") && q.includes("제9조") && q.includes("물품·용역은 기관마다 다를 수 있어 확인하지 못했습니다"));
  assert.ok(!q.includes("44,872,500") && !/name="base"[^>]*value="[0-9]/.test(q), "추정가격 is never put in as 기초금액");
  assert.ok(!/예측|추천|확률/.test(q));
  const nego = calcBox({ id: "N1-000", award_method: "협상에의한계약", lwlt_rate: null, raw: JSON.stringify({ techAbltEvlRt: "90", bidPrceEvlRt: "10" }) });
  assert.ok(nego.includes("기술 90 : 가격 10") && !nego.includes("data-calc") && !nego.includes("/tools/bid-calc"));
  assert.ok(calcBox({ id: "S1-000", award_method: "수의시담", raw: "{}" }).includes("수의시담: ") && !calcApplies({ award_method: "수의시담" }));
  assert.ok(calcApplies({ award_method: "협상에의한계약", lwlt_rate: 60 }), "a written rate always gets the form");
  assert.ok(calcApplies({ award_method: "적격심사제" }) && !calcApplies({ award_method: "" }) && !calcApplies({ award_method: "x", lwlt_rate: 120 }));
  assert.equal(calcBox({ id: "E1-000", award_method: "", lwlt_rate: null, raw: "{}" }), "");
  const closed = calcBox({ id: "Q1-000", award_method: "소액수의견적", lwlt_rate: 88, raw: "{bad" }, { open: false });
  assert.ok(!closed.includes("data-calc") && closed.includes('href="/tools/bid-calc?bid=Q1-000"'));
  const x = calcBox({ id: "X1-000", award_method: X, lwlt_rate: 88, raw: "{}" });
  assert.ok(!x.includes("<script>") && x.includes("&lt;script&gt;"));
});

test("/calc.js runs the same three functions as the server and uses no innerHTML", () => {
  assert.ok(!CALC_JS.includes("innerHTML") && !/fetch\(|XMLHttpRequest/.test(CALC_JS), "no server call");
  // 화면 없이 돌려 본다: 폼 하나를 흉내 내고 submit 처리기를 직접 부른다
  const mk = () => ({ textContent: "", hidden: true });
  const out = { err: mk(), res: mk(), price: mk(), floor: mk(), plain: mk(), plainrow: mk(), basis: mk(), over: mk() };
  let onSubmit = null, values = {};
  const form = {
    parentNode: { querySelector: () => ({ querySelector: (s) => out[/data-o="(\w+)"/.exec(s)[1]] }) },
    querySelector: () => null,
    addEventListener: (t, f) => { if (t === "submit") onSubmit = f; },
  };
  class FormData { constructor() {} get(k) { return values[k] ?? null; } }
  vm.runInNewContext(CALC_JS, { document: { querySelectorAll: () => [form] }, FormData });
  assert.equal(typeof onSubmit, "function");
  let prevented = 0;
  const submit = (v) => { values = v; onSubmit({ preventDefault: () => prevented++ }); };
  submit({ base: "100,000,000", range: "2", rate: "89.745", a: "10000000" });
  const q = calcRead({ base: "100,000,000", range: "2", rate: "89.745", a: "10000000" });
  const v = calcView(q, floorRange(q.args));
  assert.equal(prevented, 1);
  assert.deepEqual([out.price.textContent, out.floor.textContent, out.plain.textContent, out.basis.textContent], [v.price, v.floor, v.plain, v.basis]);
  assert.ok(out.err.hidden && !out.res.hidden && !out.plainrow.hidden);
  submit({ base: "100,000,000", range: "", rate: "89.745" });
  assert.ok(!out.err.hidden && out.res.hidden && /예비가격 범위를 골라/.test(out.err.textContent));
  submit({ base: "100,000,000", range: "3", rate: "88" });
  assert.ok(out.err.hidden && out.plainrow.hidden && out.floor.textContent === "85,360,000원 ~ 90,640,000원");
  assert.ok(out.over.hidden && out.over.textContent === "", "no warning when the ranges do not overlap");
  submit({ base: "55,000,000", range: "3", rate: "95" });
  assert.ok(!out.over.hidden && out.over.textContent.includes("53,817,500원"), "the browser shows the same over-price warning");
});

// ---------------------------------------------------------------- Worker 경로
const BASE = "http://127.0.0.1:8790";
const VARS = { SITE_URL: BASE, G2B_MOCK: "1", EMAIL_MOCK: "1", PAYAPP_MOCK: "1" };
async function call(env, path) {
  const ctx = makeCtx();
  const res = await worker.fetch(new Request(BASE + path, { headers: { "user-agent": "Mozilla/5.0 unit" } }), env, ctx);
  await ctx.done();
  return res;
}
const kst = (d) => new Date(d.getTime() + 9 * 3600e3).toISOString().slice(0, 19).replace("T", " ");
function seed(env) {
  const now = kst(new Date()), clse = kst(new Date(Date.now() + 5 * 864e5));
  const ins = (no, name, method, rate, raw = "{}") => env.DB.q("INSERT INTO bids (id,no,ord,kind,name,org,dminstt,ntce_kind,award_method,lwlt_rate,presmpt,ntce_dt,clse_dt,first_seen,updated_at,raw) VALUES (?,?,'000','공사',?,'기관','구청','등록공고',?,?,50000000,?,?,?,?,?)",
    `${no}-000`, no, name, method, rate, now, clse, now, now, raw);
  ins("Q1", "청사 보수 공사 <b>견적</b>", "소액수의견적-2인 이상 견적 제출", 89.745);
  ins("N1", "청사 설계 제안", "협상에의한계약", null, JSON.stringify({ techAbltEvlRt: "80", bidPrceEvlRt: "20" }));
}
const inline = (t) => [...t.matchAll(/<script\b([^>]*)>/g)].filter((m) => !/type="application\/ld\+json"/.test(m[1]) && !/\bsrc="\/(app|calc)\.js"/.test(m[1])).length;

test("won: only zeros after the decimal point are dropped (10억 is not 1억)", () => {
  assert.deepEqual([1e9, 2e9, 1e10, 1.1e9, 1e8, 1.5e8, 123456789012, 9.99e7, 3.3e7].map(won), ["10억원", "20억원", "100억원", "11억원", "1억원", "1.5억원", "1234.57억원", "9,990만원", "3,300만원"]);
});

test("공사: the calculator and the 기초금액 line say that the 98% 순공사원가 rule is not part of the floor; the 사정률 table does not promise a winning amount", async () => {
  assert.deepEqual([["공사", 1e9], ["공사", 0], ["공사", 9999999999], ["공사", 1e10], ["용역", 1e9], ["물품", 0]].map((x) => netCostApplies(...x)), [true, true, true, false, false, false]);
  const b = { id: "Q1-000", kind: "공사", lwlt_rate: 89.745, bssamt: 1000000000, bss_at: "x", rng_lo: -3, rng_hi: 3, a_yn: "N", clse_dt: "2099-01-01 10:00:00" };
  assert.ok(basisExtra(b).includes("순공사원가 98% 기준은 계산하지 않음, 참고용") && !basisExtra({ ...b, kind: "용역" }).includes("순공사원가") && !basisExtra({ ...b, bssamt: 11000000000 }).includes("순공사원가"));
  assert.ok(calcBox(b).includes(NET_COST_NOTE) && !calcBox({ ...b, kind: "용역" }).includes(NET_COST_NOTE) && !calcBox({ ...b, bssamt: 11000000000 }).includes(NET_COST_NOTE));
  const env = makeEnv({ vars: { SITE_URL: "http://127.0.0.1:8790", G2B_MOCK: "1", EMAIL_MOCK: "1", PAYAPP_MOCK: "1" } }), ctx = makeCtx();
  const h = await (await worker.fetch(new Request("http://127.0.0.1:8790/tools/bid-calc?base=1000000000&range=3&rate=89.745"), env, ctx)).text(); await ctx.done();
  assert.ok(h.includes('id="calc-net"') && h.includes(NET_COST_NOTE), "the public calculator does not know the kind, so it always says it");
  assert.ok(h.includes("그 자리에 정해졌을 때 낙찰하한율로 계산한 가장 낮은 금액입니다") && !/낙찰될 수 있는 가장 낮은 금액/.test(h));
});

test("/tools/bid-calc: public and indexable; a query result is computed on the server, noindex and not cached", async () => {
  const env = makeEnv({ vars: VARS });
  seed(env);
  let res = await call(env, "/tools/bid-calc");
  let h = await res.text();
  assert.equal(res.status, 200);
  assert.ok(!/<meta name="robots" content="noindex/.test(h) && h.includes(`<link rel="canonical" href="${BASE}/tools/bid-calc">`));
  assert.ok(h.includes('<script src="/calc.js" defer></script>') && inline(h) === 0);
  assert.ok(h.includes(CALC_NOTE) && h.includes("data-calc") && !/name="range"[^>]*checked/.test(h));
  assert.ok(h.includes("낙찰방법별 한 줄 규칙") && h.includes("/m/" + encodeURIComponent("소액수의")));
  assert.ok(!/예측|추천|낙찰 확률/.test(h.replace(/<footer>.*<\/footer>/s, "")), "no forecast wording");
  assert.ok(h.includes('<a href="/tools/bid-calc">하한가 계산기</a>'), "footer link");

  res = await call(env, "/tools/bid-calc?base=100%2C000%2C000&range=2&rate=89.745&a=10000000");
  h = await res.text();
  assert.equal(res.headers.get("cache-control"), "no-store");
  assert.match(h, /<meta name="robots" content="noindex/);
  assert.ok(h.includes('<td data-o="floor">88,975,600원 ~ 92,565,400원</td>') && h.includes('<td data-o="plain">87,950,100원 ~ 91,539,900원</td>'));
  assert.ok(h.includes("계산에 쓴 값: 기초금액 100,000,000원 · 예비가격 범위 ±2% · 낙찰하한율 89.745% · A값 10,000,000원"));
  assert.ok(h.includes('name="range" value="2" checked') && h.includes('value="100,000,000"'));

  // 공고 값 채움: 하한율은 공고에 적힌 값, 이름은 이스케이프
  h = await (await call(env, "/tools/bid-calc?bid=Q1-000")).text();
  assert.ok(h.includes('name="rate"') && h.includes('value="89.745"') && h.includes('name="bid" value="Q1-000"'));
  assert.ok(h.includes("청사 보수 공사 &lt;b&gt;견적&lt;/b&gt;") && !h.includes("<b>견적</b>") && h.includes("소액수의 견적: 예정가격 이하"));
  assert.match(h, /<meta name="robots" content="noindex/);
  h = await (await call(env, "/tools/bid-calc?bid=Q1-000&base=100000000&range=3")).text();
  assert.ok(h.includes('<td data-o="floor">87,052,650원 ~ 92,437,350원</td>'), "the notice's rate is used when the form sends none");

  // 잘못된 값: 오류 글만, 넣은 값은 이스케이프되어 되돌아온다
  h = await (await call(env, "/tools/bid-calc?base=" + encodeURIComponent(`"><script>alert(1)</script>`) + "&range=2&rate=88")).text();
  assert.ok(h.includes("기초금액은 원 단위 숫자로") && inline(h) === 0 && !h.includes("<script>alert"));
  h = await (await call(env, "/tools/bid-calc?base=1000000&rate=88")).text();
  assert.ok(h.includes("예비가격 범위를 골라 주세요"));
  h = await (await call(env, "/tools/bid-calc?bid=" + encodeURIComponent("' OR 1=1 --"))).text();
  assert.ok(h.includes("data-calc") && !h.includes("공고의 값으로 채웠습니다"));
  assert.equal((await call(env, "/tools/bid-calc?bid=NOPE-000")).status, 200);

  const js = await call(env, "/calc.js");
  assert.ok(js.status === 200 && /javascript/.test(js.headers.get("content-type")) && (await js.text()) === CALC_JS);
  assert.ok((await (await call(env, "/sitemap-pages.xml")).text()).includes(`${BASE}/tools/bid-calc<`));
});

test("bid page: the 추정가격 × 하한율 line is gone; the calc card and its script replace it", async () => {
  const env = makeEnv({ vars: VARS });
  seed(env);
  let h = await (await call(env, "/bid/Q1-000")).text();
  assert.ok(!h.includes("추정가격 × 낙찰하한율") && !h.includes("44,872,500"));
  assert.ok(h.includes('<section class="card" id="calc">') && h.includes("data-calc") && h.includes('value="89.745"') && h.includes(CALC_NOTE));
  assert.ok(h.includes('<script src="/calc.js" defer></script>') && inline(h) === 0);
  h = await (await call(env, "/bid/N1-000")).text();
  assert.ok(h.includes("협상계약: ") && h.includes("기술 80 : 가격 20") && !h.includes("data-calc"));
});
