// 키워드 규칙(src/collect/keyword.js): "청소"는 "청소년"에 걸리지 않는다. 검색·고정 주소·세어 둔 건수·메일·바로 알림·제외 키워드가 모두 같은 답을 내는지
import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "../../src/index.js";
import { makeEnv, makeCtx, read } from "./db.mjs";
import { KW_EXCEPT, kwExcept, kwHas, kwCol } from "../../src/collect/keyword.js";
import { matches } from "../../src/alerts.js";
import { mayMatch, hayOf } from "../../src/push-send.js";
import { refreshCounts } from "../../src/counts.js";
import { kwHint, SEED_KEYWORDS } from "../../src/pages.js";
import { invalidateHas } from "../../src/has.js";

const O = "http://127.0.0.1:8790";
// [번호, 공고명, 분류, 수요기관, "청소"에 맞는지]
const BIDS = [
  ["K1", "본관 청소 용역", "건물위생", "가나구청", true],
  ["K2", "청소년수련관 프로그램 운영", "행사", "가나구청", false],
  ["K3", "청소년센터 청소 용역", "건물위생", "가나구청", true],
  ["K4", "수련시설 위탁 운영", "교육", "한국청소년진흥원", false],
  ["K5", "창호 보수", "청소", "한국청소년진흥원", true],
  ["K6", "청소년청소봉사단 지원", "행사", "가나구청", true],
  ["K7", "청사 대청소", "", "가나구청", true],
  ["K8", "도로 포장", "토목", "가나구청", false],
  ["K9", "청사 청소년 상담실 설치", "", "가나구청", false],
];
const bidOf = ([no, name, category, dminstt]) => ({ id: `${no}-000`, no, ord: "000", kind: "용역", name, category, dminstt, org: "조달청", ntce_kind: "등록공고", presmpt: 5e7, ntce_dt: "2026-12-20 09:00:00", clse_dt: "2099-01-01 18:00:00", regions: "", award_method: "", src: "g2b", first_seen: "2026-12-20 09:00:00", updated_at: "t" });
const seed = () => {
  invalidateHas();
  const env = makeEnv({ vars: { SITE_URL: O } });
  for (const r of BIDS) { const b = bidOf(r), k = Object.keys(b); env.DB.q(`INSERT INTO bids (${k.join(",")}) VALUES (${k.map(() => "?").join(",")})`, ...Object.values(b)); }
  return env;
};
const nos = (l) => l.map((x) => x.split("-")[0]).sort();
const want = BIDS.filter((r) => r[4]).map((r) => r[0]);
const page = async (env, path) => {
  const ctx = makeCtx(), res = await worker.fetch(new Request(O + path, { headers: { "user-agent": "Mozilla/5.0 unit" } }), env, ctx), h = await res.text();
  await ctx.done();
  assert.equal(res.status, 200, path);
  return { h, ids: nos([...new Set([...h.matchAll(/href="\/bid\/(K\d-000)/g)].map((m) => m[1]))]) };
};

test("the rule: only the listed longer word is stepped over, and only for that keyword", () => {
  assert.deepEqual(KW_EXCEPT, { "청소": ["청소년"] });
  for (const [t, w, r] of [["청소년센터 청소 용역", "청소", true], ["청소년센터 운영", "청소", false], ["청소년청소", "청소", true], ["청소년센터 운영", "청소년", true], ["청소년센터 운영", "청소년센터", true], ["청사 청소년 상담", "청사 청소", false], ["청사 청소 용역", "청사 청소", true], ["본관청소용역", "청소용역", true], ["경비", "청소", false], ["constructor", "constructor", true]]) assert.equal(kwHas(t, w), r, `${t} / ${w}`);
  assert.deepEqual([kwExcept("청소"), kwExcept("청소년"), kwExcept("toString"), kwExcept(null)], [["청소년"], [], [], []]);
  assert.equal(kwCol("name", "경비"), "name", "other keywords keep the plain column");
  assert.ok(!kwCol("name", "청소").includes("?"), "no extra bindings");
});

test("JS and SQL give the same answer for every notice, column and keyword", () => {
  const env = seed();
  for (const w of ["청소", "청소년", "청사", "청사 청소", "운영", "대청소", "청"]) for (const c of ["name", "category", "dminstt"]) {
    const sql = nos(env.DB.q(`SELECT id FROM bids WHERE ${kwCol(c, w)} LIKE ?`, `%${w}%`).map((r) => r.id));
    assert.deepEqual(sql, nos(BIDS.map(bidOf).filter((b) => kwHas(b[c].toLowerCase(), w)).map((b) => b.id)), `${w} / ${c}`);
  }
});

test("search, /k/, stored counts, mail and push agree", async () => {
  const env = seed(), sub = { keywords: "청소", kinds: "용역" }, all = BIDS.map(bidOf);
  assert.deepEqual(nos(all.filter((b) => matches(sub, b)).map((b) => b.id)), want, "mail");
  assert.deepEqual(nos(all.filter((b) => mayMatch(sub)(hayOf(b))).map((b) => b.id)), want, "push pre-check");
  const q = encodeURIComponent("청소");
  assert.deepEqual((await page(env, `/?q=${q}`)).ids, want, "search");
  assert.deepEqual((await page(env, `/k/${q}`)).ids, want, "fixed address");
  assert.ok(SEED_KEYWORDS.includes("청소"));
  await refreshCounts(env, new Date());
  assert.equal(JSON.parse(env.DB.q("SELECT v FROM meta WHERE k='counts'")[0].v).n["q:청소"][0], want.length, "stored count");
  const { h, ids } = await page(env, `/k/${q}`);
  assert.deepEqual(ids, want); assert.ok(h.includes('id="kw-hint"'), "the page says what was left out");
  // 여러 낱말: 낱말마다 본다. "청소년"을 직접 찾으면 그대로 나온다
  for (const [k, l] of [["청사 청소", ["K7"]], ["청소년", ["K2", "K3", "K4", "K5", "K6", "K9"]], ["청소년 청소", ["K3", "K5", "K6"]]]) {
    assert.deepEqual((await page(env, `/?q=${encodeURIComponent(k)}`)).ids, l, `search ${k}`);
    const s = { keywords: k, kinds: "용역" };
    assert.deepEqual(nos(all.filter((b) => matches(s, b)).map((b) => b.id)), l, `mail ${k}`);
    for (const b of all) assert.ok(!matches(s, b) || mayMatch(s)(hayOf(b)), "the push pre-check never drops a real match");
  }
});

test("exclusion keywords use the same rule: excluding 청소 keeps youth notices", () => {
  const all = BIDS.map(bidOf), kept = (excludes) => nos(all.filter((b) => matches({ keywords: "", excludes, kinds: "용역" }, b)).map((b) => b.id));
  assert.deepEqual(kept("청소"), ["K2", "K4", "K8", "K9"]);
  assert.deepEqual(kept("청소년"), ["K1", "K7", "K8"]);
});

test("the hint is shown only for such keywords, and nothing matches keywords in another way", () => {
  assert.ok(kwHint("청사 청소").includes("청소년")); assert.equal(kwHint("청소년"), ""); assert.equal(kwHint("경비"), ""); assert.equal(kwHint(""), "");
  for (const f of ["src/alerts.js", "src/push-send.js", "src/features/digest-sections.js", "src/features/expiry.js", "src/features/me.js"]) assert.ok(read(f).includes("kwHas("), f);
  for (const f of ["src/index.js", "src/counts.js", "src/collect/cron.js"]) assert.ok(read(f).includes("kwCol("), f);
});
