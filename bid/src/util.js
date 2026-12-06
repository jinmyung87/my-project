export const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export function won(n) {
  if (!n) return "-";
  if (n >= 1e8) return `${(n / 1e8).toFixed(n % 1e8 ? 2 : 0).replace(/\.?0+$/, "")}억원`;
  if (n >= 1e4) return `${Math.round(n / 1e4).toLocaleString("ko-KR")}만원`;
  return `${n.toLocaleString("ko-KR")}원`;
}

// "YYYY-MM-DD HH:MM:SS" (KST). API가 주는 형식과 같아 문자열 그대로 비교할 수 있다.
export const kstNowStr = (date = new Date()) =>
  new Date(date.getTime() + 9 * 3600e3).toISOString().slice(0, 19).replace("T", " ");

// clse "YYYY-MM-DD HH:MM:SS" (KST) → "D-3" / "오늘 마감" / "마감"
export function dday(clse, now = new Date()) {
  if (!clse) return "";
  const kstToday = new Date(now.getTime() + 9 * 3600e3).toISOString().slice(0, 10);
  const diff = Math.round((Date.parse(clse.slice(0, 10)) - Date.parse(kstToday)) / 864e5);
  if (diff < 0) return "마감";
  if (diff === 0) return clse < kstNowStr(now) ? "마감" : "오늘 마감";
  return `D-${diff}`;
}

export const KIND_LIST = ["물품", "용역", "공사"];
export const REGIONS = ["서울", "부산", "대구", "인천", "광주", "대전", "울산", "세종", "경기", "강원", "충북", "충남", "전북", "전남", "경북", "경남", "제주"];

// 시/도 이름 정규화: "부산광역시 해운대구"·"부산" → "부산", "충청남도" → "충남"
const REGION_MAP = [
  ["충청북", "충북"], ["충청남", "충남"], ["전라북", "전북"], ["전북특별", "전북"], ["전라남", "전남"],
  ["경상북", "경북"], ["경상남", "경남"], ["강원", "강원"], ["제주", "제주"], ["세종", "세종"],
];
export function shortRegion(r) {
  const first = String(r || "").trim().split(/\s+/)[0];
  for (const [p, s] of REGION_MAP) if (first.startsWith(p)) return s;
  return first.slice(0, 2);
}
// 약칭 → 원문(regions 컬럼)에서 찾을 문자열 목록. 예: "충남" → ["충남", "충청남"]
export function regionNeedles(short) {
  return [short, ...REGION_MAP.filter(([p, s]) => s === short && !p.startsWith(short)).map(([p]) => p)];
}

export function randomId(bytes = 16) {
  return [...crypto.getRandomValues(new Uint8Array(bytes))].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function safeEqual(a, b) {
  a = String(a ?? ""); b = String(b ?? "");
  if (!a || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

// 무료 체험 중복 확인용: 이메일 원문 대신 비밀값을 섞은 해시만 보관한다.
export function normEmail(email) {
  let [local, domain = ""] = String(email || "").trim().toLowerCase().split("@");
  local = local.split("+")[0];
  if (domain === "gmail.com" || domain === "googlemail.com") { local = local.replace(/\./g, ""); domain = "gmail.com"; }
  return `${local}@${domain}`;
}
export async function hmacHex(secret, msg) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(msg));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// BIZ_INFO "상호|대표|사업자등록번호|통신판매업신고번호|이메일|전화|주소"
export function bizInfo(env) {
  const [name = "", owner = "", regno = "", mailorder = "", email = "", tel = "", addr = ""] = String(env.BIZ_INFO || "").split("|").map((s) => s.trim());
  const placeholder = !name || name.includes("(상호)") || regno.includes("000-00-00000");
  return { name, owner, regno, mailorder, email, tel, addr, placeholder };
}
