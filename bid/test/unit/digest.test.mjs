// [WS4] 아침 메일 구역: 재입찰 예상 창, 관심 업체 낙찰(알게 된 때 기준), 대량 사전규격·발주계획, 저장한 구역 목록
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeEnv } from "./db.mjs";
import { prepare, sectionsFor, sectionsOf, DEFAULT_SECTIONS, SAVED_MARK } from "../../src/features/digest-sections.js";
import { upsertSql } from "../../src/collect/tables.js";

const kst = (d) => new Date(d.getTime() + 9 * 3600e3).toISOString().slice(0, 19).replace("T", " ");
const day = (d, n) => new Date(d.getTime() + n * 864e5).toISOString().slice(0, 10);

test("expiry: regular recipient sees contracts entering the 30-day window even with >200 near ones", async () => {
  const env = makeEnv();
  const now = new Date("2026-12-08T00:00:00Z");
  const today = kst(now).slice(0, 10);
  const t = now.toISOString();
  for (let i = 0; i < 300; i++) env.HIST.q("INSERT INTO contracts (id,kind,name,org,rebid_dt,end_dt,updated_at) VALUES (?, '용역', ?, '구청', ?, ?, ?)", `c${i}`, `청사 청소 용역 ${i}`, day(now, 1 + (i % 20)), day(now, 60), t);
  env.HIST.q("INSERT INTO contracts (id,kind,name,org,rebid_dt,end_dt,updated_at) VALUES ('new1','용역','시청 청소 용역 새 창','시청',?,?,?)", day(now, 30), day(now, 75), t);
  const sub = { id: "s", user_id: 1, keywords: "청소", last_sent: new Date(now.getTime() - 864e5).toISOString() };
  const first = { id: "f", user_id: 2, keywords: "청소", last_sent: null };
  const ctx = await prepare(env, [sub, first], now);
  const sx = sectionsFor(ctx, sub, "https://x").find((s) => s.key === "expiry");
  assert.ok(sx, "expiry section present");
  assert.equal(sx.count, 1);
  assert.ok(sx.html.includes("새 창"));
  const fx = sectionsFor(ctx, first, "https://x").find((s) => s.key === "expiry");
  assert.ok(fx && fx.count > 100 && ctx.contracts.every((c) => c.rebid_dt >= today), "first digest still gets the near ones");
});

test("company wins: chosen by when we learned the award (updated_at), not the opening date", async () => {
  const env = makeEnv();
  const now = new Date("2026-12-08T00:00:00Z");
  const last = new Date(now.getTime() - 864e5).toISOString();
  env.DB.q("INSERT INTO watches (user_id, type, value, created_at) VALUES (1, 'company', '1234567890', ?)", last);
  const ins = (id, opened, upd) => env.HIST.q("INSERT INTO awards (id,no,ord,kind,name,org,openg_dt,winner_bizno,winner_nm,amt,rate,status,updated_at) VALUES (?, ?, '000', '용역', ?, '구청', ?, '1234567890', '경쟁사', 100, 88.1, 'awarded', ?)", id, id, `낙찰 ${id}`, opened, upd);
  ins("late", "2026-11-28 10:00:00", new Date(now.getTime() - 3600e3).toISOString());   // 열흘 전 개찰, 어제 밤 등록
  ins("old", "2026-12-07 10:00:00", new Date(now.getTime() - 2 * 864e5).toISOString()); // 지난 메일 전에 이미 알림
  const sub = { id: "s", user_id: 1, keywords: "청소", last_sent: last };
  const ctx = await prepare(env, [sub], now);
  const c = sectionsFor(ctx, sub, "https://x").find((s) => s.key === "company");
  assert.ok(c && c.count === 1 && c.html.includes("낙찰 late") && c.html.includes("2026-11-28"), c?.html);
});

