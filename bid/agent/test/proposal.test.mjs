// 제안서 전체 흐름 (mock 엔진): fetch_attachments → extract_text → ai_proposal(preview) → ai_proposal(draft) → 파일
import test from "node:test";
import assert from "node:assert/strict";
import { Readable } from "node:stream";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { setup, runOne } from "./helpers.mjs";
import { hwpxFixture } from "./fixtures.mjs";
import { readZip, zipGet } from "../lib/zip.mjs";

const PID = "a".repeat(32);
const BID = "R26BK0000123-000";
const netOpts = {
  lookup: async () => [{ address: "203.250.1.10", family: 4 }],
  request: (opts, cb) => {
    const routes = { "/att/rfp.hwpx": hwpxFixture(), "/att/login": Buffer.from("<!DOCTYPE html><html>로그인이 필요합니다</html>") };
    const req = { on() { return req; }, end() { setImmediate(() => { const body = routes[opts.path]; const s = Readable.from([body || Buffer.alloc(0)]); s.statusCode = body ? 200 : 404; s.headers = {}; cb(s); }); } };
    return req;
  },
};
const profile = { company: { name: "예시정보시스템" }, records: [{ id: 1, title: "시험 유지관리", org: "시험기관", year: 2025 }] };

test("제안서: 첨부 → 글 → 미리보기 → 초안 → 파일 (mock 엔진)", async () => {
  const h = await setup({ netOpts, defender: async () => ({ ok: true, available: true, detail: "깨끗함" }) });
  try {
    h.fw.bids[BID] = { id: BID, attach: JSON.stringify([{ n: "제안요청서.hwpx", u: "https://www.g2b.go.kr/att/rfp.hwpx" }, { n: "공고문.pdf", u: "https://www.g2b.go.kr/att/login" }, { n: "외부.hwp", u: "https://evil.example.com/a.hwp" }]) };
    h.fw.proposals[PID] = { proposal: { bid_id: BID, profile_snap: JSON.stringify(profile), options: JSON.stringify({ length_scale: 1.0, notes: "담당 홍길동 팀장 010-1111-2222" }), uploads: JSON.stringify([{ key: `upl/${PID}/1.hwpx`, name: "추가자료.hwpx", ext: "hwpx", scan: "pending" }]), status: "approved" }, bid: h.fw.bids[BID] };
    h.fw.files.set(`upl/${PID}/1.hwpx`, hwpxFixture());

    // 1) 첨부
    h.fw.addJob("fetch_attachments", { bid_id: BID, proposal_id: PID });
    assert.equal((await runOne(h.agent)).ok, true, JSON.stringify(h.fw.failed));
    const att = h.fw.rows.filter((x) => x.table === "attachments").flatMap((x) => x.rows);
    const st = Object.fromEntries(att.map((r) => [r.name, r]));
    assert.equal(st["제안요청서.hwpx"].status, "fetched");
    assert.equal(st["제안요청서.hwpx"].file_key, `att/${BID}/1.hwpx`);
    assert.equal(st["공고문.pdf"].error, "failed: not a file");
    assert.equal(st["외부.hwp"].status, "blocked");
    assert.ok(h.fw.files.has(`att/${BID}/1.hwpx`));

    // 2) 글 뽑기 (업로드 + 첨부)
    h.fw.addJob("extract_text", { bid_id: BID, proposal_id: PID });
    assert.equal((await runOne(h.agent)).ok, true, JSON.stringify(h.fw.failed));
    const rfp = h.fw.files.get(`txt/${BID}/rfp.md`).toString("utf8");
    assert.match(rfp, /# \[업로드\] 추가자료\.hwpx/);
    assert.match(rfp, /\| 정기점검 \| 월 1회 \|/);

    // 3) 미리보기
    h.fw.addJob("ai_proposal", { proposal_id: PID, phase: "preview" });
    assert.equal((await runOne(h.agent)).ok, true, JSON.stringify(h.fw.failed));
    const pv = h.fw.proposalUpdates.find((u) => u.body.status === "preview_ready");
    assert.ok(pv, "preview_ready 보고");
    assert.equal(pv.body.preview.chapters.length, 2);
    assert.ok(JSON.stringify(pv.body.preview).length < 512 * 1024);
    assert.ok(pv.body.job_id, "job_id 를 같이 보낸다");
    assert.ok(h.fw.files.has(`prop/${PID}/state.md`));

    // 4) 초안
    h.fw.addJob("ai_proposal", { proposal_id: PID, phase: "draft" });
    assert.equal((await runOne(h.agent)).ok, true, JSON.stringify(h.fw.failed));
    const done = h.fw.proposalUpdates.find((u) => u.body.status === "done");
    assert.ok(done, "done 보고");
    const names = done.body.files.map((f) => f.name).sort();
    assert.deepEqual(names, ["deck.md", "draft.md", "proposal.docx", "qna.md", "trace.xlsx"]);
    for (const f of done.body.files) { assert.equal(f.key, `prop/${PID}/${f.name}`); assert.ok(h.fw.files.has(f.key)); }
    const doc = zipGet(readZip(h.fw.files.get(`prop/${PID}/proposal.docx`)), "word/document.xml").toString("utf8");
    assert.match(doc, /근거 없음: 37%/, "지어낸 숫자를 표시한다");
    assert.ok(!doc.includes("example.com"), "허용 안 된 링크는 지운다");
    assert.match(doc, /요구사항 추적표/);
    const md = h.fw.files.get(`prop/${PID}/draft.md`).toString("utf8");
    assert.match(md, /AI 초안 – 검토 전 제출 금지/);
    assert.match(md, /시험용 가짜 결과/, "mock 엔진 결과는 파일에도 시험용이라고 적는다");
    assert.match(doc, /시험용/);
    const comp = h.fw.completed.at(-1).body;
    assert.ok(comp.result.flagged >= 1);
    assert.ok(!existsSync(join(h.cfg.WORK_DIR, h.fw.completed.at(-1).id)), "작업 폴더를 지운다");
  } finally { await h.close(); }
});

test("제안서: Worker 에 제안서 정보 API 가 없어도 로컬 기록으로 이어 간다", async () => {
  const h = await setup({ netOpts, defender: async () => ({ ok: false, available: false, detail: "없음" }) });
  try {
    h.fw.bids[BID] = { id: BID, attach: JSON.stringify([{ n: "제안요청서.hwpx", u: "https://www.g2b.go.kr/att/rfp.hwpx" }]) };
    h.fw.files.set(`upl/${PID}/1.pdf`, Buffer.from("%PDF-1.4 x"));
    h.fw.addJob("extract_text", { bid_id: BID, proposal_id: PID });
    assert.equal((await runOne(h.agent)).ok, true, JSON.stringify(h.fw.failed));
    const res = h.fw.completed.at(-1).body.result;
    assert.ok(res.notes.some((n) => /백신 검사를 할 수 없어/.test(n)), "검사 못 한 업로드는 읽지 않는다");
    assert.ok(existsSync(join(h.cfg.DATA_DIR, "proposals", PID, "link.json")));
    h.fw.addJob("ai_proposal", { proposal_id: PID, phase: "preview" });
    assert.equal((await runOne(h.agent)).ok, true, JSON.stringify(h.fw.failed));
    assert.ok(h.fw.proposalUpdates.some((u) => u.body.status === "preview_ready"));
  } finally { await h.close(); }
});

test("제안서: 사용자가 취소하면 멈추고 완료를 보내지 않는다", async () => {
  const h = await setup({ netOpts });
  try {
    const { mkdirSync, writeFileSync } = await import("node:fs");
    const d = join(h.cfg.DATA_DIR, "proposals", PID);
    mkdirSync(d, { recursive: true });
    writeFileSync(join(d, "rfp.md"), "# 제안요청서\n월 1회 정기점검");
    h.fw.canceledProposals.add(PID);
    h.fw.addJob("ai_proposal", { proposal_id: PID, phase: "preview" });
    const r = await runOne(h.agent);
    assert.equal(r.canceled, true);
    assert.equal(h.fw.completed.length, 0);
    assert.equal(h.fw.failed.length, 0);
  } finally { await h.close(); }
});

test("제안서: 읽을 문서가 없으면 '직접 올려 주세요' 로 실패", async () => {
  const h = await setup({ netOpts });
  try {
    h.fw.bids[BID] = { id: BID, attach: JSON.stringify([{ n: "공고문.pdf", u: "https://www.g2b.go.kr/att/login" }]) };
    h.fw.addJob("extract_text", { bid_id: BID });
    await runOne(h.agent);
    assert.equal(h.fw.failed.length, 1);
    assert.match(h.fw.failed[0].body.error, /제안요청서를 직접 올려 주세요/);
    assert.equal(h.fw.failed[0].body.retryable, false);
  } finally { await h.close(); }
});

test("제안서: 엔진이 없으면 이유를 적고 실패", async () => {
  const h = await setup({ netOpts });
  try {
    h.fw.settings.ai_engine = "api"; // 키 없음
    const { mkdirSync, writeFileSync } = await import("node:fs");
    const d = join(h.cfg.DATA_DIR, "proposals", PID);
    mkdirSync(d, { recursive: true });
    writeFileSync(join(d, "rfp.md"), "# 제안요청서");
    h.fw.addJob("ai_proposal", { proposal_id: PID, phase: "preview" });
    await runOne(h.agent);
    assert.equal(h.fw.failed.length, 1);
    assert.match(h.fw.failed[0].body.error, /AI 엔진이 없습니다/);
    assert.ok(h.fw.proposalUpdates.some((u) => u.body.status === "failed"));
  } finally { await h.close(); }
});
