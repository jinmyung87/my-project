// DOCX 만들기 (외부 패키지 없이 ZIP + WordprocessingML 직접 작성).
// 지원: 표지, 목차 필드(열 때 갱신), 제목 1~4, 문단, 글머리/번호 목록, 표, 굵게, ⟦근거 없음⟧ 빨간 강조,
//       머리글 워터마크 문구 "AI 초안 – 검토 전 제출 금지", 쪽 나누기.
import { writeZip } from "./zip.mjs";

export const WATERMARK = "AI 초안 – 검토 전 제출 금지";

export function xmlEsc(s) {
  return String(s ?? "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

// ------------------------------------------------------------------ 마크다운 → 블록
/** → [{type:"h",level,text} | {type:"p",text} | {type:"li",text,ordered,level} | {type:"table",rows,header} | {type:"pagebreak"} | {type:"code",text}] */
export function mdToBlocks(md) {
  const lines = String(md ?? "").replace(/\r\n/g, "\n").replace(/<!--[\s\S]*?-->/g, "").split("\n");
  const blocks = [];
  let para = [];
  const flush = () => { if (para.length) { blocks.push({ type: "p", text: para.join(" ") }); para = []; } };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const t = line.trim();
    if (!t) { flush(); continue; }
    if (t.startsWith("```")) {
      flush();
      const body = [];
      for (i++; i < lines.length && !lines[i].trim().startsWith("```"); i++) body.push(lines[i]);
      blocks.push({ type: "code", text: body.join("\n") });
      continue;
    }
    let m;
    if ((m = t.match(/^(#{1,6})\s+(.*)$/))) { flush(); blocks.push({ type: "h", level: Math.min(4, m[1].length), text: m[2].replace(/#+\s*$/, "") }); continue; }
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(t)) { flush(); continue; }
    if (t === "\\pagebreak" || t === "<!-- pagebreak -->") { flush(); blocks.push({ type: "pagebreak" }); continue; }
    if (t.startsWith("|")) {
      flush();
      const rows = [];
      let header = false;
      for (; i < lines.length && lines[i].trim().startsWith("|"); i++) {
        const r = lines[i].trim();
        if (/^\|[\s:|-]+\|$/.test(r)) { header = rows.length === 1; continue; }
        rows.push(r.replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, "|")));
      }
      i--;
      blocks.push({ type: "table", rows, header });
      continue;
    }
    if ((m = line.match(/^(\s*)[-*+•]\s+(.*)$/))) { flush(); blocks.push({ type: "li", text: m[2], ordered: false, level: Math.min(3, Math.floor(m[1].length / 2)) }); continue; }
    if ((m = line.match(/^(\s*)(\d{1,3})[.)]\s+(.*)$/))) { flush(); blocks.push({ type: "li", text: `${m[2]}. ${m[3]}`, ordered: true, level: Math.min(3, Math.floor(m[1].length / 2)) }); continue; }
    if ((m = t.match(/^>\s?(.*)$/))) { flush(); blocks.push({ type: "p", text: m[1], quote: true }); continue; }
    para.push(t);
  }
  flush();
  return blocks;
}

// ------------------------------------------------------------------ 인라인 → run
/** **굵게**, ⟦근거 없음⟧(빨강), [확인 필요: …](주황 배경) */
export function runs(text, { bold = false, size } = {}) {
  const parts = String(text ?? "").split(/(\*\*[^*]+\*\*|⟦[^⟧]*⟧|\[확인 필요[^\]]*\])/g).filter((x) => x !== "");
  return parts.map((p) => {
    let b = bold, color = "", hl = "", t = p;
    if (/^\*\*[^*]+\*\*$/.test(p)) { b = true; t = p.slice(2, -2); }
    else if (p.startsWith("⟦")) { color = "C00000"; b = true; }
    else if (p.startsWith("[확인 필요")) { hl = "yellow"; }
    t = t.replace(/\*\*/g, "").replace(/`/g, "");
    const rpr = [b && "<w:b/>", color && `<w:color w:val="${color}"/>`, hl && `<w:highlight w:val="${hl}"/>`, size && `<w:sz w:val="${size}"/><w:szCs w:val="${size}"/>`].filter(Boolean).join("");
    return `<w:r>${rpr ? `<w:rPr>${rpr}</w:rPr>` : ""}<w:t xml:space="preserve">${xmlEsc(t)}</w:t></w:r>`;
  }).join("");
}

const para = (inner, { style, jc, spacingAfter, keepNext, ind } = {}) => {
  const ppr = [style && `<w:pStyle w:val="${style}"/>`, keepNext && "<w:keepNext/>", spacingAfter != null && `<w:spacing w:after="${spacingAfter}"/>`,
    ind != null && `<w:ind w:left="${ind}"/>`, jc && `<w:jc w:val="${jc}"/>`].filter(Boolean).join("");
  return `<w:p>${ppr ? `<w:pPr>${ppr}</w:pPr>` : ""}${inner}</w:p>`;
};

function tableXml(rows, header) {
  const cols = Math.max(1, ...rows.map((r) => r.length));
  const w = Math.floor(9000 / cols);
  const grid = `<w:tblGrid>${Array.from({ length: cols }, () => `<w:gridCol w:w="${w}"/>`).join("")}</w:tblGrid>`;
  const body = rows.map((r, ri) => {
    const isHead = header && ri === 0;
    const cells = Array.from({ length: cols }, (_, ci) => {
      const shade = isHead ? `<w:shd w:val="clear" w:color="auto" w:fill="E7E6E6"/>` : "";
      return `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>${shade}</w:tcPr>${para(runs(r[ci] ?? "", { bold: isHead, size: 18 }), { spacingAfter: 0 })}</w:tc>`;
    }).join("");
    return `<w:tr>${isHead ? "<w:trPr><w:tblHeader/></w:trPr>" : ""}${cells}</w:tr>`;
  }).join("");
  const borders = ["top", "left", "bottom", "right", "insideH", "insideV"].map((b) => `<w:${b} w:val="single" w:sz="4" w:space="0" w:color="808080"/>`).join("");
  return `<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblW w:w="9000" w:type="dxa"/><w:tblBorders>${borders}</w:tblBorders></w:tblPr>${grid}${body}</w:tbl>${para("", { spacingAfter: 120 })}`;
}

export function blocksToXml(blocks) {
  return blocks.map((b) => {
    switch (b.type) {
      case "h": return para(runs(b.text), { style: `Heading${b.level}`, keepNext: true });
      case "li": return para(runs((b.ordered ? "" : "• ") + b.text), { ind: 360 + 360 * (b.level || 0), spacingAfter: 60 });
      case "table": return tableXml(b.rows, b.header);
      case "pagebreak": return `<w:p><w:r><w:br w:type="page"/></w:r></w:p>`;
      case "code": return b.text.split("\n").map((l) => para(`<w:r><w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/><w:sz w:val="18"/></w:rPr><w:t xml:space="preserve">${xmlEsc(l)}</w:t></w:r>`, { spacingAfter: 0 })).join("");
      default: return para(runs(b.text), b.quote ? { ind: 360 } : {});
    }
  }).join("");
}

const TOC_XML = `<w:p><w:pPr><w:pStyle w:val="TOCHeading"/></w:pPr><w:r><w:t>목차</w:t></w:r></w:p>
<w:p><w:r><w:fldChar w:fldCharType="begin" w:dirty="true"/></w:r><w:r><w:instrText xml:space="preserve"> TOC \\o "1-3" \\h \\z \\u </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>(문서를 열면 목차가 갱신됩니다. 갱신되지 않으면 목차에서 오른쪽 클릭 → 필드 업데이트)</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p>
<w:p><w:r><w:br w:type="page"/></w:r></w:p>`;

const NS = `xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"`;

function stylesXml() {
  const h = (n, sz) => `<w:style w:type="paragraph" w:styleId="Heading${n}"><w:name w:val="heading ${n}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:uiPriority w:val="9"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="${360 - n * 60}" w:after="120"/><w:outlineLvl w:val="${n - 1}"/></w:pPr><w:rPr><w:b/><w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/></w:rPr></w:style>`;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="맑은 고딕" w:eastAsia="맑은 고딕" w:hAnsi="맑은 고딕" w:cs="맑은 고딕"/><w:sz w:val="21"/><w:szCs w:val="21"/><w:lang w:val="ko-KR" w:eastAsia="ko-KR"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="300" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>
${h(1, 32)}${h(2, 28)}${h(3, 24)}${h(4, 22)}
<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:jc w:val="center"/><w:spacing w:before="2400" w:after="480"/></w:pPr><w:rPr><w:b/><w:sz w:val="48"/><w:szCs w:val="48"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="TOCHeading"><w:name w:val="TOC Heading"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="240"/></w:pPr><w:rPr><w:b/><w:sz w:val="32"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Header"><w:name w:val="header"/><w:basedOn w:val="Normal"/><w:pPr><w:jc w:val="center"/></w:pPr><w:rPr><w:color w:val="C00000"/><w:sz w:val="18"/></w:rPr></w:style>
<w:style w:type="table" w:styleId="TableGrid"><w:name w:val="Table Grid"/><w:tblPr><w:tblCellMar><w:left w:w="80" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>
</w:styles>`;
}

/**
 * DOCX 만들기.
 * doc = { title, subtitle?, coverLines?: string[], toc?: true, sections: [{ md?: string, blocks?: [] , pageBreakBefore?: bool }] }
 * → Buffer
 */
export function buildDocx(doc) {
  const cover = [
    para(runs(doc.title || "제안서 초안"), { style: "Title" }),
    doc.subtitle ? para(runs(doc.subtitle, { size: 28 }), { jc: "center" }) : "",
    ...(doc.coverLines || []).map((l) => para(runs(l), { jc: "center" })),
    para(runs(WATERMARK, { bold: true }), { jc: "center" }),
    `<w:p><w:r><w:br w:type="page"/></w:r></w:p>`,
  ].join("");
  const toc = doc.toc === false ? "" : TOC_XML;
  const body = (doc.sections || []).map((s) => (s.pageBreakBefore ? `<w:p><w:r><w:br w:type="page"/></w:r></w:p>` : "") + blocksToXml(s.blocks || mdToBlocks(s.md || ""))).join("");
  const sect = `<w:sectPr><w:headerReference w:type="default" r:id="rIdHeader1"/><w:footerReference w:type="default" r:id="rIdFooter1"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1200" w:bottom="1440" w:left="1200" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr>`;
  const document = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:document ${NS}><w:body>${cover}${toc}${body}${sect}</w:body></w:document>`;
  const header = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:hdr ${NS}>${para(runs(WATERMARK, { bold: true }), { style: "Header" })}</w:hdr>`;
  const footer = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:ftr ${NS}><w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>1</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p></w:ftr>`;
  const settings = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:settings ${NS}><w:updateFields w:val="true"/><w:defaultTabStop w:val="800"/><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>`;
  const ct = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/><Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/><Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`;
  const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`;
  const docRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rIdSettings" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/><Relationship Id="rIdHeader1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/><Relationship Id="rIdFooter1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/></Relationships>`;
  const core = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${xmlEsc(doc.title || "")}</dc:title><dc:creator>입찰알리미 AI 초안</dc:creator><dc:description>${xmlEsc(WATERMARK)}</dc:description></cp:coreProperties>`;
  return writeZip([
    { name: "[Content_Types].xml", data: ct },
    { name: "_rels/.rels", data: rels },
    { name: "word/document.xml", data: document },
    { name: "word/styles.xml", data: stylesXml() },
    { name: "word/settings.xml", data: settings },
    { name: "word/header1.xml", data: header },
    { name: "word/footer1.xml", data: footer },
    { name: "word/_rels/document.xml.rels", data: docRels },
    { name: "docProps/core.xml", data: core },
  ]);
}
