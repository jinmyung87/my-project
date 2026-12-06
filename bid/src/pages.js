// 서버 렌더링 HTML (검색엔진에 잘 잡히도록 공고마다 정적 URL)
import { esc, won, dday } from "./util.js";

const CSS = `
:root{--navy:#1f3a5f;--accent:#c0392b;--bg:#f5f7fa;--line:#d9e0e8}
*{box-sizing:border-box}body{margin:0;font-family:-apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Malgun Gothic",sans-serif;background:var(--bg);color:#1d2733;line-height:1.55}
header{background:var(--navy);color:#fff;padding:18px 16px}header .in{max-width:960px;margin:0 auto;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
header a{color:#fff;text-decoration:none}.logo{font-weight:800;font-size:1.2rem}nav a{margin-left:14px;font-size:.92rem;opacity:.9}
main{max-width:960px;margin:0 auto;padding:16px}.card{background:#fff;border:1px solid var(--line);border-radius:12px;padding:18px;margin-bottom:14px}
h1{font-size:1.35rem;margin:0 0 8px}h2{font-size:1.05rem;color:var(--navy);margin:0 0 10px}
input,select{padding:10px;font-size:1rem;border:1px solid var(--line);border-radius:8px;width:100%}
label{display:block;font-size:.85rem;font-weight:600;margin:8px 0 4px}
.row{display:grid;grid-template-columns:2fr 1fr 1fr 1fr auto;gap:8px;align-items:end}
.btn{display:inline-block;background:#ffd75e;color:#1d2733;font-weight:800;padding:11px 20px;border-radius:999px;text-decoration:none;border:0;font-size:1rem;cursor:pointer;white-space:nowrap}
.btn.navy{background:var(--navy);color:#fff}
.bid{display:block;padding:12px 4px;border-bottom:1px solid #eef1f5;text-decoration:none;color:inherit}
.bid .t{font-weight:700;color:var(--navy)}.meta{font-size:.82rem;color:#6b7785}.dd{color:var(--accent);font-weight:700}
.tag{display:inline-block;font-size:.72rem;padding:1px 7px;border-radius:999px;background:#e8eef5;color:var(--navy);margin-right:4px}
table.kv{width:100%;border-collapse:collapse}table.kv th{width:30%;text-align:left;background:#f1f4f8;font-weight:600}
table.kv th,table.kv td{padding:8px;border-bottom:1px solid #eef1f5;font-size:.93rem;vertical-align:top}
.cta{background:linear-gradient(135deg,#1f3a5f,#2e5c8a);color:#fff}.cta p{margin:.3em 0 .8em}
.muted{color:#6b7785;font-size:.85rem}.ok{color:#1e8449;font-weight:700}.warn{color:var(--accent);font-weight:700}
footer{text-align:center;font-size:.78rem;color:#6b7785;padding:24px 16px 40px}footer a{color:#6b7785}
.ad-slot{margin:14px 0}
@media(max-width:640px){.row{grid-template-columns:1fr 1fr}.row .q{grid-column:1/-1}}`;

export function layout(env, { title, desc = "", body, canonical = "", noindex = false }) {
  const biz = (env.BIZ_INFO || "").split("|").map(esc).join(" · ");
  const ads = env.ADSENSE_CLIENT
    ? `<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${esc(env.ADSENSE_CLIENT)}" crossorigin="anonymous"></script>` : "";
  return `<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(desc)}">
${canonical ? `<link rel="canonical" href="${esc(canonical)}">` : ""}${noindex ? '<meta name="robots" content="noindex">' : ""}
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}">
<style>${CSS}</style>${ads}</head><body>
<header><div class="in"><a class="logo" href="/">📢 입찰알리미</a><nav><a href="/">공고 검색</a><a href="/alerts">맞춤 알림 받기</a></nav></div></header>
<main>${body}</main>
<footer>공공데이터포털 조달청 나라장터 입찰공고정보를 이용합니다. 입찰 참가 전 반드시 나라장터 원문 공고를 확인하세요.<br>${biz}<br><a href="/terms">이용약관·환불정책·개인정보처리방침</a></footer>
</body></html>`;
}

