// OLE 복합 문서(CFB) 읽기·쓰기. HWP 5.x 가 이 형식이다. 쓰기는 시험용 HWP 파일을 만들 때만 쓴다.
const END = 0xfffffffe, FREE = 0xffffffff, FATSECT = 0xfffffffd, NOSTREAM = 0xffffffff;

export class CfbError extends Error {}

/** → { streams: Map<"Storage/Stream", Buffer 읽기 함수>, list: string[], get(path) } */
export function readCfb(buf, { maxStream = 200 * 1024 * 1024 } = {}) {
  if (buf.length < 512 || buf.readUInt32BE(0) !== 0xd0cf11e0 || buf.readUInt32BE(4) !== 0xa1b11ae1) throw new CfbError("OLE 형식이 아닙니다");
  const ssz = 1 << buf.readUInt16LE(0x1e);
  const mssz = 1 << buf.readUInt16LE(0x20);
  if (ssz !== 512 && ssz !== 4096) throw new CfbError("섹터 크기 이상");
  const nFat = buf.readUInt32LE(0x2c);
  const dirStart = buf.readUInt32LE(0x30);
  const cutoff = buf.readUInt32LE(0x38);
  const miniFatStart = buf.readUInt32LE(0x3c);
  let difatNext = buf.readUInt32LE(0x44);
  const nDifat = buf.readUInt32LE(0x48);
  const secOff = (s) => ssz + s * ssz;
  const sector = (s) => {
    const o = secOff(s);
    if (o + ssz > buf.length) throw new CfbError("섹터가 파일 밖에 있습니다");
    return buf.subarray(o, o + ssz);
  };
  // DIFAT → FAT 섹터 목록
  const fatSecs = [];
  for (let i = 0; i < 109 && fatSecs.length < nFat; i++) fatSecs.push(buf.readUInt32LE(0x4c + i * 4));
  for (let k = 0; k < nDifat && difatNext !== END && difatNext !== FREE && fatSecs.length < nFat; k++) {
    const s = sector(difatNext);
    for (let i = 0; i < ssz / 4 - 1 && fatSecs.length < nFat; i++) fatSecs.push(s.readUInt32LE(i * 4));
    difatNext = s.readUInt32LE(ssz - 4);
  }
  const fat = [];
  for (const fs of fatSecs) { const s = sector(fs); for (let i = 0; i < ssz / 4; i++) fat.push(s.readUInt32LE(i * 4)); }
  const chain = (start, limitBytes) => {
    const out = [];
    const seen = new Set();
    for (let s = start; s !== END && s !== FREE; s = fat[s]) {
      if (s === undefined || seen.has(s)) throw new CfbError("섹터 체인 순환");
      seen.add(s);
      out.push(sector(s));
      if (out.length * ssz > limitBytes + ssz) throw new CfbError("스트림이 너무 큽니다");
    }
    return Buffer.concat(out);
  };
  const dir = chain(dirStart, 64 * 1024 * 1024);
  const entries = [];
  for (let o = 0; o + 128 <= dir.length; o += 128) {
    const nlen = dir.readUInt16LE(o + 0x40);
    const name = dir.subarray(o, o + Math.max(0, Math.min(64, nlen) - 2)).toString("utf16le");
    entries.push({ name, type: dir[o + 0x42], left: dir.readUInt32LE(o + 0x44), right: dir.readUInt32LE(o + 0x48),
      child: dir.readUInt32LE(o + 0x4c), start: dir.readUInt32LE(o + 0x74), size: dir.readUInt32LE(o + 0x78) });
  }
  const root = entries[0];
  if (!root || root.type !== 5) throw new CfbError("루트 항목이 없습니다");
  const miniStream = root.start !== END && root.size ? chain(root.start, root.size).subarray(0, root.size) : Buffer.alloc(0);
  const miniFat = [];
  if (miniFatStart !== END && miniFatStart !== FREE) {
    const mf = chain(miniFatStart, 64 * 1024 * 1024);
    for (let i = 0; i + 4 <= mf.length; i += 4) miniFat.push(mf.readUInt32LE(i));
  }
  const readEntry = (e) => {
    if (e.size > maxStream) throw new CfbError("스트림이 너무 큽니다");
    if (e.size < cutoff) {
      const out = [];
      const seen = new Set();
      for (let s = e.start; s !== END && s !== FREE && out.length * mssz < e.size; s = miniFat[s]) {
        if (s === undefined || seen.has(s)) throw new CfbError("미니 체인 순환");
        seen.add(s);
        out.push(miniStream.subarray(s * mssz, s * mssz + mssz));
      }
      return Buffer.concat(out).subarray(0, e.size);
    }
    return chain(e.start, e.size).subarray(0, e.size);
  };
  const paths = new Map();
  const visit = (idx, prefix, depth) => {
    const stack = [idx];
    const seen = new Set();
    while (stack.length) {
      const i = stack.pop();
      if (i === NOSTREAM || i >= entries.length || seen.has(i)) continue;
      seen.add(i);
      const e = entries[i];
      stack.push(e.left, e.right);
      const p = prefix ? `${prefix}/${e.name}` : e.name;
      if (e.type === 2) paths.set(p, e);
      else if (e.type === 1 && depth < 8) visit(e.child, p, depth + 1);
    }
  };
  visit(root.child, "", 0);
  return {
    list: [...paths.keys()],
    get(path) { const e = paths.get(path); return e ? readEntry(e) : null; },
  };
}

