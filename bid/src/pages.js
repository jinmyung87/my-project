// 서버 렌더링 HTML (검색엔진에 잘 잡히도록 공고·분류·지역마다 정적 URL)
import { esc, won, dday, kstNowStr, KIND_LIST, REGIONS, shortRegion, bizInfo, iga } from "./util.js";
import { bidRowHtml } from "./alerts.js";

// 색인용 키워드 페이지(/k/키워드)와 홈의 바로가기. 입찰이 잦은 업종 위주.
export const SEED_KEYWORDS = ["청소", "방역", "시설관리", "경비", "CCTV", "홈페이지", "소프트웨어", "인쇄", "급식", "조경", "도장", "전기", "소방", "통신", "폐기물", "측량"];

const CSS = `
:root{color-scheme:light;--ink:#141c26;--sub:#4a5563;--muted:#5f6b7a;--navy:#16324f;--link:#1a55a3;--seal:#b3261e;--ok:#17703c;--bg:#f4f5f7;--surface:#fff;--raised:#eef1f4;--line:#d9dee5;--field:#768190;--r1:4px;--r2:6px;--r3:8px}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%;-webkit-tap-highlight-color:rgba(22,50,79,.12);scroll-behavior:smooth}
[id]{scroll-margin-top:16px}
body{margin:0;font-family:-apple-system,BlinkMacSystemFont,"Pretendard","Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif;background:var(--bg);color:var(--ink);line-height:1.6;word-break:keep-all;overflow-wrap:anywhere}
a{color:var(--link);text-underline-offset:.18em}
a:hover{text-decoration-thickness:2px}
:focus-visible{outline:3px solid var(--link);outline-offset:2px}
.cta :focus-visible{outline-color:#fff}
a,button,summary,select,label{touch-action:manipulation}
.skip{position:absolute;left:-999px}.skip:focus{left:8px;top:8px;background:#fff;padding:8px 12px;border-radius:var(--r2);z-index:9}
.sr,.bid-amt .lbl{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
header.top{background:var(--surface);color:var(--navy);border-bottom:2px solid var(--navy)}
header.top .in{max-width:1000px;margin:0 auto;padding:12px 16px;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
header.top a{color:var(--navy);text-decoration:none}
.logo{display:inline-flex;align-items:center;gap:8px;font-weight:800;font-size:1.18rem;letter-spacing:-.01em}
.logo svg{width:28px;height:28px;flex:none}
nav{display:flex;align-items:center;gap:4px;flex-wrap:wrap}
nav a{display:inline-block;padding:8px 10px;font-size:.875rem;border-radius:var(--r2)}
nav a:hover{background:var(--raised)}
header.top nav a.pill{background:var(--navy);color:#fff;font-weight:700;padding:8px 14px;border-radius:var(--r2);margin-left:4px}
header.top nav a.pill:hover{background:#0f2439}
main{max-width:1000px;margin:0 auto;padding:16px}
.card{background:var(--surface);border:1px solid var(--line);border-radius:var(--r3);padding:20px;margin-bottom:16px}
h1{font-size:1.5rem;line-height:1.3;margin:0 0 8px;letter-spacing:-.02em}
h2{font-size:1.12rem;color:var(--navy);margin:0 0 12px;letter-spacing:-.01em}
h3{font-size:1rem;margin:0 0 6px}
p{margin:.5em 0}
input:not([type=checkbox]),select{padding:11px 12px;font-size:1rem;border:1px solid var(--field);border-radius:var(--r2);width:100%;background:#fff;color:var(--ink);min-height:46px;font-family:inherit}
input:not([type=checkbox]):focus-visible,select:focus-visible{outline-offset:0;border-color:var(--link)}
input[type=checkbox]{accent-color:var(--navy)}
::placeholder{color:#6b7785}
label{display:block;font-size:.88rem;font-weight:600;margin:12px 0 4px}
.hint{display:block;font-weight:400;color:var(--sub);font-size:.82rem}
.req{color:var(--seal)}
fieldset.chk{border:0;padding:0;margin:12px 0 0}fieldset.chk legend{font-size:.88rem;font-weight:600;margin-bottom:4px;padding:0}
.ck{display:inline-flex;align-items:center;gap:6px;font-weight:400;margin:0 16px 0 0;min-height:36px;font-size:.95rem}
.ck input{width:18px;height:18px;margin:0;flex:none}
.two{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.btn{display:inline-flex;align-items:center;justify-content:center;background:var(--navy);color:#fff;font-weight:700;padding:11px 20px;min-height:44px;border-radius:var(--r2);border:1px solid var(--navy);text-decoration:none;font-size:1rem;cursor:pointer;white-space:nowrap;font-family:inherit;line-height:1.3}
.btn:hover{background:#0f2439;border-color:#0f2439}
.btn:active{transform:translateY(1px)}
.btn[disabled]{opacity:.6;cursor:progress;transform:none}
.btn.ghost{background:#fff;color:var(--navy)}.btn.ghost:hover{background:var(--raised)}
.btn.danger{background:#fff;color:var(--seal);border-color:var(--seal)}.btn.danger:hover{background:#fdecea}
.btn.big{padding:13px 28px;font-size:1.0625rem}
.btn,.chip,nav a,.bid,.sort>*{transition:background-color .12s,border-color .12s,color .12s}
.hero{padding:24px 0 8px;margin-bottom:16px}
.hero h1{font-size:1.75rem;color:var(--navy);max-width:22em;text-wrap:balance}
.hero .lead{font-size:1rem;color:var(--sub);margin:0 0 16px;max-width:40em}
.search{background:var(--surface);border:1px solid var(--line);border-radius:var(--r3);padding:4px 16px 16px;display:grid;grid-template-columns:2fr 1fr 1fr auto;gap:12px;align-items:end}
.search label{margin-top:8px}
.statline{display:flex;flex-wrap:wrap;row-gap:4px;margin:12px 0 0;font-size:.875rem;color:var(--sub)}
.statline>*{padding:0 12px;border-left:1px solid var(--line);color:inherit;text-decoration:none}
.statline>*:first-child{padding-left:0;border-left:0}
.statline b{font-size:1rem;color:var(--ink);font-variant-numeric:tabular-nums}
.statline b.hot{color:var(--seal)}
.statline a:hover{text-decoration:underline}
.chips{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin:0 0 16px}
.chips .lbl{font-size:.85rem;color:var(--sub);font-weight:600;margin-right:4px}
.chip{display:inline-block;padding:6px 12px;border-radius:var(--r2);background:#fff;border:1px solid var(--line);color:var(--navy);text-decoration:none;font-size:.88rem}
.chip:hover,.chip.on{background:var(--navy);color:#fff;border-color:var(--navy)}
.listhead{display:flex;align-items:center;gap:8px 12px;flex-wrap:wrap;margin-bottom:8px}
.listhead h2{margin:0}
.sort{display:inline-flex;margin-left:auto;border:1px solid var(--line);border-radius:var(--r2);overflow:hidden;font-size:.875rem}
.sort>*{display:inline-flex;align-items:center;min-height:36px;padding:0 12px;text-decoration:none;color:var(--sub);border-left:1px solid var(--line)}
.sort>*:first-child{border-left:0}
.sort b{background:var(--navy);color:#fff;font-weight:700}
.sort a:hover{background:var(--raised)}
.sort a:focus-visible{outline-offset:-3px}
.bid,.bid-head{display:grid;grid-template-columns:minmax(0,1fr) 7rem 8.5rem;column-gap:16px}
.bid-head{padding:8px;font-size:.8125rem;color:var(--muted);border-bottom:1px solid var(--ink)}
.bid-head span+span{text-align:right}
.bid{padding:12px 8px;border-bottom:1px solid var(--line);text-decoration:none;color:inherit;align-items:center}
.bid:last-of-type{border-bottom:0}.bid:hover{background:var(--raised)}.bid:hover .t{text-decoration:underline}
.bid .t{font-weight:700;color:var(--navy);font-size:1rem;line-height:1.45;margin:2px 0;text-wrap:pretty}
.bid:visited .t{color:#5a4b78}
.bid-amt{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}
.bid-due{display:flex;flex-direction:column;align-items:flex-end;gap:2px;white-space:nowrap;font-variant-numeric:tabular-nums}
.meta{font-size:.875rem;color:var(--muted)}
.tag{display:inline-block;font-size:.8125rem;font-weight:700;color:var(--sub);border:1px solid var(--line);border-radius:var(--r1);padding:0 6px;margin-right:8px;text-decoration:none}
.dd{display:inline-block;min-width:3.2em;text-align:center;padding:0 6px;border:1.5px solid var(--line);border-radius:var(--r1);font-size:.8125rem;font-weight:700;line-height:1.5;color:var(--sub);background:#fff;font-variant-numeric:tabular-nums}
.dd.hot{border-color:var(--seal);color:var(--seal)}
.dd.today{background:var(--seal);border-color:var(--seal);color:#fff}
.dd.end{color:var(--muted);border-style:dashed}
.dd.lg{font-size:1rem;padding:2px 10px}
.pager{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:14px;font-size:.92rem}
table.kv{width:100%;border-collapse:collapse}table.kv th{width:32%;text-align:left;background:var(--raised);font-weight:600}
table.kv th,table.kv td{padding:10px;border-bottom:1px solid var(--line);font-size:.94rem;vertical-align:top}
.sum{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:8px;margin:12px 0 16px}
.sum>div{background:var(--raised);border-radius:var(--r2);padding:12px}.sum span{display:block;font-size:.8rem;color:var(--sub)}.sum b{display:block;font-size:1.08rem}
.crumb{font-size:.85rem;color:var(--sub);margin:0 0 10px}.crumb a{color:var(--sub)}
.cta{background:var(--navy);color:#fff;border:0;display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap}
.cta h2{color:#fff;margin:0 0 4px}.cta p{margin:0;color:#c9d3df}
.cta .fine{font-size:.8125rem;margin-top:8px}
.cta .btn{background:#fff;color:var(--navy);border-color:#fff}.cta .btn:hover{background:var(--raised)}
.steps{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;counter-reset:s}
.step{background:var(--raised);border:1px solid var(--line);border-radius:var(--r2);padding:16px;counter-increment:s}
.step::before{content:counter(s);display:inline-flex;width:28px;height:28px;border-radius:50%;background:var(--navy);color:#fff;font-weight:800;align-items:center;justify-content:center;margin-bottom:8px}
.step p{margin:0;font-size:.92rem;color:var(--sub)}
.feat{list-style:none;padding:0;margin:10px 0 0}.feat li{padding:4px 0 4px 26px;position:relative}
.feat li::before{content:"";position:absolute;left:4px;top:12px;width:10px;height:6px;border:solid var(--ok);border-width:0 0 2.5px 2.5px;transform:rotate(-45deg)}
.split{display:grid;grid-template-columns:1.05fr 1fr;gap:16px;align-items:start}
.price{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap}.price b{font-size:2rem;letter-spacing:-.02em}.price span{color:var(--sub)}
.mail{border:1px solid var(--line);border-radius:var(--r3);overflow:hidden;background:#fff}
.mail .bar{background:var(--raised);padding:10px 14px;font-size:.85rem;color:var(--sub);border-bottom:1px solid var(--line)}
.mail .bar b{color:var(--ink);display:block;font-size:.95rem}.mail .body{padding:6px 14px 12px}
details.more{margin-top:14px}details.more summary{cursor:pointer;font-size:.9rem;font-weight:600;color:var(--link);padding:8px 0}
details.faq{border-bottom:1px solid var(--line);padding:12px 2px}details.faq:last-child{border-bottom:0}
details.faq summary{font-weight:700;cursor:pointer;list-style:none;display:flex;justify-content:space-between;gap:10px}
details.faq summary::-webkit-details-marker{display:none}details.faq summary::after{content:"+";color:var(--sub);font-weight:400;font-size:1.2rem;line-height:1}
details.faq[open] summary::after{content:"−"}details.faq p{color:var(--sub);margin:.6em 0 0}
.notice{padding:12px 14px;border-radius:var(--r2);margin:0 0 12px;font-size:.95rem;border:1px solid var(--line);background:var(--raised)}
.notice.ok{background:#eaf6ee;border-color:#b9dfc5;color:#14532d}.notice.err{background:#fdecea;border-color:#f3bcb6;color:#8a1c12}.notice.warnbox{background:#fff8e1;border-color:#f1d27a;color:#6b4a00}
.notice:empty{padding:0;border:0;margin:0;background:none}
.muted{color:var(--sub);font-size:.88rem}.ok{color:var(--ok);font-weight:700}.warn{color:var(--seal);font-weight:700}
.links a{display:inline-block;margin:0 10px 6px 0;font-size:.92rem}
.legal h2{margin-top:6px}.legal h3{margin-top:14px;color:var(--navy)}.legal p,.legal li{font-size:.94rem}
footer{max-width:1000px;margin:0 auto;font-size:.84rem;color:var(--sub);line-height:1.75;padding:20px 16px 44px;border-top:1px solid var(--line)}
footer a{color:var(--navy)}footer .biz span{display:inline-block;margin-right:12px}
.ad-slot{margin:16px 0}
.unit{display:flex;align-items:center;border:1px solid var(--field);border-radius:var(--r2);background:#fff}
.unit input{border:0;background:none;text-align:right;font-variant-numeric:tabular-nums;min-width:0}
.unit input:focus-visible{outline:0}
.unit:focus-within{outline:3px solid var(--link);outline-offset:0}
.unit>span{padding:0 12px 0 4px;color:var(--sub);white-space:nowrap}
[aria-invalid=true]{border-color:var(--seal)!important;box-shadow:inset 0 0 0 1px var(--seal)}
.unit:has([aria-invalid=true]){border-color:var(--seal)}
@media(max-width:760px){
  .search{grid-template-columns:1fr 1fr}.search .q,.search .go{grid-column:1/-1}.search .go .btn{width:100%}
  .split,.steps{grid-template-columns:1fr}.hero{padding:16px 0 4px}.hero h1{font-size:1.375rem}
  main{padding:12px 0}
  main>:not(.card):not(.split){margin-left:12px;margin-right:12px}
  .card{border-left:0;border-right:0;border-radius:0;padding:16px 12px;margin-bottom:8px}
  .split{gap:8px}
  main>.chips{margin-left:0;margin-right:0;padding:0 12px 4px;flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none}
  .chips::-webkit-scrollbar{display:none}
  .chips>*{flex:none}
  .chip{min-height:40px;display:inline-flex;align-items:center}
  .ck{min-height:44px}
  h1{font-size:1.375rem}
  .bid-head{display:none}
  .bid{grid-template-columns:1fr auto;row-gap:6px;padding:12px 0}
  .bid-main{grid-column:1/-1}
  .bid-amt{text-align:left}.bid-amt .lbl{position:static;width:auto;height:auto;clip-path:none;font-size:.8125rem;color:var(--muted)}
  .bid-due{flex-direction:row;align-items:center;gap:8px}
  .sort{margin-left:0;width:100%}.sort>*{flex:1;justify-content:center;min-height:44px}
  table.kv th{width:36%}nav a{padding:8px 8px}
}
@media(max-width:520px){nav a.opt{display:none}.logo{font-size:1.0625rem}header.top .in{flex-wrap:nowrap;padding:8px 12px}}
@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}*,*::before,*::after{transition:none!important}}`;

