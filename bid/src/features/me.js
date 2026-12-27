// [WS4] /me: 회사 정보(면허·지역·업종·실적·인력), AI 동의, 관심 목록, 소식, 메일 구독 연결, 내 제안서.
//   POST /api/me/profile            회사 정보 저장 (폼)
//   POST /api/me/profile/autofill   조달청 사용자정보로 상호·소재지·면허·제재 채우기 (대표자 이름은 받지 않는다)
//   POST /api/me/consent            AI 초안 작성(해외 전송) 동의·철회
//   POST /api/me/watch              관심 등록·해제 (kw | company | org | cat)
//   POST /api/me/sub                연결된 메일 구독의 구역·참가자격 거르기
// 폼은 모두 _csrf 를 싣고, 끝나면 303 으로 /me?ok=… 또는 ?err=… 로 돌아간다.
import { esc, kwHas } from "../util.js";
import { REGIONS } from "../collect/region.js";
import { newPrespecs, eventsSince, EVENT_LABEL, companyByCid } from "../collect/read.js";
import { callPage, NotEnabledError, QuotaError } from "../collect/g2b-client.js";
import { corpBasic, corpIndustry, sanction } from "../collect/normalize.js";
import { meterFor } from "../collect/quota.js";
import { mockFetcher } from "../mock.js";
import { hasBinding, setServiceStatus } from "../platform.js";
import { requireUser } from "../auth.js";
import { html, limited } from "../http.js";
import { page, head, kyul, flash, postForm } from "../feature-pages.js";
import { csrfField } from "../http.js";
import { loadProfile, watchesOf, see, formOf, kstNow, kstDay, flags } from "./common.js";
import { SECTION_LABEL, sectionsOf, SAVED_MARK } from "./digest-sections.js";
import { STATUS_LABEL } from "./proposals.js";

const PRIV = { "cache-control": "no-store, private" };
const MAX_WATCH = 50;
export const PII_RE = /(01[016789][-.\s]?\d{3,4}[-.\s]?\d{4})|([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})|(\d{6}-?[1-4]\d{6})/;
export const PII_WARN = "회사소개·실적 설명에 직원 이름·연락처를 쓰지 마세요. AI 초안 작성 시 미국 소재 Anthropic으로 전송됩니다.";

const clip = (v, n) => String(v ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, n);
const list = (v, max = 50, len = 60) => [...new Set(String(v || "").split(/[,\n]/).map((s) => clip(s, len)).filter(Boolean))].slice(0, max);
const nint = (v, max = 1e13) => { const x = Math.floor(Number(String(v || "").replace(/[^\d.]/g, ""))); return Number.isFinite(x) && x >= 0 ? Math.min(x, max) : 0; };
const rid = () => [...crypto.getRandomValues(new Uint8Array(4))].map((b) => b.toString(16).padStart(2, "0")).join("");
const safeBack = (b, d = "/me") => (typeof b === "string" && /^\/(?!\/)[^\s\\]{0,200}$/.test(b) ? b : d);
const withQ = (path, k, v) => `${path}${path.includes("?") ? "&" : "?"}${k}=${encodeURIComponent(v)}`;