test("awards.updated_at only moves when a winner appears or status advances", () => {
  const sql = upsertSql("awards", ["id", "no", "ord", "kind", "status", "winner_bizno", "updated_at"]);
  const env = makeEnv();
  const run = (st, w, at) => env.HIST.sync.prepare(sql).run("a1", "N", "000", "용역", st, w, at);
  run("opened", "", "2026-12-01T00:00:00Z");
  run("opened", "", "2026-12-02T00:00:00Z");
  assert.equal(env.HIST.q("SELECT updated_at FROM awards")[0].updated_at, "2026-12-01T00:00:00Z", "same data again: unchanged");
  run("awarded", "1234567890", "2026-12-03T00:00:00Z");
  assert.equal(env.HIST.q("SELECT updated_at FROM awards")[0].updated_at, "2026-12-03T00:00:00Z", "winner appears: moves");
  run("awarded", "1234567890", "2026-12-04T00:00:00Z");
  assert.equal(env.HIST.q("SELECT updated_at FROM awards")[0].updated_at, "2026-12-03T00:00:00Z");
});

test("prespec/plan: a busy run with one first_seen does not drop matches beyond 200 rows", async () => {
  const env = makeEnv();
  const now = new Date("2026-12-08T00:00:00Z");
  const fs = kst(new Date(now.getTime() - 3600e3));
  for (let i = 0; i < 900; i++) env.DB.q("INSERT INTO orderplans (id,kind,name,org,first_seen,updated_at) VALUES (?, '용역', ?, '기관', ?, ?)", `p${i}`, i % 100 === 7 ? `청사 청소 ${i}` : `도로 보수 ${i}`, fs, fs);
  const sub = { id: "s", user_id: 1, keywords: "청소", last_sent: new Date(now.getTime() - 864e5).toISOString() };
  const ctx = await prepare(env, [sub], now);
  const p = sectionsFor(ctx, sub, "https://x").find((s) => s.key === "plan");
  assert.equal(p?.count, 9);
});

test("sections: a saved list equal to the column default is not read as 'all on'", () => {
  assert.equal(sectionsOf({ sections: DEFAULT_SECTIONS }).has("company"), true, "never saved: all on");
  const saved = sectionsOf({ sections: `${DEFAULT_SECTIONS},${SAVED_MARK}` });
  assert.equal(saved.has("company"), false);
  assert.equal(saved.has("support"), false);
  assert.equal(saved.has("expiry"), true);
});

// ---------------------------------------------------------------- [출시 2] 낙찰방법 조건, 로그인 없는 참가자격 판별
import { sendDigests, ELIG_NOTE, SAVED_NOTE } from "../../src/alerts.js";
import { packChange } from "../../src/collect/diff.js";
import { eligFilter, lightCtx, hasSubProfile } from "../../src/features/digest-sections.js";

function seedLaunch2(env, now) {
  const fs = kst(new Date(now.getTime() - 3600e3)), clse = kst(new Date(now.getTime() + 6 * 864e5));
  const ins = (no, name, method, regions, rate = null, qual = null) => env.DB.q("INSERT INTO bids (id,no,ord,kind,name,org,dminstt,ntce_kind,award_method,lwlt_rate,presmpt,ntce_dt,clse_dt,regions,first_seen,updated_at,qual) VALUES (?,?,'000','용역',?,'기관','구청','등록공고',?,?,30000000,?,?,?,?,?,?)", `${no}-000`, no, name, method, rate, fs, clse, regions, fs, fs, qual);
  ins("A", "청소 가 수원", "소액수의견적-2인 이상 견적 제출", "경기도 수원시", 88);
  ins("B", "청소 나 성남", "소액수의견적-2인 이상 견적 제출", "경기도 성남시", 88);
  ins("C", "청소 다 협상", "협상에의한계약", "");
  ins("D", "청소 라 면허", "적격심사제-추정가격 2억원 미만인 용역", "", 87.745, JSON.stringify({ arslt: 1 }));
  env.DB.q("INSERT INTO bid_regions (bid_id,sno,raw,sido,sigungu) VALUES ('A-000','1','경기도 수원시','경기','수원시'),('B-000','1','경기도 성남시','경기','성남시')");
  env.DB.q("INSERT INTO bid_licenses (bid_id,grp,sno,name) VALUES ('D-000','1','1','소독업')");
}
const addSub = (env, id, email, extra = {}) => {
  const o = { id, email, keywords: "청소", region: "경기", confirmed: 1, paid_until: "2099-01-01T00:00:00.000Z", created_at: "2026-12-01T00:00:00.000Z", ...extra };
  const k = Object.keys(o);
  env.DB.q(`INSERT INTO subs (${k.join(",")}) VALUES (${k.map(() => "?").join(",")})`, ...k.map((x) => o[x]));
};
const mailTo = (env, to) => env.DB.q("SELECT subject, html FROM outbox WHERE to_email=? ORDER BY id DESC", to)[0];

