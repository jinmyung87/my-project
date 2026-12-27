// [낮 발송] 하루 3번 받기 (아침 7시 + 낮 12시·오후 4시): 받는 횟수 입력, 낮 메일의 내용, 아침 메일과의 상태 맞물림, 한 번 실행의 몫, 크론
import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "../../src/index.js";
import { makeEnv, makeCtx, read } from "./db.mjs";
import { sendDigests, DAY_NOTE, DAY_NOTE_FIRST, DAY_MAX_MAILS, DAY_D1_BUDGET, DAY_CRON } from "../../src/alerts.js";
import { FREQ_LABEL, FREQ_HINT, FREQ_NEXT, ALERT_GETS, APP_JS } from "../../src/pages.js";
import { growthMetrics } from "../../src/monitor.js";
import { packChange } from "../../src/collect/diff.js";

const kst = (d) => new Date(d.getTime() + 9 * 3600e3).toISOString().slice(0, 19).replace("T", " ");
// 12-15(화) 아침 7시 → 낮 12시 → 오후 4시 → 12-16 아침 7시 (한국 시각)
const M0 = new Date("2026-12-14T22:00:00Z"), D1 = new Date("2026-12-15T03:00:00Z"), D2 = new Date("2026-12-15T07:00:00Z"), M1 = new Date("2026-12-15T22:00:00Z");
const before = (t, hours = 1) => new Date(t.getTime() - hours * 3600e3);
const DAY = { slot: "day" };

const addSub = (env, id, email, extra = {}) => {
  const o = { id, email, keywords: "청소", confirmed: 1, paid_until: "2099-01-01T00:00:00.000Z", created_at: "2026-12-01T00:00:00.000Z", last_sent: M0.toISOString(), ...extra };
  const k = Object.keys(o);
  env.DB.q(`INSERT INTO subs (${k.join(",")}) VALUES (${k.map(() => "?").join(",")})`, ...k.map((x) => o[x]));
};
const addBid = (env, no, name, seen, { ord = "000", clse = "2026-12-30 18:00:00", kind = "등록공고" } = {}) =>
  env.DB.q("INSERT INTO bids (id,no,ord,kind,name,org,dminstt,ntce_kind,presmpt,ntce_dt,clse_dt,openg_dt,regions,first_seen,updated_at) VALUES (?,?,?,'용역',?,'기관','구청',?,30000000,?,?,?,'',?,'t')",
    `${no}-${ord}`, no, ord, name, kind, kst(seen), clse, clse, kst(seen));
const mails = (env, to) => env.DB.q("SELECT subject, html, status FROM outbox WHERE to_email=? ORDER BY id", to);
const sub = (env, id) => env.DB.q("SELECT * FROM subs WHERE id=?", id)[0];
const dayLogs = (env) => env.DB.q("SELECT level, msg FROM logs WHERE area='digest-day' ORDER BY id").map((r) => r.msg);
const errors = (env) => env.DB.q("SELECT area, msg FROM logs WHERE level='error'");

test("day slot: only freq=3 subs get the new notice at 12:00; it is not repeated the next morning; morning state is untouched", async () => {
  const env = makeEnv({ vars: { EMAIL_MOCK: "1" } });
  const upto = kst(new Date(M0.getTime() + 2 * 864e5));
  addSub(env, "one", "one@example.com", { closing_upto: upto });
  addSub(env, "three", "three@example.com", { freq: 3, closing_upto: upto, sent_bids: 5 });
  addSub(env, "paused", "paused@example.com", { freq: 3, paused_until: "2099-01-01T00:00:00.000Z" });
  addSub(env, "ended", "ended@example.com", { freq: 3, paid_until: "2026-12-01T00:00:00.000Z" });
  addSub(env, "pending", "pending@example.com", { freq: 3, confirmed: 0 });
  assert.equal(sub(env, "one").freq, 1, "column default: existing subs stay at once a day");
  addBid(env, "N1", "청사 청소 용역", before(D1));

  assert.equal(await sendDigests(env, "https://x", D1, DAY), 1);
  for (const who of ["one", "paused", "ended", "pending"]) assert.equal(mails(env, `${who}@example.com`).length, 0, who);
  const [m] = mails(env, "three@example.com");
  assert.equal(m.subject, "[입찰알리미 낮 소식] 청사 청소 용역");
  assert.ok(m.html.includes("낮 소식 · 새로 올라온 맞춤 공고 1건") && m.html.includes(DAY_NOTE) && m.html.includes("/bid/N1-000"));
  assert.ok(DAY_NOTE.includes("마감 임박 알림과 서류함 일정은 아침 7시 메일"));
  assert.ok(!m.html.includes("48시간") && !m.html.includes("내 서류함 일정") && !m.html.includes("이용 기간") && !m.html.includes("연장하기"), "no closing-soon, saved-bid or expiry parts");
  assert.ok(m.html.includes("/manage/three") && m.html.includes("/save/three/N1"));
  assert.ok(!/실시간|예측|추천/.test(m.html + m.subject));
  let s = sub(env, "three");
  assert.deepEqual([s.last_sent, s.closing_upto, s.day_sent, s.sent_bids], [M0.toISOString(), upto, D1.toISOString(), 6], "day send writes day_sent and the counter only");
  assert.equal(env.DB.q("SELECT COUNT(*) AS n FROM meta WHERE k='last_expiry_notice'")[0].n, 0, "the once-a-day bundle is not touched");

  // 16시: 새 소식이 없으면 보내지 않고 상태도 그대로
  const snap = JSON.stringify(sub(env, "three"));
  assert.equal(await sendDigests(env, "https://x", D2, DAY), 0);
  assert.equal(JSON.stringify(sub(env, "three")), snap);
  assert.equal(mails(env, "three@example.com").length, 1);

  // 다음 아침: 낮에 받은 공고는 '새 공고'로 다시 오지 않고, 그 뒤에 올라온 공고만 온다. 하루 1번 구독은 둘 다 아침에 받는다
  addBid(env, "N2", "체육관 청소 용역", before(M1, 2));
  assert.equal(await sendDigests(env, "https://x", M1), 2);
  const t = mails(env, "three@example.com");
  assert.equal(t.length, 2);
  assert.ok(t[1].subject.startsWith("[입찰알리미] 체육관 청소 용역") && t[1].html.includes("오늘의 맞춤 입찰공고 1건") && !t[1].html.includes("청사 청소 용역"), t[1].subject);
  const o = mails(env, "one@example.com");
  assert.equal(o.length, 1);
  assert.ok(o[0].html.includes("오늘의 맞춤 입찰공고 2건") && o[0].html.includes("청사 청소 용역") && o[0].html.includes("체육관 청소 용역"));
  s = sub(env, "three");
  assert.deepEqual([s.last_sent, s.day_sent, s.sent_bids], [M1.toISOString(), D1.toISOString(), 7]);
  assert.equal(sub(env, "one").sent_bids, 2);
  // 그다음 낮: 아침에 받은 공고가 낮에 다시 가지 않는다
  assert.equal(await sendDigests(env, "https://x", new Date(M1.getTime() + 5 * 3600e3), DAY), 0);
  assert.deepEqual(dayLogs(env), ["낮 발송: 대상 1명 · 보냄 1통 · 실패 0통 · 다음 발송으로 넘김 0명", "낮 발송: 대상 1명 · 보냄 0통 · 실패 0통 · 다음 발송으로 넘김 0명", "낮 발송: 대상 1명 · 보냄 0통 · 실패 0통 · 다음 발송으로 넘김 0명"]);
  assert.deepEqual(errors(env), []);
});

