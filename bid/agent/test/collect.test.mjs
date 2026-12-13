// 수집 작업 (공용 코드 src/collect 를 그대로 쓴다): 백필 적응형 창, 할당량 멈춤, 활용신청 안 됨, 기관 출처, 투찰업체, 통계
import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setup, runOne } from "./helpers.mjs";
import { loadShared, sharedDir, codeHash } from "../lib/shared.mjs";
import { sqliteAvailable } from "../lib/mirror.mjs";

const shared = await loadShared(sharedDir());
const g2bJson = (items, total = items.length, code = "00", msg = "정상") => JSON.stringify({ response: { header: { resultCode: code, resultMsg: msg }, body: { items, totalCount: total, numOfRows: 999, pageNo: 1 } } });
const res = (text, status = 200) => ({ status, text: async () => text });
const parseStamp = (s) => new Date(`${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}T${s.slice(8, 10)}:${s.slice(10, 12)}:00+09:00`);

test("공용 코드를 찾고 해시를 만든다", () => {
  assert.ok(shared, "src/collect 를 읽어야 한다");
  assert.match(codeHash(sharedDir()), /^[a-f0-9]{64}$/);
});

test("backfill_g2b: 창이 크면 나눠서 받고 행을 보낸다 (+ 로컬 사본)", { skip: !shared }, async () => {
  const calls = [];
  const fetchImpl = async (url) => {
    const u = new URL(url);
    calls.push(u.pathname.split("/").pop());
    const a = parseStamp(u.searchParams.get("inqryBgnDt")), b = parseStamp(u.searchParams.get("inqryEndDt"));
    const days = (b - a) / 864e5;
    if (days > 2) return res(g2bJson([], 50000));
    const d = u.searchParams.get("inqryBgnDt").slice(0, 8);
    const item = { bidNtceNo: `R26BK${d}`, bidNtceOrd: "000", bidNtceNm: `시험 공고 ${d}`, ntceInsttNm: "시험기관", dminsttNm: "시험수요기관", dminsttCd: "1234567", bidNtceDt: `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)} 10:00:00`, bidClseDt: "2099-01-01 10:00:00", presmptPrce: "100000000" };
    return res(g2bJson([item], 1));
  };
  const h = await setup({ shared, fetchImpl });
  try {
    h.fw.addJob("backfill_g2b", { service: "bid", kind: "servc", ym: "2026-11" });
    const r = await runOne(h.agent);
    assert.equal(r.ok, true, JSON.stringify(h.fw.failed));
    const res0 = h.fw.completed[0].body.result;
    assert.ok(res0.splits > 0, "창을 나눴다");
    assert.ok(res0.rows.notices >= 28, JSON.stringify(res0));
    assert.ok(res0.rows.bids >= 28, "마감 전 공고는 bids 에도");
    const tables = new Set(h.fw.rows.map((x) => x.table));
    assert.deepEqual([...tables].sort(), ["bids", "notices"]);
    for (const batch of h.fw.rows) assert.ok(batch.rows.length <= 200);
    assert.ok(calls.every((c) => c === "getBidPblancListInfoServc02"));
    if (await sqliteAvailable()) assert.ok((await h.agent.mirror()).statsMonth("2026-11").length > 0, "로컬 사본에 들어갔다");
  } finally { await h.close(); }
});

test("backfill_g2b: 할당량을 못 받으면 멈추고 다시 시도로 실패", { skip: !shared }, async () => {
  let n = 0;
  const fetchImpl = async () => { n++; return res(g2bJson([], 0)); };
  const h = await setup({ shared, fetchImpl });
  try {
    h.fw.quotaLeft = 2;
    h.fw.addJob("backfill_g2b", { service: "bid", kind: "thng", ym: "2026-10" });
    await runOne(h.agent);
    assert.equal(h.fw.completed.length, 0);
    assert.equal(h.fw.failed.length, 1);
    assert.equal(h.fw.failed[0].body.retryable, true);
    assert.match(h.fw.failed[0].body.error, /한도/);
    assert.equal(n, 2, "한도만큼만 불렀다");
  } finally { await h.close(); }
});

test("backfill_g2b: 활용신청 안 된 서비스는 완료(not_enabled) + 하루 한 번 경고", { skip: !shared }, async () => {
  const fetchImpl = async () => res("<OpenAPI_ServiceResponse><cmmMsgHeader><returnAuthMsg>SERVICE_KEY_IS_NOT_REGISTERED_ERROR</returnAuthMsg><returnReasonCode>30</returnReasonCode></cmmMsgHeader></OpenAPI_ServiceResponse>");
  const h = await setup({ shared, fetchImpl });
  try {
    h.fw.addJob("backfill_g2b", { service: "cntrct", kind: "servc", ym: "2026-10" });
    h.fw.addJob("backfill_g2b", { service: "cntrct", kind: "thng", ym: "2026-10" });
    await runOne(h.agent);
    await runOne(h.agent);
    assert.equal(h.fw.failed.length, 0);
    assert.equal(h.fw.completed.length, 2);
    assert.equal(h.fw.completed[0].body.result.not_enabled, true);
    assert.equal(h.agent.warnOnce("ne:cntrct", "x"), false, "오늘 이미 경고함");
  } finally { await h.close(); }
});

