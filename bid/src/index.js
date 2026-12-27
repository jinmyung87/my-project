// 입찰알리미: 나라장터 공고 수집(매시간) → 검색·상세 페이지(무료, 광고) → 맞춤 이메일 알림(7일 무료 → PayApp 30일 이용권)
import { applyRuntime } from "./runtime-keys.js";
import * as adminLogin from "./admin-login.js";
import { sync } from "./g2b.js";
import { refreshCounts, OPEN, ACTIVE, SITEMAP_BIDS, SITEMAP_NODATE, BIDS_ONLY, staleCut, parse, countKey, totalOf, aggOf, topCatsOf, catsOf } from "./counts.js";
import { matches, sendDigests, DAY_CRON, sendEmail, delivered, bidRowHtml, emailShell, emailButton, subFooter, pendFooter, LATEST } from "./alerts.js";
import { homePage, bidPage, hubPage, alertsPage, managePage, messagePage, termsPage, recoverPage, RECOVER_SENT, RECOVER_DAILY, SEED_KEYWORDS, FAVICON_SVG, APP_JS } from "./pages.js";
import { logEvent, logSearch } from "./monitor.js";
import { track, trackVisit, vidOf, botName, attOf } from "./track.js";
import { ogPng } from "./og.js";
import { esc, randomId, safeEqual, kstNowStr, KIND_LIST, REGIONS, regionWhere, NOT_PRACTICE, normEmail, hmacHex, bizInfo, UNSUB_WHY, canonicalTarget, isIndexNowKey, indexNowPayload, redact, replyTo, AWARD_KEYS, AWARD_SLUG, awardWhere, cleanMethods, cleanLicList, cleanSigungu, kwCol } from "./util.js";
// [WS0] 공용 HTTP 도구와 처리기 사슬
import { SEC, PRIVATE, html, json, text, cspFor, isPrivate, originOf, isLocal, readCapped, limited, BODY_MAX, bodyCap, assertSafeEnv, csrfOk, isAdmin, siteIsLocal } from "./http.js";
import { meterEnv, subBinding, clearSubCookie, subIdFromCookie } from "./features/common.js";
import * as session from "./session.js";
import * as mock from "./mock.js";
import * as mockKakao from "./mock-kakao.js";
import * as mockGoogle from "./mock-google.js";
import * as agentApi from "./agent-api.js";
import * as auth from "./auth.js";
import * as admin from "./admin.js";
import * as features from "./features/index.js";
import * as collect from "./collect/cron.js";
import { retainDaysOf, SAVED_KEEP_DAYS } from "./collect/retention.js";
import { getSetting } from "./platform.js";
import { hasOf, loadHas, refreshHas, needsHas, refreshTopLicenses, topLicenses } from "./has.js";
import { hourly2, HOURLY2_CRON } from "./hourly2.js";
import { morning, MORNING_CRON, MORNING_AGAIN } from "./morning.js";
import { cacheUrl, readEdge, writeEdge } from "./edge-cache.js";

const PAYAPP_API = "https://api.payapp.kr/oapi/apiLoad.html";
const price = (env) => Number(env.PRICE || 9900);
const trialDays = (env) => Number(env.TRIAL_DAYS || 7);
const isId = (s) => /^[0-9a-f]{32}$/.test(s || "");
// [WS4] src·licenses·qual: 목록의 출처 표시와 참가자격 배지에 쓴다
// [출시 2] award_method·lwlt_rate: 낙찰방법 조건(matches)과 메일 줄의 낙찰방법 표시에 쓴다
const LIST_COLS = "id,kind,name,org,dminstt,ntce_kind,contract_method,award_method,lwlt_rate,presmpt,budget,category,ntce_dt,clse_dt,regions,src,licenses,qual,bssamt";
const EV_TYPES = ["nobid", "rebid", "renotice", "change"];
// 유찰·재입찰은 마감된 공고도 보여 준다. 재공고·정정은 진행 중인 공고만
const EV_CLOSED = ["nobid", "rebid"];
const SRC_FILTER = ["g2b", "lh", "d2b", "kogas", "kwater", "self", "bizinfo"];
// D1 은 LIKE 글자가 50바이트를 넘으면 오류를 낸다 (한글 17자부터). 앞에서부터 48바이트까지만 쓴다: 결과가 넓어질 뿐 빠지지 않는다
const utf8Len = (ch) => { const c = ch.codePointAt(0); return c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4; };
const likeEsc = (s) => {
  let out = "", n = 0;
  for (const ch of String(s)) {
    const x = /[\\%_]/.test(ch) ? "\\" + ch : ch, len = utf8Len(ch) + x.length - ch.length;
    if (n + len > 48) break;
    out += x; n += len;
  }
  return `%${out}%`;
};
const PER_PAGE = 50, MAX_PAGE = 100;
// 검색어(띄어쓰기로 최대 4단어, 모두 포함)를 공고명·분류·수요기관 조건으로 바꾼다. 목록과 알림 페이지 예시가 같은 기준을 쓴다
// 낱말 하나의 조건. 바인딩 3개(모두 likeEsc(w)). "청소"처럼 비켜 갈 낱말이 있는 키워드는 kwCol 이 그 낱말을 빼고 본다
const kwOne = (w) => `(${["name", "category", "dminstt"].map((c) => `${kwCol(c, w)} LIKE ? ESCAPE '\\'`).join(" OR ")})`;
function kwWhere(q) {
  const where = [], args = [];
  for (const w of String(q).split(/\s+/).filter(Boolean).slice(0, 4)) {
    where.push(kwOne(w));
    args.push(likeEsc(w), likeEsc(w), likeEsc(w));
  }
  return { where, args };
}
const HEARD = ["naver", "google", "friend", "community", "kakao", "ai", "etc"];

// ---------------------------------------------------------------- 무료 페이지
// preset: 색인용 고정 주소(/kind/용역, /region/부산, /c/분류명, /k/키워드)에서 미리 정해지는 조건
// human: 사람이 보낸 GET 요청일 때만 true (봇·HEAD 요청은 검색어 집계에 넣지 않는다)
async function listing(url, env, preset = null, human = true) {
  const sp = url.searchParams;
  // 고정 주소에서는 그 주소가 정한 조건 하나만 쓴다 (주소 뒤에 붙은 q·kind·region 은 무시)
  const q = (preset ? preset.q || "" : sp.get("q") ?? "").trim().slice(0, 50);
  const kind = preset ? preset.kind || "" : KIND_LIST.includes(sp.get("kind")) ? sp.get("kind") : "";
  const region = preset ? preset.region || "" : REGIONS.includes(sp.get("region")) ? sp.get("region") : "";
  const category = preset?.category ?? "";
  // [출시 2] 낙찰방법 묶음: ?method=quote|sidam|qual|nego|low|etc 또는 고정 주소 /m/<이름>
  const method = preset ? preset.method || "" : AWARD_KEYS.includes(sp.get("method")) ? sp.get("method") : "";
  const sort = ["new", "clse", "amt"].includes(sp.get("sort")) ? sp.get("sort") : "new";
  const page = Math.max(1, Math.min(MAX_PAGE, parseInt(sp.get("page"), 10) || 1));
  const now = kstNowStr();
  // [WS4] ?src=<출처> 다른 기관 공고만, ?ev=nobid|rebid|renotice|change 최근 30일 사건 (유찰·재입찰은 마감된 공고도 보여 준다)
  const src = !preset && SRC_FILTER.includes(sp.get("src")) ? sp.get("src") : "";
  const ev = !preset && EV_TYPES.includes(sp.get("ev")) ? sp.get("ev") : "";
  const where = EV_CLOSED.includes(ev) ? [`ntce_kind <> '취소공고' AND ${NOT_PRACTICE} AND ${LATEST}`] : [ACTIVE], args = EV_CLOSED.includes(ev) ? [] : [now];
  if (src) { where.push("src = ?"); args.push(src); } else where.push(BIDS_ONLY);
  if (ev) { where.push("id IN (SELECT bid_id FROM bid_events WHERE type = ? AND at >= ?)"); args.push(ev, new Date(Date.now() - 30 * 864e5).toISOString()); }
  if (q) { const k = kwWhere(q); where.push(...k.where); args.push(...k.args); }
  if (kind) { where.push("kind = ?"); args.push(kind); }
  if (category) { where.push("category = ?"); args.push(category); }
  if (method) where.push(awardWhere([method]));
  if (region) where.push(regionWhere(region));
  // 마감일이 없는 공고는 마감 임박순에서 뒤로 보낸다
  const order = { new: "ntce_dt DESC", clse: "(clse_dt = '') ASC, clse_dt ASC", amt: "presmpt DESC" }[sort];
  const w = where.join(" AND "), off = (page - 1) * PER_PAGE;
  const soon = kstNowStr(new Date(Date.now() + 2 * 864e5)), week = kstNowStr(new Date(Date.now() - 7 * 864e5));
  // 조건이 하나도 없는 목록의 총 건수와 통계(오늘 새 공고·48시간 안 마감), 고정 주소의 건수·현황은 수집 때 세어 둔 값(meta)을 읽는다 (src/counts.js).
  // 다음 수집까지 최대 1시간 늦을 수 있다
  const plain = !q && !kind && !region && !category && !src && !ev && !method;
  const first = !!preset && page === 1;
  const metaQ = env.DB.prepare(`SELECT k, v FROM meta WHERE k IN ('last_sync','stats'${plain ? "" : ",'counts'"}${first && !category ? ",'cats'" : ""})`).all()
    .then((r) => Object.fromEntries(r.results.map((x) => [x.k, x.v])));
  const key = countKey({ q, kind, region, category, src, ev, method });
  // 조건이 있는 목록은 건수를 먼저 본다: 아는 건수면 다시 세지 않고, 어떻게 읽을지도 그 수로 고른다
  const counts = plain ? null : parse((await metaQ).counts);
  const known = totalOf(counts, key);
  const countSql = () => env.DB.prepare(`SELECT COUNT(*) AS n FROM bids WHERE ${w}`).bind(...args).first();
  const select = (more = "") => `SELECT ${LIST_COLS}${more} FROM bids`;
  const tail = `ORDER BY ${order}, id LIMIT ${PER_PAGE} OFFSET ?`;
  // 최신순: 공고일 인덱스를 따라 걷다가 한 쪽이 차면 멈춘다. 결과가 적으면 오히려 전체를 걷게 되므로 넉넉할 때만 (앞쪽 절반 안에서 끝날 때)
  const walk = sort === "new" && (plain || (known != null && known >= 2 * page * PER_PAGE));
  let rows = null, qm = null, live = null;
  if (walk) ({ results: rows, meta: qm } = await env.DB.prepare(`${select()} INDEXED BY idx_bids_ntce WHERE ${w} ${tail}`).bind(...args, off).all());
  else if (plain || known != null) {
    // 마감 임박순: 마감일 인덱스를 지금부터 따라 걷는다. 한 쪽이 다 차지 않으면(뒤쪽의 '마감일 없는 공고'가 필요하면) 아래에서 다시 읽는다
    if (sort === "clse") {
      const r = await env.DB.prepare(`${select()} INDEXED BY idx_bids_clse WHERE clse_dt >= ? AND ${w} ORDER BY clse_dt, id LIMIT ${PER_PAGE} OFFSET ?`).bind(now, ...args, off).all();
      if (r.results.length === PER_PAGE) rows = r.results;
    }
    // 금액 큰순: 금액이 큰 공고만 넉넉히(두 배) 추린 뒤 그 안에서만 최신 차수인지 본다. 추린 것이 모자라면 아래에서 다시 읽는다
    if (sort === "amt") {
      const r = await env.DB.prepare(`${select()} WHERE id IN (SELECT id FROM bids WHERE ${[OPEN, ...where.slice(1)].join(" AND ")} ORDER BY ${order}, id LIMIT ?) AND ${LATEST} ${tail}`)
        .bind(...args, 2 * (off + PER_PAGE), off).all();
      if (r.results.length === PER_PAGE) rows = r.results;
    }
    rows ||= (await env.DB.prepare(`${select()} WHERE ${w} ${tail}`).bind(...args, off).all()).results;
  } else {
    // 세어 둔 값이 없는 조건(검색어, 분류, 사건, 겹친 조건): 목록·총 건수·현황을 한 번 훑으면서 같이 구한다
    const agg = first ? `, SUM(clse_dt<>'' AND clse_dt<=?) OVER () AS _closing, SUM(ntce_dt>=?) OVER () AS _week, SUM(regions<>'' AND regions NOT LIKE '%전국%') OVER () AS _restricted,
      SUM(presmpt>0 AND presmpt<1e8) OVER () AS _s, SUM(presmpt>=1e8 AND presmpt<1e9) OVER () AS _m, SUM(presmpt>=1e9) OVER () AS _l` : "";
    // 바인딩 순서: SELECT 절의 ? 두 개(48시간 뒤, 7일 전)가 WHERE 의 ? 보다 앞에 온다
    ({ results: rows } = await env.DB.prepare(`${select(`, COUNT(*) OVER () AS _n${agg}`)} WHERE ${w} ${tail}`).bind(...(first ? [soon, week] : []), ...args, off).all());
    live = rows[0] || null;
  }
  const meta = await metaQ, st = parse(meta.stats);
  // 저장된 통계가 아직 없으면(첫 수집 전) 직접 센다. 저장된 값이 지금 보이는 목록보다 작으면 목록 쪽을 따른다
  // 빈 쪽에서는 저장된 값만 쓴다 (쪽 번호로 건수를 부풀리지 않는다)
  const total = plain ? (st ? (rows.length ? Math.max(Number(st.active) || 0, off + rows.length) : Number(st.active) || 0) : (await countSql())?.n || 0)
    : known == null ? live?._n || 0
    // 마지막 쪽이면 목록이 곧 정확한 건수다
    : !rows.length ? (page > 1 ? known : 0) : rows.length < PER_PAGE ? off + rows.length : Math.max(known, off + rows.length);
  // 마지막 쪽을 넘어선 주소(목록이 줄어든 뒤의 즐겨찾기·뒤로 가기)는 실제 마지막 쪽으로 보낸다
  if (!rows.length && page > 1) {
    const real = (await countSql())?.n || 0;
    const lastPage = Math.max(1, Math.min(MAX_PAGE, Math.ceil(real / PER_PAGE)));
    if (lastPage < page) {
      const u = new URL(url);
      if (lastPage > 1) u.searchParams.set("page", String(lastPage)); else u.searchParams.delete("page");
      return new Response(null, { status: 302, headers: { location: u.pathname + u.search, ...SEC } });
    }
  }
  // 인덱스 힌트가 기대대로 듣지 않으면(읽은 행이 많으면) 기록만 남긴다
  if (walk && page === 1 && (qm?.rows_read || 0) > 5000) await logEvent(env, "warn", "perf", `목록 rows_read ${qm.rows_read} ${url.pathname}`);
  // 고정 주소인데 해당 공고가 한 번도 없었다면 없는 페이지로 처리 (빈 페이지가 검색엔진에 쌓이지 않게)
  if (preset?.category && !total && !(await env.DB.prepare("SELECT 1 FROM bids WHERE category = ? LIMIT 1").bind(category).first())) return null;
  // 봇이 만든 검색 요청은 검색어 집계에 넣지 않는다
  if (q && !preset && page === 1 && human) await logSearch(env, q, total);
  env.LIST_TOTAL = total; // 보관된 화면으로 답할 때도 검색어 집계에 건수를 적으려고 화면과 함께 보관한다 (edge-cache.js)
  const lastSync = meta.last_sync ? kstNowStr(new Date(meta.last_sync)).slice(0, 16) : "";
  // 고정 주소 1쪽: 그 페이지에만 있는 집계(마감 임박·최근 7일·금액 구간·지역제한)와 많이 나오는 분류
  let agg = null, topCats = [];
  const ltype = !preset ? "" : preset.kind ? "kind" : preset.region ? "region" : preset.q ? "k" : preset.method ? "m" : "c";
  if (first && total > 0) {
    agg = known != null ? aggOf(counts, key) : live && { closing: live._closing, week: live._week, restricted: live._restricted, s: live._s, m: live._m, l: live._l };
    if (ltype !== "c") topCats = topCatsOf(parse(meta.cats), key)
      || (await env.DB.prepare(`SELECT category, COUNT(*) AS n FROM bids WHERE ${w} AND category <> '' GROUP BY category ORDER BY n DESC, category LIMIT 8`).bind(...args).all()).results;
  }
  const deco = env.USER ? await features.listDecorator(env, rows) : null;
  return html(homePage(env, {
    q, kind, region, category, sort, page, rows, total, lastSync, price: price(env), perPage: PER_PAGE, maxPage: MAX_PAGE,
    stats: { today: Number(st?.today) || 0, closing: Number(st?.closing) || 0 }, landing: preset?.path || "", ltype, agg, topCats, deco, src, ev, method,
  }));
}

