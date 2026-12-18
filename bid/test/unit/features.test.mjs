// [WS4] 기능 페이지를 Worker 전체(src/index.js)로 돌려 본다 (node:sqlite D1 흉내 + 메모리 R2).
// e2e-features.mjs 와 겹치지만 여기서는 바인딩을 빼거나 시각을 정해 크론을 돌릴 수 있다.
import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "../../src/index.js";
import { sendDigests } from "../../src/alerts.js";
import { cidOf } from "../../src/collect/tables.js";
import { makeEnv, makeCtx } from "./db.mjs";
import { client, login } from "./flow.mjs";

const BASE = "http://127.0.0.1:8790";
const VARS = {
  SITE_URL: BASE, G2B_MOCK: "1", EMAIL_MOCK: "1", KAKAO_MOCK: "1", GOOGLE_MOCK: "1", SESSION_SECRET: "unit-secret-123",
  APP_ENC_KEY: "dGVzdC1rZXktMzItYnl0ZXMtZm9yLWRldi1vbmx5ISE=", ADMIN_KAKAO_IDS: "900001", ADMIN_GOOGLE_SUBS: "mock-google-900001",
};
const XSS = `"><script>alert(1)</script><img src=x onerror=alert(1)>`;
// 인라인 스크립트·이벤트 속성 세기. 따옴표 안의 속성 값(이스케이프된 데이터)은 빼고 본다
const inlineJs = (t) => [...t.matchAll(/<script\b([^>]*)>/g)].filter((m) => !/type="application\/ld\+json"/.test(m[1]) && !/\bsrc="\/(app|admin|me|calc)\.js"/.test(m[1])).length
  + [...t.matchAll(/<[a-zA-Z][^>]*>/g)].filter((m) => /\son[a-z]+\s*=/i.test(m[0].replace(/"[^"]*"|'[^']*'/g, '""'))).length;
const kst = (d = new Date()) => new Date(d.getTime() + 9 * 3600e3).toISOString().slice(0, 19).replace("T", " ");

function setup(opts = {}) {
  const env = makeEnv({ vars: { ...VARS, ...(opts.vars || {}) }, files: opts.files ?? true, hist: opts.hist ?? true, histb: opts.histb ?? true });
  const fetchFn = async (url, init) => { const ctx = makeCtx(); const r = await worker.fetch(new Request(url, init), env, ctx); await ctx.done(); return r; };
  return { env, fetchFn, user: () => client(fetchFn, BASE) };
}
function seed(env) {
  const now = kst(), soon = kst(new Date(Date.now() + 5 * 864e5));
  const ins = (id, name, regions, extra = {}) => env.DB.q(`INSERT INTO bids (id,no,ord,kind,name,org,dminstt,ntce_kind,contract_method,presmpt,category,ntce_dt,clse_dt,regions,licenses,first_seen,updated_at,src,qual,attach,url)
    VALUES (?,?,?,?,?,?,?,'등록공고','제한경쟁',?,?,?,?,?,?,?,?,?,?,?,?)`, id, id.split("-")[0], "000", extra.kind || "용역", name, "서울특별시 영등포구", "서울특별시 영등포구", 100000000, extra.category || "청소용역", now, soon, regions, extra.licenses || "", now, now, extra.src || "g2b", extra.qual || null, extra.attach || null, extra.url || "");
  ins("W1-000", "영등포구청 청사 청소 용역", "서울특별시", { licenses: "건물위생관리업" , attach: JSON.stringify([{ n: "제안요청서.hwp", u: "https://www.g2b.go.kr/a.hwp" }, { n: "evil", u: "https://evil.example/x.exe" }]) });
  ins("W2-000", "해운대구 청사 청소 용역", "부산광역시", { licenses: "건물위생관리업" });
  ins("W3-000", `청소 ${XSS}`, "", {});
  ins("lh:W4", "LH 단지 청소 용역", "", { src: "lh", url: "https://ebid.lh.or.kr/x?no=1" });
  env.DB.q("INSERT INTO bid_licenses (bid_id,grp,sno,name) VALUES ('W1-000','1','1','건물위생관리업'),('W2-000','1','1','건물위생관리업')");
  env.DB.q("INSERT INTO bid_regions (bid_id,sno,raw,sido,sigungu) VALUES ('W1-000','1','서울특별시','서울',''),('W2-000','1','부산광역시','부산','')");
  env.DB.q("INSERT INTO bid_events (bid_id,type,at,ref,detail) VALUES ('W1-000','nobid',?, '', '참가업체 부족')", new Date().toISOString());
  env.DB.q("INSERT INTO prespecs (id,kind,name,org,dminstt,budget,first_seen,updated_at) VALUES ('P1','용역','구청 청소 용역 사전규격','영등포구','영등포구',50000000,?,?)", now, now);
}
async function signIn(u, provider, id) {
  await login(u, provider, id);
  return u.csrf("/me");
}

test("guest: login-gated pages redirect; public pages render with strict CSP", async () => {
  const { user } = setup();
  const g = user();
  for (const p of ["/me", "/competitors", "/company", "/expiring", "/proposals"]) {
    const r = await g.get(p);
    assert.equal(r.status, 303, p);
    assert.ok(r.headers.get("location").startsWith("/login?next="), p);
  }
  assert.equal((await g.form("/api/me/profile", {})).status, 401);
  for (const p of ["/ai-proposal", "/ai-proposal/sample", "/stats"]) {
    const r = await g.get(p);
    const t = await r.text();
    assert.equal(r.status, 200, p);
    assert.equal(inlineJs(t), 0, p);
    assert.match(r.headers.get("content-security-policy"), /script-src 'self'( https:\/\/static\.cloudflareinsights\.com)?;/);
  }
  const l = await (await g.get("/login")).text();
  assert.ok(l.includes('id="login-kakao"') && l.includes('id="login-google"') && inlineJs(l) === 0);
  const d = await g.get("/ai-proposal/sample.docx");
  assert.equal(d.status, 200);
  assert.equal(d.headers.get("content-type"), "application/octet-stream");
  assert.match(d.headers.get("content-disposition"), /^attachment; filename\*=UTF-8''/);
});

test("profile, badges on list and detail, autofill without CEO name, watches", async () => {
  const { env, user } = setup();
  seed(env);
  const u = user();
  const csrf = await signIn(u, "kakao", "700001");
  assert.match(csrf, /^[0-9a-f]{32}$/);
  const me = await u.get("/me");
  const mt = await me.text();
  assert.equal(me.status, 200);
  assert.equal(me.headers.get("cache-control"), "no-store, private, no-transform");
  assert.ok(mt.includes('src="/me.js"') && inlineJs(mt) === 0);
  assert.ok(mt.includes("미국 소재 Anthropic으로 전송됩니다"));
  // 저장
  const sv = await u.form("/api/me/profile", { _csrf: csrf, bizno: "1234567890", corp_nm: `가나 ${XSS}`, sido: "서울", sigungu: "영등포구", licenses: "건물위생관리업 (1162)", lic_complete: "1" });
  assert.equal(sv.status, 303);
  assert.equal(sv.headers.get("location"), "/me?ok=saved#profile");
  assert.equal((await u.form("/api/me/profile", { bizno: "1" })).status, 403, "no csrf -> 403");
  const row = env.DB.q("SELECT * FROM company_profiles")[0];
  assert.equal(row.sido, "서울");
  assert.deepEqual(JSON.parse(row.licenses), [{ name: "건물위생관리업", code: "1162" }]);
  // 목록 배지
  const home = await (await u.get("/")).text();
  assert.ok(/W1-000[\s\S]{0,600}class="elig ok"/.test(home), "W1 ok badge: " + home.slice(home.indexOf("W1-000"), home.indexOf("W1-000") + 600));
  assert.ok(/W2-000[\s\S]{0,600}class="elig no"/.test(home), "W2 no badge");
  assert.ok(home.includes('<span class="src-tag">LH</span>'), "source tag");
  assert.ok(!home.includes("<script>alert(1)"), "xss escaped on list");
  // 상세
  const det = await (await u.get("/bid/W1-000")).text();
  assert.ok(det.includes('id="elig"') && det.includes("참고용입니다") && det.includes("참가 가능해 보임"));
  assert.ok(det.includes('data-ev="nobid"') && det.includes("참가업체 부족"), "nobid banner");
  assert.ok(det.includes("https://www.g2b.go.kr/a.hwp") && !det.includes("evil.example"), "only allowed attachments");
  const lh = await (await u.get("/bid/lh%3AW4")).text();
  assert.ok(lh.includes("기관 원문 보기") && !lh.includes("나라장터 원문 공고 보기"));
  // 유찰 목록
  const ev = await (await u.get("/?ev=nobid")).text();
  assert.ok(ev.includes("W1-000") && !ev.includes("W2-000"));
  // 자동 채우기: 제재 중 업체(목 9999999999) → profile_extra, 대표자 이름은 어디에도 없음
  const af = await u.form("/api/me/profile/autofill", { _csrf: csrf, bizno: "9999999999" });
  assert.equal(af.headers.get("location"), "/me?ok=autofill_sanction#profile");
  const p2 = env.DB.q("SELECT * FROM company_profiles")[0];
  assert.equal(p2.corp_nm, "(주)테스트상사");
  assert.ok(JSON.parse(p2.licenses).some((l) => l.code === "1468"));
  assert.ok(!JSON.stringify(env.DB.q("SELECT * FROM company_profiles")).includes("김대표"));
  assert.equal(env.DB.q("SELECT sanction_to FROM profile_extra")[0].sanction_to, "2027-05-01");
  assert.ok((await (await u.get("/bid/W1-000")).text()).includes("부정당업자 제재"));
  // 관심 키워드
  assert.equal((await u.form("/api/me/watch", { _csrf: csrf, op: "add", type: "kw", value: "청소", back: "/me#watch" })).status, 303);
  assert.equal(env.DB.q("SELECT COUNT(*) n FROM watches")[0].n, 1);
  assert.equal((await u.form("/api/me/watch", { _csrf: csrf, op: "add", type: "kw", value: "x", back: "//evil.example" })).headers.get("location"), "/me?ok=watched");
});

test("autofill: service not enabled -> status recorded, no failure", async () => {
  const { env, user } = setup();
  env.DB.q("INSERT INTO meta (k,v) VALUES ('x','y')");
  const u = user();
  const csrf = await signIn(u, "kakao", "700002");
  // mock 서비스 강제: 목 fetcher 에 _force 를 줄 수 없으므로 G2B_MOCK 을 끄고 서비스 키 없이 부르면 연결 실패
  env.G2B_MOCK = "0";
  globalThis.__origFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response("<OpenAPI_ServiceResponse><cmmMsgHeader><returnAuthMsg>SERVICE_KEY_IS_NOT_REGISTERED_ERROR</returnAuthMsg><returnReasonCode>30</returnReasonCode></cmmMsgHeader></OpenAPI_ServiceResponse>", { headers: { "content-type": "text/xml" } });
  try {
    const r = await u.form("/api/me/profile/autofill", { _csrf: csrf, bizno: "1234567890" });
    assert.equal(r.headers.get("location"), "/me?err=usr_off#profile");
  } finally { globalThis.fetch = globalThis.__origFetch; }
  const st = env.DB.q("SELECT v FROM meta WHERE k='svc:usr'")[0];
  assert.equal(JSON.parse(st.v).state, "not_enabled");
  assert.equal(env.DB.q("SELECT COUNT(*) n FROM logs WHERE level='error'")[0].n, 0);
});

test("digest: linked sub gets sections + subject; email-only sub keeps old format; elig=1 hides mismatch", async () => {
  const { env, user } = setup();
  seed(env);
  const u = user();
  const csrf = await signIn(u, "kakao", "700003");
  await u.form("/api/me/profile", { _csrf: csrf, sido: "서울", sigungu: "영등포구", licenses: "건물위생관리업", lic_complete: "1" });
  const uid = env.DB.q("SELECT id FROM users WHERE provider_id='700003'")[0].id;
  const until = new Date(Date.now() + 10 * 864e5).toISOString(), created = new Date(Date.now() - 864e5).toISOString();
  env.DB.q("INSERT INTO subs (id,email,keywords,confirmed,paid_until,created_at,user_id,elig) VALUES ('s-linked','a@example.com','청소',1,?,?,?,1)", until, created, uid);
  env.DB.q("INSERT INTO subs (id,email,keywords,confirmed,paid_until,created_at) VALUES ('s-plain','b@example.com','청소',1,?,?)", until, created);
  await sendDigests(env, BASE);
  const mails = env.DB.q("SELECT to_email, subject FROM outbox ORDER BY id");
  const a = mails.find((m) => m.to_email === "a@example.com"), b = mails.find((m) => m.to_email === "b@example.com");
  assert.ok(a && b, JSON.stringify(mails));
  assert.match(a.subject, / · (사전규격|유찰·재공고) \d+건/);
  assert.ok(!/사전규격|유찰·재공고/.test(b.subject), b.subject);
  const html = (to) => env.DB.q("SELECT html FROM outbox WHERE to_email=?", to)[0]?.html || "";
  // outbox 에 본문을 남기지 않는 구현이면 제목만 본다
  const ah = html("a@example.com");
  if (ah) {
    assert.ok(!ah.includes("해운대구"), "elig=1 hides the Busan-only bid");
    assert.ok(ah.includes("사전규격"));
    assert.ok(!ah.includes("<script>alert(1)"));
  }
  const bh = html("b@example.com");
  if (bh) { assert.ok(bh.includes("해운대구")); assert.ok(!bh.includes("사전규격")); }
});

test("proposal flow: consent gate, upload, submit, preview, draft, ack, download rules", async () => {
  const { env, user } = setup();
  seed(env);
  env.DB.q("INSERT INTO settings (k,v,updated_at) VALUES ('ai_enabled','1',?),('ai_engine','mock',?)", kst(), kst());
  const u = user();
  const csrf = await signIn(u, "kakao", "700004");
  const uid = env.DB.q("SELECT id FROM users WHERE provider_id='700004'")[0].id;
  // 베타가 아니면 403
  assert.equal((await u.get("/proposal/new?bid=W1-000")).status, 403);
  env.DB.q("UPDATE users SET ai_beta=1 WHERE id=?", uid);
  const np = await u.get("/proposal/new?bid=W1-000");
  const npt = await np.text();
  assert.equal(np.status, 200);
  assert.ok(npt.includes("국가계약법 시행령 제76조") && npt.includes("동의"));
  // 동의 없이 만들기 → 동의 안내로
  const c0 = await u.form("/api/proposal", { _csrf: csrf, bid: "W1-000" });
  assert.equal(c0.headers.get("location"), "/proposal/new?bid=W1-000&err=consent");
  assert.equal((await u.form("/api/me/consent", { _csrf: csrf, op: "give", back: "/proposal/new?bid=W1-000" })).status, 303);
  const c1 = await u.form("/api/proposal", { _csrf: csrf, bid: "W1-000", notes: XSS });
  assert.equal(c1.status, 303);
  const id = /\/proposal\/([0-9a-f]{32})/.exec(c1.headers.get("location"))[1];
  // 올리기: 헤더 x-csrf, 형식 검사
  const up = (name, bytes, h = { "x-csrf": csrf }) => u.req(`/api/proposal/${id}/upload?name=${encodeURIComponent(name)}`, { method: "POST", headers: { "content-type": "application/octet-stream", "content-length": String(bytes.length), ...h }, body: bytes });
  assert.equal((await up("rfp.pdf", new TextEncoder().encode("%PDF-1.7 hello"), {})).status, 403, "no csrf header");
  assert.equal((await up("rfp.exe", new TextEncoder().encode("MZxxxxxxxx"))).status, 415);
  assert.equal((await up("rfp.pdf", new TextEncoder().encode("PK\x03\x04xxxxxx"))).status, 415, "magic mismatch");
  const ok = await up("제안요청서.pdf", new TextEncoder().encode("%PDF-1.7 hello world"));
  assert.equal(ok.status, 200);
  assert.ok(env.FILES._map.has(`upl/${id}/1.pdf`));
  // 보내기 → requested (관리자 아님)
  assert.match((await u.form(`/api/proposal/${id}/submit`, { _csrf: csrf })).headers.get("location"), /ok=submitted/);
  assert.equal(env.DB.q("SELECT status FROM proposals WHERE id=?", id)[0].status, "requested");
  // 관리자 승인 대신 상태를 바꾸고 미리보기를 넣는다 (에이전트 흉내)
  env.DB.q("UPDATE proposals SET status='preview_ready', preview=? WHERE id=?", JSON.stringify({ summary_md: `# 요약\n\n${XSS}`, chapters: [{ no: 1, title: XSS, sections: ["1.1 개요"] }], confirm_list: ["실적 확인"] }), id);
  const pv = await (await u.get(`/proposal/${id}`)).text();
  assert.ok(pv.includes('id="preview"') && pv.includes("실적 확인") && !pv.includes("<script>alert(1)") && inlineJs(pv) === 0);
  assert.match((await u.form(`/api/proposal/${id}/draft`, { _csrf: csrf })).headers.get("location"), /ok=draft/);
  assert.equal(env.DB.q("SELECT status FROM proposals WHERE id=?", id)[0].status, "drafting");
  assert.equal(env.DB.q("SELECT COUNT(*) n FROM jobs WHERE type='ai_proposal' AND dedupe=?", `prop:${id}:draft`)[0].n, 1);
  // 완성
  await env.FILES.put(`prop/${id}/proposal.docx`, "DOCX-BYTES");
  env.DB.q("UPDATE proposals SET status='done', files=? WHERE id=?", JSON.stringify([{ name: "proposal.docx", key: `prop/${id}/proposal.docx`, size: 10 }]), id);
  assert.equal((await u.get(`/proposal/${id}/file/proposal.docx`)).status, 403, "before ack");
  assert.match((await u.form(`/api/proposal/${id}/ack`, { _csrf: csrf })).headers.get("location"), /err=ack/);
  assert.match((await u.form(`/api/proposal/${id}/ack`, { _csrf: csrf, agree: "1" })).headers.get("location"), /ok=ack/);
  const dl = await u.get(`/proposal/${id}/file/proposal.docx`);
  assert.equal(dl.status, 200);
  assert.equal(dl.headers.get("content-type"), "application/octet-stream");
  assert.equal(dl.headers.get("x-content-type-options"), "nosniff");
  assert.equal(dl.headers.get("content-disposition"), "attachment; filename*=UTF-8''proposal.docx");
  assert.equal(dl.headers.get("cache-control"), "private, no-store");
  assert.equal(await dl.text(), "DOCX-BYTES");
  assert.equal((await u.get(`/proposal/${id}/file/other.docx`)).status, 404, "name not in files");
  // 다른 사람
  const o = user();
  await signIn(o, "kakao", "700005");
  assert.equal((await o.get(`/proposal/${id}`)).status, 404);
  assert.equal((await o.get(`/proposal/${id}/file/proposal.docx`)).status, 404);
  assert.equal((await o.get(`/api/proposal/${id}`)).status, 404);
  // 예산 초과
  env.DB.q("INSERT INTO settings (k,v,updated_at) VALUES ('ai_monthly_budget_usd','1',?)", kst());
  env.DB.q("UPDATE proposals SET cost_usd=5 WHERE id=?", id);
  const nb = await u.get("/proposal/new?bid=W1-000");
  assert.equal(nb.status, 403);
  assert.ok((await nb.text()).includes("예산"));
});

test("upload without FILES binding -> 503 and the page says so", async () => {
  const { env, user } = setup({ files: false });
  seed(env);
  env.DB.q("INSERT INTO settings (k,v,updated_at) VALUES ('ai_enabled','1',?)", kst());
  const u = user();
  const csrf = await signIn(u, "kakao", "900001"); // 관리자
  await u.form("/api/me/consent", { _csrf: csrf, op: "give", back: "/me" });
  const c1 = await u.form("/api/proposal", { _csrf: csrf, bid: "W1-000" });
  const id = /\/proposal\/([0-9a-f]{32})/.exec(c1.headers.get("location"))[1];
  const r = await u.req(`/api/proposal/${id}/upload?name=a.pdf`, { method: "POST", headers: { "x-csrf": csrf, "content-length": "10" }, body: "%PDF-12345" });
  assert.equal(r.status, 503);
  assert.ok((await (await u.get(`/proposal/${id}`)).text()).includes("파일 보관소가 아직 연결되지 않아"));
  // 관리자가 보내면 바로 시작 (공고 첨부가 있으므로 업로드 없이도)
  assert.match((await u.form(`/api/proposal/${id}/submit`, { _csrf: csrf })).headers.get("location"), /ok=started/);
  assert.equal(env.DB.q("SELECT status FROM proposals WHERE id=?", id)[0].status, "approved");
  assert.equal(env.DB.q("SELECT COUNT(*) n FROM jobs WHERE type='fetch_attachments'")[0].n, 1);
});

test("company pages: masked bizno, no CEO, opt-out 404, bizno search rate limit; expiring; stats", async () => {
  const { env, user } = setup();
  seed(env);
  const bz = "1112233333", cid = await cidOf(env, bz);
  env.HIST.q("INSERT INTO companies (bizno,cid,nm,wins,tries,win_amt,last_win,top_cat,updated_at) VALUES (?,?,?,2,5,300000000,'2026-11-01','청소용역',?)", bz, cid, `한빛환경 ${XSS}`, kst());
  env.HIST.q("INSERT INTO awards (id,no,ord,kind,name,org,category,openg_dt,prtcpt_n,winner_bizno,winner_nm,amt,rate,status,updated_at) VALUES ('A1','N1','000','용역','청사 청소','A시','청소용역','2026-11-01 10:00:00',7,?,'한빛환경',150000000,88.1,'awarded',?)", bz, kst());
  env.HIST.q("INSERT INTO contracts (id,kind,name,org,amount,start_dt,end_dt,rebid_dt,conf,corp_bizno,corp_nm,updated_at) VALUES ('C1','용역','구청 청사 청소','영등포구',120000000,'2026-01-01','2027-01-31','2026-12-17','high',?,'한빛환경',?)", bz, kst());
  env.HIST.q("INSERT INTO stats_month (dim,key,ym,kind,notices,awards,nobids,avg_rate,p50,avg_prtcpt,sum_amt) VALUES ('cat','청소용역','2026-11','용역',10,8,2,88.5,88,6.5,900000000)");
  const u = user();
  const csrf = await signIn(u, "kakao", "700006");
  const cp = await u.get(`/company/${cid}`);
  const t = await cp.text();
  assert.equal(cp.status, 200);
  assert.ok(t.includes("111-22-*****"), "masked");
  assert.ok(!t.includes(bz), "no raw bizno");
  assert.ok(!t.includes("김대표") && !t.includes("<script>alert(1)"), "no CEO, xss inert");
  assert.equal(inlineJs(t), 0, "no inline js");
  assert.ok(t.includes("부분 집계"));
  assert.ok(t.includes("정정·삭제 요청"));
  // 관심 업체
  assert.equal((await u.form("/api/me/watch", { _csrf: csrf, op: "add", type: "company", value: cid, back: `/company/${cid}` })).status, 303);
  assert.equal(env.DB.q("SELECT value FROM watches WHERE type='company'")[0].value, bz);
  assert.ok((await (await u.get("/competitors")).text()).includes("청사 청소"));
  // 검색
  assert.ok((await (await u.get("/company?q=" + encodeURIComponent("한빛"))).text()).includes(`/company/${cid}`));
  // 계약 만료
  const ex = await (await u.get("/expiring")).text();
  assert.ok(ex.includes("구청 청사 청소") && ex.includes("한빛환경") && ex.includes("추정"));
  // 공개 거부
  env.DB.q("INSERT INTO company_optout (bizno,created_at) VALUES (?,?)", bz, kst());
  assert.equal((await u.get(`/company/${cid}`)).status, 404);
  assert.ok(!(await (await u.get("/company?q=" + encodeURIComponent("한빛"))).text()).includes(`/company/${cid}`));
  assert.ok((await (await u.get("/expiring")).text()).includes("(업체 요청으로 비공개)"));
  // 사업자번호 검색 한도: 30번 뒤 429
  let last = 0;
  for (let i = 0; i < 31; i++) last = (await u.get("/company?q=1234567890")).status;
  assert.equal(last, 429);
  // 통계
  const st = await u.get("/stats/c/" + encodeURIComponent("청소용역"));
  const stt = await st.text();
  assert.equal(st.status, 200);
  assert.ok(stt.includes("88.50%") && stt.includes("6.5곳"));
  assert.equal((await u.get("/stats/c/" + encodeURIComponent("없는분류"))).status, 404);
  assert.ok((await (await u.get("/bid/W1-000")).text()).includes('id="stats-box"'));
});

test("no HIST binding: feature pages say so instead of crashing", async () => {
  const { env, user } = setup({ hist: false, histb: false });
  const g = user();
  const s = await g.get("/stats");
  assert.equal(s.status, 200);
  assert.ok((await s.text()).includes("데이터를 모으는 중"));
  const u = user();
  await signIn(u, "kakao", "700007");
  for (const p of ["/competitors", "/company?q=x", "/expiring"]) assert.equal((await u.get(p)).status, 200, p);
  assert.equal(env.DB.q("SELECT COUNT(*) n FROM logs WHERE level='error'")[0].n, 0);
});

test("/ai-proposal shows the monthly limit from settings; /competitors mail promise only with a linked sub", async () => {
  const { env, fetchFn, user } = setup();
  let t = await (await fetchFn(`${BASE}/ai-proposal`)).text();
  assert.ok(t.includes("한 달에 3건까지"), "default 3");
  env.DB.q("INSERT INTO settings (k,v,updated_at) VALUES ('ai_user_monthly_limit','10',?)", kst());
  t = await (await fetchFn(`${BASE}/ai-proposal`)).text();
  assert.ok(t.includes("한 달에 10건까지") && !t.includes("한 달에 3건"));
  env.DB.q("UPDATE settings SET v='0' WHERE k='ai_user_monthly_limit'");
  t = await (await fetchFn(`${BASE}/ai-proposal`)).text();
  assert.ok(t.includes("운영자가 정한 건수까지"));
  const u = user();
  await signIn(u, "kakao", "700099");
  const c1 = await (await u.get("/competitors")).text();
  assert.ok(!c1.includes("아침 메일에도 넣어 드립니다") && c1.includes("계정에 연결"));
  const uid = env.DB.q("SELECT id FROM users WHERE provider_id='700099'")[0].id;
  env.DB.q("INSERT INTO subs (id,email,keywords,confirmed,paid_until,created_at,user_id) VALUES ('s-c','c@example.com','청소',1,?,?,?)", new Date(Date.now() + 864e5).toISOString(), new Date().toISOString(), uid);
  assert.ok((await (await u.get("/competitors")).text()).includes("아침 메일에도 넣어 드립니다"));
});
