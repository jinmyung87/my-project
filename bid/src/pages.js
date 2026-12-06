// 서버 렌더링 HTML (검색엔진에 잘 잡히도록 공고·분류·지역마다 정적 URL)
import { esc, won, dday, kstNowStr, KIND_LIST, REGIONS, shortRegion, bizInfo } from "./util.js";
import { bidRowHtml } from "./alerts.js";

// 색인용 키워드 페이지(/k/키워드)와 홈의 바로가기. 입찰이 잦은 업종 위주.
export const SEED_KEYWORDS = ["청소", "방역", "시설관리", "경비", "CCTV", "홈페이지", "소프트웨어", "인쇄", "급식", "조경", "도장", "전기", "소방", "통신", "폐기물", "측량"];

const CSS = `
:root{--navy:#16324f;--deep:#0e2236;--blue:#2563a8;--gold:#ffc93c;--red:#c0392b;--green:#1e8449;--bg:#f4f6f9;--line:#dfe5ec;--ink:#1a2430;--sub:#56616e}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;font-family:-apple-system,BlinkMacSystemFont,"Pretendard","Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif;background:var(--bg);color:var(--ink);line-height:1.6;word-break:keep-all;overflow-wrap:anywhere}
a{color:var(--blue)}
a:focus-visible,button:focus-visible,input:focus-visible,select:focus-visible,summary:focus-visible{outline:3px solid #ffb300;outline-offset:2px}
.skip{position:absolute;left:-999px}.skip:focus{left:8px;top:8px;background:#fff;padding:8px 12px;border-radius:8px;z-index:9}
header.top{background:var(--navy);color:#fff}
header.top .in{max-width:1000px;margin:0 auto;padding:12px 16px;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
header.top a{color:#fff;text-decoration:none}
.logo{display:inline-flex;align-items:center;gap:8px;font-weight:800;font-size:1.18rem;letter-spacing:-.01em}
.logo svg{width:28px;height:28px;flex:none}
nav{display:flex;align-items:center;gap:4px;flex-wrap:wrap}
nav a{display:inline-block;padding:8px 10px;font-size:.93rem;border-radius:8px;opacity:.92}
nav a:hover{background:rgba(255,255,255,.12);opacity:1}
nav a.pill{background:var(--gold);color:var(--ink);font-weight:800;opacity:1;padding:8px 14px;border-radius:999px;margin-left:4px}
main{max-width:1000px;margin:0 auto;padding:16px}
.card{background:#fff;border:1px solid var(--line);border-radius:14px;padding:20px;margin-bottom:16px}
h1{font-size:1.5rem;line-height:1.3;margin:0 0 8px;letter-spacing:-.02em}
h2{font-size:1.12rem;color:var(--navy);margin:0 0 12px;letter-spacing:-.01em}
h3{font-size:1rem;margin:0 0 6px}
p{margin:.5em 0}
input:not([type=checkbox]),select{padding:11px 12px;font-size:1rem;border:1px solid #7b8794;border-radius:8px;width:100%;background:#fff;color:var(--ink);min-height:46px;font-family:inherit}
::placeholder{color:#6b7785}
label{display:block;font-size:.88rem;font-weight:600;margin:12px 0 4px}
.hint{display:block;font-weight:400;color:var(--sub);font-size:.82rem}
.req{color:var(--red)}
fieldset.chk{border:0;padding:0;margin:12px 0 0}fieldset.chk legend{font-size:.88rem;font-weight:600;margin-bottom:4px;padding:0}
.ck{display:inline-flex;align-items:center;gap:6px;font-weight:400;margin:0 16px 0 0;min-height:36px;font-size:.95rem}
.ck input{width:18px;height:18px;margin:0;flex:none}
.two{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.btn{display:inline-block;background:var(--gold);color:var(--ink);font-weight:800;padding:12px 22px;border-radius:999px;text-decoration:none;border:1px solid transparent;font-size:1rem;cursor:pointer;white-space:nowrap;font-family:inherit;line-height:1.3}
.btn:hover{filter:brightness(.96)}.btn[disabled]{opacity:.6;cursor:progress}
.btn.navy{background:var(--navy);color:#fff}.btn.ghost{background:#fff;color:var(--navy);border-color:var(--navy)}
.btn.danger{background:#fff;color:var(--red);border-color:var(--red)}.btn.big{padding:14px 28px;font-size:1.06rem}
.hero{background:linear-gradient(140deg,var(--deep),var(--navy) 55%,#24517e);color:#fff;border-radius:16px;padding:28px 24px 22px;margin-bottom:16px}
.hero h1{font-size:1.75rem}.hero .lead{font-size:1.02rem;opacity:.93;margin:0 0 16px;max-width:46em}
.hero .eyebrow{display:inline-block;font-size:.8rem;font-weight:700;background:rgba(255,255,255,.14);padding:3px 10px;border-radius:999px;margin-bottom:10px}
.search{background:#fff;color:var(--ink);border-radius:12px;padding:6px 14px 14px;display:grid;grid-template-columns:2fr 1fr 1fr 1fr auto;gap:10px;align-items:end}
.search label{margin-top:8px}
.stats{display:flex;gap:8px;flex-wrap:wrap;margin-top:14px}
.stat{display:inline-flex;align-items:baseline;gap:6px;background:rgba(255,255,255,.12);color:#fff;text-decoration:none;padding:7px 14px;border-radius:999px;font-size:.9rem}
.stat b{font-size:1.05rem;font-variant-numeric:tabular-nums}.stat.hot{background:rgba(255,201,60,.22)}
a.stat:hover{background:rgba(255,255,255,.22)}
.chips{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.chips .lbl{font-size:.85rem;color:var(--sub);font-weight:600;margin-right:4px}
.chip{display:inline-block;padding:6px 12px;border-radius:999px;background:#fff;border:1px solid var(--line);color:var(--navy);text-decoration:none;font-size:.88rem}
.chip:hover,.chip.on{background:var(--navy);color:#fff;border-color:var(--navy)}
.listhead{display:flex;align-items:baseline;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:6px}
.listhead h2{margin:0}
.bid{display:grid;grid-template-columns:1fr auto;gap:2px 16px;padding:14px 6px;border-bottom:1px solid #eef1f5;text-decoration:none;color:inherit;align-items:center}
.bid:last-of-type{border-bottom:0}.bid:hover{background:#f7f9fc}
.bid .t{font-weight:700;color:var(--navy);font-size:1.02rem;line-height:1.4;margin:2px 0}
.bid-side{text-align:right;white-space:nowrap}
.bid-side .amt{display:block;font-weight:800;font-size:1.02rem;font-variant-numeric:tabular-nums}
.meta{font-size:.86rem;color:var(--sub)}
.dd{display:inline-block;padding:1px 8px;border-radius:6px;font-size:.8rem;font-weight:700;background:#eef1f5;color:#3b4a5a;font-variant-numeric:tabular-nums}
.dd.hot{background:var(--red);color:#fff}.dd.end{background:#e3e7ec;color:#6b7785}
.tag{display:inline-block;font-size:.78rem;font-weight:600;padding:2px 8px;border-radius:999px;background:#e8eef5;color:var(--navy);margin-right:6px;text-decoration:none}
.tag.k1{background:#e6f1fb;color:#1b5a94}.tag.k2{background:#e9f6ec;color:#1c6b3a}.tag.k3{background:#fdf0e3;color:#8a4b0c}
.pager{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:14px;font-size:.92rem}
table.kv{width:100%;border-collapse:collapse}table.kv th{width:32%;text-align:left;background:#f1f4f8;font-weight:600}
table.kv th,table.kv td{padding:10px;border-bottom:1px solid #eef1f5;font-size:.94rem;vertical-align:top}
.sum{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:8px;margin:12px 0 16px}
.sum>div{background:#f1f4f8;border-radius:10px;padding:12px}.sum span{display:block;font-size:.8rem;color:var(--sub)}.sum b{display:block;font-size:1.08rem}
.crumb{font-size:.85rem;color:var(--sub);margin:0 0 10px}.crumb a{color:var(--sub)}
.cta{background:linear-gradient(135deg,var(--navy),#2a5d8f);color:#fff;border:0;display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap}
.cta h2{color:#fff;margin:0 0 4px}.cta p{margin:0;opacity:.93}.cta .fine{font-size:.82rem;opacity:.85;margin-top:6px}
.steps{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;counter-reset:s}
.step{background:#f7f9fc;border:1px solid var(--line);border-radius:12px;padding:16px;counter-increment:s}
.step::before{content:counter(s);display:inline-flex;width:28px;height:28px;border-radius:50%;background:var(--navy);color:#fff;font-weight:800;align-items:center;justify-content:center;margin-bottom:8px}
.step p{margin:0;font-size:.92rem;color:var(--sub)}
.feat{list-style:none;padding:0;margin:10px 0 0}.feat li{padding:4px 0 4px 26px;position:relative}
.feat li::before{content:"";position:absolute;left:4px;top:12px;width:10px;height:6px;border:solid var(--green);border-width:0 0 2.5px 2.5px;transform:rotate(-45deg)}
.split{display:grid;grid-template-columns:1.05fr 1fr;gap:16px;align-items:start}
.price{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap}.price b{font-size:2rem;letter-spacing:-.02em}.price span{color:var(--sub)}
.mail{border:1px solid var(--line);border-radius:12px;overflow:hidden;background:#fff}
.mail .bar{background:#f1f4f8;padding:10px 14px;font-size:.85rem;color:var(--sub);border-bottom:1px solid var(--line)}
.mail .bar b{color:var(--ink);display:block;font-size:.95rem}.mail .body{padding:6px 14px 12px}
details.faq{border-bottom:1px solid #eef1f5;padding:12px 2px}details.faq:last-child{border-bottom:0}
details.faq summary{font-weight:700;cursor:pointer;list-style:none;display:flex;justify-content:space-between;gap:10px}
details.faq summary::-webkit-details-marker{display:none}details.faq summary::after{content:"+";color:var(--sub);font-weight:400;font-size:1.2rem;line-height:1}
details.faq[open] summary::after{content:"−"}details.faq p{color:var(--sub);margin:.6em 0 0}
.notice{padding:12px 14px;border-radius:10px;margin:0 0 12px;font-size:.95rem;border:1px solid var(--line);background:#f7f9fc}
.notice.ok{background:#eaf6ee;border-color:#b9dfc5;color:#14532d}.notice.err{background:#fdecea;border-color:#f3bcb6;color:#8a1c12}.notice.warnbox{background:#fff8e1;border-color:#f1d27a;color:#6b4a00}
.notice:empty{display:none}
.muted{color:var(--sub);font-size:.88rem}.ok{color:var(--green);font-weight:700}.warn{color:var(--red);font-weight:700}
.links a{display:inline-block;margin:0 10px 6px 0;font-size:.92rem}
.legal h2{margin-top:6px}.legal h3{margin-top:14px;color:var(--navy)}.legal p,.legal li{font-size:.94rem}
footer{max-width:1000px;margin:0 auto;font-size:.84rem;color:var(--sub);line-height:1.75;padding:20px 16px 44px;border-top:1px solid var(--line)}
footer a{color:var(--navy)}footer .biz span{display:inline-block;margin-right:12px}
.ad-slot{margin:16px 0}
@media(max-width:760px){
  .search{grid-template-columns:1fr 1fr}.search .q,.search .go{grid-column:1/-1}.search .go .btn{width:100%}
  .split,.steps{grid-template-columns:1fr}.hero{padding:20px 16px 16px;border-radius:14px}.hero h1{font-size:1.4rem}
  main{padding:12px}.card{padding:16px}h1{font-size:1.3rem}
  .bid{grid-template-columns:1fr}.bid-side{text-align:left;display:flex;gap:8px;align-items:center;flex-wrap:wrap}.bid-side .amt{display:inline}
  table.kv th{width:36%}nav a{padding:8px 8px;font-size:.88rem}
}`;