const adSlot = (env) => env.ADSENSE_CLIENT
  ? `<div class="ad-slot"><ins class="adsbygoogle" style="display:block" data-ad-client="${esc(env.ADSENSE_CLIENT)}" data-ad-slot="${esc(env.ADSENSE_SLOT || "")}" data-ad-format="auto" data-full-width-responsive="true"></ins><script>(adsbygoogle=window.adsbygoogle||[]).push({});</script></div>` : "";

export function bidListItem(b) {
  return `<a class="bid" href="/bid/${encodeURIComponent(b.id)}">
    <div class="meta"><span class="tag">${esc(b.kind)}</span>${esc(b.dminstt || b.org)} · ${esc(b.contract_method)}${b.ntce_kind && b.ntce_kind !== "등록공고" ? ` · <b>${esc(b.ntce_kind)}</b>` : ""}</div>
    <div class="t">${esc(b.name)}</div>
    <div class="meta">추정가격 <b>${won(b.presmpt)}</b> · 마감 ${esc((b.clse_dt || "").slice(0, 16))} <span class="dd">${dday(b.clse_dt)}</span>${b.regions ? ` · 지역 ${esc(b.regions)}` : ""}</div>
  </a>`;
}

const KIND_OPTS = ["", "물품", "용역", "공사"];
const SORTS = { new: "최신 공고순", clse: "마감 임박순", amt: "금액 큰순" };

export function homePage(env, { q, kind, region, sort, rows, total, lastSync }) {
  const body = `
  <section class="card">
    <h1>오늘의 나라장터 입찰공고</h1>
    <p class="muted">물품·용역·공사 공고를 매시간 수집합니다. 마지막 수집: ${esc(lastSync || "-")}</p>
    <form class="row" method="get" action="/">
      <div class="q"><label for="q">키워드</label><input id="q" name="q" value="${esc(q)}" placeholder="예: 청소, CCTV, 홈페이지, 도장공사"></div>
      <div><label for="kind">구분</label><select id="kind" name="kind">${KIND_OPTS.map((k) => `<option value="${k}" ${k === kind ? "selected" : ""}>${k || "전체"}</option>`).join("")}</select></div>
      <div><label for="region">참가 가능 지역</label><input id="region" name="region" value="${esc(region)}" placeholder="예: 부산"></div>
      <div><label for="sort">정렬</label><select id="sort" name="sort">${Object.entries(SORTS).map(([k, v]) => `<option value="${k}" ${k === sort ? "selected" : ""}>${v}</option>`).join("")}</select></div>
      <div><button class="btn navy">검색</button></div>
    </form>
  </section>
  <section class="card cta">
    <h2 style="color:#fff">찾는 공고, 매일 아침 메일로 받으세요</h2>
    <p>키워드·지역·금액 조건만 정하면, 우리 회사가 참가할 수 있는 공고만 골라 매일 아침 7시에 보내드립니다. 마감 48시간 전 알림도 함께 갑니다.</p>
    <a class="btn" href="/alerts${q ? `?q=${encodeURIComponent(q)}` : ""}">7일 무료로 시작하기 →</a>
  </section>
  ${adSlot(env)}
  <section class="card">
    <h2>${q || kind || region ? "검색 결과" : "진행 중인 공고"} <span class="muted">${total.toLocaleString("ko-KR")}건</span></h2>
    ${rows.length ? rows.map(bidListItem).join("") : '<p class="muted">조건에 맞는 진행 중 공고가 없습니다.</p>'}
  </section>`;
  const title = q ? `${q} 입찰공고 - 나라장터 진행 중 공고 | 입찰알리미` : "오늘의 나라장터 입찰공고 검색·맞춤 알림 | 입찰알리미";
  return layout(env, { title, desc: "조달청 나라장터 물품·용역·공사 입찰공고를 키워드·지역·금액으로 검색하고, 우리 회사 맞춤 공고를 매일 아침 이메일로 받아보세요.", body, canonical: q ? "" : "/" });
}