test("day slot: nothing new -> no mail, no state change; closing-soon and 서류함 reminders wait for the morning mail and go out once", async () => {
  const env = makeEnv({ vars: { EMAIL_MOCK: "1" } });
  const SID = "c".repeat(32);
  const upto = kst(new Date(M0.getTime() + 2 * 864e5));               // 12-17 07:00 까지는 지난 아침에 다뤘다
  addSub(env, SID, "c@example.com", { freq: 3, closing_upto: upto });
  addBid(env, "OLD", "오래된 청소 용역", before(M0, 30), { clse: "2026-12-17 15:00:00" }); // 내일 아침에야 48시간 범위에 새로 들어온다
  addBid(env, "S1", "도로 보수 공사 감리", before(M0, 240), { clse: "2026-12-19 18:00:00" }); // 서류함: 12-16 아침이 D-3
  env.DB.q("INSERT INTO saved_bids (sub_id,bid_no,status,created_at) VALUES (?,?,'review',?)", SID, "S1", before(M0, 120).toISOString());
  const snap = JSON.stringify(sub(env, SID));
  assert.equal(await sendDigests(env, "https://x", D1, DAY), 0);
  assert.equal(await sendDigests(env, "https://x", D2, DAY), 0);
  assert.equal(JSON.stringify(sub(env, SID)), snap, "state untouched");
  assert.deepEqual(env.DB.q("SELECT remind, remind_for FROM saved_bids")[0], { remind: 0, remind_for: "" });
  assert.equal(mails(env, "c@example.com").length, 0);

  assert.equal(await sendDigests(env, "https://x", M1), 1);
  const [m] = mails(env, "c@example.com");
  assert.ok(m.html.includes("내 서류함 일정 1건") && m.html.includes("투찰 마감 3일 전 (D-3, 12-19 18:00)") && m.html.includes("곧 마감되는 공고 1건") && m.html.includes("오래된 청소 용역"), m.subject);
  assert.equal(env.DB.q("SELECT remind FROM saved_bids")[0].remind, 1);
  assert.equal(await sendDigests(env, "https://x", new Date(M1.getTime() + 60e3)), 0);
});

test("day slot does not move closing_upto: a notice sent at noon gets its one closing-soon reminder in a later morning mail", async () => {
  const env = makeEnv({ vars: { EMAIL_MOCK: "1" } });
  const upto = kst(new Date(M0.getTime() + 2 * 864e5));               // 12-17 07:00
  addSub(env, "three", "three@example.com", { freq: 3, closing_upto: upto });
  addBid(env, "N1", "급한 청소 용역", before(D1), { clse: "2026-12-17 19:00:00" });       // 12-16 아침 기준 48시간 안
  assert.equal(await sendDigests(env, "https://x", D1, DAY), 1);
  assert.equal(sub(env, "three").closing_upto, upto);
  assert.ok(!mails(env, "three@example.com")[0].html.includes("48시간"));
  assert.equal(await sendDigests(env, "https://x", M1), 1);
  const m = mails(env, "three@example.com")[1];
  assert.ok(m.subject.startsWith("[입찰알리미] 마감 임박 · 급한 청소 용역") && m.html.includes("곧 마감되는 공고 1건"), m.subject);
  assert.equal(sub(env, "three").closing_upto, kst(new Date(M1.getTime() + 2 * 864e5)));
  assert.equal(await sendDigests(env, "https://x", new Date(M1.getTime() + 5 * 3600e3), DAY), 0);
  assert.equal(await sendDigests(env, "https://x", new Date(M1.getTime() + 864e5)), 0, "reminded once");
  assert.equal(mails(env, "three@example.com").length, 2);
});

