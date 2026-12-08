// ZIP 읽기·쓰기 (Node zlib 만 사용).
// 읽기 안전 장치: 항목 수, 압축률, 전체 크기, 경로 탈출(zip slip), 암호화, zip64 거절.
// 파일 이름은 UTF-8 표시(bit 11)가 없으면 CP949 로 읽는다 (한국 공공기관 ZIP 대부분).
import zlib from "node:zlib";
import path from "node:path";

export class ZipError extends Error {
  constructor(code, msg) { super(msg || code); this.code = code; }
}

export const ZIP_LIMITS = Object.freeze({ maxEntries: 1000, maxRatio: 100, maxTotal: 300 * 1024 * 1024, maxEntry: 100 * 1024 * 1024 });

const cp949 = new TextDecoder("euc-kr");
const utf8 = new TextDecoder("utf-8");

/** ZIP 안의 이름을 안전한 상대 경로로 바꾼다. 위험하면 null */
export function safeEntryName(name) {
  const n = String(name).replace(/\\/g, "/");
  if (!n || n.includes("\0")) return null;
  if (n.startsWith("/") || /^[a-zA-Z]:/.test(n)) return null;
  const parts = n.split("/").filter((p) => p !== "" && p !== ".");
  if (parts.some((p) => p === "..")) return null;
  return parts.join("/");
}

/** base 아래로만 붙인다. 벗어나면 throw */
export function safeJoin(base, rel) {
  const r = safeEntryName(rel);
  if (r == null) throw new ZipError("slip", `위험한 경로: ${String(rel).slice(0, 80)}`);
  const full = path.resolve(base, r);
  const root = path.resolve(base) + path.sep;
  if (!full.startsWith(root)) throw new ZipError("slip", `위험한 경로: ${String(rel).slice(0, 80)}`);
  return full;
}

function findEocd(buf) {
  const min = Math.max(0, buf.length - 65557);
  for (let i = buf.length - 22; i >= min; i--) if (buf.readUInt32LE(i) === 0x06054b50) return i;
  return -1;
}

/**
 * ZIP 목록을 읽는다. → { entries, read(entry) }
 * entries: [{ name, rawName, utf8, method, csize, usize, offset, encrypted, isDir }]
 */
