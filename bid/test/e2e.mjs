// 로컬 E2E (wrangler dev --test-scheduled, .dev.vars 의 MOCK=1 상태에서 실행). 브라우저 없이 HTTP 요청만으로 검사한다.
//   BASE     서버 주소 (기본 http://127.0.0.1:8788)
//   PERSIST  wrangler dev 를 --persist-to 로 띄웠다면 같은 경로
import { execSync } from "node:child_process";
import { canonicalTarget, indexNowPayload, redact, replyTo, ipKey } from "../src/util.js";
import { matches } from "../src/alerts.js";
import { uaClass, sourceOf } from "../src/track.js";
const BASE = process.env.BASE || "http://127.0.0.1:8788";
const PERSIST = process.env.PERSIST ? ` --persist-to "${process.env.PERSIST}"` : "";
let passed = 0;
const ok = (c, m) => { if (!c) { console.error("FAIL:", m); if (!process.env.KEEP) process.exit(1); process.exitCode = 1; return; } passed++; console.log("ok -", m); };
// wrangler CLI 가 로컬 DB 에 붙다가 가끔 실패하거나 멈춘다(실행 전 단계의 "fetch failed" 등). 그때는 잠깐 쉬고 두 번까지 다시 시도한다
const sqlOnce = (q) => JSON.parse(execSync(`node node_modules/wrangler/bin/wrangler.js d1 execute bid-alert --local --json${PERSIST} --command "${q.replace(/"/g, '\\"')}"`, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 90000 }))[0].results;
const sql = (q) => { for (let i = 0; ; i++) { try { return sqlOnce(q); } catch (e) { if (i >= 2) throw e; console.log("retry sql:", String(e.stdout || e.message).replace(/\s+/g, " ").slice(0, 80)); execSync("node -e \"setTimeout(()=>{},3000)\""); } } };
// 방문 집계는 봇(기본 node UA 포함)을 사람과 따로 세므로, 검사 요청은 브라우저 UA 로 보낸다
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) e2e";
const get = (p, init = {}) => fetch(BASE + p, { redirect: "manual", ...init, headers: { "user-agent": UA, ...(init.headers || {}) } });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const evN = (name, extra = "") => sql(`SELECT COUNT(*) AS n FROM events WHERE name='${name}'${extra}`)[0].n;
const page = async (p) => (await get(p)).text();
const post = (p, body, headers = {}) => get(p, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
const form = (p, o = {}) => get(p, { method: "POST", body: new URLSearchParams(o) });
const cron1 = async (c) => { await fetch(`${BASE}/__scheduled?cron=${encodeURIComponent(c)}`); await new Promise((r) => setTimeout(r, 1500)); };
// 아침 일은 실행 하나의 몫이 차면 5분 뒤 실행이 이어받는다 (src/morning.js). 손으로 부르는 식 뒤에 배포된 식을 한 번 더 부른다 (다 끝났으면 아무 일도 하지 않는다)
const cron = async (c) => { await cron1(c); if (c === "0 22 * * *") await cron1("*/5 22 * * *"); };
const fb = (o) => form("/api/payapp/feedback", o);
const bids = (html) => (html.match(/class="bid"/g) || []).length;
const days = (iso) => Math.round((new Date(iso) - Date.now()) / 864e5);
const paidUntil = (id) => sql(`SELECT paid_until FROM subs WHERE id='${id}'`)[0].paid_until;
const E = encodeURIComponent;
// 페이지의 구조화 데이터(JSON-LD)를 모두 파싱한다 (파싱이 안 되면 여기서 실패)
const ld = (html) => [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
const kstStr = (d) => new Date(Date.now() + 9 * 3600e3 + d * 864e5).toISOString().slice(0, 19).replace("T", " ");

sql("DELETE FROM bids; DELETE FROM subs; DELETE FROM orders; DELETE FROM outbox; DELETE FROM meta; DELETE FROM trials; DELETE FROM logs; DELETE FROM searches; DELETE FROM daily; DELETE FROM rl; DELETE FROM events; DELETE FROM crawls;");

// 실행되는 인라인 스크립트(ld+json 데이터 블록 제외)와 인라인 이벤트 속성이 없어야 CSP script-src 'self' 에서 동작한다
const inlineJs = (t) => [...t.matchAll(/<script\b([^>]*)>/g)].filter((m) => !/type="application\/ld\+json"/.test(m[1]) && !/\bsrc="\/(app|calc)\.js"/.test(m[1])).length + (t.match(/<[^>]+\son[a-z]+\s*=/g) || []).length;
const strictCsp = (res) => { const c = res.headers.get("content-security-policy") || ""; return c.includes("default-src 'none'") && c.includes("script-src 'self'") && !c.includes("script-src 'self' 'unsafe-inline'") && c.includes("form-action 'self'") && c.includes("frame-ancestors 'none'"); };

// 화면 스크립트는 /app.js 하나
const appRes = await get("/app.js"), appJs = await appRes.text();
ok(appRes.status === 200 && appRes.headers.get("content-type").startsWith("text/javascript") && appRes.headers.get("cache-control").includes("max-age") && !appRes.headers.get("content-security-policy"), "/app.js served as same-origin javascript");

// 0) 첫 수집 전: '0건' 통계 대신 준비 중 안내
let h0 = await page("/");
ok(h0.includes("공고 수집을 준비하고 있습니다") && !h0.includes("오늘 새 공고") && bids(h0) === 0 && !h0.includes('class="bid-head"'), "before first sync: preparing notice instead of zero stats");

// 1) 매시 수집
await cron("7 * * * *");
const n = sql("SELECT COUNT(*) AS n FROM bids")[0].n;
ok(n === 8, `hourly sync stored ${n} bids`);
const st0 = JSON.parse(sql("SELECT v FROM meta WHERE k='stats'")[0].v);
ok(st0.active === 8 && st0.today >= 0 && st0.closing >= 0, "list stats (active / today / closing) are computed once after the hourly sync");
const cctv = sql("SELECT * FROM bids WHERE name LIKE '%CCTV%'")[0];
ok(cctv.regions === "부산광역시" && cctv.kind === "물품", "region limit attached to bid");
ok(sql("SELECT licenses FROM bids WHERE name LIKE '%청소%'")[0].licenses === "건물위생관리업", "license limit attached");

// 2) 무료 검색·상세·색인용 페이지
let h = await page("/");
ok(bids(h) === 8, "home lists active bids");
ok(h.includes('rel="canonical"') && h.includes("application/ld+json"), "home has canonical + structured data");
const wellFormed = (t) => !t.includes("undefined") && !t.includes("NaN") && !t.includes("[object") && t.trimEnd().endsWith("</html>");
ok(wellFormed(h) && !h.includes("linear-gradient") && !h.includes("wrangler.toml") && h.includes('translate="no"'), "home: flat colors, no operator-only text, no template leaks");
ok((h.match(/class="bid-head"/g) || []).length === 1 && (h.match(/class="bid-amt"/g) || []).length === 8 && (h.match(/class="bid-due"/g) || []).length === 8, "bid list has one header row and fixed amount / due columns");
ok(h.includes('class="statline"') && h.includes("오늘 새 공고") && h.includes("48시간 안에 마감"), "home stat line shows counts after sync");
{
  // 조건 없는 목록의 총 건수·통계는 저장된 값(meta.stats)을 읽는다. 조건이 있는 목록은 그대로 직접 센다
  ok(h.includes("8건 중 1–8"), "home total comes out the same as before (8)");
  sql("UPDATE meta SET v=json_object('active',4321,'today',7,'closing',3) WHERE k='stats'");
  const h2 = await page("/");
  ok(h2.includes("4,321건 중") && !h.includes("4,321") && bids(h2) === 8 && !(await page("/kind/" + E("공사"))).includes("4,321") && !(await page("/?q=" + E("청소"))).includes("4,321"), "plain home reads the stored total (no per-request COUNT); filtered lists still count for themselves");
  sql(`UPDATE meta SET v=json_object('active',${st0.active},'today',${st0.today},'closing',${st0.closing}) WHERE k='stats'`);
  ok((await page("/")).includes("8건 중 1–8"), "home total back to the real stored stats");
  // 만료된 요청 제한 행은 아침 정리 작업에서 지워진다 (끝에서 확인)
  sql("INSERT INTO rl (k,n,exp) VALUES ('old:x:1',1,'2020-01-01T00:00:00.000Z')");
  ok(sql("SELECT COUNT(*) AS n FROM logs WHERE area='perf'")[0].n === 0, "index-hinted list query logs no rows_read warning on a small table");
}
ok(!h.includes('name="sort"') && h.includes('<b aria-current="true">최신순</b>') && h.includes('href="/?sort=clse" rel="nofollow">마감 임박순'), "sort moved out of the search form into list header links");
h = await page("/?q=" + E("청소") + "&sort=amt");
ok(h.includes('<input type="hidden" name="sort" value="amt">') && h.includes('<b aria-current="true">금액 큰순</b>') && h.includes(`href="/?q=${E("청소")}" rel="nofollow">최신순`) && bids(h) === 1, "current sort kept on search, sort links keep the query");
ok((await page("/kind/" + E("공사"))).includes(`href="/kind/${E("공사")}?sort=amt" rel="nofollow"`), "sort links stay on landing page address");
ok(bids(await page("/?q=" + E("청소"))) === 1, "keyword search");
ok(bids(await page("/?region=" + E("부산"))) === 4, "region filter keeps unrestricted + 부산");
ok(bids(await page("/?region=" + E("충남"))) === 4, "short region name matches 충청남도");
ok(bids(await page("/kind/" + E("공사"))) === 2 && bids(await page("/region/" + E("부산"))) === 4, "kind / region landing pages");
ok(bids(await page("/k/" + E("청소"))) === 1 && (await get("/k/" + E("없는키워드"))).status === 404, "keyword landing page (whitelist only)");
ok(bids(await page("/c/" + E("도장공사"))) === 1 && (await get("/c/" + E("없는분류"))).status === 404, "category landing page");
ok((await page("/?kind=" + E("용역") + "&sort=amt")).includes('content="noindex'), "filter combinations are not indexed");
// 2-1) 색인 구조: 내부 검색 결과는 색인 제외, 고정 주소의 현황·제목·현재 위치, 분류 허브, 구조화 데이터, 파비콘
h = await page("/?q=" + E("청소"));
ok(h.includes('content="noindex') && !h.includes('rel="canonical"'), "internal search results are not indexed");
h = await page("/kind/" + E("공사"));
ok(h.includes("공사 공고 현황") && h.includes("나라장터에서 진행 중인 공사 입찰공고는 2건입니다") && h.includes("추정가격 1억 원 미만이 0건, 1억~10억 원이 1건, 10억 원 이상이 1건입니다") && h.includes("<title>공사 입찰공고 - 나라장터 진행 중 공사 공고 | 입찰알리미</title>") && h.includes(`<a href="/c/${E("도장공사")}">도장공사`) && !h.includes('content="noindex'), "kind landing: status block with real counts, amount bands, top categories, title");
ok(h.includes('<nav class="crumb" aria-label="현재 위치"><a href="/">공고 검색</a> › <span>공사</span></nav>') && ld(h)[0]["@type"] === "BreadcrumbList" && ld(h)[0].itemListElement.map((x) => x.name).join(">") === "공고 검색>공사", "landing breadcrumb on screen matches BreadcrumbList");
ok(!(await page("/kind/" + E("공사") + "?page=2")).includes("공고 현황") && bids(await page("/kind/" + E("공사") + "?q=" + E("없는말zz"))) === 2, "status block only on page 1; extra query params are ignored on landing addresses");
h = await page("/region/" + E("부산"));
ok(h.includes("<h1>부산 업체가 참가할 수 있는 입찰공고</h1>") && h.includes("<title>부산 업체 참가 가능 입찰공고 - 나라장터 지역제한 공고 포함 | 입찰알리미</title>") && h.includes("이 가운데 1건은 참가 지역에 부산이 들어 있는 지역제한 공고이고, 나머지는 지역 제한이 없는 공고입니다") && h.includes("입찰공고 4건(지역제한 1건 포함)"), "region landing says what it lists (bids a local company can join), with the restricted count");
ok((await page("/region/" + E("제주"))).includes("모두 지역 제한이 없는 공고입니다") && (await page("/region/" + E("대구"))).includes("참가 지역에 대구가 들어 있는"), "region sentence: no-restriction case and particle by final consonant");
h = await page("/k/" + E("청소"));
ok(h.includes("공고명·분류·수요기관에 '청소' 단어가 들어간 진행 중 공고는 1건입니다") && h.includes("<title>청소 입찰공고 - 나라장터 진행 중 공고 모음 | 입찰알리미</title>") && h.includes('rel="canonical"'), "keyword landing: own sentence and title, indexed");
h = await page("/c/" + E("도장공사"));
ok(h.includes('content="noindex') && h.includes('<a href="/c">분류별</a> › <span>도장공사</span>') && h.includes("조달 분류가 '도장공사'인 진행 중 공고는 1건입니다") && ld(h)[0].itemListElement.length === 3, "category landing: not indexed below 3 bids, breadcrumb through the category hub");
{
  const res = await get("/c");
  h = await res.text();
  ok(res.status === 200 && h.includes("<h1>분류별 입찰공고</h1>") && h.includes(`href="/c/${E("도장공사")}"`) && h.includes('rel="canonical"') && wellFormed(h), "category hub lists categories with links");
}
h = await page("/");
ok(h.includes('<a href="/c">분류별 공고 전체 보기</a>') && h.includes(`<a href="/region/${E("서울")}">서울 입찰공고</a>`) && h.includes('<a href="/c">분류별</a>') && h.includes(' · <a href="/alerts">맞춤 알림</a></div>'), "home links to the category hub; region anchors are descriptive; footer has section links");
const g = ld(h)[0]["@graph"];
ok(g.length === 2 && g[0]["@type"] === "Organization" && g[1]["@type"] === "WebSite" && g[1].publisher["@id"] === g[0]["@id"] && g[0].logo.endsWith("/favicon.svg"), "home structured data: Organization + WebSite graph");
const fav = await get("/favicon.svg");
ok(fav.status === 200 && fav.headers.get("content-type").startsWith("image/svg+xml") && (await fav.text()).startsWith("<svg xmlns=") && h.includes('<link rel="icon" href="/favicon.svg" type="image/svg+xml">') && !h.includes('href="data:image/svg'), "favicon served from a crawlable address");
// 대표 도메인 301 (CANONICAL_HOST): 서버는 localhost 라 옮기지 않으므로 판정 함수만 검사한다
const U = (x) => new URL(x);
ok(canonicalTarget(U("https://x.workers.dev/bid/a-000?sort=amt"), "GET", "ipchal.example") === "https://ipchal.example/bid/a-000?sort=amt" && canonicalTarget(U("https://x.workers.dev/"), "HEAD", "https://ipchal.example/") === "https://ipchal.example/", "canonical host: GET/HEAD from another host moves with path and query kept");
ok(canonicalTarget(U("https://x.workers.dev/"), "GET", "") === null && canonicalTarget(U("https://x.workers.dev/"), "GET", undefined) === null && canonicalTarget(U("https://ipchal.example/k"), "GET", "ipchal.example") === null
  && canonicalTarget(U("https://x.workers.dev/api/subscribe"), "POST", "ipchal.example") === null && canonicalTarget(U("https://x.workers.dev/api/payapp/feedback"), "GET", "ipchal.example") === null
  && canonicalTarget(U("http://127.0.0.1:8788/"), "GET", "ipchal.example") === null && canonicalTarget(U("http://localhost:8788/"), "GET", "ipchal.example") === null, "canonical host: unset = no redirect; never for POST, the payment callback, the canonical host itself, or localhost");
ok((await get("/")).status === 200 && (await get("/api/payapp/feedback")).status !== 301, "local server is not redirected");
// IndexNow: 키가 없으면 무동작. 본문 생성과 상한만 검사한다 (실제 전송은 테스트 모드에서 하지 않는다)
const inp = indexNowPayload("abcdef0123456789abcdef0123456789", "https://ipchal.example", Array.from({ length: 2500 }, (_, i) => `/bid/x${i}`));
ok(inp.host === "ipchal.example" && inp.keyLocation === "https://ipchal.example/abcdef0123456789abcdef0123456789.txt" && inp.urlList.length === 2000 && inp.urlList[0] === "https://ipchal.example/bid/x0", "IndexNow payload: host, key location, bounded url list");
ok(indexNowPayload("", "https://ipchal.example", ["/"]) === null && indexNowPayload("short", "https://ipchal.example", ["/"]) === null && indexNowPayload("abcdef0123456789", "http://127.0.0.1:8788", ["/"]) === null && indexNowPayload("abcdef0123456789", "https://ipchal.example", []) === null, "IndexNow payload: nothing without a valid key, on localhost, or with no urls");
ok((await get("/abcdef0123456789abcdef0123456789.txt")).status === 404 && sql("SELECT COUNT(*) AS n FROM logs WHERE area='indexnow'")[0].n === 0, "IndexNow key file is not served when no key is set; no ping attempted in test mode");

// 2-2) 방문 집계: 쿠키 없이 하루 1인 1회, 봇은 따로 세고 검색어 집계에서도 뺀다
{
  await wait(600);
  const v0 = sql("SELECT vid, src, med, land FROM events WHERE name='site_visited'");
  ok(v0.length === 1 && /^[0-9a-f]{16}$/.test(v0[0].vid) && v0[0].src === "direct" && v0[0].land === "home", "many page views by one visitor leave one site_visited row (first touch kept), vid is a short hash");
  ok((await get("/")).headers.get("set-cookie") === null && sql("SELECT COUNT(*) AS n FROM pragma_table_info('events') WHERE name LIKE '%ip%' OR name LIKE '%ua%'")[0].n === 0, "no cookie is set and the events table has no ip / user-agent column");
  await page("/alerts"); await page("/alerts"); await wait(600);
  ok(evN("alerts_viewed") === 1 && evN("site_visited") === 1, "two views of /alerts by the same visitor count as one alerts_viewed");
  const B = { headers: { "user-agent": "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)" } }, Y = { headers: { "user-agent": "Mozilla/5.0 (compatible; Yeti/1.1; +https://naver.me/spd)" } };
  const before = sql("SELECT COUNT(*) AS n FROM events")[0].n, sq = sql("SELECT COALESCE(SUM(n),0) AS n FROM searches")[0].n;
  await get("/", B); await get("/", B); await get("/k/" + E("청소"), B); await get("/bid/" + cctv.id, Y); await get("/sitemap.xml", Y); await get("/robots.txt", B); await get("/?q=" + E("봇검색어"), B); await get("/manage/" + "0".repeat(32), B);
  await wait(800);
  const cr = Object.fromEntries(sql("SELECT bot||':'||land AS k, n FROM crawls").map((x) => [x.k, x.n]));
  ok(sql("SELECT COUNT(*) AS n FROM events")[0].n === before && cr["googlebot:home"] === 2 && cr["googlebot:k"] === 1 && cr["yeti:bid"] === 1 && cr["yeti:sitemap"] === 1 && cr["googlebot:sitemap"] === 1 && cr["googlebot:search"] === 1 && Object.keys(cr).length === 6, "bot requests add no events; crawls counts them per bot and page type (sitemap / robots included, private pages not)");
  ok(sql("SELECT COALESCE(SUM(n),0) AS n FROM searches")[0].n === sq && sql("SELECT COUNT(*) AS n FROM searches WHERE q='봇검색어'")[0].n === 0, "searches made by bots are left out of the search term counts");
  // 다른 방문자(다른 브라우저)가 utm 을 달고 들어온 경우: 출처가 정리되어 저장되고, 개인정보처럼 보이는 값은 버린다
  const UA2 = "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36", UA3 = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1", UA4 = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:120.0) Gecko/20100101 Firefox/120.0";
  const V2 = { headers: { "user-agent": UA2, referer: "https://search.naver.com/search.naver?query=x" } };
  await get("/k/" + E("청소") + "?utm_source=Naver-Blog&utm_medium=social&utm_campaign=" + E("someone@example.com"), V2);
  await wait(400);
  await get("/?utm_source=later", V2);
  await get("/" , { headers: { "user-agent": UA3, referer: "https://search.naver.com/search.naver?query=x" } });
  await get("/bid/" + cctv.id + "?src=share", { headers: { "user-agent": UA4 } });
  await wait(800);
  const vs = sql("SELECT src, med, camp, land FROM events WHERE name='site_visited' ORDER BY id");
  ok(vs.length === 4 && vs[1].src === "naver-blog" && vs[1].med === "social" && vs[1].camp === "" && vs[1].land === "/k/청소" && vs[2].src === "search.naver.com" && vs[2].med === "organic" && vs[3].src === "share" && vs[3].med === "link" && vs[3].land === "bid", "source per visitor: utm (lower-cased, unsafe values dropped, first touch wins), referrer host for search, src=share for shared links");
  {
    // 브라우저 버전만 바꿔 가며 들어와도 같은 방문자다 (방문 기록을 끝없이 늘릴 수 없다). Referer 의 이상한 호스트는 other 로 저장된다
    const rot = (i) => ({ headers: { "user-agent": `Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/120.${i} Safari/537.36` } });
    for (let i = 0; i < 4; i++) await get("/?utm_source=rot", rot(i));
    await get("/", { headers: { "user-agent": "Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/120.0 Safari/537.36 Edg/120.0", referer: "x://a\"onx='1'&b/" } });
    await wait(800);
    ok(evN("site_visited", " AND src='rot'") === 1 && uaClass(rot(1).headers["user-agent"]) === "chrome/linux" && uaClass(UA3) === "safari/ios" && uaClass("") === "etc/etc", "rotating the browser version string does not create new visitors (vid uses the browser kind only)");
    const junk = sql("SELECT src, med FROM events WHERE name='site_visited' ORDER BY id DESC LIMIT 1")[0];
    ok(junk.src === "other" && junk.med === "referral" && sourceOf(new URL("https://a.example/"), { headers: { get: () => "foo://한글.kr/" } }).src === "other" && sourceOf(new URL("https://a.example/"), { headers: { get: () => "https://www.Example-Blog.co.kr/post/1" } }).src === "example-blog.co.kr", "referrer host is stored only when it passes the same character rule as utm values; anything else becomes 'other'");
    ok(ipKey("2001:db8:1:2:aaaa:bbbb:cccc:dddd") === "2001:db8:1:2" && ipKey("203.0.113.7") === "203.0.113.7", "rate-limit / visitor key uses the /64 for IPv6 addresses");
  }
  const eb = await post("/api/e", { n: "form_started" });
  await post("/api/e", { n: "form_started" }); await post("/api/e", { n: "other" }); await post("/api/e", { n: "form_started" }, { "user-agent": "curl/8.0" });
  ok(eb.status === 204 && evN("form_started") === 1 && (await post("/api/e", { n: "form_started" }, { origin: "https://evil.example" })).status === 403 && appJs.includes('navigator.sendBeacon("/api/e"'), "form_started beacon: once per visitor per day, unknown names and bots ignored, cross-site rejected");
  sql("DELETE FROM events WHERE vid IS NOT NULL AND src <> 'direct' AND name='site_visited'");
}
// 공유 버튼과 미리보기 그림
{
  const og = await get("/og.png"), buf = new Uint8Array(await og.arrayBuffer());
  ok(og.status === 200 && og.headers.get("content-type") === "image/png" && og.headers.get("cache-control").includes("max-age=604800") && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 && buf.length > 5000 && buf.length < 60000, "/og.png is a real PNG, cacheable, small");
  const hb = await page("/bid/" + cctv.id), hh = await page("/");
  const canon = (t) => (/<link rel="canonical" href="([^"]+)">/.exec(t) || [])[1] || "";
  ok(/<meta property="og:image" content="https?:\/\/[^"]+\/og\.png">/.test(hb) && hh.includes('property="og:image"') && hh.includes('name="twitter:card" content="summary_large_image"'), "pages carry an absolute og:image and a large twitter card");
  ok(hb.includes('<button type="button" class="btn ghost" id="share"') && hb.includes('<script src="/app.js" defer></script>') && inlineJs(hb) === 0 && appJs.includes("navigator.share(") && appJs.includes("navigator.clipboard.writeText(u)") && appJs.includes('"?src=share"') && (await get("/bid/" + cctv.id + "?src=share")).status === 200 && canon(await page("/bid/" + cctv.id + "?src=share")) === canon(hb) && canon(hb).endsWith("/bid/" + cctv.id), "bid detail has a share button wired through /app.js (native share, copy-link fallback), no inline script; shared address keeps the same canonical");
}
h = await page("/bid/" + cctv.id);
ok(ld(h)[0]["@type"] === "BreadcrumbList" && ld(h)[0].itemListElement.map((x) => x.name).join(">") === `공고 검색>물품>${cctv.category}>${cctv.name}` && !ld(h)[0].itemListElement[3].item && h.includes(`</a> › <span>${cctv.name.slice(0, 30)}</span></nav>`), "detail breadcrumb: screen and structured data use the same steps");
ok(h.includes("CCTV") && h.includes("나라장터 원문 공고 보기") && h.includes(`/bid/${cctv.id}"`), "detail page");
ok(wellFormed(h) && h.includes('<span class="sr"> (새 창)</span>') && /<span class="dd[^"]* lg">/.test(h) && !/class="tag kd/.test(h), "detail page: new-window hint, large D-day badge, well-formed");
ok((await get("/bid/" + cctv.id, { method: "HEAD" })).status === 200, "HEAD request works");
{
  const hd = await get("/?q=" + E("헤드검색어"), { method: "HEAD" });
  ok(hd.status === 200 && (await hd.text()) === "" && sql("SELECT COUNT(*) AS n FROM searches WHERE q='헤드검색어'")[0].n === 0, "HEAD on a search address is not counted as a search");
  // 마지막 쪽을 넘어선 주소는 실제 마지막 쪽으로 보낸다 (지어낸 건수·'51–50' 같은 범위를 보여 주지 않는다)
  const p3 = await get("/?page=3"), pq = await get("/?q=" + E("청소") + "&sort=clse&page=2"), pr = await get("/region/" + E("부산") + "?page=2");
  ok(p3.status === 302 && p3.headers.get("location") === "/" && pq.status === 302 && pq.headers.get("location") === `/?q=${E("청소")}&sort=clse` && pr.status === 302 && pr.headers.get("location") === `/region/${E("부산")}` && (await page("/?page=1")).includes("8건 중 1–8"), "page past the end redirects to the real last page, keeping the other conditions");
}
const hd = (await get("/")).headers;
ok(hd.get("x-content-type-options") === "nosniff" && hd.get("x-frame-options") === "DENY", "security headers");
ok(hd.get("strict-transport-security") === "max-age=31536000" && hd.get("permissions-policy").includes("camera=()") && strictCsp(await get("/")) && strictCsp(await get("/alerts")) && strictCsp(await get("/bid/" + cctv.id)) && strictCsp(await get("/no-such-page")), "HSTS, Permissions-Policy and a strict CSP on every html response (404 included)");
for (const p of ["/", "/alerts", "/terms", "/c", "/bid/" + cctv.id, "/kind/" + E("공사")]) if (inlineJs(await page(p)) !== 0) ok(false, `no inline script or inline event handler on ${decodeURIComponent(p)}`);
ok(true, "public pages carry no inline script or inline event handler (JSON-LD data blocks only)");
{
  // 원문 링크: http(s) 가 아닌 값(javascript: 등)은 링크로 내보내지 않는다
  sql(`UPDATE bids SET url='javascript:alert(1)'||url WHERE id='${cctv.id}'`);
  const hx = await page("/bid/" + cctv.id);
  ok(!hx.includes("javascript:alert") && hx.includes('href="https://www.g2b.go.kr"') && hx.includes(`나라장터에서 공고번호 ${cctv.no} 검색`) && !hx.includes("나라장터 원문 공고 보기"), "source link with a non-http scheme is replaced by a plain link to the portal");
  sql(`UPDATE bids SET url=substr(url,20) WHERE id='${cctv.id}'`);
  ok(sql(`SELECT url FROM bids WHERE id='${cctv.id}'`)[0].url === cctv.url && (await page("/bid/" + cctv.id)).includes("나라장터 원문 공고 보기"), "http(s) source link shown as before");
}
const T = "ab12".repeat(8);
ok(redact(`GET /manage/${T}: Error at /api/sub/${T}`) === "GET /manage/<token>: Error at /api/sub/<token>" && redact("GET /bid/R26BK00000001-000") === "GET /bid/R26BK00000001-000", "management tokens are masked before an error is logged; other paths untouched");
h = await page("/alerts");
ok(h.includes('id="faq"') && h.includes('id="price"') && h.includes("FAQPage"), "alerts landing has how-to, pricing, FAQ");
ok(wellFormed(h) && h.includes('id="min_amt" name="min_amt" type="text" inputmode="numeric"') && h.includes('id="max_amt_h"') && h.includes(">만원</span>") && appJs.includes("최소 추정가격이 최대 추정가격보다 큽니다"), "alert form: amount fields with unit, comma input, min/max check");
ok(h.includes('<form id="subform" novalidate data-action="/api/subscribe" data-new="1">') && h.includes('<script src="/app.js" defer></script>') && inlineJs(h) === 0 && appJs.includes("fetch(form.dataset.action") && appJs.includes('form.dataset.new === "1"') && appJs.includes("form.email.checkValidity()") && appJs.includes('["agree", "agree2"]'), "signup form: script moved to /app.js, server values passed as data attributes, email and consent checks kept");
ok(h.indexOf('id="email"') < h.indexOf('<details class="more">') && h.indexOf('<details class="more">') < h.indexOf('id="excludes"') && h.indexOf('id="excludes"') < h.indexOf('id="agree"') && h.includes("필수는 키워드와 이메일 두 가지입니다") && !h.includes("미리 채워 두었습니다"), "signup form: keyword, region, email first; optional fields folded; consents kept");
ok(appJs.includes("메일이 안 왔나요? 다시 보내기") && appJs.includes('"hanmail.com":"hanmail.net"') && !appJs.includes('btn.style.display = "none"'), "signup form: resend button after submit, email domain typo hint");
ok(h.includes("마감 48시간 전에는 한 번 더 알려드립니다") && !h.includes("계약 하나를 놓칩니다") && h.includes("체험이 끝나면 알림만 멈추고 요금은 청구되지 않습니다") && appJs.includes('say(r.ok ? (isNew ? "warnbox" : "ok") : "err", out)'), "alerts page: factual lead, plain no-charge line, signup reply shown as a pending step (not success)");
h = await page("/region/" + E("부산"));
ok(h.includes(`href="/alerts?region=${E("부산")}"`) && h.includes("이 조건으로 알림 받기"), "landing page CTA carries the region to the alert form");
ok((await page("/")).includes("7일 무료로 시작하기") && (await page("/?q=" + E("청소") + "&kind=" + E("용역"))).includes(`href="/alerts?q=${E("청소")}&amp;kind=${E("용역")}"`), "home CTA unchanged without filters; keyword + kind carried when filtered");
h = await page(`/alerts?q=${E("청소")}&region=${E("부산")}&kind=${E("용역")}`);
ok(h.includes("검색하신 조건(부산 · 용역 · 청소)을 미리 채워 두었습니다") && h.includes('<option value="부산" selected>') && h.includes('<details class="more" open>') && h.includes('name="kinds" value="용역" checked') && !h.includes('name="kinds" value="공사" checked') && h.includes('name="keywords" required autocomplete="off" autocapitalize="off" spellcheck="false" value="청소"'), "alert form prefilled from search conditions, folded section opened when kind is narrowed");
ok(h.includes("<h1>청소 입찰공고, 매일 아침 7시 메일로 받으세요</h1>") && h.includes("지금 진행 중인 청소 관련 나라장터 공고가 1건 있습니다.") && h.includes("지금 진행 중인 청소 공고로 만든 예시입니다") && h.includes(`<a href="/?q=${E("청소")}" rel="nofollow">청소 공고 1건 모두 보기</a>`) && (h.match(/border-bottom:1px solid #e5e9ef">/g) || []).length === 1 && h.includes('content="noindex') && !h.includes('rel="canonical"'), "/alerts?q=keyword: heading, count and sample mail match the keyword; not indexed");
{
  const hz = await page(`/alerts?q=${E("없는키워드zz")}`), hp = await page("/alerts");
  ok(hz.includes("<h1>없는키워드zz 입찰공고, 매일 아침 7시 메일로 받으세요</h1>") && !hz.includes("관련 나라장터 공고가") && !hz.includes("모두 보기</a>") && hz.includes("지금 진행 중인 실제 공고로 만든 예시입니다") && hp.includes("<h1>매일 아침 7시, 우리 회사 조건에 맞는 새 공고만</h1>") && !hp.includes("참가할 수 있는 새 공고만") && hp.includes("업종(면허)·실적 같은 참가 자격은 등록된 정보로 미리 가려 볼 뿐 확정이 아니므로") && hp.includes('rel="canonical"') && !hp.includes('content="noindex'), "/alerts?q= with no matching bids shows no count (never '0건') and falls back to the latest sample; plain /alerts unchanged and indexed");
  const hx = await page(`/alerts?q=${E("<b>x</b>,청소")}`);
  ok(hx.includes("<h1>&lt;b&gt;x&lt;/b&gt; 입찰공고") && !hx.includes("<b>x</b>") && wellFormed(hx), "keyword in the alerts heading is escaped; only the first comma-separated keyword is used");
}
h = await page(`/alerts?region=${E("없는곳")}&kind=x&q=${E('"><script>')}`);
ok(!h.includes('<details class="more" open>') && !h.includes('value=""><script>') && wellFormed(h), "prefill ignores unknown region / kind and escapes the keyword");
h = await page("/alerts");
ok(h.includes('class="statline"') && !h.includes('class="stats"') && !h.includes('class="eyebrow"') && h.includes('<a class="opt" href="/alerts#how">'), "alerts hero flattened, optional nav links marked");

// 3) 알림 신청 → 확인 메일
const input = { email: "owner@example.com", keywords: "청소, CCTV", kinds: "물품,용역,공사", region: "부산" };
ok((await post("/api/subscribe", input, { origin: "https://evil.example" })).status === 403, "cross-site subscribe rejected");
let r = await (await post("/api/subscribe", input)).json();
ok(r.ok && r.preview === 1, "preview: 부산 company matches only CCTV (청소 is 서울-only)");
const sub = sql("SELECT * FROM subs")[0];
ok(sub.confirmed === 0 && !sub.paid_until, "subscription pending until email confirmed");
ok(sub.src === "direct" && sub.med === "none" && sub.land === "home" && evN("subscribe_submitted") === 1 && sql("SELECT vid, src, cohort FROM events WHERE name='subscribe_submitted'")[0].vid === null, "signup stores the visitor's first-touch source of the day; subscribe_submitted recorded once, without a visitor id");
const cm = sql("SELECT subject, html FROM outbox WHERE subject LIKE '%이메일 확인%'")[0], cmail = cm.html;
ok(cmail.includes(`/confirm/${sub.id}`) && cmail.includes("진행 중 공고가 <b>1건</b> 있습니다"), "confirmation email queued");
ok(cm.subject === "[입찰알리미] 이메일 확인 · 지금 조건에 맞는 공고 1건" && cmail.includes("버튼을 눌러야 알림이 시작됩니다") && cmail.includes('<div style="display:none;max-height:0') && cmail.includes("카드 정보는 받지 않습니다") && !cmail.includes("/manage/"), "confirmation email: action in subject, preview text, no manage link before confirming");
ok(r.message.includes("한 단계 남았습니다") && r.message.includes("이 주소로 처음 신청했다면 7일 무료 체험이 함께 시작됩니다"), "subscribe reply says one step is left; the trial is promised only for a first-time address");
ok(cmail.includes(`/unsubscribe/${sub.id}`) && cmail.includes("신청 취소 · 내 정보 삭제") && cmail.includes("7일 무료 체험</b>이 시작됩니다"), "confirmation email carries a cancel-and-delete link for people who never signed up");
await post("/api/subscribe", { email: "zero@example.com", keywords: "없는키워드zz" });
const zm = sql("SELECT subject, html FROM outbox WHERE to_email='zero@example.com'")[0];
ok(zm.subject === "[입찰알리미] 이메일 확인 · 버튼을 눌러야 알림이 시작됩니다" && !zm.html.includes("0건") && zm.html.includes("지금은 조건에 맞는 진행 중 공고가 없습니다"), "confirmation email with no matching bids never shows a zero count");
sql("DELETE FROM subs WHERE email='zero@example.com'; DELETE FROM outbox WHERE to_email='zero@example.com'");
ok(r.message.includes("주소가 틀렸다면 위에서 고친 뒤 다시 보내 주세요"), "subscribe reply tells how to fix a wrong address");
for (let i = 0; i < 3; i++) r = await (await post("/api/subscribe", input)).json();
ok(r.ok && r.message.includes("이미 여러 번 보냈습니다"), "resend past the daily cap gets a different message");
await post("/api/subscribe", input);
ok(sql("SELECT COUNT(*) AS n FROM outbox WHERE subject LIKE '%이메일 확인%'")[0].n === 3, "confirmation emails capped at 3 per day per address");
{
  const nSub = sql("SELECT COUNT(*) AS n FROM subs")[0].n;
  await post("/api/subscribe", { email: "bad", keywords: "x" });
  ok(evN("subscribe_submitted") === nSub + 1 && nSub === 1, "resend reuses the pending signup: one row for owner@ after three sends; subscribe_submitted counts created rows only (zero@ + owner@)");
  const links = sql("SELECT html FROM outbox WHERE to_email='owner@example.com' AND subject LIKE '%이메일 확인%'");
  ok(links.length === 3 && links.every((x) => x.html.includes(`/confirm/${sub.id}`)), "every resent confirmation mail points to the same signup");
  // 띄어 쓴 검색어를 알림으로 가져가도 검색과 같은 기준(모든 단어 포함)으로 맞춘다
  const two = "청사 청소", ha = await page(`/alerts?q=${E(two)}`);
  const rr = await (await post("/api/subscribe", { email: "multi@example.com", keywords: two })).json();
  const mm = sql("SELECT subject FROM outbox WHERE to_email='multi@example.com'")[0];
  ok(bids(await page(`/?q=${E(two)}`)) === 1 && ha.includes("지금 진행 중인 청사 청소 관련 나라장터 공고가 1건 있습니다.") && rr.preview === 1 && mm.subject === "[입찰알리미] 이메일 확인 · 지금 조건에 맞는 공고 1건", "multi-word search carried into an alert matches the same bids as the search");
  const B0 = { kind: "용역", name: "2027년 청사 시설물 청소용역", category: "건물청소서비스", dminstt: "서울특별시 강남구", clse_dt: "", regions: "" };
  ok(matches({ keywords: "청사 청소" }, B0) && !matches({ keywords: "청사 도장" }, B0) && matches({ keywords: "도장, 시설물 청소용역" }, B0) && !matches({ keywords: "청소", excludes: "청사" }, B0), "alert keyword: words inside one item must all appear; comma items stay alternatives; excludes unchanged");
  ok(replyTo({ MAIL_REPLY_TO: "support@business.kr" }) === "support@business.kr" && replyTo({ MAIL_REPLY_TO: "a b@c d" }) === "" && replyTo({ MAIL_REPLY_TO: "x@y" }) === "" && replyTo({}) === "", "reply-to address check accepts ordinary addresses (with the letter s) and rejects malformed ones");
  sql("DELETE FROM subs WHERE email='multi@example.com'; DELETE FROM outbox WHERE to_email='multi@example.com'; DELETE FROM events WHERE name='subscribe_submitted' AND id=(SELECT MAX(id) FROM events WHERE name='subscribe_submitted')");
}
sql(`DELETE FROM subs WHERE id <> '${sub.id}'`);

// 4) 이메일 확인: 링크(GET)는 버튼만, 버튼(POST)으로 체험 시작
h = await page(`/confirm/${sub.id}`);
ok(h.includes('method="post"') && sql("SELECT confirmed FROM subs")[0].confirmed === 0, "opening the link alone does not confirm (mail scanners)");
ok(h.includes('<select id="heard" name="heard"') && h.includes('<option value="">선택 안 함</option>') && h.includes("선택 사항입니다") && h.includes('id="confirm"') && evN("subscribe_confirmed") === 0, "confirm page asks one optional question; opening it records no confirmation event");
ok(strictCsp(await get(`/confirm/${sub.id}`)) && inlineJs(h) === 0, "confirm page: strict CSP, no inline script");
r = await form(`/confirm/${sub.id}`, { heard: "friend" });
ok(r.status === 303 && r.headers.get("location").endsWith(`/manage/${sub.id}?welcome=1`), "confirm redirects to manage page (welcome state)");
h = await page(`/manage/${sub.id}?welcome=1`);
ok(h.includes("알림이 시작되었습니다") && h.includes('data-clean-url="1"') && appJs.includes("history.replaceState") && h.includes('href="#now"') && h.indexOf('id="now"') < h.indexOf('id="subform"'), "welcome state after confirm: banner, matching bids above the form");
r = await form(`/confirm/${sub.id}`);
ok(r.status === 303 && r.headers.get("location").endsWith(`/manage/${sub.id}`), "confirming again redirects without the welcome state");
ok((await get(`/confirm/${sub.id}`)).headers.get("location").endsWith(`/manage/${sub.id}`), "opening an already confirmed link goes to the plain manage page");
{
  const c = sql("SELECT heard, confirmed_at FROM subs")[0], e = sql("SELECT prop, src, cohort, vid FROM events WHERE name='subscribe_confirmed'");
  ok(c.heard === "friend" && Math.abs(Date.parse(c.confirmed_at) - Date.now()) < 120e3 && e.length === 1 && e[0].prop === "trial" && e[0].src === "direct" && e[0].cohort === kstStr(0).slice(0, 10) && e[0].vid === null, "confirm stores the optional answer and time; subscribe_confirmed recorded once for two POSTs, carrying the signup's source and cohort day");
}
h = await page(`/manage/${sub.id}`);
ok(h.includes("무료 체험 중") && days(paidUntil(sub.id)) === 7, "confirm starts 7-day trial");
ok(!h.includes("알림이 시작되었습니다") && h.indexOf('id="subform"') < h.indexOf('id="now"') && !h.includes("지금까지 메일로 보낸 공고"), "plain manage page: no welcome banner, form first, no sent count yet");
ok(h.includes("아직 보낸 메일 없음 · ") && h.includes("조건에 맞는 새 공고가 올라오면 그다음 아침 7시에 보내드립니다") && h.includes("<h2>이용 기간 연장</h2>") && h.includes("30일 연장 · 9,900원 결제"), "manage page: last-mail line, extend wording while a period exists");
ok(!h.includes("undefined") && h.includes('id="phone" name="phone"') && h.includes('class="bid-head"') && bids(h) === 1, "manage page lists matching bids with header row");
ok((await get(`/manage/${sub.id}`)).headers.get("cache-control").includes("no-store"), "manage page is not cached");
ok(strictCsp(await get(`/manage/${sub.id}`)) && strictCsp(await get(`/unsubscribe/${sub.id}`)) && inlineJs(h) === 0 && h.includes(`data-action="/api/sub/${sub.id}" data-new="0"`) && h.includes(`id="pay" data-sub="${sub.id}"`) && h.includes('<script src="/app.js" defer></script>') && appJs.includes("pay.dataset.sub") && appJs.includes('fetch("/api/order"') && appJs.includes("/^01\\d{8,9}$/"), "manage page: strict CSP, no inline script, save form and pay button wired through /app.js");
const wm = sql("SELECT subject, html FROM outbox WHERE subject LIKE '%관리 링크%'");
ok(wm.length === 1 && wm[0].subject === "[입찰알리미] 알림 시작 · 내 관리 링크 (보관용)", "welcome email sent");
ok(wm[0].html.includes(`무료 체험은 <b>${new Date(Date.parse(paidUntil(sub.id)) + 9 * 3600e3).toISOString().slice(0, 10)}</b>까지입니다`) && wm[0].html.includes("이 메일을 지우지 말고 보관해 주세요") && wm[0].html.includes("조건 변경 · 연장 · 수신 중단</a>") && wm[0].html.includes("CCTV"), "welcome email: trial end date, keep-this-mail notice, manage footer, matching bids");

// 5) 아침 7시 발송
await cron("0 22 * * *");
const digest = sql("SELECT * FROM outbox WHERE subject LIKE '%CCTV%'");
ok(digest.length === 1 && digest[0].html.includes("CCTV") && !digest[0].html.includes("청소용역"), "digest has only matching bids");
ok(digest[0].html.includes(`/bid/${cctv.id}?utm_source=bid-alert&amp;utm_medium=email&amp;utm_campaign=digest"`) && !wm[0].html.includes("utm_source") && !digest[0].html.includes("/manage/" + sub.id + "?"), "bid links in the morning mail are tagged as returning traffic; manage links are not tagged");
ok(/<div style="display:none[^>]*>[^<]*추정가격 [^<]*D-\d/.test(digest[0].html) && digest[0].html.includes("조건 변경 · 연장 · 수신 중단</a>") && !digest[0].html.includes("일 남았습니다.</b>"), "digest: preview text carries org / amount / D-day, manage footer, no expiry box with 7 days left");
await cron("0 22 * * *");
ok(sql("SELECT COUNT(*) AS n FROM outbox WHERE subject LIKE '%CCTV%'")[0].n === 1, "no duplicate digest for already-sent bids");
const sentN = sql("SELECT sent_bids FROM subs")[0].sent_bids;
ok((await page(`/manage/${sub.id}`)).includes(`마지막 메일 ${new Date(Date.now() + 9 * 3600e3).toISOString().slice(5, 10)}`), "manage page shows the date of the last mail");
ok(sentN >= 1 && sentN === (digest[0].html.match(/\/bid\//g) || []).length && (await page(`/manage/${sub.id}`)).includes(`지금까지 메일로 보낸 공고 ${sentN}건`), "sent bid counter equals the bids delivered (not counted again on the second run) and shows on manage page");

// 5-1) 잠시 멈추기: 알림 메일(아침·낮)을 쉬고 이용 기간은 그대로
const beforePause = paidUntil(sub.id);
h = await page(`/unsubscribe/${sub.id}`);
ok(h.includes(`action="/pause/${sub.id}"`) && h.includes('name="why" value="nomatch"') && h.includes('id="unsub"') && h.includes("이용 기간은 그대로 지나가며 늘어나지 않습니다"), "unsubscribe page offers pause and an optional reason, delete button kept");
ok((await form(`/pause/${sub.id}`, {}, )).status === 303 && (await get(`/pause/${sub.id}`, { method: "POST", headers: { origin: "https://evil.example" } })).status === 403, "pause redirects; cross-site pause rejected");
ok(days(sql("SELECT paused_until FROM subs")[0].paused_until) === 30 && paidUntil(sub.id) === beforePause, "pause sets paused_until and leaves paid time unchanged");
h = await page(`/manage/${sub.id}`);
ok(h.includes("알림 메일을 잠시 멈춘 상태입니다") && h.includes(`action="/resume/${sub.id}"`) && !h.includes(`action="/pause/${sub.id}"`) && !(await page(`/unsubscribe/${sub.id}`)).includes(`action="/pause/${sub.id}"`), "paused state shown with a resume button");
sql("UPDATE subs SET last_sent=NULL");
await cron("0 22 * * *");
ok(sql("SELECT COUNT(*) AS n FROM outbox WHERE subject LIKE '%CCTV%'")[0].n === 1 && sql("SELECT sent_bids FROM subs")[0].sent_bids === sentN, "paused subscriber gets no digest");
ok((await form(`/resume/${sub.id}`)).status === 303 && sql("SELECT paused_until FROM subs")[0].paused_until === null && paidUntil(sub.id) === beforePause, "resume clears the pause, paid time still unchanged");
await cron("0 22 * * *");
ok(sql("SELECT COUNT(*) AS n FROM outbox WHERE subject LIKE '%CCTV%'")[0].n === 2 && sql("SELECT sent_bids FROM subs")[0].sent_bids > sentN, "digest resumes after resume");
await form(`/pause/${sub.id}`);

// 5-2) 하루 한 번 보내는 안내: 확인 전 재안내(주소당 1회) · 조건 넓히기(구독당 1회) · 만료 안내
{
  const iso = (d) => new Date(Date.now() + d * 864e5).toISOString();
  const [P1, P2, P3, Q1, X1, X2] = ["a", "b", "c", "d", "e", "f"].map((c) => c.repeat(32));
  const ins = (id, email, kw, conf, paid, created, extra = "") => `INSERT INTO subs (id,email,keywords,confirmed,paid_until,created_at${extra ? ",sent_bids" : ""}) VALUES ('${id}','${email}','${kw}',${conf},${paid ? `'${paid}'` : "NULL"},'${created}'${extra});`;
  sql([
    ins(P1, "pend@example.com", "청소", 0, null, iso(-1.2)), ins(P2, "pend@example.com", "청소,미화", 0, null, iso(-1)),   // 같은 주소로 두 번 신청, 확인 안 함
    ins(P3, "new@example.com", "청소", 0, null, iso(-0.1)),                                                             // 방금 신청: 아직 재안내 대상 아님
    ins(Q1, "quiet@example.com", "없는키워드zz", 1, iso(5), iso(-4)),                                                   // 4일째 한 통도 못 받음
    ins(X1, "exp3@example.com", "CCTV", 1, iso(2.5), iso(-5), ",3"),                                                    // 3일 전 만료 안내 대상 + 오늘 아침 메일도 받음
    ins(X2, "exp0@example.com", "없는키워드zz", 1, iso(0.5), iso(-7)),                                                  // 마지막 날
    ins("1".repeat(32), "latec@example.com", "없는키워드zz", 1, iso(5), iso(-4)),                                      // 4일 전 신청했지만 확인은 1시간 전
    `UPDATE subs SET confirmed_at='${iso(-0.04)}' WHERE id='${"1".repeat(32)}';`,
    "DELETE FROM meta WHERE k='last_expiry_notice';",
  ].join(" "));
  const mails = (to) => sql(`SELECT subject, html FROM outbox WHERE to_email='${to}' ORDER BY id`);
  await cron("0 22 * * *");
  let m = mails("pend@example.com");
  ok(m.length === 1 && m[0].subject.includes("아직 이메일 확인 전입니다") && m[0].html.includes(`/confirm/${P2}`) && m[0].html.includes("청소,미화") && !m[0].html.includes("/manage/") && !m[0].html.includes("무료 체험"), "unconfirmed signup reminded once, for the latest request of that address, without a trial promise");
  ok(sql("SELECT COUNT(*) AS n FROM subs WHERE email='pend@example.com' AND reminded=1")[0].n === 2 && mails("new@example.com").length === 0, "reminder marks every pending row of the address; a signup from an hour ago is left alone");
  m = mails("quiet@example.com");
  ok(m.length === 1 && m[0].subject === "[입찰알리미] 최근 3일 동안 조건에 맞는 새 공고가 없었습니다" && m[0].html.includes("알림은 정상 작동 중입니다") && m[0].html.includes(`/manage/${Q1}`) && !m[0].html.includes("9,900") && sql(`SELECT nudged FROM subs WHERE id='${Q1}'`)[0].nudged === 1, "subscriber with no mail for 3+ days gets one widen-your-keywords notice (no price, no offer)");
  ok(mails("latec@example.com").length === 0 && sql(`SELECT nudged FROM subs WHERE id='${"1".repeat(32)}'`)[0].nudged === 0, "widen notice counts the 3 days from confirmation, not from signup");
  ok(mails("pend@example.com")[0].html.includes(`/unsubscribe/${P2}`), "reminder to an unconfirmed address carries the cancel-and-delete link");
  m = mails("exp3@example.com");
  const x1 = new Date(Date.parse(iso(2.5)) + 9 * 3600e3).toISOString();
  const md = `${+x1.slice(5, 7)}월 ${+x1.slice(8, 10)}일`;
  const dg = m.find((x) => x.subject.includes("CCTV")), ex = m.find((x) => x.subject.includes("알림이 멈춥니다"));
  ok(m.length === 2 && dg && ex && ex.subject === `[입찰알리미] ${md}에 알림이 멈춥니다 (자동결제 없음)`, "expiry notice carries the end date in the subject and goes alongside the digest");
  // 누적 건수 = 이전까지 3건 + 오늘 아침 메일에 실린 새 공고 수
  const sentTotal = 3 + (dg.html.match(/\/bid\//g) || []).length;
  ok(sentTotal > 3 && !dg.html.includes("일 남았습니다.</b>") && dg.html.includes("이용 기간 3일 남음") && ex.html.includes(`새 공고 <b>${sentTotal}건</b>을 보내드렸습니다`) && ex.html.includes("요금은 청구되지 않습니다") && !ex.html.includes("조용히") && ex.html.includes("조건 변경 · 연장 · 수신 중단</a>"), "no expiry box inside the digest on the day the dedicated notice goes; notice shows the real sent count and manage footer");
  m = mails("exp0@example.com");
  ok(m.length === 1 && m[0].subject.includes("에 알림이 멈춥니다") && !m[0].html.includes("보내드렸습니다") && !m[0].subject.includes("오늘"), "last-day notice uses a date (not '오늘') and omits the count when nothing was sent");
  // 같은 날 다시 돌려도, 날짜 가드를 지우고 다시 돌려도, 표시를 지워도 재안내·넓히기 안내는 다시 가지 않는다
  await cron("0 22 * * *");
  sql("DELETE FROM meta WHERE k='last_expiry_notice'; UPDATE subs SET reminded=0 WHERE email='pend@example.com';");
  await cron("0 22 * * *");
  ok(mails("pend@example.com").length === 1 && mails("quiet@example.com").length === 1, "reminder and widen notice are never sent twice (column guard + send log guard)");
  const dg2 = mails("exp3@example.com").filter((x) => x.subject.includes("CCTV"));
  ok(dg2.length === 1, "no duplicate digest for the expiring subscriber");
  // 수집이 멈춘 날(최근 24시간 새 공고 0건)에는 '공고가 없었다'는 안내를 보내지 않는다
  sql(`UPDATE subs SET nudged=0 WHERE id='${Q1}'; DELETE FROM outbox WHERE to_email='quiet@example.com'; DELETE FROM meta WHERE k='last_expiry_notice'; UPDATE bids SET first_seen='2020-01-01 00:00:00';`);
  await cron("0 22 * * *");
  ok(mails("quiet@example.com").length === 0, "widen notice is held back when no new bids were collected in the last 24h");
  sql(`UPDATE bids SET first_seen='${new Date(Date.now() + 9 * 3600e3 - 3600e3).toISOString().slice(0, 19).replace("T", " ")}'; DELETE FROM subs WHERE id IN ('${P1}','${P2}','${P3}','${Q1}','${X1}','${X2}','${"1".repeat(32)}'); DELETE FROM outbox WHERE to_email LIKE 'latec@%' OR to_email LIKE 'pend@%' OR to_email LIKE 'new@%' OR to_email LIKE 'quiet@%' OR to_email LIKE 'exp_@%';`);
}

// 5-3) 마감 임박 재알림은 공고마다 한 번
{
  const C1 = "9".repeat(32), nb = sql("SELECT id, clse_dt FROM bids WHERE name LIKE '%노트북%'")[0];
  sql(`INSERT INTO subs (id,email,keywords,confirmed,paid_until,created_at,last_sent) VALUES ('${C1}','closing@example.com','노트북',1,'${new Date(Date.now() + 9 * 864e5).toISOString()}','${new Date(Date.now() - 864e5).toISOString()}','${new Date().toISOString()}'); UPDATE bids SET clse_dt='${kstStr(1.25)}' WHERE id='${nb.id}';`);
  await cron("0 22 * * *");
  const c1 = sql("SELECT subject FROM outbox WHERE to_email='closing@example.com'");
  await cron("0 22 * * *");
  ok(c1.length === 1 && c1[0].subject.startsWith("[입찰알리미] 마감 임박 · 사무용 노트북") && sql("SELECT COUNT(*) AS n FROM outbox WHERE to_email='closing@example.com'")[0].n === 1 && sql(`SELECT closing_upto FROM subs WHERE id='${C1}'`)[0].closing_upto > kstStr(1.25), "closing-soon reminder goes once per bid, not again the next morning");
  sql(`DELETE FROM subs WHERE id='${C1}'; DELETE FROM outbox WHERE to_email='closing@example.com'; UPDATE bids SET clse_dt='${nb.clse_dt}' WHERE id='${nb.id}';`);
}

// 6) 결제 → 30일 연장
r = await (await post("/api/order", { sub: sub.id, phone: "01012345678" })).json();
const orderId = new URL(r.payurl).searchParams.get("order");
ok(/^[0-9a-f]{32}$/.test(orderId), "order created, mock pay url returned");
await form("/__mock/complete", { order: orderId });
const paid = paidUntil(sub.id);
ok(days(paid) === 37, "payment extends trial by 30 days (37)");
ok(evN("pay_clicked") === 1 && evN("payment_completed") === 1 && sql("SELECT val, prop, src FROM events WHERE name='payment_completed'")[0].val === 9900, "pay_clicked on order creation, payment_completed (with amount) when the order turns paid");
ok((await page(`/manage/${sub.id}?paid=1`)).includes("결제가 확인되었습니다"), "manage page shows payment confirmation");
ok(sql("SELECT paused_until FROM subs")[0].paused_until === null, "paying while paused resumes the morning mail");
const order2 = new URL((await (await post("/api/order", { sub: sub.id, phone: "01012345678" })).json()).payurl).searchParams.get("order");
h = await page(`/manage/${sub.id}?paid=1`);
ok(h.includes("결제를 확인하고 있습니다") && h.includes('data-recheck="1"') && appJs.includes("location.replace(u)") && inlineJs(h) === 0, "pending payment screen rechecks by itself");
sql(`DELETE FROM orders WHERE id='${order2}'`);

// 7) 결제 통보 보안 · 중복 · 환불 · 환불 뒤 재통보
const good = { userid: "testuser", linkkey: "testkey", linkval: "testval", var1: orderId, price: "9900" };
r = await fb({ ...good, linkkey: "bad", pay_state: "4" });
ok(r.status === 403, "forged feedback rejected");
await Promise.all([fb({ ...good, pay_state: "4" }), fb({ ...good, pay_state: "4" })]);
ok(paidUntil(sub.id) === paid, "duplicate paid feedback does not extend twice");
ok(evN("payment_completed") === 1 && evN("renewal_completed") === 0 && evN("payment_refunded") === 0, "duplicate paid notices add no payment event");
const receipt = sql("SELECT html FROM outbox WHERE subject LIKE '%결제가 확인%'");
ok(receipt.length === 1 && receipt[0].html.includes("9,900원") && receipt[0].html.includes(orderId.slice(0, 12)) && receipt[0].html.includes(`/manage/${sub.id}`), "payment receipt email sent once (not again on duplicate notice)");
await fb({ ...good, pay_state: "64" });
ok(days(paidUntil(sub.id)) === 7, "refund removes the 30 days");
await fb({ ...good, pay_state: "64" });
await fb({ ...good, pay_state: "4" });
ok(days(paidUntil(sub.id)) === 7, "repeated refund / late paid notice after refund change nothing");
ok(evN("payment_refunded") === 1 && evN("payment_completed") === 1 && sql("SELECT val FROM events WHERE name='payment_refunded'")[0].val === 9900, "payment_refunded recorded once; late paid notice after a refund adds nothing");
ok(sql("SELECT COUNT(*) AS n FROM outbox WHERE subject LIKE '%결제가 취소%'")[0].n === 1 && sql("SELECT COUNT(*) AS n FROM outbox WHERE subject LIKE '%결제가 확인%'")[0].n === 1, "refund notice email sent once, no second receipt after late paid notice");
{
  // 두 번째 결제는 재결제로 센다
  const o3 = new URL((await (await post("/api/order", { sub: sub.id, phone: "01012345678" })).json()).payurl).searchParams.get("order");
  await fb({ ...good, var1: o3, pay_state: "4" });
  ok(evN("renewal_completed") === 1 && evN("payment_completed") === 1 && days(paidUntil(sub.id)) === 37, "a second paid order of the same signup is recorded as renewal_completed");
}

// 8) 정정 공고가 나오면 이전 차수는 목록에서 빠진다
const raw = cctv.id.split("-")[0];
sql(`INSERT INTO bids (id,no,ord,kind,name,ntce_kind,clse_dt,ntce_dt,regions,first_seen,updated_at) SELECT '${raw}-001',no,'001',kind,name,'변경공고',clse_dt,ntce_dt,regions,first_seen,updated_at FROM bids WHERE id='${cctv.id}'`);
h = await page("/?q=CCTV");
ok(!h.includes(`/bid/${cctv.id}"`) && h.includes(`/bid/${raw}-001"`) && (await page("/bid/" + cctv.id)).includes("정정된 공고입니다"), "older revision hidden, detail points to latest");
sql(`DELETE FROM bids WHERE id='${raw}-001'`);

// 9) SEO · 수신 중단 · 체험 재사용 방지
// 마감 공고: 30일까지는 색인 유지(관련 공고로 안내), 그 뒤에는 색인 제외 + sitemap 에서 빠짐
{
  const nb = sql("SELECT id, dminstt, category, clse_dt FROM bids WHERE name LIKE '%노트북%'")[0], pr = sql("SELECT id, dminstt FROM bids WHERE name LIKE '%홍보영상%'")[0];
  sql(`UPDATE bids SET clse_dt='${kstStr(-5)}' WHERE id='${nb.id}'; UPDATE bids SET dminstt='${nb.dminstt}' WHERE id='${pr.id}';`);
  h = await page("/bid/" + nb.id);
  ok(h.includes("<b>마감된 공고입니다.</b> " + kstStr(-5).slice(0, 16) + "에 입찰이 마감되었습니다. 아래에서 비슷한 진행 중 공고를 확인하거나, 새 공고가 올라오면 메일로 받아보세요.") && h.includes(`<h2>${nb.dminstt}의 다른 진행 중 공고</h2>`) && h.includes(`/bid/${pr.id}"`) && h.includes('rel="canonical"') && !h.includes('content="noindex'), "recently closed bid: stays indexed, shows the closing time and the same agency's open bids");
  ok((await page("/sitemap-bids-1.xml")).includes(`/bid/${nb.id}<`), "recently closed bid stays in the sitemap");
  sql(`UPDATE bids SET clse_dt='${kstStr(-40)}' WHERE id='${nb.id}'; UPDATE bids SET dminstt='${pr.dminstt}' WHERE id='${pr.id}';`);
  h = await page("/bid/" + nb.id);
  ok(h.includes('content="noindex') && !h.includes('rel="canonical"') && !(await page("/sitemap-bids-1.xml")).includes(`/bid/${nb.id}<`), "bid closed 30+ days ago: noindex and dropped from the sitemap");
  // 관련 공고가 하나도 없으면 배너가 '아래에서 확인'을 약속하지 않는다
  sql(`UPDATE bids SET category='없는분류zz', dminstt='없는기관zz' WHERE id='${nb.id}'`);
  h = await page("/bid/" + nb.id);
  ok(h.includes("에 입찰이 마감되었습니다. 새 공고가 올라오면 메일로 받아보세요.") && !h.includes("다른 진행 중 공고</h2>") && !h.includes("<h2>비슷한 진행 중 공고</h2>"), "closed bid with no related bids: banner does not point to a list that is not there");
  sql(`UPDATE bids SET category='${nb.category}', dminstt='${nb.dminstt}' WHERE id='${nb.id}'`);
  sql(`UPDATE bids SET clse_dt='${nb.clse_dt}' WHERE id='${nb.id}'`);
}
h = await page("/sitemap.xml");
ok(h.includes("<sitemapindex") && h.includes("/sitemap-pages.xml</loc>") && h.includes("/sitemap-bids-1.xml</loc>") && !h.includes("sitemap-bids-2.xml") && !h.includes("/bid/"), "sitemap index lists the page sitemap and one bid sitemap");
const smBids = await page("/sitemap-bids-1.xml");
ok(smBids.includes(`/bid/${cctv.id}</loc><lastmod>`) && (smBids.match(/<url>/g) || []).length === sql("SELECT COUNT(*) AS n FROM bids WHERE ntce_kind <> '취소공고'")[0].n && (await get("/sitemap-bids-2.xml")).status === 404 && (await get("/sitemap-bids-0.xml")).status === 404, "bid sitemap lists every indexable bid; out-of-range parts are 404");
const smPages = await page("/sitemap-pages.xml");
const locs = [...smPages.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => { const u = new URL(m[1].replace(/&amp;/g, "&")); return u.pathname + u.search; });
ok(locs.includes("/") && locs.includes("/alerts") && locs.includes("/c") && locs.includes(`/kind/${E("공사")}`) && locs.includes(`/region/${E("부산")}`) && locs.includes(`/k/${E("청소")}`) && !locs.includes(`/k/${E("급식")}`) && !locs.some((x) => x.startsWith("/c/")) && smPages.includes("<lastmod>") && !smPages.includes("changefreq"), "page sitemap: only landing pages that have bids (empty keyword pages and thin categories left out), lastmod instead of changefreq");
for (const p of locs) {
  const res = await get(p), t = await res.text();
  if (res.status !== 200 || t.includes('content="noindex') || !t.includes('rel="canonical"')) ok(false, `sitemap url ${decodeURIComponent(p)} must be 200, indexable, with canonical`);
}
ok(locs.length >= 20, `every url in the page sitemap (${locs.length}) is 200, indexable and has a canonical`);
await page(`/unsubscribe/${sub.id}`);
ok(sql("SELECT COUNT(*) AS n FROM subs")[0].n === 1, "opening unsubscribe link alone does not delete");
const bye = await (await form(`/unsubscribe/${sub.id}`, { why: "nomatch" })).text();
ok(bye.includes("식별값은 1년간 보관합니다") && bye.includes("결제 기록(휴대폰 번호 포함)은 전자상거래법에 따라 5년간 보관한 뒤 삭제합니다") && !bye.includes("식별값만"), "unsubscribe notice tells a paying user that payment records are kept");
ok(sql("SELECT msg FROM logs WHERE area='unsub'").map((x) => x.msg).join() === "nomatch", "unsubscribe reason recorded as a code only");
{
  const u = sql("SELECT prop, val, src, cohort, vid FROM events WHERE name='unsubscribed'");
  ok(u.length === 1 && u[0].prop === "paid" && u[0].val === 2 && u[0].src === "direct" && u[0].vid === null && sql(`SELECT COUNT(*) AS n FROM events WHERE at LIKE '%${sub.id}%' OR src LIKE '%${sub.id}%' OR prop LIKE '%@%' OR src LIKE '%@%' OR land LIKE '%${sub.id}%'`)[0].n === 0, "unsubscribed event: stage (paid) and reason number only, no token or email in any event");
}
ok(sql("SELECT COUNT(*) AS n FROM subs")[0].n === 0 && sql("SELECT COUNT(*) AS n FROM outbox WHERE to_email='owner@example.com'")[0].n === 0, "unsubscribe deletes email and its send log");
await post("/api/subscribe", { ...input, email: "Owner+again@example.com" });
const again = sql("SELECT * FROM subs")[0];
{
  // 체험을 이미 쓴 주소: 확인 메일과 확인 화면이 체험을 약속하지 않고, 결제 후 시작된다고 미리 알린다
  const cmA = sql("SELECT html FROM outbox WHERE to_email='owner+again@example.com' AND subject LIKE '%이메일 확인 ·%'")[0].html, cpA = await page(`/confirm/${again.id}`);
  ok(cmA.includes("무료 체험을 이미 사용해서, 확인 뒤 결제해야 알림이 시작됩니다") && !cmA.includes("무료 체험</b>이 시작됩니다") && cmA.includes("한 건마다 따로 적용됩니다") && cpA.includes('id="confirm">이메일 확인하기</button>') && !cpA.includes("무료 체험 시작") && cpA.includes("무료 체험을 이미 사용했습니다") && cpA.includes(`href="/unsubscribe/${again.id}"`), "trial-used address: confirmation mail and confirm page do not promise a trial");
  ok((await page(`/manage/${again.id}`)).includes("이메일 주소가 삭제되며") && !(await page(`/manage/${again.id}`)).includes("주소이 삭제"), "manage page uses the right particle when no period is left");
}
await form(`/confirm/${again.id}`);
ok(!paidUntil(again.id), "no second free trial after unsubscribing (even with +alias)");
const am = sql("SELECT subject, html FROM outbox WHERE to_email='owner+again@example.com' AND subject NOT LIKE '%이메일 확인 ·%'");
ok(am.length === 1 && am[0].subject === "[입찰알리미] 확인 완료 · 결제 후 알림이 시작됩니다" && am[0].html.includes(`/manage/${again.id}#pay-card`) && am[0].html.includes("결제하고 알림 시작하기") && !am[0].html.includes("무료 체험은"), "trial-used address gets a different welcome mail (pay first), no trial date");
h = await page(`/manage/${again.id}`);
ok(h.includes("<h2>알림 시작하기</h2>") && h.includes("30일 이용권 결제 · 9,900원") && !h.includes("<h2>이용 기간 연장</h2>") && h.includes('id="pay"'), "pay card says start (not extend) when no period was ever given");
await form(`/unsubscribe/${"0".repeat(32)}`, { why: "price" });
ok(sql("SELECT COUNT(*) AS n FROM logs WHERE area='unsub'")[0].n === 1 && evN("unsubscribed") === 1, "no reason recorded when nothing was deleted");
{
  // 스냅샷 검사용: 어제 방문자 25명(그중 알림 페이지 5명), 91일 전 이벤트·봇 기록(정리 대상)
  const yd = kstStr(-1).slice(0, 10), old = kstStr(-91).slice(0, 10);
  sql(`WITH RECURSIVE c(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM c WHERE i<25) INSERT INTO events (at,day,name,vid,src,med,land) SELECT '${yd}T03:00:00.000Z','${yd}','site_visited','t'||i, CASE WHEN i<=15 THEN 'search.naver.com' ELSE 'direct' END, CASE WHEN i<=15 THEN 'organic' ELSE 'none' END, '/k/청소' FROM c; INSERT INTO events (at,day,name,vid) SELECT '${yd}T03:00:00.000Z','${yd}','alerts_viewed','t'||i FROM (WITH RECURSIVE c(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM c WHERE i<5) SELECT i FROM c); INSERT INTO events (at,day,name,vid) VALUES ('2020-01-01T00:00:00.000Z','${old}','site_visited','old1'); INSERT INTO crawls (day,bot,land,n) VALUES ('${old}','yeti','bid',9);`);
}
await cron("0 22 * * *");

// 10) 운영 감시: 검색어 집계와 일일 성과 스냅샷
ok(sql("SELECT n, hits FROM searches WHERE q='cctv'")[0].n >= 1, "search terms are counted");
const dailyRow = JSON.parse(sql("SELECT json FROM daily ORDER BY day DESC LIMIT 1")[0].json);
ok(dailyRow.bids_new >= 8 && dailyRow.subs_new >= 1 && Array.isArray(dailyRow.alerts), "daily metrics snapshot saved by morning job");
ok(dailyRow.unsub_reasons.length === 1 && dailyRow.unsub_reasons[0].msg === "nomatch" && dailyRow.unsub_reasons[0].n === 1 && dailyRow.subs_paused === 0, "daily record carries unsubscribe reasons and paused count");
{
  const d = dailyRow, f = d.funnel_7d;
  ok(f.visitors === 25 && f.alerts_viewed === 5 && f.r_visit_alerts === 20 && f.r_alerts_start === null && f.r_start_submit === null && f.submitted === 0 && d.funnel_28d.visitors === 25, "daily funnel covers closed days only (yesterday's 25 visitors, today's excluded); rates are null when the denominator is under 20");
  ok(d.cohort_confirm.rate === null && d.cohort_trial_paid.rate === null && d.cohort_trial_paid.confirmed_trial === 0 && d.cohort_trial_paid.pending === 1 && d.cohort_renewal.rate === null && d.orders_per_buyer === null, "cohort rates: today's trial signup is pending, never a 0% rate; small cohorts give null");
  ok(d.sources_28d[0].src === "search.naver.com" && d.sources_28d[0].med === "organic" && d.sources_28d[0].visitors === 15 && d.landings_7d[0].land === "/k/청소" && d.landings_7d[0].organic === 15, "daily record lists top sources and landing pages");
  ok(d.crawl_7d.googlebot.home === 2 && d.crawl_7d.yeti.sitemap === 1 && d.heard_28d.none === 1 && !("friend" in d.heard_28d), "daily record: crawler hits per bot and page type; self-reported source counts only current signups");
  ok(d.churn.unsub_7d.paid === 1 && d.churn.unsub_reasons_28d.nomatch === 1 && d.churn.unsub_reasons_28d.none === 0 && d.churn.trials_active === 0 && d.churn.trial_silent_share === null && d.track_check.ok === true && d.track_check.paid_orders === 2 && d.track_check.paid_events === 2 && !d.alerts.some((a) => a.includes("결제 이벤트")), "daily record: churn block counts the unsubscribe by stage and reason; paid events match paid orders");
  ok(evN("site_visited", " AND vid='old1'") === 0 && sql("SELECT COUNT(*) AS n FROM crawls WHERE n=9")[0].n === 0 && evN("site_visited", " AND vid='t1'") === 1, "cleanup purges events and crawl counts older than 90 days, keeps recent ones");
}
const bizPending = (await page("/")).includes("사업자 정보 등록 준비 중입니다");
ok((await page("/terms")).includes("운영자 정보 등록을 마치기 전에는 알림 신청과 결제를 받지 않습니다") === bizPending, "terms page says signups and payments are closed while the operator info is a placeholder");
ok(dailyRow.alerts.some((a) => a.includes("BIZ_INFO")) === bizPending, "missing business info is flagged to the operator (daily record), not shown as an operator note to visitors");
ok(sql("SELECT COUNT(*) AS n FROM logs WHERE level='error'")[0].n === 0, "no errors logged during the run");

// 11) 남용 방지: 본문 크기, 확인 메일 하루 총량, IP당 요청 횟수
{
  ok(sql("SELECT COUNT(*) AS n FROM rl WHERE k='old:x:1'")[0].n === 0 && sql("SELECT COUNT(*) AS n FROM rl")[0].n >= 1, "expired rate-limit rows are removed by the morning cleanup; current ones kept");
  const big = await post("/api/subscribe", { email: "big@example.com", keywords: "가".repeat(5000) });
  ok(big.status === 413 && sql("SELECT COUNT(*) AS n FROM subs WHERE email='big@example.com'")[0].n === 0, "oversized request body is rejected before any work");
  // Content-Length 없이(chunked) 보낸 큰 본문도 같은 한도에 걸린다
  const stream = new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode(JSON.stringify({ email: "big2@example.com", keywords: "가".repeat(5000) }))); c.close(); } });
  const chunked = await fetch(BASE + "/api/subscribe", { method: "POST", duplex: "half", headers: { "content-type": "application/json", "user-agent": UA }, body: stream });
  const bigForm = await get(`/unsubscribe/${"0".repeat(32)}`, { method: "POST", body: new URLSearchParams({ why: "x".repeat(6000) }) });
  ok(chunked.status === 413 && bigForm.status === 413 && sql("SELECT COUNT(*) AS n FROM subs WHERE email='big2@example.com'")[0].n === 0, "body cap also applies to chunked requests without content-length and to form posts");
  // 하루 총량: 확인 메일 60통이 이미 나갔다면 새 신청을 받지 않는다 (로그는 남기지 않음)
  sql("DELETE FROM rl"); // 앞 신청들이 같은 10분 안에 몰리면 IP당 횟수 제한(429)이 먼저 걸린다
  const nowIso = new Date().toISOString();
  sql(`WITH RECURSIVE c(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM c WHERE i<60) INSERT INTO outbox (to_email,subject,html,status,created_at) SELECT 'cap'||i||'@example.com','[입찰알리미] 이메일 확인 · 버튼을 눌러야 알림이 시작됩니다','','mock','${nowIso}' FROM c`);
  const capped = await post("/api/subscribe", { email: "late@example.com", keywords: "청소" });
  ok(capped.status === 503 && (await capped.json()).error.includes("잠시 후 다시") && sql("SELECT COUNT(*) AS n FROM subs WHERE email='late@example.com'")[0].n === 0 && sql("SELECT COUNT(*) AS n FROM outbox WHERE to_email='late@example.com'")[0].n === 0, "daily cap on confirmation emails: no new signup row, no mail");
  sql("DELETE FROM outbox WHERE to_email LIKE 'cap%@example.com'");
  // IP당 횟수: 10분에 10번까지. 시간 칸이 바뀌는 순간에 걸려도 통과하도록 21번 보낸다
  sql("DELETE FROM rl");
  const codes = [];
  for (let i = 0; i < 21; i++) codes.push((await post("/api/subscribe", { email: "not-an-email", keywords: "x" })).status);
  ok(codes.slice(0, 10).every((c) => c === 400) && codes.includes(429) && codes.every((c) => c === 400 || c === 429), "subscribe is rate limited per IP: first 10 in a window pass, then 429");
  const rl = sql("SELECT k, n FROM rl");
  ok(rl.length >= 1 && rl.every((x) => /^sub:[0-9a-f]{24}:\d+$/.test(x.k)) && (await get("/")).status === 200 && (await post(`/api/sub/${"0".repeat(32)}`, { keywords: "x" })).status === 404, "rate limit stores only a keyed hash of the address; pages and other routes are not limited");
  sql("DELETE FROM rl WHERE exp < '9999'");
  ok(sql("SELECT COUNT(*) AS n FROM logs WHERE level='error'")[0].n === 0, "abuse limits log no errors");
}

console.log(`ALL PASSED (${passed})`);