test("digest without login: verdict + reason per row from the sub's own sigungu/licences; elig=1 drops 'no'; methods filter", async () => {
  const env = makeEnv({ vars: { EMAIL_MOCK: "1" } });
  const now = new Date();
  seedLaunch2(env, now);
  addSub(env, "plain", "plain@example.com");
  addSub(env, "judge", "judge@example.com", { sigungu: "수원시", lic: "건물위생관리업", lic_complete: 1 });
  addSub(env, "strict", "strict@example.com", { sigungu: "수원시", lic: "건물위생관리업", lic_complete: 1, elig: 1 });
  addSub(env, "loose", "loose@example.com", { lic: "건물위생관리업", elig: 1 });
  addSub(env, "quote", "quote@example.com", { methods: "quote" });
  addSub(env, "nonego", "nonego@example.com", { methods: "quote,sidam,qual,low,etc" });
  assert.equal(await sendDigests(env, "https://x", now), 6);

  // 조건을 적지 않은 구독: 예전 그대로 (판별 없음), 낙찰방법 줄은 붙는다
  const plain = mailTo(env, "plain@example.com").html;
  for (const n of ["가 수원", "나 성남", "다 협상", "라 면허"]) assert.ok(plain.includes(n), n);
  assert.ok(!plain.includes("참가자격:") && !plain.includes(ELIG_NOTE));
  assert.ok(plain.includes("낙찰방법 소액수의 견적 · 공고에 적힌 낙찰하한율 88%") && plain.includes("낙찰방법 협상계약") && plain.includes("낙찰하한율 87.745%"));

  // 시·군·구와 면허를 적은 구독: 줄마다 결론과 이유, 아래에 고정 안내
  const j = mailTo(env, "judge@example.com").html;
  assert.ok(j.includes("참가자격: 참가 가능해 보임 — 참가 지역 경기도 수원시에 해당합니다"), j);
  assert.ok(j.includes("참가자격: 참가 어려움 — 참가 지역(경기도 성남시) 밖입니다"));
  assert.ok(j.includes("참가자격: 참가 어려움 — 필요한 면허: 소독업"));
  assert.ok(j.includes("나 성남") && j.includes("라 면허"), "without elig nothing is removed");
  assert.ok(j.includes(ELIG_NOTE) && j.includes("공고문 원문을 꼭 확인하세요"));
  assert.ok(j.includes("시·군·구 수원시 · 면허 1개"));
  assert.ok(!/예측|추천|낙찰 확률/.test(j));

  // elig=1: '참가 어려움'만 뺀다
  const s = mailTo(env, "strict@example.com").html;
  assert.ok(s.includes("가 수원") && s.includes("다 협상") && !s.includes("나 성남") && !s.includes("라 면허"));
  assert.ok(s.includes("이 메일에 넣지 않습니다"));
  assert.equal(env.DB.q("SELECT sent_bids FROM subs WHERE id='strict'")[0].sent_bids, 2);

  // 면허를 '전부 적었다'고 하지 않았으면 면허가 달라도 빼지 않고 '확인 필요'
  const l = mailTo(env, "loose@example.com").html;
  assert.ok(l.includes("라 면허") && l.includes("참가자격: 확인 필요 — 필요한 면허: 소독업"));
  assert.ok(l.includes("나 성남"), "no sigungu given: the 경기 notice stays");
  assert.ok(l.includes("시군구를 입력하면 판별합니다"));

  // 낙찰방법 조건
  const q = mailTo(env, "quote@example.com").html;
  assert.ok(q.includes("가 수원") && q.includes("나 성남") && !q.includes("다 협상") && !q.includes("라 면허"));
  assert.ok(q.includes("내 조건: 청소 · 소재지 경기 · 낙찰방법 소액수의 견적"));
  const n = mailTo(env, "nonego@example.com").html;
  assert.ok(n.includes("라 면허") && !n.includes("다 협상"));
  assert.deepEqual(env.DB.q("SELECT msg FROM logs WHERE level='error'"), []);
});