export function readZip(buf, limits = {}) {
  const L = { ...ZIP_LIMITS, ...limits };
  if (!Buffer.isBuffer(buf) || buf.length < 22) throw new ZipError("format", "ZIP 형식이 아닙니다");
  const eocd = findEocd(buf);
  if (eocd < 0) throw new ZipError("format", "ZIP 끝 레코드를 찾지 못했습니다");
  if (eocd >= 20 && buf.readUInt32LE(eocd - 20) === 0x07064b50) throw new ZipError("zip64", "zip64");
  const total = buf.readUInt16LE(eocd + 10);
  const cdSize = buf.readUInt32LE(eocd + 12);
  const cdOff = buf.readUInt32LE(eocd + 16);
  if (total === 0xffff || cdSize === 0xffffffff || cdOff === 0xffffffff) throw new ZipError("zip64", "zip64");
  if (total > L.maxEntries) throw new ZipError("entries", `항목이 너무 많습니다 (${total})`);
  if (cdOff + cdSize > buf.length) throw new ZipError("format", "중앙 디렉터리가 파일 밖에 있습니다");
  const entries = [];
  let p = cdOff, sumU = 0;
  for (let i = 0; i < total; i++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50) throw new ZipError("format", "중앙 디렉터리 항목이 깨졌습니다");
    const flags = buf.readUInt16LE(p + 8);
    const method = buf.readUInt16LE(p + 10);
    const csize = buf.readUInt32LE(p + 20);
    const usize = buf.readUInt32LE(p + 24);
    const nlen = buf.readUInt16LE(p + 28), xlen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32);
    const offset = buf.readUInt32LE(p + 42);
    if (csize === 0xffffffff || usize === 0xffffffff || offset === 0xffffffff) throw new ZipError("zip64", "zip64");
    const rawName = buf.subarray(p + 46, p + 46 + nlen);
    const isUtf8 = (flags & 0x800) !== 0;
    const name = (isUtf8 ? utf8 : cp949).decode(rawName);
    const isDir = name.endsWith("/") || name.endsWith("\\");
    if (!isDir) {
      if (usize > L.maxEntry) throw new ZipError("size", `항목이 너무 큽니다: ${name.slice(0, 60)}`);
      if (csize > 0 && usize / csize > L.maxRatio) throw new ZipError("ratio", `압축률이 비정상입니다: ${name.slice(0, 60)}`);
      if (csize === 0 && usize > 0) throw new ZipError("ratio", "압축률이 비정상입니다");
      sumU += usize;
      if (sumU > L.maxTotal) throw new ZipError("total", "풀었을 때 전체 크기가 너무 큽니다");
    }
    entries.push({ name, utf8: isUtf8, method, csize, usize, offset, encrypted: (flags & 1) !== 0, isDir });
    p += 46 + nlen + xlen + clen;
  }
  function read(e) {
    if (e.encrypted) throw new ZipError("encrypted", "암호가 걸린 항목입니다");
    const o = e.offset;
    if (o + 30 > buf.length || buf.readUInt32LE(o) !== 0x04034b50) throw new ZipError("format", "로컬 헤더가 깨졌습니다");
    const start = o + 30 + buf.readUInt16LE(o + 26) + buf.readUInt16LE(o + 28);
    const data = buf.subarray(start, start + e.csize);
    let out;
    if (e.method === 0) out = Buffer.from(data);
    else if (e.method === 8) {
      try { out = zlib.inflateRawSync(data, { maxOutputLength: Math.max(1, e.usize) + 1 }); }
      catch (err) { throw new ZipError("ratio", "압축을 풀 수 없거나 선언보다 큽니다"); }
    } else throw new ZipError("method", `지원하지 않는 압축 방식 ${e.method}`);
    if (out.length !== e.usize) throw new ZipError("size", "풀린 크기가 선언과 다릅니다");
    return out;
  }
  return { entries, read };
}

/** 이름으로 항목 찾기 (대소문자 무시) */
export function zipGet(z, name) {
  const lower = name.toLowerCase();
  const e = z.entries.find((x) => x.name.replace(/\\/g, "/").toLowerCase() === lower);
  return e ? z.read(e) : null;
}

// ------------------------------------------------------------------ 쓰기
const DOS_TIME = (12 << 11) | (0 << 5); // 12:00:00
const DOS_DATE = ((2026 - 1980) << 9) | (1 << 5) | 1; // 2026-01-01

/** files: [{ name, data: Buffer|string, store?: boolean, nameBytes?: Buffer (UTF-8 표시 없이 그대로 쓴다. 시험용) }] → Buffer */
export function writeZip(files) {
  const locals = [], centrals = [];
  let offset = 0;
  for (const f of files) {
    const nameBuf = f.nameBytes || Buffer.from(f.name, "utf8");
    const gp = f.nameBytes ? 0 : 0x800;
    const data = Buffer.isBuffer(f.data) ? f.data : Buffer.from(String(f.data), "utf8");
    const store = !!f.store;
    const comp = store ? data : zlib.deflateRawSync(data, { level: 6 });
    const crc = zlib.crc32(data) >>> 0;
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(gp, 6);
    lh.writeUInt16LE(store ? 0 : 8, 8); lh.writeUInt16LE(DOS_TIME, 10); lh.writeUInt16LE(DOS_DATE, 12);
    lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(data.length, 22);
    lh.writeUInt16LE(nameBuf.length, 26); lh.writeUInt16LE(0, 28);
    locals.push(lh, nameBuf, comp);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(gp, 8);
    ch.writeUInt16LE(store ? 0 : 8, 10); ch.writeUInt16LE(DOS_TIME, 12); ch.writeUInt16LE(DOS_DATE, 14);
    ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(data.length, 24);
    ch.writeUInt16LE(nameBuf.length, 28); ch.writeUInt32LE(offset, 42);
    centrals.push(ch, nameBuf);
    offset += 30 + nameBuf.length + comp.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}
