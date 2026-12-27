// 합쳐진 시·도(전남광주통합특별시)의 지역 판정: 메일(matches), 목록·고정 주소(regionWhere), 참가자격(judge), 상세 링크가 같은 규칙을 쓰는지
import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "../../src/index.js";
import { makeEnv, makeCtx } from "./db.mjs";
import { REGIONS, shortRegion, sidosOf, regionWhere } from "../../src/util.js";
import { splitRegion, MERGED_SIDO, GWANGJU_GU } from "../../src/collect/region.js";
import { regionRows, corpBasic } from "../../src/collect/normalize.js";
import { sidoList } from "../../src/collect/agency.js";
import { matches, sendDigests } from "../../src/alerts.js";
import { judge } from "../../src/features/eligibility.js";
import { refreshCounts } from "../../src/counts.js";
import { sync } from "../../src/g2b.js";
import { mockFetcher } from "../../src/mock.js";
import { _resetRowsPref } from "../../src/collect/g2b-client.js";

const M = MERGED_SIDO;
// 원문 → 참가할 수 있는 시·도
const TABLE = [
  [M, ["광주", "전남"]],
  ...GWANGJU_GU.map((g) => [`${M} ${g}`, ["광주"]]),
  [`${M} 목포시`, ["전남"]], [`${M} 나주시`, ["전남"]], [`${M} 해남군`, ["전남"]], [`${M}  광산구`, ["광주"]],
  ["광주광역시", ["광주"]], ["광주광역시 북구", ["광주"]], ["광주", ["광주"]],
  ["전라남도", ["전남"]], ["전라남도 순천시", ["전남"]], ["전남", ["전남"]],
  ["경기도 광주시", ["경기"]], ["경기도", ["경기"]], ["부산광역시 해운대구", ["부산"]], ["대구광역시 동구", ["대구"]], ["울산광역시 남구", ["울산"]],
  ["충청남도", ["충남"]], ["충청북도 청주시", ["충북"]], ["전북특별자치도", ["전북"]], ["전라북도", ["전북"]], ["강원특별자치도", ["강원"]],
  ["제주특별자치도", ["제주"]], ["세종특별자치시", ["세종"]], ["경상북도", ["경북"]], ["경상남도", ["경남"]], ["전국", ["전국"]],
];
const kst = (d) => new Date(d.getTime() + 9 * 3600e3).toISOString().slice(0, 19).replace("T", " ");
const days = (n) => new Date(Date.now() + n * 864e5);
const addBid = (env, no, regions, o = {}) => env.DB.q(
  "INSERT INTO bids (id,no,ord,kind,name,org,dminstt,ntce_kind,presmpt,category,ntce_dt,clse_dt,regions,first_seen,updated_at) VALUES (?,?,'000','용역',?,'기관','구청','등록공고',30000000,'청소용역',?,?,?,?,'t')",
  `${no}-000`, no, o.name || `공고 ${no}`, kst(days(-1)), kst(days(5)), regions, kst(new Date(Date.now() - 3600e3)));

test("sidosOf / shortRegion / splitRegion: 시·군·구 decides 광주 or 전남; the whole merged region is both", () => {
  for (const [raw, want] of TABLE) {
    assert.deepEqual(sidosOf(raw), want, raw);
    assert.equal(shortRegion(raw), want.length === 1 ? want[0] : "", raw);
  }
  assert.deepEqual(splitRegion(`${M} 광산구`), { sido: "광주", sigungu: "광산구" });
  assert.deepEqual(splitRegion(`${M} 목포시`), { sido: "전남", sigungu: "목포시" });
  assert.deepEqual(splitRegion(M), { sido: "", sigungu: "" }, "ambiguous: not stored as one province");
  assert.deepEqual(splitRegion("경기도 광주시"), { sido: "경기", sigungu: "광주시" });
  assert.deepEqual(regionRows([{ bidNtceNo: "A", bidNtceOrd: "000", lmtSno: "1", prtcptPsblRgnNm: `${M} 북구` }]).map((r) => [r.raw, r.sido, r.sigungu]), [[`${M} 북구`, "광주", "북구"]]);
  assert.deepEqual(sidoList(`서울특별시,${M}`), ["서울", "광주", "전남"]);
  // 업체 소재지가 시·도까지만 오면 광주인지 전남인지 알 수 없다 → 비워 두고 회사가 직접 고르게 한다
  assert.equal(corpBasic({ bizno: "1234567890", corpNm: "x", rgnNm: M }).sido, "");
  assert.equal(corpBasic({ bizno: "1234567890", corpNm: "x", rgnNm: `${M} 서구 치평동` }).sido, "광주");
});

