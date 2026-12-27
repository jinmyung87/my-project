// [WS1] 시/도 이름 정규화. src/collect 는 src/collect 만 import 한다 (PC 에이전트가 이 폴더를 그대로 복사해 쓴다).
// 지역 규칙은 이 파일 한 곳에만 둔다: util.js 는 여기 것을 그대로 내보내고, 같은 규칙의 SQL 조건(regionWhere)만 더한다.
export const REGIONS = ["서울", "부산", "대구", "인천", "광주", "대전", "울산", "세종", "경기", "강원", "충북", "충남", "전북", "전남", "경북", "경남", "제주"];
export const REGION_MAP = [
  ["충청북", "충북"], ["충청남", "충남"], ["전라북", "전북"], ["전북특별", "전북"], ["전라남", "전남"],
  ["경상북", "경북"], ["경상남", "경남"], ["강원", "강원"], ["제주", "제주"], ["세종", "세종"],
];

// 광주와 전남이 합쳐진 시·도 이름. 뒤에 오는 시·군·구로 광주와 전남을 가른다 (전남에는 '구'가 없다):
//   "전남광주통합특별시 광산구" → 광주 / "전남광주통합특별시 목포시" → 전남 / "전남광주통합특별시" (전체) → 광주·전남 둘 다
export const MERGED_SIDO = "전남광주통합특별시";
export const GWANGJU_GU = ["동구", "서구", "남구", "북구", "광산구"];

const clean = (r) => String(r || "").replace(/\s+/g, " ").trim();

/** 참가가능지역 원문 한 칸 → 참가할 수 있는 시·도 약칭 목록. 보통 하나이고, 합쳐진 시·도 전체일 때만 둘이다 */
export function sidosOf(raw) {
  const s = clean(raw), [first, second = ""] = s.split(" ");
  if (first === MERGED_SIDO) return !second ? ["광주", "전남"] : GWANGJU_GU.some((g) => second.startsWith(g)) ? ["광주"] : ["전남"];
  for (const [p, name] of REGION_MAP) if (first.startsWith(p)) return [name];
  return [first.slice(0, 2)];
}

// "부산광역시 해운대구"·"부산" → "부산", "충청남도" → "충남". 시·도 하나로 정할 수 없으면(합쳐진 시·도 전체) "" 이다.
// 시·군·구까지 있는 원문은 통째로 넘긴다: 첫 낱말만 넘기면 광주와 전남을 가를 수 없다
export function shortRegion(r) {
  const s = sidosOf(r);
  return s.length === 1 ? s[0] : "";
}

// 참가가능지역 원문 한 칸 → { sido, sigungu }. 전국은 sido "전국".
// 알 수 없는 값과, 광주·전남 둘 다인 값은 sido "" 로 둔다 (원문 raw 는 따로 보관한다. 판별은 sidosOf(raw) 로 한다)
export function splitRegion(raw) {
  const s = clean(raw);
  if (!s) return { sido: "", sigungu: "" };
  if (/^전국|^제한\s*없음/.test(s)) return { sido: "전국", sigungu: "" };
  const sido = shortRegion(s);
  if (!REGIONS.includes(sido)) return { sido: "", sigungu: "" };
  return { sido, sigungu: s.split(" ").slice(1).join(" ").slice(0, 40) };
}
