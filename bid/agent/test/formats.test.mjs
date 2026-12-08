import test from "node:test";
import assert from "node:assert/strict";
import zlib from "node:zlib";
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { readZip, writeZip, safeEntryName, safeJoin, ZipError, zipGet } from "../lib/zip.mjs";
import { checkMagic, detectType } from "../lib/magic.mjs";
import { extractHwpx } from "../extract/hwpx.mjs";
import { extractHwp5 } from "../extract/hwp5.mjs";
import { extractAttachment, buildRfpMd } from "../extract/index.mjs";
import { buildDocx, WATERMARK, mdToBlocks } from "../lib/docx.mjs";
import { buildXlsx } from "../lib/xlsx.mjs";
import { hwpxFixture, hwp5Fixture, garbagePdf } from "./fixtures.mjs";
import { tmp } from "./helpers.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const code = (fn) => { try { fn(); return "ok"; } catch (e) { return e instanceof ZipError ? e.code : `other:${e.message}`; } };

test("ZIP: 경로 탈출(zip slip) 이름을 거절한다", () => {
  for (const bad of ["../x.txt", "a/../../x", "/etc/passwd", "C:\\win\\x", "a\\..\\..\\x"]) assert.equal(safeEntryName(bad), null, bad);
  assert.equal(safeEntryName("가/나.hwp"), "가/나.hwp");
  assert.throws(() => safeJoin("C:\\work\\job", "../evil.txt"), ZipError);
});

test("ZIP: 항목 수, 압축률, 전체 크기 한도", () => {
  const many = writeZip(Array.from({ length: 12 }, (_, i) => ({ name: `f${i}.txt`, data: "x" })));
  assert.equal(code(() => readZip(many, { maxEntries: 10 })), "entries");
  const bomb = writeZip([{ name: "zeros.txt", data: Buffer.alloc(2 * 1024 * 1024) }]);
  assert.equal(code(() => readZip(bomb)), "ratio");
  const big = writeZip([{ name: "a.bin", data: Buffer.alloc(3000, 1), store: true }, { name: "b.bin", data: Buffer.alloc(3000, 1), store: true }]);
  assert.equal(code(() => readZip(big, { maxTotal: 5000 })), "total");
});

test("ZIP: UTF-8 표시가 없으면 이름을 CP949 로 읽는다", () => {
  const cp949 = Buffer.from([0xc1, 0xa6, 0xbe, 0xc8, 0xbf, 0xe4, 0xc3, 0xbb, 0xbc, 0xad, 0x2e, 0x68, 0x77, 0x70]); // "제안요청서.hwp"
  const z = readZip(writeZip([{ name: "x", nameBytes: cp949, data: "hi" }]));
  assert.equal(z.entries[0].name, "제안요청서.hwp");
  assert.equal(z.read(z.entries[0]).toString(), "hi");
});

test("ZIP: zip64 는 거절한다", () => {
  const z = writeZip([{ name: "a.txt", data: "a" }]);
  const eocd = z.length - 22;
  const loc = Buffer.alloc(20); loc.writeUInt32LE(0x07064b50, 0);
  const z64 = Buffer.concat([z.subarray(0, eocd), loc, z.subarray(eocd)]);
  assert.equal(code(() => readZip(z64)), "zip64");
  const z2 = Buffer.from(z); z2.writeUInt16LE(0xffff, eocd + 10);
  assert.equal(code(() => readZip(z2)), "zip64");
});

test("ZIP: 안의 ZIP 은 한 단계까지만 푼다 + 위험한 이름은 막는다", async () => {
  const t = tmp();
  try {
    const inner2 = writeZip([{ name: "deep.txt", data: "깊은 곳의 글입니다 한글 내용" }]);
    const inner1 = writeZip([{ name: "inner2.zip", data: inner2 }, { name: "공고문.txt", data: "공고문 한글 본문입니다" }]);
    const outer = writeZip([{ name: "inner1.zip", data: inner1 }, { name: "../탈출.txt", data: "나쁜 파일" }, { name: "과업지시서.hwpx", data: hwpxFixture() }]);
    const r = await extractAttachment(outer, { name: "첨부.zip", sno: 1, dir: t.dir, timeoutMs: 30000 });
    const byName = Object.fromEntries(r.parts.map((p) => [p.name, p]));
    assert.equal(r.status, "extracted");
    assert.equal(byName["첨부.zip › (위험한 경로)"].status, "blocked");
    assert.match(byName["첨부.zip › inner1.zip › inner2.zip"].error, /한 번까지만/);
    assert.equal(byName["첨부.zip › inner1.zip › 공고문.txt"].status, "extracted");
    assert.equal(byName["첨부.zip › 과업지시서.hwpx"].status, "extracted");
    for (const f of readdirSync(t.dir)) assert.match(f, /^1(-\d+)*\.[a-z]+$/, "로컬 이름은 <sno>.<ext>");
  } finally { t.cleanup(); }
});

