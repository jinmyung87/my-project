# 선택 사항: Python 이 있고 pypdf / olefile 이 설치돼 있으면 쓰는 추출기.
# 실행: python -I extract.py <type: pdf|hwp> <file>
# 출력: JSON 한 줄 {"ok": true, "text": "...", "pages": N} 또는 {"ok": false, "status": "...", "error": "..."}
# 패키지가 없으면 {"ok": false, "status": "unavailable"} 를 내고, 에이전트는 Node 추출기를 쓴다.
import json
import sys
import zlib
import struct


def out(obj):
    sys.stdout.write(json.dumps(obj, ensure_ascii=False))
    sys.stdout.flush()


def pdf(path):
    try:
        from pypdf import PdfReader
    except Exception:
        return {"ok": False, "status": "unavailable", "error": "pypdf 없음"}
    r = PdfReader(path)
    if r.is_encrypted:
        try:
            if not r.decrypt(""):
                return {"ok": False, "status": "encrypted", "error": "암호가 걸린 PDF"}
        except Exception:
            return {"ok": False, "status": "encrypted", "error": "암호가 걸린 PDF"}
    parts = []
    for i, page in enumerate(r.pages[:2000]):
        try:
            t = page.extract_text() or ""
        except Exception:
            t = ""
        parts.append("[p.%d]\n%s" % (i + 1, t.strip()))
    return {"ok": True, "text": "\n\n".join(parts), "pages": len(r.pages)}


def hwp(path):
    try:
        import olefile
    except Exception:
        return {"ok": False, "status": "unavailable", "error": "olefile 없음"}
    f = olefile.OleFileIO(path)
    header = f.openstream("FileHeader").read()
    props = struct.unpack("<I", header[36:40])[0]
    if props & 2 or props & 4:
        return {"ok": False, "status": "encrypted", "error": "암호 또는 배포용 HWP"}
    compressed = bool(props & 1)
    secs = sorted([e for e in f.listdir() if len(e) == 2 and e[0] == "BodyText" and e[1].startswith("Section")],
                  key=lambda e: int(e[1][7:] or 0))
    lines = []
    for s in secs:
        data = f.openstream("/".join(s)).read()
        if compressed:
            data = zlib.decompress(data, -15)
        i = 0
        while i + 4 <= len(data):
            h = struct.unpack("<I", data[i:i + 4])[0]
            tag, size = h & 0x3FF, (h >> 20) & 0xFFF
            i += 4
            if size == 0xFFF:
                size = struct.unpack("<I", data[i:i + 4])[0]
                i += 4
            rec = data[i:i + size]
            i += size
            if tag == 67:
                t, k = [], 0
                while k + 1 < len(rec):
                    c = struct.unpack("<H", rec[k:k + 2])[0]
                    if c >= 32:
                        t.append(chr(c)); k += 2
                    elif c in (0, 10, 13) or 24 <= c <= 31:
                        if c == 10:
                            t.append("\n")
                        k += 2
                    else:
                        if c == 9:
                            t.append("\t")
                        k += 16
                s2 = "".join(t).strip()
                if s2:
                    lines.append(s2)
    return {"ok": True, "text": "\n".join(lines), "pages": None}


def main():
    if len(sys.argv) != 3:
        out({"ok": False, "status": "failed", "error": "usage"})
        return
    kind, path = sys.argv[1], sys.argv[2]
    try:
        if kind == "pdf":
            out(pdf(path))
        elif kind == "hwp":
            out(hwp(path))
        else:
            out({"ok": False, "status": "failed", "error": "unknown type"})
    except Exception as e:  # noqa: BLE001
        out({"ok": False, "status": "failed", "error": str(e)[:300]})


if __name__ == "__main__":
    main()