function presetOf(p) {
  const seg = (prefix) => { try { return decodeURIComponent(p.slice(prefix.length)); } catch { return ""; } };
  if (p.startsWith("/kind/")) { const v = seg("/kind/"); return KIND_LIST.includes(v) ? { kind: v, path: `/kind/${encodeURIComponent(v)}` } : null; }
  if (p.startsWith("/region/")) { const v = seg("/region/"); return REGIONS.includes(v) ? { region: v, path: `/region/${encodeURIComponent(v)}` } : null; }
  if (p.startsWith("/k/")) { const v = seg("/k/"); return SEED_KEYWORDS.includes(v) ? { q: v, path: `/k/${encodeURIComponent(v)}` } : null; }
  if (p.startsWith("/m/")) { const v = seg("/m/"); const k = Object.keys(AWARD_SLUG).find((x) => AWARD_SLUG[x] === v); return k ? { method: k, path: `/m/${encodeURIComponent(v)}` } : null; }
  if (p.startsWith("/c/")) { const v = seg("/c/").slice(0, 80); return v ? { category: v, path: `/c/${encodeURIComponent(v)}` } : null; }
  return null;
}

async function bidDetail(id, env, req = null) {
  const b = await env.DB.prepare("SELECT * FROM bids WHERE id=?").bind(id).first();
  if (!b) return html(messagePage(env, "공고를 찾을 수 없습니다", '<p><a href="/">공고 검색으로</a></p>'), 404);
  const now = kstNowStr();
  // 같은 분류의 진행 중 공고, 없으면 같은 수요기관 공고
  // 분류는 모인 순서(rowid)의 뒤에서부터 다섯 건: 분류 인덱스를 거꾸로 걷다가 바로 멈춘다 (공고일순이면 그 분류의 지난 공고까지 모두 읽는다).
  // 기관은 공고일순: 한 기관의 공고는 적고, 기관 인덱스(0009)가 아직 없을 때 rowid 순은 표 전체를 거꾸로 훑는다
  const rel = (col, val) => val
    ? env.DB.prepare(`SELECT ${LIST_COLS} FROM bids WHERE ${ACTIVE} AND ${col} = ? AND no <> ? ORDER BY ${col === "category" ? "bids.rowid" : "ntce_dt"} DESC LIMIT 5`).bind(now, val, b.no).all()
      .then((r) => r.results.sort((x, y) => (x.ntce_dt < y.ntce_dt ? 1 : x.ntce_dt > y.ntce_dt ? -1 : 0)))
    : Promise.resolve([]);
  const [latest, byCat] = await Promise.all([
    env.DB.prepare("SELECT id, ntce_kind FROM bids WHERE no=? ORDER BY ord DESC LIMIT 1").bind(b.no).first(),
    rel("category", b.category),
  ]);
  const state = b.ntce_kind === "취소공고" || latest?.ntce_kind === "취소공고" ? "canceled"
    : latest && latest.id !== b.id ? "superseded"
    : b.clse_dt && b.clse_dt < now ? "closed" : "open";
  // 진행 중 공고: 분류 우선, 없으면 같은 기관. 마감·취소·정정 공고: 분류와 기관을 둘 다 보여 준다
  const byOrg = state !== "open" || !byCat.length ? await rel("dminstt", b.dminstt) : [];
  const related = state === "open" ? (byCat.length ? byCat : byOrg) : byCat;
  const seen = new Set(related.map((x) => x.id));
  const relatedOrg = state === "open" ? [] : byOrg.filter((x) => !seen.has(x.id));
  // [출시 5] 관리 주소 쿠키가 있는 구독자: 서류함 담김 여부를 보여 준다. 사람마다 다른 화면이므로 캐시하지 않고 광고도 싣지 않는다.
  // 쿠키가 없는 방문(대부분)은 DB 를 더 읽지 않고 예전과 같은 화면이 나간다
  const save = req ? await features.savedState(req, env, b.no) : null;
  const extra = await features.bidDecor(env, b, { open: state === "open", canceled: state === "canceled", save });
  return html(bidPage(save ? { ...env, ADSENSE_CLIENT: "" } : env, b, related, { state, latestId: latest?.id || b.id, relatedOrg, extra }), 200, save ? PRIVATE : {});
}

// 분류 허브(/c): 진행 중 공고가 있는 분류 목록
// 크론이 세어 둔 값(meta 'cats')을 읽고, 아직 없으면 직접 센다
const CATS_SQL = `SELECT category, COUNT(*) AS n FROM bids WHERE ${ACTIVE} AND ${BIDS_ONLY} AND +category <> '' GROUP BY +category ORDER BY n DESC, category LIMIT 300`;
async function categoryHub(env) {
  const saved = catsOf(parse((await env.DB.prepare("SELECT v FROM meta WHERE k='cats'").first())?.v));
  return html(hubPage(env, saved || (await env.DB.prepare(CATS_SQL).bind(kstNowStr()).all()).results));
}

const SITEMAP_CHUNK = 20000;
const xml = (body) => text(`<?xml version="1.0" encoding="UTF-8"?>${body}`, 200, "application/xml", { "cache-control": "public, max-age=3600" });
const NS = 'xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"';

// /sitemap.xml: 색인 대상만 담은 하위 sitemap 목록
async function sitemapIndex(req, env) {
  const o = originOf(req, env);
  // 파일 수만 정하면 되므로 하루 한 번 센 값을 쓴다 (없으면 직접 센다)
  const saved = Number(parse((await env.DB.prepare("SELECT v FROM meta WHERE k='counts_state'").first())?.v)?.sm_n) || 0;
  const cnt = saved ? { n: saved } : await env.DB.prepare(`SELECT COUNT(*) AS n FROM bids WHERE ${SITEMAP_BIDS}`).bind(staleCut()).first();
  const parts = Math.min(50, Math.max(1, Math.ceil((cnt?.n || 0) / SITEMAP_CHUNK)));
  const files = ["/sitemap-pages.xml", ...Array.from({ length: parts }, (_, i) => `/sitemap-bids-${i + 1}.xml`)];
  return xml(`<sitemapindex ${NS}>${files.map((f) => `<sitemap><loc>${esc(o + f)}</loc></sitemap>`).join("")}</sitemapindex>`);
}

// /sitemap-pages.xml: 홈·알림·약관과, 지금 공고가 있어 색인 대상인 고정 주소만 (결과 0건이면 noindex 이므로 뺀다)
// 건수는 크론이 세어 둔 값(meta 'counts'·'cats')을 쓴다. 아직 없으면(첫 수집 전, 배포 직후) 한 번 세어 적어 두고 읽는다
async function sitemapPages(req, env) {
  const o = originOf(req, env);
  const load = async () => Object.fromEntries((await env.DB.prepare("SELECT k, v FROM meta WHERE k IN ('last_sync','counts','cats')").all()).results.map((r) => [r.k, r.v]));
  let meta = await load();
  if (!parse(meta.counts)?.n || !catsOf(parse(meta.cats))) { await refreshCounts(env); meta = await load(); }
  const counts = parse(meta.counts), cats = catsOf(parse(meta.cats)) || [];
  const some = (key) => (counts?.n?.[key]?.[0] || 0) > 0;
  const mod = meta.last_sync ? `<lastmod>${kstNowStr(new Date(meta.last_sync)).slice(0, 10)}</lastmod>` : "";
  const loc = (path, extra = mod) => `<url><loc>${esc(o + path)}</loc>${extra}</url>`;
  const urls = [
    loc("/"), loc("/alerts", ""), loc("/terms", ""), ...(await features.sitemapPaths(env)).map((p) => loc(p, "")),
    ...KIND_LIST.filter((k) => some("k:" + k)).map((k) => loc(`/kind/${encodeURIComponent(k)}`)),
    ...REGIONS.filter((r) => some("r:" + r)).map((r) => loc(`/region/${encodeURIComponent(r)}`)),
    ...SEED_KEYWORDS.filter((k) => some("q:" + k)).map((k) => loc(`/k/${encodeURIComponent(k)}`)),
    ...Object.keys(AWARD_SLUG).filter((k) => some("m:" + k)).map((k) => loc(`/m/${encodeURIComponent(AWARD_SLUG[k])}`)),
    ...(cats.length ? [loc("/c")] : []),
    ...cats.filter((c) => c.n >= 3).map((c) => loc(`/c/${encodeURIComponent(c.category)}`)),
  ];
  return xml(`<urlset ${NS}>${urls.join("")}</urlset>`);
}