// 파비콘: /favicon.svg 로 제공한다 (검색 결과에 표시되려면 가져갈 수 있는 주소여야 한다)
export const FAVICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="#16324f"/><path d="M9 21V14a7 7 0 0114 0v7z" fill="#ffc93c"/><rect x="7" y="21" width="18" height="2.6" rx="1.3" fill="#ffc93c"/><circle cx="16" cy="25.6" r="1.9" fill="#fff"/></svg>`;
const LOGO = `<svg viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="7" fill="#16324f"/><path d="M9 21V14a7 7 0 0114 0v7z" fill="#ffc93c"/><rect x="7" y="21" width="18" height="2.6" rx="1.3" fill="#ffc93c"/><circle cx="16" cy="25.6" r="1.9" fill="#fff"/></svg>`;

const ldJson = (obj) => `<script type="application/ld+json">${JSON.stringify(obj).replace(/</g, "\\u003c")}</script>`;

export function layout(env, { title, desc = "", body, canonical = "", noindex = false, ads = true, jsonld = null }) {
  const b = bizInfo(env), origin = env.ORIGIN || "";
  const adsTag = ads && env.ADSENSE_CLIENT
    ? `<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${esc(env.ADSENSE_CLIENT)}" crossorigin="anonymous"></script>` : "";
  const url = canonical ? origin + canonical : "";
  const bizHtml = b.placeholder
    ? `<span>사업자 정보 등록 준비 중입니다. 등록 전에는 결제를 받지 않습니다.</span>`
    : [["상호", b.name], ["대표", b.owner], ["사업자등록번호", b.regno], ["통신판매업신고", b.mailorder], ["주소", b.addr]]
        .filter(([, v]) => v).map(([k, v]) => `<span>${k} ${esc(v)}</span>`).join("")
      + (b.email ? `<span>문의 <a href="mailto:${esc(b.email)}">${esc(b.email)}</a></span>` : "") + (b.tel ? `<span>전화 ${esc(b.tel)}</span>` : "");
  return `<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(desc)}">
${url ? `<link rel="canonical" href="${esc(url)}"><meta property="og:url" content="${esc(url)}">` : ""}${noindex ? '<meta name="robots" content="noindex,follow">' : ""}
<meta property="og:type" content="website"><meta property="og:site_name" content="입찰알리미"><meta property="og:locale" content="ko_KR">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}">${origin ? `<meta property="og:image" content="${esc(origin)}/og.png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image">` : ""}
<meta name="theme-color" content="#ffffff"><meta name="color-scheme" content="light"><link rel="icon" href="/favicon.svg" type="image/svg+xml">
${env.NAVER_VERIFY ? `<meta name="naver-site-verification" content="${esc(env.NAVER_VERIFY)}">` : ""}${env.GOOGLE_VERIFY ? `<meta name="google-site-verification" content="${esc(env.GOOGLE_VERIFY)}">` : ""}
<style>${CSS}</style>${adsTag}${jsonld ? ldJson(jsonld) : ""}</head><body>
<a class="skip" href="#main">본문으로 건너뛰기</a>
<header class="top"><div class="in"><a class="logo" href="/" translate="no">${LOGO}입찰알리미</a>
<nav aria-label="주 메뉴"><a href="/">공고 검색</a><a class="opt" href="/alerts#how">이용 방법</a><a class="opt" href="/alerts#price">요금</a><a class="pill" href="/alerts">무료로 시작</a></nav></div></header>
<main id="main">${body}</main>
<footer><div>공공데이터포털의 조달청 나라장터 입찰공고정보를 이용합니다. 입찰 참가 전 반드시 나라장터 원문 공고를 확인하세요.</div>
<div class="biz">${bizHtml}</div>
<div>${KIND_LIST.map((k) => `<a href="/kind/${encodeURIComponent(k)}">${k}</a>`).join(" · ")} · <a href="/c">분류별</a> · <a href="/alerts">맞춤 알림</a></div>
<div><a href="/terms">이용약관</a> · <a href="/terms#refund">환불정책</a> · <a href="/terms#privacy">개인정보처리방침</a></div></footer>
</body></html>`;
}

const adSlot = (env) => env.ADSENSE_CLIENT
  ? `<div class="ad-slot"><ins class="adsbygoogle" style="display:block" data-ad-client="${esc(env.ADSENSE_CLIENT)}" data-ad-slot="${esc(env.ADSENSE_SLOT || "")}" data-ad-format="auto" data-full-width-responsive="true"></ins><script>(adsbygoogle=window.adsbygoogle||[]).push({});</script></div>` : "";

function ddBadge(clse, big = false) {
  const d = dday(clse);
  if (!d) return "";
  const cls = d === "마감" ? "end" : d === "오늘 마감" ? "today" : /^D-[1-3]$/.test(d) ? "hot" : "";
  return `<span class="dd${cls ? " " + cls : ""}${big ? " lg" : ""}">${d}</span>`;
}

// 목록 머리줄: 금액·마감 열을 고정해 세로로 비교할 수 있게 한다 (좁은 화면에서는 숨김)
const BID_HEAD = `<div class="bid-head" aria-hidden="true"><span>공고</span><span>추정가격</span><span>마감</span></div>`;
const bidList = (rows) => (rows.length ? BID_HEAD + rows.map(bidListItem).join("") : "");