const FAVICON = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='7' fill='%2316324f'/%3E%3Cpath d='M9 21V14a7 7 0 0114 0v7z' fill='%23ffc93c'/%3E%3Crect x='7' y='21' width='18' height='2.6' rx='1.3' fill='%23ffc93c'/%3E%3Ccircle cx='16' cy='25.6' r='1.9' fill='%23fff'/%3E%3C/svg%3E";
const LOGO = `<svg viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="7" fill="#ffc93c"/><path d="M9 21V14a7 7 0 0114 0v7z" fill="#16324f"/><rect x="7" y="21" width="18" height="2.6" rx="1.3" fill="#16324f"/><circle cx="16" cy="25.6" r="1.9" fill="#16324f"/></svg>`;

const ldJson = (obj) => `<script type="application/ld+json">${JSON.stringify(obj).replace(/</g, "\\u003c")}</script>`;

export function layout(env, { title, desc = "", body, canonical = "", noindex = false, ads = true, jsonld = null }) {
  const b = bizInfo(env), origin = env.ORIGIN || "";
  const adsTag = ads && env.ADSENSE_CLIENT
    ? `<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${esc(env.ADSENSE_CLIENT)}" crossorigin="anonymous"></script>` : "";
  const url = canonical ? origin + canonical : "";
  const bizHtml = b.placeholder
    ? `<span class="warn">사업자 정보가 아직 입력되지 않았습니다 (운영자: wrangler.toml 의 BIZ_INFO 를 채워 주세요).</span>`
    : [["상호", b.name], ["대표", b.owner], ["사업자등록번호", b.regno], ["통신판매업신고", b.mailorder], ["주소", b.addr]]
        .filter(([, v]) => v).map(([k, v]) => `<span>${k} ${esc(v)}</span>`).join("")
      + (b.email ? `<span>문의 <a href="mailto:${esc(b.email)}">${esc(b.email)}</a></span>` : "") + (b.tel ? `<span>전화 ${esc(b.tel)}</span>` : "");
  return `<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(desc)}">
${url ? `<link rel="canonical" href="${esc(url)}"><meta property="og:url" content="${esc(url)}">` : ""}${noindex ? '<meta name="robots" content="noindex,follow">' : ""}
<meta property="og:type" content="website"><meta property="og:site_name" content="입찰알리미"><meta property="og:locale" content="ko_KR">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}">
<meta name="theme-color" content="#16324f"><link rel="icon" href="${FAVICON}">
${env.NAVER_VERIFY ? `<meta name="naver-site-verification" content="${esc(env.NAVER_VERIFY)}">` : ""}${env.GOOGLE_VERIFY ? `<meta name="google-site-verification" content="${esc(env.GOOGLE_VERIFY)}">` : ""}
<style>${CSS}</style>${adsTag}${jsonld ? ldJson(jsonld) : ""}</head><body>
<a class="skip" href="#main">본문으로 건너뛰기</a>
<header class="top"><div class="in"><a class="logo" href="/">${LOGO}입찰알리미</a>
<nav aria-label="주 메뉴"><a href="/">공고 검색</a><a href="/alerts#how">이용 방법</a><a href="/alerts#price">요금</a><a class="pill" href="/alerts">무료로 시작</a></nav></div></header>
<main id="main">${body}</main>
<footer><div>공공데이터포털의 조달청 나라장터 입찰공고정보를 이용합니다. 입찰 참가 전 반드시 나라장터 원문 공고를 확인하세요.</div>
<div class="biz">${bizHtml}</div>
<div><a href="/terms">이용약관</a> · <a href="/terms#refund">환불정책</a> · <a href="/terms#privacy">개인정보처리방침</a></div></footer>
</body></html>`;
}