export function bidPage(env, b, related) {
  const raw = JSON.parse(b.raw || "{}");
  const row = (k, v) => (v ? `<tr><th>${k}</th><td>${v}</td></tr>` : "");
  const lowBid = b.presmpt && b.lwlt_rate ? Math.ceil((b.presmpt * b.lwlt_rate) / 100) : null;
  const body = `
  <section class="card">
    <div class="meta"><span class="tag">${esc(b.kind)}</span>${esc(b.ntce_kind)} · 공고번호 ${esc(b.no)}-${esc(b.ord)}</div>
    <h1>${esc(b.name)}</h1>
    <p><span class="dd" style="font-size:1.1rem">${dday(b.clse_dt)}</span> <span class="muted">입찰마감 ${esc(b.clse_dt)}</span></p>
    <table class="kv">
      ${row("공고기관", esc(b.org))}
      ${row("수요기관", esc(b.dminstt))}
      ${row("추정가격", b.presmpt ? `${b.presmpt.toLocaleString("ko-KR")}원 (${won(b.presmpt)})` : "")}
      ${row("배정예산", b.budget ? `${b.budget.toLocaleString("ko-KR")}원` : "")}
      ${row("계약방법", esc(b.contract_method))}
      ${row("낙찰방법", esc(b.award_method))}
      ${row("낙찰하한율", b.lwlt_rate ? `${b.lwlt_rate}%` : "")}
      ${row("참가가능지역", esc(b.regions) || "제한 없음(원문 확인)")}
      ${row("업종(면허) 제한", esc(b.licenses))}
      ${row("분류", esc(b.category))}
      ${row("공고일시", esc(b.ntce_dt))}
      ${row("입찰참가자격 등록마감", esc(raw.bidQlfctRgstDt))}
      ${row("입찰개시", esc(raw.bidBeginDt))}
      ${row("입찰마감", esc(b.clse_dt))}
      ${row("개찰일시", esc(b.openg_dt))}
      ${row("담당자", raw.ntceInsttOfclNm ? `${esc(raw.ntceInsttOfclNm)} ${esc(raw.ntceInsttOfclTelNo)}` : "")}
    </table>
    ${lowBid ? `<p class="muted">참고: 추정가격 × 낙찰하한율 = 약 <b>${lowBid.toLocaleString("ko-KR")}원</b>. 실제 하한은 개찰 시 결정되는 예정가격 기준이니 원문을 확인하세요.</p>` : ""}
    <p><a class="btn navy" href="${esc(b.url)}" target="_blank" rel="noopener nofollow">나라장터 원문 공고 보기 →</a></p>
  </section>
  ${adSlot(env)}
  <section class="card cta">
    <h2 style="color:#fff">이런 공고를 놓치지 않으려면</h2>
    <p>"${esc(b.category || b.kind)}" 같은 조건을 저장하면 새 공고를 매일 아침 메일로 보내드립니다.</p>
    <a class="btn" href="/alerts?q=${encodeURIComponent(b.category || "")}">7일 무료 알림 받기 →</a>
  </section>
  ${related.length ? `<section class="card"><h2>비슷한 진행 중 공고</h2>${related.map(bidListItem).join("")}</section>` : ""}`;
  return layout(env, {
    title: `${b.name} | ${b.dminstt || b.org} 입찰공고`,
    desc: `${b.dminstt || b.org} ${b.kind} 입찰공고. 추정가격 ${won(b.presmpt)}, 입찰마감 ${(b.clse_dt || "").slice(0, 16)}, ${b.contract_method}.`,
    body, canonical: `/bid/${b.id}`,
  });
}

const REGIONS = ["", "서울", "부산", "대구", "인천", "광주", "대전", "울산", "세종", "경기", "강원", "충북", "충남", "전북", "전남", "경북", "경남", "제주"];

