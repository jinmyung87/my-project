// DOCX / XLSX → 마크다운 (Node 만)
import { readZip, zipGet } from "../lib/zip.mjs";
import { xmlToMarkdown, decodeEntities, tableToMd } from "./xmltext.mjs";
import { ExtractError } from "./hwpx.mjs";

export function extractDocx(buf) {
  const z = readZip(buf);
  if (z.entries.some((e) => /^EncryptionInfo$/i.test(e.name))) throw new ExtractError("encrypted", "암호가 걸린 DOCX");
  const doc = zipGet(z, "word/document.xml");
  if (!doc) throw new ExtractError("failed", "word/document.xml 이 없습니다");
  return { text: xmlToMarkdown(doc.toString("utf8")), pages: null };
}

const MAX_ROWS = 2000;

export function extractXlsx(buf) {
  const z = readZip(buf);
  const ss = zipGet(z, "xl/sharedStrings.xml");
  const shared = [];
  if (ss) {
    for (const m of ss.toString("utf8").matchAll(/<si>([\s\S]*?)<\/si>/g)) {
      shared.push(decodeEntities([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((x) => x[1]).join("")));
    }
  }
  const wb = zipGet(z, "xl/workbook.xml")?.toString("utf8") || "";
  const names = [...wb.matchAll(/<sheet [^>]*name="([^"]*)"/g)].map((m) => decodeEntities(m[1]));
  const sheets = z.entries.filter((e) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(e.name))
    .sort((a, b) => Number(a.name.match(/(\d+)\.xml$/)[1]) - Number(b.name.match(/(\d+)\.xml$/)[1]));
  const parts = [];
  sheets.forEach((e, i) => {
    const xml = z.read(e).toString("utf8");
    const rows = [];
    for (const rm of xml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
      if (rows.length >= MAX_ROWS) break;
      const row = [];
      for (const cm of rm[1].matchAll(/<c ([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const attrs = cm[1], inner = cm[2] || "";
        const ref = attrs.match(/r="([A-Z]+)\d+"/)?.[1];
        const col = ref ? [...ref].reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0) - 1 : row.length;
        const type = attrs.match(/t="(\w+)"/)?.[1];
        let v = inner.match(/<v>([\s\S]*?)<\/v>/)?.[1] ?? "";
        if (type === "s") v = shared[Number(v)] ?? "";
        else if (type === "inlineStr") v = [...inner.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((x) => x[1]).join("");
        row[col] = decodeEntities(String(v));
      }
      rows.push(Array.from(row, (x) => x ?? ""));
    }
    const md = tableToMd(rows);
    if (md) parts.push(`## ${names[i] || `시트 ${i + 1}`}\n\n${md}`);
  });
  return { text: parts.join("\n\n"), pages: null };
}