test("collect_agency: 꺼진 출처는 건너뛰고, 켜진 출처는 접두어 붙은 행을 보낸다", { skip: !shared?.agency }, async () => {
  const fetchImpl = async () => res(g2bJson([{ bidNum: "2026-0001", bidName: "LH 시험 공고", tndrbidRegDt: "2026-12-07 10:00:00", rcptEndDtm: "2099-01-01 10:00:00" }], 1));
  const h = await setup({ shared, fetchImpl });
  try {
    h.fw.addJob("collect_agency", { source: "lh", day: "2026-12-07" });
    await runOne(h.agent);
    assert.equal(h.fw.completed[0].body.result.skipped, true);
    h.fw.settings.agency_sources = ["lh", "kwater", "self"];
    await h.agent.hello();
    h.fw.addJob("collect_agency", { source: "lh", day: "2026-12-07" });
    await runOne(h.agent);
    const r = h.fw.completed[1].body.result;
    assert.equal(r.items, 1);
    for (const b of h.fw.rows.filter((x) => x.type === "collect_agency")) for (const row of b.rows) { assert.equal(row.src, "lh"); assert.ok(row.id.startsWith("lh:")); }
    h.fw.addJob("collect_agency", { source: "kwater" });
    await runOne(h.agent);
    assert.equal(h.fw.completed[2].body.result.skipped, true, "수자원공사 계약은 범위 밖");
    // self: inbox 의 CSV
    h.fw.addJob("collect_agency", { source: "self" });
    await runOne(h.agent);
    assert.equal(h.fw.completed[3].body.result.not_ready, true);
    mkdirSync(join(h.cfg.DATA_DIR, "inbox"), { recursive: true });
    writeFileSync(join(h.cfg.DATA_DIR, "inbox", "self.csv"), "공고번호,공고명,공고기관,업무구분,공고일시\nA-1,자체 시험 공고,시험공사,용역,2026-12-07 09:00:00\n");
    h.fw.addJob("collect_agency", { source: "self" });
    await runOne(h.agent);
    assert.equal(h.fw.completed[4].body.result.rows, 1);
  } finally { await h.close(); }
});

test("collect_bidders: 개찰 목록 → 순위 행 + 수집 범위 기록, 한도 cap", { skip: !shared }, async () => {
  const fetchImpl = async (url) => {
    const u = new URL(url);
    const op = u.pathname.split("/").pop();
    if (op.startsWith("getOpengResultListInfo") && u.searchParams.get("inqryBgnDt")) {
      if (!op.endsWith("Servc")) return res(g2bJson([], 0));
      return res(g2bJson([1, 2, 3].map((i) => ({ bidNtceNo: `R26BK00${i}`, bidNtceOrd: "000", bidNtceNm: `공고 ${i}`, opengDt: `2026-12-07 1${i}:00:00`, progrsDivCdNm: i === 3 ? "유찰" : "개찰완료" })), 3));
    }
    if (op === "getOpengResultListInfoOpengCompt") return res(g2bJson([1, 2, 12].map((rank) => ({ opengRank: String(rank), prcbdrBizno: `12345678${String(rank).padStart(2, "0")}`, prcbdrNm: `업체${rank}`, bidprcAmt: "1000", bidprcrt: "88.1" })), 3));
    if (op === "getOpengResultListInfoFailing") return res(g2bJson([{ nobidRsn: "참가자 없음" }], 1));
    return res(g2bJson([], 0));
  };
  const h = await setup({ shared, fetchImpl });
  try {
    h.fw.addJob("collect_bidders", { day: "2026-12-07", cap: 3, mode: "daily" });
    const r = await runOne(h.agent);
    assert.equal(r.ok, true, JSON.stringify(h.fw.failed));
    const out = h.fw.completed[0].body.result;
    assert.equal(out.opened, 3);
    assert.equal(out.covered, 2, "cap 3 호출 = 유찰 1건(순위+사유) + 1건");
    assert.equal(out.events, 1);
    assert.equal(h.fw.rows.find((x) => x.table === "bid_events").rows[0].detail, "참가자 없음");
    assert.equal(out.stopped, "cap");
    const bidders = h.fw.rows.filter((x) => x.table === "bidders").flatMap((x) => x.rows);
    assert.ok(bidders.every((b) => b.rank <= 10), "10위까지만");
    assert.equal(h.fw.rows.filter((x) => x.table === "bidder_coverage").flatMap((x) => x.rows).length, 2);
  } finally { await h.close(); }
});

