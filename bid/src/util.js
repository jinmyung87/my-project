import { REGIONS, REGION_MAP, MERGED_SIDO, GWANGJU_GU, shortRegion, sidosOf } from "./collect/region.js";
// 키워드 규칙("청소"는 "청소년"에 맞지 않는다)은 src/collect/keyword.js 한 곳에 있다. 화면·메일은 여기서 가져다 쓴다
export { kwHas, kwCol, kwExcept } from "./collect/keyword.js";

export const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export function won(n) {
  if (!n) return "-";
  if (n >= 1e8) return `${(n / 1e8).toFixed(2).replace(/\.?0+$/, "")}억원`;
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
// 지역 규칙은 src/collect/region.js 한 곳에 있다 (PC 에이전트와 같은 규칙). 화면·메일은 여기서 가져다 쓴다
export { REGIONS, shortRegion, sidosOf };
// bids.regions(참가가능지역 원문을 쉼표로 이은 글자)에서 '이 시·도 업체가 참가할 수 있는 공고'를 고르는 SQL 조건.
// matches() 의 지역 판정(sidosOf)과 같은 결과를 낸다. 글자 가운데가 아니라 칸의 첫머리만 본다:
//   "경기도 광주시" 는 광주가 아니고, "부산광역시 해운대구" 는 대구가 아니다.
// 넣는 값이 모두 이 파일의 고정 글자라 바인딩 없이 쓴다 (LIKE 글자는 D1 한도 50바이트 안이다)
const REG = "(',' || REPLACE(regions, ', ', ',') || ',')";
const at = (head, expr = REG) => `${expr} LIKE '%,${head}%'`;
export const ANY_REGION = "(regions = '' OR regions LIKE '%전국%')";
export function regionWhere(short) {
  if (!REGIONS.includes(short)) return "0";
  const heads = [short, ...REGION_MAP.filter(([p, s]) => s === short && !p.startsWith(short)).map(([p]) => p)];
  let own;
  if (short === "광주") own = [at("광주"), ...GWANGJU_GU.map((g) => at(`${MERGED_SIDO} ${g}`)), at(`${MERGED_SIDO},`)];
  else if (short === "전남") {
    // 합쳐진 시·도 가운데 광주의 구만 지우고 '전남'으로 시작하는 칸을 찾는다 (전남 시·군과 '전체'가 남는다)
    const rest = GWANGJU_GU.reduce((e, g) => `REPLACE(${e}, ',${MERGED_SIDO} ${g}', ',')`, REG);
    own = heads.map((h) => at(h, rest));
  } else own = heads.map((h) => at(h));
  return `(${ANY_REGION} OR ${own.join(" OR ")})`;
}

// 가상입찰(연습용) 공고: 나라장터가 입찰 연습을 위해 올리는 공고로, 실제 계약이 없다. 공고명에 '가상입찰' 이 들어 있다.
// 목록·건수·고정 주소·sitemap·메일에서 모두 뺀다 (상세 페이지는 연습용이라고 밝히고 색인만 막는다).
// 판정은 이 두 줄이 전부다: isPractice()(JS)와 NOT_PRACTICE(SQL)는 같은 결과를 내야 한다 (둘 다 공고명에서 빈칸만 지우고 본다)
export const isPractice = (b) => String((typeof b === "string" ? b : b?.name) ?? "").replace(/ /g, "").includes("가상입찰");
export const NOT_PRACTICE = "REPLACE(name, ' ', '') NOT LIKE '%가상입찰%'";

// 정정공고가 나오면 이전 차수는 숨긴다 (같은 공고번호에 더 큰 차수가 있으면 제외). t = 공고 표의 이름(별칭)
// 끝의 n.ord > '000' 은 부분 인덱스 idx_bids_reord(두 번째 차수부터만 담는다. migrations/0009_reads.sql)를 타게 하는 조건이다.
// 첫 차수는 '000' 이라 결과는 같고, 공고 한 건을 확인할 때마다 읽는 행이 2개에서 1개로 준다
export const latestOf = (t) => `NOT EXISTS (SELECT 1 FROM bids n WHERE n.no = ${t}.no AND n.ord > ${t}.ord AND n.ord > '000')`;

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

// [출시 2] 낙찰방법 묶음. 공고에 적힌 낙찰방법 이름(bids.award_method = sucsfbidMthdNm)을 띄어쓰기 없이 보고 글자로만 나눈다.
//   quote 소액수의 견적 | sidam 수의시담 | qual 적격심사 | nego 협상계약 | low 제한적 최저가 | etc 그 밖(이름이 비었거나 위에 없는 것)
//   규격·가격 동시입찰은 협상이 아니라 규격 적격자 가운데 가격으로 정하는 입찰이므로 협상계약에 넣지 않는다 (etc: 메일·화면에 원래 이름 그대로 나간다)
// 위에서부터 먼저 맞는 묶음 하나에만 들어간다. awardGroup()(JS)과 awardWhere()(SQL)가 이 표 하나를 같이 쓴다.
// 이름으로 묶은 것일 뿐 계약 방식의 법적 구분이 아니다. 화면에는 '공고에 적힌 낙찰방법 기준'이라고 적는다.
const AWARD_RULES = [
  ["nego", ["협상"]],
  ["sidam", ["시담"]],
  ["quote", ["소액수의", "견적"]],
  ["qual", ["적격심사"]],
  ["low", ["제한적최저가"]],
];
export const AWARD_LABEL = { quote: "소액수의 견적", sidam: "수의시담", qual: "적격심사", nego: "협상계약", low: "제한적 최저가", etc: "그 밖의 방법" };
export const AWARD_KEYS = Object.keys(AWARD_LABEL);
// 색인용 고정 주소 /m/<이름> (그 밖의 방법은 주소를 만들지 않는다)
export const AWARD_SLUG = { quote: "소액수의", sidam: "수의시담", qual: "적격심사", nego: "협상계약", low: "제한적최저가" };
export function awardGroup(method) {
  const s = String(method || "").replace(/\s+/g, "");
  if (s) for (const [k, needles] of AWARD_RULES) if (needles.some((x) => s.includes(x))) return k;
  return "etc";
}
/** 구독·검색에서 받은 값 → 올바른 묶음 키만 (중복 제거, 표 순서) */
export const cleanMethods = (v) => {
  const got = new Set(String(Array.isArray(v) ? v.join(",") : v || "").split(",").map((x) => x.trim()));
  return AWARD_KEYS.filter((k) => got.has(k));
};
/** awardGroup(col) 이 keys 가운데 하나인 행만 고르는 SQL 조건. 고정 글자만 들어가므로 바인딩이 없다. 고를 것이 없으면 "" */
export function awardWhere(keys, col = "award_method") {
  const want = cleanMethods(keys);
  if (!want.length || want.length === AWARD_KEYS.length) return "";
  // 낙찰방법이 NULL 인 행도 JS(awardGroup)와 같이 '그 밖의 방법'에 들도록 빈 글자로 본다 (NOT (NULL LIKE ...) 는 NULL 이라 빠진다)
  const c = `REPLACE(COALESCE(${col}, ''), ' ', '')`;
  const hit = (needles) => `(${needles.map((x) => `${c} LIKE '%${x}%'`).join(" OR ")})`;
  const parts = [];
  const before = [];
  for (const [k, needles] of AWARD_RULES) {
    if (want.includes(k)) parts.push(before.length ? `(${hit(needles)} AND NOT (${before.join(" OR ")}))` : hit(needles));
    before.push(hit(needles));
  }
  if (want.includes("etc")) parts.push(`NOT (${before.join(" OR ")})`);
  return `(${parts.join(" OR ")})`;
}
/** 메일·목록 한 줄: "낙찰방법 소액수의 견적 · 공고에 적힌 낙찰하한율 88%". 낙찰방법이 비어 있으면 "" (금액 계산은 하지 않는다) */
export function awardLine(b) {
  const m = String(b?.award_method || "").trim();
  if (!m) return "";
  const g = awardGroup(m);
  const rate = Number(b.lwlt_rate);
  return `낙찰방법 ${g === "etc" ? m.slice(0, 40) : AWARD_LABEL[g]}${rate > 0 && rate <= 100 ? ` · 공고에 적힌 낙찰하한율 ${String(Math.round(rate * 1000) / 1000)}%` : ""}`;
}

// [출시 2] 구독의 상세 조건: 보유 면허(이름, 쉼표로 최대 20개)와 시·군·구. 글자 수를 줄이고 태그·제어 문자를 지운다 (출력할 때는 esc() 도 거친다)
export const LIC_MAX = 20;
export function cleanLicList(v) {
  const seen = new Set(), out = [];
  for (const raw of String(Array.isArray(v) ? v.join(",") : v || "").split(/[,\n]/)) {
    const x = raw.replace(/[\u0000-\u001f\u007f<>"'`\\]/g, "").replace(/\s+/g, " ").trim().slice(0, 40);
    const key = x.replace(/\s/g, "").toLowerCase();
    if (!x || seen.has(key)) continue;
    seen.add(key); out.push(x);
    if (out.length >= LIC_MAX) break;
  }
  return out.join(",");
}
export const cleanSigungu = (v) => { const s = String(v || "").replace(/\s+/g, " ").trim(); return /^[가-힣0-9 ]{1,20}$/.test(s) ? s : ""; };