export function subForm(s = {}, action = "subscribe") {
  const kinds = (s.kinds || "물품,용역,공사").split(",");
  return `<form id="subform">
    ${action === "subscribe" ? `<label for="email">받을 이메일</label><input id="email" name="email" type="email" required placeholder="you@company.com">` : ""}
    <label for="keywords">키워드 (쉼표로 여러 개, 하나라도 포함되면 알림)</label>
    <input id="keywords" name="keywords" required value="${esc(s.keywords || "")}" placeholder="예: 청소, 방역, 시설관리">
    <label for="excludes">제외 키워드 (선택)</label>
    <input id="excludes" name="excludes" value="${esc(s.excludes || "")}" placeholder="예: 학교, 교육청">
    <label>구분</label>
    <div>${["물품", "용역", "공사"].map((k) => `<label style="display:inline;font-weight:400;margin-right:14px"><input type="checkbox" name="kinds" value="${k}" ${kinds.includes(k) ? "checked" : ""} style="width:auto"> ${k}</label>`).join("")}</div>
    <label for="region">우리 회사 소재지 (지역제한 공고 중 참가 못 하는 공고 제외)</label>
    <select id="region" name="region">${REGIONS.map((r) => `<option value="${r}" ${r === (s.region || "") ? "selected" : ""}>${r || "선택 안 함 (전체)"}</option>`).join("")}</select>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
      <div><label for="min_amt">최소 추정가격 (만원)</label><input id="min_amt" name="min_amt" type="number" min="0" value="${s.min_amt ? s.min_amt / 1e4 : ""}"></div>
      <div><label for="max_amt">최대 추정가격 (만원)</label><input id="max_amt" name="max_amt" type="number" min="0" value="${s.max_amt ? s.max_amt / 1e4 : ""}"></div>
    </div>
    ${action === "subscribe" ? `<p class="muted"><label style="display:inline;font-weight:400"><input type="checkbox" id="agree" required style="width:auto"> <a href="/terms" target="_blank">이용약관·개인정보 수집</a>에 동의합니다.</label></p>` : ""}
    <p><button class="btn navy" id="submit">${action === "subscribe" ? "7일 무료 체험 시작" : "조건 저장"}</button></p>
    <p class="muted" id="msg"></p>
  </form>
  <script>
  document.getElementById("subform").onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const data = { email: f.get("email"), keywords: f.get("keywords"), excludes: f.get("excludes"), kinds: f.getAll("kinds").join(","),
      region: f.get("region"), min_amt: Number(f.get("min_amt") || 0) * 1e4, max_amt: Number(f.get("max_amt") || 0) * 1e4 };
    const msg = document.getElementById("msg");
    msg.textContent = "저장 중…";
    const r = await fetch("${action === "subscribe" ? "/api/subscribe" : "/api/sub/" + esc(s.id || "")}", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data) }).then((r) => r.json()).catch(() => ({}));
    msg.innerHTML = r.message || r.error || "오류가 발생했습니다.";
    if (r.preview != null) msg.innerHTML += "<br>지금 조건으로 진행 중인 공고: <b>" + r.preview + "건</b>";
  };
  </script>`;
}

export function alertsPage(env, q, price) {
  const body = `
  <section class="card">
    <h1>맞춤 입찰공고 알림</h1>
    <p>매일 아침 7시, <b>우리 회사가 참가할 수 있는 새 공고만</b> 골라 메일로 보내드립니다.</p>
    <ul>
      <li>✔ 물품·용역·공사 나라장터 공고 매시간 수집</li>
      <li>✔ 키워드·제외어·금액·지역제한 조건으로 걸러서 발송</li>
      <li>✔ 마감 48시간 전 다시 알림</li>
      <li>✔ <b>7일 무료</b>, 이후 30일 ${price.toLocaleString("ko-KR")}원 (자동결제 없음)</li>
    </ul>
  </section>
  <section class="card">${subForm({ keywords: q })}</section>`;
  return layout(env, { title: "나라장터 입찰공고 맞춤 알림 - 매일 아침 이메일 | 입찰알리미", desc: "키워드·지역·금액 조건에 맞는 나라장터 입찰공고를 매일 아침 이메일로 받아보세요. 7일 무료.", body, canonical: "/alerts" });
}

