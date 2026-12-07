// 방문·전환 집계. 쿠키를 쓰지 않고, IP 주소는 저장하지 않는다.
// vid = 날짜 + IP + 브라우저 종류를 비밀값으로 해시한 값. 날짜가 섞여 있어 하루마다 바뀌고 되돌릴 수 없다.
// 방문자 이벤트(site_visited · alerts_viewed · form_started)는 (day, name, vid) 유일 인덱스로 하루 1인 1회만 남는다.
// 그날 첫 site_visited 행의 출처가 그 방문자의 첫 유입 경로가 된다. 서버 확정 이벤트(신청·확인·결제 등)는 vid 없이 남긴다.
import { hmacHex, kstNowStr, ipSecret, ipKey } from "./util.js";

const secret = ipSecret;
const today = () => kstNowStr().slice(0, 10);

/** 검색엔진·AI·그 밖의 자동 요청이면 종류 이름, 사람이면 "" */
export const botName = (ua) => !ua ? "other"
  : /googlebot|google-inspectiontool|googleother/i.test(ua) ? "googlebot"
  : /yeti|naverbot/i.test(ua) ? "yeti"
  : /bingbot/i.test(ua) ? "bingbot"
  : /daum/i.test(ua) ? "daum"
  : /gptbot|oai-searchbot|chatgpt-user|claudebot|claude-user|perplexitybot/i.test(ua) ? "ai"
  : /bot|crawl|spider|slurp|preview|monitor|curl|wget|python|headless|lighthouse|facebookexternalhit|kakaotalk-scrap|scrap|^node$|undici|axios|go-http-client|okhttp|java\//i.test(ua) ? "other" : "";

// 브라우저 정보는 종류(브라우저 계열 + 기기)만 쓴다. User-Agent 문자열 전체를 쓰면 글자 하나만 바꿔도 새 방문자가 되어,
// 한 사람이 방문 기록을 끝없이 늘릴 수 있다. 종류가 수십 가지뿐이라 한 IP가 하루에 만들 수 있는 방문자 수에 상한이 생긴다.
// (같은 IP에서 같은 종류의 브라우저를 쓰는 두 사람은 한 명으로 세어진다)
export const uaClass = (ua) => {
  ua = String(ua || "").toLowerCase();
  const br = /edg[a-z]*\//.test(ua) ? "edge" : /samsungbrowser/.test(ua) ? "samsung" : /whale/.test(ua) ? "whale" : /opr\/|opera/.test(ua) ? "opera"
    : /firefox|fxios/.test(ua) ? "firefox" : /chrome|crios/.test(ua) ? "chrome" : /safari/.test(ua) ? "safari" : "etc";
  const os = /android/.test(ua) ? "android" : /iphone|ipad|ipod/.test(ua) ? "ios" : /windows/.test(ua) ? "windows" : /mac os/.test(ua) ? "mac" : /linux|cros/.test(ua) ? "linux" : "etc";
  return `${br}/${os}`;
};
export const vidOf = async (env, req) =>
  (await hmacHex(secret(env), `${today()}|${ipKey(req.headers.get("cf-connecting-ip"))}|${uaClass(req.headers.get("user-agent"))}`)).slice(0, 16);