export function bidListItem(b) {
  return `<a class="bid" href="/bid/${encodeURIComponent(b.id)}">
    <div class="bid-main">
      <div class="meta"><span class="tag">${esc(b.kind)}</span>${esc(b.dminstt || b.org)}${b.contract_method ? ` · ${esc(b.contract_method)}` : ""}${b.ntce_kind && b.ntce_kind !== "등록공고" ? ` · <b>${esc(b.ntce_kind)}</b>` : ""}</div>
      <div class="t">${esc(b.name)}</div>
      <div class="meta">${b.regions ? `참가 지역 ${esc(b.regions)}` : "지역 제한 없음"}${b.category ? ` · ${esc(b.category)}` : ""}</div>
    </div>
    <div class="bid-amt"><span class="lbl">추정가격 </span><b>${won(b.presmpt)}</b></div>
    <div class="bid-due">${ddBadge(b.clse_dt)}<span class="meta">${b.clse_dt ? `${esc(b.clse_dt.slice(5, 16))} 마감` : "마감일 원문 확인"}</span></div>
  </a>`;
}

const SORTS = { new: "최신순", clse: "마감 임박순", amt: "금액 큰순" };
const n = (v) => Number(v || 0).toLocaleString("ko-KR");
const priceLine = (price, payDays = 30, trial = 7) => `${trial}일 무료 · 카드 등록 없음 · 이후 ${payDays}일 ${n(price)}원 · 자동결제 없음`;

export function homePage(env, { q, kind, region, category, sort, page, rows, total, lastSync, stats, price, perPage, maxPage, landing, ltype = "", agg = null, topCats = [] }) {
  const filtered = !!(q || kind || region || category);
  const subject = [region, category || q, kind].filter(Boolean).join(" ");
  // 지역 고정 주소는 '그 지역 업체가 참가할 수 있는 공고'(지역 제한 없는 공고 포함)이므로 제목도 그렇게 쓴다
  const isRegion = ltype === "region";
  const h1 = isRegion ? `${esc(region)} 업체가 참가할 수 있는 입찰공고` : filtered ? `${esc(subject)} 입찰공고` : "나라장터 입찰공고, 우리 회사 것만 골라 보세요";
  const lead = isRegion
    ? `${esc(region)} 소재 업체가 참가할 수 있는 진행 중 나라장터 공고 ${n(total)}건입니다. 조건을 저장하면 새 공고를 매일 아침 메일로 받아볼 수 있습니다.`
    : filtered
    ? `진행 중인 ${esc(subject)} 관련 나라장터 공고 ${n(total)}건입니다. 조건을 저장하면 새 공고를 매일 아침 메일로 받아볼 수 있습니다.`
    : "물품·용역·공사 공고를 매시간 모읍니다. 키워드·지역·금액만 정해 두면, 조건에 맞는 새 공고만 매일 아침 7시 메일로 보내드립니다.";
  // 고정 주소의 현재 위치: 화면 표시와 구조화 데이터(BreadcrumbList)가 같은 단계를 쓴다
  const here = ltype === "kind" ? kind : isRegion ? region : ltype === "k" ? q : category;
  const trail = !ltype ? [] : [["공고 검색", "/"], ...(ltype === "c" ? [["분류별", "/c"]] : []), [here, ""]];
  const crumb = trail.length ? `<nav class="crumb" aria-label="현재 위치">${trail.map(([t, href]) => href ? `<a href="${href}">${esc(t)}</a>` : `<span>${esc(t)}</span>`).join(" › ")}</nav>` : "";
  // 고정 주소 1쪽에만 보이는 현황: 이 사이트가 직접 집계한 수치
  const A = agg ? { closing: agg.closing || 0, week: agg.week || 0, restricted: agg.restricted || 0, s: agg.s || 0, m: agg.m || 0, l: agg.l || 0 } : null;
  const amtLine = A ? `추정가격 1억 원 미만이 ${n(A.s)}건, 1억~10억 원이 ${n(A.m)}건, 10억 원 이상이 ${n(A.l)}건입니다.` : "";
  const statText = !A ? "" : ltype === "kind"
    ? `나라장터에서 진행 중인 ${esc(kind)} 입찰공고는 ${n(total)}건입니다. 이 가운데 ${n(A.closing)}건이 48시간 안에 마감되고, 최근 7일 동안 ${n(A.week)}건이 새로 올라왔습니다. ${amtLine}`
    : isRegion
    ? `${esc(region)}에 있는 업체가 참가할 수 있는 진행 중 공고는 ${n(total)}건입니다. ${A.restricted > 0
        ? `이 가운데 ${n(A.restricted)}건은 참가 지역에 ${esc(region)}${iga(region)} 들어 있는 지역제한 공고이고, 나머지는 지역 제한이 없는 공고입니다.`
        : "모두 지역 제한이 없는 공고입니다."} ${amtLine}`
    : ltype === "k"
    ? `공고명·분류·수요기관에 '${esc(q)}' 단어가 들어간 진행 중 공고는 ${n(total)}건입니다. ${amtLine}`
    : `조달 분류가 '${esc(category)}'인 진행 중 공고는 ${n(total)}건입니다. ${amtLine}`;
  const statBlock = A && landing && page === 1 && total > 0 ? `<section class="card" id="status">
    <h2>${esc(here)} 공고 현황${lastSync ? ` <span class="muted">${esc(lastSync)} 기준</span>` : ""}</h2>
    <div class="sum"><div><span>진행 중</span><b>${n(total)}건</b></div><div><span>48시간 안 마감</span><b>${n(A.closing)}건</b></div><div><span>최근 7일 신규</span><b>${n(A.week)}건</b></div><div><span>1억 원 미만</span><b>${n(A.s)}건</b></div></div>
    <p style="margin:0">${statText}</p>
    ${topCats.length ? `<p class="links" style="margin:10px 0 0"><span class="muted">많이 나오는 분류</span> ${topCats.map((c) => `<a href="/c/${encodeURIComponent(c.category)}">${esc(c.category)} <span class="muted">${n(c.n)}건</span></a>`).join("")}</p>` : ""}
  </section>` : "";
  // 페이지 주소: 고정 주소(landing)는 그 주소를, 아니면 "/" 에 조건을 붙인다
  const qs = (over = {}) => {
    const v = { q: landing ? "" : q, kind: landing ? "" : kind, region: landing ? "" : region, sort: sort === "new" ? "" : sort, page: "", ...over };
    const s = Object.entries(v).filter(([, x]) => x).map(([k, x]) => `${k}=${encodeURIComponent(x)}`).join("&");
    return `${landing || "/"}${s ? `?${s}` : ""}`;
  };
  // 검색 조건(키워드·지역·구분)을 알림 신청 폼으로 그대로 넘긴다
  const aq = new URLSearchParams();
  if (q || category) aq.set("q", q || category);
  if (region) aq.set("region", region);
  if (kind) aq.set("kind", kind);
  const alertsHref = `/alerts${aq.toString() ? `?${aq}` : ""}`;
  const from = (page - 1) * perPage + 1, to = Math.min(page * perPage, total);
  const hasNext = page * perPage < total && page < maxPage;
  const pager = total > perPage ? `<nav class="pager" aria-label="페이지">
      ${page > 1 ? `<a class="btn ghost" href="${esc(qs({ page: page > 2 ? String(page - 1) : "" }))}">← 이전</a>` : "<span></span>"}
      <span class="muted">${n(page)} / ${n(Math.min(maxPage, Math.ceil(total / perPage)))} 쪽</span>
      ${hasNext ? `<a class="btn ghost" href="${esc(qs({ page: String(page + 1) }))}">다음 →</a>` : "<span></span>"}
    </nav>${page >= maxPage && page * perPage < total ? '<p class="muted">더 보려면 키워드나 지역으로 조건을 좁혀 주세요.</p>' : ""}` : "";
  // 정렬: 폼 밖 목록 머리에서 바로 바꾼다 (현재 조건·고정 주소 유지)
  const sortNav = `<span class="sort" role="group" aria-label="정렬">${Object.entries(SORTS).map(([k, v]) => k === sort ? `<b aria-current="true">${v}</b>` : `<a href="${esc(qs({ sort: k === "new" ? "" : k }))}" rel="nofollow">${v}</a>`).join("")}</span>`;
  // 첫 수집 전에는 '0건' 대신 준비 중 안내를 보여 준다
  const empty = !lastSync && !filtered
    ? `<div class="notice">공고 수집을 준비하고 있습니다. 수집이 시작되면 진행 중인 공고가 이 자리에 표시됩니다.</div>`
    : `<div class="notice">조건에 맞는 진행 중 공고가 지금은 없습니다. ${filtered ? `<a href="/">조건 초기화</a> · ` : ""}<a href="${esc(alertsHref)}" rel="nofollow">새 공고가 올라오면 메일로 받기</a></div>`;
  const body = `
  ${crumb}
  <section class="hero">
    <h1>${h1}</h1>
    <p class="lead">${lead}</p>
    <form class="search" method="get" action="/" role="search">
      <div class="q"><label for="q">키워드</label><input id="q" name="q" value="${esc(q || category)}" placeholder="예: 청소, CCTV, 홈페이지, 도장공사" autocomplete="off"></div>
      <div><label for="kind">구분</label><select id="kind" name="kind">${["", ...KIND_LIST].map((k) => `<option value="${k}" ${k === kind ? "selected" : ""}>${k || "전체"}</option>`).join("")}</select></div>
      <div><label for="region">참가 가능 지역</label><select id="region" name="region">${["", ...REGIONS].map((r) => `<option value="${r}" ${r === region ? "selected" : ""}>${r || "전국"}</option>`).join("")}</select></div>
      ${sort !== "new" ? `<input type="hidden" name="sort" value="${esc(sort)}">` : ""}
      <div class="go"><button type="submit" class="btn">검색</button></div>
    </form>
    <p class="statline">${lastSync
      ? `<span>오늘 새 공고 <b>${n(stats.today)}</b>건</span><a href="/?sort=clse" rel="nofollow">48시간 안에 마감 <b class="hot">${n(stats.closing)}</b>건</a><span>조달청 나라장터 데이터 · ${esc(lastSync.slice(5))} 수집</span>`
      : `<span>나라장터 공고 수집을 준비하고 있습니다. 곧 진행 중인 공고가 여기에 표시됩니다.</span>`}</p>
  </section>
  <div class="chips"><span class="lbl">많이 찾는 업종</span>${SEED_KEYWORDS.map((k) => `<a class="chip${k === q ? " on" : ""}" href="/k/${encodeURIComponent(k)}">${esc(k)}</a>`).join("")}</div>
  <section class="card cta">
    <div><h2>찾는 공고, 매일 아침 메일로 받으세요</h2>
      <p>지역제한 때문에 참가 못 하는 공고는 빼고, 마감 48시간 전에 한 번 더 알려드립니다.</p>
      <p class="fine">${priceLine(price, Number(env.PAY_DAYS || 30), Number(env.TRIAL_DAYS || 7))}</p></div>
    <a class="btn big" href="${esc(alertsHref)}" rel="nofollow">${filtered ? "이 조건으로 알림 받기" : `${Number(env.TRIAL_DAYS || 7)}일 무료로 시작하기`}</a>
  </section>
  ${statBlock}
  ${adSlot(env)}
  <section class="card">
    <div class="listhead"><h2>${isRegion ? `${esc(region)} 업체 참가 가능 공고` : filtered ? `${esc(subject)} 진행 중 공고` : "진행 중인 공고"}</h2>
      <span class="muted">${total ? `${n(total)}건 중 ${n(from)}–${n(to)}` : "0건"}${filtered ? ` · <a href="/">조건 초기화</a>` : ""}</span>${total ? sortNav : ""}</div>
    ${rows.length ? bidList(rows) : empty}
    ${pager}
  </section>
  <section class="card">
    <h2>이용 방법</h2>
    <div class="steps">
      <div class="step"><h3>조건 저장</h3><p>키워드, 우리 회사 소재지, 금액 범위를 1분 안에 입력합니다.</p></div>
      <div class="step"><h3>매일 아침 7시 메일</h3><p>조건에 맞는 새 공고만 골라 보냅니다. 없는 날은 보내지 않습니다.</p></div>
      <div class="step"><h3>마감 48시간 전 재알림</h3><p>놓치기 쉬운 마감을 한 번 더 알려드립니다.</p></div>
    </div>
    <p style="margin:14px 0 0"><a href="/alerts#how">자세히 보기</a> · <a href="/alerts#faq">자주 묻는 질문</a></p>
  </section>
  <section class="card">
    <h2>구분·지역별 공고</h2>
    <div class="links">${KIND_LIST.map((k) => `<a href="/kind/${encodeURIComponent(k)}">${k} 입찰공고</a>`).join("")}</div>
    <div class="links">${REGIONS.map((r) => `<a href="/region/${encodeURIComponent(r)}">${r} 입찰공고</a>`).join("")}</div>
    <p style="margin:10px 0 0"><a href="/c">분류별 공고 전체 보기</a></p>
  </section>`;
  const pg = page > 1 ? ` (${page}쪽)` : "";
  const title = isRegion ? `${region} 업체 참가 가능 입찰공고 - 나라장터 지역제한 공고 포함${pg} | 입찰알리미`
    : ltype === "k" ? `${q} 입찰공고 - 나라장터 진행 중 공고 모음${pg} | 입찰알리미`
    : ltype === "kind" ? `${kind} 입찰공고 - 나라장터 진행 중 ${kind} 공고${pg} | 입찰알리미`
    : ltype === "c" ? `${category} 입찰공고 - 나라장터 조달 분류별 공고${pg} | 입찰알리미`
    : filtered ? `${subject} 입찰공고 - 나라장터 진행 중 공고${pg} | 입찰알리미` : "나라장터 입찰공고 검색·맞춤 이메일 알림 | 입찰알리미";
  const desc = isRegion
    ? `${region} 소재 업체가 참가할 수 있는 나라장터 입찰공고 ${n(total)}건${A ? `(지역제한 ${n(A.restricted)}건 포함)` : ""}. 추정가격·마감일을 한눈에 보고 새 공고를 매일 아침 메일로 받아보세요.`
    : filtered
    ? `${subject} 관련 나라장터 입찰공고 ${n(total)}건. 추정가격·마감일·참가 가능 지역을 한눈에 보고, 새 공고를 매일 아침 이메일로 받아보세요.`
    : "조달청 나라장터 물품·용역·공사 입찰공고를 키워드·지역·금액으로 검색하고, 우리 회사 조건에 맞는 새 공고만 매일 아침 이메일로 받아보세요. 7일 무료.";
  // 색인 대상: 홈과 고정 주소만. 검색·조합·2쪽 이후·결과 0건, 공고가 3건 미만인 분류 페이지는 색인 제외
  const simple = sort === "new" && page === 1;
  const canonical = landing ? landing : !filtered ? "/" : "";
  const noindex = !simple || !canonical || (filtered && total === 0) || (ltype === "c" && total < 3);
  const o = env.ORIGIN, biz = bizInfo(env);
  const jsonld = !o ? null : !filtered
    ? { "@context": "https://schema.org", "@graph": [
        { "@type": "Organization", "@id": o + "/#org", name: "입찰알리미", url: o + "/", logo: o + "/favicon.svg", ...(biz.placeholder ? {} : { legalName: biz.name, ...(biz.email ? { email: biz.email } : {}) }) },
        { "@type": "WebSite", "@id": o + "/#site", name: "입찰알리미", alternateName: "나라장터 입찰공고 알림", url: o + "/", inLanguage: "ko", publisher: { "@id": o + "/#org" } } ] }
    : trail.length
    ? { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: trail.map(([t, href], i) => ({ "@type": "ListItem", position: i + 1, name: t, ...(href ? { item: o + href } : {}) })) }
    : null;
  return layout(env, { title, desc, body, canonical: noindex ? "" : canonical, noindex, jsonld });
}