/** 시험용 CFB 만들기. streams: { "FileHeader": Buffer, "BodyText/Section0": Buffer, ... } */
export function writeCfb(streams) {
  const ssz = 512, mssz = 64, cutoff = 4096;
  // 디렉터리 트리
  const entries = [{ name: "Root Entry", type: 5, kids: [], data: null }];
  const storages = new Map([["", 0]]);
  for (const [path, data] of Object.entries(streams)) {
    const parts = path.split("/");
    let parent = 0, acc = "";
    for (let i = 0; i < parts.length - 1; i++) {
      acc = acc ? `${acc}/${parts[i]}` : parts[i];
      if (!storages.has(acc)) { entries.push({ name: parts[i], type: 1, kids: [], data: null }); storages.set(acc, entries.length - 1); entries[parent].kids.push(entries.length - 1); }
      parent = storages.get(acc);
    }
    entries.push({ name: parts[parts.length - 1], type: 2, kids: [], data: Buffer.from(data) });
    entries[parent].kids.push(entries.length - 1);
  }
  // 미니 스트림과 큰 스트림 나누기
  const mini = [], miniFat = [];
  const big = [];
  for (const e of entries) {
    if (e.type !== 2) continue;
    if (e.data.length < cutoff) {
      e.start = e.data.length ? mini.length : END;
      const n = Math.ceil(e.data.length / mssz);
      for (let i = 0; i < n; i++) { mini.push(Buffer.concat([e.data.subarray(i * mssz, (i + 1) * mssz), Buffer.alloc(mssz)]).subarray(0, mssz)); miniFat.push(i === n - 1 ? END : mini.length); }
    } else big.push(e);
  }
  const miniBuf = Buffer.concat(mini);
  const nDir = Math.ceil((entries.length * 128) / ssz);
  const nMiniFat = Math.ceil((miniFat.length * 4) / ssz);
  const nMini = Math.ceil(miniBuf.length / ssz);
  const nBig = big.reduce((a, e) => a + Math.ceil(e.data.length / ssz), 0);
  let nFat = 1;
  while (nFat * (ssz / 4) < nFat + nDir + nMiniFat + nMini + nBig) nFat++;
  const fat = [];
  let next = 0;
  const alloc = (n) => { const start = next; for (let i = 0; i < n; i++) fat[next + i] = i === n - 1 ? END : next + i + 1; next += n; return n ? start : END; };
  for (let i = 0; i < nFat; i++) fat[next++] = FATSECT;
  const dirStart = alloc(nDir);
  const miniFatStart = alloc(nMiniFat);
  const miniStart = alloc(nMini);
  for (const e of big) e.start = alloc(Math.ceil(e.data.length / ssz));
  entries[0].start = miniBuf.length ? miniStart : END;
  entries[0].size = miniBuf.length;
  // 형제들은 오른쪽 사슬로 잇는다 (이름 길이·대문자 순)
  const cmp = (a, b) => entries[a].name.length - entries[b].name.length || (entries[a].name.toUpperCase() < entries[b].name.toUpperCase() ? -1 : 1);
  for (const e of entries) { e.left = NOSTREAM; e.right = NOSTREAM; e.child = NOSTREAM; }
  for (const e of entries) {
    const kids = e.kids.slice().sort(cmp);
    if (kids.length) e.child = kids[0];
    for (let i = 0; i < kids.length - 1; i++) entries[kids[i]].right = kids[i + 1];
  }
  const dir = Buffer.alloc(nDir * ssz);
  entries.forEach((e, i) => {
    const o = i * 128;
    const nb = Buffer.from(e.name + "\0", "utf16le");
    nb.copy(dir, o, 0, Math.min(64, nb.length));
    dir.writeUInt16LE(Math.min(64, nb.length), o + 0x40);
    dir[o + 0x42] = e.type; dir[o + 0x43] = 1;
    dir.writeUInt32LE(e.left, o + 0x44); dir.writeUInt32LE(e.right, o + 0x48); dir.writeUInt32LE(e.child, o + 0x4c);
    dir.writeUInt32LE(e.type === 1 ? 0 : (e.start ?? END), o + 0x74);
    dir.writeUInt32LE(e.type === 2 ? e.data.length : e.type === 5 ? e.size : 0, o + 0x78);
  });
  for (let i = entries.length; i < nDir * 4; i++) { dir.writeUInt32LE(NOSTREAM, i * 128 + 0x44); dir.writeUInt32LE(NOSTREAM, i * 128 + 0x48); dir.writeUInt32LE(NOSTREAM, i * 128 + 0x4c); }
  const header = Buffer.alloc(512);
  header.writeUInt32BE(0xd0cf11e0, 0); header.writeUInt32BE(0xa1b11ae1, 4);
  header.writeUInt16LE(0x3e, 0x18); header.writeUInt16LE(3, 0x1a); header.writeUInt16LE(0xfffe, 0x1c);
  header.writeUInt16LE(9, 0x1e); header.writeUInt16LE(6, 0x20);
  header.writeUInt32LE(nFat, 0x2c); header.writeUInt32LE(dirStart, 0x30); header.writeUInt32LE(cutoff, 0x38);
  header.writeUInt32LE(nMiniFat ? miniFatStart : END, 0x3c); header.writeUInt32LE(nMiniFat, 0x40);
  header.writeUInt32LE(END, 0x44); header.writeUInt32LE(0, 0x48);
  for (let i = 0; i < 109; i++) header.writeUInt32LE(i < nFat ? i : FREE, 0x4c + i * 4);
  const fatBuf = Buffer.alloc(nFat * ssz, 0xff);
  fat.forEach((v, i) => fatBuf.writeUInt32LE(v >>> 0, i * 4));
  const mfBuf = Buffer.alloc(nMiniFat * ssz, 0xff);
  miniFat.forEach((v, i) => mfBuf.writeUInt32LE(v >>> 0, i * 4));
  const pad = (b) => Buffer.concat([b, Buffer.alloc((ssz - (b.length % ssz)) % ssz)]);
  return Buffer.concat([header, fatBuf, dir, mfBuf, pad(miniBuf), ...big.map((e) => pad(e.data))]);
}