const adSlot = (env) => env.ADSENSE_CLIENT
  ? `<div class="ad-slot"><ins class="adsbygoogle" style="display:block" data-ad-client="${esc(env.ADSENSE_CLIENT)}" data-ad-slot="${esc(env.ADSENSE_SLOT || "")}" data-ad-format="auto" data-full-width-responsive="true"></ins><script>(adsbygoogle=window.adsbygoogle||[]).push({});</script></div>` : "";

function ddBadge(clse, big = false) {
  const d = dday(clse);
  if (!d) return "";
  const cls = d === "마감" ? "end" : d === "오늘 마감" || /^D-[1-3]$/.test(d) ? "hot" : "";
  return `<span class="dd ${cls}"${big ? ' style="font-size:.95rem;padding:3px 10px"' : ""}>${d}</span>`;
}
const kindCls = (k) => `k${KIND_LIST.indexOf(k) + 1}`;

export function bidListItem(b) {
  return `<a class="bid" href="/bid/${encodeURIComponent(b.id)}">
    <div class="bid-main">
      <div class="meta"><span class="tag ${kindCls(b.kind)}">${esc(b.kind)}</span>${esc(b.dminstt || b.org)}${b.contract_method ? ` · ${esc(b.contract_method)}` : ""}${b.ntce_kind && b.ntce_kind !== "등록공고" ? ` · <b>${esc(b.ntce_kind)}</b>` : ""}</div>
      <div class="t">${esc(b.name)}</div>
      <div class="meta">${b.regions ? `참가 지역 ${esc(b.regions)}` : "지역 제한 없음"}${b.category ? ` · ${esc(b.category)}` : ""}</div>
    </div>
    <div class="bid-side"><span class="amt">${won(b.presmpt)}</span> ${ddBadge(b.clse_dt)} <span class="meta">${b.clse_dt ? `${esc(b.clse_dt.slice(5, 16))} 마감` : "마감일 원문 확인"}</span></div>
  </a>`;
}

