// 시험용 문서 만들기 (실제 공고 파일 대신 합성). 실제 공공 RFP .hwp 로 하는 시험은 test/fixtures/real/ 에 파일을 넣으면 돈다.
import zlib from "node:zlib";
import { writeZip } from "../lib/zip.mjs";
import { writeCfb } from "../lib/cfb.mjs";

export function hwpxFixture() {
  const sec = `<?xml version="1.0" encoding="UTF-8"?><hs:sec xmlns:hs="http://www.hancom.co.kr/hwpml/2011/section" xmlns:hp="http://www.hancom.co.kr/hwpml/2011/paragraph">
<hp:p><hp:run><hp:t>제안요청서 &amp; 과업 범위</hp:t></hp:run></hp:p>
<hp:p><hp:run><hp:tbl><hp:tr><hp:tc><hp:subList><hp:p><hp:run><hp:t>구분</hp:t></hp:run></hp:p></hp:subList></hp:tc><hp:tc><hp:subList><hp:p><hp:run><hp:t>내용</hp:t></hp:run></hp:p></hp:subList></hp:tc></hp:tr>
<hp:tr><hp:tc><hp:subList><hp:p><hp:run><hp:t>정기점검</hp:t></hp:run></hp:p></hp:subList></hp:tc><hp:tc><hp:subList><hp:p><hp:run><hp:t>월 1회</hp:t></hp:run></hp:p></hp:subList></hp:tc></hp:tr></hp:tbl></hp:run></hp:p>
<hp:p><hp:run><hp:t>장애 통보 후 2시간 이내 도착</hp:t></hp:run></hp:p></hs:sec>`;
  return writeZip([
    { name: "mimetype", data: "application/hwp+zip", store: true },
    { name: "Contents/section0.xml", data: sec },
    { name: "META-INF/manifest.xml", data: "<manifest/>" },
  ]);
}

/** 줄마다 문단 하나인 HWPX */
export function hwpxLines(lines) {
  const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const sec = `<?xml version="1.0" encoding="UTF-8"?><hs:sec xmlns:hs="s" xmlns:hp="p">${lines.map((l) => `<hp:p><hp:run><hp:t>${esc(l)}</hp:t></hp:run></hp:p>`).join("\n")}</hs:sec>`;
  return writeZip([{ name: "mimetype", data: "application/hwp+zip", store: true }, { name: "Contents/section0.xml", data: sec }]);
}

function rec(tag, level, data) {
  const h = Buffer.alloc(4);
  h.writeUInt32LE((tag & 0x3ff) | ((level & 0x3ff) << 10) | (data.length << 20));
  return Buffer.concat([h, data]);
}
const paraText = (s) => Buffer.concat([Buffer.from(s, "utf16le"), Buffer.from([13, 0])]);

/** HWP 5 (압축) : 문단 2개 + 2x2 표 */
export function hwp5Fixture({ compressed = true, password = false } = {}) {
  const fh = Buffer.alloc(256);
  fh.write("HWP Document File", 0, "latin1");
  fh.writeUInt32LE(0x05000300, 32);
  fh.writeUInt32LE((compressed ? 1 : 0) | (password ? 2 : 0), 36);
  const ctrlTbl = Buffer.alloc(8); ctrlTbl.write(" lbt", 0, "latin1");
  const table = Buffer.alloc(10); table.writeUInt16LE(2, 4); table.writeUInt16LE(2, 6);
  const cell = (row, col) => { const b = Buffer.alloc(16); b.writeUInt16LE(1, 0); b.writeUInt16LE(col, 8); b.writeUInt16LE(row, 10); return b; };
  const body = Buffer.concat([
    rec(66, 0, Buffer.alloc(22)), rec(67, 1, paraText("사업명: 시험 정보시스템 유지관리")),
    rec(66, 0, Buffer.alloc(22)), rec(71, 1, ctrlTbl), rec(77, 2, table),
    rec(72, 2, cell(0, 0)), rec(67, 3, paraText("항목")), rec(72, 2, cell(0, 1)), rec(67, 3, paraText("배점")),
    rec(72, 2, cell(1, 0)), rec(67, 3, paraText("기술능력")), rec(72, 2, cell(1, 1)), rec(67, 3, paraText("90")),
    rec(66, 0, Buffer.alloc(22)), rec(67, 1, paraText("끝 문단입니다")),
  ]);
  return writeCfb({ FileHeader: fh, "BodyText/Section0": compressed ? zlib.deflateRawSync(body) : body });
}

/** 글자가 깨진(스캔본 같은) PDF */
export function garbagePdf() {
  const content = "BT /F1 12 Tf 72 700 Td (\x01\x02\x03\x04\x05 qzx qzx) Tj ET";
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let s = "%PDF-1.4\n";
  const offs = [];
  objs.forEach((o, i) => { offs.push(s.length); s += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const x = s.length;
  s += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => String(o).padStart(10, "0") + " 00000 n \n").join("")}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`;
  return Buffer.from(s, "latin1");
}