test("day slot + 서류함: cancellations go out once (at noon), '담은 뒤 새 차수' and D-3 stay for the morning mail; a once-a-day twin gets the same items in one mail", async () => {
  const env = makeEnv({ vars: { EMAIL_MOCK: "1" } });
  const SID = "d".repeat(32), TWIN = "e".repeat(32);
  addSub(env, SID, "d@example.com", { freq: 3 });
  addSub(env, TWIN, "e@example.com");
  const old = before(M0, 240), t = before(D1);
  addBid(env, "S1", "도로 보수 공사 감리", old, { clse: "2026-12-19 18:00:00" });           // 조건과 무관, 12-16 아침이 D-3
  addBid(env, "S2", "전산 장비 유지관리", old);                                             // 조건과 무관, 낮 전에 새 차수(정정)
  addBid(env, "S2", "전산 장비 유지관리", t, { ord: "001", kind: "변경공고", clse: "2026-12-31 18:00:00" });
  env.DB.q("INSERT INTO bid_events (bid_id, type, at, ref, detail) VALUES ('S2-001', 'change', ?, 'S2-000', ?)", t.toISOString(),
    packChange([{ k: "clse_dt", before: "2026-12-30 18:00:00", after: "2026-12-31 18:00:00" }], { from: "S2-000" }));
  addBid(env, "S3", "조경 관리 용역", old);                                                 // 조건과 무관, 낮 전에 취소
  addBid(env, "S3", "조경 관리 용역", t, { ord: "001", kind: "취소공고" });
  addBid(env, "C1", "수영장 청소 용역", old);                                               // 조건에 맞던 공고, 낮 전에 취소
  addBid(env, "C1", "수영장 청소 용역", t, { ord: "001", kind: "취소공고" });
  env.DB.q("INSERT INTO bid_events (bid_id, type, at) VALUES ('S3-001', 'cancel', ?), ('C1-001', 'cancel', ?)", t.toISOString(), t.toISOString());
  addBid(env, "N1", "청사 청소 용역", t);
  for (const id of [SID, TWIN]) for (const no of ["S1", "S2", "S3"]) env.DB.q("INSERT INTO saved_bids (sub_id,bid_no,status,created_at) VALUES (?,?,'review',?)", id, no, before(M0, 120).toISOString());
  const remind = (id, no) => env.DB.q("SELECT remind FROM saved_bids WHERE sub_id=? AND bid_no=?", id, no)[0].remind;

  // 낮 12시: 새 공고 + 취소 2건(조건에 맞던 것, 서류함에 담아 둔 것). 서류함 일정·정정 소식은 넣지 않는다
  assert.equal(await sendDigests(env, "https://x", D1, DAY), 1);
  const [n] = mails(env, "d@example.com");
  assert.equal(n.subject, "[입찰알리미 낮 소식] 청사 청소 용역 · 취소 2건");
  assert.ok(n.html.includes("취소된 공고 2건") && n.html.includes("수영장 청소 용역") && n.html.includes("조경 관리 용역") && n.html.includes("서류함에 담아 둔 공고는 조건과 상관없이 알립니다"));
  assert.ok(!n.html.includes("내 서류함 일정") && !n.html.includes("전산 장비") && !n.html.includes("도로 보수"));
  assert.deepEqual([remind(SID, "S1"), remind(SID, "S2")], [0, 0]);
  assert.equal(await sendDigests(env, "https://x", D2, DAY), 0, "the same cancellations are not sent again at 16:00");

  // 다음 아침: 서류함 일정(D-3)과 '담은 뒤 새 차수'가 빠지지 않고 한 번 온다. 낮에 알린 취소·새 공고는 다시 오지 않는다
  assert.equal(await sendDigests(env, "https://x", M1), 2);
  const m = mails(env, "d@example.com")[1];
  assert.ok(m.subject.startsWith("[입찰알리미] 서류함 일정 · "), m.subject);
  assert.ok(m.html.includes("내 서류함 일정 2건") && m.html.includes("투찰 마감 3일 전 (D-3, 12-19 18:00)") && /전산 장비 유지관리[\s\S]*정정: [^<]*12-31 18:00/.test(m.html));
  assert.ok(!m.html.includes("취소된 공고") && !m.html.includes("청사 청소 용역"));
  assert.equal(remind(SID, "S1"), 1);
  // 하루 1번 구독은 같은 소식을 아침 메일 한 통으로 받는다
  const e = mails(env, "e@example.com");
  assert.equal(e.length, 1);
  assert.ok(e[0].html.includes("내 서류함 일정 2건") && e[0].html.includes("취소된 공고 2건") && e[0].html.includes("청사 청소 용역"));

  // 그 뒤로는 아무것도 다시 가지 않는다
  assert.equal(await sendDigests(env, "https://x", new Date(M1.getTime() + 5 * 3600e3), DAY), 0);
  assert.equal(await sendDigests(env, "https://x", new Date(M1.getTime() + 9 * 3600e3), DAY), 0);
  assert.equal(await sendDigests(env, "https://x", new Date(M1.getTime() + 60e3)), 0);
  // 그다음 아침에는 서류함의 다음 일정(등록마감 전날)만 온다: 하루 1번 구독과 똑같다
  assert.equal(await sendDigests(env, "https://x", new Date(M1.getTime() + 864e5)), 2);
  const [nd, ne] = [mails(env, "d@example.com").at(-1), mails(env, "e@example.com").at(-1)];
  assert.ok(nd.subject === ne.subject && nd.subject.startsWith("[입찰알리미] 서류함 일정 · 도로 보수") && !nd.html.includes("취소된 공고") && !nd.html.includes("청사 청소 용역"), nd.subject);
  assert.equal(mails(env, "d@example.com").length, 3);
  assert.deepEqual(errors(env), []);
});