test("eligFilter: light context, feature switch off -> pass-through, escaped reason in the mail", async () => {
  const env = makeEnv({ vars: { EMAIL_MOCK: "1" } });
  const now = new Date();
  seedLaunch2(env, now);
  env.DB.q("UPDATE bid_licenses SET name='<b>소독업</b>' WHERE bid_id='D-000'");
  const bids = env.DB.q("SELECT * FROM bids ORDER BY id");
  const sub = { id: "s", region: "경기", sigungu: "성남시", lic: "조경식재공사업", lic_complete: 1, elig: 1 };
  assert.equal(hasSubProfile(sub), true);
  assert.equal(hasSubProfile({ region: "경기" }), false);
  const ctx = await lightCtx(env, now);
  const ef = await eligFilter(ctx, sub, bids);
  assert.deepEqual(bids.map((b) => [b.no, ef.verdict(b), ef.keep(b)]), [["A", "no", false], ["B", "ok", true], ["C", "ok", true], ["D", "no", false]]);
  assert.equal(ef.why(bids[3]), "필요한 면허: <b>소독업</b>");
  // 조건이 없는 구독은 판별하지 않는다
  const none = await eligFilter(ctx, { id: "n", region: "경기" }, bids);
  assert.ok(bids.every((b) => none.keep(b) && none.verdict(b) === "" && none.why(b) === ""));
  // 메일에서는 이스케이프된다
  addSub(env, "esc", "esc@example.com", { lic: "조경식재공사업", lic_complete: 1 });
  await sendDigests(env, "https://x", now);
  const h = mailTo(env, "esc@example.com").html;
  assert.ok(h.includes("필요한 면허: &lt;b&gt;소독업&lt;/b&gt;") && !h.includes("<b>소독업</b>"));
  // 기능 스위치를 끄면 판별하지 않는다
  env.DB.q("INSERT INTO settings (k, v, updated_at) VALUES ('feat_eligibility', '0', 't')");
  const off = await eligFilter(await lightCtx(env, now), sub, bids);
  assert.ok(bids.every((b) => off.keep(b) && off.verdict(b) === ""));
});