// 분류 허브(/c): 진행 중 공고가 있는 조달 분류 목록 (분류별 고정 주소로 가는 길)
export function hubPage(env, cats) {
  const o = env.ORIGIN;
  const body = `
  <nav class="crumb" aria-label="현재 위치"><a href="/">공고 검색</a> › <span>분류별</span></nav>
  <section class="card">
    <h1>분류별 입찰공고</h1>
    <p class="muted">나라장터에서 진행 중인 공고를 조달 분류로 나눈 목록입니다. 공고가 많은 분류부터 ${n(cats.length)}개를 보여 줍니다.</p>
    ${cats.length
      ? `<div class="links">${cats.map((c) => `<a href="/c/${encodeURIComponent(c.category)}">${esc(c.category)} <span class="muted">${n(c.n)}건</span></a>`).join("")}</div>`
      : `<div class="notice">지금은 분류가 있는 진행 중 공고가 없습니다. <a href="/">공고 검색으로</a></div>`}
  </section>
  <section class="card">
    <h2>구분·지역별 공고</h2>
    <div class="links">${KIND_LIST.map((k) => `<a href="/kind/${encodeURIComponent(k)}">${k} 입찰공고</a>`).join("")}</div>
    <div class="links">${REGIONS.map((r) => `<a href="/region/${encodeURIComponent(r)}">${r} 입찰공고</a>`).join("")}</div>
  </section>`;
  return layout(env, {
    title: "분류별 나라장터 입찰공고 | 입찰알리미",
    desc: "나라장터에서 진행 중인 입찰공고를 조달 분류별로 모았습니다. 분류를 고르면 해당 공고의 추정가격·마감일·참가 가능 지역을 볼 수 있습니다.",
    body, canonical: cats.length ? "/c" : "", noindex: !cats.length,
    jsonld: o && cats.length ? { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [
      { "@type": "ListItem", position: 1, name: "공고 검색", item: o + "/" }, { "@type": "ListItem", position: 2, name: "분류별" } ] } : null,
  });
}