/** 폼 → 저장할 회사 정보 (검증·정리). 틀리면 { err } */
export function profileFromForm(f) {
  const bizno = String(f.get("bizno") || "").replace(/\D/g, "");
  if (bizno && bizno.length !== 10) return { err: "bizno" };
  const sido = String(f.get("sido") || "");
  if (sido && !REGIONS.includes(sido)) return { err: "sido" };
  const licenses = list(f.get("licenses"), 60, 80).map((x) => ({ name: x.replace(/\s*\(\d{4}\)\s*$/, "").trim() || x, code: (x.match(/\b(\d{4})\b/) || ["", ""])[1] }));
  const col = (k) => f.getAll(k).map((x) => String(x));
  const recs = [];
  const rt = col("rec_title"), ro = col("rec_org"), ra = col("rec_amount"), ry = col("rec_year"), rr = col("rec_role"), rs = col("rec_summary");
  for (let i = 0; i < Math.min(rt.length, 30); i++) {
    const title = clip(rt[i], 120);
    if (!title) continue;
    recs.push({ id: rid(), title, org: clip(ro[i], 80), amount: nint(ra[i]), year: clip(ry[i], 4).replace(/\D/g, ""), role: clip(rr[i], 40), summary: clip(rs[i], 400) });
  }
  const staff = [];
  const sr = col("st_role"), sg = col("st_grade"), sc = col("st_cert"), sy = col("st_years");
  for (let i = 0; i < Math.min(sr.length, 50); i++) {
    const role = clip(sr[i], 40);
    if (!role) continue;
    staff.push({ id: rid(), role, grade: clip(sg[i], 20), cert: clip(sc[i], 60), years: Math.min(60, nint(sy[i])) });
  }
  const intro = String(f.get("intro") || "").replace(/\r\n?/g, "\n").trim();
  if (intro.length > 4000) return { err: "intro_long" };
  if (PII_RE.test(intro) || recs.some((r) => PII_RE.test(r.summary))) return { err: "pii" };
  return {
    bizno, corp_nm: clip(f.get("corp_nm"), 100), sido, sigungu: clip(f.get("sigungu"), 40),
    licenses, lic_complete: f.get("lic_complete") ? 1 : 0,
    industries: list(f.get("industries")), products: list(f.get("products")), certs: list(f.get("certs")),
    records: recs, staff, intro,
  };
}

async function saveProfile(env, uid, p) {
  const now = new Date().toISOString();
  await env.DB.prepare(`INSERT INTO company_profiles (user_id, bizno, corp_nm, sido, sigungu, licenses, lic_complete, industries, products, certs, records, staff, intro, updated_at)
    VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14)
    ON CONFLICT(user_id) DO UPDATE SET bizno=?2, corp_nm=?3, sido=?4, sigungu=?5, licenses=?6, lic_complete=?7, industries=?8, products=?9, certs=?10, records=?11, staff=?12, intro=?13, updated_at=?14`)
    .bind(uid, p.bizno, p.corp_nm, p.sido, p.sigungu, JSON.stringify(p.licenses), p.lic_complete, JSON.stringify(p.industries), JSON.stringify(p.products), JSON.stringify(p.certs), JSON.stringify(p.records), JSON.stringify(p.staff), p.intro, now).run();
}

// 조달청 사용자정보 (usr). 활용신청 전이면 '꺼짐' 상태만 남기고 실패로 치지 않는다
async function autofill(req, env) {
  const uid = env.USER.id;
  const f = await formOf(req);
  const bizno = String(f.get("bizno") || "").replace(/\D/g, "");
  if (!/^\d{10}$/.test(bizno)) return see("/me?err=bizno#profile");
  if (await limited(env, req, "autofill", 10, 60, `u:${uid}`)) return see("/me?err=rate#profile");
  const fetchImpl = env.G2B_MOCK === "1" ? mockFetcher() : (u, i) => fetch(u, i);
  const call = async (op) => (await callPage({ env, service: "usr", op, params: { bizno, inqryDiv: "1" }, rows: 100, fetchImpl, meter: meterFor(env) })).items || [];
  let basic, inds, sanc;
  try {
    [basic, inds, sanc] = await Promise.all([call("getPrcrmntCorpBasicInfo02"), call("getPrcrmntCorpIndstrytyInfo02"), call("getUnptRsttCorpInfo02")]);
  } catch (e) {
    if (e instanceof NotEnabledError) { await setServiceStatus(env, "usr", "not_enabled", e.message); return see("/me?err=usr_off#profile"); }
    if (e instanceof QuotaError) return see("/me?err=quota#profile");
    return see("/me?err=usr_fail#profile");
  }
  await setServiceStatus(env, "usr", "ok", "");
  const b = basic.map(corpBasic).find((x) => x.bizno === bizno) || null;
  if (!b) return see("/me?err=usr_none#profile");
  const cur = (await loadProfile(env, uid)) || {};
  const have = new Set((cur.licenses || []).map((l) => l.code || l.name));
  const licenses = [...(cur.licenses || [])];
  for (const i of inds.map(corpIndustry)) if (i.name && !have.has(i.code || i.name) && !/말소|취소|폐업/.test(i.state)) { licenses.push({ name: i.name, code: i.code }); have.add(i.code || i.name); }
  const today = kstDay();
  const active = sanc.map(sanction).filter((s) => s.bizno === bizno && s.to && s.to >= today).sort((a, b2) => (a.to < b2.to ? 1 : -1))[0];
  await saveProfile(env, uid, {
    bizno, corp_nm: b.corp_nm || cur.corp_nm || "", sido: b.sido || cur.sido || "", sigungu: cur.sigungu || "",
    licenses: licenses.slice(0, 60), lic_complete: cur.lic_complete || 0,
    industries: cur.industries || [], products: cur.products || [], certs: cur.certs || [], records: cur.records || [], staff: cur.staff || [], intro: cur.intro || "",
  });
  await env.DB.prepare(`INSERT INTO profile_extra (user_id, sanction_to, sanction_note, autofill_at) VALUES (?1,?2,?3,?4)
    ON CONFLICT(user_id) DO UPDATE SET sanction_to=?2, sanction_note=?3, autofill_at=?4`)
    .bind(uid, active ? active.to : "", active ? clip(`${active.org} ${active.law}`, 200) : "", new Date().toISOString()).run();
  return see(`/me?ok=${active ? "autofill_sanction" : "autofill"}#profile`);
}

