// 추출 자식 프로세스: node child.mjs <type> <file>  → stdout 에 JSON 한 줄
// 파서가 멈추거나 메모리를 많이 쓰면 부모(lib/proc.mjs)가 프로세스 트리를 끝낸다.
import { readFileSync } from "node:fs";
import { extractHwpx } from "./hwpx.mjs";
import { extractHwp5 } from "./hwp5.mjs";
import { extractPdfNode } from "./pdf.mjs";
import { extractDocx, extractXlsx } from "./office.mjs";

const [type, file] = process.argv.slice(2);
const done = (o) => { process.stdout.write(JSON.stringify(o)); };
try {
  const buf = readFileSync(file);
  const fn = { hwpx: extractHwpx, hwp: extractHwp5, pdf: extractPdfNode, docx: extractDocx, xlsx: extractXlsx,
    txt: (b) => ({ text: b.toString("utf8"), pages: null }) }[type];
  if (!fn) done({ ok: false, status: "failed", error: `지원하지 않는 형식: ${type}` });
  else { const r = fn(buf); done({ ok: true, text: r.text, pages: r.pages ?? null }); }
} catch (e) {
  done({ ok: false, status: e.status || (e.code === "encrypted" ? "encrypted" : "failed"), error: String(e.message || e).slice(0, 300) });
}