test("day slot: a cancellation-only noon mail; the cancelled notice must have been sendable before the last mail", async () => {
  const env = makeEnv({ vars: { EMAIL_MOCK: "1" } });
  addSub(env, "three", "three@example.com", { freq: 3 });
  addSub(env, "fresh", "fresh@example.com", { freq: 3, last_sent: null });                  // 한 번도 메일을 받지 않은 구독
  addBid(env, "C1", "수영장 청소 용역", before(M0, 30));
  addBid(env, "C1", "수영장 청소 용역", before(D1), { ord: "001", kind: "취소공고" });
  addBid(env, "C2", "주차장 청소 용역", before(D1, 2));                                      // 지난 메일 뒤에 올라왔다가 바로 취소: 알리지 않는다
  addBid(env, "C2", "주차장 청소 용역", before(D1), { ord: "001", kind: "취소공고" });
  env.DB.q("INSERT INTO bid_events (bid_id, type, at) VALUES ('C1-001', 'cancel', ?), ('C2-001', 'cancel', ?)", before(D1).toISOString(), before(D1).toISOString());
  assert.equal(await sendDigests(env, "https://x", D1, DAY), 1);
  const [m] = mails(env, "three@example.com");
  assert.equal(m.subject, "[입찰알리미 낮 소식] 취소된 공고 1건 · 수영장 청소 용역");
  assert.ok(m.html.includes("낮 소식 · 취소된 공고 1건") && !m.html.includes("주차장"));
  assert.equal(mails(env, "fresh@example.com").length, 0);
  assert.equal(sub(env, "three").sent_bids, 0);
  assert.equal(await sendDigests(env, "https://x", M1), 0, "not repeated in the morning");
});

test("day slot cap: at most DAY_MAX_MAILS per run, in id order; the rest carry over untouched and the next slot starts with them", async () => {
  const env = makeEnv({ vars: { EMAIL_MOCK: "1" } });
  const N = DAY_MAX_MAILS + 2;
  // 순서는 메일을 받은 시각과 상관없다: 가장 오래전에 받은 구독을 맨 뒤 id 에 둔다
  for (let i = 0; i < N; i++) addSub(env, `s${String(i).padStart(2, "0")}`, `s${i}@example.com`, { freq: 3, last_sent: new Date(M0.getTime() - i * 1000).toISOString() });
  addBid(env, "N1", "청사 청소 용역", before(D1));
  assert.equal(await sendDigests(env, "https://x", D1, DAY), DAY_MAX_MAILS);
  const waiting = env.DB.q("SELECT id FROM subs WHERE day_sent IS NULL ORDER BY id").map((r) => r.id);
  assert.deepEqual(waiting, [`s${N - 2}`, `s${N - 1}`], "the last two in id order wait");
  assert.equal(env.DB.q("SELECT v FROM meta WHERE k='day_cursor'")[0].v, `s${N - 3}`, "the next run starts after the last sub that was served");
  assert.equal(dayLogs(env)[0], `낮 발송: 대상 ${N}명 · 보냄 ${DAY_MAX_MAILS}통 · 실패 0통 · 다음 발송으로 넘김 2명`);
  // 16시에 모두에게 새 공고가 하나 더: 12시에 밀린 두 구독이 맨 앞이라 두 공고를 한 통으로 받고, 이번에는 다른 두 구독이 밀린다
  addBid(env, "N2", "체육관 청소 용역", before(D2));
  assert.equal(await sendDigests(env, "https://x", D2, DAY), DAY_MAX_MAILS);
  assert.deepEqual(env.DB.q("SELECT to_email FROM outbox ORDER BY id LIMIT 2 OFFSET ?", DAY_MAX_MAILS).map((r) => r.to_email), [`s${N - 2}@example.com`, `s${N - 1}@example.com`], "carried subs go first");
  assert.deepEqual(env.DB.q("SELECT id FROM subs WHERE day_sent <> ? ORDER BY id", D2.toISOString()).map((r) => r.id), [`s${N - 4}`, `s${N - 3}`], "a different pair waits this time");
  assert.equal(await sendDigests(env, "https://x", new Date(D2.getTime() + 60e3), DAY), 2);
  const got = env.DB.q("SELECT to_email, GROUP_CONCAT(html, ' ') AS h FROM outbox GROUP BY to_email");
  assert.equal(got.length, N);
  for (const g of got) assert.deepEqual([g.h.split("/bid/N1-000").length - 1, g.h.split("/bid/N2-000").length - 1], [1, 1], `${g.to_email}: each notice exactly once`);
  assert.equal(await sendDigests(env, "https://x", M1), 0);
  // 몫의 근거(이 코드가 적어 둔 실행당 한도 50) 안에 있는지: 메일당 외부 호출은 다시 시도까지 2회, D1 은 고정 몫 10회 + 구독 몫
  assert.ok(DAY_MAX_MAILS * 2 <= 50 && DAY_D1_BUDGET + 10 <= 50 && DAY_MAX_MAILS * 2 <= DAY_D1_BUDGET);
});

// 참가자격으로 새 공고가 모두 걸러지는 구독: 판별 몫만 쓰고 메일 몫은 쓰지 않는다
const addStrict = (env, id) => addSub(env, id, `${id}@example.com`, { freq: 3, lic: "건물위생관리업", lic_complete: 1, elig: 1, last_sent: before(M0, 24).toISOString() });
const addLicBid = (env, no, name, seen) => { addBid(env, no, name, seen); env.DB.q("INSERT INTO bid_licenses (bid_id,grp,sno,name) VALUES (?,'1','1','소독업')", `${no}-000`); };

test("day slot cap: subs whose new notices are all filtered out by 참가자격 do not use up mail slots; the sub behind them gets its 12:00 mail", async () => {
  const env = makeEnv({ vars: { EMAIL_MOCK: "1" } });
  for (let i = 0; i < 10; i++) addStrict(env, `a${i}`);
  addSub(env, "plain", "plain@example.com", { freq: 3 });
  addLicBid(env, "L1", "소독 청소 용역", before(D1));
  assert.equal(await sendDigests(env, "https://x", D1, DAY), 1);
  assert.deepEqual(env.DB.q("SELECT to_email, subject FROM outbox"), [{ to_email: "plain@example.com", subject: "[입찰알리미 낮 소식] 소독 청소 용역" }]);
  assert.equal(dayLogs(env)[0], "낮 발송: 대상 11명 · 보냄 1통 · 실패 0통 · 다음 발송으로 넘김 0명");
  assert.equal(env.DB.q("SELECT COUNT(*) AS n FROM subs WHERE day_sent IS NOT NULL AND id <> 'plain'")[0].n, 0, "filtered-out subs keep their state");
  assert.equal(env.DB.q("SELECT COUNT(*) AS n FROM meta WHERE k='day_cursor'")[0].n, 0, "nobody was carried: no cursor written");
  assert.equal(await sendDigests(env, "https://x", D2, DAY), 0);
  assert.equal(await sendDigests(env, "https://x", M1), 0, "and nothing is repeated in the morning");
});

