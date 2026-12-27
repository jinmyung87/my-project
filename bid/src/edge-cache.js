// 손님(쿠키 없는 방문)에게 나가는 공개 화면을 5분 동안 보관했다가 같은 주소에 다시 쓴다 (Cloudflare Cache API: 접속한 지역의 데이터센터 안에서만).
// 왜: 검색어처럼 미리 세어 둘 수 없는 목록은 한 번에 진행 중 공고 전체를 읽는다. 같은 주소를 여러 사람·검색 로봇이 열어도 DB 는 한 번만 읽는다.
// 지키는 것
//   - 쿠키나 Authorization 이 붙은 요청은 보관함을 읽지도 쓰지도 않는다 (로그인 화면, 관리 주소 쿠키로 서류함 버튼이 붙는 공고 화면)
//   - 아래 목록에 있는 주소만 쓴다. /manage /saved /save /me /admin /login /api 등은 목록에 없으므로 절대 보관되지 않는다
//   - 200 이고, Set-Cookie 가 없고, 캐시 금지(private·no-store)가 아닌 HTML·XML 만 넣는다
//   - 주소는 화면이 실제로 쓰는 값만 남겨 다시 만든다(순서·모르는 값·utm 제거). 화면도 그 주소로 만든다 → 남이 붙인 값이 보관된 화면에 섞일 수 없다
//   - 브라우저에는 보관하라고 하지 않는다: 돌려줄 때 원래의 cache-control 과 vary: Cookie 로 되돌린다
//   - 방문 집계(track.js)와 검색어 집계는 index.js 가 요청마다 따로 한다. 보관된 화면으로 답해도 그대로 세어진다
// 내 PC(SITE_URL 이 localhost)에서는 꺼져 있다. 운영에서 끄려면 변수 EDGE_CACHE=0
import { KIND_LIST, REGIONS, AWARD_KEYS } from "./util.js";
import { siteIsLocal } from "./http.js";

export const HTML_TTL = 300, XML_TTL = 3600; // sitemap 은 원래도 max-age=3600 으로 내보내던 것이라 같은 시간
const KEEP = "x-keep-cc", HITS = "x-keep-hits"; // 보관할 때만 쓰는 머리글: 원래 cache-control, 검색 총 건수

const one = (list) => (v) => (list.includes(v) ? v : "");
const page = (v) => { const n = Math.min(100, parseInt(v, 10) || 1); return n > 1 ? String(n) : ""; };
const sort = one(["clse", "amt"]);
const words = (v) => String(v || "").trim().slice(0, 50);
const LIST = {
  q: words, kind: one(KIND_LIST), region: one(REGIONS), method: one(AWARD_KEYS),
  src: one(["g2b", "lh", "d2b", "kogas", "kwater", "self", "bizinfo"]), ev: one(["nobid", "rebid", "renotice", "change"]), sort, page,
};
const ALERTS = { q: words, region: LIST.region, kind: LIST.kind, method: LIST.method };

// 보관해도 되는 주소 → 그 화면이 쓰는 값. 목록에 없으면 null
function paramsOf(p) {
  if (p === "/") return LIST;
  if (p === "/alerts") return ALERTS;
  if (/^\/(kind|region|k|m|c)\/[^/]+$/.test(p)) return { sort, page };
  if (p === "/c" || /^\/sitemap(-pages|-bids-[1-9]\d?)?\.xml$/.test(p)) return {};
  if (/^\/bid\/[^/]+$/.test(p) && !/\.ics$/i.test(p)) return {};
  return null;
}

/** 보관함을 쓸 요청이면 정리된 주소(URL), 아니면 null */
export function cacheUrl(req, url, env) {
  if (req.method !== "GET" || env.EDGE_CACHE === "0" || (env.EDGE_CACHE !== "1" && siteIsLocal(env))) return null;
  if (req.headers.get("cookie") || req.headers.get("authorization")) return null;
  const params = paramsOf(url.pathname);
  if (!params || url.pathname.length > 400) return null;
  const out = new URL(url.pathname, url.origin);
  for (const [k, f] of Object.entries(params)) { const v = f(url.searchParams.get(k)); if (v) out.searchParams.set(k, v); }
  return out;
}

const store = () => { try { return globalThis.caches?.default || null; } catch { return null; } };
// 보관함의 이름표. 대표 주소와 화면 종류가 같아야 같은 칸을 쓴다
const keyOf = (u) => new Request(`${u.origin}/__edge/1${u.pathname}${u.search}`);

/** 보관된 화면 → { res, hits } | null. 실패하면 없는 것으로 본다 */
export async function readEdge(u) {
  try {
    const hit = await store()?.match(keyOf(u));
    if (!hit) return null;
    const headers = new Headers(hit.headers), cc = headers.get(KEEP), hits = Number(headers.get(HITS)) || 0;
    for (const k of [KEEP, HITS, "age", "cf-cache-status", "expires"]) headers.delete(k);
    if (cc) headers.set("cache-control", cc); else headers.delete("cache-control");
    if ((headers.get("content-type") || "").startsWith("text/html")) headers.set("vary", "Cookie");
    return { res: new Response(hit.body, { status: 200, headers }), hits };
  } catch { return null; }
}

/** 방금 만든 화면을 넣어 둔다 (응답 뒤에 waitUntil 로 부른다). 넣으면 안 되는 응답이면 아무 일도 하지 않는다 */
export async function writeEdge(u, res, env, hits = 0) {
  try {
    const c = store(), type = res.headers.get("content-type") || "", cc = res.headers.get("cache-control") || "";
    const isHtml = type.startsWith("text/html");
    if (!c || env.USER || res.status !== 200 || res.headers.has("set-cookie") || /private|no-store/i.test(cc) || !(isHtml || type.startsWith("application/xml"))) return false;
    const headers = new Headers(res.headers);
    headers.delete("vary"); headers.delete("x-rows-read");
    if (cc) headers.set(KEEP, cc);
    if (hits) headers.set(HITS, String(hits));
    headers.set("cache-control", `public, max-age=${isHtml ? HTML_TTL : XML_TTL}`);
    await c.put(keyOf(u), new Response(res.body, { status: 200, headers }));
    return true;
  } catch { return false; }
}