test("mail condition (matches) and list condition (regionWhere) agree for every region and every spelling", () => {
  const env = makeEnv({ hist: false, histb: false });
  const raws = TABLE.map(([r]) => r).filter((r) => !/ {2}/.test(r)), rows = ["", ...raws];
  for (let i = 0; i < raws.length; i++) rows.push(`${raws[i]},${raws[(i * 7 + 3) % raws.length]}`, `${raws[i]}, ${raws[(i * 5 + 1) % raws.length]},${raws[(i * 3 + 2) % raws.length]}`);
  rows.forEach((r, i) => addBid(env, "R" + i, r));
  for (const region of REGIONS) {
    const sql = env.DB.q(`SELECT regions FROM bids WHERE ${regionWhere(region)} ORDER BY rowid`).map((x) => x.regions);
    const js = env.DB.q("SELECT * FROM bids ORDER BY rowid").filter((b) => matches({ region, keywords: "" }, b)).map((b) => b.regions);
    assert.deepEqual(sql, js, region);
  }
  const ok = (region, regions) => matches({ region, keywords: "" }, { name: "x", kind: "용역", regions });
  assert.ok(ok("광주", M) && ok("전남", M) && !ok("전북", M));
  assert.ok(ok("광주", `${M} 광산구`) && !ok("전남", `${M} 광산구`));
  assert.ok(ok("전남", `${M} 목포시`) && !ok("광주", `${M} 목포시`));
  assert.ok(ok("경기", "경기도 광주시") && !ok("광주", "경기도 광주시"));
  assert.ok(!ok("대구", "부산광역시 해운대구"), "'해운대구' is not 대구");
  assert.equal(regionWhere("' OR 1=1 --"), "0", "unknown region matches nothing");
});

test("every LIKE pattern stays under D1's 50-byte limit", () => {
  for (const r of REGIONS) for (const [, p] of regionWhere(r).matchAll(/LIKE '([^']*)'/g)) assert.ok(Buffer.byteLength(p) <= 50, p);
});

test("eligibility: rows stored before the fix (sido='전남' for 광산구) are read from the original text", () => {
  const bid = { id: "x", src: "g2b", regions: "", clse_dt: kst(days(5)) };
  const verdict = (sido, sigungu, rows) => judge(bid, { sido, sigungu, licenses: [], lic_complete: 0 }, { regions: rows }).verdict;
  const oldGu = [{ sno: "1", raw: `${M} 광산구`, sido: "전남", sigungu: "광산구" }], oldAll = [{ sno: "1", raw: M, sido: "전남", sigungu: "" }], oldMokpo = [{ sno: "1", raw: `${M} 목포시`, sido: "전남", sigungu: "목포시" }];
  assert.equal(verdict("광주", "광산구", oldGu), "ok");
  assert.equal(verdict("광주", "북구", oldGu), "no");
  assert.equal(verdict("전남", "목포시", oldGu), "no");
  assert.equal(verdict("광주", "광산구", oldAll), "ok");
  assert.equal(verdict("전남", "목포시", oldAll), "ok");
  assert.equal(verdict("전북", "전주시", oldAll), "no");
  assert.equal(verdict("전남", "목포시", oldMokpo), "ok");
  assert.equal(verdict("광주", "광산구", oldMokpo), "no");
  // 새로 저장되는 행과, 자식 행이 없어 bids.regions 만 있는 공고
  assert.equal(verdict("광주", "광산구", [{ sno: "1", raw: M, sido: "", sigungu: "" }]), "ok");
  assert.equal(judge({ ...bid, regions: `${M} 광산구` }, { sido: "광주", sigungu: "", licenses: [] }, {}).verdict, "ok");
  assert.equal(judge({ ...bid, regions: `${M} 광산구` }, { sido: "전남", sigungu: "", licenses: [] }, {}).verdict, "no");
  assert.equal(verdict("광주", "광산구", [{ sno: "1", raw: "경기도 광주시", sido: "경기", sigungu: "광주시" }]), "no");
});

