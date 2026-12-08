"""Build a .docx from an assembled proposal markdown without third-party packages.

Usage:
    python -I build_docx.py <proposal.md> <out.docx>

Only the standard library is used (zipfile + raw WordprocessingML).
Supported markdown subset (what the proposal pipeline emits):
  - cover directives: ::banner / ::title / ::subtitle / ::center / ::pagebreak
  - headings #..####, paragraphs, > blockquotes (head messages / notes)
  - bullets ("- ", nested by 2-space indent) and numbered lists ("1. ")
  - pipe tables (bordered, shaded header row, header repeats on each page)
  - ``` fenced blocks and multi-line [도식: ... ] blocks (boxed, shaded)
  - inline **bold**, *italic*, `code`
Page setup: A4 portrait, 맑은 고딕. Each chapter (# heading such as "Ⅲ. ...") starts its own
section; the footer shows a chapter page number "Ⅲ-n" centered, restarting at 1 per chapter
[RFP: 페이지 하단 중앙에 일련번호, 각 장별로 부여]. Pages before the first chapter (cover,
평가용 표지) carry no page number.
After writing, the file is reopened with zipfile and every XML part is parsed.
"""
import re
import sys
import zipfile
from xml.etree import ElementTree as ET
from xml.sax.saxutils import escape

FONT = "맑은 고딕"
PAGE_W, PAGE_H = 11906, 16838          # A4 in twips
MARGIN_LR, MARGIN_TB = 1134, 1134      # 2 cm
TEXT_W = PAGE_W - 2 * MARGIN_LR        # 9638 twips

W_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
R_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"


# ------------------------------------------------------------------ inline
def runs(text, base_rpr=""):
    """Convert inline markdown to w:r elements."""
    out = []
    pos = 0
    pat = re.compile(r"(\*\*(.+?)\*\*|`([^`]+)`|(?<![\w*])\*(?!\s)([^*\n]+?)\*(?![\w*]))")
    for m in pat.finditer(text):
        if m.start() > pos:
            out.append(run(text[pos:m.start()], base_rpr))
        if m.group(2) is not None:
            out.append(run(m.group(2), base_rpr + "<w:b/>"))
        elif m.group(3) is not None:
            out.append(run(m.group(3), base_rpr + '<w:shd w:val="clear" w:color="auto" w:fill="EDEDED"/>'))
        else:
            out.append(run(m.group(4), base_rpr + "<w:i/>"))
        pos = m.end()
    if pos < len(text):
        out.append(run(text[pos:], base_rpr))
    return "".join(out)


def run(t, rpr=""):
    if t == "":
        return ""
    rp = f"<w:rPr>{rpr}</w:rPr>" if rpr else ""
    return f'<w:r>{rp}<w:t xml:space="preserve">{escape(t)}</w:t></w:r>'


def para(inner, style=None, ppr_extra=""):
    st = f'<w:pStyle w:val="{style}"/>' if style else ""
    ppr = f"<w:pPr>{st}{ppr_extra}</w:pPr>" if (st or ppr_extra) else ""
    return f"<w:p>{ppr}{inner}</w:p>"


def page_break():
    return '<w:p><w:r><w:br w:type="page"/></w:r></w:p>'


# ------------------------------------------------------------------ tables
def split_row(line):
    s = line.strip()
    if s.startswith("|"):
        s = s[1:]
    if s.endswith("|"):
        s = s[:-1]
    cells, buf, code = [], "", False
    for ch in s:
        if ch == "`":
            code = not code
        if ch == "|" and not code:
            cells.append(buf.strip())
            buf = ""
        else:
            buf += ch
    cells.append(buf.strip())
    return cells