export function bidPage(env, b, related, { state, latestId, relatedOrg = [] }) {
  let raw = {};
  try { raw = JSON.parse(b.raw || "{}"); } catch {}
  const row = (k, v) => (v ? `<tr><th scope="row">${k}</th><td>${v}</td></tr>` : "");
  const lowBid = b.presmpt && b.lwlt_rate ? Math.ceil((b.presmpt * b.lwlt_rate) / 100) : null;
  const open = state === "open";
  const regionLinks = b.regions
    ? b.regions.split(",").map((r) => { const s = shortRegion(r); return REGIONS.includes(s) ? `<a href="/region/${encodeURIComponent(s)}">${esc(r.trim())}</a>` : esc(r.trim()); }).join(", ")
    : "제한 없음(원문 확인)";
  const alertsHref = b.category ? `/alerts?q=${encodeURIComponent(b.category)}` : "/alerts";
  const banner = {
    canceled: `<div class="notice err"><b>취소된 공고입니다.</b>${related.length || relatedOrg.length ? " 아래에서 비슷한 진행 중 공고를 확인하세요." : ""}</div>`,
    superseded: `<div class="notice warnbox"><b>정정된 공고입니다.</b> <a href="/bid/${encodeURIComponent(latestId)}">최신 차수 공고 보기</a></div>`,
    closed: `<div class="notice"><b>마감된 공고입니다.</b> ${esc(b.clse_dt.slice(0, 16))}에 입찰이 마감되었습니다. ${related.length || relatedOrg.length ? "아래에서 비슷한 진행 중 공고를 확인하거나, " : ""}새 공고가 올라오면 메일로 받아보세요. <a href="${esc(alertsHref)}" rel="nofollow">무료 알림 받기</a></div>`,
    open: "",
  }[state];
  const sum = [["추정가격", b.presmpt ? won(b.presmpt) : ""], ["입찰마감", b.clse_dt ? esc(b.clse_dt.slice(0, 16)) : ""], ["참가 지역", b.regions ? esc(b.regions) : "제한 없음"], ["계약방법", esc(b.contract_method)]]
    .filter(([, v]) => v).map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join("");
  const org = b.dminstt || b.org;
  const relatedHtml = (related.length ? `<section class="card"><h2>비슷한 진행 중 공고</h2>${bidList(related)}</section>` : "")
    + (relatedOrg.length ? `<section class="card"><h2>${esc(org)}의 다른 진행 중 공고</h2>${bidList(relatedOrg)}</section>` : "");
  // 마감 후 30일이 지나면 원문 일부가 정리되어 내용이 얇아지므로 색인에서 뺀다 (sitemap 기준과 같다)
  const stale = state === "closed" && b.clse_dt < kstNowStr(new Date(Date.now() - 30 * 864e5));
  const cta = `<section class="card cta">
    <div><h2>${b.category ? "이런 공고를 놓치지 않으려면" : "이런 공고를 매일 아침 메일로 받으세요"}</h2>
      <p>${b.category ? `"${esc(b.category)}" 같은 조건을 저장하면 새 공고를 매일 아침 메일로 보내드립니다.` : "키워드·지역·금액 조건을 저장하면 맞는 공고만 골라 보내드립니다."}</p>
      <p class="fine">${priceLine(Number(env.PRICE || 9900), Number(env.PAY_DAYS || 30), Number(env.TRIAL_DAYS || 7))}</p></div>
    <a class="btn big" href="${esc(alertsHref)}" rel="nofollow">무료 알림 받기</a>
  </section>`;
  const body = `
  <nav class="crumb" aria-label="현재 위치"><a href="/">공고 검색</a> › <a href="/kind/${encodeURIComponent(b.kind)}">${esc(b.kind)}</a>${b.category ? ` › <a href="/c/${encodeURIComponent(b.category)}">${esc(b.category)}</a>` : ""} › <span>${esc(b.name.slice(0, 30))}</span></nav>
  ${banner}
  <section class="card">
    <div class="meta"><a class="tag" href="/kind/${encodeURIComponent(b.kind)}">${esc(b.kind)}</a>${esc(b.ntce_kind)} · 공고번호 ${esc(b.no)}-${esc(b.ord)}</div>
    <h1>${esc(b.name)}</h1>
    <p>${ddBadge(b.clse_dt, true)} <span class="muted">${esc(b.dminstt || b.org)}</span></p>
    <div class="sum">${sum}</div>
    <p>${/^https?:\/\//i.test(b.url || "")
      ? `<a class="btn navy" href="${esc(b.url)}" target="_blank" rel="noopener nofollow">나라장터 원문 공고 보기<span class="sr"> (새 창)</span> <span aria-hidden="true">↗</span></a>`
      : `<a class="btn navy" href="https://www.g2b.go.kr" target="_blank" rel="noopener nofollow">나라장터에서 공고번호 ${esc(b.no)} 검색<span class="sr"> (새 창)</span> <span aria-hidden="true">↗</span></a>`}${open ? ` <a class="btn ghost" href="${esc(alertsHref)}" rel="nofollow">비슷한 공고 알림 받기</a>` : ""} <button type="button" class="btn ghost" id="share" data-done="주소를 복사했습니다">공유</button></p>
  </section>
  ${open ? "" : relatedHtml}
  <section class="card">
    <h2>공고 상세</h2>
    <table class="kv">
      ${row("공고기관", esc(b.org))}
      ${row("수요기관", esc(b.dminstt))}
      ${row("추정가격", b.presmpt ? `${n(b.presmpt)}원 (${won(b.presmpt)})` : "")}
      ${row("배정예산", b.budget ? `${n(b.budget)}원` : "")}
      ${row("계약방법", esc(b.contract_method))}
      ${row("낙찰방법", esc(b.award_method))}
      ${row("낙찰하한율", b.lwlt_rate ? `${b.lwlt_rate}%` : "")}
      ${row("참가가능지역", regionLinks)}
      ${row("업종(면허) 제한", esc(b.licenses))}
      ${row("분류", b.category ? `<a href="/c/${encodeURIComponent(b.category)}">${esc(b.category)}</a>` : "")}
      ${row("공고일시", esc(b.ntce_dt))}
      ${row("입찰참가자격 등록마감", esc(raw.bidQlfctRgstDt))}
      ${row("입찰개시", esc(raw.bidBeginDt))}
      ${row("입찰마감", esc(b.clse_dt))}
      ${row("개찰일시", esc(b.openg_dt))}
      ${row("담당자", raw.ntceInsttOfclNm ? `${esc(raw.ntceInsttOfclNm)} ${esc(raw.ntceInsttOfclTelNo)}` : "")}
    </table>
    ${lowBid ? `<p class="muted">참고: 추정가격 × 낙찰하한율 = 약 <b>${n(lowBid)}원</b>. 실제 하한은 개찰 때 정해지는 예정가격 기준이므로 원문을 확인하세요.</p>` : ""}
  </section>
  ${adSlot(env)}
  ${cta}
  ${open ? relatedHtml : ""}
  <script src="/app.js" defer></script>`;
  // 구조화 데이터의 단계는 화면의 현재 위치 표시와 같게 둔다
  const steps = [["공고 검색", "/"], [b.kind, `/kind/${encodeURIComponent(b.kind)}`], ...(b.category ? [[b.category, `/c/${encodeURIComponent(b.category)}`]] : []), [b.name, ""]];
  const crumbs = env.ORIGIN ? { "@context": "https://schema.org", "@type": "BreadcrumbList",
    itemListElement: steps.map(([t, href], i) => ({ "@type": "ListItem", position: i + 1, name: t, ...(href ? { item: env.ORIGIN + href } : {}) })) } : null;
  return layout(env, {
    title: `${b.name} - ${org} ${b.kind} 입찰공고 | 입찰알리미`,
    desc: [`${org} ${b.kind} 입찰공고`, b.presmpt ? `추정가격 ${won(b.presmpt)}` : "", b.clse_dt ? `입찰마감 ${b.clse_dt.slice(0, 16)}` : "", b.contract_method, b.regions ? `참가 지역 ${b.regions}` : ""].filter(Boolean).join(" · "),
    body, jsonld: crumbs,
    // 정정 전 차수는 최신 차수를 대표 주소로, 취소 공고와 마감 후 30일이 지난 공고는 색인 제외
    canonical: state === "canceled" || stale ? "" : `/bid/${encodeURIComponent(latestId)}`, noindex: state === "canceled" || stale,
  });
}

// 화면에서 실행되는 스크립트는 이 파일 하나(/app.js)뿐이다. 페이지 안에는 실행 스크립트를 넣지 않는다 (CSP script-src 'self').
// 서버 값은 data-* 속성으로 넘긴다: #subform[data-action][data-new], #pay[data-sub], [data-recheck], [data-clean-url]
export const APP_JS = String.raw`(() => {
  const $ = (id) => document.getElementById(id);
  const num = (v) => Number(String(v || "").split(".")[0].replace(/[^0-9]/g, "")) || 0;
  const eok = (m) => !m ? "" : m >= 1e4 ? "= " + (m / 1e4).toLocaleString("ko-KR", { maximumFractionDigits: 2 }) + "억원" : "= " + m.toLocaleString("ko-KR") + "만원";
  for (const id of ["min_amt", "max_amt"]) { const el = $(id), h = $(id + "_h"); if (!el || !h) continue; const up = () => { h.textContent = eok(num(el.value)); }; el.addEventListener("input", up); up(); }

  // 알림 신청(data-new="1") · 조건 저장(data-new="0")
  const form = $("subform");
  if (form) {
    const isNew = form.dataset.new === "1";
    // 신청 폼에 처음 손을 댄 순간 한 번만 알린다 (어느 단계에서 그만두는지 보기 위한 집계, 입력 내용은 보내지 않는다)
    if (isNew && navigator.sendBeacon) form.addEventListener("focusin", () => { navigator.sendBeacon("/api/e", JSON.stringify({ n: "form_started" })); }, { once: true });
    form.onsubmit = async (e) => {
      e.preventDefault();
      const f = new FormData(form), msg = $("msg"), btn = $("submit"), label = btn.textContent;
      const say = (cls, html) => { msg.className = "notice " + cls; msg.innerHTML = html; };
      const bad = (el, text) => { say("err", text); const box = el.closest("details"); if (box) box.open = true; el.setAttribute("aria-invalid", "true"); const d = el.getAttribute("aria-describedby") || ""; if (!d.includes("msg")) el.setAttribute("aria-describedby", (d + " msg").trim()); el.focus(); el.addEventListener("input", () => el.removeAttribute("aria-invalid"), { once: true }); };
      if (!String(f.get("keywords") || "").trim()) return bad(form.keywords, "키워드를 하나 이상 입력해 주세요.");
      const min = num(f.get("min_amt")), max = num(f.get("max_amt"));
      if (min && max && min > max) return bad(form.min_amt, "최소 추정가격이 최대 추정가격보다 큽니다.");
      if (isNew) {
        if (!form.email.checkValidity()) return bad(form.email, "이메일 주소를 확인해 주세요.");
        const a = ["agree", "agree2"].map((i) => $(i)).find((x) => !x.checked);
        if (a) { say("err", "이용약관과 개인정보 수집·이용에 동의해 주세요."); a.focus(); return; }
      }
      const data = { email: f.get("email"), keywords: f.get("keywords"), excludes: f.get("excludes"), kinds: f.getAll("kinds").join(","),
        region: f.get("region"), min_amt: min * 1e4, max_amt: max * 1e4 };
      btn.disabled = true; btn.textContent = "처리 중…";
      const r = await fetch(form.dataset.action, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data) }).then((r) => r.json()).catch(() => ({}));
      let out = r.message || r.error || "연결에 문제가 있습니다. 잠시 후 다시 시도해 주세요.";
      if (r.ok && r.preview != null) out += "<br>지금 조건에 맞는 진행 중 공고: <b>" + Number(r.preview) + "건</b>" + (r.preview === 0 ? " (키워드를 넓히면 더 많은 공고를 받을 수 있습니다)" : "");
      say(r.ok ? (isNew ? "warnbox" : "ok") : "err", out);
      btn.textContent = label;
      if (r.ok && isNew) { btn.className = "btn ghost"; btn.textContent = "메일이 안 왔나요? 다시 보내기"; setTimeout(() => { btn.disabled = false; }, 30000); } else btn.disabled = false;
    };
    if (isNew && form.email) {
      const TYPO = {"gmial.com":"gmail.com","gmai.com":"gmail.com","gmail.con":"gmail.com","gmail.co":"gmail.com","naver.con":"naver.com","naver.co":"naver.com","naber.com":"naver.com","hanmail.com":"hanmail.net","daum.com":"daum.net","nate.net":"nate.com"};
      const M = $("msg");
      form.email.addEventListener("blur", () => { const [l, d] = form.email.value.trim().toLowerCase().split("@"); if (l && TYPO[d]) { M.className = "notice warnbox"; M.textContent = "혹시 " + l + "@" + TYPO[d] + " 아닌가요? 맞다면 주소를 고쳐 주세요."; } });
    }
  }

  // 결제 버튼 (관리 페이지). 테스트 결제창의 id="pay" 버튼에는 data-sub 가 없어 걸리지 않는다
  const pay = $("pay");
  if (pay && pay.dataset.sub) pay.onclick = async () => {
    const m = $("paymsg"), label = pay.textContent;
    const phone = $("phone").value.replace(/\D/g, "");
    if (!/^01\d{8,9}$/.test(phone)) { m.className = "notice err"; m.textContent = "휴대폰 번호를 확인해 주세요. (예: 01012345678)"; $("phone").focus(); return; }
    pay.disabled = true; pay.textContent = "결제창을 여는 중…"; m.className = "notice"; m.textContent = "";
    const r = await fetch("/api/order", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sub: pay.dataset.sub, phone }) }).then((r) => r.json()).catch(() => ({}));
    if (r.payurl) { location.href = r.payurl; return; }
    m.className = "notice err"; m.textContent = r.error || "연결에 문제가 있습니다. 잠시 후 다시 시도해 주세요."; pay.disabled = false; pay.textContent = label;
  };

  // 공유 버튼 (공고 상세): 휴대폰은 기본 공유 창, 그 밖에는 주소 복사. 공유 주소에는 출처 표시(src=share)를 붙인다
  const share = $("share");
  if (share) share.onclick = async () => {
    const u = location.origin + location.pathname + "?src=share";
    if (navigator.share) { try { await navigator.share({ title: document.title, url: u }); } catch (e) {} return; }
    try { await navigator.clipboard.writeText(u); share.textContent = share.dataset.done; }
    catch (e) { window.prompt("아래 주소를 복사해 주세요", u); }
  };

  // 결제 확인 중: 4초 간격으로 5번까지 다시 확인
  if (document.querySelector("[data-recheck]")) { const u = new URL(location), r = +u.searchParams.get("r") || 0; if (r < 5) setTimeout(() => { u.searchParams.set("r", r + 1); location.replace(u); }, 4000); }
  // 이메일 확인 직후: 주소의 ?welcome=1 을 지워 즐겨찾기에 남지 않게 한다
  if (document.querySelector("[data-clean-url]")) history.replaceState(null, "", location.pathname);
})();
`;

