// [WS1] 시/도 이름 정규화. src/collect 는 src/collect 만 import 한다 (PC 에이전트가 이 폴더를 그대로 복사해 쓴다).
// util.js 의 shortRegion 과 같은 규칙이다 (기존 페이지는 util.js 를 계속 쓴다).
export const REGIONS = ["서울", "부산", "대구", "인천", "광주", "대전", "울산", "세종", "경기", "강원", "충북", "충남", "전북", "전남", "경북", "경남", "제주"];
const REGION_MAP = [
  ["충청북", "충북"], ["충청남", "충남"], ["전라북", "전북"], ["전북특별", "전북"], ["전라남", "전남"],
  ["경상북", "경북"], ["경상남", "경남"], ["강원", "강원"], ["제주", "제주"], ["세종", "세종"],
];

// "부산광역시 해운대구"·"부산" → "부산", "충청남도" → "충남"
export function shortRegion(r) {
  const first = String(r || "").trim().split(/\s+/)[0];
  for (const [p, s] of REGION_MAP) if (first.startsWith(p)) return s;
  return first.slice(0, 2);
}

// 참가가능지역 원문 한 칸 → { sido, sigungu }. 전국은 sido "전국". 알 수 없는 값은 sido "" (원문은 따로 보관한다)
export function splitRegion(raw) {
  const s = String(raw || "").replace(/\s+/g, " ").trim();
  if (!s) return { sido: "", sigungu: "" };
  if (/^전국|^제한\s*없음/.test(s)) return { sido: "전국", sigungu: "" };
  const parts = s.split(" ");
  const sido = shortRegion(parts[0]);
  if (!REGIONS.includes(sido)) return { sido: "", sigungu: "" };
  return { sido, sigungu: parts.slice(1).join(" ").slice(0, 40) };
}