def table(rows):
    header, body = rows[0], rows[1:]
    ncol = max(len(r) for r in rows)
    # width weights by average text length, clamped
    lens = [0.0] * ncol
    for r in rows:
        for i in range(ncol):
            c = r[i] if i < len(r) else ""
            lens[i] += min(len(c), 60)
    weights = [max(l / len(rows), 4) for l in lens]
    tot = sum(weights)
    widths = [max(int(TEXT_W * w / tot), 600) for w in weights]
    widths[-1] += TEXT_W - sum(widths)
    grid = "".join(f'<w:gridCol w:w="{w}"/>' for w in widths)
    border = "".join(
        f'<w:{side} w:val="single" w:sz="4" w:space="0" w:color="808080"/>'
        for side in ("top", "left", "bottom", "right", "insideH", "insideV"))
    tblpr = (f'<w:tblPr><w:tblStyle w:val="ProposalTable"/><w:tblW w:w="{TEXT_W}" w:type="dxa"/>'
             f'<w:tblBorders>{border}</w:tblBorders><w:tblLayout w:type="fixed"/>'
             '<w:tblCellMar><w:left w:w="70" w:type="dxa"/><w:right w:w="70" w:type="dxa"/></w:tblCellMar>'
             '<w:tblLook w:val="04A0" w:firstRow="1" w:lastRow="0" w:firstColumn="0" w:lastColumn="0" w:noHBand="0" w:noVBand="1"/></w:tblPr>')

    def tr(cells, is_header):
        trpr = "<w:trPr><w:tblHeader/><w:cantSplit/></w:trPr>" if is_header else "<w:trPr><w:cantSplit/></w:trPr>"
        tcs = []
        for i in range(ncol):
            c = cells[i] if i < len(cells) else ""
            shade = '<w:shd w:val="clear" w:color="auto" w:fill="D9D9D9"/>' if is_header else ""
            tcpr = f'<w:tcPr><w:tcW w:w="{widths[i]}" w:type="dxa"/>{shade}</w:tcPr>'
            parts = [p for p in re.split(r"<br\s*/?>", c)] or [""]
            ps = "".join(para(runs(p, "<w:b/>" if is_header else ""), "TableText") for p in parts)
            tcs.append(f"<w:tc>{tcpr}{ps}</w:tc>")
        return f"<w:tr>{trpr}{''.join(tcs)}</w:tr>"

    xml = [f"<w:tbl>{tblpr}<w:tblGrid>{grid}</w:tblGrid>", tr(header, True)]
    xml += [tr(r, False) for r in body]
    xml.append("</w:tbl>")
    # empty spacer paragraph after each table (Word requires a paragraph between adjacent tables)
    xml.append(para("", "Spacer"))
    return "".join(xml)


# ------------------------------------------------------------------ body
SECT_MARK = "\x00"
# chapter heading: "§. 목차", "Ⅲ. 기술 부문", "부록. ..." -> prefix used in the footer ("Ⅲ-6")
CHAPTER_RE = re.compile(r"^(§|[ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩ]+|부록)\.\s")