// ---------------------------------------------------------------- [출시 5] 서류함 다시 알림 (마감 3일 전·1일 전), 정정·취소, '서류함에 담기' 링크
test("서류함 reminders: D-3 and D-1 once each at the top of the mail; done/drop skipped; saved bid cancelled or corrected is reported", async () => {
  const env = makeEnv({ vars: { EMAIL_MOCK: "1" } });
  const SID = "a".repeat(32);
  const t0 = new Date("2026-12-18T22:00:00Z"); // 12-19 07:00 KST
  const at = (n) => new Date(t0.getTime() + n * 864e5);
  const old = kst(at(-10));
  const ins = (no, name, clse, ord = "000", seen = old, kind = "등록공고") => env.DB.q("INSERT INTO bids (id,no,ord,kind,name,org,dminstt,ntce_kind,presmpt,ntce_dt,clse_dt,openg_dt,regions,first_seen,updated_at,qual) VALUES (?,?,?,'용역',?,'기관','구청',?,30000000,?,?,?,'',?,'t',?)",
    `${no}-${ord}`, no, ord, name, kind, seen, clse, clse, seen, JSON.stringify({ qlfctDt: "2026-12-10 18:00:00" }));
  // 조건(청소)과 무관한 공고들: 서류함에 담았기 때문에만 메일에 나온다
  ins("S1", "도로 보수 <b>공사</b> 감리", "2026-12-22 18:00:00");   // D-3
  ins("S2", "전산 장비 유지관리", "2026-12-22 15:00:00");           // 투찰 완료 → 알리지 않음
  ins("S3", "조경 관리 용역", "2026-12-22 15:00:00");               // 포기 → 알리지 않음
  ins("S4", "먼 훗날 공고", "2027-01-20 15:00:00");                 // 아직 멀다
  ins("N1", "청사 청소 용역", "2026-12-30 18:00:00", "000", kst(at(-0.1))); // 조건에 맞는 새 공고
  addSub(env, SID, "saved@example.com", { last_sent: at(-1).toISOString() });
  addSub(env, "nosave", "nosave@example.com", { last_sent: at(-1).toISOString() });
  const save = (no, status = "review") => env.DB.q("INSERT INTO saved_bids (sub_id,bid_no,status,created_at) VALUES (?,?,?,?)", SID, no, status, at(-5).toISOString());
  save("S1"); save("S2", "done"); save("S3", "drop"); save("S4");
  const remind = (no) => env.DB.q("SELECT remind FROM saved_bids WHERE sub_id=? AND bid_no=?", SID, no)[0].remind;
  const last = () => env.DB.q("SELECT subject, html FROM outbox WHERE to_email='saved@example.com' ORDER BY id DESC")[0];
  const count = () => env.DB.q("SELECT COUNT(*) AS n FROM outbox WHERE to_email='saved@example.com'")[0].n;

  // 12-19: D-3
  assert.equal(await sendDigests(env, "https://x", t0), 2);
  let m = last();
  assert.ok(m.html.includes("내 서류함 일정 1건") && m.html.includes("투찰 마감 3일 전 (D-3, 12-22 18:00)") && m.html.includes(SAVED_NOTE));
  assert.ok(m.html.indexOf("내 서류함 일정") < m.html.indexOf("오늘의 맞춤 입찰공고"), "the 서류함 box is at the top");
  assert.ok(m.html.includes("도로 보수 &lt;b&gt;공사&lt;/b&gt; 감리") && !m.html.includes("<b>공사</b>"));
  assert.ok(!m.html.includes("전산 장비") && !m.html.includes("조경 관리") && !m.html.includes("먼 훗날"));
  assert.ok(m.subject.includes("서류함 일정 1건"), m.subject);
  assert.ok(m.html.includes(`https://x/manage/${SID}/saved`));
  // 아직 담지 않은 공고에는 '서류함에 담기' 링크 (확인 화면 주소), 담긴 공고에는 없다
  assert.ok(m.html.includes(`href="https://x/save/${SID}/N1"`) && !m.html.includes(`/save/${SID}/S1"`));
  assert.ok(!/예측|추천|낙찰 확률/.test(m.html));
  assert.equal(remind("S1"), 1);
  assert.deepEqual([remind("S2"), remind("S3"), remind("S4")], [0, 0, 0]);
  // 서류함이 없는 구독의 메일에는 구역이 없다
  assert.ok(!mailTo(env, "nosave@example.com").html.includes("내 서류함 일정"));

  // 같은 날 다시 돌려도, 다음 날(D-2)에도 같은 알림은 다시 가지 않는다
  const n1 = count();
  await sendDigests(env, "https://x", new Date(t0.getTime() + 60e3));
  await sendDigests(env, "https://x", at(1));
  assert.equal(count(), n1, "no second D-3 mail");

  // 12-21: D-1. 다른 소식이 없는 날이라 서류함 일정이 제목이 된다
  await sendDigests(env, "https://x", at(2));
  m = last();
  assert.equal(count(), n1 + 1);
  assert.ok(m.subject.startsWith("[입찰알리미] 서류함 일정 · 도로 보수"), m.subject);
  assert.ok(m.html.includes("내일 18:00 투찰 마감 (D-1)"));
  assert.equal(remind("S1"), 3);
  await sendDigests(env, "https://x", new Date(at(2).getTime() + 60e3));
  await sendDigests(env, "https://x", at(3));
  assert.equal(count(), n1 + 1, "D-1 only once; nothing on the closing day after that");

  // 담아 둔 공고가 정정되어 마감이 늦춰지면(새 차수) 정정을 알리고, 알림 표시는 새 마감 기준으로 다시 따진다
  const t4 = at(3.5);
  ins("S1", "도로 보수 공사 감리", "2026-12-25 18:00:00", "001", kst(new Date(t4.getTime() - 3600e3)), "변경공고");
  env.DB.q("INSERT INTO bid_events (bid_id, type, at, ref, detail) VALUES ('S1-001', 'change', ?, 'S1-000', ?)", new Date(t4.getTime() - 3600e3).toISOString(),
    packChange([{ k: "clse_dt", before: "2026-12-22 18:00:00", after: "2026-12-25 18:00:00" }], { from: "S1-000" }));
  // 담아 둔 공고가 취소되면 조건에 맞지 않아도 알린다
  ins("S4", "먼 훗날 공고", "2027-01-20 15:00:00", "001", kst(new Date(t4.getTime() - 3600e3)), "취소공고");
  env.DB.q("INSERT INTO bid_events (bid_id, type, at) VALUES ('S4-001', 'cancel', ?)", new Date(t4.getTime() - 3600e3).toISOString());
  await sendDigests(env, "https://x", t4);
  m = last();
  assert.equal(count(), n1 + 2);
  assert.ok(m.html.includes("내 서류함 일정 1건") && m.html.includes("투찰 마감 3일 전 (D-3, 12-25 18:00)"), "reminder restarts for the new deadline");
  assert.match(m.html, /정정: [^<]*12-25 18:00/, "the correction is shown on the saved row");
  assert.ok(m.html.includes("취소된 공고 1건") && m.html.includes("먼 훗날 공고") && m.html.includes("서류함에 담아 둔 공고는 조건과 상관없이 알립니다"));
  assert.equal(remind("S1"), 1);
  const n2 = count();
  await sendDigests(env, "https://x", new Date(t4.getTime() + 60e3));
  assert.equal(count(), n2, "correction and cancellation are reported once");
});