export function subForm(s = {}, action = "subscribe", trial = 7) {
  const kinds = (s.kinds || "물품,용역,공사").split(",");
  const sub = action === "subscribe";
  // 신청 폼에서는 선택 항목(제외 키워드·구분·금액)을 접어 두고, 값이 미리 채워져 있으면 펼쳐서 보여 준다
  const narrowed = !!(s.excludes || s.min_amt || s.max_amt || (s.kinds && s.kinds !== "물품,용역,공사"));
  const extra = `    <label for="excludes">제외 키워드 <span class="hint">이 단어가 들어간 공고는 빼고 보냅니다 (선택)</span></label>
    <input id="excludes" name="excludes" autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(s.excludes || "")}" placeholder="예: 학교, 교육청">
    <fieldset class="chk"><legend>구분</legend>${KIND_LIST.map((k) => `<label class="ck"><input type="checkbox" name="kinds" value="${k}" ${kinds.includes(k) ? "checked" : ""}> ${k}</label>`).join("")}</fieldset>
    <div class="two">
      <div><label for="min_amt">최소 추정가격 <span class="hint">선택</span></label>
        <span class="unit"><input id="min_amt" name="min_amt" type="text" inputmode="numeric" pattern="[0-9,]*" autocomplete="off" placeholder="1,000" value="${s.min_amt ? Math.round(s.min_amt / 1e4).toLocaleString("ko-KR") : ""}" aria-describedby="min_amt_h"><span aria-hidden="true">만원</span></span>
        <span class="hint" id="min_amt_h"></span></div>
      <div><label for="max_amt">최대 추정가격 <span class="hint">선택</span></label>
        <span class="unit"><input id="max_amt" name="max_amt" type="text" inputmode="numeric" pattern="[0-9,]*" autocomplete="off" placeholder="50,000" value="${s.max_amt ? Math.round(s.max_amt / 1e4).toLocaleString("ko-KR") : ""}" aria-describedby="max_amt_h"><span aria-hidden="true">만원</span></span>
        <span class="hint" id="max_amt_h"></span></div>
    </div>
`;
  return `<form id="subform" novalidate data-action="${sub ? "/api/subscribe" : "/api/sub/" + esc(s.id || "")}" data-new="${sub ? 1 : 0}">
    <label for="keywords">키워드 <span class="req" aria-hidden="true">*</span><span class="hint">쉼표로 여러 개. 공고명·분류·기관명에 하나라도 들어 있으면 알림. 한 항목 안에서 띄어 쓴 단어는 모두 들어 있어야 합니다</span></label>
    <input id="keywords" name="keywords" required autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(s.keywords || "")}" placeholder="예: 청소, 방역, 시설관리">
    ${sub ? "" : extra}
    <label for="region">우리 회사 소재지 <span class="hint">다른 지역 업체만 참가할 수 있는 공고를 빼고 보냅니다</span></label>
    <select id="region" name="region">${["", ...REGIONS].map((r) => `<option value="${r}" ${r === (s.region || "") ? "selected" : ""}>${r || "선택 안 함 (전체 공고 받기)"}</option>`).join("")}</select>
    ${sub ? `<label for="email">받을 이메일 <span class="req" aria-hidden="true">*</span></label><input id="email" name="email" type="email" required autocomplete="email" inputmode="email" spellcheck="false" autocapitalize="off" placeholder="you@company.com">` : ""}
    ${sub ? `<details class="more"${narrowed ? " open" : ""}><summary>더 좁히기: 제외 키워드 · 구분 · 금액 (선택)</summary>${extra}</details>` : ""}
    ${sub ? `<p style="margin:12px 0 0"><label class="ck"><input type="checkbox" id="agree" required> <span><a href="/terms" target="_blank" rel="noopener">이용약관</a>에 동의합니다 (필수)</span></label><br>
    <label class="ck"><input type="checkbox" id="agree2" required> <span><a href="/terms#privacy" target="_blank" rel="noopener">개인정보 수집·이용</a>에 동의합니다 (필수)</span></label></p>
    <p class="muted" style="margin:0 0 4px">수집 항목: 이메일 주소 · 목적: 맞춤 공고 알림 발송 · 보유: 수신 중단 시 즉시 삭제</p>` : ""}
    <p class="notice" id="msg" role="status" aria-live="polite"></p>
    <p><button type="submit" class="btn navy${sub ? " big" : ""}" id="submit">${sub ? `${trial}일 무료 체험 시작` : "조건 저장"}</button></p>
    ${sub ? `<p class="muted">카드 등록 없이 이메일만으로 시작합니다. 체험이 끝나면 알림만 멈추고 요금은 청구되지 않습니다.</p>` : ""}
  </form>
  <script src="/app.js" defer></script>`;
}