test("ZIP: 안쪽 ZIP 들이 바깥과 한도를 함께 쓴다 (안쪽마다 새 한도 없음)", async () => {
  const t = tmp();
  try {
    const body = "공고문 한글 본문입니다 ".repeat(20);
    const inner = () => writeZip([{ name: "a.txt", data: body }, { name: "b.txt", data: body }]);
    const outer = writeZip([1, 2, 3, 4].map((i) => ({ name: `in${i}.zip`, data: inner() })));
    const innerSize = inner().length, txt = Buffer.byteLength(body);
    // 안쪽 ZIP 두 개 + 그 안의 글 4개 정도만 들어가는 한도
    const zipBudget = { bytesLeft: 2 * innerSize + 4 * txt + 10, entriesLeft: 1000 };
    const r = await extractAttachment(outer, { name: "첨부.zip", sno: 1, dir: t.dir, timeoutMs: 30000, zipBudget });
    const done = r.parts.filter((p) => p.status === "extracted").length;
    assert.ok(done >= 2 && done <= 4, `풀린 글 ${done}`);
    assert.ok(r.parts.some((p) => /total/.test(p.error || "")), "한도를 넘으면 total 로 멈춘다");
    assert.ok(readdirSync(t.dir).length <= 4, "한도 밖의 항목은 디스크에 쓰지 않는다");
    const e = { bytesLeft: 1e9, entriesLeft: 3 };
    const r2 = await extractAttachment(outer, { name: "첨부.zip", sno: 2, dir: t.dir, timeoutMs: 30000, zipBudget: e });
    assert.ok(r2.parts.some((p) => /total/.test(p.error || "")), "항목 수 한도도 함께 쓴다");
  } finally { t.cleanup(); }
});

test("매직 바이트: 확장자와 다르면 거절, HTML 은 not a file", () => {
  assert.equal(checkMagic(garbagePdf(), "hwp").ok, false);
  assert.equal(checkMagic(Buffer.from("<!DOCTYPE html><html>로그인</html>"), "pdf").error, "not a file");
  assert.equal(checkMagic(hwpxFixture(), "hwpx").ok, true);
  assert.equal(checkMagic(hwpxFixture(), "zip").ok, true);
  assert.equal(checkMagic(hwp5Fixture(), "hwp").ok, true);
  assert.equal(checkMagic(Buffer.from("MZ\x90\x00\x03\x00\x00\x00"), "exe").ok, false);
  assert.equal(detectType(hwp5Fixture()), "hwp");
});

test("HWPX → 마크다운 (표 포함)", () => {
  const r = extractHwpx(hwpxFixture());
  assert.match(r.text, /제안요청서 & 과업 범위/);
  assert.match(r.text, /\| 구분 \| 내용 \|/);
  assert.match(r.text, /\| 정기점검 \| 월 1회 \|/);
  assert.match(r.text, /2시간 이내 도착/);
});

test("HWP5 (합성 파일) → 글과 표", () => {
  const r = extractHwp5(hwp5Fixture());
  assert.match(r.text, /사업명: 시험 정보시스템 유지관리/);
  assert.match(r.text, /\| 항목 \| 배점 \|/);
  assert.match(r.text, /\| 기술능력 \| 90 \|/);
  assert.match(r.text, /끝 문단입니다/);
  assert.throws(() => extractHwp5(hwp5Fixture({ password: true })), (e) => e.status === "encrypted");
});

test("HWP5 실제 공공 RFP (test/fixtures/real/*.hwp 가 있을 때만)", { skip: !existsSync(join(HERE, "fixtures", "real")) }, () => {
  const dir = join(HERE, "fixtures", "real");
  const files = readdirSync(dir).filter((f) => f.toLowerCase().endsWith(".hwp"));
  for (const f of files) {
    const r = extractHwp5(readFileSync(join(dir, f)));
    assert.ok(r.text.replace(/\s+/g, "").length > 200, `${f}: 글이 너무 적습니다`);
  }
});

test("PDF: 글자가 깨진 파일은 ocr_needed", async () => {
  const t = tmp();
  try {
    const r = await extractAttachment(garbagePdf(), { name: "스캔본.pdf", sno: 2, dir: t.dir, timeoutMs: 30000 });
    assert.equal(r.status, "ocr_needed");
  } finally { t.cleanup(); }
});

test("rfp.md: 우선순위 순서와 문서 머리", () => {
  const { md, docs } = buildRfpMd([
    { name: "붙임2.xlsx", status: "extracted", text: "엑셀" },
    { name: "제안요청서.hwp", status: "extracted", text: "본문" },
    { name: "스캔.pdf", status: "ocr_needed", text: "" },
  ]);
  assert.equal(docs, 2);
  assert.ok(md.indexOf("# 제안요청서.hwp") < md.indexOf("# 붙임2.xlsx"));
});

test("DOCX: 만들고 다시 읽기 (워터마크, 표, 근거 없음 표시)", () => {
  const buf = buildDocx({ title: "시험 <제안서> & 초안", sections: [{ md: "# 1. 개요\n\n**굵게** 문단 ⟦근거 없음: 37%⟧\n\n| 구분 | 내용 |\n| --- | --- |\n| 점검 | 월 1회 |\n\n- 목록 하나" }] });
  const z = readZip(buf);
  const doc = zipGet(z, "word/document.xml").toString("utf8");
  assert.match(doc, /시험 &lt;제안서&gt; &amp; 초안/);
  assert.match(doc, /<w:tbl>/);
  assert.match(doc, /근거 없음: 37%/);
  assert.match(zipGet(z, "word/header1.xml").toString("utf8"), new RegExp(WATERMARK));
  assert.ok(zipGet(z, "[Content_Types].xml"));
  for (const e of z.entries) assert.doesNotThrow(() => z.read(e));
  const blocks = mdToBlocks("| a | b |\n| --- | --- |\n| 1 | 2 |");
  assert.equal(blocks[0].type, "table");
  const x = readZip(buildXlsx([{ name: "표", rows: [["a", "b"], [1, "둘"]] }]));
  assert.match(zipGet(x, "xl/worksheets/sheet1.xml").toString("utf8"), /둘/);
  assert.ok(zlib.crc32);
});
