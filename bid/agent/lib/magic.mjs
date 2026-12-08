// 파일 앞부분(매직 바이트)으로 형식을 판별하고, 확장자와 맞는지 확인한다.
import { readZip } from "./zip.mjs";

export const ALLOWED_EXT = ["hwp", "hwpx", "pdf", "docx", "xlsx", "zip", "txt"];

/** → "pdf" | "zip" | "ole" | "html" | "text" | "unknown" */
export function sniff(buf) {
  if (!buf || buf.length < 4) return "unknown";
  if (buf.subarray(0, 5).toString("latin1") === "%PDF-") return "pdf";
  if (buf[0] === 0x50 && buf[1] === 0x4b && (buf[2] === 3 || buf[2] === 5) && (buf[3] === 4 || buf[3] === 6)) return "zip";
  if (buf.length >= 8 && buf.readUInt32BE(0) === 0xd0cf11e0 && buf.readUInt32BE(4) === 0xa1b11ae1) return "ole";
  const head = buf.subarray(0, 512).toString("utf8").replace(/^﻿/, "").trimStart().toLowerCase();
  if (head.startsWith("<!doctype html") || head.startsWith("<html") || head.startsWith("<head") || head.startsWith("<script") || head.startsWith("<body")) return "html";
  let bin = 0;
  const n = Math.min(buf.length, 4096);
  for (let i = 0; i < n; i++) { const c = buf[i]; if (c === 0 || (c < 9)) bin++; }
  return bin === 0 ? "text" : "unknown";
}

/** ZIP 안을 보고 hwpx/docx/xlsx/zip 을 구분 */
export function zipKind(buf) {
  try {
    const z = readZip(buf);
    const names = z.entries.map((e) => e.name.toLowerCase());
    const mt = z.entries.find((e) => e.name === "mimetype");
    if (mt) {
      const v = z.read(mt).toString("utf8").trim();
      if (v === "application/hwp+zip" || v.includes("hwp")) return "hwpx";
    }
    if (names.some((n) => n.startsWith("contents/section"))) return "hwpx";
    if (names.includes("word/document.xml")) return "docx";
    if (names.includes("xl/workbook.xml")) return "xlsx";
    return "zip";
  } catch { return "zip"; }
}

/** 실제 형식 → "hwp"|"hwpx"|"pdf"|"docx"|"xlsx"|"zip"|"txt"|"html"|"ole"|"unknown" */
export function detectType(buf) {
  const s = sniff(buf);
  if (s === "zip") return zipKind(buf);
  if (s === "ole") {
    // HWP 5 는 OLE 안에 "FileHeader" 스트림이 있다. 이름은 UTF-16LE 로 디렉터리에 있다.
    const needle = Buffer.from("FileHeader", "utf16le");
    return buf.indexOf(needle) >= 0 ? "hwp" : "ole";
  }
  if (s === "text") return "txt";
  return s;
}

/** 확장자와 실제 형식이 맞는지. → { ok, type, error } */
export function checkMagic(buf, ext) {
  const e = String(ext || "").toLowerCase().replace(/^\./, "");
  const t = detectType(buf);
  if (t === "html") return { ok: false, type: t, error: "not a file" };
  if (!ALLOWED_EXT.includes(e)) return { ok: false, type: t, error: `허용하지 않는 확장자: ${e.slice(0, 10)}` };
  const okMap = { hwp: ["hwp"], hwpx: ["hwpx"], pdf: ["pdf"], docx: ["docx"], xlsx: ["xlsx"], zip: ["zip", "hwpx", "docx", "xlsx"], txt: ["txt"] };
  if (!okMap[e].includes(t)) return { ok: false, type: t, error: `확장자(${e})와 실제 형식(${t})이 다릅니다` };
  return { ok: true, type: t };
}

/** 파일 이름에서 확장자 (소문자) */
export function extOf(name) {
  const m = String(name || "").toLowerCase().match(/\.([a-z0-9]{1,5})$/);
  return m ? m[1] : "";
}