test("sync: a notice open to the whole merged region (+ 전북) is not filed under one province in the history", async () => {
  _resetRowsPref();
  const env = makeEnv({ vars: { SITE_URL: "http://127.0.0.1:8790", G2B_SERVICE_KEY: "dummy" } });
  const mock = mockFetcher(), real = globalThis.fetch, want = {};
  const sets = [[M, "전북특별자치도"], [M], [`${M} 광산구`, `${M} 북구`], [`${M} 목포시`]], sido = ["", "", "광주", "전남"];
  // 지역 응답만 바꿔 끼운다: 공고마다 위의 네 꼴 가운데 하나
  globalThis.fetch = async (u, init) => {
    const res = await mock(u, init);
    if (!String(u.url || u).includes("PrtcptPsblRgn")) return res;
    const d = JSON.parse(await res.text()), body = d.response.body, src = [body.items?.item ?? body.items ?? []].flat();
    const nos = [...new Set(src.map((x) => x.bidNtceNo))].slice(0, 4);
    const items = nos.flatMap((no, i) => { want[no] = sido[i]; return sets[i].map((r, k) => ({ bidNtceNo: no, bidNtceOrd: "000", lmtSno: String(k + 1), prtcptPsblRgnNm: r })); });
    return new Response(JSON.stringify({ response: { ...d.response, body: { ...body, items, totalCount: items.length } } }), { headers: { "content-type": "application/json" } });
  };
  try { await sync(env, new Date()); } finally { globalThis.fetch = real; }
  assert.equal(Object.keys(want).length, 4, "four notices were rewritten");
  for (const [no, s] of Object.entries(want)) assert.equal(env.HIST.q("SELECT sido FROM notices WHERE no=?", no)[0].sido, s, no);
  assert.deepEqual(env.DB.q("SELECT DISTINCT raw, sido FROM bid_regions WHERE raw LIKE ? ORDER BY raw", M + "%").map((r) => [r.raw, r.sido]), [[M, ""], [`${M} 광산구`, "광주"], [`${M} 목포시`, "전남"], [`${M} 북구`, "광주"]]);
});

const BASE = "http://127.0.0.1:8790";
async function get(env, path) {
  const ctx = makeCtx();
  const res = await worker.fetch(new Request(BASE + path, { headers: { "user-agent": "Mozilla/5.0 unit" } }), env, ctx);
  await ctx.done();
  return res;
}

test("pages: search, landing pages (live and stored counts) and the detail links use the same rule; mail reaches 광주 companies", async () => {
  const env = makeEnv({ vars: { SITE_URL: BASE, EMAIL_MOCK: "1" } });
  const all = [["W", M], ["GU", `${M} 광산구`], ["MP", `${M} 목포시`], ["GJ", "광주광역시"], ["JN", "전라남도"], ["GG", "경기도 광주시"], ["NO", ""]];
  for (const [no, r] of all) addBid(env, no, r);
  const listed = async (path) => { const h = await (await get(env, path)).text(); return { h, nos: all.map(([no]) => no).filter((no) => h.includes(`/bid/${no}-000"`)) }; };
  const want = { 광주: ["W", "GU", "GJ", "NO"], 전남: ["W", "MP", "JN", "NO"], 경기: ["GG", "NO"], 대구: ["NO"] };
  for (const stored of [false, true]) {
    if (stored) await refreshCounts(env);
    for (const [r, nos] of Object.entries(want)) {
      const e = encodeURIComponent(r);
      assert.deepEqual((await listed(`/?region=${e}`)).nos, nos, `?region=${r} stored=${stored}`);
      const land = await listed(`/region/${e}`);
      assert.deepEqual(land.nos, nos, `/region/${r} stored=${stored}`);
      assert.ok(land.h.includes(`참가할 수 있는 진행 중 공고는 ${nos.length}건입니다`), `/region/${r} count stored=${stored}`);
    }
  }
  const link = (r) => `href="/region/${encodeURIComponent(r)}"`;
  let h = await (await get(env, "/bid/GU-000")).text();
  assert.ok(h.includes(`<a ${link("광주")}>${M} 광산구</a>`));
  h = await (await get(env, "/bid/MP-000")).text();
  assert.ok(h.includes(`<a ${link("전남")}>${M} 목포시</a>`));
  h = await (await get(env, "/bid/W-000")).text();
  assert.ok(h.includes(`${M} (<a ${link("광주")}>광주</a> · <a ${link("전남")}>전남</a>)`), "whole region links to both lists");

  for (const [id, region] of [["g", "광주"], ["j", "전남"]]) env.DB.q("INSERT INTO subs (id,email,keywords,region,confirmed,paid_until,created_at) VALUES (?,?,'공고',?,1,'2099-01-01T00:00:00.000Z',?)", id, `${id}@example.com`, region, days(-2).toISOString());
  assert.equal(await sendDigests(env, BASE), 2);
  const mail = (id) => env.DB.q("SELECT html FROM outbox WHERE to_email=?", `${id}@example.com`)[0].html;
  assert.deepEqual(all.map(([no]) => no).filter((no) => mail("g").includes(`/bid/${no}-000?`)), want.광주);
  assert.deepEqual(all.map(([no]) => no).filter((no) => mail("j").includes(`/bid/${no}-000?`)), want.전남);
  assert.deepEqual(env.DB.q("SELECT msg FROM logs WHERE level='error'"), []);
});