const SORTS = { new: "최신 공고순", clse: "마감 임박순", amt: "금액 큰순" };
const n = (v) => Number(v || 0).toLocaleString("ko-KR");
const priceLine = (price, payDays = 30, trial = 7) => `${trial}일 무료 · 카드 등록 없음 · 이후 ${payDays}일 ${n(price)}원 · 자동결제 없음`;

export function homePage(env, { q, kind, region, category, sort, page, rows, total, lastSync, stats, price, perPage, maxPage, landing }) {
  const filtered = !!(q || kind || region || category);
  const subject = [region, category || q, kind].filter(Boolean).join(" ");
  const h1 = filtered ? `${esc(subject)} 입찰공고` : "나라장터 입찰공고, 우리 회사 것만 골라 보세요";
  const lead = filtered
    ? `진행 중인 ${esc(subject)} 관련 나라장터 공고 ${n(total)}건입니다. 조건을 저장하면 새 공고를 매일 아침 메일로 받아볼 수 있습니다.`
    : "물품·용역·공사 공고를 매시간 모읍니다. 키워드·지역·금액만 정해 두면, 참가할 수 있는 새 공고만 매일 아침 7시 메일로 보내드립니다.";
  // 페이지 주소: 고정 주소(landing)는 그 주소를, 아니면 "/" 에 조건을 붙인다
  const qs = (over = {}) => {
    const v = { q: landing ? "" : q, kind: landing ? "" : kind, region: landing ? "" : region, sort: sort === "new" ? "" : sort, page: "", ...over };
    const s = Object.entries(v).filter(([, x]) => x).map(([k, x]) => `${k}=${encodeURIComponent(x)}`).join("&");
    return `${landing || "/"}${s ? `?${s}` : ""}`;
  };
  const alertsHref = `/alerts${q || category ? `?q=${encodeURIComponent(q || category)}` : ""}`;
  const from = (page - 1) * perPage + 1, to = Math.min(page * perPage, total);
  const hasNext = page * perPage < total && page < maxPage;
  const pager = total > perPage ? `<nav class="pager" aria-label="페이지">
      ${page > 1 ? `<a class="btn ghost" href="${esc(qs({ page: page > 2 ? String(page - 1) : "" }))}">← 이전</a>` : "<span></span>"}
      <span class="muted">${n(page)} / ${n(Math.min(maxPage, Math.ceil(total / perPage)))} 쪽</span>
      ${hasNext ? `<a class="btn ghost" href="${esc(qs({ page: String(page + 1) }))}">다음 →</a>` : "<span></span>"}
    </nav>${page >= maxPage && page * perPage < total ? '<p class="muted">더 보려면 키워드나 지역으로 조건을 좁혀 주세요.</p>' : ""}` : "";
  const empty = `<div class="notice">조건에 맞는 진행 중 공고가 지금은 없습니다. ${filtered ? `<a href="/">조건 초기화</a> · ` : ""}<a href="${esc(alertsHref)}" rel="nofollow">새 공고가 올라오면 메일로 받기</a></div>`;
  const body = `
  <section class="hero">
    <span class="eyebrow">조달청 나라장터 공식 데이터 · 매시간 갱신</span>
    <h1>${h1}</h1>
    <p class="lead">${lead}</p>
    <form class="search" method="get" action="/" role="search">
      <div class="q"><label for="q">키워드</label><input id="q" name="q" value="${esc(q || category)}" placeholder="예: 청소, CCTV, 홈페이지, 도장공사" autocomplete="off"></div>
      <div><label for="kind">구분</label><select id="kind" name="kind">${["", ...KIND_LIST].map((k) => `<option value="${k}" ${k === kind ? "selected" : ""}>${k || "전체"}</option>`).join("")}</select></div>
      <div><label for="region">참가 가능 지역</label><select id="region" name="region">${["", ...REGIONS].map((r) => `<option value="${r}" ${r === region ? "selected" : ""}>${r || "전국"}</option>`).join("")}</select></div>
      <div><label for="sort">정렬</label><select id="sort" name="sort">${Object.entries(SORTS).map(([k, v]) => `<option value="${k}" ${k === sort ? "selected" : ""}>${v}</option>`).join("")}</select></div>
      <div class="go"><button type="submit" class="btn">검색</button></div>
    </form>
    <div class="stats">
      <span class="stat"><b>${n(stats.today)}</b>건 오늘 새 공고</span>
      <a class="stat hot" href="/?sort=clse"><b>${n(stats.closing)}</b>건 48시간 안에 마감</a>
      ${lastSync ? `<span class="stat">마지막 수집 ${esc(lastSync.slice(5))}</span>` : ""}
    </div>
  </section>
  <div class="chips" style="margin:0 2px 16px"><span class="lbl">많이 찾는 업종</span>${SEED_KEYWORDS.map((k) => `<a class="chip${k === q ? " on" : ""}" href="/k/${encodeURIComponent(k)}">${esc(k)}</a>`).join("")}</div>
  <section class="card cta">
    <div><h2>찾는 공고, 매일 아침 메일로 받으세요</h2>
      <p>지역제한 때문에 참가 못 하는 공고는 빼고, 마감 48시간 전에 한 번 더 알려드립니다.</p>
      <p class="fine">${priceLine(price, Number(env.PAY_DAYS || 30), Number(env.TRIAL_DAYS || 7))}</p></div>
    <a class="btn big" href="${esc(alertsHref)}" rel="nofollow">${Number(env.TRIAL_DAYS || 7)}일 무료로 시작하기 →</a>
  </section>
  ${adSlot(env)}
  <section class="card">
    <div class="listhead"><h2>${filtered ? `${esc(subject)} 진행 중 공고` : "진행 중인 공고"}</h2>
      <span class="muted">${total ? `${n(total)}건 중 ${n(from)}–${n(to)}` : "0건"} · ${SORTS[sort]}${filtered ? ` · <a href="/">조건 초기화</a>` : ""}</span></div>
    ${rows.length ? rows.map(bidListItem).join("") : empty}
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
    <div class="links">${REGIONS.map((r) => `<a href="/region/${encodeURIComponent(r)}">${r}</a>`).join("")}</div>
  </section>`;
  const title = filtered ? `${subject} 입찰공고 - 나라장터 진행 중 공고${page > 1 ? ` (${page}쪽)` : ""} | 입찰알리미` : "나라장터 입찰공고 검색·맞춤 이메일 알림 | 입찰알리미";
  const desc = filtered
    ? `${subject} 관련 나라장터 입찰공고 ${n(total)}건. 추정가격·마감일·참가 가능 지역을 한눈에 보고, 새 공고를 매일 아침 이메일로 받아보세요.`
    : "조달청 나라장터 물품·용역·공사 입찰공고를 키워드·지역·금액으로 검색하고, 우리 회사가 참가할 수 있는 새 공고만 매일 아침 이메일로 받아보세요. 7일 무료.";
  // 색인 대상: 홈, 고정 주소, 키워드만 있는 검색. 그 밖의 조합·2쪽 이후·결과 0건은 색인 제외
  const simple = sort === "new" && page === 1;
  const canonical = landing ? landing : !filtered ? "/" : q && !kind && !region ? `/?q=${encodeURIComponent(q)}` : "";
  const noindex = !simple || !canonical || (filtered && total === 0);
  return layout(env, { title, desc, body, canonical: noindex ? "" : canonical, noindex,
    jsonld: !filtered && env.ORIGIN ? { "@context": "https://schema.org", "@type": "WebSite", name: "입찰알리미", url: env.ORIGIN + "/" } : null });
}

