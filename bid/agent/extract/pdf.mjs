// PDF → 텍스트 (Node 만, 최선 노력). 쪽마다 [p.N] 표시.
// FlateDecode 스트림, 객체 스트림(ObjStm), ToUnicode CMap(bfchar/bfrange), Tj/TJ/'/" 연산자를 처리한다.
// 스캔 PDF 처럼 글자가 없거나 깨지면 품질 검사(quality)에서 ocr_needed 가 된다.
// Python + pypdf 가 있으면 extract/py/extract.py 가 더 나은 결과를 줄 수 있다 (index.mjs 가 고른다).
import zlib from "node:zlib";
import { ExtractError } from "./hwpx.mjs";

const latin = (b) => b.toString("latin1");

function inflate(buf) {
  try { return zlib.inflateSync(buf, { maxOutputLength: 200 * 1024 * 1024 }); } catch {}
  try { return zlib.inflateSync(buf, { finishFlush: zlib.constants.Z_SYNC_FLUSH, maxOutputLength: 200 * 1024 * 1024 }); } catch {}
  try { return zlib.inflateRawSync(buf, { maxOutputLength: 200 * 1024 * 1024 }); } catch {}
  return null;
}

/** 객체 표: num → { dict: string, stream: Buffer|null } */
export function parseObjects(buf) {
  const s = latin(buf);
  const objs = new Map();
  const re = /(\d+)\s+(\d+)\s+obj\b/g;
  let m;
  while ((m = re.exec(s))) {
    const num = Number(m[1]);
    const start = m.index + m[0].length;
    const end = s.indexOf("endobj", start);
    if (end < 0) break;
    let body = s.slice(start, end);
    let stream = null;
    const si = body.indexOf("stream");
    if (si >= 0 && /^\s*<</.test(body)) {
      const dict = body.slice(0, si);
      let ds = start + si + 6;
      if (s[ds] === "\r") ds++;
      if (s[ds] === "\n") ds++;
      const lenM = dict.match(/\/Length\s+(\d+)(?!\s+\d+\s+R)/);
      let de = lenM ? ds + Number(lenM[1]) : s.indexOf("endstream", ds);
      if (de > end || de < ds) de = s.indexOf("endstream", ds);
      stream = buf.subarray(ds, de);
      body = dict;
    }
    objs.set(num, { dict: body, stream });
    re.lastIndex = end + 6;
  }
  // 객체 스트림 안의 객체
  for (const [, o] of [...objs]) {
    if (!o.stream || !/\/Type\s*\/ObjStm/.test(o.dict)) continue;
    const data = decodeStream(o);
    if (!data) continue;
    const n = Number(o.dict.match(/\/N\s+(\d+)/)?.[1] || 0);
    const first = Number(o.dict.match(/\/First\s+(\d+)/)?.[1] || 0);
    const txt = latin(data);
    const nums = txt.slice(0, first).trim().split(/\s+/).map(Number);
    for (let i = 0; i < n; i++) {
      const on = nums[i * 2], off = first + nums[i * 2 + 1];
      const next = i + 1 < n ? first + nums[i * 2 + 3] : txt.length;
      if (!objs.has(on)) objs.set(on, { dict: txt.slice(off, next), stream: null });
    }
  }
  return objs;
}

export function decodeStream(o) {
  if (!o?.stream) return null;
  const f = o.dict.match(/\/Filter\s*(\[[^\]]*\]|\/\w+)/)?.[1] || "";
  if (!f) return o.stream;
  if (/FlateDecode/.test(f) && !/DCT|JPX|CCITT|JBIG/.test(f)) return inflate(o.stream);
  return null;
}

const ref = (s, key) => { const m = String(s).match(new RegExp(`/${key}\\s+(\\d+)\\s+\\d+\\s+R`)); return m ? Number(m[1]) : null; };

/** ToUnicode CMap 파싱 → { map: Map(code→string), bytes: 1|2 } */
export function parseCMap(text) {
  const map = new Map();
  let bytes = 1;
  const cs = text.match(/begincodespacerange([\s\S]*?)endcodespacerange/);
  if (cs) { const h = cs[1].match(/<([0-9a-fA-F]+)>/); if (h && h[1].length >= 4) bytes = 2; }
  const hexStr = (h) => { let s = ""; for (let i = 0; i + 3 < h.length + 1; i += 4) s += String.fromCharCode(parseInt(h.slice(i, i + 4).padEnd(4, "0"), 16)); return s; };
  for (const blk of text.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
    for (const m of blk[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]*)>/g)) { map.set(parseInt(m[1], 16), hexStr(m[2])); if (m[1].length >= 4) bytes = 2; }
  }
  for (const blk of text.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
    for (const m of blk[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(<[0-9a-fA-F]*>|\[[^\]]*\])/g)) {
      const lo = parseInt(m[1], 16), hi = Math.min(parseInt(m[2], 16), lo + 65535);
      if (m[1].length >= 4) bytes = 2;
      if (m[3].startsWith("[")) {
        const items = [...m[3].matchAll(/<([0-9a-fA-F]*)>/g)].map((x) => hexStr(x[1]));
        for (let c = lo; c <= hi && c - lo < items.length; c++) map.set(c, items[c - lo]);
      } else {
        const base = m[3].slice(1, -1);
        const head = base.length > 4 ? hexStr(base.slice(0, -4)) : "";
        const last = parseInt(base.slice(-4) || "0", 16);
        for (let c = lo; c <= hi; c++) map.set(c, head + String.fromCharCode(last + (c - lo)));
      }
    }
  }
  return { map, bytes };
}