test("day slot order: filtered-out subs that use up the whole judging budget do not hold the head of the queue at the next slot", async () => {
  const env = makeEnv({ vars: { EMAIL_MOCK: "1" } });
  const perJudge = 2, fit = Math.floor((DAY_D1_BUDGET - 2) / perJudge), N = fit + 6; // 판별만 하는 구독이 한 번에 들어가는 수보다 많게
  for (let i = 0; i < N; i++) addStrict(env, `a${String(i).padStart(2, "0")}`);
  addSub(env, "plain", "plain@example.com", { freq: 3 });
  addLicBid(env, "L1", "소독 청소 용역", before(D1));
  assert.equal(await sendDigests(env, "https://x", D1, DAY), 0);
  assert.equal(dayLogs(env)[0], `낮 발송: 대상 ${N + 1}명 · 보냄 0통 · 실패 0통 · 다음 발송으로 넘김 ${N - fit + 1}명`);
  assert.equal(env.DB.q("SELECT v FROM meta WHERE k='day_cursor'")[0].v, `a${String(fit - 1).padStart(2, "0")}`);
  assert.equal(env.DB.q("SELECT COUNT(*) AS n FROM subs WHERE day_sent IS NOT NULL")[0].n, 0, "state untouched for everyone");
  // 16시: 12시에 살펴본 구독 다음부터 시작하므로, 남은 구독과 그 뒤의 구독이 이번 몫에 들어간다
  assert.equal(await sendDigests(env, "https://x", D2, DAY), 1);
  assert.deepEqual(mails(env, "plain@example.com").map((m) => m.subject), ["[입찰알리미 낮 소식] 소독 청소 용역"]);
  assert.equal(await sendDigests(env, "https://x", M1), 0);
  assert.equal(env.DB.q("SELECT COUNT(*) AS n FROM outbox")[0].n, 1);
});

test("day slot order: subs whose sends keep failing do not starve the sub behind them", async () => {
  const env = makeEnv({ vars: { EMAIL_MOCK: "0", RESEND_API_KEY: "k", MAIL_FROM: "a@example.com" } });
  for (let i = 0; i < DAY_MAX_MAILS; i++) addSub(env, `f${String(i).padStart(2, "0")}`, `bad${i}@example.com`, { freq: 3, last_sent: before(M0, 24).toISOString() });
  addSub(env, "zz", "good@example.com", { freq: 3 });
  addBid(env, "N1", "청사 청소 용역", before(D1));
  const orig = globalThis.fetch, origTimer = globalThis.setTimeout;
  globalThis.fetch = async (_u, init) => (String(init?.body || "").includes("good@example.com") ? new Response("{}", { status: 200 }) : new Response("bad", { status: 400 }));
  globalThis.setTimeout = (fn, _ms, ...a) => origTimer(fn, 0, ...a);   // 메일 사이의 쉬는 시간(0.5초)을 기다리지 않는다
  try {
    assert.equal(await sendDigests(env, "https://x", D1, DAY), 0);
    assert.equal(dayLogs(env)[0], `낮 발송: 대상 ${DAY_MAX_MAILS + 1}명 · 보냄 0통 · 실패 ${DAY_MAX_MAILS}통 · 다음 발송으로 넘김 1명`);
    assert.equal(await sendDigests(env, "https://x", D2, DAY), 1);
    assert.equal(sub(env, "zz").day_sent, D2.toISOString());
    assert.equal(dayLogs(env)[1], `낮 발송: 대상 ${DAY_MAX_MAILS + 1}명 · 보냄 1통 · 실패 ${DAY_MAX_MAILS - 1}통 · 다음 발송으로 넘김 1명`);
  } finally { globalThis.fetch = orig; globalThis.setTimeout = origTimer; }
  assert.equal(env.DB.q("SELECT COUNT(*) AS n FROM outbox WHERE to_email='good@example.com' AND status='sent'")[0].n, 1);
});

test("day mail heading names what it carries: a correction is not called a new notice", async () => {
  const env = makeEnv({ vars: { EMAIL_MOCK: "1" } });
  addSub(env, "three", "three@example.com", { freq: 3 });
  const t = before(D1);
  addBid(env, "K1", "수영장 청소 용역", before(M0, 30));
  addBid(env, "K1", "수영장 청소 용역", t, { ord: "001", kind: "변경공고", clse: "2026-12-31 18:00:00" });
  env.DB.q("INSERT INTO bid_events (bid_id, type, at, ref, detail) VALUES ('K1-001', 'change', ?, 'K1-000', ?)", t.toISOString(),
    packChange([{ k: "clse_dt", before: "2026-12-30 18:00:00", after: "2026-12-31 18:00:00" }], { from: "K1-000" }));
  assert.equal(await sendDigests(env, "https://x", D1, DAY), 1);
  let m = mails(env, "three@example.com")[0];
  assert.ok(m.subject.endsWith(" · 정정 1건"), m.subject);
  assert.ok(m.html.includes(">낮 소식 · 정정된 공고 1건</h2>") && !m.html.includes("새로 올라온 맞춤 공고"), "correction only");
  // 16시: 새 공고 1 + 정정 1 + 취소 1
  const u = before(D2);
  addBid(env, "N1", "청사 청소 용역", u);
  addBid(env, "K2", "주차장 청소 용역", before(M0, 30));
  addBid(env, "K2", "주차장 청소 용역", u, { ord: "001", kind: "변경공고", clse: "2026-12-31 18:00:00" });
  env.DB.q("INSERT INTO bid_events (bid_id, type, at, ref, detail) VALUES ('K2-001', 'change', ?, 'K2-000', ?)", u.toISOString(),
    packChange([{ k: "clse_dt", before: "2026-12-30 18:00:00", after: "2026-12-31 18:00:00" }], { from: "K2-000" }));
  addBid(env, "C1", "체육관 청소 용역", before(M0, 30));
  addBid(env, "C1", "체육관 청소 용역", u, { ord: "001", kind: "취소공고" });
  env.DB.q("INSERT INTO bid_events (bid_id, type, at) VALUES ('C1-001', 'cancel', ?)", u.toISOString());
  assert.equal(await sendDigests(env, "https://x", D2, DAY), 1);
  m = mails(env, "three@example.com")[1];
  assert.ok(m.html.includes(">낮 소식 · 새로 올라온 맞춤 공고 1건 · 정정된 공고 1건 · 취소된 공고 1건</h2>"), m.subject);
  assert.equal(sub(env, "three").sent_bids, 3, "the counter still counts every new round sent (1 + 2)");
});