export function bidPage(env, b, related, { state, latestId }) {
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
    canceled: `<div class="notice err"><b>취소된 공고입니다.</b> 아래에서 비슷한 진행 중 공고를 확인하세요.</div>`,
    superseded: `<div class="notice warnbox"><b>정정된 공고입니다.</b> <a href="/bid/${encodeURIComponent(latestId)}">최신 차수 공고 보기 →</a></div>`,
    closed: `<div class="notice"><b>마감된 공고입니다.</b> 같은 분류의 새 공고가 올라오면 메일로 받아보세요. <a href="${esc(alertsHref)}" rel="nofollow">무료 알림 받기</a></div>`,
    open: "",
  }[state];
  const sum = [["추정가격", b.presmpt ? won(b.presmpt) : ""], ["입찰마감", b.clse_dt ? esc(b.clse_dt.slice(0, 16)) : ""], ["참가 지역", b.regions ? esc(b.regions) : "제한 없음"], ["계약방법", esc(b.contract_method)]]
    .filter(([, v]) => v).map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join("");
  const relatedHtml = related.length ? `<section class="card"><h2>비슷한 진행 중 공고</h2>${related.map(bidListItem).join("")}</section>` : "";
  const cta = `<section class="card cta">
    <div><h2>${b.category ? "이런 공고를 놓치지 않으려면" : "이런 공고를 매일 아침 메일로 받으세요"}</h2>
      <p>${b.category ? `"${esc(b.category)}" 같은 조건을 저장하면 새 공고를 매일 아침 메일로 보내드립니다.` : "키워드·지역·금액 조건을 저장하면 맞는 공고만 골라 보내드립니다."}</p>
      <p class="fine">${priceLine(Number(env.PRICE || 9900), Number(env.PAY_DAYS || 30), Number(env.TRIAL_DAYS || 7))}</p></div>
    <a class="btn big" href="${esc(alertsHref)}" rel="nofollow">무료 알림 받기 →</a>
  </section>`;
  const body = `
  <nav class="crumb" aria-label="현재 위치"><a href="/">공고 검색</a> › <a href="/kind/${encodeURIComponent(b.kind)}">${esc(b.kind)}</a>${b.category ? ` › <a href="/c/${encodeURIComponent(b.category)}">${esc(b.category)}</a>` : ""}</nav>
  ${banner}
  <section class="card">
    <div class="meta"><a class="tag ${kindCls(b.kind)}" href="/kind/${encodeURIComponent(b.kind)}">${esc(b.kind)}</a>${esc(b.ntce_kind)} · 공고번호 ${esc(b.no)}-${esc(b.ord)}</div>
    <h1>${esc(b.name)}</h1>
    <p>${ddBadge(b.clse_dt, true)} <span class="muted">${esc(b.dminstt || b.org)}</span></p>
    <div class="sum">${sum}</div>
    <p><a class="btn navy" href="${esc(b.url)}" target="_blank" rel="noopener nofollow">나라장터 원문 공고 보기 →</a>${open ? ` <a class="btn ghost" href="${esc(alertsHref)}" rel="nofollow">비슷한 공고 알림 받기</a>` : ""}</p>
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
  ${open ? relatedHtml : ""}`;
  const org = b.dminstt || b.org;
  const crumbs = env.ORIGIN ? { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [
    { "@type": "ListItem", position: 1, name: "공고 검색", item: env.ORIGIN + "/" },
    { "@type": "ListItem", position: 2, name: `${b.kind} 입찰공고`, item: `${env.ORIGIN}/kind/${encodeURIComponent(b.kind)}` },
    { "@type": "ListItem", position: 3, name: b.name },
  ] } : null;
  return layout(env, {
    title: `${b.name} - ${org} ${b.kind} 입찰공고 | 입찰알리미`,
    desc: [`${org} ${b.kind} 입찰공고`, b.presmpt ? `추정가격 ${won(b.presmpt)}` : "", b.clse_dt ? `입찰마감 ${b.clse_dt.slice(0, 16)}` : "", b.contract_method, b.regions ? `참가 지역 ${b.regions}` : ""].filter(Boolean).join(" · "),
    body, jsonld: crumbs,
    // 정정 전 차수는 최신 차수를 대표 주소로, 취소 공고는 색인 제외
    canonical: state === "canceled" ? "" : `/bid/${encodeURIComponent(latestId)}`, noindex: state === "canceled",
  });
}