// ---------------------------------------------------------------- [출시 5] 검토에서 나온 서류함 알림 보완
test("서류함: a registered 등록마감 far before 투찰 마감 is reminded the day before (the row is loaded even though the close is 6 days away)", async () => {
  const env = makeEnv({ vars: { EMAIL_MOCK: "1" } });
  const SID = "b".repeat(32);
  const t0 = new Date("2027-02-03T22:00:00Z"); // 02-04 07:00 KST
  const at = (n) => new Date(t0.getTime() + n * 864e5);
  const ins = (no, qual, raw = "{}") => env.DB.q("INSERT INTO bids (id,no,ord,kind,name,org,dminstt,ntce_kind,presmpt,ntce_dt,clse_dt,openg_dt,regions,first_seen,updated_at,qual,raw) VALUES (?,?,'000','용역',?,'기관','구청','등록공고',30000000,?,?,?,'',?,'t',?,?)",
    `${no}-000`, no, `도로 ${no}`, kst(at(-10)), "2027-02-11 10:00:00", "2027-02-11 11:00:00", kst(at(-10)), qual, raw);
  ins("Q1", JSON.stringify({ qlfctDt: "2027-02-05 18:00" }));                      // qual 에 등록마감
  ins("Q2", null, JSON.stringify({ bidQlfctRgstDt: "2027-02-05 18:00:00" }));      // 원문(raw)에 등록마감
  ins("Q3", JSON.stringify({ qlfctDt: "2027-02-09 18:00" }));                      // 등록마감이 아직 멀다
  ins("Q4", "not json", "also not json");                                          // 깨진 값이 있어도 질의가 죽지 않는다
  addSub(env, SID, "reg@example.com", { last_sent: at(-1).toISOString() });
  for (const no of ["Q1", "Q2", "Q3", "Q4"]) env.DB.q("INSERT INTO saved_bids (sub_id,bid_no,status,created_at) VALUES (?,?,'review',?)", SID, no, at(-5).toISOString());
  const remind = (no) => env.DB.q("SELECT remind FROM saved_bids WHERE sub_id=? AND bid_no=?", SID, no)[0].remind;
  assert.equal(await sendDigests(env, "https://x", t0), 1);
  const m = mailTo(env, "reg@example.com");
  assert.ok(m.html.includes("내 서류함 일정 2건") && m.html.includes("내일 18:00 참가자격 등록마감"), m.subject);
  assert.ok(m.html.includes("도로 Q1") && m.html.includes("도로 Q2") && !m.html.includes("도로 Q3") && !m.html.includes("도로 Q4"));
  assert.deepEqual([remind("Q1"), remind("Q2"), remind("Q3")], [4, 4, 0]);
  // 당일에 다시 보내지 않는다
  const n = env.DB.q("SELECT COUNT(*) AS n FROM outbox")[0].n;
  await sendDigests(env, "https://x", at(1));
  assert.equal(env.DB.q("SELECT COUNT(*) AS n FROM outbox")[0].n, n);
});

