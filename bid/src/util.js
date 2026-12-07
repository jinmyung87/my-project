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

// 수신 중단 사유(선택 1문항). 이메일 없이 사유 코드만 logs 에 남긴다 (30일 뒤 삭제)
export const UNSUB_WHY = { many: "메일이 너무 많다", nomatch: "맞는 공고가 잘 안 온다", later: "당분간 입찰 계획이 없다", price: "요금이 부담된다", other: "다른 방법으로 확인한다" };

// 받침에 따라 조사 "이/가"를 고른다 (한글이 아닌 글자로 끝나면 "가")
export function iga(word) {
  const c = String(word || "").charCodeAt(String(word || "").length - 1);
  return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 !== 0 ? "이" : "가";
}

// 대표 도메인(CANONICAL_HOST)이 정해져 있을 때, 다른 호스트로 온 GET/HEAD 요청을 옮길 주소. 옮기지 않으면 null.
// POST(결제 통보 포함)와 결제 통보 주소, 내 PC(localhost)는 옮기지 않는다. 경로와 쿼리는 그대로 유지한다.
export function canonicalTarget(url, method, canonicalHost) {
  const host = String(canonicalHost || "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  if (!/^[a-z0-9.-]+\.[a-z0-9-]+$/.test(host)) return null;
  if (method !== "GET" && method !== "HEAD") return null;
  if (["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) || url.hostname.endsWith(".localhost")) return null;
  if (url.pathname === "/api/payapp/feedback") return null;
  if (url.host.toLowerCase() === host) return null;
  return `https://${host}${url.pathname}${url.search}`;
}

// IndexNow 제출 본문. 키 형식이 맞지 않거나 보낼 주소가 없으면 null. 한 번에 보내는 주소 수를 제한한다.
export const isIndexNowKey = (k) => /^[A-Za-z0-9-]{8,128}$/.test(String(k || ""));
export function indexNowPayload(key, origin, paths, max = 2000) {
  if (!isIndexNowKey(key) || !/^https:\/\//.test(origin || "") || !paths?.length) return null;
  const host = new URL(origin).hostname;
  if (["127.0.0.1", "localhost", "[::1]"].includes(host)) return null;
  return { host, key, keyLocation: `${origin}/${key}.txt`, urlList: [...new Set(paths)].slice(0, max).map((p) => origin + p) };
}

// 로그에 남기기 전에 관리 토큰(32자리 hex, 주소가 곧 계정)을 가린다
export const redact = (s) => String(s).replace(/[0-9a-f]{32}/g, "<token>");

// 답장 받을 주소: MAIL_REPLY_TO 가 이메일 주소 모양일 때만 쓴다. 메일 발송(reply_to)과 본문의 답장 안내가 같은 기준을 쓴다
export const replyTo = (env) => (/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(env.MAIL_REPLY_TO || "") ? env.MAIL_REPLY_TO : "");

// IP 주소를 해시할 때 쓰는 비밀값. TRIAL_SALT(또는 PAYAPP_LINKVAL)가 없으면 소스에 적힌 고정값 대신
// 실행 중에만 쓰는 임의값을 쓴다(저장하지 않는다). 이 경우 DB만으로는 IP를 되찾을 수 없지만,
// 실행 단위가 바뀔 때마다 값이 달라져 방문자 수가 실제보다 많게 세어지고 요청 횟수 제한이 느슨해진다. 운영에서는 TRIAL_SALT 를 넣는다.
let ephemeral = "";
export function ipSecret(env) {
  if (env.TRIAL_SALT || env.PAYAPP_LINKVAL) return env.TRIAL_SALT || env.PAYAPP_LINKVAL;
  if (!ephemeral) ephemeral = [...crypto.getRandomValues(new Uint8Array(24))].map((b) => b.toString(16).padStart(2, "0")).join("");
  return ephemeral;
}
// 요청 횟수 제한·방문자 구분에 쓰는 주소: IPv6 는 앞 64비트(한 가입자에게 통째로 주어지는 범위)만 쓴다
export const ipKey = (ip) => (String(ip || "").includes(":") ? String(ip).split(":").slice(0, 4).join(":") : String(ip || ""));
