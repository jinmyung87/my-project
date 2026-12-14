// 관리 페이지(/admin/keys, /admin/billing)에서 넣는 운영 키·설정값.
// Cloudflare 대시보드나 wrangler 를 쓰지 않아도 되게, settings_secrets 에 암호화해 저장한 값을 요청·크론마다 env 위에 덮어쓴다.
// 관리 페이지 값이 있으면 그것을, 없으면 Cloudflare 비밀값·[vars] 를 그대로 쓴다.
// Cloudflare 에만 두는 값(여기서 바꾸지 않음): APP_ENC_KEY(이 값들을 푸는 열쇠), SESSION_SECRET, AGENT_TOKEN, AGENT_SECRETS_TOKEN, TRIAL_SALT, *_MOCK, ACCESS_*
import { decryptSecret, KNOWN_SECRETS } from "./crypto.js";

const digits = (lo, hi) => (v) => (/^\d{1,9}$/.test(v) && Number(v) >= lo && Number(v) <= hi ? String(Number(v)) : null);
const idList = (v) => { const s = v.split(/[\s,]+/).filter(Boolean); return s.length && s.every((x) => /^[A-Za-z0-9_-]{1,64}$/.test(x)) ? s.join(",") : null; };
const token = (v) => (/^\S{4,4096}$/.test(v) ? v : null);

// secret:true 는 화면에 끝자리만 보인다. check: 저장 전 검사 (null 이면 거절)
export const KEY_GROUPS = [
  { id: "g2b", title: "공공데이터포털", desc: "나라장터 공고·낙찰·사전규격·발주계획을 받는 인증키입니다. 공공데이터포털 마이페이지 > 개발계정에서 '일반 인증키(Encoding)'를 복사해 넣습니다. 서비스마다 활용신청을 해야 그 서비스가 열립니다.",
    link: ["공공데이터포털 마이페이지", "https://www.data.go.kr/iim/main/mypageMain.do"],
    keys: [{ name: "G2B_SERVICE_KEY", label: "공공데이터포털 인증키", secret: true, check: token }] },
  { id: "mail", title: "메일 발송 (Resend)", desc: "확인 메일·아침 공고 메일을 보내는 키입니다. 이 키가 없으면 메일이 나가지 않습니다.",
    link: ["Resend API 키", "https://resend.com/api-keys"],
    keys: [{ name: "RESEND_API_KEY", label: "Resend API 키", secret: true, check: (v) => (/^re_\S{8,200}$/.test(v) ? v : null), hint: "re_ 로 시작" },
      { name: "MAIL_REPLY_TO", label: "답장 받을 주소 (선택)", check: (v) => (/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(v) ? v : null) }] },
  { id: "login", title: "로그인 (카카오·구글)", desc: "회원 로그인에 쓰는 키입니다. 둘 중 하나만 넣어도 됩니다. 관리자 번호는 로그인한 뒤 /me 에 보이는 번호입니다 (여러 개면 쉼표).",
    link: ["카카오 개발자 콘솔", "https://developers.kakao.com/console/app"],
    keys: [{ name: "KAKAO_REST_KEY", label: "카카오 REST API 키", secret: true, check: token },
      { name: "KAKAO_CLIENT_SECRET", label: "카카오 Client Secret", secret: true, check: token },
      { name: "GOOGLE_CLIENT_ID", label: "구글 클라이언트 ID", check: (v) => (/^\S+\.apps\.googleusercontent\.com$/.test(v) ? v : null), hint: "…apps.googleusercontent.com" },
      { name: "GOOGLE_CLIENT_SECRET", label: "구글 클라이언트 보안 비밀", secret: true, check: token },
      { name: "ADMIN_KAKAO_IDS", label: "관리자 카카오 회원번호", check: idList },
      { name: "ADMIN_GOOGLE_SUBS", label: "관리자 구글 계정 번호(sub)", check: idList }] },
  { id: "site", title: "검색 등록·광고", desc: "네이버 서치어드바이저·구글 서치콘솔 소유 확인 메타태그의 content 값, 애드센스 승인 뒤의 값입니다.",
    keys: [{ name: "NAVER_VERIFY", label: "네이버 소유 확인 값", check: (v) => (/^[A-Za-z0-9_-]{8,100}$/.test(v) ? v : null) },
      { name: "GOOGLE_VERIFY", label: "구글 소유 확인 값", check: (v) => (/^[A-Za-z0-9_-]{8,100}$/.test(v) ? v : null) },
      { name: "ADSENSE_CLIENT", label: "애드센스 게시자 ID", check: (v) => (/^ca-pub-\d{10,20}$/.test(v) ? v : null), hint: "ca-pub-…" },
      { name: "ADSENSE_SLOT", label: "애드센스 광고 단위 번호", check: (v) => (/^\d{5,20}$/.test(v) ? v : null) }] },
  { id: "other", title: "AI·다른 기관", desc: "AI 제안서와 나라장터 밖 기관 공고에 쓰는 키입니다. 기관 키는 비우면 공공데이터포털 인증키를 씁니다.",
    keys: Object.entries(KNOWN_SECRETS).map(([name, v]) => ({ name, label: v.label, secret: true, agent: !!v.agent, check: token })) },
];