test("서류함: a new ord on a dropped / done / closed saved notice is not mailed", async () => {
  const env = makeEnv({ vars: { EMAIL_MOCK: "1" } });
  const SID = "c".repeat(32);
  const t0 = new Date("2026-12-18T22:00:00Z");
  const at = (n) => new Date(t0.getTime() + n * 864e5);
  const ins = (no, ord, clse, seen) => env.DB.q("INSERT INTO bids (id,no,ord,kind,name,org,dminstt,ntce_kind,presmpt,ntce_dt,clse_dt,openg_dt,regions,first_seen,updated_at,qual) VALUES (?,?,?,'용역',?,'기관','구청','변경공고',30000000,?,?,?,'',?,'t',?)",
    `${no}-${ord}`, no, ord, `도로 ${no}`, seen, clse, clse, seen, JSON.stringify({ qlfctDt: "2026-12-10 18:00:00" }));
  const fresh = kst(at(-0.1));
  for (const no of ["D1", "D2", "D3", "D4"]) ins(no, "000", "2027-01-20 15:00:00", kst(at(-10)));
  ins("D1", "001", "2027-01-25 15:00:00", fresh);   // 포기
  ins("D2", "001", "2027-01-25 15:00:00", fresh);   // 투찰 완료
  ins("D3", "001", "2026-12-18 15:00:00", fresh);   // 마감이 지난 차수
  addSub(env, SID, "drop@example.com", { last_sent: at(-1).toISOString() });
  const save = (no, status) => env.DB.q("INSERT INTO saved_bids (sub_id,bid_no,status,created_at) VALUES (?,?,?,?)", SID, no, status, at(-5).toISOString());
  save("D1", "drop"); save("D2", "done"); save("D3", "review");
  assert.equal(await sendDigests(env, "https://x", t0), 0, "nothing else matched: no mail at all");
  assert.equal(env.DB.q("SELECT COUNT(*) AS n FROM outbox")[0].n, 0);
  // 준비 중인 공고에 새 차수가 올라오면 알린다 (전후 비교 기록이 없으면 '정정'이라 하지 않는다)
  save("D4", "join"); ins("D4", "001", "2027-01-25 15:00:00", fresh);
  assert.equal(await sendDigests(env, "https://x", t0), 1);
  const m = mailTo(env, "drop@example.com");
  assert.ok(m.html.includes("내 서류함 일정 1건") && m.html.includes("도로 D4") && m.html.includes("담은 뒤 새 차수가 올라온 공고입니다"));
  assert.ok(!m.html.includes("도로 D1") && !m.html.includes("도로 D2") && !m.html.includes("도로 D3") && !m.html.includes("담은 뒤 정정된"));
});

