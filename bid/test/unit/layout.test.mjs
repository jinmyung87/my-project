// [WS0] src/layout.js: 머리말 링크, CSRF 토큰, 광고, 스크립트 확장
import { test } from "node:test";
import assert from "node:assert/strict";
import { layout } from "../../src/layout.js";
import { messagePage, layout as reexported, quickLinks, alertGets, ALERT_GETS } from "../../src/pages.js";

const base = { ORIGIN: "https://ai-bidscan.com", SITE_URL: "https://ai-bidscan.com", ADSENSE_CLIENT: "ca-pub-1" };
const nav = (h) => /<nav aria-label="주 메뉴">(.*?)<\/nav>/.exec(h)[1];

test("pages.js re-exports layout from layout.js", () => assert.equal(reexported, layout));

test("guest: no login link until a provider is configured; free-start pill kept", () => {
  const h = messagePage(base, "t", "<p>x</p>");
  assert.ok(!nav(h).includes("/login"));
  assert.ok(nav(h).includes('<a class="pill" href="/alerts">무료로 시작</a>'));
  assert.ok(nav(layout({ ...base, KAKAO_REST_KEY: "k" }, { title: "t", body: "" })).includes('<a href="/login" rel="nofollow">로그인</a>'));
  assert.ok(nav(layout({ ...base, GOOGLE_CLIENT_ID: "g" }, { title: "t", body: "" })).includes("/login"));
  assert.ok(!h.includes("data-csrf"));
});

test("logged in: 내 정보 / 관리 links, data-csrf escaped, no ads even if requested", () => {
  const user = { id: 1, provider: "kakao", provider_id: "1", csrf: '"><script>x</script>', isAdmin: false };
  const h = layout({ ...base, USER: user }, { title: "t", body: "", ads: true });
  assert.ok(nav(h).includes('<a class="pill" href="/me" rel="nofollow">내 정보</a>') && !nav(h).includes("/admin") && !nav(h).includes("/login"));
  assert.ok(h.includes('<body data-csrf="&quot;&gt;&lt;script&gt;x&lt;/script&gt;">'));
  assert.ok(!h.includes("adsbygoogle"));
  const a = layout({ ...base, USER: { ...user, csrf: "c", isAdmin: true } }, { title: "t", body: "" });
  assert.ok(nav(a).includes('<a href="/admin" rel="nofollow">관리</a>'));
  assert.ok(layout(base, { title: "t", body: "" }).includes("adsbygoogle"), "guests still get ads when configured");
});

test("extra scripts: same-origin paths only, extraCss appended", () => {
  const h = layout(base, { title: "t", body: "", scripts: ["/me.js", "//evil.com/x.js", "https://evil.com/x.js", "/a\"b.js", "/app.js"], extraCss: ".x{color:red}" });
  assert.ok(h.includes('<script src="/me.js" defer></script>'));
  assert.ok(!h.includes("evil.com") && !h.includes('a"b') && (h.match(/src="\/app\.js"/g) || []).length === 1);
  assert.ok(h.includes(".x{color:red}</style>"));
});

test("footer: analysis links only when that page has data (env.HAS)", () => {
  const foot = (h) => /<footer>(.*?)<\/footer>/s.exec(h)[1];
  const none = foot(layout(base, { title: "t", body: "" }));
  assert.ok(!none.includes("/agencies") && !none.includes("/concentration"));
  assert.ok(none.includes('<a href="/c">분류별</a> · <a href="/tools/bid-calc">하한가 계산기</a> · <a href="/alerts">맞춤 알림</a>'));
  const has = (o) => ({ ...base, HAS: { src: {}, ev: {}, agencies: false, concentration: false, stats: false, awards: false, ...o } });
  const a = foot(layout(has({ agencies: true }), { title: "t", body: "" }));
  assert.ok(a.includes('<a href="/agencies">발주기관</a>') && !a.includes("/concentration"));
  const c = foot(layout(has({ agencies: true, concentration: true }), { title: "t", body: "" }));
  assert.ok(c.includes('<a href="/c">분류별</a> · <a href="/agencies">발주기관</a> · <a href="/concentration">수주 집중도</a> · <a href="/tools/bid-calc">하한가 계산기</a> · <a href="/alerts">맞춤 알림</a>'));
});

test("home shortcuts and the /alerts benefit list follow env.HAS", () => {
  const has = (o) => ({ ...base, HAS: { src: {}, ev: {}, agencies: false, concentration: false, stats: false, awards: false, ...o } });
  assert.equal(quickLinks(base), '<a href="/ai-proposal">AI 제안서 초안</a>');
  const q = quickLinks(has({ src: { lh: true, bizinfo: true }, ev: { renotice: true }, stats: true }));
  assert.ok(q.includes('href="/?ev=renotice"') && !q.includes("ev=nobid"));
  assert.ok(q.includes('href="/?src=lh"') && q.includes('href="/?src=bizinfo"') && !q.includes("src=d2b") && !q.includes("src=kogas"));
  assert.ok(q.includes('href="/stats"'));
  const g0 = alertGets(base), g1 = alertGets(has({ agencies: true }));
  assert.ok(!g0.includes("발주기관") && g1.includes('<a href="/agencies">경쟁 적은 기관 찾기</a>'));
  assert.equal((g0.match(/<li>/g) || []).length, ALERT_GETS.filter((g) => !g.need).length);
  // 문구 규칙: 추정·계산 항목은 참고용이라고 적고, 예측·추천·낙찰 확률 같은 말은 쓰지 않는다
  assert.doesNotMatch(g1, /예측|추천|낙찰 확률|보장/);
  for (const g of ALERT_GETS.filter((x) => /판별|계산기|목록/.test(x.html))) assert.match(g.html, /참고용/, g.html);
});

test("escapes title", () => {
  assert.ok(layout(base, { title: "<img src=x onerror=alert(1)>", body: "" }).includes("<title>&lt;img src=x onerror=alert(1)&gt;</title>"));
});
