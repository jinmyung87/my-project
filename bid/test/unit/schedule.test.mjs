// [출시 5] 입찰 일정: 일정표, 달력 파일(RFC 5545) 형식과 시간 변환, 서류함 다시 알림 규칙
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseKst, timelineOf, ddayOf, remindersOf, icsOf, foldLine, eventsOfBid, REMIND, BASIS_REG_EST, ICS_NOTE } from "../../src/features/schedule.js";

const bytes = (s) => new TextEncoder().encode(s).length;
const BS = String.fromCharCode(92); // 역슬래시 한 글자
const BID = { id: "R26BK001-000", no: "R26BK001", name: "청사 청소 용역", dminstt: "가나구청", src: "g2b", clse_dt: "2026-12-22 18:00:00", openg_dt: "2026-12-23 11:00:00",
  qual: JSON.stringify({ qlfctDt: "2026-12-21 18:00:00" }), raw: JSON.stringify({ bidBeginDt: "2026-12-15 09:00:00", dcmtgOprtnDt: "2026-12-16 14:00:00", dcmtgOprtnPlce: "구청 3층; 회의실" }) };

test("parseKst: KST string -> UTC ms; date-only is all-day; bad dates rejected", () => {
  assert.equal(parseKst("2026-12-22 18:00:00").ms, Date.UTC(2026, 11, 22, 9, 0, 0));
  assert.equal(parseKst("2026-12-22 08:30").ms, Date.UTC(2026, 11, 21, 23, 30, 0), "before 09:00 KST falls on the previous UTC day");
  assert.deepEqual({ ...parseKst("2026-12-22") }, { ms: Date.UTC(2026, 11, 21, 15), day: "2026-12-22", hm: "", allDay: true });
  for (const bad of ["", null, "2026-02-30 10:00", "2026-13-01", "20261222", "2026-12-22 25:00", "x"]) assert.equal(parseKst(bad), null, String(bad));
});

test("timelineOf: registered values in time order, with basis; nothing invented", () => {
  const tl = timelineOf(BID);
  assert.deepEqual(tl.map((t) => t.k), ["begin", "brief", "reg", "close", "open"]);
  assert.deepEqual(tl.map((t) => t.at), ["2026-12-15 09:00", "2026-12-16 14:00", "2026-12-21 18:00", "2026-12-22 18:00", "2026-12-23 11:00"]);
  assert.ok(tl.every((t) => !t.est && t.basis === "공고에 등록된 값"));
  assert.equal(tl.find((t) => t.k === "brief").place, "구청 3층; 회의실");
  assert.deepEqual(timelineOf({}), []);
  assert.deepEqual(timelineOf({ clse_dt: "엉뚱한 값", raw: "{broken" }), []);
});

test("timelineOf: missing 등록마감 -> estimated as the day before 투찰 마감, labelled, all-day, g2b only", () => {
  const tl = timelineOf({ ...BID, qual: null, raw: null });
  const reg = tl.find((t) => t.k === "reg");
  assert.deepEqual({ at: reg.at, est: reg.est, allDay: reg.allDay, basis: reg.basis }, { at: "2026-12-21", est: true, allDay: true, basis: BASIS_REG_EST });
  assert.match(BASIS_REG_EST, /추정/);
  assert.match(BASIS_REG_EST, /공고문에서 확인/);
  // raw 의 값도 등록된 값으로 쓴다
  assert.equal(timelineOf({ ...BID, qual: null, raw: { bidQlfctRgstDt: "2026-12-20 17:00" } }).find((t) => t.k === "reg").est, false);
  // 다른 기관 공고에는 나라장터의 통상 기준을 적용하지 않는다
  assert.equal(timelineOf({ ...BID, qual: null, raw: null, src: "lh" }).some((t) => t.k === "reg"), false);
});

test("ddayOf", () => {
  const now = new Date("2026-12-19T03:00:00Z"); // KST 12-19 12:00
  const tl = timelineOf(BID);
  assert.equal(ddayOf(tl.find((t) => t.k === "close"), now), "D-3");
  assert.equal(ddayOf(tl.find((t) => t.k === "begin"), now), "지남");
  assert.equal(ddayOf({ day: "2026-12-19", allDay: false, ms: now.getTime() + 60e3 }, now), "오늘");
  assert.equal(ddayOf({ day: "2026-12-19", allDay: false, ms: now.getTime() - 60e3 }, now), "지남");
});