async function consent(req, env) {
  const f = await formOf(req);
  const give = f.get("op") === "give";
  const now = new Date().toISOString();
  await env.DB.prepare(`INSERT INTO company_profiles (user_id, consent_ai_at, updated_at) VALUES (?1, ?2, ?3)
    ON CONFLICT(user_id) DO UPDATE SET consent_ai_at=?2, updated_at=?3`).bind(env.USER.id, give ? now : null, now).run();
  return see(withQ(safeBack(f.get("back")), "ok", give ? "consent" : "consent_off"));
}

async function watch(req, env) {
  const f = await formOf(req);
  const op = f.get("op"), type = String(f.get("type") || "");
  let value = clip(f.get("value"), 60), label = clip(f.get("label"), 80);
  const back = safeBack(f.get("back"));
  if (!["kw", "company", "org", "cat"].includes(type) || !value || !["add", "del"].includes(op)) return see(withQ(back, "err", "watch"));
  if (type === "company") {
    // 화면에는 cid 만 쓴다. 저장은 사업자번호 (메일의 '관심 업체 낙찰'이 winner_bizno 색인으로 찾는다)
    const co = /^[0-9a-f]{16}$/.test(value) && hasBinding(env, "HIST") ? await companyByCid(env, value) : null;
    if (!co) return see(withQ(back, "err", "watch"));
    value = co.bizno; label = clip(co.nm, 80);
  }
  if (op === "del") {
    await env.DB.prepare("DELETE FROM watches WHERE user_id=? AND type=? AND value=?").bind(env.USER.id, type, value).run();
    return see(withQ(back, "ok", "unwatched"));
  }
  const cnt = await env.DB.prepare("SELECT COUNT(*) AS n FROM watches WHERE user_id=?").bind(env.USER.id).first();
  if ((cnt?.n || 0) >= MAX_WATCH) return see(withQ(back, "err", "watch_full"));
  await env.DB.prepare("INSERT OR IGNORE INTO watches (user_id, type, value, label, created_at) VALUES (?,?,?,?,?)").bind(env.USER.id, type, value, label, new Date().toISOString()).run();
  return see(withQ(back, "ok", "watched"));
}

async function subPrefs(req, env) {
  const f = await formOf(req);
  const id = String(f.get("id") || "");
  const secs = f.getAll("sections").map(String).filter((s) => Object.hasOwn(SECTION_LABEL, s));
  if (!secs.includes("bids")) secs.unshift("bids");
  const r = await env.DB.prepare("UPDATE subs SET sections=?, elig=? WHERE id=? AND user_id=? RETURNING id").bind([...secs, SAVED_MARK].join(","), f.get("elig") ? 1 : 0, id, env.USER.id).first();
  return see(r ? "/me?ok=sub#subs" : "/me?err=sub#subs");
}

