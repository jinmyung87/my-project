// [WS0] src/layout.js: 머리말 링크, CSRF 토큰, 광고, 스크립트 확장
import { test } from "node:test";
import assert from "node:assert/strict";
import { layout } from "../../src/layout.js";
import { messagePage, layout as reexported } from "../../src/pages.js";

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

test("escapes title", () => {
  assert.ok(layout(base, { title: "<img src=x onerror=alert(1)>", body: "" }).includes("<title>&lt;img src=x onerror=alert(1)&gt;</title>"));
});