// /sitemap-bids-N.xml: 공고 상세 (N번째 2만 건)
async function sitemapBids(req, env, part) {
  const o = originOf(req, env);
  // 마감일 인덱스를 따라 걷는다 (정렬하지 않는다. 마감일이 같은 공고끼리는 저장된 순서). 마감일이 없는 공고는 첫 파일에 함께 넣는다 (파일 하나의 한도는 5만 개)
  const res = await env.DB.batch([
    env.DB.prepare(`SELECT id, updated_at FROM bids WHERE ${SITEMAP_BIDS} ORDER BY clse_dt LIMIT ${SITEMAP_CHUNK} OFFSET ?`).bind(staleCut(), (part - 1) * SITEMAP_CHUNK),
    ...(part === 1 ? [env.DB.prepare(`SELECT id, updated_at FROM bids WHERE ${SITEMAP_NODATE} ORDER BY id LIMIT ${SITEMAP_CHUNK}`)] : []),
  ]);
  const results = res.flatMap((r) => r.results);
  if (!results.length && part > 1) return null;
  return xml(`<urlset ${NS}>${results.map((r) => `<url><loc>${esc(`${o}/bid/${encodeURIComponent(r.id)}`)}</loc><lastmod>${String(r.updated_at).slice(0, 10)}</lastmod></url>`).join("")}</urlset>`);
}

// 수집 직후 새 공고 주소를 IndexNow(네이버·Bing)에 알린다. INDEXNOW_KEY 가 있을 때만, 테스트 모드·내 PC 에서는 보내지 않는다.
// 실패해도 수집을 막지 않고 기록만 남긴다.
// 429(너무 잦음)를 받은 곳은 24시간 쉰다. 쉬는 동안 생긴 공고는 sitemap 으로 알려진다.
const INDEXNOW_ENDPOINTS = ["https://api.indexnow.org/indexnow", "https://searchadvisor.naver.com/indexnow"];
const INDEXNOW_PAUSE_MS = 24 * 3600 * 1000;
async function indexNow(env, origin, paths) {
  if (env.G2B_MOCK === "1") return;
  const payload = indexNowPayload(env.INDEXNOW_KEY, origin, paths);
  if (!payload) return;
  const body = JSON.stringify(payload);
  const now = Date.now();
  let paused = {};
  try { paused = JSON.parse((await env.DB.prepare("SELECT v FROM meta WHERE k='indexnow_pause'").first())?.v || "{}") || {}; } catch {}
  let changed = false;
  for (const ep of INDEXNOW_ENDPOINTS) {
    const host = new URL(ep).hostname;
    if (Number(paused[host] || 0) > now) continue;
    try {
      const r = await fetch(ep, { method: "POST", headers: { "content-type": "application/json; charset=utf-8" }, body, signal: AbortSignal.timeout(8000) });
      if (r.status === 429) { paused[host] = now + INDEXNOW_PAUSE_MS; changed = true; }
      if (!r.ok) await logEvent(env, "warn", "indexnow", `${host} ${r.status}${r.status === 429 ? " (24시간 쉼)" : ""}`);
    } catch (e) { await logEvent(env, "warn", "indexnow", `${host} ${e?.message || e}`); }
  }
  if (changed) {
    try { await env.DB.prepare("INSERT INTO meta (k, v) VALUES ('indexnow_pause', ?1) ON CONFLICT(k) DO UPDATE SET v=?1").bind(JSON.stringify(paused)).run(); } catch {}
  }
}

async function syncAndPing(env, origin) {
  const r = await sync(env);
  if (!isIndexNowKey(env.INDEXNOW_KEY) || env.G2B_MOCK === "1" || !origin || !r?.stamp) return;
  try {
    const { results } = await env.DB.prepare(`SELECT id FROM bids WHERE first_seen = ? AND ntce_kind <> '취소공고' AND ${NOT_PRACTICE} AND ${LATEST} LIMIT 2000`).bind(r.stamp).all();
    // 새 공고 주소만 보낸다. 바뀌지 않은 첫 화면·분류 주소를 매시간 다시 보내면 스팸으로 보고 429 로 막힌다 (그 주소들은 sitemap 에 있다)
    if (results.length) await indexNow(env, origin, results.map((x) => `/bid/${encodeURIComponent(x.id)}`));
  } catch (e) { await logEvent(env, "warn", "indexnow", e?.message || e); }
}

// ---------------------------------------------------------------- 구독
function cleanSub(body) {
  const list = (s, n) => String(s || "").split(",").map((x) => x.trim()).filter(Boolean).slice(0, n).join(",");
  const kinds = list(body.kinds, 3).split(",").filter((k) => KIND_LIST.includes(k)).join(",");
  return {
    keywords: list(body.keywords, 20).slice(0, 300),
    excludes: list(body.excludes, 20).slice(0, 300),
    kinds: kinds || "물품,용역,공사",
    region: REGIONS.includes(body.region) ? body.region : "",
    min_amt: Math.max(0, Math.round(Number(body.min_amt) || 0)),
    max_amt: Math.max(0, Math.round(Number(body.max_amt) || 0)),
    // [출시 2] 상세 조건. 정해진 값·글자만 남긴다
    methods: cleanMethods(body.methods).join(","),
    lic: cleanLicList(body.lic),
    sigungu: cleanSigungu(body.sigungu),
    lic_complete: Number(body.lic_complete) === 1 || body.lic_complete === true ? 1 : 0,
    elig: Number(body.elig) === 1 || body.elig === true ? 1 : 0,
    // [낮 발송] 받는 횟수: 1 = 아침 7시만, 3 = 아침 7시 + 낮 12시·오후 4시. 그 밖의 값은 1 로 본다
    freq: Number(body.freq) === 3 ? 3 : 1,
  };
}

// 키워드·구분은 DB에서 먼저 거르고, 제외어·금액·지역은 matches() 로 마무리한다
async function activeMatches(env, sub) {
  const kws = sub.keywords.split(",").map((k) => k.trim()).filter(Boolean).slice(0, 20);
  const kinds = sub.kinds.split(",").filter((k) => KIND_LIST.includes(k));
  const where = [ACTIVE], args = [kstNowStr()];
  if (kws.length) {
    // 한 항목 안의 띄어쓰기는 '모두 포함'(matches() 와 같은 기준). 여기서는 넉넉하게 거르고 matches() 가 마무리한다
    // 바인딩 개수 한도(100개)를 넘지 않게, 단어가 많으면 항목마다 첫 단어로만 거른다
    const all = kws.map((k) => k.split(/\s+/).filter(Boolean).slice(0, 4));
    const parts = all.flat().length > 30 ? all.map((ws) => ws.slice(0, 1)) : all;
    where.push(`(${parts.map((ws) => `(${ws.map(kwOne).join(" AND ")})`).join(" OR ")})`);
    for (const w of parts.flat()) args.push(likeEsc(w), likeEsc(w), likeEsc(w));
  }
  if (kinds.length) { where.push(`kind IN (${kinds.map(() => "?").join(",")})`); args.push(...kinds); }
  const mw = awardWhere(sub.methods);
  if (mw) where.push(mw);
  const { results } = await env.DB.prepare(
    `SELECT ${LIST_COLS}, first_seen FROM bids WHERE ${where.join(" AND ")} ORDER BY (clse_dt = '') ASC, clse_dt ASC LIMIT 1000`).bind(...args).all();
  return results.filter((b) => matches(sub, b));
}

// 확인 메일 제목: 할 일이 제목에서 보이게 한다. 앞부분("이메일 확인 ·")은 발송 횟수 제한에서 이 메일만 골라 세는 데 쓴다
const confirmSubject = (n, trial = true) => n > 0
  ? `[입찰알리미] 이메일 확인 · 지금 조건에 맞는 공고 ${n}건`
  : trial ? "[입찰알리미] 이메일 확인 · 버튼을 눌러야 알림이 시작됩니다" : "[입찰알리미] 이메일 확인 · 확인 후 결제하면 알림이 시작됩니다";

// 이 이메일로 무료 체험을 아직 쓰지 않았는지 (confirm() 과 같은 기준). 결과는 그 주소로 가는 메일과 토큰 주소의 확인 화면에서만 쓴다.
// 신청 직후 화면에는 쓰지 않는다: 남의 주소를 넣어 체험 사용 여부를 알아낼 수 없게 한다
async function trialOpen(env, email) {
  if (await env.DB.prepare("SELECT 1 FROM subs WHERE email=? AND trial_used=1 LIMIT 1").bind(email).first()) return false;
  const hash = await hmacHex(env.TRIAL_SALT || env.PAYAPP_LINKVAL || "bid-alert", normEmail(email));
  return !(await env.DB.prepare("SELECT 1 FROM trials WHERE email_hash=?").bind(hash).first());
}