// ---------------------------------------------------------------- 화면
const OK = {
  saved: "회사 정보를 저장했습니다.", autofill: "조달청 정보로 상호·소재지·면허를 채웠습니다. 빠진 내용을 확인해 주세요.",
  autofill_sanction: "조달청 정보로 채웠습니다. 부정당업자 제재 기간이 있어 참가자격 판별에 반영합니다.",
  consent: "AI 초안 작성에 동의했습니다.", consent_off: "AI 초안 작성 동의를 거두었습니다.",
  watched: "관심 목록에 넣었습니다.", unwatched: "관심 목록에서 뺐습니다.", sub: "메일 설정을 바꿨습니다.",
};
const ERR = {
  bizno: "사업자번호는 숫자 10자리입니다.", sido: "시·도를 목록에서 골라 주세요.", intro_long: "회사소개는 4000자까지입니다.",
  pii: "회사소개·실적 설명에 전화번호·이메일·주민번호로 보이는 글이 있습니다. 지우고 다시 저장해 주세요.",
  rate: "잠시 뒤에 다시 해 주세요.", usr_off: "조달청 사용자정보 서비스가 아직 켜지지 않았습니다. 직접 입력해 주세요.",
  quota: "오늘 조달청 조회 한도를 다 썼습니다. 내일 다시 해 주세요.", usr_fail: "조달청 정보를 가져오지 못했습니다. 잠시 뒤에 다시 해 주세요.",
  usr_none: "조달청에 등록된 업체를 찾지 못했습니다. 사업자번호를 확인해 주세요.",
  watch: "관심 목록에 넣지 못했습니다.", watch_full: `관심 목록은 ${MAX_WATCH}개까지입니다.`, sub: "메일 설정을 바꾸지 못했습니다.",
};

const recRow = (r = {}) => `<div class="r" style="--rc:6">
  <div><label>사업명</label><input name="rec_title" value="${esc(r.title || "")}" maxlength="120"></div>
  <div><label>발주기관</label><input name="rec_org" value="${esc(r.org || "")}" maxlength="80"></div>
  <div><label>금액(원)</label><input name="rec_amount" value="${r.amount ? esc(r.amount) : ""}" inputmode="numeric" maxlength="15"></div>
  <div><label>연도</label><input name="rec_year" value="${esc(r.year || "")}" inputmode="numeric" maxlength="4"></div>
  <div><label>역할</label><input name="rec_role" value="${esc(r.role || "")}" maxlength="40" placeholder="주관, 공동"></div>
  <div><label>한 줄 설명</label><input name="rec_summary" value="${esc(r.summary || "")}" maxlength="400"></div></div>`;
const staffRow = (s = {}) => `<div class="r" style="--rc:4">
  <div><label>역할</label><input name="st_role" value="${esc(s.role || "")}" maxlength="40" placeholder="PM, 현장대리인"></div>
  <div><label>등급</label><input name="st_grade" value="${esc(s.grade || "")}" maxlength="20" placeholder="특급, 고급"></div>
  <div><label>자격증</label><input name="st_cert" value="${esc(s.cert || "")}" maxlength="60"></div>
  <div><label>경력(년)</label><input name="st_years" value="${s.years ? esc(s.years) : ""}" inputmode="numeric" maxlength="2"></div></div>`;

export function completeness(p) {
  return [
    ["기본정보", !!(p?.bizno && p?.corp_nm)],
    ["소재지", !!(p?.sido && p?.sigungu)],
    ["면허", !!p?.licenses?.length],
    ["실적", !!p?.records?.length],
    ["인력", !!p?.staff?.length],
    ["AI 동의", !!p?.consent_ai_at],
  ];
}

