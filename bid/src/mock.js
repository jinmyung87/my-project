// G2B_MOCK=1 일 때 사용하는 가짜 응답 (공식 명세의 필드명·형식 그대로). 로컬 테스트 전용.
const SAMPLES = [
  ["용역", "2027년 청사 시설물 청소용역", "서울특별시 강남구", "제한경쟁", 129834000, "건물청소서비스", ["서울특별시"], "건물위생관리업"],
  ["용역", "홈페이지 유지관리 및 보안취약점 점검 용역", "부산광역시 해운대구", "일반경쟁", 48000000, "웹사이트유지보수서비스", [], "소프트웨어사업자"],
  ["물품", "사무용 노트북 구매(50대)", "한국전력공사", "일반경쟁", 72500000, "노트북컴퓨터", [], ""],
  ["공사", "○○초등학교 외벽 도장공사", "경기도교육청", "제한경쟁", 310000000, "도장공사", ["경기도"], "실내건축공사업"],
  ["용역", "2027년 도로변 가로수 전정 및 병해충 방제 용역", "대구광역시 수성구", "제한경쟁", 85000000, "조경관리서비스", ["대구광역시"], "조경식재·시설물공사업"],
  ["물품", "CCTV 카메라 및 저장장치 구매설치", "부산광역시 북구", "제한경쟁", 154000000, "영상감시장치", ["부산광역시"], ""],
  ["용역", "구정 홍보영상 제작 용역", "서울특별시 마포구", "일반경쟁", 27000000, "동영상제작서비스", [], ""],
  ["공사", "하수관로 정비공사", "충청남도 아산시", "제한경쟁", 1250000000, "하수도공사", ["충청남도"], "토목공사업"],
];

function item(i, bgn) {
  const s = SAMPLES[i % SAMPLES.length];
  const day = `${bgn.slice(0, 4)}-${bgn.slice(4, 6)}-${bgn.slice(6, 8)}`;
  const d = new Date(`${day}T09:00:00Z`);
  const plus = (n) => new Date(d.getTime() + n * 864e5).toISOString().slice(0, 10);
  const no = `R${bgn.slice(2, 4)}BK${String(90000000 + Number(bgn.slice(4, 8)) * 10 + i).slice(-8)}`;
  return {
    kind: s[0],
    row: {
      bidNtceNo: no, bidNtceOrd: "000", reNtceYn: "N", ntceKindNm: "등록공고",
      bidNtceDt: `${day} 10:${String(10 + i).padStart(2, "0")}:00`, bidNtceNm: s[1],
      ntceInsttNm: s[2], dminsttNm: s[2], cntrctCnclsMthdNm: s[3],
      bidClseDt: `${plus(7)} 10:00:00`, opengDt: `${plus(7)} 11:00:00`,
      presmptPrce: String(s[4]), asignBdgtAmt: String(Math.round(s[4] * 1.1)),
      sucsfbidLwltRate: "87.745", sucsfbidMthdNm: "적격심사제-추정가격 2억원 미만인 용역",
      pubPrcrmntClsfcNm: s[5],
      bidNtceDtlUrl: `https://www.g2b.go.kr/link/PNPE027_01/single/?bidPbancNo=${no}&bidPbancOrd=000`,
      _regions: s[6], _license: s[7],
    },
  };
}

export async function mockFetch(op, qs) {
  const bgn = qs.get("inqryBgnDt");
  const all = SAMPLES.map((_, i) => item(i, bgn));
  let items;
  if (op.includes("Thng")) items = all.filter((x) => x.kind === "물품").map((x) => x.row);
  else if (op.includes("Servc")) items = all.filter((x) => x.kind === "용역").map((x) => x.row);
  else if (op.includes("Cnstwk")) items = all.filter((x) => x.kind === "공사").map((x) => x.row);
  else if (op.includes("PrtcptPsblRgn"))
    items = all.flatMap((x) => x.row._regions.map((r, k) => ({ bidNtceNo: x.row.bidNtceNo, bidNtceOrd: "000", lmtSno: String(k + 1), prtcptPsblRgnNm: r })));
  else if (op.includes("LicenseLimit"))
    items = all.filter((x) => x.row._license).map((x) => ({ bidNtceNo: x.row.bidNtceNo, bidNtceOrd: "000", lmtGrpNo: "1", lmtSno: "1", lcnsLmtNm: x.row._license }));
  else items = [];
  items = items.map(({ _regions, _license, ...r }) => r);
  const body = { response: { header: { resultCode: "00", resultMsg: "정상" }, body: { items, numOfRows: 999, pageNo: 1, totalCount: items.length } } };
  return new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
}