/** 집계할 페이지면 도착 페이지 이름, 아니면 "" (관리·확인·수신중단 등 토큰 주소는 세지 않는다) */
export function landOf(url) {
  const p = url.pathname;
  if (p === "/") return url.searchParams.get("q") ? "search" : "home";
  if (p === "/alerts") return "alerts";
  if (p === "/terms") return "terms";
  if (p === "/c") return "/c";
  if (p.startsWith("/bid/")) return "bid";
  if (/^\/(kind|region|k|c)\//.test(p)) { try { return decodeURIComponent(p).slice(0, 40); } catch { return ""; } }
  return "";
}
// 봇 집계용: 페이지 종류만 남긴다 (home|search|alerts|terms|bid|kind|region|k|c)
const landKind = (land) => (land.startsWith("/") ? land.split("/")[1] : land);

// 소문자·숫자·점·밑줄·하이픈만 받는다. 이메일·한글·공백이 들어간 값은 버린다 (개인정보가 섞여 들어오지 않게)
const clean = (s) => { s = String(s || "").toLowerCase().trim(); return /^[a-z0-9][a-z0-9._-]{0,39}$/.test(s) ? s : ""; };
const AI = /(^|\.)(chatgpt\.com|perplexity\.ai|claude\.ai|gemini\.google\.com|copilot\.microsoft\.com|wrtn\.ai)$/;
const SEARCH = /^(m\.)?search\.naver\.com$|^(m\.)?search\.daum\.net$|(^|\.)google\.[a-z.]+$|(^|\.)bing\.com$|^search\.zum\.com$/;

/** 유입 경로: utm_source(또는 src) 가 있으면 그 값, 없으면 Referer 의 호스트 이름만 쓴다 (주소 전체는 저장하지 않는다) */
export function sourceOf(url, req) {
  const sp = url.searchParams, u = clean(sp.get("utm_source"));
  if (u) return { src: u, med: clean(sp.get("utm_medium")) || "unknown", camp: clean(sp.get("utm_campaign")) };
  const s = clean(sp.get("src"));
  if (s) return { src: s, med: "link", camp: "" };
  let h = "";
  try { h = new URL(req.headers.get("referer") || "").hostname.replace(/^www\./, "").toLowerCase(); } catch {}
  if (!h || h === url.hostname.replace(/^www\./, "")) return { src: "direct", med: "none", camp: "" };
  // Referer 의 호스트도 utm 값과 같은 글자 규칙을 통과한 것만 저장한다 (그 밖의 글자가 섞였으면 other)
  h = clean(h.slice(0, 40)) || "other";
  if (AI.test(h)) return { src: h, med: "ai", camp: "" };
  if (/^mail\./.test(h)) return { src: h, med: "email", camp: "" };
  return { src: h, med: SEARCH.test(h) ? "organic" : "referral", camp: "" };
}

const COLS = "(at,day,name,vid,src,med,camp,land,cohort,prop,val)";
const row = (name, f) => [new Date().toISOString(), today(), name, f.vid ?? null, f.src || "", f.med || "", f.camp || "", f.land || "", f.cohort || "", f.prop || "", f.val || 0];

/** 이벤트 한 줄 기록. 실패해도 본 작업을 막지 않는다 */
export async function track(env, name, f = {}) {
  try {
    await env.DB.prepare(`INSERT OR IGNORE INTO events ${COLS} VALUES (?,?,?,?,?,?,?,?,?,?,?)`).bind(...row(name, f)).run();
  } catch {}
}

/** 구독 행에서 유입 경로와 신청일(KST)을 꺼낸다. 이후 단계 이벤트가 같은 값을 물려받는다 */
export const attOf = (s) => ({
  src: s?.src || "unknown", med: s?.med || "", camp: s?.camp || "", land: s?.land || "",
  cohort: s?.created_at ? kstNowStr(new Date(s.created_at)).slice(0, 10) : "",
});

/** 페이지 응답 뒤에 부른다 (ctx.waitUntil). 요청 한 번에 DB 쓰기는 한 번:
 *  봇이면 crawls 횟수만 +1, 사람이면 방문 이벤트(알림 페이지면 alerts_viewed 까지 한 문장으로) */
export async function trackVisit(env, req, url) {
  try {
    const bot = botName(req.headers.get("user-agent") || ""), p = url.pathname;
    const land = landOf(url);
    if (bot) {
      const kind = p === "/robots.txt" || p.startsWith("/sitemap") ? "sitemap" : landKind(land);
      if (!kind) return;
      await env.DB.prepare("INSERT INTO crawls (day,bot,land,n) VALUES (?1,?2,?3,1) ON CONFLICT(day,bot,land) DO UPDATE SET n=n+1").bind(today(), bot, kind).run();
      return;
    }
    if (!land) return;
    const f = { vid: await vidOf(env, req), ...sourceOf(url, req), land };
    const rows = [row("site_visited", f), ...(p === "/alerts" ? [row("alerts_viewed", { vid: f.vid })] : [])];
    await env.DB.prepare(`INSERT OR IGNORE INTO events ${COLS} VALUES ${rows.map(() => "(?,?,?,?,?,?,?,?,?,?,?)").join(",")}`).bind(...rows.flat()).run();
  } catch {}
}