// 결제 관리(/admin/billing)에서 넣는 값
export const BILLING_KEYS = [
  { name: "PAYAPP_USERID", label: "페이앱 판매자 아이디", check: (v) => (/^[A-Za-z0-9_.@-]{2,64}$/.test(v) ? v : null) },
  { name: "PAYAPP_LINKKEY", label: "페이앱 연동 KEY", secret: true, check: token },
  { name: "PAYAPP_LINKVAL", label: "페이앱 연동 VALUE", secret: true, check: token },
  { name: "PRICE", label: "이용권 가격 (원)", check: digits(1000, 1000000) },
  { name: "PAY_DAYS", label: "이용권 기간 (일)", check: digits(1, 365) },
  { name: "TRIAL_DAYS", label: "무료 체험 기간 (일)", check: digits(0, 30) },
  { name: "BIZ_INFO", label: "사업자 정보", check: (v) => (v.length <= 600 && !/[\r\n]/.test(v) ? v : null) },
];
// 사업자 정보 칸 (BIZ_INFO = 칸들을 | 로 이은 값, util.bizInfo 와 같은 순서)
export const BIZ_FIELDS = [["name", "상호"], ["owner", "대표자"], ["regno", "사업자등록번호"], ["mailorder", "통신판매업 신고번호"], ["email", "문의 이메일"], ["tel", "전화번호"], ["addr", "사업장 주소"]];

export const KEY_DEFS = Object.fromEntries([...KEY_GROUPS.flatMap((g) => g.keys.map((k) => [k.name, { ...k, group: g.id }])), ...BILLING_KEYS.map((k) => [k.name, { ...k, group: "billing" }])]);
export const RUNTIME_NAMES = Object.keys(KEY_DEFS);

/** 화면 값 검사·정리. 틀리면 null */
export function checkKey(name, raw) {
  const d = KEY_DEFS[name];
  if (!d) return null;
  const v = String(raw ?? "").trim();
  if (!v) return null;
  return d.check ? d.check(v) : v;
}

// ---------------------------------------------------------------- 덮어쓰기 (isolate 안에서 60초 캐시)
const TTL_MS = 60_000;
// 데이터베이스 바인딩마다 따로 (시험에서 여러 env 를 한 프로세스에서 쓸 때 섞이지 않게)
let cache = new WeakMap();
export const invalidateRuntime = () => { cache = new WeakMap(); };

/** settings_secrets 에서 운영 키를 풀어 { name: 값 } 으로. 표가 없거나 열쇠가 없으면 {} */
export async function loadRuntime(env, now = Date.now()) {
  const hit = env?.DB && cache.get(env.DB);
  if (hit && now - hit.at < TTL_MS) return hit.values;
  const out = {};
  let failed = false;
  if (env?.DB && String(env.APP_ENC_KEY || "").trim()) {
    try {
      const marks = RUNTIME_NAMES.map(() => "?").join(",");
      const { results } = await env.DB.prepare(`SELECT name, ct, iv, kv FROM settings_secrets WHERE name IN (${marks})`).bind(...RUNTIME_NAMES).all();
      for (const r of results || []) { try { const v = await decryptSecret(env, r); if (v) out[r.name] = v; } catch {} }
    } catch { failed = true; }
  }
  // 읽기에 실패하면(일시 오류) 빈 값을 60초 동안 붙잡지 않는다: 지난 값이 있으면 그것을 쓰고, 다음 요청에서 다시 읽는다
  if (failed) return hit ? hit.values : out;
  if (env?.DB) cache.set(env.DB, { at: now, values: out });
  return out;
}

/** env 위에 덮어쓴다 (요청마다 만든 사본에만). env.__fromAdmin = 관리 페이지 값에서 온 이름들 */
export async function applyRuntime(env) {
  // 무료 체험 중복 확인·IP 해시의 소금은 Cloudflare 값으로 고정한다 (예전에는 TRIAL_SALT 가 없으면 PAYAPP_LINKVAL 을 썼다).
  // 관리 페이지에서 페이앱 VALUE 를 넣거나 바꿔도 체험 기록이 초기화되지 않게, 덮어쓰기 전에 정해 둔다
  if (!env.TRIAL_SALT) env.TRIAL_SALT = env.PAYAPP_LINKVAL || "bid-alert";
  const vals = await loadRuntime(env);
  const from = [];
  for (const [k, v] of Object.entries(vals)) { env[k] = v; from.push(k); }
  env.__fromAdmin = from;
  return env;
}