test("compute_stats: 로컬 사본으로 월 통계를 만든다", { skip: !(await sqliteAvailable()) }, async () => {
  const h = await setup({ shared });
  try {
    const m = await h.agent.mirror();
    m.putNotices([{ id: "A-000", kind: "용역", org_cd: "111", category: "SW", ntce_dt: "2026-11-03 10:00:00" }]);
    m.putAwards([{ id: "A-000-1", no: "A", ord: "000", kind: "용역", org_cd: "111", org: "기관", category: "SW", openg_dt: "2026-11-10 10:00:00", prtcpt_n: 5, winner_bizno: "1234567890", winner_nm: "가나다", amt: 1000, rate: 88.5, status: "awarded" }]);
    h.fw.addJob("compute_stats", { yms: ["2026-11", "2026-09"] });
    await runOne(h.agent);
    const r = h.fw.completed[0].body.result;
    assert.ok(r.stats_rows >= 3);
    assert.equal(r.companies, 1);
    assert.deepEqual(r.empty_months, ["2026-09"]);
    const comp = h.fw.rows.find((x) => x.table === "companies").rows[0];
    assert.equal(comp.bizno, "1234567890");
  } finally { await h.close(); }
});

test("compute_stats: 기관-업체 수주 집중도 행을 함께 만든다 (최근 3년, 낙찰 3건 이상)", { skip: !(await sqliteAvailable()) }, async () => {
  const h = await setup({ shared });
  try {
    const m = await h.agent.mirror();
    const y = new Date().getUTCFullYear();
    const award = (i, o = {}) => ({ id: `C-${i}`, no: `C${i}`, ord: "000", kind: "용역", org_cd: "222", org: "다라시청", category: "SW", openg_dt: `${y - (i % 3)}-03-0${i % 9 + 1} 10:00:00`,
      prtcpt_n: 1, winner_bizno: "1234567890", winner_nm: "(주)가나다", amt: 50000000, rate: 99.5, status: "awarded", ...o });
    m.putAwards([award(1), award(2), award(3), award(4, { winner_bizno: "9999999999", winner_nm: "(주)한번", prtcpt_n: 3 }), award(5, { openg_dt: `${y - 6}-01-01 10:00:00` })]);
    h.fw.addJob("compute_stats", { yms: ["2026-11"] });
    await runOne(h.agent);
    const r = h.fw.completed[0].body.result;
    assert.equal(r.concentration, 1);
    const row = h.fw.rows.find((x) => x.table === "concentration").rows[0];
    assert.equal(row.bizno, "1234567890"); assert.equal(row.wins, 3); assert.equal(row.org_awards, 4); assert.equal(row.sole, 3);
    assert.match(row.run, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(row.score >= 50, String(row.score));
  } finally { await h.close(); }
});

test("compute_stats: 발주기관 분석은 바뀐 줄만 보내고, 빠진 기관은 awards=0 으로 지운다", { skip: !(await sqliteAvailable()) }, async () => {
  const h = await setup({ shared });
  try {
    const m = await h.agent.mirror();
    const y = new Date().getUTCFullYear();
    const award = (i, o = {}) => ({ id: `O-${i}`, no: `O${i}`, ord: "000", kind: "용역", org_cd: "555", org: "마바시청", category: "SW", openg_dt: `${y}-02-0${(i % 8) + 1} 10:00:00`,
      prtcpt_n: 2, winner_bizno: "1234567890", winner_nm: "(주)가나다", amt: 1000, rate: 88, status: "awarded", ...o });
    m.putAwards([award(1), award(2), award(3), award(4, { status: "nobid", winner_bizno: "", winner_nm: "" })]);
    h.fw.addJob("compute_stats", { yms: ["2026-11"] });
    await runOne(h.agent);
    const first = h.fw.rows.filter((x) => x.table === "org_profile").flatMap((x) => x.rows);
    assert.deepEqual(first.map((r) => r.kind).sort(), ["용역", "전체"]);
    const all = first.find((r) => r.kind === "전체");
    assert.equal(all.awards, 3); assert.equal(all.nobids, 1); assert.match(all.updated, /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(h.fw.completed[0].body.result.org_profile, 2);
    // 같은 자료로 한 번 더: 보낼 줄이 없다
    h.fw.rows.length = 0;
    h.fw.addJob("compute_stats", { yms: ["2026-11"] });
    await runOne(h.agent);
    assert.equal(h.fw.rows.filter((x) => x.table === "org_profile").length, 0);
    // 낙찰 하나가 빠지면 3건 미만 → 두 줄 모두 awards=0
    m.db.prepare("DELETE FROM awards WHERE id='O-3'").run();
    h.fw.addJob("compute_stats", { yms: ["2026-11"] });
    await runOne(h.agent);
    const gone = h.fw.rows.filter((x) => x.table === "org_profile").flatMap((x) => x.rows);
    assert.deepEqual(gone.map((r) => [r.kind, r.awards]).sort(), [["용역", 0], ["전체", 0]]);
  } finally { await h.close(); }
});