def convert(md):
    lines = md.split("\n")
    out = []
    i = 0
    n = len(lines)
    stats = {"headings": 0, "tables": 0, "bullets": 0, "boxes": 0, "paras": 0}
    while i < n:
        ln = lines[i]
        s = ln.rstrip()
        if not s.strip():
            i += 1
            continue
        # directives
        if s.startswith("::pagebreak"):
            out.append(page_break()); i += 1; continue
        m = re.match(r"^::(banner|title|subtitle|center)\s+(.*)$", s)
        if m:
            kind, txt = m.groups()
            style = {"banner": "CoverBanner", "title": "CoverTitle", "subtitle": "CoverSubtitle", "center": "CoverLine"}[kind]
            out.append(para(runs(txt), style)); i += 1; continue
        # headings
        m = re.match(r"^(#{1,4})\s+(.*)$", s)
        if m:
            lvl = len(m.group(1))
            if lvl == 1:
                cm = CHAPTER_RE.match(m.group(2))
                if cm:
                    out.append(SECT_MARK + cm.group(1) + SECT_MARK)
            out.append(para(runs(m.group(2)), f"Heading{lvl}"))
            stats["headings"] += 1; i += 1; continue
        # fenced block
        if s.startswith("```"):
            i += 1
            buf = []
            while i < n and not lines[i].startswith("```"):
                buf.append(lines[i]); i += 1
            i += 1
            for b in buf:
                if b.strip():
                    out.append(para(runs(b), "BoxText"))
            stats["boxes"] += 1
            continue
        # diagram block [도식: ... ]
        if s.startswith("[도식:"):
            buf = [s]
            depth = s.count("[") - s.count("]")
            while depth > 0 and i + 1 < n:
                i += 1
                buf.append(lines[i].rstrip())
                depth += lines[i].count("[") - lines[i].count("]")
            i += 1
            for b in buf:
                if b.strip() and b.strip() != "]":
                    out.append(para(runs(b), "BoxText"))
            stats["boxes"] += 1
            continue
        # table
        if s.startswith("|"):
            rows = []
            while i < n and lines[i].strip().startswith("|"):
                r = lines[i].strip()
                if not re.match(r"^\|\s*:?-{2,}", r):
                    rows.append(split_row(r))
                i += 1
            if rows:
                out.append(table(rows)); stats["tables"] += 1
            continue
        # blockquote
        if s.startswith(">"):
            buf = []
            while i < n and lines[i].startswith(">"):
                buf.append(lines[i][1:].strip()); i += 1
            for b in buf:
                if b.startswith("- "):
                    out.append(para(runs(b[2:]), "QuoteBullet"))
                elif b:
                    out.append(para(runs(b), "HeadMessage"))
            continue
        # bullets
        m = re.match(r"^(\s*)[-*]\s+(.*)$", ln)
        if m:
            lvl = min(len(m.group(1).replace("\t", "  ")) // 2, 2)
            out.append(para(runs(m.group(2)), None,
                            f'<w:pStyle w:val="ListBullet"/><w:numPr><w:ilvl w:val="{lvl}"/><w:numId w:val="1"/></w:numPr>'
                            ).replace('<w:pPr><w:pStyle w:val="ListBullet"/>', '<w:pPr><w:pStyle w:val="ListBullet"/>', 1))
            stats["bullets"] += 1; i += 1; continue
        m = re.match(r"^(\s*)(\d+)\.\s+(.*)$", ln)
        if m:
            out.append(para(runs(f"{m.group(2)}. {m.group(3)}"), "ListNumber"))
            stats["bullets"] += 1; i += 1; continue
        # paragraph (merge soft-wrapped lines)
        buf = [s.strip()]
        i += 1
        while i < n and lines[i].strip() and not re.match(r"^(#|\||>|```|\[도식:|::|\s*[-*]\s|\s*\d+\.\s)", lines[i]):
            buf.append(lines[i].strip()); i += 1
        out.append(para(runs(" ".join(buf)), "BodyText"))
        stats["paras"] += 1
    return "".join(out), stats


# ------------------------------------------------------------------ package parts
def rfonts():
    return f'<w:rFonts w:ascii="{FONT}" w:hAnsi="{FONT}" w:eastAsia="{FONT}" w:cs="{FONT}"/>'


def styles_xml():
    def pstyle(sid, name, ppr="", rpr="", based="Normal", nxt="Normal", outline=None, qf=True):
        ol = f'<w:outlineLvl w:val="{outline}"/>' if outline is not None else ""
        return (f'<w:style w:type="paragraph" w:styleId="{sid}"><w:name w:val="{name}"/>'
                f'<w:basedOn w:val="{based}"/><w:next w:val="{nxt}"/>{"<w:qFormat/>" if qf else ""}'
                f'<w:pPr>{ppr}{ol}</w:pPr><w:rPr>{rpr}</w:rPr></w:style>')
    box_border = ''.join(f'<w:{s} w:val="single" w:sz="4" w:space="4" w:color="7F7F7F"/>' for s in ("top", "left", "bottom", "right"))
    return (
        f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        f'<w:styles xmlns:w="{W_NS}">'
        f'<w:docDefaults><w:rPrDefault><w:rPr>{rfonts()}<w:sz w:val="20"/><w:szCs w:val="20"/><w:lang w:val="ko-KR" w:eastAsia="ko-KR"/></w:rPr></w:rPrDefault>'
        f'<w:pPrDefault><w:pPr><w:spacing w:after="80" w:line="300" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>'
        f'<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/><w:pPr><w:jc w:val="both"/></w:pPr><w:rPr>{rfonts()}</w:rPr></w:style>'
        + pstyle("Heading1", "heading 1", '<w:keepNext/><w:pageBreakBefore w:val="0"/><w:spacing w:before="240" w:after="160"/><w:pBdr><w:bottom w:val="single" w:sz="12" w:space="4" w:color="000000"/></w:pBdr>', '<w:b/><w:sz w:val="32"/><w:szCs w:val="32"/>', outline=0)
        + pstyle("Heading2", "heading 2", '<w:keepNext/><w:spacing w:before="240" w:after="100"/>', '<w:b/><w:sz w:val="26"/><w:szCs w:val="26"/>', outline=1)
        + pstyle("Heading3", "heading 3", '<w:keepNext/><w:spacing w:before="180" w:after="80"/>', '<w:b/><w:sz w:val="22"/><w:szCs w:val="22"/>', outline=2)
        + pstyle("Heading4", "heading 4", '<w:keepNext/><w:spacing w:before="120" w:after="60"/>', '<w:b/><w:sz w:val="20"/>', outline=3)
        + pstyle("BodyText", "Body Text")
        + pstyle("HeadMessage", "Head Message", '<w:pBdr><w:left w:val="single" w:sz="18" w:space="6" w:color="404040"/></w:pBdr><w:shd w:val="clear" w:color="auto" w:fill="F2F2F2"/><w:ind w:left="170"/><w:spacing w:before="60" w:after="120"/><w:jc w:val="left"/>', '<w:b/>')
        + pstyle("QuoteBullet", "Quote Bullet", '<w:shd w:val="clear" w:color="auto" w:fill="F2F2F2"/><w:ind w:left="400" w:hanging="200"/><w:jc w:val="left"/>', '<w:sz w:val="18"/>')
        + pstyle("ListBullet", "List Bullet", '<w:jc w:val="left"/><w:spacing w:after="40"/>')
        + pstyle("ListNumber", "List Number", '<w:ind w:left="360" w:hanging="260"/><w:jc w:val="left"/><w:spacing w:after="40"/>')
        + pstyle("TableText", "Table Text", '<w:spacing w:after="0" w:line="252" w:lineRule="auto"/><w:jc w:val="left"/>', '<w:sz w:val="17"/><w:szCs w:val="17"/>')
        + pstyle("Spacer", "Spacer", '<w:spacing w:after="60" w:line="120" w:lineRule="auto"/>', '<w:sz w:val="8"/>')
        + pstyle("BoxText", "Diagram Box", f'<w:pBdr>{box_border}</w:pBdr><w:shd w:val="clear" w:color="auto" w:fill="F7F7F7"/><w:spacing w:after="0"/><w:ind w:left="113" w:right="113"/><w:jc w:val="left"/>', '<w:sz w:val="17"/><w:szCs w:val="17"/>')
        + pstyle("CoverBanner", "Cover Banner", '<w:jc w:val="center"/><w:pBdr><w:top w:val="single" w:sz="12" w:space="6" w:color="000000"/><w:bottom w:val="single" w:sz="12" w:space="6" w:color="000000"/></w:pBdr><w:shd w:val="clear" w:color="auto" w:fill="E7E6E6"/><w:spacing w:before="600" w:after="1600"/>', '<w:b/><w:sz w:val="22"/>')
        + pstyle("CoverTitle", "Cover Title", '<w:jc w:val="center"/><w:spacing w:before="1200" w:after="400"/>', '<w:b/><w:sz w:val="40"/><w:szCs w:val="40"/>')
        + pstyle("CoverSubtitle", "Cover Subtitle", '<w:jc w:val="center"/><w:spacing w:after="1800"/>', '<w:sz w:val="30"/>')
        + pstyle("CoverLine", "Cover Line", '<w:jc w:val="center"/><w:spacing w:after="200"/>', '<w:sz w:val="24"/>')
        + pstyle("Footer", "footer", '<w:jc w:val="center"/>', '<w:sz w:val="18"/>')
        + f'<w:style w:type="table" w:styleId="ProposalTable"><w:name w:val="Proposal Table"/><w:tblPr><w:tblBorders>'
        + ''.join(f'<w:{s} w:val="single" w:sz="4" w:space="0" w:color="808080"/>' for s in ("top", "left", "bottom", "right", "insideH", "insideV"))
        + '</w:tblBorders></w:tblPr></w:style>'
        + '</w:styles>')


def numbering_xml():
    lvls = []
    for lvl, (sym, ind) in enumerate([("•", 360), ("–", 720), ("·", 1080)]):
        lvls.append(f'<w:lvl w:ilvl="{lvl}"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="{sym}"/>'
                    f'<w:lvlJc w:val="left"/><w:pPr><w:ind w:left="{ind}" w:hanging="220"/></w:pPr>'
                    f'<w:rPr>{rfonts()}</w:rPr></w:lvl>')
    return (f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:numbering xmlns:w="{W_NS}">'
            f'<w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/>{"".join(lvls)}</w:abstractNum>'
            f'<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>')


def footer_xml(prefix=None):
    """prefix None -> notice line only (cover pages); else "Ⅲ-{PAGE}" chapter page number."""
    fld = ('<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r>'
           '<w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>1</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r>')
    num = (f'<w:p><w:pPr><w:pStyle w:val="Footer"/></w:pPr><w:r><w:t xml:space="preserve">{escape(prefix)}-</w:t></w:r>{fld}</w:p>'
           if prefix else '')
    return (f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr xmlns:w="{W_NS}" xmlns:r="{R_NS}">'
            + num
            + f'<w:p><w:pPr><w:pStyle w:val="Footer"/></w:pPr><w:r><w:rPr><w:sz w:val="14"/></w:rPr><w:t>AI 작성 예시 · 가상 회사 · 실제 제출본 아님</w:t></w:r></w:p></w:ftr>')


def sect_pr(footer_rid):
    return (f'<w:sectPr><w:footerReference w:type="default" r:id="{footer_rid}"/>'
            f'<w:type w:val="nextPage"/><w:pgSz w:w="{PAGE_W}" w:h="{PAGE_H}"/>'
            f'<w:pgMar w:top="{MARGIN_TB}" w:right="{MARGIN_LR}" w:bottom="{MARGIN_TB}" w:left="{MARGIN_LR}" w:header="567" w:footer="567" w:gutter="0"/>'
            f'<w:pgNumType w:start="1"/></w:sectPr>')


def split_sections(body):
    """Split converted body at chapter marks. Returns (document body xml, [footer prefixes]).
    Footer k (rIdFooter{k}) belongs to section k; section 0 is the cover (prefix None)."""
    pieces = body.split(SECT_MARK)
    segs, prefixes = [pieces[0]], [None]
    for j in range(1, len(pieces), 2):
        prefixes.append(pieces[j])
        segs.append(pieces[j + 1] if j + 1 < len(pieces) else "")
    out = []
    for k, seg in enumerate(segs):
        last = k == len(segs) - 1
        if not last:
            # the section break itself starts a new page: drop a trailing manual page break
            if seg.endswith(page_break()):
                seg = seg[: -len(page_break())]
            seg += f'<w:p><w:pPr>{sect_pr(f"rIdFooter{k}")}</w:pPr></w:p>'
        else:
            seg += sect_pr(f"rIdFooter{k}")
        out.append(seg)
    return "".join(out), prefixes


def document_xml(body):
    return (f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            f'<w:document xmlns:w="{W_NS}" xmlns:r="{R_NS}"><w:body>{body}</w:body></w:document>')


CONTENT_TYPES = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                 '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
                 '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
                 '<Default Extension="xml" ContentType="application/xml"/>'
                 '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
                 '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>'
                 '<Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>'
                 '<Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>'
                 '{FOOTER_OVERRIDES}'
                 '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>'
                 '<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>'
                 '</Types>')