test("icsOf: CRLF, 75-octet folding without cutting a character, UTC times, escaping, CANCELLED", () => {
  const now = new Date("2026-12-19T03:00:00Z");
  const ics = icsOf(eventsOfBid({ ...BID, name: "가".repeat(60) + ", 세미콜론; 역슬래시\\ 포함" }, { origin: "https://bid.example" }), { name: "달력, 이름", now, host: "bid.example" });
  assert.ok(ics.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n") && ics.endsWith("END:VCALENDAR\r\n"));
  assert.ok(!/[^\r]\n/.test(ics) && !/\r[^\n]/.test(ics), "every line break is CRLF");
  const phys = ics.split("\r\n");
  assert.ok(phys.every((l) => bytes(l) <= 75), "no physical line over 75 octets");
  assert.ok(phys.some((l) => l.startsWith(" ")), "long lines are folded");
  const unfolded = ics.replace(/\r\n /g, "");
  assert.ok(unfolded.includes("가".repeat(60)), "folding does not break multi-byte characters");
  assert.ok(unfolded.includes("X-WR-CALNAME:달력\\, 이름"));
  assert.ok(unfolded.includes(BS + ", 세미콜론" + BS + "; 역슬래시" + BS + BS + " 포함"));
  assert.equal((unfolded.match(/BEGIN:VEVENT/g) || []).length, 5);
  // 투찰 마감 18:00 KST = 09:00 UTC. 마감은 그 시각에 끝나는 30분
  const close = unfolded.split("BEGIN:VEVENT").find((v) => v.includes("UID:R26BK001-close@bid.example"));
  assert.ok(close.includes("DTSTART:20261222T083000Z") && close.includes("DTEND:20261222T090000Z"));
  assert.ok(close.includes("SUMMARY:투찰 마감 18:00 · ") && close.includes("STATUS:CONFIRMED") && close.includes("DTSTAMP:20261219T030000Z"));
  assert.ok(close.includes("URL:https://bid.example/bid/R26BK001-000"));
  assert.ok(close.includes(ICS_NOTE.replace(/,/g, "\\,")) && /참고용/.test(ICS_NOTE));
  // 개찰 11:00 KST = 02:00 UTC. 시작 일정은 그 시각부터 30분
  const open = unfolded.split("BEGIN:VEVENT").find((v) => v.includes("-open@"));
  assert.ok(open.includes("DTSTART:20261223T020000Z") && open.includes("DTEND:20261223T023000Z"));
  assert.ok(unfolded.includes("LOCATION:구청 3층" + BS + "; 회의실"));
  assert.ok(!/예측|추천|낙찰 확률/.test(unfolded));

  // 추정 등록마감은 종일 일정, 제목에 [추정]
  const est = icsOf(eventsOfBid({ ...BID, qual: null, raw: null }, { only: ["reg"] }), { now }).replace(/\r\n /g, "");
  assert.ok(est.includes("DTSTART;VALUE=DATE:20261221\r\nDTEND;VALUE=DATE:20261222") && est.includes("SUMMARY:[추정] 참가자격 등록마감 · 청사 청소 용역"));
  assert.equal((est.match(/BEGIN:VEVENT/g) || []).length, 1);
  // 취소된 공고
  const x = icsOf(eventsOfBid(BID, { only: ["close"], cancelled: true }), { now }).replace(/\r\n /g, "");
  assert.ok(x.includes("STATUS:CANCELLED") && x.includes("SUMMARY:[취소] 투찰 마감"));
  // 빈 달력도 올바른 파일
  assert.ok(icsOf([], { now }).includes("BEGIN:VCALENDAR") && !icsOf([], { now }).includes("VEVENT"));
  assert.equal(foldLine("a".repeat(75)), "a".repeat(75));
  assert.equal(foldLine("a".repeat(76)), "a".repeat(75) + "\r\n a");
});

test("remindersOf: D-3 and D-1 once each, 등록마감 전날, skipped for done/drop/cancelled/closed", () => {
  const row = (extra = {}) => ({ ...BID, status: "review", remind: 0, ...extra });
  const at = (s) => new Date(s); // UTC. 07:00 KST = 22:00Z 전날
  // 12-19 아침: 마감 12-22 → D-3
  let r = remindersOf(row(), at("2026-12-18T22:00:00Z"));
  assert.deepEqual(r, { bits: REMIND.d3, labels: ["투찰 마감 3일 전 (D-3, 12-22 18:00)"] });
  assert.deepEqual(remindersOf(row({ remind: r.bits }), at("2026-12-18T22:00:00Z")), { bits: 0, labels: [] }, "not twice");
  // 12-20 아침: D-2. 이미 보냈으면 없음, 전날 메일을 걸렀으면 오늘 보낸다. 등록마감(12-21 18:00) 전날이기도 하다
  r = remindersOf(row({ remind: REMIND.d3 }), at("2026-12-19T22:00:00Z"));
  assert.deepEqual(r, { bits: REMIND.reg, labels: ["내일 18:00 참가자격 등록마감"] });
  r = remindersOf(row(), at("2026-12-19T22:00:00Z"));
  assert.deepEqual(r.labels, ["투찰 마감 2일 전 (D-2, 12-22 18:00)", "내일 18:00 참가자격 등록마감"]);
  assert.equal(r.bits, REMIND.d3 | REMIND.reg);
  // 12-21 아침: D-1 (+ 오늘 등록마감은 전날 보냈으면 없음)
  r = remindersOf(row({ remind: REMIND.d3 | REMIND.reg }), at("2026-12-20T22:00:00Z"));
  assert.deepEqual(r, { bits: REMIND.d1 | REMIND.d3, labels: ["내일 18:00 투찰 마감 (D-1)"] });
  // 담은 날이 마감 당일이면 '오늘 마감' 한 번
  r = remindersOf(row({ qual: JSON.stringify({ qlfctDt: "2026-12-10 18:00" }) }), at("2026-12-21T22:00:00Z"));
  assert.deepEqual(r.labels, ["오늘 18:00 투찰 마감"]);
  // D-5: 아직 없음. 마감 뒤: 없음
  assert.deepEqual(remindersOf(row(), at("2026-12-16T22:00:00Z")).labels, []);
  assert.deepEqual(remindersOf(row(), at("2026-12-22T10:00:00Z")).labels, []);
  for (const extra of [{ status: "done" }, { status: "drop" }, { ntce_kind: "취소공고" }, { clse_dt: "" }])
    assert.deepEqual(remindersOf(row(extra), at("2026-12-20T22:00:00Z")), { bits: 0, labels: [] }, JSON.stringify(extra));
  // 등록마감이 추정이면 추정이라고 적는다
  r = remindersOf(row({ qual: null, raw: null, remind: REMIND.d3 }), at("2026-12-19T22:00:00Z"));
  assert.equal(r.bits, REMIND.reg);
  assert.match(r.labels[0], /추정/);
  assert.match(r.labels[0], /공고문 확인/);
});