export function alertsPage(env, pre, { price, payDays, trialDays, sample, kw = "", kwCount = 0 }) {
  // 키워드를 달고 들어온 경우(/alerts?q=청소): 그 키워드의 진행 중 공고가 있을 때만 제목·안내·예시를 키워드에 맞춘다
  const byKw = !!(kw && kwCount > 0);
  const carried = [pre.region, pre.kinds, pre.keywords].filter(Boolean);
  const perDay = Math.round(price / payDays);
  const sampleRows = sample.length ? sample : [];
  const mail = `<div class="mail" aria-label="알림 메일 예시">
      <div class="bar"><b>[입찰알리미] ${sampleRows[0] ? esc(sampleRows[0].name.slice(0, 22)) : "청사 시설물 청소용역"}${sampleRows.length > 1 ? ` 외 ${sampleRows.length - 1}건` : ""}</b>입찰알리미 · 오전 7:00</div>
      <div class="body">${sampleRows.length
        ? `<table style="width:100%;border-collapse:collapse">${sampleRows.map((b) => bidRowHtml(b, "")).join("")}</table>`
        : `<p class="muted">조건에 맞는 공고가 공고명·추정가격·마감일·참가 지역과 함께 이렇게 정리되어 도착합니다.</p>`}</div>
    </div>`;
  const faq = [
    ["무료 체험이 끝나면 자동으로 결제되나요?", `아니요. 카드 정보를 받지 않으므로 자동결제가 없습니다. ${trialDays}일 뒤 직접 결제하지 않으면 알림만 멈추고 요금은 청구되지 않습니다.`],
    ["어떤 공고가 오나요?", "나라장터에 올라오는 물품·용역·공사 입찰공고 가운데, 입력한 키워드가 공고명·분류·수요기관명에 들어 있고 금액·지역 조건에 맞는 공고만 보냅니다."],
    ["지역 조건은 어떻게 쓰이나요?", "우리 회사 소재지를 고르면, 다른 지역 업체만 참가할 수 있는 지역제한 공고를 빼고 보냅니다. 지역 제한이 없는 공고는 그대로 받습니다."],
    ["메일은 언제 오나요?", "조건에 맞는 새 공고나 마감이 가까운 공고가 있는 날 아침 7시에 한 번 옵니다. 둘 다 없는 날은 보내지 않습니다. 이미 보내드린 공고는 마감 48시간 안에 들어온 날 아침에 한 번 더 알려드립니다."],
    ["조건을 바꾸거나 그만 받으려면요?", "메일 하단의 관리 페이지 링크에서 언제든 조건을 바꾸거나 [알림 수신 중단]을 누르면 됩니다. 로그인·비밀번호가 없습니다."],
    ["환불이 되나요?", `결제 후 7일 이내에 요청하시면 남은 기간을 일할 계산해 환불합니다. 자세한 내용은 환불정책을 확인하세요.`],
    ["나라장터에서 직접 보면 되지 않나요?", "매일 직접 검색하면 됩니다. 입찰알리미는 그 반복 작업을 대신해, 저장한 조건(키워드·소재지·금액)에 맞는 공고만 추려서 아침마다 보내드리는 서비스입니다. 업종(면허)·실적 같은 참가 자격은 걸러 주지 않으므로 공고 원문에서 확인해야 하고, 입찰 참가 자체는 나라장터에서 하셔야 합니다."],
  ];
  const body = `
  <section class="hero">
    <h1>${kw ? `${esc(kw)} 입찰공고, 매일 아침 7시 메일로 받으세요` : "매일 아침 7시, 우리 회사 조건에 맞는 새 공고만"}</h1>
    <p class="lead">${byKw ? `지금 진행 중인 ${esc(kw)} 관련 나라장터 공고가 ${n(kwCount)}건 있습니다. ` : ""}키워드·소재지·금액을 한 번 저장해 두면, 새로 올라온 나라장터 공고 가운데 조건에 맞는 것만 추려 보내드립니다. 마감 48시간 전에는 한 번 더 알려드립니다.</p>
    <p class="statline"><span>${trialDays}일 무료</span><span>카드 등록 없음</span><span>자동결제 없음</span><span>이후 ${payDays}일 ${n(price)}원</span></p>
  </section>
  <div class="split">
    <section class="card" id="start">
      <h2>알림 조건 저장하기</h2>
      <p class="muted" style="margin:-6px 0 ${carried.length ? "10px" : "0"}">필수는 키워드와 이메일 두 가지입니다. 나머지는 나중에 바꿀 수 있습니다.</p>
      ${carried.length ? `<p class="notice ok">검색하신 조건(${carried.map(esc).join(" · ")})을 미리 채워 두었습니다. 이메일만 넣으면 됩니다.</p>` : ""}
      ${subForm(pre, "subscribe", trialDays)}
    </section>
    <div>
      <section class="card">
        <h2>이런 메일이 도착합니다</h2>
        ${mail}
        <p class="muted" style="margin:10px 0 0">${byKw ? `지금 진행 중인 ${esc(kw)} 공고로 만든 예시입니다. 실제 메일에는 내 지역·금액 조건까지 반영됩니다. <a href="/?q=${encodeURIComponent(kw)}" rel="nofollow">${esc(kw)} 공고 ${n(kwCount)}건 모두 보기</a>`
          : sampleRows.length ? "지금 진행 중인 실제 공고로 만든 예시입니다. 실제 메일에는 내 조건에 맞는 공고만 담깁니다." : ""}</p>
      </section>
      <section class="card">
        <h2>받는 것</h2>
        <ul class="feat">
          <li>물품·용역·공사 나라장터 공고를 <b>매시간 수집</b></li>
          <li>키워드·제외어·금액·지역제한으로 걸러 <b>우리 회사 것만</b></li>
          <li><b>마감 48시간 전</b> 한 번 더 알림</li>
          <li>로그인 없이 메일 링크로 조건 변경·수신 중단</li>
        </ul>
      </section>
    </div>
  </div>
  <section class="card" id="how">
    <h2>이용 방법</h2>
    <div class="steps">
      <div class="step"><h3>조건 입력 (1분)</h3><p>키워드, 회사 소재지, 금액 범위를 입력하고 이메일을 확인합니다.</p></div>
      <div class="step"><h3>아침 7시에 메일 도착</h3><p>조건에 맞는 새 공고가 있는 날만 보냅니다. 공고명·금액·마감일·참가 지역이 한눈에 보입니다.</p></div>
      <div class="step"><h3>원문 확인 후 입찰</h3><p>메일에서 공고를 누르면 상세 내용과 나라장터 원문 링크로 바로 이동합니다.</p></div>
    </div>
  </section>
  <section class="card" id="price">
    <h2>요금</h2>
    <div class="split">
      <div>
        <div class="price"><b>${n(price)}원</b><span>/ ${payDays}일 · 하루 약 ${n(perDay)}원</span></div>
        <ul class="feat">
          <li>처음 <b>${trialDays}일은 무료</b>, 카드 등록 없음</li>
          <li><b>자동결제 없음</b>: 필요할 때만 ${payDays}일씩 결제</li>
          <li>남은 기간이 있을 때 결제하면 그 뒤에 ${payDays}일이 더해짐</li>
          <li>결제 후 7일 이내 요청 시 남은 기간 일할 환불</li>
        </ul>
      </div>
      <div class="notice" style="margin:0"><b>공고 검색은 계속 무료입니다.</b><br>알림 없이도 <a href="/">공고 검색</a>과 공고 상세 페이지는 누구나 무료로 이용할 수 있습니다. 유료 이용권은 매일 아침 맞춤 메일과 마감 임박 알림에 대한 요금입니다.</div>
    </div>
    <p style="margin:16px 0 0"><a class="btn navy" href="#start">${trialDays}일 무료로 시작하기</a></p>
  </section>
  <section class="card" id="faq">
    <h2>자주 묻는 질문</h2>
    ${faq.map(([a, b]) => `<details class="faq"><summary>${a}</summary><p>${b}</p></details>`).join("")}
  </section>`;
  return layout(env, {
    title: "나라장터 입찰공고 맞춤 알림 - 매일 아침 이메일 | 입찰알리미",
    desc: `키워드·지역·금액 조건에 맞는 나라장터 입찰공고만 매일 아침 7시 이메일로 받아보세요. ${trialDays}일 무료, 카드 등록·자동결제 없음. 이후 ${payDays}일 ${n(price)}원.`,
    // 주소에 붙은 키워드가 제목에 그대로 들어가는 화면은 색인하지 않는다 (대표 주소는 키워드 없는 /alerts 하나)
    body, canonical: kw ? "" : "/alerts", noindex: !!kw,
    jsonld: { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: faq.map(([a, b]) => ({ "@type": "Question", name: a, acceptedAnswer: { "@type": "Answer", text: b } })) },
  });
}

export function managePage(env, s, matched, { price, payDays, paid, welcome, lastOrder, hasPaid }) {
  const nowMs = Date.now();
  const active = !!(s.paid_until && Date.parse(s.paid_until) > nowMs);
  const daysLeft = active ? Math.ceil((Date.parse(s.paid_until) - nowMs) / 864e5) : 0;
  const until = s.paid_until ? kstNowStr(new Date(s.paid_until)).slice(0, 10) : "";
  const soonStr = kstNowStr(new Date(nowMs + 2 * 864e5));
  const closing = matched.filter((b) => b.clse_dt && b.clse_dt <= soonStr).length;
  const urgent = !active || daysLeft <= 3; // 결제 카드를 맨 위로 올릴지
  const status = !s.confirmed
    ? `<p class="notice warnbox"><b>이메일 확인 전입니다.</b> ${esc(s.email)} 메일함(스팸함 포함)에서 확인 버튼을 눌러야 알림이 시작됩니다.</p>`
    : active
      ? `<p class="notice ${daysLeft <= 3 ? "warnbox" : "ok"}"><b>${hasPaid ? "이용 중" : "무료 체험 중"} · ${daysLeft}일 남음</b> (${esc(until)}까지) · 자동결제 없음${s.sent_bids > 0 ? ` · 지금까지 메일로 보낸 공고 ${n(s.sent_bids)}건` : ""}${daysLeft <= 3 ? "<br>지금 연장해도 남은 기간 뒤에 " + payDays + "일이 더해집니다." : ""}<br>${s.last_sent ? `마지막 메일 ${esc(kstNowStr(new Date(s.last_sent)).slice(5, 10))}` : "아직 보낸 메일 없음"} · 조건에 맞는 새 공고가 올라오면 그다음 아침 7시에 보내드립니다</p>`
      : s.paid_until
        ? `<p class="notice err"><b>이용 기간이 끝나 알림이 멈췄습니다.</b> 지금 조건에 맞는 진행 중 공고가 ${matched.length}건${closing ? `, 그중 ${closing}건은 48시간 안에 마감` : ""}입니다. 연장하면 다음 아침부터 다시 보내드립니다.</p>`
        : `<p class="notice warnbox"><b>이 이메일은 무료 체험을 이미 사용했습니다.</b> 결제하면 알림이 시작됩니다.</p>`;
  const paidBanner = !paid ? "" : lastOrder === "paid"
    ? '<p class="notice ok"><b>결제가 확인되었습니다. 감사합니다.</b> 이용 기간이 연장되었습니다.</p>'
    : `<p class="notice" data-recheck="1">결제를 확인하고 있습니다. 20초쯤 자동으로 다시 확인합니다. 그 뒤에도 바뀌지 않으면 1~2분 뒤 새로고침해 주세요. 결제를 취소했다면 이 안내는 무시하셔도 됩니다.</p>`;
  // 방금 이메일 확인을 마친 사람에게만 보이는 안내. 주소의 ?welcome=1 은 바로 지워 즐겨찾기에 남지 않게 한다
  const welcomeBanner = welcome && active && !hasPaid ? `<div class="notice ok" data-clean-url="1"><b>알림이 시작되었습니다.</b> 조건에 맞는 새 공고가 있으면 다음 아침 7시에 첫 메일이 갑니다. 없는 날은 보내지 않습니다.<br>${matched.length
    ? `지금 조건에 맞는 진행 중 공고가 <b>${matched.length}건</b> 있습니다. <a href="#now">바로 보기 ↓</a>`
    : "지금은 조건에 맞는 진행 중 공고가 없습니다. 아래에서 키워드를 하나 더 넣어 두면 받을 공고가 늘어납니다."}<br>방금 보낸 "알림 시작 · 내 관리 링크 (보관용)" 메일에 이 페이지 주소가 들어 있습니다. 지우지 말고 보관해 주세요.</div>` : "";
  // 잠시 멈춤: 아침 메일만 쉬고 이용 기간은 그대로 지나간다
  const paused = active && !!(s.paused_until && Date.parse(s.paused_until) > nowMs);
  const pauseEnd = paused ? kstNowStr(new Date(Math.min(Date.parse(s.paused_until), Date.parse(s.paid_until)))).slice(0, 10) : "";
  const pausedBanner = paused ? `<div class="notice warnbox"><b>아침 메일을 잠시 멈춘 상태입니다</b> (${esc(pauseEnd)}까지). 멈춘 동안에도 이용 기간은 그대로 지나가며 늘어나지 않습니다.
    <form method="post" action="/resume/${esc(s.id)}" style="margin:8px 0 0"><button class="btn ghost" id="resume">지금 다시 받기</button></form></div>` : "";
  const formCard = `<section class="card"><h2>알림 조건</h2>${subForm(s, "update")}</section>`;
  const listCard = `<section class="card" id="now"><h2>지금 조건에 맞는 진행 중 공고 <span class="muted">${matched.length}건${matched.length > 30 ? " 중 마감 임박 30건" : ""}</span></h2>
    ${bidList(matched.slice(0, 30)) || '<p class="muted">지금은 조건에 맞는 진행 중 공고가 없습니다. 키워드를 넓히거나 제외 키워드를 줄여 보세요.</p>'}</section>`;
  const listFirst = !!welcomeBanner && matched.length > 0;
  const payCard = `<section class="card" id="pay-card">
    <h2>${s.paid_until ? "이용 기간 연장" : "알림 시작하기"}</h2>
    <div class="price"><b style="font-size:1.5rem">${n(price)}원</b><span>/ ${payDays}일 · 1회 결제 · 자동결제 없음</span></div>
    <label for="phone">휴대폰 번호 <span class="hint">결제 요청·확인·환불에만 쓰며 결제대행사 PayApp에 전달됩니다. 광고 문자는 보내지 않습니다.</span></label>
    <input id="phone" name="phone" type="tel" inputmode="numeric" autocomplete="tel" placeholder="01012345678" style="max-width:320px">
    <p class="notice" id="paymsg" role="status" aria-live="polite"></p>
    <p><button type="button" class="btn" id="pay" data-sub="${esc(s.id)}">${s.paid_until ? `${payDays}일 연장 · ${n(price)}원 결제` : `${payDays}일 이용권 결제 · ${n(price)}원`}</button></p>
    <p class="muted">${active ? `남은 ${daysLeft}일 뒤에 ${payDays}일이 더해집니다. ` : ""}결제 후 7일 이내 요청 시 남은 기간을 일할 환불합니다. <a href="/terms#refund" target="_blank" rel="noopener">환불정책</a></p>
  </section>`;
  const body = `
  <section class="card">
    <h1>내 입찰 알림</h1>
    <p class="muted" style="margin:0 0 12px">${esc(s.email)}</p>
    ${paidBanner}${welcomeBanner}${pausedBanner}${status}
    <p class="muted">이 페이지 주소가 로그인 대신입니다. 즐겨찾기에 추가하거나, 받은 메일의 관리 링크를 보관해 두세요. 주소를 다른 사람에게 공유하지 마세요.</p>
  </section>
  ${urgent ? payCard : ""}
  ${listFirst ? listCard + formCard : formCard + listCard}
  ${urgent ? "" : payCard}
  <section class="card"><details><summary class="muted" style="cursor:pointer">알림 수신 중단</summary>
    <p class="muted">중단하면 저장한 조건과 이메일 주소${active ? `, 남은 이용 기간 ${daysLeft}일이` : "가"} 삭제되며 되돌릴 수 없습니다.</p>
    ${active && s.confirmed && !paused ? `<p class="muted">지우지 않고 쉬어 갈 수도 있습니다. 조건과 이메일은 그대로 두고 아침 메일만 30일 쉽니다. 멈춘 동안에도 이용 기간은 그대로 지나가며 늘어나지 않습니다.</p>
    <form method="post" action="/pause/${esc(s.id)}" style="margin:0 0 12px"><button class="btn ghost">30일 동안만 멈추기</button></form>` : ""}
    <p><a class="btn danger" href="/unsubscribe/${esc(s.id)}">수신 중단 절차로 이동</a></p></details></section>`;
  return layout(env, { title: "내 입찰 알림 | 입찰알리미", body, noindex: true, ads: false });
}