ROOT_RELS = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
             '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
             '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>'
             '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>'
             '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>'
             '</Relationships>')
DOC_RELS = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            '<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
            '<Relationship Id="rIdNumbering" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>'
            '<Relationship Id="rIdSettings" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>'
            '{FOOTER_RELS}'
            '</Relationships>')
SETTINGS = (f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:settings xmlns:w="{W_NS}">'
            '<w:updateFields w:val="true"/><w:defaultTabStop w:val="800"/><w:characterSpacingControl w:val="compressPunctuation"/>'
            '<w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>')


def core_xml(title):
    return ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" '
            'xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" '
            'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">'
            f'<dc:title>{escape(title)}</dc:title><dc:creator>입찰알리미 AI 제안서 작성 (예시)</dc:creator>'
            '<dc:description>AI 작성 예시 · 가상 회사 · 실제 제출본 아님</dc:description>'
            '<dcterms:created xsi:type="dcterms:W3CDTF">2026-12-08T00:00:00Z</dcterms:created></cp:coreProperties>')


APP = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
       '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>build_docx.py</Application></Properties>')


def build(md_path, out_path):
    md = open(md_path, encoding="utf-8").read()
    title_m = re.search(r"^::title\s+(.*)$", md, flags=re.M)
    title = title_m.group(1) if title_m else "제안서"
    body, stats = convert(md)
    body, prefixes = split_sections(body)
    stats["sections"] = len(prefixes)
    stats["chapters"] = [p for p in prefixes if p]
    ftype = "application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"
    frel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer"
    parts = {
        "[Content_Types].xml": CONTENT_TYPES.replace("{FOOTER_OVERRIDES}", "".join(
            f'<Override PartName="/word/footer{k}.xml" ContentType="{ftype}"/>' for k in range(len(prefixes)))),
        "_rels/.rels": ROOT_RELS,
        "word/_rels/document.xml.rels": DOC_RELS.replace("{FOOTER_RELS}", "".join(
            f'<Relationship Id="rIdFooter{k}" Type="{frel}" Target="footer{k}.xml"/>' for k in range(len(prefixes)))),
        "word/document.xml": document_xml(body),
        "word/styles.xml": styles_xml(),
        "word/numbering.xml": numbering_xml(),
        "word/settings.xml": SETTINGS,
        "docProps/core.xml": core_xml(title),
        "docProps/app.xml": APP,
    }
    for k, pfx in enumerate(prefixes):
        parts[f"word/footer{k}.xml"] = footer_xml(pfx)
    with zipfile.ZipFile(out_path, "w", zipfile.ZIP_DEFLATED) as z:
        for name, data in parts.items():
            z.writestr(name, data.encode("utf-8"))
    return stats