export function subForm(s = {}, action = "subscribe", trial = 7) {
  const kinds = (s.kinds || "물품,용역,공사").split(",");
  const sub = action === "subscribe";
  return `<form id="subform" novalidate>
    <label for="keywords">키워드 <span class="req" aria-hidden="true">*</span><span class="hint">쉼표로 여러 개. 공고명·분류·기관명에 하나라도 들어 있으면 알림</span></label>
    <input id="keywords" name="keywords" required value="${esc(s.keywords || "")}" placeholder="예: 청소, 방역, 시설관리">
    <label for="excludes">제외 키워드 <span class="hint">이 단어가 들어간 공고는 빼고 보냅니다 (선택)</span></label>
    <input id="excludes" name="excludes" value="${esc(s.excludes || "")}" placeholder="예: 학교, 교육청">
    <fieldset class="chk"><legend>구분</legend>${KIND_LIST.map((k) => `<label class="ck"><input type="checkbox" name="kinds" value="${k}" ${kinds.includes(k) ? "checked" : ""}> ${k}</label>`).join("")}</fieldset>
    <label for="region">우리 회사 소재지 <span class="hint">다른 지역 업체만 참가할 수 있는 공고를 빼고 보냅니다</span></label>
    <select id="region" name="region">${["", ...REGIONS].map((r) => `<option value="${r}" ${r === (s.region || "") ? "selected" : ""}>${r || "선택 안 함 (전체 공고 받기)"}</option>`).join("")}</select>
    <div class="two">
      <div><label for="min_amt">최소 추정가격 <span class="hint">만원 단위 (선택)</span></label><input id="min_amt" name="min_amt" type="number" inputmode="numeric" min="0" placeholder="예: 1000" value="${s.min_amt ? s.min_amt / 1e4 : ""}"></div>
      <div><label for="max_amt">최대 추정가격 <span class="hint">만원 단위 (선택)</span></label><input id="max_amt" name="max_amt" type="number" inputmode="numeric" min="0" placeholder="예: 50000" value="${s.max_amt ? s.max_amt / 1e4 : ""}"></div>
    </div>
    ${sub ? `<label for="email">받을 이메일 <span class="req" aria-hidden="true">*</span></label><input id="email" name="email" type="email" required autocomplete="email" inputmode="email" placeholder="you@company.com">
    <p style="margin:12px 0 0"><label class="ck"><input type="checkbox" id="agree" required> <span><a href="/terms" target="_blank" rel="noopener">이용약관</a>에 동의합니다 (필수)</span></label><br>
    <label class="ck"><input type="checkbox" id="agree2" required> <span><a href="/terms#privacy" target="_blank" rel="noopener">개인정보 수집·이용</a>에 동의합니다 (필수)</span></label></p>
    <p class="muted" style="margin:0 0 4px">수집 항목: 이메일 주소 · 목적: 맞춤 공고 알림 발송 · 보유: 수신 중단 시 즉시 삭제</p>` : ""}
    <p class="notice" id="msg" role="status" aria-live="polite"></p>
    <p><button type="submit" class="btn navy${sub ? " big" : ""}" id="submit">${sub ? `${trial}일 무료 체험 시작` : "조건 저장"}</button></p>
    ${sub ? `<p class="muted">카드 등록 없이 이메일만으로 시작합니다. 체험이 끝나도 직접 결제하지 않으면 요금이 청구되지 않습니다.</p>` : ""}
  </form>
  <script>
  document.getElementById("subform").onsubmit = async (e) => {
    e.preventDefault();
    const form = e.target, f = new FormData(form), msg = document.getElementById("msg"), btn = document.getElementById("submit"), label = btn.textContent;
    const say = (cls, html) => { msg.className = "notice " + cls; msg.innerHTML = html; };
    if (!String(f.get("keywords") || "").trim()) { say("err", "키워드를 하나 이상 입력해 주세요."); form.keywords.focus(); return; }
    ${sub ? `if (!form.email.checkValidity()) { say("err", "이메일 주소를 확인해 주세요."); form.email.focus(); return; }
    if (!document.getElementById("agree").checked || !document.getElementById("agree2").checked) { say("err", "이용약관과 개인정보 수집·이용에 동의해 주세요."); return; }` : ""}
    const data = { email: f.get("email"), keywords: f.get("keywords"), excludes: f.get("excludes"), kinds: f.getAll("kinds").join(","),
      region: f.get("region"), min_amt: Number(f.get("min_amt") || 0) * 1e4, max_amt: Number(f.get("max_amt") || 0) * 1e4 };
    btn.disabled = true; btn.textContent = "처리 중…";
    const r = await fetch("${sub ? "/api/subscribe" : "/api/sub/" + esc(s.id || "")}", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data) }).then((r) => r.json()).catch(() => ({}));
    let out = r.message || r.error || "연결에 문제가 있습니다. 잠시 후 다시 시도해 주세요.";
    if (r.ok && r.preview != null) out += "<br>지금 조건에 맞는 진행 중 공고: <b>" + r.preview + "건</b>" + (r.preview === 0 ? " (키워드를 넓히면 더 많은 공고를 받을 수 있습니다)" : "");
    say(r.ok ? "ok" : "err", out);
    btn.textContent = label;
    if (r.ok && ${sub}) btn.style.display = "none"; else btn.disabled = false;
  };
  </script>`;
}