export function managePage(env, s, matched, price, paid = false) {
  const now = new Date().toISOString();
  const active = s.paid_until && s.paid_until > now;
  const body = `
  ${paid ? '<section class="card" style="border-color:#1e8449"><b class="ok">결제해 주셔서 감사합니다.</b> 결제가 확인되면 이용 기간이 자동으로 30일 늘어납니다. 반영이 안 보이면 잠시 후 새로고침하세요.</section>' : ""}
  <section class="card">
    <h1>내 입찰 알림</h1>
    <p>${esc(s.email)} · ${s.confirmed ? (active ? `<span class="ok">이용 중</span> (${esc(s.paid_until.slice(0, 10))}까지)` : '<span class="warn">이용 기간 만료</span>') : '<span class="warn">이메일 확인 전</span>'}</p>
    <p class="muted">이 페이지 주소가 로그인 대신입니다. 북마크해 두세요.</p>
  </section>
  <section class="card">
    <h2>이용 기간 연장</h2>
    <label for="phone">휴대폰 번호 (결제 확인용)</label><input id="phone" type="tel" placeholder="01012345678">
    <p><button class="btn" id="pay">30일 연장 · ${price.toLocaleString("ko-KR")}원 결제</button></p>
    <p class="muted" id="paymsg"></p>
    <script>
    document.getElementById("pay").onclick = async () => {
      const phone = document.getElementById("phone").value.replace(/\\D/g, "");
      const m = document.getElementById("paymsg");
      if (!/^01\\d{8,9}$/.test(phone)) { m.textContent = "휴대폰 번호를 확인해 주세요."; return; }
      m.textContent = "결제창을 여는 중…";
      const r = await fetch("/api/order", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sub: "${esc(s.id)}", phone }) }).then((r) => r.json()).catch(() => ({}));
      if (r.payurl) location.href = r.payurl; else m.textContent = r.error || "오류가 발생했습니다.";
    };
    </script>
  </section>
  <section class="card"><h2>알림 조건</h2>${subForm(s, "update")}</section>
  <section class="card"><h2>현재 조건에 맞는 진행 중 공고 (${matched.length}건)</h2>${matched.slice(0, 30).map(bidListItem).join("") || '<p class="muted">없음</p>'}</section>
  <section class="card"><a href="/unsubscribe/${esc(s.id)}" class="muted">알림 수신 중단</a></section>`;
  return layout(env, { title: "내 입찰 알림 | 입찰알리미", body, noindex: true });
}

export function messagePage(env, title, html) {
  return layout(env, { title, body: `<section class="card"><h1>${esc(title)}</h1>${html}</section>`, noindex: true });
}

export function termsPage(env, price) {
  const biz = (env.BIZ_INFO || "").split("|").map(esc);
  return layout(env, { title: "이용약관·환불정책·개인정보처리방침 | 입찰알리미", noindex: true, body: `
  <section class="card"><h2>이용약관</h2>
  <p>1. 서비스는 공공데이터포털의 조달청 나라장터 입찰공고정보를 수집해 검색과 맞춤 이메일 알림을 제공합니다.</p>
  <p>2. 유료 이용권은 결제 시점부터 30일간 유효하며 자동 결제되지 않습니다. 가격: 30일 ${price.toLocaleString("ko-KR")}원.</p>
  <p>3. 공고 정보는 원천 데이터의 지연·누락·변경이 있을 수 있으며, 입찰 참가 전 반드시 나라장터 원문을 확인해야 합니다. 서비스는 정보 누락·지연으로 인한 입찰 손실에 대해 고의 또는 중과실이 없는 한 책임지지 않습니다.</p></section>
  <section class="card"><h2>환불정책</h2>
  <p>결제 후 7일 이내 요청 시 남은 기간을 일할 계산해 환불합니다. 서비스 장애로 알림을 받지 못한 기간은 연장 또는 환불합니다. 문의: ${biz[4] || ""}</p></section>
  <section class="card"><h2>개인정보처리방침</h2>
  <p>수집 항목: 이메일(알림 발송), 휴대폰 번호(결제 확인·환불). 보유 기간: 수신 중단 시 이메일 즉시 파기, 결제 기록은 전자상거래법에 따라 5년. 처리 위탁: 결제 PayApp, 메일 발송 Resend, 호스팅 Cloudflare.</p></section>` });
}