/** 내용 스트림 토큰화 */
function* tokens(s) {
  let i = 0;
  const n = s.length;
  while (i < n) {
    const c = s[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === "%") { while (i < n && s[i] !== "\n" && s[i] !== "\r") i++; continue; }
    if (c === "(") {
      let depth = 1, j = i + 1, out = [];
      while (j < n && depth > 0) {
        const ch = s[j];
        if (ch === "\\") {
          const nx = s[j + 1];
          const esc = { n: 10, r: 13, t: 9, b: 8, f: 12, "(": 40, ")": 41, "\\": 92 }[nx];
          if (esc !== undefined) { out.push(esc); j += 2; continue; }
          if (/[0-7]/.test(nx)) { const oct = s.slice(j + 1, j + 4).match(/^[0-7]{1,3}/)[0]; out.push(parseInt(oct, 8) & 255); j += 1 + oct.length; continue; }
          j += 2; continue;
        }
        if (ch === "(") depth++;
        else if (ch === ")") { depth--; if (!depth) break; }
        out.push(ch.charCodeAt(0) & 255);
        j++;
      }
      yield { t: "str", v: Buffer.from(out) };
      i = j + 1; continue;
    }
    if (c === "<" && s[i + 1] !== "<") {
      const j = s.indexOf(">", i);
      const hex = s.slice(i + 1, j < 0 ? n : j).replace(/\s+/g, "");
      yield { t: "str", v: Buffer.from(hex.length % 2 ? hex + "0" : hex, "hex") };
      i = j < 0 ? n : j + 1; continue;
    }
    if (c === "[" || c === "]") { yield { t: c }; i++; continue; }
    if (c === "<" || c === ">") { i += 2; yield { t: c + c }; continue; }
    if (c === "/") { let j = i + 1; while (j < n && !/[\s/\[\]()<>{}%]/.test(s[j])) j++; yield { t: "name", v: s.slice(i + 1, j) }; i = j; continue; }
    let j = i;
    while (j < n && !/[\s/\[\]()<>{}%]/.test(s[j])) j++;
    if (j === i) { i++; continue; }
    const w = s.slice(i, j);
    i = j;
    if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(w)) yield { t: "num", v: Number(w) };
    else yield { t: "op", v: w };
  }
}

function decodeStr(bytes, font) {
  if (font?.cmap) {
    const { map, bytes: nb } = font.cmap;
    let s = "";
    for (let i = 0; i + nb - 1 < bytes.length; i += nb) {
      const code = nb === 2 ? bytes.readUInt16BE(i) : bytes[i];
      s += map.get(code) ?? (nb === 1 ? String.fromCharCode(code) : "�");
    }
    return s;
  }
  if (font?.identity) return "�".repeat(Math.max(1, bytes.length >> 1));
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) return bytes.subarray(2).swap16().toString("utf16le");
  return latin(bytes);
}

export function contentToText(content, fonts) {
  let out = "", font = null, lastY = null;
  const stack = [];
  const nl = () => { if (out && !out.endsWith("\n")) out += "\n"; };
  for (const tk of tokens(content)) {
    if (tk.t !== "op") { stack.push(tk); if (stack.length > 64) stack.shift(); continue; }
    const op = tk.v;
    switch (op) {
      case "Tf": { const name = stack.filter((x) => x.t === "name").pop()?.v; font = fonts.get(name) || null; break; }
      case "Tj": { const s = stack.filter((x) => x.t === "str").pop(); if (s) out += decodeStr(s.v, font); break; }
      case "'": case '"': { nl(); const s = stack.filter((x) => x.t === "str").pop(); if (s) out += decodeStr(s.v, font); break; }
      case "TJ": {
        let start = stack.map((x) => x.t).lastIndexOf("[");
        for (const x of stack.slice(start + 1)) {
          if (x.t === "str") out += decodeStr(x.v, font);
          else if (x.t === "num" && x.v < -200) out += " ";
        }
        break;
      }
      case "Td": case "TD": { const nums = stack.filter((x) => x.t === "num"); const ty = nums[nums.length - 1]?.v; if (ty && Math.abs(ty) > 0.5) nl(); else out += out.endsWith(" ") ? "" : ""; break; }
      case "Tm": { const nums = stack.filter((x) => x.t === "num"); const y = nums[nums.length - 1]?.v; if (lastY != null && y != null && Math.abs(y - lastY) > 0.5) nl(); lastY = y; break; }
      case "T*": nl(); break;
      case "ET": out += out.endsWith("\n") || out.endsWith(" ") ? "" : " "; break;
      default: break;
    }
    stack.length = 0;
  }
  return out;
}