// 요청 횟수 제한: IP 원문은 저장하지 않고 비밀값을 섞은 해시만 rl 테이블에 센다. [이름, 허용 횟수, 분]
const LIMITS = { "/api/subscribe": ["sub", 10, 10], "/api/order": ["order", 10, 10], "/api/e": ["ev", 20, 10] };
const CONFIRM_DAILY_MAX = 60; // 확인 메일 24시간 총량. 메일 발송 요금제를 올리면 같이 올린다
const SUB_IP_DAILY = 10;      // 한 IP(IPv6 는 /64)가 하루에 보내게 할 수 있는 확인 메일 수. 한 곳에서 하루 총량을 다 써서 신청을 막지 못하게 한다
async function subscribe(req, env, url) {
  const body = await req.json().catch(() => ({}));
  const email = String(body.email || "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 120) return json({ error: "이메일 주소를 확인해 주세요." }, 400);
  const s = cleanSub(body);
  if (!s.keywords) return json({ error: "키워드를 하나 이상 입력해 주세요." }, 400);
  // 운영자 정보(약관·개인정보처리방침에 들어가는 운영자·연락처)를 채우기 전에는 이메일 주소를 받지 않는다 (내 PC 테스트는 예외)
  if (bizInfo(env).placeholder && !(env.EMAIL_MOCK === "1" && isLocal(url)))
    return json({ error: "알림 신청을 준비하고 있습니다. 운영자 정보 등록을 마친 뒤 신청을 받습니다." }, 503);
  // 화면 문구는 주소와 무관하게 같다 (체험을 이미 쓴 주소인지는 그 주소로 가는 메일에서만 알린다)
  const message = `<b>한 단계 남았습니다.</b> ${esc(email)}로 보낸 메일에서 [이메일 확인하고 시작하기] 버튼을 눌러야 알림이 시작됩니다. 이 주소로 처음 신청했다면 ${trialDays(env)}일 무료 체험이 함께 시작됩니다. 몇 분 안에 오지 않으면 스팸함을 확인하고, 주소가 틀렸다면 위에서 고친 뒤 다시 보내 주세요.`;
  // 공고 수집 전(공고 0건)에는 '조건에 맞는 공고 0건'을 보여 주지 않는다
  const hasBids = await env.DB.prepare("SELECT 1 FROM bids LIMIT 1").first();
  const preview = hasBids ? (await activeMatches(env, s)).length : null;
  // 같은 주소로 확인 메일을 반복해서 보내지 못하게 한다 (24시간에 3통까지). 발송에 실패한 기록은 세지 않는다
  const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM outbox WHERE to_email=? AND subject LIKE '[입찰알리미] 이메일 확인 ·%' AND status IN ('sent','mock') AND created_at > ?")
    .bind(email, new Date(Date.now() - 864e5).toISOString()).first();
  if ((recent?.n || 0) >= 3) return json({ ok: true, message: "확인 메일을 이미 여러 번 보냈습니다. 스팸함을 확인해 주세요. 그래도 없으면 내일 다시 신청해 주세요.", preview });
  // 주소를 바꿔 가며 확인 메일을 대량으로 보내지 못하게, 전체 확인 메일도 24시간 총량을 둔다 (발송 한도를 아침 메일 몫으로 남긴다)
  const day = await env.DB.prepare("SELECT COUNT(*) AS n FROM outbox WHERE subject LIKE '[입찰알리미] 이메일 확인 ·%' AND status IN ('sent','mock') AND created_at > ?")
    .bind(new Date(Date.now() - 864e5).toISOString()).first();
  if ((day?.n || 0) >= CONFIRM_DAILY_MAX) return json({ error: "지금 신청이 몰리고 있습니다. 잠시 후 다시 시도해 주세요." }, 503);
  // 한 IP가 하루 총량을 혼자 채우지 못하게, 확인 메일까지 가는 신청은 IP당 하루 횟수도 센다
  if (await limited(env, req, "subday", SUB_IP_DAILY, 1440)) return json({ error: "오늘 이 네트워크에서 보낸 신청이 많습니다. 내일 다시 시도해 주세요." }, 429);
  // 같은 주소의 확인 전 신청이 있으면 새로 만들지 않고 그 신청의 조건만 바꾼다. '다시 보내기'로 받은 메일들의 링크가 모두 같은 신청을 가리킨다
  // (정리 대상이 되기 직전인 6일 넘은 신청은 다시 쓰지 않는다)
  const prev = await env.DB.prepare("SELECT id FROM subs WHERE email=? AND confirmed=0 AND created_at > ? ORDER BY created_at DESC LIMIT 1")
    .bind(email, new Date(Date.now() - 6 * 864e5).toISOString()).first();
  const id = prev?.id || randomId();
  if (prev) {
    await env.DB.prepare("UPDATE subs SET keywords=?,excludes=?,kinds=?,region=?,min_amt=?,max_amt=?,methods=?,lic=?,sigungu=?,lic_complete=?,elig=?,freq=? WHERE id=? AND confirmed=0")
      .bind(s.keywords, s.excludes, s.kinds, s.region, s.min_amt, s.max_amt, s.methods, s.lic, s.sigungu, s.lic_complete, s.elig, s.freq, id).run();
  } else {
    // 유입 경로: 쿠키 없이, 같은 날 같은 방문자(vid)의 첫 방문 기록에서 찾는다. 날짜가 바뀌었거나 IP가 달라졌으면 unknown 으로 남는다
    const kday = kstNowStr().slice(0, 10);
    const ft = (await env.DB.prepare("SELECT src,med,camp,land FROM events WHERE day=? AND name='site_visited' AND vid=?").bind(kday, await vidOf(env, req)).first().catch(() => null))
      || { src: "unknown", med: "", camp: "", land: "" };
    await env.DB.prepare(`INSERT INTO subs (id,email,keywords,excludes,kinds,region,min_amt,max_amt,created_at,src,med,camp,land,methods,lic,sigungu,lic_complete,elig,freq) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .bind(id, email, s.keywords, s.excludes, s.kinds, s.region, s.min_amt, s.max_amt, new Date().toISOString(), ft.src, ft.med, ft.camp, ft.land, s.methods, s.lic, s.sigungu, s.lic_complete, s.elig, s.freq).run();
    // 신청 행이 실제로 만들어진 경우에만 센다 (입력 오류·발송 제한·다시 보내기는 세지 않는다)
    await track(env, "subscribe_submitted", { ...ft, cohort: kday });
  }
  const o = originOf(req, env);
  const payLine = `${Number(env.PAY_DAYS || 30)}일 ${price(env).toLocaleString("ko-KR")}원`;
  // 체험을 이미 쓴 주소에는 체험을 약속하지 않는다 (확인 뒤 결제해야 시작된다고 미리 알린다)
  const trial = await trialOpen(env, email);
  const nowLine = preview > 0 ? `<p style="font-size:14px">지금 조건에 맞는 진행 중 공고가 <b>${preview}건</b> 있습니다. 확인하면 바로 볼 수 있습니다.</p>`
    : preview === 0 ? `<p style="font-size:14px">지금은 조건에 맞는 진행 중 공고가 없습니다. 새 공고가 올라오는 날 아침에 보내드립니다.</p>` : "";
  const st = await sendEmail(env, email, confirmSubject(preview, trial), emailShell(env, trial ? `
    <h2 style="margin:0 0 8px;font-size:19px;color:#16324f">버튼을 눌러야 알림이 시작됩니다</h2>
    <p>아래 버튼을 누르면 <b>${trialDays(env)}일 무료 체험</b>이 시작됩니다. 조건에 맞는 새 공고가 올라온 날 아침 7시에 메일로 보내드립니다.</p>
    ${nowLine}
    ${emailButton(`${o}/confirm/${id}`, "이메일 확인하고 시작하기")}
    <p style="font-size:13px;color:#56616e">카드 정보는 받지 않습니다. 체험이 끝나면 알림만 멈추고, 계속 받고 싶을 때만 ${payLine}을 직접 결제합니다.<br>신청한 적이 없다면 이 메일을 무시하세요. 확인하지 않은 신청은 7일 뒤 삭제됩니다. 지금 바로 지우려면 아래 '신청 취소' 링크를 누르세요.</p>` : `
    <h2 style="margin:0 0 8px;font-size:19px;color:#16324f">이메일 확인이 필요합니다</h2>
    <p>아래 버튼을 누르면 이메일 확인이 끝납니다. 이 이메일 주소는 무료 체험을 이미 사용해서, 확인 뒤 결제해야 알림이 시작됩니다. ${payLine}이며 자동결제는 없습니다. 이용권은 알림(저장한 조건 묶음) 한 건마다 따로 적용됩니다.</p>
    ${nowLine}
    ${emailButton(`${o}/confirm/${id}`, "이메일 확인하기")}
    <p style="font-size:13px;color:#56616e">카드 정보는 받지 않습니다.<br>신청한 적이 없다면 이 메일을 무시하세요. 확인하지 않은 신청은 7일 뒤 삭제됩니다. 지금 바로 지우려면 아래 '신청 취소' 링크를 누르세요.</p>`,
    pendFooter(o, id), trial ? `버튼을 누르면 ${trialDays(env)}일 무료 체험이 시작됩니다. 카드 정보는 받지 않습니다.` : "버튼을 누르면 이메일 확인이 끝납니다. 알림은 결제 후에 시작됩니다."));
  // 메일이 실제로 나가지 않았으면 '메일을 확인하라'고 안내하지 않는다 (발송 기록에는 실패로 남아 운영자 보고에 잡힌다)
  if (!delivered(st)) return json({ error: "확인 메일을 보내지 못했습니다. 잠시 후 다시 시도해 주세요." }, 502);
  return json({ ok: true, message, preview });
}

// [출시 6] 관리 주소 다시 받기: 그 이메일 주소의 확인된 알림 관리 주소를 그 주소로만 보낸다.
// 응답은 주소가 등록되어 있는지와 무관하게 같다. 조회·발송은 응답 뒤(waitUntil)에 하므로 응답 시간으로도 구분되지 않는다.
const RECOVER_IP_DAILY = 10, RECOVER_MAX_SUBS = 20;
async function recoverMail(env, email, o, now = Date.now()) {
  const { results } = await env.DB.prepare("SELECT id, keywords, paid_until, paused_until FROM subs WHERE email=? AND confirmed=1 ORDER BY created_at DESC LIMIT ?")
    .bind(email, RECOVER_MAX_SUBS).all();
  if (!results.length) return "none";
  const kday = (iso) => new Date(Date.parse(iso) + 9 * 3600e3).toISOString().slice(0, 10);
  const rows = results.map((s) => {
    const live = s.paid_until && Date.parse(s.paid_until) > now;
    const state = (live ? `이용 기간 ${kday(s.paid_until)}까지` : "이용 기간이 끝났습니다") + (s.paused_until && Date.parse(s.paused_until) > now ? " · 잠시 쉬는 중" : "");
    const kw = String(s.keywords || ""), link = `${o}/manage/${s.id}`;
    return `<div style="border:1px solid #dfe5ec;border-radius:8px;padding:12px 14px;margin:0 0 10px">
      <div style="font-weight:700">키워드: ${esc(kw.length > 80 ? kw.slice(0, 80) + "…" : kw)}</div>
      <div style="font-size:13px;color:#56616e">${state}</div>
      <div style="font-size:14px;margin-top:6px"><a href="${link}" style="color:#16324f;font-weight:700">이 알림 관리 페이지 열기</a><br><span style="font-size:12px;color:#56616e;word-break:break-all">${link}</span></div></div>`;
  }).join("");
  return sendEmail(env, email, "[입찰알리미] 내 알림 관리 주소", emailShell(env, `
    <h2 style="margin:0 0 8px;font-size:19px;color:#16324f">내 알림 관리 주소입니다</h2>
    <p>이 이메일 주소로 확인을 마친 알림 ${results.length}건의 관리 주소입니다. 관리 페이지에서 조건 변경·연장·수신 중단을 할 수 있습니다.</p>
    ${rows}
    <p style="font-size:13px;color:#56616e">관리 주소가 로그인 대신입니다. 이 메일을 보관하고 다른 사람에게 전달하지 마세요.<br>요청한 적이 없다면 이 메일을 무시하세요. 관리 주소는 이 이메일 주소로만 보냈고, 요청한 화면에는 표시되지 않습니다.</p>`,
    `<a href="${o}/recover" style="color:#56616e">관리 주소 다시 받기</a>`, "관리 페이지에서 조건 변경·연장·수신 중단을 할 수 있습니다."));
}
async function recover(req, env, ctx) {
  const isJson = (req.headers.get("content-type") || "").includes("application/json");
  let raw = "";
  try { raw = isJson ? (await req.json())?.email : (await req.formData()).get("email"); } catch {}
  const email = String(raw || "").trim().toLowerCase();
  const out = (status, notice, err) => isJson ? json(err ? { error: err } : { ok: true, message: notice }, status, PRIVATE) : html(recoverPage(env, { notice, err }), status, PRIVATE);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 120) return out(400, "", "이메일 주소를 확인해 주세요.");
  // 한 곳에서 주소를 바꿔 가며 계속 시도하지 못하게 IP당 하루 횟수를 센다 (주소와 무관한 응답)
  if (await limited(env, req, "recday", RECOVER_IP_DAILY, 1440)) return out(429, "", "오늘 이 네트워크에서 보낸 요청이 많습니다. 내일 다시 시도해 주세요.");
  // 같은 주소로는 하루 3통까지. 등록되지 않은 주소도 똑같이 세고, 넘어도 응답은 같다 (보내지만 않는다)
  const over = await limited(env, req, "recaddr", RECOVER_DAILY, 1440, `e:${email}`);
  if (!over) {
    const job = recoverMail(env, email, originOf(req, env)).catch((e) => logEvent(env, "warn", "recover", String(e?.message || e).slice(0, 200)));
    if (ctx?.waitUntil) ctx.waitUntil(job); else await job;
  }
  return out(200, RECOVER_SENT);
}

// 메일 보안 프로그램이 링크를 미리 열어도 체험이 시작되지 않도록, 링크(GET)는 버튼만 보여주고 버튼(POST)으로 확정한다
async function confirmPage(id, req, env) {
  const s = isId(id) && (await env.DB.prepare("SELECT id, email, confirmed FROM subs WHERE id=?").bind(id).first());
  if (!s) return html(messagePage(env, "링크가 올바르지 않습니다", "<p>링크가 만료되었거나 잘못되었습니다. <a href='/alerts'>알림을 다시 신청</a>해 주세요.</p>"), 404, PRIVATE);
  if (s.confirmed) return Response.redirect(`${originOf(req, env)}/manage/${id}`, 303);
  // 토큰 주소라서 체험 가능 여부를 그대로 말해도 된다. 체험을 이미 쓴 주소에는 체험 시작을 약속하지 않는다
  const trial = await trialOpen(env, s.email);
  const payLine = `${Number(env.PAY_DAYS || 30)}일 ${price(env).toLocaleString("ko-KR")}원`;
  return html(messagePage(env, "이메일 확인", `<p><b>${esc(s.email)}</b> 주소로 맞춤 입찰공고 알림을 시작합니다.</p>
    <form method="post" action="/confirm/${id}">
      <label for="heard">입찰알리미를 어디서 알게 되셨나요? <span class="hint">선택 사항입니다. 고르지 않아도 그대로 시작됩니다</span></label>
      <select id="heard" name="heard" style="max-width:360px"><option value="">선택 안 함</option><option value="naver">네이버 검색</option><option value="google">구글 검색</option><option value="friend">지인·거래처 소개</option><option value="community">카페·블로그·커뮤니티</option><option value="kakao">카카오톡·문자로 받은 링크</option><option value="ai">AI 검색(챗GPT 등)</option><option value="etc">기타</option></select>
      <p><button class="btn navy" id="confirm">${trial ? `확인하고 ${trialDays(env)}일 무료 체험 시작` : "이메일 확인하기"}</button></p></form>
    ${trial ? `<p class="muted">카드 등록 없이 시작하며, 체험이 끝나도 자동으로 결제되지 않습니다.</p>`
      : `<p class="muted">이 이메일 주소는 무료 체험을 이미 사용했습니다. 확인 뒤 결제하면 알림이 시작됩니다(${payLine}, 자동결제 없음). 이용권은 알림(저장한 조건 묶음) 한 건마다 따로 적용됩니다.</p>`}
    <p class="muted">신청한 적이 없다면 <a href="/unsubscribe/${id}">신청 취소 · 내 정보 삭제</a>를 누르세요.</p>`), 200, PRIVATE);
}

async function confirm(id, req, env) {
  const s = isId(id) && (await env.DB.prepare("SELECT * FROM subs WHERE id=?").bind(id).first());
  if (!s) return html(messagePage(env, "링크가 올바르지 않습니다", "<p><a href='/alerts'>알림을 다시 신청</a>해 주세요.</p>"), 404, PRIVATE);
  const o = originOf(req, env);
  let justNow = false;
  if (!s.confirmed) {
    // 체험은 이메일당 한 번. 수신 중단으로 주소를 지워도 남도록 복원할 수 없는 해시로 기록한다
    let fresh = !(await env.DB.prepare("SELECT 1 FROM subs WHERE email=? AND trial_used=1 LIMIT 1").bind(s.email).first());
    if (fresh) {
      const hash = await hmacHex(env.TRIAL_SALT || env.PAYAPP_LINKVAL || "bid-alert", normEmail(s.email));
      const r = await env.DB.prepare("INSERT OR IGNORE INTO trials (email_hash, used_at) VALUES (?, ?)").bind(hash, new Date().toISOString()).run();
      fresh = r.meta.changes === 1;
    }
    const until = fresh ? new Date(Date.now() + trialDays(env) * 864e5).toISOString() : null;
    // 선택 문항(어디서 알게 되셨나요): 정해진 값만 받는다
    const heardIn = String((await req.formData().catch(() => null))?.get("heard") || "");
    const heard = HEARD.includes(heardIn) ? heardIn : "";
    const r = await env.DB.prepare("UPDATE subs SET confirmed=1, trial_used=?, paid_until=COALESCE(paid_until, ?), heard=?, confirmed_at=? WHERE id=? AND confirmed=0")
      .bind(fresh ? 1 : 0, until, heard, new Date().toISOString(), id).run();
    if (r.meta.changes) {
      justNow = true;
      // 확인은 버튼(POST)으로 실제 반영됐을 때만 센다. 링크를 여는 것(GET)은 세지 않는다
      await track(env, "subscribe_confirmed", { ...attOf(s), prop: fresh ? "trial" : "notrial" });
      const top = (await activeMatches(env, s)).slice(0, 5);
      const payLine = `${Number(env.PAY_DAYS || 30)}일 ${price(env).toLocaleString("ko-KR")}원`;
      const cond = `<p style="font-size:14px">내 조건: <b>${esc(s.keywords.slice(0, 60))}</b>${s.region ? ` · 소재지 ${esc(s.region)}` : ""}</p>`;
      const list = top.length
        ? `<h3 style="margin:18px 0 4px;font-size:15px;color:#16324f">지금 조건에 맞는 진행 중 공고</h3><table style="width:100%;border-collapse:collapse">${top.map((b) => bidRowHtml(b, o)).join("")}</table>`
        : `<p style="font-size:14px">지금은 조건에 맞는 진행 중 공고가 없습니다. 키워드가 너무 좁다면 관리 페이지에서 넓힐 수 있습니다.</p>`;
      const keep = `<p style="font-size:14px"><b>이 메일을 지우지 말고 보관해 주세요.</b> 로그인이 따로 없고, 위 버튼의 주소가 내 계정입니다. 조건 변경, 연장, 수신 중단을 모두 그 페이지에서 합니다. 주소를 다른 사람에게 전달하지 마세요.</p>`;
      const pre = "이 메일의 버튼이 내 계정입니다. 지우지 말고 보관해 주세요.";
      // 답장 받을 주소(MAIL_REPLY_TO)가 설정된 경우에만 답장 안내를 넣는다
      const replyLine = replyTo(env) ? `<p style="font-size:14px">받아 보시다가 불편한 점이나 빠진 공고가 있으면 이 메일에 답장해 주세요.</p>` : "";
      // 체험이 시작된 경우와, 체험을 이미 쓴 주소(결제해야 시작)는 제목과 첫 문단이 다르다
      if (fresh) {
        await sendEmail(env, s.email, "[입찰알리미] 알림 시작 · 내 관리 링크 (보관용)", emailShell(env, `
          <h2 style="margin:0 0 8px;font-size:19px;color:#16324f">알림이 시작되었습니다</h2>
          <p>${Number(s.freq) === 3 ? "조건에 맞는 새 공고가 올라오면 그다음 발송(아침 7시·낮 12시·오후 4시) 때 메일을 보내드립니다. 맞는 공고가 없을 때는 메일이 가지 않습니다." : "조건에 맞는 새 공고가 올라온 날 아침 7시에 메일을 보내드립니다. 맞는 공고가 없는 날은 메일이 가지 않습니다."}</p>
          <p>무료 체험은 <b>${kstNowStr(new Date(until)).slice(0, 10)}</b>까지입니다. 카드 정보를 받지 않았으므로 그 뒤에 자동으로 결제되는 일은 없습니다.</p>
          ${cond}${list}
          ${emailButton(`${o}/manage/${id}`, "내 알림 관리 페이지 열기")}${keep}${replyLine}`, subFooter(o, id), pre));
      } else {
        await sendEmail(env, s.email, "[입찰알리미] 확인 완료 · 결제 후 알림이 시작됩니다", emailShell(env, `
          <h2 style="margin:0 0 8px;font-size:19px;color:#16324f">이메일 확인이 끝났습니다</h2>
          <p>이 이메일 주소는 무료 체험을 이미 사용해서, 결제 후에 알림이 시작됩니다. ${payLine}이며 자동결제는 없습니다.</p>
          ${cond}${list}
          ${emailButton(`${o}/manage/${id}#pay-card`, "결제하고 알림 시작하기")}${keep}`, subFooter(o, id), pre));
      }
    }
  }
  // 방금 확인한 사람에게만 환영 안내를 보여 준다 (이미 확인된 링크를 다시 누른 경우는 평소 화면)
  return Response.redirect(`${o}/manage/${id}${justNow ? "?welcome=1" : ""}`, 303);
}

// [바로 알림] 알림을 눌러 들어온 주소의 since(분 단위 시각) → ms. 최근 7일 안의 값만 받는다. 없거나 틀리면 0
function sinceOf(q) {
  const v = q.get("since") || "", t = /^\d{8}$/.test(v) ? Number(v) * 60e3 : 0;
  return t && t <= Date.now() && t > Date.now() - 7 * 864e5 ? t : 0;
}

async function manage(id, env, paid, welcome = false, req = null) {
  const s = isId(id) && (await env.DB.prepare("SELECT * FROM subs WHERE id=?").bind(id).first());
  if (!s) return html(messagePage(env, "알림을 찾을 수 없습니다", "<p>수신을 중단했거나 주소가 잘못되었습니다. <a href='/alerts'>새로 신청하기</a></p><p>관리 주소를 잃어버렸다면 <a href='/recover'>관리 주소 다시 받기</a>에서 이메일로 다시 받을 수 있습니다.</p>"), 404, PRIVATE);
  const q = req ? new URL(req.url).searchParams : new URLSearchParams();
  const [matched, lastOrder, hasPaid, lics, savedCount, ledgerCount, push] = await Promise.all([
    activeMatches(env, s),
    env.DB.prepare("SELECT status FROM orders WHERE sub_id=? ORDER BY created_at DESC LIMIT 1").bind(id).first(),
    env.DB.prepare("SELECT 1 FROM orders WHERE sub_id=? AND status='paid' LIMIT 1").bind(id).first(),
    topLicenses(env),
    s.confirmed ? features.savedCount(env, id) : 0,
    s.confirmed ? features.ledgerCount(env, id) : 0,
    features.pushInfo(env, s),
  ]);
  // [출시 5] 확인을 마친 구독의 관리 페이지를 열면 이 브라우저에 관리 주소 쿠키를 심는다 (공고 화면의 '서류함에 담기'가 이 쿠키로 구독을 알아본다).
  // 이미 다른 알림에 묶여 있는 브라우저에서는 링크를 여는 것만으로 바꾸지 않는다 (subBinding: 쿠키 바꿔치기 방지)
  const bind = s.confirmed ? await subBinding(req, env, id) : { cookie: "", other: "" };
  return html(managePage(env, s, matched, { price: price(env), payDays: Number(env.PAY_DAYS || 30), paid, welcome, lastOrder: lastOrder?.status || "", hasPaid: !!hasPaid, lics, savedCount, ledgerCount, boundOther: bind.other, pushHtml: features.pushCard(s, push, q, { basis: hasOf(env).basis }), since: sinceOf(q) }), 200,
    bind.cookie ? { ...PRIVATE, "set-cookie": bind.cookie } : PRIVATE);
}

async function updateSub(id, req, env) {
  if (!isId(id)) return json({ error: "잘못된 요청" }, 400);
  const body = await req.json().catch(() => ({}));
  let s = cleanSub(body);
  if (!s.keywords) return json({ error: "키워드를 하나 이상 입력해 주세요." }, 400);
  // [출시 2] 상세 조건(낙찰방법·면허·시군구)은 그 칸이 있는 새 화면이 보낸 요청(detail=1)에서만 바꾼다.
  // 예전 화면(브라우저에 남아 있던 app.js)이 보낸 저장으로 상세 조건이 지워지지 않게 한다
  const detail = Number(body?.detail) === 1;
  // [낮 발송] 받는 횟수도 그 칸이 있는 화면이 보낸 요청(freq 값이 들어 있음)에서만 바꾼다. 없으면 저장된 값을 그대로 둔다
  const freq = body?.freq == null ? null : s.freq;
  const r = detail
    ? await env.DB.prepare("UPDATE subs SET keywords=?,excludes=?,kinds=?,region=?,min_amt=?,max_amt=?,methods=?,lic=?,sigungu=?,lic_complete=?,elig=?,freq=COALESCE(?,freq) WHERE id=?")
      .bind(s.keywords, s.excludes, s.kinds, s.region, s.min_amt, s.max_amt, s.methods, s.lic, s.sigungu, s.lic_complete, s.elig, freq, id).run()
    : await env.DB.prepare("UPDATE subs SET keywords=?,excludes=?,kinds=?,region=?,min_amt=?,max_amt=? WHERE id=?")
      .bind(s.keywords, s.excludes, s.kinds, s.region, s.min_amt, s.max_amt, id).run();
  if (!r.meta.changes) return json({ error: "알림을 찾을 수 없습니다." }, 404);
  // 미리 보기 건수는 저장된 조건 그대로 센다 (상세 조건을 건드리지 않은 저장이면 DB 값으로)
  if (!detail) s = { ...s, methods: (await env.DB.prepare("SELECT methods FROM subs WHERE id=?").bind(id).first())?.methods || "" };
  return json({ ok: true, message: "저장했습니다. 다음 발송부터 적용됩니다.", preview: (await activeMatches(env, s)).length });
}

const PAUSE_DAYS = 30;

async function unsubscribePage(id, env) {
  const s = isId(id) && (await env.DB.prepare("SELECT email, confirmed, paid_until, paused_until FROM subs WHERE id=?").bind(id).first());
  if (!s) return html(messagePage(env, "이미 수신이 중단되었습니다", "<p>이 알림은 삭제된 상태입니다. 언제든 <a href='/alerts'>다시 신청</a>할 수 있습니다.</p>"), 200, PRIVATE);
  const left = s.paid_until ? Math.ceil((new Date(s.paid_until) - Date.now()) / 864e5) : 0;
  // 멈추기는 알림을 받고 있는 사람에게만 보여 준다 (이미 멈춘 상태면 관리 페이지에서 다시 받기)
  const canPause = s.confirmed && left > 0 && !(s.paused_until && Date.parse(s.paused_until) > Date.now());
  return html(messagePage(env, "알림 수신을 중단할까요?", `<p><b>${esc(s.email)}</b>로 보내던 맞춤 공고 알림을 중단합니다.</p>
    <ul><li>저장한 조건과 이메일 주소가 삭제됩니다.</li>${s.confirmed ? `<li>서류함과 투찰 장부도 함께 삭제됩니다. 장부가 필요하면 먼저 <a href="/manage/${id}/ledger">내려받으세요</a>.</li>${hasOf(env).summary ? "<li>AI 공고 요약을 요청한 기록도 지워집니다.</li>" : ""}${features.pushOn(env) ? "<li>바로 알림을 켠 기기의 기록도 지워지고 바로 알림이 멈춥니다.</li>" : ""}` : ""}${left > 0 ? `<li class="warn">남은 이용 기간 ${left}일도 함께 사라지며 되돌릴 수 없습니다.</li>` : ""}<li>메일이 너무 많다면 중단 대신 <a href="/manage/${id}">조건을 좁혀 보세요</a>(제외 키워드·금액·지역).</li></ul>
    ${canPause ? `<form method="post" action="/pause/${id}" style="margin:14px 0 4px"><button class="btn ghost" id="pause">지우지 않고 ${PAUSE_DAYS}일 동안만 멈추기</button></form>
    <p class="muted">조건과 이메일은 그대로 두고 알림 메일(아침·낮)을 ${PAUSE_DAYS}일 쉽니다. 멈춘 동안에도 이용 기간은 그대로 지나가며 늘어나지 않습니다. 관리 페이지에서 언제든 다시 받을 수 있습니다.</p>` : ""}
    <form method="post" action="/unsubscribe/${id}">
      <fieldset class="chk"><legend>그만 받는 이유를 알려주시면 서비스를 고치는 데 씁니다 (선택)</legend>
        ${Object.entries(UNSUB_WHY).map(([k, v]) => `<label class="ck"><input type="radio" name="why" value="${k}"> ${v}</label>`).join("<br>")}
      </fieldset>
      <p><button class="btn danger" id="unsub">수신 중단하고 삭제</button> <a class="btn ghost" href="/manage/${id}">계속 받기</a></p>
    </form>`), 200, PRIVATE);
}

// 알림 메일(아침·낮)을 쉰다. 이용 기간(paid_until)은 건드리지 않으므로 멈춘 만큼 기간이 늘어나지 않는다
async function pauseSub(id, req, env, on) {
  if (isId(id)) {
    const until = on ? new Date(Date.now() + PAUSE_DAYS * 864e5).toISOString() : null;
    await env.DB.prepare(`UPDATE subs SET paused_until=? WHERE id=?${on ? " AND confirmed=1" : ""}`).bind(until, id).run();
  }
  return Response.redirect(`${originOf(req, env)}/manage/${isId(id) ? id : ""}`, 303);
}

async function unsubscribe(id, req, env) {
  const s = isId(id) && (await env.DB.prepare("SELECT email, src, med, camp, land, created_at, paid_until, EXISTS(SELECT 1 FROM orders o WHERE o.sub_id=subs.id AND o.status='paid') AS has_paid FROM subs WHERE id=?").bind(id).first());
  if (s) {
    const why = String((await req.formData().catch(() => null))?.get("why") || "");
    if (Object.hasOwn(UNSUB_WHY, why)) await logEvent(env, "info", "unsub", why);
    // 이탈 집계: 어느 단계에서 그만뒀는지(prop)와 사유 번호(val, UNSUB_WHY 순서 1부터, 고르지 않으면 0). 이메일·토큰은 남기지 않는다
    const live = !!(s.paid_until && Date.parse(s.paid_until) > Date.now());
    await track(env, "unsubscribed", { ...attOf(s), prop: live ? (s.has_paid ? "paid" : "trial") : "expired", val: Object.keys(UNSUB_WHY).indexOf(why) + 1 });
    await env.DB.prepare("DELETE FROM subs WHERE id=?").bind(id).run();
    // [출시 5] 서류함(담아 둔 공고·메모)과 투찰 장부, 바로 알림을 켠 기기도 함께 지운다
    await features.purgeSaved(env, id);
    // 같은 주소의 다른 알림이 없으면 발송 기록의 주소도 지운다
    if (!(await env.DB.prepare("SELECT 1 FROM subs WHERE email=? LIMIT 1").bind(s.email).first()))
      await env.DB.prepare("DELETE FROM outbox WHERE to_email=?").bind(s.email).run();
  }
  // 결제한 적이 있으면 결제 기록(휴대폰 번호 포함)은 남는다는 점을 함께 알린다
  const kept = s?.has_paid ? " 결제 기록(휴대폰 번호 포함)은 전자상거래법에 따라 5년간 보관한 뒤 삭제합니다." : "";
  return html(messagePage(env, "알림 수신을 중단했습니다", `<p>이메일 주소와 알림 조건, 투찰 장부, 서류함에 담아 둔 공고와 메모를 삭제했습니다. ${features.pushOn(env) ? "바로 알림을 켠 기기의 기록도 삭제했습니다. " : ""}무료 체험 중복 방지를 위해 복원할 수 없는 식별값은 1년간 보관합니다.${kept}</p><p>언제든 <a href='/alerts'>다시 신청</a>할 수 있습니다.</p>`), 200,
    subIdFromCookie(req) === id ? { ...PRIVATE, "set-cookie": clearSubCookie() } : PRIVATE);
}

// ---------------------------------------------------------------- 결제 (PayApp)
async function createOrder(req, env, url) {
  const body = await req.json().catch(() => ({}));
  const phone = String(body.phone || "").replace(/\D/g, "");
  if (!/^01\d{8,9}$/.test(phone)) return json({ error: "휴대폰 번호를 확인해 주세요." }, 400);
  const sub = isId(body.sub) && (await env.DB.prepare("SELECT id, src, med, camp, land, created_at FROM subs WHERE id=?").bind(body.sub).first());
  if (!sub) return json({ error: "알림 정보를 찾을 수 없습니다." }, 404);
  const mock = env.PAYAPP_MOCK === "1" && isLocal(url);
  // 사업자 정보를 채우지 않은 상태로 실제 결제를 받지 않는다
  if (!mock && bizInfo(env).placeholder) return json({ error: "결제 준비 중입니다. 잠시 후 다시 시도해 주세요." }, 503);
  const id = randomId(), o = originOf(req, env), amount = price(env), days = Number(env.PAY_DAYS || 30);
  await env.DB.prepare("INSERT INTO orders (id,sub_id,phone,price,days,status,created_at) VALUES (?,?,?,?,?,'pending',?)")
    .bind(id, sub.id, phone, amount, days, new Date().toISOString()).run();
  await track(env, "pay_clicked", attOf(sub));
  if (mock) return json({ orderId: id, payurl: `${o}/__mock/pay?order=${id}` });
  const form = new URLSearchParams({
    cmd: "payrequest", userid: env.PAYAPP_USERID, goodname: `입찰알리미 ${days}일 이용권`, price: String(amount), recvphone: phone,
    memo: `주문 ${id}`, feedbackurl: `${o}/api/payapp/feedback`, returnurl: `${o}/manage/${sub.id}?paid=1`, var1: id, smsuse: "n", checkretry: "y",
  });
  const out = new URLSearchParams(await (await fetch(PAYAPP_API, { method: "POST", body: form })).text());
  if (out.get("state") !== "1" || !out.get("payurl")) return json({ error: out.get("errorMessage") || "결제 요청 실패" }, 502);
  await env.DB.prepare("UPDATE orders SET mul_no=? WHERE id=?").bind(out.get("mul_no"), id).run();
  return json({ orderId: id, payurl: out.get("payurl") });
}

// 결제 확인·취소 안내 메일 (거래 안내). 주문 상태가 실제로 바뀐 통보에서만 부른다
async function payMail(env, o, mulNo, kind) {
  try {
    const s = await env.DB.prepare("SELECT id,email,paid_until FROM subs WHERE id=?").bind(o.sub_id).first();
    const origin = (env.SITE_URL || env.ORIGIN || "").replace(/\/$/, "");
    if (!s || !origin) return;
    const won = `${o.price.toLocaleString("ko-KR")}원`;
    const until = s.paid_until ? kstNowStr(new Date(s.paid_until)).slice(0, 10) : "";
    const live = !!(s.paid_until && Date.parse(s.paid_until) > Date.now());
    const orderNo = `주문번호 ${o.id.slice(0, 12)}${mulNo ? ` (PayApp ${esc(String(mulNo))})` : ""}`;
    const btn = emailButton(`${origin}/manage/${s.id}`, "내 알림 관리 페이지 열기");
    if (kind === "paid") {
      await sendEmail(env, s.email, "[입찰알리미] 결제가 확인되었습니다", emailShell(env, `
        <h2 style="margin:0 0 8px;font-size:19px;color:#16324f">결제가 확인되었습니다</h2>
        <p>${o.days}일 이용권 ${won} 결제가 완료되어, 이용 기간이 <b>${esc(until)}</b>까지로 늘어났습니다. 다음 결제는 자동으로 이루어지지 않습니다.</p>
        <ul style="padding-left:18px;margin:8px 0;font-size:14px"><li>${orderNo}</li><li>결제일 ${kstNowStr().slice(0, 16)}</li><li>결제 후 7일 이내에 요청하시면 남은 기간을 일할 계산해 환불합니다</li></ul>
        ${btn}`, subFooter(origin, s.id)));
    } else {
      await sendEmail(env, s.email, "[입찰알리미] 결제가 취소되었습니다", emailShell(env, `
        <h2 style="margin:0 0 8px;font-size:19px;color:#16324f">결제가 취소되었습니다</h2>
        <p>${o.days}일 이용권 ${won} 결제의 취소(환불)가 처리되어, 해당 이용권의 ${o.days}일이 이용 기간에서 빠졌습니다. ${live ? `이용 기간은 <b>${esc(until)}</b>까지입니다.` : "지금은 이용 기간이 끝난 상태라 알림이 멈춥니다."}</p>
        <ul style="padding-left:18px;margin:8px 0;font-size:14px"><li>${orderNo}</li><li>처리일 ${kstNowStr().slice(0, 16)}</li><li>환불 금액은 결제한 수단으로 돌아가며, 결제대행사·카드사 사정에 따라 영업일 기준 3~7일이 걸릴 수 있습니다</li></ul>
        ${btn}`, subFooter(origin, s.id)));
    }
  } catch (e) { await logEvent(env, "error", "pay", e); }
}

// 상태 변경과 기간 가감은 조건이 붙은 UPDATE 두 개를 한 묶음으로 실행한다.
// 같은 통보가 겹쳐 오거나, 환불 뒤에 결제완료 통보가 늦게 다시 와도 한 번만 반영된다.
// 결제·환불 이벤트: 주문 상태가 이번 통보로 실제 바뀐 경우(조건부 UPDATE 의 changes)에만 한 번 남긴다.
// 구독이 이미 삭제됐어도 주문 수와 맞도록 src 'unknown' 으로 남긴다
async function trackPay(env, o, refunded) {
  try {
    const s = await env.DB.prepare("SELECT src, med, camp, land, created_at, trial_used FROM subs WHERE id=?").bind(o.sub_id).first();
    const f = { ...attOf(s), prop: s ? (s.trial_used ? "trial" : "notrial") : "", val: o.price };
    if (refunded) return await track(env, "payment_refunded", f);
    const prior = await env.DB.prepare("SELECT COUNT(*) AS n FROM orders WHERE sub_id=? AND id<>? AND status IN ('paid','refunded') AND paid_at IS NOT NULL").bind(o.sub_id, o.id).first();
    await track(env, prior?.n ? "renewal_completed" : "payment_completed", f);
  } catch {}
}

async function applyPayState(env, orderId, state, amount, mulNo) {
  const o = isId(orderId) && (await env.DB.prepare("SELECT * FROM orders WHERE id=?").bind(orderId).first());
  if (!o) return text("SUCCESS"); // 모르는 주문: 재시도해도 소용없음
  const nowIso = new Date().toISOString();
  const ISO = "strftime('%Y-%m-%dT%H:%M:%fZ', ";
  if (state === "4") {
    if (o.status !== "pending") return text("SUCCESS");
    if (amount !== o.price) { await logEvent(env, "error", "pay", `결제 금액 불일치: 주문 ${o.id} 통보 ${amount}원 / 주문 ${o.price}원`); return text("SUCCESS"); }
    const [subRes, ordRes] = await env.DB.batch([
      env.DB.prepare(`UPDATE subs SET paid_until = ${ISO}max(julianday(coalesce(paid_until, ?1)), julianday(?1)) + ?2), confirmed=1, paused_until=NULL
        WHERE id=?3 AND EXISTS (SELECT 1 FROM orders WHERE id=?4 AND status='pending')`).bind(nowIso, o.days, o.sub_id, o.id),
      env.DB.prepare("UPDATE orders SET status='paid', paid_at=?, mul_no=COALESCE(?, mul_no) WHERE id=? AND status='pending'").bind(nowIso, mulNo || null, o.id),
    ]);
    if (ordRes.meta.changes) await trackPay(env, o, false);
    if (ordRes.meta.changes && !subRes.meta.changes) {
      // 결제는 됐는데 알림이 이미 삭제된 경우: 운영자가 환불하도록 알린다
      await logEvent(env, "error", "pay", `환불 필요: 결제됐지만 알림이 삭제된 주문 ${o.id}`);
      const admin = bizInfo(env).email;
      if (admin && !bizInfo(env).placeholder) await sendEmail(env, admin, "[입찰알리미] 환불이 필요한 결제가 있습니다", `<p>주문 ${esc(o.id)} (${o.price.toLocaleString("ko-KR")}원): 결제는 완료됐지만 해당 알림이 삭제된 상태입니다. PayApp에서 환불해 주세요.</p>`);
    }
    // 결제 확인 메일(영수증): 이번 통보로 실제 반영된 경우에만 한 번 보낸다. 메일 실패가 PayApp 응답을 막지 않게 한다
    if (ordRes.meta.changes && subRes.meta.changes) await payMail(env, o, mulNo, "paid");
  } else if (state === "9" || state === "64") {
    if (o.status === "paid") {
      const [, ordRes] = await env.DB.batch([
        env.DB.prepare(`UPDATE subs SET paid_until = ${ISO}julianday(paid_until) - ?1)
          WHERE id=?2 AND paid_until IS NOT NULL AND EXISTS (SELECT 1 FROM orders WHERE id=?3 AND status='paid')`).bind(o.days, o.sub_id, o.id),
        env.DB.prepare("UPDATE orders SET status='refunded' WHERE id=? AND status='paid'").bind(o.id),
      ]);
      if (ordRes.meta.changes) { await trackPay(env, o, true); await payMail(env, o, mulNo, "refunded"); }
    } else if (o.status === "pending") {
      await env.DB.prepare("UPDATE orders SET status='canceled' WHERE id=? AND status='pending'").bind(o.id).run();
    }
  } else if (["8", "16", "32"].includes(state)) {
    await env.DB.prepare("UPDATE orders SET status='canceled' WHERE id=? AND status='pending'").bind(o.id).run();
  }
  return text("SUCCESS");
}

async function feedback(req, env) {
  const f = Object.fromEntries((await req.formData()).entries());
  if (!safeEqual(f.userid, env.PAYAPP_USERID) || !safeEqual(f.linkkey, env.PAYAPP_LINKKEY) || !safeEqual(f.linkval, env.PAYAPP_LINKVAL))
    return text("FAIL", 403);
  return applyPayState(env, f.var1, String(f.pay_state), Number(f.price), f.mul_no);
}

// 오래된 데이터 정리 (매일 아침 발송 뒤)
async function cleanup(env, now = new Date()) {
  const ago = (d) => new Date(now.getTime() - d * 864e5);
  // 마감 공고 보관 기간: 설정 retain_days (기본 180일). 매시 정리(src/collect/retention.js)와 같은 값을 쓴다
  const keep = retainDaysOf(await getSetting(env, "retain_days"));
  await env.DB.batch([
    env.DB.prepare("UPDATE bids SET raw=NULL WHERE raw IS NOT NULL AND clse_dt <> '' AND clse_dt < ?").bind(kstNowStr(ago(30))),
    // [출시 5] 서류함에 담긴 공고는 보관 기간이 지나도 남긴다 (마감 후 최대 SAVED_KEEP_DAYS = 365일. src/collect/retention.js 와 같은 기준)
    env.DB.prepare("DELETE FROM bids WHERE clse_dt <> '' AND clse_dt < ?1 AND (clse_dt < ?2 OR no NOT IN (SELECT bid_no FROM saved_bids))").bind(kstNowStr(ago(keep)), kstNowStr(ago(SAVED_KEEP_DAYS))),
    // 구독이 지워진 서류함·투찰 장부 행 (확인 전 신청 삭제 등으로 남은 것)
    env.DB.prepare("DELETE FROM saved_bids WHERE sub_id NOT IN (SELECT id FROM subs)"),
    env.DB.prepare("DELETE FROM ledger WHERE sub_id NOT IN (SELECT id FROM subs)"),
    env.DB.prepare("DELETE FROM summary_reqs WHERE sub_id NOT IN (SELECT id FROM subs)"),
    // [바로 알림] 구독이 지워진 기기와, 계속 실패해 멈춘 지 오래된 기기
    env.DB.prepare("DELETE FROM push_subs WHERE sub_id NOT IN (SELECT id FROM subs) OR (fails >= ?1 AND COALESCE(last_ok, created_at) < ?2)").bind(features.PUSH_FAIL_MAX, ago(features.PUSH_DEAD_DAYS).toISOString()),
    env.DB.prepare("DELETE FROM outbox WHERE created_at < ?").bind(ago(30).toISOString()),
    env.DB.prepare("DELETE FROM subs WHERE confirmed=0 AND created_at < ?").bind(ago(7).toISOString()),
    env.DB.prepare("UPDATE orders SET phone='' WHERE status IN ('pending','canceled') AND phone <> '' AND created_at < ?").bind(ago(30).toISOString()),
    env.DB.prepare("DELETE FROM trials WHERE used_at < ?").bind(ago(365).toISOString()),
    // 결제 기록 보관 기간(5년)이 지난 주문은 지운다
    env.DB.prepare("DELETE FROM orders WHERE created_at < ?").bind(ago(5 * 365 + 2).toISOString()),
    env.DB.prepare("DELETE FROM logs WHERE at < ?").bind(ago(30).toISOString()),
    env.DB.prepare("DELETE FROM searches WHERE day < ?").bind(kstNowStr(ago(60)).slice(0, 10)),
    env.DB.prepare("DELETE FROM daily WHERE day < ?").bind(kstNowStr(ago(400)).slice(0, 10)),
    env.DB.prepare("DELETE FROM rl WHERE exp < ?").bind(now.toISOString()),
    env.DB.prepare("DELETE FROM events WHERE day < ?").bind(kstNowStr(ago(90)).slice(0, 10)),
    env.DB.prepare("DELETE FROM crawls WHERE day < ?").bind(kstNowStr(ago(90)).slice(0, 10)),
  ]);
}

// ---------------------------------------------------------------- 라우터
// [WS0] 처리기 사슬: 앞에서부터 차례로 부르고, Response 를 돌려준 첫 처리기의 응답을 쓴다. 모두 null 이면 기존 경로(legacy)로 간다.
// 규약: handle(req, env, c) → Response | null,  c = { url, p, m, head, ctx }
const HANDLERS = [mock.handle, mockKakao.handle, mockGoogle.handle, agentApi.handle, auth.handle, adminLogin.handle, admin.handle, features.handle].filter((f) => typeof f === "function");
const deny = (env, p, status, msg) => p.startsWith("/api/") || p.startsWith("/admin/api/")
  ? json({ error: msg }, status)
  : html(messagePage(env, "요청을 처리할 수 없습니다", `<p>${esc(msg)} <a href="/">처음으로</a></p>`), status);

async function route(req, env, url, m, head = false, ctx = null) {
  const p = url.pathname;
  if (m !== "GET") {
    // 다른 사이트에서 보낸 요청으로 신청·수정·결제가 실행되지 않게 한다 (PayApp 통보와 PC 에이전트는 서버 간 요청이라 제외)
    if (p !== "/api/payapp/feedback" && !p.startsWith("/api/agent/")) {
      const o = req.headers.get("origin");
      // 주소 자체가 비밀 토큰인 확인·수신중단 폼은 출처를 숨기는 브라우저(Origin: null)도 허용한다
      const tokenForm = ["/confirm/", "/unsubscribe/", "/pause/", "/resume/"].some((x) => p.startsWith(x)) && o === "null";
      if (o && !tokenForm && o !== url.origin && o !== (env.SITE_URL || "").replace(/\/$/, ""))
        return p.startsWith("/api/") ? json({ error: "잘못된 요청" }, 403) : html(messagePage(env, "요청을 처리할 수 없습니다", '<p>페이지를 새로고침한 뒤 다시 시도해 주세요. <a href="/">처음으로</a></p>'), 403);
    }
    if (m === "POST" && LIMITS[p]) {
      if (Number(req.headers.get("content-length") || 0) > BODY_MAX) return json({ error: "요청이 너무 큽니다." }, 413);
      const [name, max, min] = LIMITS[p];
      if (await limited(env, req, name, max, min)) return json({ error: "요청이 너무 많습니다. 10분 뒤 다시 시도해 주세요." }, 429);
    }
    // 모든 본문은 경로별 한도(bodyCap)까지만 읽는다 (Content-Length 를 보내지 않는 요청 포함). 읽은 본문으로 요청을 다시 만들어 넘긴다.
    // stream 경로(파일 올리기)는 미리 읽지 않는다: 처리기가 content-length 를 확인하고 직접 흘려 보낸다
    const cap = bodyCap(p, m);
    let buf = null;
    if (!cap.stream) {
      buf = await readCapped(req, cap.max);
      if (!buf) return p.startsWith("/api/") ? json({ error: "요청이 너무 큽니다." }, 413) : html(messagePage(env, "요청을 처리할 수 없습니다", '<p>요청이 너무 큽니다. <a href="/">처음으로</a></p>'), 413);
      req = new Request(req.url, { method: m, headers: req.headers, body: buf });
    }
    // 로그인 상태의 상태 변경 요청은 CSRF 토큰(x-csrf 헤더 또는 _csrf 칸)이 꼭 있어야 한다. Origin 이 없어도 마찬가지
    if (!csrfOk(req, env, p, buf)) return deny(env, p, 403, "페이지를 새로고침한 뒤 다시 시도해 주세요.");
  }
  const c = { url, p, m, head, ctx };
  for (const h of HANDLERS) {
    const r = await h(req, env, c);
    if (r) return r;
  }
  return legacy(req, env, url, m, head, ctx);
}

// 기존 경로 (공고 검색·상세, 이메일 알림, 결제)
async function legacy(req, env, url, m, head, ctx = null) {
  const p = url.pathname;
  if (m === "GET") {
    // HEAD 요청(링크 검사·미리보기)은 검색어 집계에 넣지 않는다
    const human = !head && !botName(req.headers.get("user-agent") || "");
    if (p === "/") return await listing(url, env, null, human);
    if (p === "/app.js") return text(APP_JS, 200, "text/javascript", { "cache-control": "public, max-age=3600" });
    const preset = presetOf(p);
    if (preset) { const r = await listing(url, env, preset, human); if (r) return r; }
    if (p.startsWith("/bid/")) { let id = ""; try { id = decodeURIComponent(p.slice(5)); } catch {} return await bidDetail(id, env, req); }
    if (p === "/alerts") {
      const sp = url.searchParams, now = kstNowStr();
      const pre = { keywords: (sp.get("q") || "").trim().slice(0, 50),
        region: REGIONS.includes(sp.get("region")) ? sp.get("region") : "",
        kinds: KIND_LIST.includes(sp.get("kind")) ? sp.get("kind") : "",
        methods: AWARD_KEYS.includes(sp.get("method")) ? sp.get("method") : "" };
      // 키워드를 달고 들어온 경우(/alerts?q=청소): 제목·예시 메일·건수를 그 키워드(쉼표 앞 첫 항목)에 맞춘다. 해당 공고가 없으면 평소 화면
      const kw = pre.keywords.split(",")[0].trim();
      let sample = [], kwCount = 0;
      if (kw) {
        // 예시 3건과 총 건수를 한 번 훑으면서 같이 구한다. 메일과 같게 지원사업은 뺀다
        // 세어 둔 키워드(고정 주소 /k 와 같은 것)이고 공고가 넉넉하면 최신 공고부터 걷다가 3건에서 멈춘다
        const k = kwWhere(kw), w = [ACTIVE, BIDS_ONLY, ...k.where].join(" AND "), key = countKey({ q: kw });
        const known = key ? totalOf(parse((await env.DB.prepare("SELECT v FROM meta WHERE k='counts'").first())?.v), key) || 0 : 0, walk = known >= PER_PAGE;
        ({ results: sample } = await env.DB.prepare(`SELECT ${LIST_COLS}${walk ? "" : ", COUNT(*) OVER () AS _n"} FROM bids${walk ? " INDEXED BY idx_bids_ntce" : ""} WHERE ${w} ORDER BY ntce_dt DESC LIMIT 3`).bind(now, ...k.args).all());
        kwCount = walk && sample.length ? known : sample[0]?._n || 0;
      }
      if (!sample.length) { kwCount = 0; ({ results: sample } = await env.DB.prepare(`SELECT ${LIST_COLS} FROM bids INDEXED BY idx_bids_ntce WHERE ${ACTIVE} AND ${BIDS_ONLY} ORDER BY ntce_dt DESC LIMIT 3`).bind(now).all()); }
      return html(alertsPage(env, pre, { price: price(env), payDays: Number(env.PAY_DAYS || 30), trialDays: trialDays(env), sample, kw, kwCount, lics: await topLicenses(env) }));
    }
    if (p === "/terms") return html(termsPage(env, price(env)));
    if (p === "/recover") return html(recoverPage(env), 200, PRIVATE);
    if (p.startsWith("/confirm/")) return await confirmPage(p.slice(9), req, env);
    if (p.startsWith("/manage/")) return await manage(p.slice(8), env, url.searchParams.get("paid") === "1", url.searchParams.get("welcome") === "1", req);
    if (p.startsWith("/unsubscribe/")) return await unsubscribePage(p.slice(13), env);
    if (p === "/c") return await categoryHub(env);
    if (p === "/sitemap.xml") return await sitemapIndex(req, env);
    if (p === "/sitemap-pages.xml") return await sitemapPages(req, env);
    const sm = /^\/sitemap-bids-([1-9]\d?)\.xml$/.exec(p);
    if (sm) { const r = await sitemapBids(req, env, Number(sm[1])); if (r) return r; }
    if (p === "/og.png") return new Response(ogPng(), { headers: { "content-type": "image/png", "cache-control": "public, max-age=604800", ...SEC } });
    if (p === "/favicon.svg") return text(FAVICON_SVG, 200, "image/svg+xml", { "cache-control": "public, max-age=604800" });
    // IndexNow 소유 확인 파일: 키가 설정되어 있을 때만 /<키>.txt 로 키를 그대로 돌려준다
    if (isIndexNowKey(env.INDEXNOW_KEY) && p === `/${env.INDEXNOW_KEY}.txt`) return text(env.INDEXNOW_KEY);
    if (p === "/robots.txt") return text(`User-agent: *\nAllow: /\nDisallow: /manage/\nDisallow: /manage$\nDisallow: /manage?\nDisallow: /save/\nDisallow: /saved\nDisallow: /cal/\nDisallow: /confirm/\nDisallow: /unsubscribe/\nDisallow: /ledger\nDisallow: /summary\nDisallow: /pause/\nDisallow: /resume/\nDisallow: /api/\nDisallow: /__mock/\nDisallow: /alerts?\nSitemap: ${originOf(req, env)}/sitemap.xml\n`);
    if (p === "/ads.txt" && env.ADSENSE_CLIENT) return text(`google.com, ${env.ADSENSE_CLIENT.replace("ca-", "")}, DIRECT, f08c47fec0942fa0\n`);
  }
  if (m === "POST") {
    if (p.startsWith("/confirm/")) return await confirm(p.slice(9), req, env);
    if (p.startsWith("/unsubscribe/")) return await unsubscribe(p.slice(13), req, env);
    if (p.startsWith("/pause/")) return await pauseSub(p.slice(7), req, env, true);
    if (p.startsWith("/resume/")) return await pauseSub(p.slice(8), req, env, false);
    if (p === "/api/subscribe") return await subscribe(req, env, url);
    if (p === "/api/recover") return await recover(req, env, ctx);
    // 신청 폼에 처음 손을 댄 순간 한 번 (브라우저의 sendBeacon). 사람 요청만, 방문자당 하루 한 번만 남는다
    if (p === "/api/e") {
      const b = await req.json().catch(() => ({}));
      if (b?.n === "form_started" && !botName(req.headers.get("user-agent") || "")) await track(env, "form_started", { vid: await vidOf(env, req) });
      return new Response(null, { status: 204 });
    }
    if (p.startsWith("/api/sub/")) return await updateSub(p.slice(9), req, env);
    if (p === "/api/order") return await createOrder(req, env, url);
    if (p === "/api/payapp/feedback") return await feedback(req, env);
  }
  // 테스트 결제창: 내 PC에서 테스트 모드로 실행할 때만 열린다
  if (env.PAYAPP_MOCK === "1" && isLocal(url)) {
    if (p === "/__mock/pay" && m === "GET") {
      const id = url.searchParams.get("order");
      if (!isId(id)) return text("bad order", 400);
      return html(messagePage(env, "테스트 결제창", `<p class="muted">테스트 모드입니다. 실제 결제는 일어나지 않습니다.</p><form method="post" action="/__mock/complete"><input type="hidden" name="order" value="${id}"><button class="btn" id="pay">결제 완료 처리</button></form>`));
    }
    if (p === "/__mock/complete" && m === "POST") {
      const id = String((await req.formData()).get("order"));
      const o = isId(id) && (await env.DB.prepare("SELECT sub_id, price FROM orders WHERE id=?").bind(id).first());
      if (o) await applyPayState(env, id, "4", o.price, "MOCK");
      return Response.redirect(`${url.origin}/manage/${o?.sub_id || ""}?paid=1`, 303);
    }
  }
  return html(messagePage(env, "페이지를 찾을 수 없습니다", '<p>주소가 바뀌었거나 삭제된 페이지입니다. <a href="/">공고 검색으로</a></p>'), 404);
}

// [WS0] 로그인 사용자: 세션 모듈(WS2)이 돌려준 값에 관리자 여부를 요청마다 다시 계산해 붙인다. 오류가 나면 손님으로 처리한다
async function currentUser(req, env) {
  try {
    const u = await session.current(req, env);
    return u ? { ...u, isAdmin: isAdmin(env, u) } : null;
  } catch (e) {
    await logEvent(env, "warn", "session", redact(e?.message || e));
    return null;
  }
}

// 테스트 모드가 운영에 섞이면 모든 요청·크론을 멈춘다. 같은 실행 단위에서는 한 번만 기록한다
let unsafeLogged = false;
async function unsafe(env) {
  const why = assertSafeEnv(env);
  if (why && !unsafeLogged) { unsafeLogged = true; await logEvent(env, "error", "config", why).catch(() => {}); }
  return why;
}

export default {
  async fetch(req, rawEnv, ctx) {
    const url = new URL(req.url);
    if (await unsafe(rawEnv)) return text("서버 설정 오류입니다. 운영자에게 알려 주세요.", 500, "text/plain", { "cache-control": "no-store" });
    // 대표 도메인(CANONICAL_HOST)이 정해져 있으면 다른 주소(workers.dev 등)로 온 GET/HEAD 를 그쪽으로 301. 비어 있으면 아무 일도 하지 않는다
    const moved = canonicalTarget(url, req.method, rawEnv.CANONICAL_HOST);
    if (moved) return Response.redirect(moved, 301);
    // 페이지 안의 대표 주소(canonical)·공유 주소를 만들 때 쓰는 사이트 주소
    const env = { ...rawEnv, ORIGIN: originOf(req, rawEnv) };
    // 관리 페이지(/admin/keys, /admin/billing)에서 넣은 키·설정값을 덮어쓴다 (없으면 Cloudflare 값 그대로)
    await applyRuntime(env);
    // [WS4] 내 PC 시험에서만: 요청 하나가 읽은 행 수를 x-rows-read 헤더로 (DEBUG_ROWS_READ=1)
    const rowsMeter = rawEnv.DEBUG_ROWS_READ === "1" && siteIsLocal(rawEnv) ? meterEnv(env) : null;
    const head = req.method === "HEAD";
    // 방문 집계: 응답을 기다리게 하지 않는다. 요청 한 번에 DB 쓰기 한 번 (봇은 종류별 횟수만). 보관된 화면으로 답해도 똑같이 센다
    const visit = (res) => {
      const isHtml = (res.headers.get("content-type") || "").startsWith("text/html");
      if (req.method !== "GET" || res.status !== 200 || !(isHtml || url.pathname === "/robots.txt" || url.pathname.startsWith("/sitemap"))) return;
      const t = trackVisit(env, req, url);
      if (ctx?.waitUntil) ctx.waitUntil(t);
    };
    try {
      // 쿠키 없는 방문의 공개 화면은 5분 동안 보관한 것을 다시 쓴다 (edge-cache.js 의 규칙). 화면은 정리된 주소(keep)로 만든다
      const keep = cacheUrl(req, url, env);
      const kept = keep && await readEdge(keep);
      if (kept) {
        const q = url.pathname === "/" && !keep.searchParams.get("page") ? keep.searchParams.get("q") : "";
        if (q && !botName(req.headers.get("user-agent") || "")) await logSearch(env, q, kept.hits);
        visit(kept.res);
        return kept.res;
      }
      env.USER = await currentUser(req, env);
      // [출시 정비] 자료가 있는 화면으로만 링크를 건다 (meta 'has', 60초 캐시). 화면을 만드는 GET 에서만 읽는다
      if (needsHas(req.method, url.pathname)) env.HAS = await loadHas(env);
      // 로그인한 사람에게는 광고를 싣지 않는다 (페이지 안의 광고 칸도 ADSENSE_CLIENT 를 보므로 여기서 끈다)
      if (env.USER) { env.__ADSENSE_CLIENT = env.ADSENSE_CLIENT || ""; env.ADSENSE_CLIENT = ""; }
      const res = await route(req, env, keep || url, head ? "GET" : req.method, head, ctx);
      const isHtml = (res.headers.get("content-type") || "").startsWith("text/html");
      // 로그인한 사람의 페이지는 캐시하지 않는다
      if (env.USER && isHtml) for (const [k, v] of Object.entries(PRIVATE)) res.headers.set(k, v);
      if (isHtml) {
        res.headers.set("content-security-policy", cspFor(env, res));
        // 로그인·관리 페이지(캐시 금지)에는 Cloudflare 가 웹 분석 스크립트를 끼워 넣지 않게 한다 (그 페이지 CSP 는 'self' 만 허락).
        // 공개 페이지에는 붙이지 않는다: no-transform 은 Cloudflare 의 Brotli/Gzip 압축까지 끈다 (공개 페이지 약 4.8배 커짐)
        const cc = res.headers.get("cache-control") || "";
        if (isPrivate(res) && !/no-transform/.test(cc)) res.headers.set("cache-control", `${cc}, no-transform`);
        // 공개 페이지도 로그인 여부(쿠키)에 따라 내용이 달라질 수 있다: 로그아웃 때 받은 사본을 로그인 뒤에 다시 쓰지 않게
        else if (!isPrivate(res)) res.headers.append("vary", "Cookie");
      }
      if (rowsMeter) { try { res.headers.set("x-rows-read", String(rowsMeter.total())); } catch {} }
      visit(res);
      if (keep && res.status === 200 && ctx?.waitUntil) ctx.waitUntil(writeEdge(keep, res.clone(), env, env.LIST_TOTAL));
      return head ? new Response(null, { status: res.status, headers: res.headers }) : res;
    } catch (e) {
      // 주소나 오류 내용에 들어 있는 관리 토큰이 로그·운영 메일에 남지 않게 가린다
      await logEvent(env, "error", "http", `${req.method} ${redact(url.pathname)}: ${redact(e?.stack || e)}`);
      if (url.pathname.startsWith("/api/")) return json({ error: "서버 오류가 발생했습니다. 잠시 후 다시 시도해 주세요." }, 500);
      const res = html(messagePage(env, "일시적인 오류가 발생했습니다", '<p>잠시 후 다시 시도해 주세요. <a href="/">공고 검색으로</a></p>'), 500);
      res.headers.set("content-security-policy", cspFor(env, res));
      return res;
    }
  },

  // 매시 7분: 공고 수집(+ WS1 수집기) / 매일 22:00~22:55 UTC(= 07:00~07:55 KST) 5분마다: 수집 → 아침 메일 → 운영 보고 → 정리를 나눠서 (MORNING_CRON, src/morning.js)
  // 매일 03:00·07:00 UTC(= 12:00·16:00 KST): 낮 발송만 (DAY_CRON) / 매시 25분: 기초금액·A값 (HOURLY2_CRON)
  // 무료 요금제에서도 돌아가도록 크론은 가볍게 둔다. 무거운 일(과거 자료 쌓기, 첨부, AI)은 PC 에이전트가 맡는다
  async scheduled(event, rawEnv, ctx) {
    if (await unsafe(rawEnv)) return;
    const env = await applyRuntime({ ...rawEnv });
    const origin = (env.SITE_URL || "").replace(/\/$/, "");
    const safe = (area, p) => Promise.resolve(p).catch((e) => logEvent(env, "error", area, e));
    const run = (fn) => { try { return fn(); } catch (e) { return Promise.reject(e); } };
    // [낮 발송] 03:00·07:00 UTC(= 한국 12:00·16:00): '하루 3번'을 고른 구독에게 새 공고·정정·취소만 보낸다.
    // 이 실행은 메일만 보낸다: 수집·통계·보고·정리는 하지 않는다 (호출 몫을 메일에 다 쓴다. 수집은 매시 7분 크론의 일)
    if (event.cron === DAY_CRON) return ctx.waitUntil((async () => {
      if (origin || env.EMAIL_MOCK === "1") await safe("digest-day", sendDigests(env, origin, new Date(), { slot: "day" }));
      else await logEvent(env, "error", "config", "SITE_URL 이 비어 있어 낮 메일을 보내지 않았습니다. wrangler.toml 의 SITE_URL 을 채우고 다시 배포하세요.");
    })());
    // [기초금액] 매시 25분: 기초금액·예비가격 범위·공사 A값만 받아 있는 공고 행에 채운다 (src/hourly2.js). 공고 수집·메일은 하지 않는다
    // [바로 알림] 이어서 휴대폰·PC 바로 알림을 켠 구독에게 지난번 뒤의 소식을 보낸다 (src/push-send.js. 밤 9시~아침 7시에는 쉰다)
    if (event.cron === HOURLY2_CRON) return ctx.waitUntil(safe("basis", run(() => hourly2(env, { now: new Date(event.scheduledTime || Date.now()) }))));
    if (event.cron !== MORNING_CRON && event.cron !== MORNING_AGAIN) return ctx.waitUntil((async () => {
      // WS1 이 수집을 넘겨받으면(OWNS_SYNC) 예전 sync 는 건너뛴다
      if (!collect.OWNS_SYNC) {
        await safe("sync", syncAndPing(env, origin));
        await safe("stats", refreshCounts(env));
        await safe("has", refreshHas(env));
      }
      await safe("collect", run(() => collect.hourly(env, { origin, now: new Date(event.scheduledTime || Date.now()), cron: event.cron })));
    })());
    ctx.waitUntil(safe("morning", morning(env, {
      origin, again: event.cron === MORNING_AGAIN, minute: event.cron === MORNING_AGAIN ? 0 : new Date(event.scheduledTime || Date.now()).getUTCMinutes(),
      // D1 호출 수를 아끼기 위해 여기서는 refreshHas 를 부르지 않는다: 매시 7분 크론이 같은 값을 새로 적는다.
      sync: async () => { await safe("sync", syncAndPing(env, origin)); await safe("stats", refreshCounts(env, new Date(), { cats: false })); },
      clean: () => cleanup(env), top: () => refreshTopLicenses(env),
    })));
  },
};
