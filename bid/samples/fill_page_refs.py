"""Fill 표 §-1 / 표 §-3 page ranges from the real typeset PDF (chapter page numbers "Ⅲ-n").

Usage (Windows, Word + pdftotext required):
    python fill_page_refs.py <sample_dir>
Loop: build_docx.py -> Word PDF export -> read footers "Ⅲ-6" per page -> locate each chapter/section
heading -> rewrite page cells in chapters/01.md and proposal.md -> repeat until nothing changes
(at most 3 passes). Leaves <sample_dir>/proposal.docx built from the final markdown.
"""
import json, os, re, subprocess, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
SEC = r"(§|[ⅠⅡⅢⅣⅤⅥⅦ]+)"
OLD_RANGE = r"(?:§|[ⅠⅡⅢⅣⅤⅥⅦ]+)장 \d+(?:~\d+)?쪽"


def to_pdf(docx, pdf):
    import win32com.client
    word = win32com.client.DispatchEx("Word.Application"); word.Visible = False; word.DisplayAlerts = 0
    try:
        doc = word.Documents.Open(os.path.abspath(docx), ReadOnly=True, AddToRecentFiles=False)
        doc.ExportAsFixedFormat(os.path.abspath(pdf), 17)
        doc.Close(False)
    finally:
        word.Quit()


def measure(pdf, md):
    txt = subprocess.run(["pdftotext", "-layout", "-enc", "UTF-8", pdf, "-"], capture_output=True).stdout.decode("utf-8")
    pages = txt.split("\f")
    if pages and not pages[-1].strip():
        pages = pages[:-1]
    foot = []
    for pg in pages:
        m = re.findall(r"^\s*(§|[ⅠⅡⅢⅣⅤⅥⅦ]+|부록)-(\d+)\s*$", pg, flags=re.M)
        foot.append((m[-1][0], int(m[-1][1])) if m else None)
    heads, chap = [], None
    for ln in open(md, encoding="utf-8"):
        m = re.match(r"^# ((§|[ⅠⅡⅢⅣⅤⅥⅦ]+|부록)\..*)$", ln.rstrip())
        if m:
            chap = m.group(2); heads.append({"chap": chap, "sec": 0, "title": m.group(1)}); continue
        m = re.match(r"^## (\d+)\. (.*)$", ln.rstrip())
        if m and chap:
            heads.append({"chap": chap, "sec": int(m.group(1)), "title": f"{m.group(1)}. {m.group(2)}"})
    norm = lambda s: re.sub(r"\s+", "", s)
    pi = 0
    for h in heads:
        key = norm(h["title"])
        while pi < len(pages) and not (foot[pi] and foot[pi][0] == h["chap"]
                                       and any(norm(l) == key for l in pages[pi].splitlines())):
            pi += 1
        if pi >= len(pages):
            sys.exit(f"heading not found in PDF: {h['title']}")
        h["start"], h["page_index"] = foot[pi][1], pi
    for i, h in enumerate(heads):
        nxt = next((x for x in heads[i + 1:] if x["chap"] == h["chap"]), None) if h["sec"] else None
        if nxt is None:
            last = max(j for j, f in enumerate(foot) if f and f[0] == h["chap"]); h["end"] = foot[last][1]
        else:
            lines = [l for l in pages[nxt["page_index"]].splitlines() if l.strip()]
            top = bool(lines) and norm(lines[0]) == norm(nxt["title"])
            h["end"] = nxt["start"] - 1 if top else nxt["start"]
    chapters = {}
    for f in foot:
        if f:
            chapters[f[0]] = max(chapters.get(f[0], 0), f[1])
    return {"pdf_pages": len(pages), "unnumbered": sum(1 for f in foot if not f), "chapters": chapters, "heads": heads}


def apply(pj, files):
    rng = {(h["chap"], h["sec"]): (f"{h['chap']}장 {h['start']}쪽" if h["start"] == h["end"]
                                   else f"{h['chap']}장 {h['start']}~{h['end']}쪽") for h in pj["heads"]}
    ch = pj["chapters"]; body = sum(ch.values())
    note_pages = (f"- 쪽번호는 제출본과 같은 조건(A4, Word 변환 PDF {pj['pdf_pages']}쪽)으로 조판한 PDF의 하단 중앙 장별 번호에서 추출한 값입니다. "
                  "표 §-1과 표 §-3은 같은 추출값을 쓰며, 본문을 고치면 PDF를 다시 만들어 두 표의 쪽을 함께 다시 추출합니다.")
    note_volume = (f"- 본문 분량은 200페이지(100장) 이내 기준 [RFP Ⅴ-1-나] 안에서 조판 결과 {body}쪽입니다"
                   f"(§장 {ch.get('§', 0)}쪽·부록 {ch.get('부록', 0)}쪽 포함, 표지 {pj['unnumbered']}쪽 제외). 상한까지 {200 - body}쪽의 여유가 있으며, "
                   "§장과 부록까지 본문 분량에 넣어 보수적으로 계산했습니다.")
    changed = False
    for f in files:
        s0 = s = open(f, encoding="utf-8").read()
        s = re.sub(r"^- 쪽번호는 (?:절별 배정 분량에 맞춰 조판한 장별 쪽입니다|제출본과 같은 조건).*$", note_pages, s, flags=re.M)
        s = re.sub(r"^- 본문 분량은 200페이지\(100장\) 이내 기준 \[RFP Ⅴ-1-나\] 안에서 .*$", note_volume, s, flags=re.M)
        s = re.sub(SEC + r"-(\d+): " + OLD_RANGE, lambda m: f"{m.group(1)}-{m.group(2)}: " + rng[(m.group(1), int(m.group(2)))], s)
        out, chap, in_t1 = [], None, False
        for ln in s.split("\n"):
            if ln.startswith("| 장 | 절 | 제목(RFP 붙임2 원문)"):
                in_t1 = True
            elif in_t1 and not ln.startswith("|"):
                in_t1 = False
            if in_t1 and not ln.startswith(("|---", "| 장 |")):
                cells = [c.strip() for c in ln.strip().strip("|").split("|")]
                m = re.match(SEC + r"\.", cells[0])
                if m:
                    chap = m.group(1)
                sec = 0 if cells[1] == "-" else int(cells[1])
                ln = re.sub(OLD_RANGE + r" \|$", rng[(chap, sec)] + " |", ln)
            out.append(ln)
        s = "\n".join(out)
        if s != s0:
            open(f, "w", encoding="utf-8", newline="").write(s); changed = True
    return changed


def main(sample):
    md = os.path.join(sample, "proposal.md")
    files = [os.path.join(sample, "chapters", "01.md"), md]
    tmp = tempfile.mkdtemp(prefix="pgref_")
    docx, pdf = os.path.join(tmp, "p.docx"), os.path.join(tmp, "p.pdf")
    for _ in range(3):
        subprocess.run([sys.executable, "-I", os.path.join(HERE, "build_docx.py"), md, docx], check=True, capture_output=True)
        to_pdf(docx, pdf)
        pj = measure(pdf, md)
        if not apply(pj, files):
            break
    subprocess.run([sys.executable, "-I", os.path.join(HERE, "build_docx.py"), md, os.path.join(sample, "proposal.docx")], check=True)
    print(json.dumps({"pdf_pages": pj["pdf_pages"], "chapters": pj["chapters"],
                      "sections": [(h["chap"], h["sec"], h["start"], h["end"]) for h in pj["heads"]]}, ensure_ascii=False))


if __name__ == "__main__":
    main(sys.argv[1])