test("first mail of a 하루 3번 sub can be a daytime mail: it says so, and the welcome banner and start mail do not promise 'next morning'", async () => {
  const env = makeEnv({ vars: VARS });
  addSub(env, "new", "new@example.com", { freq: 3, last_sent: null, confirmed_at: before(D1).toISOString() });
  addBid(env, "O1", "이틀 전 청소 용역", before(D1, 48));
  assert.equal(await sendDigests(env, "https://x", D1, DAY), 1);
  const [m] = mails(env, "new@example.com");
  assert.ok(m.html.includes(DAY_NOTE_FIRST) && !m.html.includes(DAY_NOTE), "no 'since the last mail' wording when there was no earlier mail");
  assert.ok(DAY_NOTE_FIRST.includes("최근 3일") && DAY_NOTE_FIRST.includes("마감 임박 알림과 서류함 일정은 아침 7시 메일") && !/실시간|예측|추천|정각|즉시/.test(DAY_NOTE_FIRST));

  // 신청 → 확인: 받는 횟수에 따라 시작 안내가 다르다
  const startOf = async (email, freq) => {
    await post(env, "/api/subscribe", { email, keywords: "청소", freq });
    const id = env.DB.q("SELECT id FROM subs WHERE email=?", email)[0].id;
    const r = await call(env, `/confirm/${id}`, { method: "POST", headers: { origin: BASE, "content-type": "application/x-www-form-urlencoded" }, body: "", redirect: "manual" });
    assert.equal(r.status, 303);
    const mail = env.DB.q("SELECT html FROM outbox WHERE to_email=? AND subject LIKE '%알림 시작%'", email)[0].html;
    const page = await (await call(env, `/manage/${id}?welcome=1`)).text();
    return { mail, page };
  };
  const a = await startOf("w3@example.com", 3), b = await startOf("w1@example.com", 1);
  assert.ok(a.mail.includes("그다음 발송(아침 7시·낮 12시·오후 4시) 때 메일을 보내드립니다") && !a.mail.includes("올라온 날 아침 7시에"));
  assert.ok(a.page.includes("다음 발송(아침 7시·낮 12시·오후 4시) 때 첫 메일이 갑니다") && !a.page.includes("다음 아침 7시에 첫 메일이 갑니다"));
  assert.ok(b.mail.includes("올라온 날 아침 7시에 메일을 보내드립니다") && b.page.includes("다음 아침 7시에 첫 메일이 갑니다"));
});

test("operator report: a trial sub that has only had daytime mails is not counted as '메일 0통'", async () => {
  const env = makeEnv({ vars: { EMAIL_MOCK: "1" } });
  const now = new Date("2026-12-19T22:00:00Z"), cat = new Date(now.getTime() - 4 * 864e5).toISOString(), until = new Date(now.getTime() + 3 * 864e5).toISOString();
  const base = { paid_until: until, created_at: cat, confirmed_at: cat, last_sent: null };
  addSub(env, "silent", "silent@example.com", base);
  addSub(env, "dayonly", "dayonly@example.com", { ...base, freq: 3, day_sent: new Date(now.getTime() - 864e5).toISOString() });
  addSub(env, "morning", "morning@example.com", { ...base, last_sent: new Date(now.getTime() - 864e5).toISOString() });
  const gm = await growthMetrics(env, now);
  assert.equal(gm.churn.trials_active, 3);
  assert.equal(gm.churn.trial_silent, 1);
});

test("day slot cap: subs that need eligibility judging cost more D1 calls, so fewer fit in one run", async () => {
  const env = makeEnv({ vars: { EMAIL_MOCK: "1" } });
  const per = 4, fit = Math.floor(DAY_D1_BUDGET / per);               // 발송 기록 + 구독 갱신 + 회사 정보 + 공고 50건까지 1
  for (let i = 0; i < fit + 2; i++) addSub(env, `j${String(i).padStart(2, "0")}`, `j${i}@example.com`, { freq: 3, lic: "건물위생관리업" });
  addBid(env, "N1", "청사 청소 용역", before(D1));
  assert.equal(await sendDigests(env, "https://x", D1, DAY), fit);
  assert.ok(dayLogs(env)[0].endsWith("다음 발송으로 넘김 2명"));
  assert.equal(await sendDigests(env, "https://x", D2, DAY), 2);
  assert.deepEqual(env.DB.q("SELECT to_email, COUNT(*) AS n FROM outbox GROUP BY to_email HAVING n <> 1"), []);
});