test("서류함: reminder marks belong to the deadline they were sent for; a deadline moved while mail was paused is reminded again", async () => {
  const env = makeEnv({ vars: { EMAIL_MOCK: "1" } });
  const SID = "d".repeat(32);
  const t0 = new Date("2026-12-20T22:00:00Z"); // 12-21 07:00 KST
  const at = (n) => new Date(t0.getTime() + n * 864e5);
  const ins = (ord, clse, seen) => env.DB.q("INSERT INTO bids (id,no,ord,kind,name,org,dminstt,ntce_kind,presmpt,ntce_dt,clse_dt,openg_dt,regions,first_seen,updated_at,qual) VALUES (?,?,?,'용역','도로 P1','기관','구청','등록공고',30000000,?,?,?,'',?,'t',?)",
    `P1-${ord}`, "P1", ord, seen, clse, clse, seen, JSON.stringify({ qlfctDt: "2026-12-10 18:00:00" }));
  ins("000", "2026-12-22 18:00:00", kst(at(-10)));
  addSub(env, SID, "pause@example.com", { last_sent: at(-1).toISOString() });
  env.DB.q("INSERT INTO saved_bids (sub_id,bid_no,status,created_at) VALUES (?,?,'review',?)", SID, "P1", at(-5).toISOString());
  const row = () => env.DB.q("SELECT remind, remind_for FROM saved_bids WHERE sub_id=?", SID)[0];
  await sendDigests(env, "https://x", t0);
  assert.ok(mailTo(env, "pause@example.com").html.includes("내일 18:00 투찰 마감 (D-1)"));
  assert.deepEqual({ ...row() }, { remind: 3, remind_for: "2026-12-22 18:00|2026-12-10 18:00" });
  // 멈춘 사이에 정정으로 마감이 3주 뒤로 옮겨졌다. 정정 뒤 첫 메일은 가지 않았다 (멈춤)
  ins("001", "2027-01-12 18:00:00", kst(at(0.5)));
  env.DB.q("UPDATE subs SET paused_until=? WHERE id=?", at(8).toISOString(), SID);
  await sendDigests(env, "https://x", at(1));
  // 다시 받기 시작한 뒤: 새 차수는 '지난 메일 전'의 것이 아니지만(오래 전에 들어옴) 마감이 달라졌으므로 알림은 새로 간다
  env.DB.q("UPDATE subs SET paused_until=NULL, last_sent=? WHERE id=?", at(15).toISOString(), SID);
  const n = env.DB.q("SELECT COUNT(*) AS n FROM outbox")[0].n;
  await sendDigests(env, "https://x", new Date("2027-01-08T22:00:00Z")); // 01-09 07:00 KST = D-3
  assert.equal(env.DB.q("SELECT COUNT(*) AS n FROM outbox")[0].n, n + 1, "D-3 for the new deadline");
  assert.ok(mailTo(env, "pause@example.com").html.includes("투찰 마감 3일 전 (D-3, 01-12 18:00)"));
  assert.deepEqual({ ...row() }, { remind: 1, remind_for: "2027-01-12 18:00|2026-12-10 18:00" });
  await sendDigests(env, "https://x", new Date("2027-01-10T22:00:00Z")); // D-1
  assert.ok(mailTo(env, "pause@example.com").html.includes("내일 18:00 투찰 마감 (D-1)"));
  assert.equal(row().remind, 3);
});
