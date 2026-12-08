// [WS4] 계약 만료·재입찰 예상 (src/features/expiry.js rebidInfo, corpName) + 통계·업체 요약·구역 도우미
import { test } from "node:test";
import assert from "node:assert/strict";
import { rebidInfo, corpName, DISCLAIMER } from "../../src/features/expiry.js";
import { summarize, sinceYm } from "../../src/features/stats.js";
import { summarizeWins } from "../../src/features/competitors.js";
import { sectionsOf, matcher, DEFAULT_SECTIONS } from "../../src/features/digest-sections.js";
import { magicOk, previewHtml } from "../../src/features/proposals.js";
import { profileFromForm } from "../../src/features/me.js";
import { mdToHtml, maskBizno } from "../../src/feature-pages.js";

const T = "2026-12-08";

test("rebidInfo: days to the expected re-bid date and labels", () => {
  const a = rebidInfo({ rebid_dt: "2026-12-28", end_dt: "2027-02-11", conf: "high" }, T);
  assert.equal(a.rebidIn, 20); assert.equal(a.endIn, 65); assert.equal(a.label, "20일 뒤 공고 예상"); assert.equal(a.soon, true); assert.equal(a.confLabel, "계약서의 기간");
  assert.equal(rebidInfo({ rebid_dt: T, end_dt: "2027-01-22" }, T).label, "오늘 무렵 공고 예상");
  assert.equal(rebidInfo({ rebid_dt: "2026-12-01", end_dt: "2027-01-15" }, T).label, "재입찰 공고 시기");
  assert.equal(rebidInfo({ rebid_dt: "2026-10-01", end_dt: "2026-11-15" }, T).label, "계약 끝남");
  const far = rebidInfo({ rebid_dt: "2027-03-01", end_dt: "2027-04-15", conf: "low" }, T);
  assert.equal(far.soon, false); assert.equal(far.confLabel, "계약일로부터 1년으로 가정");
});

test("rebidInfo: bad or missing dates", () => {
  const r = rebidInfo({ rebid_dt: "", end_dt: "2027-13-99x", conf: "zzz" }, T);
  assert.equal(r.rebidIn, null); assert.equal(r.endIn, null); assert.equal(r.label, "예상일 모름"); assert.equal(r.conf, ""); assert.equal(r.soon, false);
  assert.ok(DISCLAIMER.includes("추정"));
});

test("corpName hides opted-out contractors", () => {
  assert.equal(corpName({ corp_bizno: "1234567890", corp_nm: "가나상사", corp_n: 1 }, new Set()), "가나상사");
  assert.equal(corpName({ corp_bizno: "1234567890", corp_nm: "가나상사", corp_n: 3 }, new Set(["1234567890"])), "(업체 요청으로 비공개) 외 2곳");
});

test("stats summarize: award-weighted rate, per-kind filter", () => {
  const rows = [
    { ym: "2026-11", kind: "용역", notices: 10, awards: 8, nobids: 2, avg_rate: 88, p50: 87.5, avg_prtcpt: 5, sum_amt: 100 },
    { ym: "2026-11", kind: "물품", notices: 4, awards: 2, nobids: 0, avg_rate: 98, p50: 98, avg_prtcpt: 2, sum_amt: 10 },
    { ym: "2026-10", kind: "용역", notices: 6, awards: 0, nobids: 6, avg_rate: null, sum_amt: 0 },
  ];
  const s = summarize(rows);
  assert.equal(s.months[0].ym, "2026-11");
  assert.equal(s.months[0].rate, 90);
  assert.equal(s.total.awards, 10); assert.equal(s.total.nobids, 8);
  assert.equal(Math.round(s.total.nobidRate), 44);
  assert.equal(summarize(rows, "물품").total.rate, 98);
  assert.equal(sinceYm(12, new Date("2026-12-08T00:00:00Z")), "2026-01");
});