test("day slot: a failed send leaves the state alone and the notice goes out at the next slot, once", async () => {
  const env = makeEnv({ vars: { EMAIL_MOCK: "0", RESEND_API_KEY: "k", MAIL_FROM: "a@example.com" } });
  addSub(env, "three", "three@example.com", { freq: 3 });
  addBid(env, "N1", "청사 청소 용역", before(D1));
  const orig = globalThis.fetch;
  let ok = false, calls = 0;
  globalThis.fetch = async () => { calls++; return ok ? new Response("{}", { status: 200 }) : new Response("bad", { status: 400 }); };
  try {
    const snap = JSON.stringify(sub(env, "three"));
    assert.equal(await sendDigests(env, "https://x", D1, DAY), 0);
    assert.equal(JSON.stringify(sub(env, "three")), snap, "day_sent and the counter are not written on failure");
    assert.equal(dayLogs(env)[0], "낮 발송: 대상 1명 · 보냄 0통 · 실패 1통 · 다음 발송으로 넘김 0명");
    ok = true;
    assert.equal(await sendDigests(env, "https://x", D2, DAY), 1);
    assert.equal(sub(env, "three").day_sent, D2.toISOString());
    assert.equal(await sendDigests(env, "https://x", M1), 0, "and not again in the morning");
  } finally { globalThis.fetch = orig; }
  const st = mails(env, "three@example.com").map((m) => m.status);
  assert.equal(st.length, 2);
  assert.ok(st[0].startsWith("error 400") && st[1] === "sent" && calls === 2, st.join(" | "));
});

// ---------------------------------------------------------------- 받는 횟수 입력과 화면
const BASE = "http://127.0.0.1:8790";
const VARS = { SITE_URL: BASE, G2B_MOCK: "1", EMAIL_MOCK: "1", PAYAPP_MOCK: "1" };
async function call(env, path, init = {}) {
  const ctx = makeCtx();
  const res = await worker.fetch(new Request(BASE + path, { ...init, headers: { "user-agent": "Mozilla/5.0 unit", ...(init.headers || {}) } }), env, ctx);
  await ctx.done();
  return res;
}
const post = (env, path, body) => call(env, path, { method: "POST", headers: { "content-type": "application/json", origin: BASE }, body: JSON.stringify(body) });

test("받는 횟수: subscribe and update accept only 1 or 3 (anything else is 1); an old form without the field keeps the stored value", async () => {
  const env = makeEnv({ vars: VARS });
  const freqOf = (email) => env.DB.q("SELECT freq FROM subs WHERE email=?", email)[0].freq;
  const cases = [[3, 3], ["3", 3], [1, 1], [2, 1], [0, 1], [-3, 1], ["3; DROP", 1], [true, 1], [[3, 3], 1], [undefined, 1]];
  for (const [i, [given, want]] of cases.entries()) {
    const r = await post(env, "/api/subscribe", { email: `f${i}@example.com`, keywords: "청소", ...(given === undefined ? {} : { freq: given }) });
    assert.equal(r.status, 200, JSON.stringify(given));
    assert.equal(freqOf(`f${i}@example.com`), want, JSON.stringify(given));
  }
  // 확인 전 다시 신청: 받는 횟수도 새 값으로 바뀐다
  await post(env, "/api/subscribe", { email: "f1@example.com", keywords: "청소", freq: 1 });
  assert.equal(freqOf("f1@example.com"), 1);

  const id = "a".repeat(32);
  env.DB.q("INSERT INTO subs (id,email,keywords,confirmed,paid_until,created_at) VALUES (?,?,?,1,?,?)", id, "a@example.com", "청소", new Date(Date.now() + 5 * 864e5).toISOString(), new Date().toISOString());
  const save = async (body) => { const r = await post(env, `/api/sub/${id}`, { keywords: "청소", ...body }); assert.equal(r.status, 200); return { freq: freqOf("a@example.com"), msg: (await r.json()).message }; };
  assert.equal((await save({ detail: 1, freq: 3 })).freq, 3);
  assert.equal((await save({ detail: 1 })).freq, 3, "no freq in the request: unchanged");
  assert.equal((await save({})).freq, 3, "old form: unchanged");
  assert.equal((await save({ detail: 1, freq: 7 })).freq, 1);
  assert.equal((await save({ detail: 1, freq: "3" })).freq, 3);
  assert.equal((await save({ detail: 1, freq: 1 })).msg, "저장했습니다. 다음 발송부터 적용됩니다.");
  assert.equal(freqOf("a@example.com"), 1);
});

