// HWP 5.x (OLE) → 텍스트. BodyText/Section* 의 레코드 중 HWPTAG_PARA_TEXT(67) 를 읽는다.
// 표는 셀 단위로 모아 마크다운 표로 만든다(최선 노력). 배포용·암호 문서는 encrypted.
import zlib from "node:zlib";
import { readCfb } from "../lib/cfb.mjs";
import { ExtractError } from "./hwpx.mjs";
import { tableToMd } from "./xmltext.mjs";

const TAG_BEGIN = 0x10;
export const HWPTAG_PARA_HEADER = TAG_BEGIN + 50;   // 66
export const HWPTAG_PARA_TEXT = TAG_BEGIN + 51;     // 67
export const HWPTAG_CTRL_HEADER = TAG_BEGIN + 55;   // 71
export const HWPTAG_LIST_HEADER = TAG_BEGIN + 56;   // 72
export const HWPTAG_TABLE = TAG_BEGIN + 61;         // 77

/** 레코드 목록 */
export function* records(buf) {
  let o = 0;
  while (o + 4 <= buf.length) {
    const h = buf.readUInt32LE(o);
    const tag = h & 0x3ff, level = (h >>> 10) & 0x3ff;
    let size = h >>> 20;
    o += 4;
    if (size === 0xfff) { if (o + 4 > buf.length) return; size = buf.readUInt32LE(o); o += 4; }
    if (o + size > buf.length) return;
    yield { tag, level, data: buf.subarray(o, o + size) };
    o += size;
  }
}

/** PARA_TEXT 의 UTF-16 → 글자 (제어문자 처리) */
export function paraText(data) {
  let s = "";
  for (let i = 0; i + 1 < data.length;) {
    const c = data.readUInt16LE(i);
    if (c >= 32) { s += String.fromCharCode(c); i += 2; continue; }
    if (c === 0 || c === 10 || c === 13 || (c >= 24 && c <= 31)) {
      if (c === 10) s += "\n";
      else if (c === 30 || c === 31) s += " ";
      i += 2; continue;
    }
    if (c === 9) s += "\t";
    i += 16; // 인라인·확장 컨트롤은 8 글자(16바이트)
  }
  return s.trim();
}

export function extractHwp5(buf) {
  const cfb = readCfb(buf);
  const fh = cfb.get("FileHeader");
  if (!fh || !fh.subarray(0, 17).toString("latin1").startsWith("HWP Document File")) throw new ExtractError("failed", "HWP 파일 헤더가 없습니다");
  const props = fh.readUInt32LE(36);
  const compressed = (props & 1) !== 0, password = (props & 2) !== 0, distribution = (props & 4) !== 0;
  if (password) throw new ExtractError("encrypted", "암호가 걸린 HWP");
  if (distribution) throw new ExtractError("encrypted", "배포용 HWP (본문이 암호화되어 있습니다)");
  const sections = cfb.list.filter((p) => /^BodyText\/Section\d+$/.test(p))
    .sort((a, b) => Number(a.match(/\d+$/)[0]) - Number(b.match(/\d+$/)[0]));
  if (!sections.length) throw new ExtractError("failed", "HWP 본문 구역이 없습니다");
  const out = [];
  for (const sp of sections) {
    let data = cfb.get(sp);
    if (compressed) {
      try { data = zlib.inflateRawSync(data, { maxOutputLength: 300 * 1024 * 1024 }); }
      catch { try { data = zlib.inflateSync(data, { maxOutputLength: 300 * 1024 * 1024 }); } catch { throw new ExtractError("failed", "HWP 본문 압축을 풀 수 없습니다"); } }
    }
    out.push(sectionToMd(data));
  }
  return { text: out.filter(Boolean).join("\n\n"), pages: null };
}

/** 한 구역의 레코드 → 마크다운. 표(TABLE) 안의 문단은 셀로 모은다. */
export function sectionToMd(data) {
  const lines = [];
  const tables = []; // { level, rows, cols, cells: Map("r,c" → text), cur: "r,c" }
  for (const r of records(data)) {
    // 표가 끝났는지: 표 컨트롤 레벨 이하의 레코드가 나오면 닫는다
    while (tables.length && r.level <= tables[tables.length - 1].level) closeTable();
    if (r.tag === HWPTAG_CTRL_HEADER && r.data.length >= 4 && r.data.subarray(0, 4).toString("latin1") === " lbt") {
      tables.push({ level: r.level, rows: 0, cols: 0, cells: new Map(), cur: null });
      continue;
    }
    const t = tables[tables.length - 1];
    if (t && r.tag === HWPTAG_TABLE && r.data.length >= 8) { t.rows = r.data.readUInt16LE(4); t.cols = r.data.readUInt16LE(6); continue; }
    if (t && r.tag === HWPTAG_LIST_HEADER && r.data.length >= 14) {
      // 셀 목록 머리: 문단 수(2) + 속성(4) + (2) 다음에 열 주소, 행 주소
      const col = r.data.readUInt16LE(8), row = r.data.readUInt16LE(10);
      t.cur = `${row},${col}`;
      if (!t.cells.has(t.cur)) t.cells.set(t.cur, "");
      continue;
    }
    if (r.tag === HWPTAG_PARA_TEXT) {
      const s = paraText(r.data);
      if (!s) continue;
      if (t && t.cur) t.cells.set(t.cur, (t.cells.get(t.cur) + " " + s).trim());
      else lines.push(s);
    }
  }
  while (tables.length) closeTable();
  return lines.join("\n");

  function closeTable() {
    const t = tables.pop();
    let rows = t.rows, cols = t.cols;
    for (const k of t.cells.keys()) { const [r, c] = k.split(",").map(Number); rows = Math.max(rows, r + 1); cols = Math.max(cols, c + 1); }
    const grid = Array.from({ length: Math.min(rows, 2000) }, (_, r) => Array.from({ length: Math.min(cols, 60) }, (_, c) => t.cells.get(`${r},${c}`) || ""));
    const parent = tables[tables.length - 1];
    if (parent && parent.cur) parent.cells.set(parent.cur, (parent.cells.get(parent.cur) + " " + grid.map((r) => r.filter(Boolean).join(" / ")).filter(Boolean).join(" ; ")).trim());
    else { const md = tableToMd(grid); if (md) lines.push(md); }
  }
}