test("summarizeWins groups by year, category and agency", () => {
  const w = summarizeWins([
    { openg_dt: "2026-05-01", amt: 100, category: "청소", org: "A시", rate: 88 },
    { openg_dt: "2026-07-01", amt: 50, category: "청소", org: "B군", rate: 90 },
    { openg_dt: "2025-03-01", amt: 10, category: "경비", org: "A시", rate: null },
  ]);
  assert.deepEqual(w.years.map(([y, v]) => [y, v.n]), [["2026", 2], ["2025", 1]]);
  assert.deepEqual(w.cats[0], ["청소", 2]); assert.deepEqual(w.orgs[0], ["A시", 2]);
  assert.equal(w.rate, 89); assert.equal(w.amt, 160);
});

test("digest sections: default turns all on; custom list keeps bids", () => {
  assert.equal(sectionsOf({ sections: DEFAULT_SECTIONS }).has("company"), true);
  const s = sectionsOf({ sections: "prespec" });
  assert.deepEqual([...s].sort(), ["bids", "prespec"]);
  const hit = matcher("청사 청소, 방역", ["CCTV"]);
  assert.equal(hit("영등포구청 청사 청소 용역"), true);
  assert.equal(hit("청소차 구매"), false);
  assert.equal(hit("cctv 설치"), true);
  assert.equal(matcher("", [])("아무거나"), false);
});

test("upload magic numbers", () => {
  const b = (...x) => Uint8Array.from([...x, 0, 0, 0, 0]);
  assert.ok(magicOk("pdf", b(0x25, 0x50, 0x44, 0x46)));
  assert.ok(magicOk("hwp", b(0xd0, 0xcf, 0x11, 0xe0)));
  assert.ok(magicOk("docx", b(0x50, 0x4b, 0x03, 0x04)) && magicOk("hwpx", b(0x50, 0x4b, 0x03, 0x04)));
  assert.ok(!magicOk("pdf", b(0x50, 0x4b, 0x03, 0x04)));
  assert.ok(!magicOk("exe", b(0x4d, 0x5a, 0, 0)));
});

test("preview and markdown rendering escape everything", () => {
  const x = '<img src=x onerror=alert(1)>';
  const h = previewHtml({ summary_md: `# 제목 ${x}\n\n**굵게** ${x}\n\n| a | b |\n|---|---|\n| ${x} | 2 |`, chapters: [{ no: 1, title: x, sections: [x] }], confirm_list: [x, { item: x, why: x }] });
  assert.ok(!h.includes("<img"), "no raw tag");
  assert.ok(h.includes("&lt;img"));
  const m = mdToHtml("<script>alert(1)</script>\n[링크](javascript:alert(1))\n[확인 필요: 실적]");
  assert.ok(!m.html.includes("<script") && !m.html.includes("<a "));
  assert.ok(m.html.includes('class="need"'));
  assert.equal(maskBizno("123-45-67890"), "123-45-*****");
});

test("profile form: validation and PII rejection", () => {
  const f = (o) => { const d = new FormData(); for (const [k, v] of Object.entries(o)) for (const x of [].concat(v)) d.append(k, x); return d; };
  const ok = profileFromForm(f({ bizno: "123-45-67890", corp_nm: "가나", sido: "서울", licenses: "건물위생관리업 (1162)\n소프트웨어사업자", rec_title: ["청사 청소", ""], rec_org: ["A시", ""], rec_amount: ["120,000,000", ""], rec_year: ["2025", ""], rec_role: ["주관", ""], rec_summary: ["연 1회", ""], st_role: ["PM"], st_grade: ["고급"], st_cert: [""], st_years: ["12"] }));
  assert.equal(ok.err, undefined);
  assert.equal(ok.bizno, "1234567890");
  assert.deepEqual(ok.licenses[0], { name: "건물위생관리업", code: "1162" });
  assert.equal(ok.records.length, 1); assert.equal(ok.records[0].amount, 120000000);
  assert.equal(ok.staff[0].years, 12);
  assert.equal(profileFromForm(f({ bizno: "123" })).err, "bizno");
  assert.equal(profileFromForm(f({ sido: "화성" })).err, "sido");
  assert.equal(profileFromForm(f({ intro: "담당 010-1234-5678" })).err, "pii");
  assert.equal(profileFromForm(f({ intro: "x".repeat(4001) })).err, "intro_long");
});
