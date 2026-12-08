// HWPX (ZIP 안의 Contents/section*.xml) → 마크다운
import { readZip, zipGet } from "../lib/zip.mjs";
import { xmlToMarkdown } from "./xmltext.mjs";

export class ExtractError extends Error {
  constructor(status, msg) { super(msg || status); this.status = status; }
}

export function extractHwpx(buf) {
  const z = readZip(buf);
  // 암호 설정 문서는 META-INF/manifest.xml 에 encryption-data 가 있다
  const manifest = zipGet(z, "META-INF/manifest.xml");
  if (manifest && /encryption-data/i.test(manifest.toString("utf8"))) throw new ExtractError("encrypted", "암호가 걸린 HWPX");
  const sections = z.entries
    .filter((e) => /^contents\/section\d+\.xml$/i.test(e.name.replace(/\\/g, "/")))
    .sort((a, b) => Number(a.name.match(/(\d+)\.xml$/i)[1]) - Number(b.name.match(/(\d+)\.xml$/i)[1]));
  if (!sections.length) throw new ExtractError("failed", "HWPX 본문(section) 이 없습니다");
  const parts = sections.map((e) => xmlToMarkdown(z.read(e).toString("utf8")));
  return { text: parts.filter(Boolean).join("\n\n"), pages: null };
}