test("받는 횟수: the signup form and the manage page show the choice in plain words; daytime mail is promised only when there is something new", async () => {
  const env = makeEnv({ vars: VARS });
  const a = await (await call(env, "/alerts")).text();
  assert.ok(a.includes("<legend>받는 횟수</legend>") && a.includes('name="freq" value="1" checked') && a.includes('name="freq" value="3" >'), "default is once a day");
  assert.ok(a.includes("하루 1번 (아침 7시)") && a.includes("하루 3번 (아침 7시 + 낮 12시·오후 4시, 새 소식이 있을 때만)") && a.includes(FREQ_HINT));
  assert.ok(a.includes("하루 3번 받기") && a.includes("으로 고르면 낮 12시와 오후 4시 무렵에도"), "ALERT_GETS line and FAQ line");
  for (const t of [FREQ_LABEL[1], FREQ_LABEL[3], FREQ_HINT, DAY_NOTE, ...ALERT_GETS.map((g) => g.html)]) assert.ok(!/실시간|예측|추천|정각|즉시/.test(t), t);
  assert.ok(FREQ_HINT.includes("있을 때만") && FREQ_HINT.includes("늦어질 수 있습니다"));
  // 몫이 모자라면 낮 메일이 다음 발송으로 넘어간다는 것을 입력 칸과 FAQ 에 그대로 적는다
  const CAP = "받는 분이 많은 날에는 낮 메일이 다음 발송(오후 4시 또는 다음 날 아침 7시)으로 넘어갈 수 있습니다.";
  assert.ok(FREQ_HINT.includes(CAP) && a.split(CAP).length - 1 === 3, "form hint, FAQ and the FAQ's structured data");
  assert.ok(/참가자격을 판별하는 구독[^\n]*10통 안팎/.test(read("README.md")) && read("README.md").includes("day_cursor"));

  const id = "b".repeat(32);
  env.DB.q("INSERT INTO subs (id,email,keywords,confirmed,paid_until,created_at,freq,last_sent,day_sent) VALUES (?,?,?,1,?,?,3,?,?)", id, "b@example.com", "청소",
    new Date(Date.now() + 20 * 864e5).toISOString(), new Date().toISOString(), "2026-12-14T22:00:00.000Z", "2026-12-16T03:00:00.000Z");
  let h = await (await call(env, `/manage/${id}`)).text();
  assert.ok(h.includes('name="freq" value="3" checked') && !h.includes('name="freq" value="1" checked'));
  assert.ok(h.includes('<span id="freq-now">받는 횟수: 하루 3번 (아침 7시 + 낮 12시·오후 4시, 새 소식이 있을 때만)</span>') && h.includes("마지막 메일 12-16"), "current choice and the latest mail of either kind");
  env.DB.q("UPDATE subs SET freq=1 WHERE id=?", id);
  h = await (await call(env, `/manage/${id}`)).text();
  assert.ok(h.includes('name="freq" value="1" checked') && h.includes('<span id="freq-now">받는 횟수: 하루 1번 (아침 7시)</span>'));
  // 저장한 뒤 상태 줄을 화면에서 바로 바꾼다: 끝 문장의 두 가지 글이 화면에 들어 있고, 스크립트가 그 칸을 고친다
  assert.ok(h.includes(`<span id="freq-next" data-n1="${FREQ_NEXT[1]}" data-n3="${FREQ_NEXT[3]}">${FREQ_NEXT[1]}</span>`));
  assert.ok(APP_JS.includes('$("freq-now")') && APP_JS.includes('$("freq-next")') && APP_JS.includes('getAttribute("data-n" + (data.freq === 3 ? 3 : 1))') && /r\.ok && !isNew && fck/.test(APP_JS));
  assert.ok(!/정각|즉시|실시간/.test(FREQ_NEXT[1] + FREQ_NEXT[3]));
  // 잠시 멈추기는 낮 메일도 함께 쉰다: '아침 메일만'이라고 적지 않는다
  assert.ok(h.includes("알림 메일(아침·낮)을 30일 쉽니다") && !h.includes("아침 메일만"));
  const u = await (await call(env, `/unsubscribe/${id}`)).text();
  assert.ok(u.includes("알림 메일(아침·낮)을 30일 쉽니다") && !u.includes("아침 메일만"));
  env.DB.q("UPDATE subs SET paused_until=? WHERE id=?", new Date(Date.now() + 5 * 864e5).toISOString(), id);
  h = await (await call(env, `/manage/${id}`)).text();
  assert.ok(h.includes("<b>알림 메일을 잠시 멈춘 상태입니다</b>") && !h.includes("아침 메일을 잠시"));
});

// ---------------------------------------------------------------- 크론
test("cron '0 3,7 * * *' runs only the day send: no collection, no report, no cleanup, no once-a-day notices", async () => {
  assert.equal(DAY_CRON, "0 3,7 * * *");
  const crons = JSON.parse(read("wrangler.toml").match(/^crons = (\[.*\])\s*$/m)[1]);
  assert.ok(crons.includes(DAY_CRON) && crons.length <= 5 && new Set(crons).size === crons.length, "its own cron expression, spelled exactly like DAY_CRON (5 triggers at most on the free plan)");

  const env = makeEnv({ vars: { ...VARS, KAKAO_MOCK: "1", GOOGLE_MOCK: "1", AI_MOCK: "1" }, files: true });
  const now = new Date();
  addSub(env, "three", "three@example.com", { freq: 3, last_sent: before(now, 5).toISOString() });
  addSub(env, "one", "one@example.com", { last_sent: before(now, 5).toISOString() });
  addBid(env, "N1", "청사 청소 용역", before(now), { clse: kst(new Date(now.getTime() + 9 * 864e5)) });
  const ctx = makeCtx();
  await worker.scheduled({ cron: DAY_CRON, scheduledTime: Date.now() }, env, ctx);
  await ctx.done();
  assert.deepEqual(env.DB.q("SELECT to_email, subject FROM outbox"), [{ to_email: "three@example.com", subject: "[입찰알리미 낮 소식] 청사 청소 용역" }]);
  assert.equal(env.DB.q("SELECT COUNT(*) AS n FROM bids")[0].n, 1, "no collection (the mock sync would add notices)");
  assert.equal(env.DB.q("SELECT COUNT(*) AS n FROM daily")[0].n, 0, "no daily report");
  assert.deepEqual(env.DB.q("SELECT k FROM meta WHERE k IN ('has','top_licenses','last_expiry_notice','last_sync')"), []);
  assert.deepEqual(env.DB.q("SELECT area FROM logs"), [{ area: "digest-day" }]);
  assert.deepEqual(env.DB.q("SELECT COUNT(*) AS n FROM api_usage")[0], { n: 0 }, "collect.hourly did not run");

  // 사이트 주소가 없으면 (아침 메일과 같이) 보내지 않고 설정 오류로 남긴다
  const bare = makeEnv({ vars: { SITE_URL: "", EMAIL_MOCK: "0", G2B_MOCK: "0" } });
  addSub(bare, "three", "three@example.com", { freq: 3 });
  const ctx2 = makeCtx();
  await worker.scheduled({ cron: DAY_CRON, scheduledTime: Date.now() }, bare, ctx2);
  await ctx2.done();
  assert.equal(bare.DB.q("SELECT COUNT(*) AS n FROM outbox")[0].n, 0);
  assert.ok(errors(bare).some((e) => e.area === "config" && e.msg.includes("낮 메일")));
});