export function extractPdfNode(buf, { maxPages = 2000 } = {}) {
  if (latin(buf.subarray(0, 5)) !== "%PDF-") throw new ExtractError("failed", "PDF 형식이 아닙니다");
  const objs = parseObjects(buf);
  const trailerish = latin(buf.subarray(Math.max(0, buf.length - 4096)));
  const anyEncrypt = /\/Encrypt\s+\d+\s+\d+\s+R/.test(trailerish) || [...objs.values()].some((o) => /\/Type\s*\/XRef/.test(o.dict) && /\/Encrypt\s/.test(o.dict));
  if (anyEncrypt) throw new ExtractError("encrypted", "암호가 걸린 PDF");
  const get = (n) => objs.get(n);
  const resolveDict = (val) => { const m = String(val).match(/^\s*(\d+)\s+\d+\s+R/); return m ? get(Number(m[1]))?.dict || "" : val; };
  // 쪽 순서: Root → Pages → Kids
  let rootNum = ref(trailerish, "Root");
  if (rootNum == null) for (const [n, o] of objs) if (/\/Type\s*\/Catalog/.test(o.dict)) { rootNum = n; break; }
  const pages = [];
  const walk = (n, inherited, depth) => {
    const o = get(n);
    if (!o || depth > 30 || pages.length >= maxPages) return;
    const d = o.dict;
    const res = d.match(/\/Resources\s*(\d+\s+\d+\s+R|<<)/) ? n : inherited;
    if (/\/Type\s*\/Pages/.test(d)) {
      const kids = d.match(/\/Kids\s*\[([^\]]*)\]/)?.[1] || "";
      for (const k of kids.matchAll(/(\d+)\s+\d+\s+R/g)) walk(Number(k[1]), res, depth + 1);
    } else if (/\/Type\s*\/Page\b/.test(d)) pages.push({ num: n, resFrom: res });
  };
  const pagesRoot = rootNum != null ? ref(get(rootNum)?.dict || "", "Pages") : null;
  if (pagesRoot != null) walk(pagesRoot, null, 0);
  if (!pages.length) for (const [n, o] of objs) if (/\/Type\s*\/Page\b/.test(o.dict)) pages.push({ num: n, resFrom: n });
  const fontCache = new Map();
  const fontsFor = (pageNum) => {
    const pd = get(pageNum)?.dict || "";
    let resDict = pd.match(/\/Resources\s*(\d+\s+\d+\s+R)/) ? resolveDict(pd.match(/\/Resources\s*(\d+\s+\d+\s+R)/)[1]) : pd;
    let fontDict = "";
    const fr = resDict.match(/\/Font\s*(\d+\s+\d+\s+R)/);
    if (fr) fontDict = resolveDict(fr[1]);
    else { const fi = resDict.indexOf("/Font"); if (fi >= 0) { const st = resDict.indexOf("<<", fi); let dep = 0, j = st; for (; j < resDict.length; j++) { if (resDict.startsWith("<<", j)) { dep++; j++; } else if (resDict.startsWith(">>", j)) { dep--; j++; if (!dep) break; } } fontDict = resDict.slice(st, j + 1); } }
    const fonts = new Map();
    for (const m of fontDict.matchAll(/\/([^\s/<>\[\]()]+)\s+(\d+)\s+\d+\s+R/g)) {
      const fnum = Number(m[2]);
      if (!fontCache.has(fnum)) {
        const fd = get(fnum)?.dict || "";
        const tu = ref(fd, "ToUnicode");
        let cmap = null;
        if (tu != null) { const data = decodeStream(get(tu)); if (data) cmap = parseCMap(latin(data)); }
        fontCache.set(fnum, { cmap, identity: /Identity-H|Identity-V/.test(fd) });
      }
      fonts.set(m[1], fontCache.get(fnum));
    }
    return fonts;
  };
  const parts = [];
  pages.forEach((p, i) => {
    const pd = get(p.num)?.dict || "";
    const cm = pd.match(/\/Contents\s*(\[[^\]]*\]|\d+\s+\d+\s+R)/);
    if (!cm) { parts.push(`[p.${i + 1}]`); return; }
    const nums = [...cm[1].matchAll(/(\d+)\s+\d+\s+R/g)].map((x) => Number(x[1]));
    const content = nums.map((n) => { const d = decodeStream(get(n)); return d ? latin(d) : ""; }).join("\n");
    const fonts = fontsFor(p.resFrom ?? p.num);
    const text = contentToText(content, fonts).replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
    parts.push(`[p.${i + 1}]\n${text}`);
  });
  return { text: parts.join("\n\n"), pages: pages.length };
}