export function alertsPage(env, q, { price, payDays, trialDays, sample }) {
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
    ["메일은 언제 오나요?", "조건에 맞는 새 공고가 있는 날 아침 7시에 한 번 옵니다. 새 공고가 없는 날은 보내지 않습니다. 마감 48시간 안에 들어온 공고는 한 번 더 알려드립니다."],
    ["조건을 바꾸거나 그만 받으려면요?", "메일 하단의 관리 페이지 링크에서 언제든 조건을 바꾸거나 [알림 수신 중단]을 누르면 됩니다. 로그인·비밀번호가 없습니다."],
    ["환불이 되나요?", `결제 후 7일 이내에 요청하시면 남은 기간을 일할 계산해 환불합니다. 자세한 내용은 환불정책을 확인하세요.`],
    ["나라장터에서 직접 보면 되지 않나요?", "매일 직접 검색하면 됩니다. 입찰알리미는 그 반복 작업을 대신해, 참가할 수 있는 공고만 추려서 아침마다 보내드리는 서비스입니다. 입찰 참가 자체는 나라장터에서 하셔야 합니다."],
  ];
  const body = `
  <section class="hero">
    <span class="eyebrow">${trialDays}일 무료 · 카드 등록 없음</span>
    <h1>매일 아침 7시, 우리 회사가 참가할 수 있는 새 공고만</h1>
    <p class="lead">나라장터를 매일 뒤지는 대신, 조건에 맞는 입찰공고만 메일로 받아보세요. 공고 하나를 놓치면 계약 하나를 놓칩니다.</p>
    <div class="stats"><a class="stat hot" href="#start">무료로 시작하기 ↓</a><a class="stat" href="#how">이용 방법</a><a class="stat" href="#price">요금</a><a class="stat" href="#faq">자주 묻는 질문</a></div>
  </section>
  <div class="split">
    <section class="card" id="start">
      <h2>알림 조건 저장하기</h2>
      ${subForm({ keywords: q }, "subscribe", trialDays)}
    </section>
    <div>
      <section class="card">
        <h2>이런 메일이 도착합니다</h2>
        ${mail}
        <p class="muted" style="margin:10px 0 0">${sampleRows.length ? "지금 진행 중인 실제 공고로 만든 예시입니다. 실제 메일에는 내 조건에 맞는 공고만 담깁니다." : ""}</p>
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
    body, canonical: "/alerts",
    jsonld: { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: faq.map(([a, b]) => ({ "@type": "Question", name: a, acceptedAnswer: { "@type": "Answer", text: b } })) },
  });
}

export function managePage(env, s, matched, { price, payDays, paid, lastOrder, hasPaid }) {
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
      ? `<p class="notice ${daysLeft <= 3 ? "warnbox" : "ok"}"><b>${hasPaid ? "이용 중" : "무료 체험 중"} · ${daysLeft}일 남음</b> (${esc(until)}까지) · 자동결제 없음${daysLeft <= 3 ? "<br>지금 연장해도 남은 기간 뒤에 " + payDays + "일이 더해집니다." : ""}</p>`
      : s.paid_until
        ? `<p class="notice err"><b>이용 기간이 끝나 알림이 멈췄습니다.</b> 지금 조건에 맞는 진행 중 공고가 ${matched.length}건${closing ? `, 그중 ${closing}건은 48시간 안에 마감` : ""}입니다. 연장하면 다음 아침부터 다시 보내드립니다.</p>`
        : `<p class="notice warnbox"><b>이 이메일은 무료 체험을 이미 사용했습니다.</b> 결제하면 알림이 시작됩니다.</p>`;
  const paidBanner = !paid ? "" : lastOrder === "paid"
    ? '<p class="notice ok"><b>결제가 확인되었습니다. 감사합니다.</b> 이용 기간이 연장되었습니다.</p>'
    : '<p class="notice">결제를 확인하고 있습니다. 완료되면 이용 기간이 자동으로 늘어납니다. 1~2분 뒤 새로고침해 주세요. 결제를 취소했다면 이 안내는 무시하셔도 됩니다.</p>';
  const payCard = `<section class="card" id="pay-card">
    <h2>이용 기간 연장</h2>
    <div class="price"><b style="font-size:1.5rem">${n(price)}원</b><span>/ ${payDays}일 · 1회 결제 · 자동결제 없음</span></div>
    <label for="phone">휴대폰 번호 <span class="hint">결제 요청·확인·환불에만 쓰며 결제대행사 PayApp에 전달됩니다. 광고 문자는 보내지 않습니다.</span></label>
    <input id="phone" type="tel" inputmode="numeric" autocomplete="tel" placeholder="01012345678" style="max-width:320px">
    <p class="notice" id="paymsg" role="status" aria-live="polite"></p>
    <p><button type="button" class="btn" id="pay">${payDays}일 연장 · ${n(price)}원 결제</button></p>
    <p class="muted">${active ? `남은 ${daysLeft}일 뒤에 ${payDays}일이 더해집니다. ` : ""}결제 후 7일 이내 요청 시 남은 기간을 일할 환불합니다. <a href="/terms#refund" target="_blank" rel="noopener">환불정책</a></p>
    <script>
    document.getElementById("pay").onclick = async () => {
      const b = document.getElementById("pay"), m = document.getElementById("paymsg"), label = b.textContent;
      const phone = document.getElementById("phone").value.replace(/\\D/g, "");
      if (!/^01\\d{8,9}$/.test(phone)) { m.className = "notice err"; m.textContent = "휴대폰 번호를 확인해 주세요. (예: 01012345678)"; document.getElementById("phone").focus(); return; }
      b.disabled = true; b.textContent = "결제창을 여는 중…"; m.className = "notice"; m.textContent = "";
      const r = await fetch("/api/order", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sub: "${esc(s.id)}", phone }) }).then((r) => r.json()).catch(() => ({}));
      if (r.payurl) { location.href = r.payurl; return; }
      m.className = "notice err"; m.textContent = r.error || "연결에 문제가 있습니다. 잠시 후 다시 시도해 주세요."; b.disabled = false; b.textContent = label;
    };
    </script>
  </section>`;
  const body = `
  <section class="card">
    <h1>내 입찰 알림</h1>
    <p class="muted" style="margin:0 0 12px">${esc(s.email)}</p>
    ${paidBanner}${status}
    <p class="muted">이 페이지 주소가 로그인 대신입니다. 즐겨찾기에 추가하거나, 받은 메일의 관리 링크를 보관해 두세요. 주소를 다른 사람에게 공유하지 마세요.</p>
  </section>
  ${urgent ? payCard : ""}
  <section class="card"><h2>알림 조건</h2>${subForm(s, "update")}</section>
  <section class="card"><h2>지금 조건에 맞는 진행 중 공고 <span class="muted">${matched.length}건${matched.length > 30 ? " 중 마감 임박 30건" : ""}</span></h2>
    ${matched.slice(0, 30).map(bidListItem).join("") || '<p class="muted">지금은 조건에 맞는 진행 중 공고가 없습니다. 키워드를 넓히거나 제외 키워드를 줄여 보세요.</p>'}</section>
  ${urgent ? "" : payCard}
  <section class="card"><details><summary class="muted" style="cursor:pointer">알림 수신 중단</summary>
    <p class="muted">중단하면 저장한 조건과 이메일 주소${active ? `, 남은 이용 기간 ${daysLeft}일` : ""}이 삭제되며 되돌릴 수 없습니다.</p>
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
    <ul><li>이메일 주소: 맞춤 공고 알림과 서비스 안내 메일 발송</li><li>휴대폰 번호(결제할 때만): 결제 요청·확인, 환불 처리</li><li>알림 조건(키워드·지역·금액): 맞춤 공고 선별</li></ul>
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