def validate(out_path):
    w = "{%s}" % W_NS
    with zipfile.ZipFile(out_path) as z:
        bad = z.testzip()
        if bad:
            raise SystemExit(f"corrupt member: {bad}")
        for name in z.namelist():
            if name.endswith(".xml") or name.endswith(".rels"):
                ET.fromstring(z.read(name))  # raises on malformed XML
        root = ET.fromstring(z.read("word/document.xml"))
    body = root.find(w + "body")
    paras = root.iter(w + "p")
    np_ = sum(1 for _ in paras)
    tbls = list(root.iter(w + "tbl"))
    heads = [p for p in root.iter(w + "p")
             if (p.find(f"{w}pPr/{w}pStyle") is not None and
                 p.find(f"{w}pPr/{w}pStyle").get(w + "val", "").startswith("Heading"))]
    texts = "".join(t.text or "" for t in root.iter(w + "t"))
    # every table row must have the same number of cells as the grid
    ragged = 0
    for t in tbls:
        ncol = len(t.findall(f"{w}tblGrid/{w}gridCol"))
        for tr in t.findall(w + "tr"):
            if len(tr.findall(w + "tc")) != ncol:
                ragged += 1
    return {"paragraphs": np_, "tables": len(tbls), "headings": len(heads),
            "text_chars": len(texts), "ragged_rows": ragged,
            "has_sectPr": body.find(w + "sectPr") is not None,
            "sections": len(list(root.iter(w + "sectPr"))),
            "members": len(zipfile.ZipFile(out_path).namelist())}


if __name__ == "__main__":
    md_path, out_path = sys.argv[1], sys.argv[2]
    s = build(md_path, out_path)
    v = validate(out_path)
    print({"converted": s, "validated": v})
