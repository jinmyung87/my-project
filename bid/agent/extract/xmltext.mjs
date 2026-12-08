// HWPX(hp:p/hp:t/hp:tbl) 와 DOCX(w:p/w:t/w:tbl) 공용: XML → 마크다운 (표는 | 열 | 열 | 로).
// 이름공간 접두어는 무시하고 로컬 이름(p, t, tbl, tr, tc)만 본다.

const ENT = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" };
export function decodeEntities(s) {
  return s.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-z]+);/g, (m, e) => {
    if (e[0] === "#") {
      const cp = e[1] === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      try { return String.fromCodePoint(cp); } catch { return ""; }
    }
    return ENT[e] ?? m;
  });
}

const cellText = (s) => s.replace(/\s+/g, " ").replace(/\|/g, "\\|").trim();

/** 표 → 마크다운 */
export function tableToMd(rows) {
  const clean = rows.filter((r) => r.length && r.some((c) => c.trim()));
  if (!clean.length) return "";
  const cols = Math.max(...clean.map((r) => r.length));
  const line = (r) => "| " + Array.from({ length: cols }, (_, i) => cellText(r[i] ?? "")).join(" | ") + " |";
  return [line(clean[0]), "|" + " --- |".repeat(cols), ...clean.slice(1).map(line)].join("\n");
}

/** XML 문자열 → 마크다운 텍스트 */
export function xmlToMarkdown(xml) {
  const out = [];
  let para = "";
  const tables = []; // 스택: { rows: [[cell...]], cell: null|string }
  let inT = 0;
  const re = /<(\/?)([A-Za-z_][\w.-]*:)?([A-Za-z_][\w.-]*)([^>]*?)(\/?)>|([^<]+)/g;
  let m;
  const append = (s) => {
    const t = tables[tables.length - 1];
    if (t && t.cell != null) t.cell += s;
    else para += s;
  };
  while ((m = re.exec(xml))) {
    if (m[6] != null) { if (inT) append(decodeEntities(m[6])); continue; }
    const close = m[1] === "/", self = m[5] === "/", name = m[3];
    switch (name) {
      case "t": if (!self) inT += close ? -1 : 1; if (inT < 0) inT = 0; break;
      case "tab": if (!close) append(" "); break;
      case "br": case "lineBreak": case "cr": if (!close) append(" "); break;
      case "p":
        if (close) {
          const t = tables[tables.length - 1];
          if (t && t.cell != null) t.cell += " ";
          else { if (para.trim()) out.push(para.replace(/[ \t]+/g, " ").trim()); para = ""; }
        }
        break;
      case "tbl":
        if (!close && !self) tables.push({ rows: [], cell: null });
        else if (close) {
          const t = tables.pop();
          if (!t) break;
          const parent = tables[tables.length - 1];
          if (parent && parent.cell != null) parent.cell += " " + t.rows.map((r) => r.join(" / ")).join(" ; ") + " ";
          else {
            if (para.trim()) { out.push(para.trim()); para = ""; }
            const md = tableToMd(t.rows);
            if (md) out.push(md);
          }
        }
        break;
      case "tr": { const t = tables[tables.length - 1]; if (t && !close && !self) t.rows.push([]); break; }
      case "tc": {
        const t = tables[tables.length - 1];
        if (!t) break;
        if (!close && !self) { if (!t.rows.length) t.rows.push([]); t.cell = ""; }
        else if (close && t.cell != null) { t.rows[t.rows.length - 1].push(t.cell.trim()); t.cell = null; }
        break;
      }
      default: break;
    }
  }
  if (para.trim()) out.push(para.trim());
  return out.join("\n\n");
}