async function mePage(req, env, c) {
  const u = env.USER;
  const f = await flags(env);
  const [p, watches, subsR, propsR] = await Promise.all([
    loadProfile(env, u.id), watchesOf(env, u.id),
    env.DB.prepare("SELECT id, email, keywords, region, sections, elig, paid_until FROM subs WHERE user_id=? ORDER BY created_at DESC LIMIT 10").bind(u.id).all().catch(() => ({ results: [] })),
    env.DB.prepare("SELECT p.id, p.bid_id, p.status, p.stage, p.created_at, b.name FROM proposals p LEFT JOIN bids b ON b.id=p.bid_id WHERE p.user_id=? ORDER BY p.created_at DESC LIMIT 20").bind(u.id).all().catch(() => ({ results: [] })),
  ]);
  const subs = subsR.results || [], props = propsR.results || [];
  const comp = completeness(p);
  const firstTodo = comp.findIndex(([, d]) => !d);
  const kyulHtml = kyul(comp.map(([h, d], i) => [h, d, d ? "완료" : "입력 전", i === firstTodo]));
  // 소식: 관심 키워드 + 메일 구독 키워드로 사전규격·유찰/재공고를 거른다 (최근 7일, 각 50건 안에서)
  const kws = [...new Set([...watches.filter((w) => w.type === "kw").map((w) => w.value), ...subs.flatMap((s) => String(s.keywords || "").split(","))].map((s) => s.trim().toLowerCase()).filter(Boolean))].slice(0, 30);
  let feed = [];
  if (kws.length) {
    const since = kstNow(new Date(Date.now() - 7 * 864e5));
    const [pre, ev] = await Promise.all([f.on("prespec") ? newPrespecs(env, since, 50) : [], f.on("rebid") ? eventsSince(env, new Date(Date.now() - 7 * 864e5).toISOString(), ["nobid", "rebid", "renotice"], 50) : []]);
    const hit = (t) => kws.some((k) => k.split(/\s+/).every((w) => kwHas(t.toLowerCase(), w)));
    feed = [
      ...pre.filter((x) => hit(`${x.name} ${x.dminstt || ""}`)).map((x) => ({ at: x.first_seen, k: "사전규격", t: x.name, sub: x.dminstt || x.org, href: "" })),
      ...ev.filter((x) => x.name && hit(`${x.name} ${x.dminstt || ""}`)).map((x) => ({ at: String(x.at).replace("T", " ").slice(0, 16), k: EVENT_LABEL[x.type] || x.type, t: x.name, sub: x.dminstt || x.org, href: `/bid/${encodeURIComponent(x.bid_id)}` })),
    ].sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, 20);
  }
  const flashHtml = c.url.searchParams.get("err") ? flash(c.url, ERR) : flash(c.url, OK);
  const pp = p || {};
  const wList = (type, title, hint) => {
    const items = watches.filter((w) => w.type === type);
    const del = (w) => (type === "company" ? "" : postForm(env, "/api/me/watch", { op: "del", type, value: w.value, back: "/me#watch" }, "×", { cls: "x", aria: `${w.label || w.value} 빼기` }));
    return `<h3>${title}</h3>${items.length ? `<ul class="pill-list">${items.map((w) => `<li>${esc(type === "company" ? w.label || "업체" : w.label || w.value)}${del(w)}</li>`).join("")}</ul>` : `<p class="muted">${hint}</p>`}`;
  };
  const sanctionNote = pp.sanction_to && pp.sanction_to >= kstDay() ? `<p class="notice err">조달청 자료에 부정당업자 제재 기간(${esc(pp.sanction_to)}까지)이 있습니다. 이 기간에는 참가자격 판별이 '참가 어려움'으로 나옵니다.</p>` : "";
  const body = `${head("내 정보", `${esc(u.nickname || "회원")}님의 회사 정보와 관심 목록입니다. 회사 정보를 채우면 공고마다 참가 가능 여부를 표시합니다.`)}
  ${flashHtml}
  ${kyulHtml}
  <div class="grid2">
  <div>
  <section class="card" id="profile"><h2>회사 정보</h2>
    ${sanctionNote}
    <form method="post" action="/api/me/profile/autofill" class="search-inline" id="autofill">${csrfField(env)}
      <label for="af-bizno">사업자번호</label><input id="af-bizno" name="bizno" value="${esc(pp.bizno || "")}" inputmode="numeric" maxlength="12" placeholder="숫자 10자리">
      <button class="btn ghost sm">조달청 정보로 채우기</button></form>
    <p class="muted" style="margin:6px 0 16px">조달청에 등록된 상호·소재지·면허를 불러옵니다. 대표자 이름은 받지 않습니다.</p>
    <form method="post" action="/api/me/profile" id="profile-form">${csrfField(env)}
      <div class="formgrid">
        <div><label for="bizno">사업자번호</label><input id="bizno" name="bizno" value="${esc(pp.bizno || "")}" inputmode="numeric" maxlength="12"></div>
        <div><label for="corp_nm">상호</label><input id="corp_nm" name="corp_nm" value="${esc(pp.corp_nm || "")}" maxlength="100"></div>
        <div><label for="sido">소재지 시·도</label><select id="sido" name="sido"><option value="">고르기</option>${REGIONS.map((r) => `<option${r === pp.sido ? " selected" : ""}>${r}</option>`).join("")}</select></div>
        <div><label for="sigungu">시·군·구</label><input id="sigungu" name="sigungu" value="${esc(pp.sigungu || "")}" maxlength="40" placeholder="예: 영등포구"></div>
        <div class="full"><label for="licenses">보유 면허(업종) <span class="muted">한 줄에 하나. 코드가 있으면 괄호에 (예: 건물위생관리업 (1162))</span></label>
          <textarea id="licenses" name="licenses" rows="4">${esc((pp.licenses || []).map((l) => (l.code ? `${l.name} (${l.code})` : l.name)).join("\n"))}</textarea>
          <label class="check"><input type="checkbox" name="lic_complete" value="1"${pp.lic_complete ? " checked" : ""}> 보유 면허를 빠짐없이 적었습니다 (면허가 없으면 '참가 어려움'으로 표시)</label></div>
        <div><label for="industries">주요 업종 <span class="muted">쉼표로 구분</span></label><input id="industries" name="industries" value="${esc((pp.industries || []).join(", "))}"></div>
        <div><label for="products">물품 분류 <span class="muted">쉼표로 구분</span></label><input id="products" name="products" value="${esc((pp.products || []).join(", "))}"></div>
        <div class="full"><label for="certs">인증 <span class="muted">쉼표로 구분 (예: ISO 9001, 여성기업)</span></label><input id="certs" name="certs" value="${esc((pp.certs || []).join(", "))}"></div>
      </div>
      <fieldset class="rows"><legend>수행 실적</legend><div class="rowset" id="rec-rows">${[...(pp.records || []), {}].slice(0, 30).map(recRow).join("")}</div>
        <template id="rec-tpl">${recRow()}</template><button type="button" class="btn ghost sm" data-add-row="rec">실적 한 줄 더</button></fieldset>
      <fieldset class="rows"><legend>투입 인력 <span class="muted">이름 없이 역할·등급만</span></legend><div class="rowset" id="st-rows">${[...(pp.staff || []), {}].slice(0, 50).map(staffRow).join("")}</div>
        <template id="st-tpl">${staffRow()}</template><button type="button" class="btn ghost sm" data-add-row="st">인력 한 줄 더</button></fieldset>
      <label for="intro" style="margin-top:16px">회사소개 <span class="muted" data-count-for="intro" data-max="4000">${(pp.intro || "").length} / 4000자</span></label>
      <textarea id="intro" name="intro" maxlength="4000" rows="6">${esc(pp.intro || "")}</textarea>
      <p class="warnline">${esc(PII_WARN)}</p>
      <p style="margin:16px 0 0"><button class="btn">회사 정보 저장</button></p>
    </form>
  </section>
  <section class="card" id="proposals"><h2>내 제안서</h2>
    ${props.length ? `<ul class="feed">${props.map((x) => `<li><span class="k">${esc(String(x.created_at).slice(0, 10))} · ${esc(STATUS_LABEL[x.status] || x.status)}</span><br><a href="/proposal/${esc(x.id)}">${esc(x.name || x.bid_id)}</a></li>`).join("")}</ul>` : '<p class="muted">아직 요청한 제안서가 없습니다. 공고 상세에서 \'AI 제안서 초안 요청\'을 누르세요.</p>'}
    <p class="links" style="margin:12px 0 0"><a href="/proposals">전체 보기</a><a href="/ai-proposal">AI 제안서 안내</a></p></section>
  </div>
  <aside>
  <section class="card" id="consent"><h2>AI 초안 작성 동의</h2>
    <p>AI 제안서 초안을 만들 때 회사 정보와 제안요청서를 미국 소재 Anthropic에 보냅니다. 동의해야 요청할 수 있습니다.</p>
    ${pp.consent_ai_at ? `<p class="notice ok">${esc(String(pp.consent_ai_at).slice(0, 10))}에 동의했습니다.</p>${postForm(env, "/api/me/consent", { op: "revoke", back: "/me#consent" }, "동의 거두기", { confirm: "동의를 거두면 새 제안서를 요청할 수 없습니다. 거둘까요?" })}`
      : postForm(env, "/api/me/consent", { op: "give", back: "/me#consent" }, "동의하기", { cls: "btn sm", id: "consent-give" })}
  </section>
  <section class="card" id="watch"><h2>관심 목록</h2>
    ${wList("kw", "키워드", "관심 키워드가 없습니다.")}
    <form method="post" action="/api/me/watch" class="search-inline" style="margin-top:8px">${csrfField(env)}<input type="hidden" name="op" value="add"><input type="hidden" name="type" value="kw"><input type="hidden" name="back" value="/me#watch">
      <label for="wkw" class="sr">키워드</label><input id="wkw" name="value" maxlength="40" placeholder="예: 청사 청소"><button class="btn ghost sm">넣기</button></form>
    ${wList("company", "관심 업체", "관심 업체가 없습니다.")}
    <p class="links"><a href="/competitors">경쟁사 보기</a><a href="/company">업체 찾기</a><a href="/expiring">계약 만료 예정</a></p>
  </section>
  <section class="card" id="feed"><h2>소식</h2>
    ${feed.length ? `<ul class="feed">${feed.map((x) => `<li><span class="k">${esc(x.k)} · ${esc(String(x.at).slice(5, 16))}</span><br>${x.href ? `<a href="${esc(x.href)}">${esc(x.t)}</a>` : `<b>${esc(x.t)}</b>`} <span class="muted">${esc(x.sub || "")}</span></li>`).join("")}</ul>` : `<p class="muted">${kws.length ? "최근 7일 동안 관심 키워드의 사전규격·유찰·재공고가 없습니다." : "관심 키워드를 넣으면 사전규격·유찰·재공고 소식을 모아 보여 드립니다."}</p>`}
  </section>
  <section class="card" id="subs"><h2>아침 메일</h2>
    ${subs.length ? subs.map((s) => { const on = sectionsOf(s); return `<form method="post" action="/api/me/sub">${csrfField(env)}<input type="hidden" name="id" value="${esc(s.id)}">
      <p style="margin:0 0 6px"><b>${esc(s.keywords)}</b> <span class="muted">${esc(s.email)}</span></p>
      ${Object.entries(SECTION_LABEL).map(([k, v]) => `<label class="check"><input type="checkbox" name="sections" value="${k}"${on.has(k) ? " checked" : ""}${k === "bids" ? " disabled" : ""}> ${esc(v)}</label>`).join("")}
      <label class="check"><input type="checkbox" name="elig" value="1"${s.elig ? " checked" : ""}> 참가 어려운 공고는 빼기</label>
      <p style="margin:8px 0 0"><button class="btn ghost sm">메일 설정 저장</button> <a href="/manage/${esc(s.id)}">조건·기간 관리</a></p></form>`; }).join('<hr class="pb">')
      : '<p class="muted">이 계정에 연결된 메일 구독이 없습니다. <a href="/alerts">알림 신청</a>을 같은 이메일로 하면 연결됩니다.</p>'}
  </section>
  </aside></div>`;
  return html(page(env, { title: "내 정보", body }), 200, PRIV);
}

export async function handle(req, env, c) {
  const { p, m } = c;
  if (p !== "/me" && !p.startsWith("/api/me/")) return null;
  const need = requireUser(env, c);
  if (need) return need;
  if (p === "/me" && m === "GET") return mePage(req, env, c);
  if (m !== "POST") return null;
  if (p === "/api/me/profile") {
    const f = await formOf(req);
    const prof = profileFromForm(f);
    if (prof.err) return see(`/me?err=${prof.err}#profile`);
    await saveProfile(env, env.USER.id, prof);
    return see("/me?ok=saved#profile");
  }
  if (p === "/api/me/profile/autofill") return autofill(req, env);
  if (p === "/api/me/consent") return consent(req, env);
  if (p === "/api/me/watch") return watch(req, env);
  if (p === "/api/me/sub") return subPrefs(req, env);
  return null;
}