export function messagePage(env, title, html) {
  return layout(env, { title: `${title} | 입찰알리미`, body: `<section class="card" style="max-width:640px;margin:24px auto"><h1>${esc(title)}</h1>${html}</section>`, noindex: true, ads: false });
}

export function termsPage(env, price) {
  const b = bizInfo(env), payDays = Number(env.PAY_DAYS || 30), trial = Number(env.TRIAL_DAYS || 7);
  const contact = b.placeholder ? "(운영자 연락처 입력 예정)" : `${esc(b.email)}${b.tel ? ` / ${esc(b.tel)}` : ""}`;
  const seller = b.placeholder ? "(사업자 정보 입력 예정)" : `${esc(b.name)} (대표 ${esc(b.owner)}, 사업자등록번호 ${esc(b.regno)}${b.mailorder ? `, 통신판매업신고 ${esc(b.mailorder)}` : ""})`;
  return layout(env, { title: "이용약관·환불정책·개인정보처리방침 | 입찰알리미", desc: "입찰알리미 이용약관, 환불정책, 개인정보처리방침", canonical: "/terms", body: `
  <section class="card legal"><h1>이용약관·환불정책·개인정보처리방침</h1>
    <p class="muted">운영자: ${seller} · 문의: ${contact}</p>
    ${b.placeholder ? `<p class="muted">운영자 정보 등록을 마치기 전에는 알림 신청과 결제를 받지 않습니다.</p>` : ""}
    <p class="links"><a href="#terms">이용약관</a><a href="#refund">환불정책</a><a href="#privacy">개인정보처리방침</a></p></section>
  <section class="card legal" id="terms"><h2>이용약관</h2>
    <h3>1. 서비스 내용</h3>
    <p>입찰알리미(이하 "서비스")는 공공데이터포털이 제공하는 조달청 나라장터 입찰공고정보를 모아 공고 검색과 맞춤 이메일 알림을 제공합니다. 서비스는 조달청·나라장터와 제휴하거나 그 기관을 대리하지 않으며, 입찰 참가는 나라장터에서 직접 하셔야 합니다.</p>
    <h3>2. 무료 체험과 이용권</h3>
    <p>이메일 주소를 확인하면 ${trial}일 동안 무료로 알림을 받을 수 있습니다. 무료 체험은 이메일 주소 하나에 한 번 제공됩니다. 유료 이용권은 ${payDays}일 ${price.toLocaleString("ko-KR")}원(부가세 포함)이며 결제가 확인되는 즉시 적용됩니다. 남은 이용 기간이 있으면 그 뒤에 ${payDays}일이 더해집니다. 정기 자동결제는 없습니다.</p>
    <h3>3. 알림 발송</h3>
    <p>알림 메일은 조건에 맞는 새 공고 또는 마감이 임박한 공고가 있는 날 아침에 발송합니다. 해당 공고가 없는 날은 발송하지 않습니다. 조건 변경과 수신 중단은 메일에 포함된 관리 페이지에서 언제든 할 수 있습니다.</p>
    <h3>4. 정보의 정확성과 책임</h3>
    <p>공고 정보는 원천 데이터의 지연·누락·변경(정정·취소 공고 포함)이 있을 수 있습니다. 입찰 참가 전 반드시 나라장터 원문 공고를 확인해야 합니다. 서비스는 고의 또는 중대한 과실이 없는 한 정보의 지연·누락·오류나 메일 미수신으로 생긴 입찰상 손해에 대해 책임지지 않습니다.</p>
    <h3>5. 이용 제한</h3>
    <p>자동화된 수단으로 서비스를 과도하게 수집·이용하거나, 타인의 이메일 주소로 신청하는 등 정상적인 운영을 방해하는 경우 이용을 제한할 수 있습니다.</p>
    <h3>6. 약관의 변경</h3>
    <p>약관을 바꿀 때에는 시행 7일 전(이용자에게 불리한 변경은 30일 전)부터 이 페이지에 알립니다.</p></section>
  <section class="card legal" id="refund"><h2>환불정책</h2>
    <p>결제 후 7일 이내에 요청하시면 남은 기간을 일할 계산해 환불합니다. 서비스 장애로 알림을 받지 못한 기간은 이용 기간 연장 또는 환불로 보상합니다. 환불은 결제한 수단으로 처리되며, 처리 기간은 결제대행사·카드사 사정에 따라 영업일 기준 3~7일이 걸릴 수 있습니다.</p>
    <p>환불·결제 문의: ${contact}</p></section>
  <section class="card legal" id="privacy"><h2>개인정보처리방침</h2>
    <h3>1. 수집하는 항목과 목적</h3>
    <ul><li>이메일 주소: 맞춤 공고 알림과 서비스 안내 메일 발송</li><li>휴대폰 번호(결제할 때만): 결제 요청·확인, 환불 처리</li><li>알림 조건(키워드·지역·금액): 맞춤 공고 선별</li>
      <li>방문 통계: 쿠키를 쓰지 않습니다. 접속 IP와 브라우저 정보를 매일 바뀌는 값과 섞어 되돌릴 수 없게 바꾼 뒤 하루 단위 방문 수를 세는 데만 쓰며, IP 주소 자체는 저장하지 않습니다. 이 통계는 90일 뒤 삭제합니다.</li>
      <li>유입 경로(검색·링크 출처)와 선택 문항 응답(알게 된 경로): 서비스 개선을 위한 통계. 알림 신청 기록과 함께 보관하고 수신 중단 시 함께 삭제합니다. 수신 중단 사유는 이메일 주소 없이 사유 항목만 남깁니다.</li></ul>
    <h3>2. 보유 기간과 파기</h3>
    <ul><li>이메일 주소·알림 조건: 수신 중단 시 즉시 삭제합니다. 확인되지 않은 신청은 7일 뒤 삭제합니다.</li>
      <li>메일 발송 기록(수신 주소·제목·결과): 30일 뒤 삭제합니다.</li>
      <li>결제 기록(휴대폰 번호 포함): 전자상거래법에 따라 5년간 보관합니다. 결제가 완료되지 않은 주문의 휴대폰 번호는 30일 뒤 삭제합니다.</li>
      <li>무료 체험 중복 방지를 위해, 이메일 주소를 복원할 수 없도록 변환한 식별값을 1년간 보관합니다.</li>
      <li>파기 방법: 데이터베이스에서 해당 기록을 복구할 수 없게 삭제합니다.</li></ul>
    <h3>3. 처리 위탁과 국외 이전</h3>
    <ul><li>결제: 페이앱(PayApp) · 휴대폰 번호, 결제 금액</li>
      <li>메일 발송: Resend (미국) · 이메일 주소, 메일 내용</li>
      <li>서버·데이터베이스: Cloudflare (미국 등 해외 서버) · 위 수집 항목 전체</li></ul>
    <p>위 해외 사업자에게는 서비스를 이용하는 동안 통신망을 통해 정보가 전송·보관되며, 이용 종료 또는 위 보유 기간이 지나면 삭제합니다.</p>
    ${env.ADSENSE_CLIENT ? "<h3>4. 광고와 쿠키</h3><p>공고 검색·상세 페이지에는 Google 애드센스 광고가 표시되며, Google은 광고 제공을 위해 쿠키를 사용할 수 있습니다. 브라우저 설정이나 Google 광고 설정에서 맞춤 광고를 끌 수 있습니다. 알림 관리 페이지에는 광고를 표시하지 않습니다.</p>" : ""}
    <h3>${env.ADSENSE_CLIENT ? 5 : 4}. 이용자의 권리와 문의</h3>
    <p>이용자는 언제든 자신의 정보 열람·정정·삭제를 요청할 수 있으며, 관리 페이지에서 직접 수신을 중단(삭제)할 수 있습니다. 개인정보 보호책임자: ${b.placeholder ? "(입력 예정)" : esc(b.owner)} · 문의: ${contact}</p>
    <p class="muted">시행일: 2026년 12월 7일</p></section>` });
}
