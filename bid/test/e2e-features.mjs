// [WS4] 기능 페이지 E2E: /me, 참가자격 배지, 아침 메일 구역, /stats, /company, /expiring, AI 제안서 흐름(에이전트 흉내), XSS, CSP, 읽은 행 수.
// wrangler dev --test-scheduled 가 .dev.vars(.dev.vars.example) 값으로 떠 있어야 한다 (목 로그인, AGENT_TOKEN=test-agent-token, FILES 로컬 R2).
//   BASE     서버 주소 (기본 http://127.0.0.1:8788)
//   PERSIST  wrangler dev 의 --persist-to 경로
//   SESSION_SECRET  서버와 같은 값 (업체 공개 id 계산용, 기본 dev-session-secret)
// 읽은 행 수는 서버에 DEBUG_ROWS_READ=1 이 있을 때만 (x-rows-read 헤더) 검사한다.
import { execSync } from "node:child_process";
import { client, login } from "./unit/flow.mjs";
import { cidOf } from "../src/collect/tables.js";

const BASE = process.env.BASE || "http://127.0.0.1:8788";
const PERSIST = process.env.PERSIST ? ` --persist-to "${process.env.PERSIST}"` : "";
const TOKEN = process.env.AGENT_TOKEN || "test-agent-token";
const SECRET = process.env.SESSION_SECRET || "dev-session-secret";
let passed = 0;
const ok = (c, m) => { if (!c) { console.error("FAIL:", m); if (!process.env.KEEP) process.exit(1); process.exitCode = 1; return; } passed++; console.log("ok -", m); };
const sqlOnce = (q, db = "bid-alert") => JSON.parse(execSync(`node node_modules/wrangler/bin/wrangler.js d1 execute ${db} --local --json${PERSIST} --command "${q.replace(/\s*\n\s*/g, " ").replace(/"/g, '\\"')}"`, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 90000 }))[0].results;
const sql = (q, db) => { for (let i = 0; ; i++) { try { return sqlOnce(q, db); } catch (e) { if (i >= 2) throw e; execSync("node -e \"setTimeout(()=>{},3000)\""); } } };
const browser = () => client((u, i) => fetch(u, i), BASE);
const kst = (d = new Date()) => new Date(d.getTime() + 9 * 3600e3).toISOString().slice(0, 19).replace("T", " ");
const XSS = `"><script>alert(1)</script><img src=x onerror=alert(1)>`;
// 명령줄로 넘기는 SQL 에는 큰따옴표를 넣지 않는다 (cmd.exe 가 < > 를 리다이렉트로 읽는다)
const XQ = "<script>alert(1)</script><img src=x onerror=alert(1)>";
// 인라인 스크립트·이벤트 속성 세기 (따옴표 안 속성 값은 이스케이프된 데이터라 뺀다)
const inlineJs = (t) => [...t.matchAll(/<script\b([^>]*)>/g)].filter((m) => !/type="application\/ld\+json"/.test(m[1]) && !/\bsrc="\/(app|admin|me|calc)\.js"/.test(m[1])).length
  + [...t.matchAll(/<[a-zA-Z][^>]*>/g)].filter((m) => /\son[a-z]+\s*=/i.test(m[0].replace(/"[^"]*"|'[^']*'/g, '""'))).length;
const strictCsp = (res) => { const c = res.headers.get("content-security-policy") || ""; return c.includes("default-src 'none'") && /script-src 'self'( https:\/\/static\.cloudflareinsights\.com)?;/.test(c) && c.includes("frame-ancestors 'none'"); };
const inert = (t) => !t.includes("<script>alert(1)") && !t.includes("<img src=x onerror");
const cron1 = async (c) => { await fetch(`${BASE}/__scheduled?cron=${encodeURIComponent(c)}`); await new Promise((r) => setTimeout(r, 2000)); };
// 아침 일은 실행 하나의 몫이 차면 5분 뒤 실행이 이어받는다 (src/morning.js). 손으로 부르는 식 뒤에 배포된 식을 한 번 더 부른다 (다 끝났으면 아무 일도 하지 않는다)
const cron = async (c) => { await cron1(c); if (c === "0 22 * * *") await cron1("*/5 22 * * *"); };
const agent = (p, body, method = "POST", extra = {}) => fetch(BASE + p, { method, redirect: "manual", headers: { authorization: `Bearer ${TOKEN}`, "x-agent-id": "e2ef-pc", ...(body && typeof body === "object" && !(body instanceof Uint8Array) ? { "content-type": "application/json" } : {}), ...extra }, body: body == null ? undefined : body instanceof Uint8Array || typeof body === "string" ? body : JSON.stringify(body) });

// ---------------------------------------------------------------- 준비
const T = kst(), SOON = kst(new Date(Date.now() + 6 * 864e5)), NOWISO = new Date().toISOString();
const BZ = "5550000001", BZ2 = "5550000002";
sql(`DELETE FROM proposals WHERE bid_id LIKE 'E2EF%'; DELETE FROM jobs; DELETE FROM agents; DELETE FROM rl;
  DELETE FROM watches WHERE user_id IN (SELECT id FROM users WHERE provider_id LIKE '8001%');
  DELETE FROM company_profiles WHERE user_id IN (SELECT id FROM users WHERE provider_id LIKE '8001%');
  DELETE FROM profile_extra WHERE user_id IN (SELECT id FROM users WHERE provider_id LIKE '8001%');
  DELETE FROM subs WHERE id LIKE 'e2ef%'; DELETE FROM outbox WHERE to_email LIKE 'e2ef%';
  DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE provider_id LIKE '8001%'); DELETE FROM users WHERE provider_id LIKE '8001%';
  DELETE FROM bid_licenses WHERE bid_id LIKE 'E2EF%'; DELETE FROM bid_regions WHERE bid_id LIKE 'E2EF%'; DELETE FROM bid_events WHERE bid_id LIKE 'E2EF%';
  DELETE FROM bids WHERE id LIKE 'E2EF%'; DELETE FROM prespecs WHERE id LIKE 'E2EF%'; DELETE FROM company_optout WHERE bizno IN ('${BZ}','${BZ2}');
  DELETE FROM settings WHERE k IN ('ai_enabled','ai_engine','ai_monthly_budget_usd','ai_user_monthly_limit','agent_code_hash');
  DELETE FROM settings WHERE k LIKE 'feat!_%' ESCAPE '!'; DELETE FROM meta WHERE k='bidder_coverage';`); // 앞선 E2E 가 관리자 화면에서 끈 기능 스위치를 기본값(켜짐)으로
sql(`DELETE FROM companies WHERE bizno IN ('${BZ}','${BZ2}'); DELETE FROM awards WHERE id LIKE 'E2EF%'; DELETE FROM contracts WHERE id LIKE 'E2EF%'; DELETE FROM stats_month WHERE key LIKE 'E2EF%';`, "bid-hist");
const bid = (id, name, regions, extra = "") => `('${id}','${id.split("-")[0]}','000','용역','${name}','서울특별시 영등포구','서울특별시 영등포구','등록공고','제한경쟁',150000000,'E2EF청소','${T}','${SOON}','${regions}','건물위생관리업','${T}','${T}','g2b',${extra || "NULL"})`;
sql(`INSERT INTO bids (id,no,ord,kind,name,org,dminstt,ntce_kind,contract_method,presmpt,category,ntce_dt,clse_dt,regions,licenses,first_seen,updated_at,src,attach) VALUES
  ${bid("E2EF1-000", "E2EF 영등포구청 청사 청소 용역", "서울특별시", `'[{"n":"제안요청서.hwp","u":"https://www.g2b.go.kr/x.hwp"},{"n":"bad","u":"https://evil.example/x"}]'`)},
  ${bid("E2EF2-000", "E2EF 해운대구 청사 청소 용역", "부산광역시")},
  ${bid("E2EF3-000", `E2EF 청소 ${XQ}`, "")};
  INSERT INTO bid_licenses (bid_id,grp,sno,name) VALUES ('E2EF1-000','1','1','건물위생관리업'),('E2EF2-000','1','1','건물위생관리업');
  INSERT INTO bid_regions (bid_id,sno,raw,sido,sigungu) VALUES ('E2EF1-000','1','서울특별시','서울',''),('E2EF2-000','1','부산광역시','부산','');
  INSERT INTO bid_events (bid_id,type,at,ref,detail) VALUES ('E2EF1-000','nobid','${NOWISO}','','참가업체 부족 ${XQ}');
  INSERT INTO prespecs (id,kind,name,org,dminstt,budget,first_seen,updated_at) VALUES ('E2EF-P1','용역','E2EF 구청 청사 청소 사전규격 ${XQ}','영등포구','영등포구',50000000,'${T}','${T}');`);
const CID = await cidOf({ SESSION_SECRET: SECRET }, BZ), CID2 = await cidOf({ SESSION_SECRET: SECRET }, BZ2);
sql(`INSERT INTO companies (bizno,cid,nm,wins,tries,win_amt,last_win,top_cat,updated_at) VALUES ('${BZ}','${CID}','E2EF한빛환경 ${XQ}',2,5,300000000,'2026-11-01','E2EF청소','${NOWISO}'),('${BZ2}','${CID2}','E2EF거부업체',1,1,1000,'2026-10-01','E2EF청소','${NOWISO}');
  INSERT INTO awards (id,no,ord,kind,name,org,category,openg_dt,prtcpt_n,winner_bizno,winner_nm,amt,rate,status,updated_at) VALUES ('E2EF-A1','E2EFN1','000','용역','E2EF 청사 청소 ${XQ}','A시','E2EF청소','${T}',7,'${BZ}','E2EF한빛환경',150000000,88.1,'awarded','${NOWISO}');
  INSERT INTO contracts (id,kind,name,org,amount,start_dt,end_dt,rebid_dt,conf,corp_bizno,corp_nm,updated_at) VALUES ('E2EF-C1','용역','E2EF 구청 청사 청소 계약','영등포구',120000000,'2026-01-01','${kst(new Date(Date.now() + 50 * 864e5)).slice(0, 10)}','${kst(new Date(Date.now() + 5 * 864e5)).slice(0, 10)}','high','${BZ2}','E2EF거부업체','${NOWISO}');
  INSERT INTO stats_month (dim,key,ym,kind,notices,awards,nobids,avg_rate,p50,avg_prtcpt,sum_amt) VALUES ('cat','E2EF청소','2026-11','용역',10,8,2,88.5,88,6.5,900000000);`, "bid-hist");

// ---------------------------------------------------------------- 1) 손님
const guest = browser();
for (const p of ["/me", "/competitors", "/company?q=x", "/expiring", "/proposals", "/proposal/new?bid=E2EF1-000"]) {
  const r = await guest.get(p);
  ok(r.status === 303 && r.headers.get("location").startsWith("/login?next="), `guest ${p} -> /login?next=`);
}
for (const p of ["/ai-proposal", "/ai-proposal/sample", "/stats", "/stats/c/E2EF%EC%B2%AD%EC%86%8C", "/login"]) {
  const r = await guest.get(p);
  const t = await r.text();
  ok(r.status === 200 && strictCsp(r) && inlineJs(t) === 0 && inert(t), `public ${p}: 200, strict CSP, no inline JS, XSS inert`);
}
const lp = await (await guest.get("/login?next=%2Fme")).text();
ok(lp.includes('id="login-kakao"') && lp.includes('id="login-google"') && lp.includes("next=%2Fme"), "/login keeps both buttons and next=");
const sx = await (await guest.get("/stats/c/E2EF%EC%B2%AD%EC%86%8C")).text();
ok(sx.includes("88.50%") && sx.includes("6.5곳"), "/stats/c/<cat> shows the award-weighted rate and competitors");
const docx = await guest.get("/ai-proposal/sample.docx");
ok(docx.status === 200 ? docx.headers.get("content-type") === "application/octet-stream" && /^attachment; filename\*=UTF-8''/.test(docx.headers.get("content-disposition")) : docx.status === 404, "sample docx: attachment headers (or 404 when not bundled)");
const gb = await (await guest.get("/bid/E2EF1-000")).text();
ok(gb.includes('id="elig"') && gb.includes("로그인하고 확인하기") && inert(gb), "guest bid page: eligibility login prompt");

// ---------------------------------------------------------------- 2) 회사 정보와 배지
const u = browser();
await login(u, "kakao", "800101");
const csrf = await u.csrf("/me");
ok(/^[0-9a-f]{32}$/.test(csrf), "logged in; csrf from /me");
const me = await u.get("/me");
const met = await me.text();
ok(me.status === 200 && strictCsp(me) && inlineJs(met) === 0 && met.includes('src="/me.js"') && me.headers.get("cache-control") === "no-store, private, no-transform", "/me: private, strict CSP, only /me.js");
ok(met.includes("회사소개·실적 설명에 직원 이름·연락처를 쓰지 마세요. AI 초안 작성 시 미국 소재 Anthropic으로 전송됩니다."), "/me shows the PII warning");
const mjs = await u.get("/me.js");
ok(mjs.status === 200 && /javascript/.test(mjs.headers.get("content-type")) && !(await mjs.text()).includes("innerHTML"), "/me.js served, no innerHTML");
const sv = await u.form("/api/me/profile", { _csrf: csrf, bizno: "1234567890", corp_nm: `가나 ${XSS}`, sido: "서울", sigungu: "영등포구", licenses: "건물위생관리업 (1162)", lic_complete: "1", rec_title: "청사 청소", rec_org: "A시", rec_amount: "120000000", rec_year: "2025", rec_role: "주관", rec_summary: "연 1회", st_role: "PM", st_grade: "고급", st_cert: "", st_years: "10", intro: "청소 전문" });
ok(sv.status === 303 && sv.headers.get("location") === "/me?ok=saved#profile", "profile saved (303)");
ok((await u.form("/api/me/profile", { bizno: "1" })).status === 403, "profile POST without csrf -> 403");
ok((await u.form("/api/me/profile", { _csrf: csrf, intro: "연락처 010-1234-5678" })).headers.get("location") === "/me?err=pii#profile", "phone number in intro rejected");
const me2 = await (await u.get("/me")).text();
ok(inert(me2) && me2.includes("&lt;script&gt;"), "/me: saved XSS is escaped");
const home = await u.get("/?q=E2EF");
const ht = await home.text();
ok(/E2EF1-000[\s\S]{0,700}class="elig ok"/.test(ht) && /E2EF2-000[\s\S]{0,700}class="elig no"/.test(ht), "list badges: Seoul bid ok, Busan-only bid no");
ok(inert(ht) && strictCsp(home), "list: XSS inert, strict CSP for logged-in");
const det = await u.get("/bid/E2EF1-000");
const dt = await det.text();
ok(dt.includes('id="elig"') && dt.includes("참가 가능해 보임") && dt.includes("입찰 전에 원문 공고의 자격 조건을 꼭 확인하세요"), "detail: eligibility box with the disclaimer");
ok(dt.includes('data-ev="nobid"') && dt.includes("참가업체 부족") && inert(dt), "detail: 유찰 banner, reason escaped");
ok(dt.includes("https://www.g2b.go.kr/x.hwp") && !dt.includes("evil.example"), "detail: only allow-listed attachments");
ok(dt.includes('id="stats-box"'), "detail: category stats box from stats_month");
const evl = await (await u.get("/?ev=nobid")).text();
ok(evl.includes("E2EF1-000") && !evl.includes("E2EF2-000"), "/?ev=nobid lists the 유찰 bid only");
const af = await u.form("/api/me/profile/autofill", { _csrf: csrf, bizno: "9999999999" });
ok(af.headers.get("location") === "/me?ok=autofill_sanction#profile", "autofill (mock usr): sanctioned company detected");
const prof = sql("SELECT p.corp_nm, p.licenses, x.sanction_to FROM company_profiles p JOIN profile_extra x ON x.user_id=p.user_id JOIN users u ON u.id=p.user_id WHERE u.provider_id='800101'")[0];
ok(prof.corp_nm === "(주)테스트상사" && prof.sanction_to === "2027-05-01" && !JSON.stringify(prof).includes("김대표"), "autofill stores name, licenses, sanction; no CEO name");
ok((await (await u.get("/bid/E2EF1-000")).text()).includes("부정당업자 제재"), "sanction is a hard stop on the detail page");
ok((await u.form("/api/me/watch", { _csrf: csrf, op: "add", type: "kw", value: "청사 청소", back: "/me#watch" })).status === 303, "watch keyword added");

// ---------------------------------------------------------------- 3) 아침 메일 구역
const uid = sql("SELECT id FROM users WHERE provider_id='800101'")[0].id;
sql(`UPDATE profile_extra SET sanction_to='' WHERE user_id=${uid}`);
const until = new Date(Date.now() + 10 * 864e5).toISOString(), created = new Date(Date.now() - 864e5).toISOString();
sql(`INSERT INTO subs (id,email,keywords,confirmed,paid_until,created_at,user_id,elig) VALUES ('e2ef-linked','e2ef-a@example.com','E2EF',1,'${until}','${created}',${uid},1);
  INSERT INTO subs (id,email,keywords,confirmed,paid_until,created_at) VALUES ('e2ef-plain','e2ef-b@example.com','E2EF',1,'${until}','${created}');
  DELETE FROM meta WHERE k='last_expiry_notice';`);
await cron("0 22 * * *");
const ma = sql("SELECT subject, html FROM outbox WHERE to_email='e2ef-a@example.com' ORDER BY id DESC LIMIT 1")[0];
const mb = sql("SELECT subject, html FROM outbox WHERE to_email='e2ef-b@example.com' ORDER BY id DESC LIMIT 1")[0];
ok(ma && / · (사전규격|유찰·재공고) \d+건$/.test(ma.subject), `linked sub: subject ends with the first section (${ma?.subject})`);
ok(ma.html.includes("사전규격") && ma.html.includes("유찰·재공고") && inert(ma.html), "linked sub: 사전규격 and 유찰·재공고 sections, escaped");
ok(!ma.html.includes("해운대구"), "elig=1 hides the bid the company cannot enter");
{
  const am = JSON.parse(sql("SELECT v FROM meta WHERE k='morning'")[0].v), n = sql("SELECT COUNT(*) AS n FROM outbox")[0].n;
  await cron1("*/5 22 * * *");
  ok(am.mail.end === 1 && am.report === "ok" && am.clean === "ok" && am.top === "ok" && am.lock === 0 && sql("SELECT COUNT(*) AS n FROM outbox")[0].n === n, "morning: mails, report and cleanup are done and noted; a later run of the same morning sends nothing");
}
ok(mb && !/사전규격|유찰·재공고/.test(mb.subject) && !mb.html.includes("사전규격") && mb.html.includes("해운대구"), "email-only sub keeps the old format");

// ---------------------------------------------------------------- 4) 경쟁사·업체·계약 만료
const cp = await u.get(`/company/${CID}`);
const cpt = await cp.text();
ok(cp.status === 200 && cpt.includes("555-00-*****") && !cpt.includes(BZ) && !cpt.includes("김대표") && inert(cpt) && inlineJs(cpt) === 0 && strictCsp(cp), "/company/<cid>: masked bizno, no CEO, escaped, strict CSP");
ok(cpt.includes("부분 집계") && cpt.includes("정정·삭제 요청") && /noindex/.test(cpt), "company page: partial count label, correction link, noindex");
ok((await u.form("/api/me/watch", { _csrf: csrf, op: "add", type: "company", value: CID, back: `/company/${CID}` })).status === 303, "watch company");
const comp = await (await u.get("/competitors")).text();
ok(comp.includes("E2EF 청사 청소") && inert(comp), "/competitors shows the watched company's wins");
ok((await (await u.get("/company?q=E2EF%ED%95%9C%EB%B9%9B")).text()).includes(`/company/${CID}`), "name prefix search finds the company");
sql(`INSERT INTO company_optout (bizno,created_at) VALUES ('${BZ2}','${NOWISO}')`);
ok((await u.get(`/company/${CID2}`)).status === 404, "opted-out company -> 404");
ok(!(await (await u.get("/company?q=E2EF%EA%B1%B0%EB%B6%80")).text()).includes(CID2), "opted-out company not in search");
const ex = await u.get("/expiring");
const ext = await ex.text();
ok(ex.status === 200 && ext.includes("E2EF 구청 청사 청소 계약") && ext.includes("(업체 요청으로 비공개)") && !ext.includes("E2EF거부업체") && ext.includes("추정") && /noindex/.test(ext), "/expiring: contract shown, opted-out contractor hidden, disclaimer, noindex");
let last = 0;
for (let i = 0; i < 31; i++) last = (await u.get("/company?q=1234567890")).status;
ok(last === 429, "bizno search: 31st request in an hour -> 429");

// ---------------------------------------------------------------- 5) AI 제안서
const nb = await u.get("/proposal/new?bid=E2EF1-000");
ok(nb.status === 403, "AI disabled -> 403");
sql(`INSERT INTO settings (k,v,updated_at) VALUES ('ai_enabled','1','${NOWISO}'),('ai_engine','mock','${NOWISO}')`);
ok((await u.get("/proposal/new?bid=E2EF1-000")).status === 403, "non-beta user -> 403");
sql(`UPDATE users SET ai_beta=1 WHERE id=${uid}`);
const np = await u.get("/proposal/new?bid=E2EF1-000");
const npt = await np.text();
ok(np.status === 200 && npt.includes("국가계약법 시행령 제76조") && npt.includes("제안요청서를 직접 올리는 것을 권합니다") && inlineJs(npt) === 0, "/proposal/new: warning text, upload is primary");
ok((await u.form("/api/proposal", { _csrf: csrf, bid: "E2EF1-000" })).headers.get("location") === "/proposal/new?bid=E2EF1-000&err=consent", "no consent -> back to the consent step");
await u.form("/api/me/consent", { _csrf: csrf, op: "give", back: "/me" });
const c1 = await u.form("/api/proposal", { _csrf: csrf, bid: "E2EF1-000", notes: XSS, length_scale: "1" });
const PID = (/\/proposal\/([0-9a-f]{32})/.exec(c1.headers.get("location") || "") || [])[1];
ok(c1.status === 303 && PID, "proposal created");
const up = await u.req(`/api/proposal/${PID}/upload?name=${encodeURIComponent("제안요청서.pdf")}`, { method: "POST", headers: { "x-csrf": csrf, "content-type": "application/octet-stream" }, body: new TextEncoder().encode("%PDF-1.7 e2e test file") });
ok(up.status === 200 || up.status === 503, `upload with x-csrf -> 200 (or 503 without R2): ${up.status}`);
ok((await u.req(`/api/proposal/${PID}/upload?name=a.pdf`, { method: "POST", headers: { "content-type": "application/octet-stream" }, body: "%PDF-1" })).status === 403, "upload without x-csrf -> 403");
ok((await u.form(`/api/proposal/${PID}/submit`, { _csrf: csrf })).headers.get("location").includes("ok=submitted"), "submit -> requested");
const adm = browser();
await login(adm, "kakao", "900001");
const acsrf = await adm.csrf("/admin/proposals");
await adm.form("/admin/api/proposals", { _csrf: acsrf, id: PID, op: "approve" });
ok(sql(`SELECT status FROM proposals WHERE id='${PID}'`)[0].status === "approved", "admin approves -> approved, pipeline queued");
// 에이전트 흉내: 첨부 → 글 뽑기 → 미리보기
ok((await agent("/api/agent/hello", { version: "e2e", host: "E2EF", caps: ["extract"] })).status === 200, "agent hello");
const step = async (type) => { const r = await agent("/api/agent/claim", { types: [type] }); return r.status === 200 ? (await r.json()).job : null; };
const j1 = await step("fetch_attachments");
ok(j1 && j1.payload.proposal_id === PID, "agent claims fetch_attachments for the proposal");
await agent(`/api/agent/jobs/${j1.id}/complete`, {});
const j2 = await step("extract_text");
await agent(`/api/agent/jobs/${j2.id}/complete`, {});
const j3 = await step("ai_proposal");
ok(j3 && j3.payload.phase === "preview", "pipeline reaches ai_proposal(preview)");
const info = await agent(`/api/agent/proposal/${PID}?job=${j3.id}`, null, "GET");
const ij = await info.json();
ok(info.status === 200 && ij.proposal.id === PID && ij.bid.id === "E2EF1-000" && !JSON.stringify(ij).includes("e2ef-a@example.com"), "agent reads the proposal info (no user email)");
await agent(`/api/agent/proposal/${PID}`, { job_id: j3.id, status: "preview_ready", stage: "미리보기", preview: { summary_md: `# 요약\n\n${XSS}`, chapters: [{ no: 1, title: XSS, sections: ["1.1 개요"] }], confirm_list: ["실적 확인"] } });
await agent(`/api/agent/jobs/${j3.id}/complete`, {});
const pv = await u.get(`/proposal/${PID}`);
const pvt = await pv.text();
ok(pv.status === 200 && pvt.includes('id="preview"') && pvt.includes("실적 확인") && inert(pvt) && inlineJs(pvt) === 0 && strictCsp(pv), "preview rendered, escaped, strict CSP");
ok((await u.form(`/api/proposal/${PID}/draft`, { _csrf: csrf })).headers.get("location").includes("ok=draft"), "draft requested");
const j4 = await step("ai_proposal");
ok(j4 && j4.payload.phase === "draft", "agent claims ai_proposal(draft)");
const put = await agent(`/api/agent/files?key=${encodeURIComponent(`prop/${PID}/proposal.docx`)}&job=${j4.id}`, new TextEncoder().encode("E2EF-DOCX"), "PUT", { "content-type": "application/octet-stream" });
ok(put.status === 200, "agent uploads the docx to R2");
await agent(`/api/agent/proposal/${PID}`, { job_id: j4.id, status: "done", files: [{ name: "proposal.docx", key: `prop/${PID}/proposal.docx`, size: 9 }], cost_usd: 0.5 });
await agent(`/api/agent/jobs/${j4.id}/complete`, {});
ok((await u.get(`/proposal/${PID}/file/proposal.docx`)).status === 403, "download blocked before ack");
await u.form(`/api/proposal/${PID}/ack`, { _csrf: csrf, agree: "1" });
const dl = await u.get(`/proposal/${PID}/file/proposal.docx`);
ok(dl.status === 200 && dl.headers.get("content-type") === "application/octet-stream" && dl.headers.get("x-content-type-options") === "nosniff"
  && dl.headers.get("content-disposition") === "attachment; filename*=UTF-8''proposal.docx" && dl.headers.get("cache-control") === "private, no-store" && (await dl.text()) === "E2EF-DOCX", "download after ack: headers and body");
ok((await u.get(`/proposal/${PID}/file/other.docx`)).status === 404, "name not in files -> 404");
const other = browser();
await login(other, "kakao", "800102");
ok((await other.get(`/proposal/${PID}`)).status === 404 && (await other.get(`/proposal/${PID}/file/proposal.docx`)).status === 404, "another user's proposal -> 404");
sql(`INSERT INTO settings (k,v,updated_at) VALUES ('ai_monthly_budget_usd','0.1','${NOWISO}')`);
const bud = await u.get("/proposal/new?bid=E2EF1-000");
ok(bud.status === 403 && (await bud.text()).includes("예산"), "monthly budget exceeded -> 403");
ok((await (await u.get("/me")).text()).includes(`/proposal/${PID}`), "/me lists my proposals");

// ---------------------------------------------------------------- 6) 읽은 행 수 (DEBUG_ROWS_READ=1 일 때만)
const BUDGET = { "/": 600, "/bid/E2EF1-000": 120, "/stats/c/E2EF%EC%B2%AD%EC%86%8C": 60 };
const probe = await u.get("/");
if (probe.headers.get("x-rows-read") != null) {
  for (const [p, n] of Object.entries(BUDGET)) {
    const r = await u.get(p);
    const rr = Number(r.headers.get("x-rows-read"));
    ok(rr <= n, `read budget ${p}: ${rr} rows <= ${n}`);
  }
} else console.log("skip - read budget (server has no DEBUG_ROWS_READ=1)");

// ---------------------------------------------------------------- [낮 발송] 받는 횟수 고르기, 낮 12시·16시 크론
{
  const DID = "e2ef" + "d".repeat(28), OID = "e2ef" + "0".repeat(28);
  const af = await (await guest.get("/alerts")).text();
  ok(af.includes("<legend>받는 횟수</legend>") && af.includes('name="freq" value="1" checked') && af.includes("하루 3번 (아침 7시 + 낮 12시·오후 4시, 새 소식이 있을 때만)") && !/실시간/.test(af), "/alerts form: 받는 횟수, once a day by default");
  // 지난 메일을 방금(5초 전) 받은 구독: 앞에서 넣은 E2EF 공고는 이미 받은 것이 되고, 아래에서 넣는 공고만 새 공고가 된다
  const until2 = new Date(Date.now() + 10 * 864e5).toISOString(), justNow = new Date(Date.now() - 5000).toISOString();
  sql(`INSERT INTO subs (id,email,keywords,confirmed,paid_until,created_at,last_sent) VALUES ('${DID}','e2ef-d@example.com','E2EF',1,'${until2}','${created}','${justNow}');
    INSERT INTO subs (id,email,keywords,confirmed,paid_until,created_at,last_sent) VALUES ('${OID}','e2ef-o@example.com','E2EF',1,'${until2}','${created}','${justNow}');`);
  const sv = await fetch(`${BASE}/api/sub/${DID}`, { method: "POST", headers: { "content-type": "application/json", origin: BASE }, body: JSON.stringify({ keywords: "E2EF", detail: 1, freq: 3 }) });
  const bad = await fetch(`${BASE}/api/sub/${OID}`, { method: "POST", headers: { "content-type": "application/json", origin: BASE }, body: JSON.stringify({ keywords: "E2EF", detail: 1, freq: 9 }) });
  ok(sv.status === 200 && bad.status === 200 && sql(`SELECT freq FROM subs WHERE id='${DID}'`)[0].freq === 3 && sql(`SELECT freq FROM subs WHERE id='${OID}'`)[0].freq === 1, "manage save: freq 3 stored, any other value becomes 1");
  const mg = await (await guest.get(`/manage/${DID}`)).text();
  ok(mg.includes('name="freq" value="3" checked') && mg.includes("받는 횟수: 하루 3번") && mg.includes('id="freq-next"') && mg.includes("그다음 발송(아침 7시·낮 12시·오후 4시) 때 보내드립니다"), "manage page shows the current choice");
  ok(af.includes("다음 발송(오후 4시 또는 다음 날 아침 7시)으로 넘어갈 수 있습니다") && mg.includes("알림 메일(아침·낮)을 30일 쉽니다") && !mg.includes("아침 메일만"), "form says a daytime mail can move to the next slot; pause wording covers daytime mails too");
  const appjs = await (await guest.get("/app.js")).text();
  ok(appjs.includes('$("freq-now")'), "app script updates the status line after a save");
  sql(`INSERT INTO bids (id,no,ord,kind,name,org,dminstt,ntce_kind,contract_method,presmpt,category,ntce_dt,clse_dt,regions,licenses,first_seen,updated_at,src,attach) VALUES ${bid("E2EF9-000", "E2EF 낮에 올라온 청소 용역", "")}`.replace(`'${T}','${T}','g2b'`, `'${kst()}','${kst()}','g2b'`));
  await cron("0 3,7 * * *");
  const dm = sql("SELECT subject, html FROM outbox WHERE to_email='e2ef-d@example.com' ORDER BY id");
  ok(dm.length === 1 && dm[0].subject.startsWith("[입찰알리미 낮 소식] E2EF 낮에 올라온 청소 용역") && dm[0].html.includes("마감 임박 알림과 서류함 일정은 아침 7시 메일") && !dm[0].html.includes("48시간") && inert(dm[0].html), `day mail: new notice only, marked as a daytime mail (${dm[0]?.subject})`);
  ok(sql("SELECT COUNT(*) AS n FROM outbox WHERE to_email LIKE 'e2ef%' AND subject LIKE '[입찰알리미 낮 소식]%'")[0].n === 1, "once-a-day subs get no daytime mail");
  const st = sql(`SELECT last_sent, day_sent FROM subs WHERE id='${DID}'`)[0];
  ok(st.last_sent === justNow && !!st.day_sent, "day send writes day_sent and leaves last_sent (morning) alone");
  await cron("0 3,7 * * *");
  ok(sql("SELECT COUNT(*) AS n FROM outbox WHERE to_email='e2ef-d@example.com'")[0].n === 1, "nothing new at the next slot: no second mail");
  sql(`DELETE FROM bids WHERE id='E2EF9-000'; DELETE FROM subs WHERE id IN ('${DID}','${OID}');`);
}

// ---------------------------------------------------------------- [읽기 비용·지역·연습용] 합쳐진 시·도, 가상입찰, 세어 둔 건수
{
  const M = "전남광주통합특별시", rows = [["E2EFR1-000", "E2EF 통합시 전체 청소", M], ["E2EFR2-000", "E2EF 광산구 청소", M + " 광산구"], ["E2EFR3-000", "E2EF 목포시 청소", M + " 목포시"], ["E2EFR4-000", "E2EF 경기 광주시 청소", "경기도 광주시"], ["E2EFP1-000", "(가상입찰) E2EF 연습 청소", ""]];
  sql(`INSERT INTO bids (id,no,ord,kind,name,org,dminstt,ntce_kind,contract_method,presmpt,category,ntce_dt,clse_dt,regions,licenses,first_seen,updated_at,src,attach) VALUES ${rows.map(([id, name, r]) => bid(id, name, r)).join(",")}`);
  const ids = (h) => rows.map(([id]) => id).filter((id) => h.includes(`/bid/${id}`)).join();
  const find = async (r) => ids(await (await guest.get(`/?q=E2EF&region=${encodeURIComponent(r)}`)).text());
  ok(await find("광주") === "E2EFR1-000,E2EFR2-000" && await find("전남") === "E2EFR1-000,E2EFR3-000" && await find("경기") === "E2EFR4-000", "merged region: 광산구 -> 광주, 목포시 -> 전남, whole region -> both; 경기도 광주시 is 경기");
  const gu = await (await guest.get("/bid/E2EFR2-000")).text(), whole = await (await guest.get("/bid/E2EFR1-000")).text();
  ok(gu.includes(`href="/region/${encodeURIComponent("광주")}"`) && whole.includes(`href="/region/${encodeURIComponent("광주")}"`) && whole.includes(`href="/region/${encodeURIComponent("전남")}"`), "detail page links to the right region lists");
  const pr = await guest.get("/bid/E2EFP1-000"), ph = await pr.text();
  ok(pr.status === 200 && ph.includes("연습용 공고(가상입찰)입니다") && /<meta name="robots" content="noindex/.test(ph) && strictCsp(pr), "practice notice: reachable, labelled, noindex");
  const pages = await Promise.all(["/?q=E2EF", "/?sort=clse", "/alerts?q=E2EF", "/sitemap-bids-1.xml"].map(async (p) => (await guest.get(p)).text()));
  ok(pages.every((h) => !h.includes("E2EFP1-000")) && pages[0].includes("E2EFR2-000") && pages[3].includes("E2EFR2-000"), "practice notice is in no list, sample or sitemap");
  await cron("7 * * * *");
  const counts = JSON.parse(sql("SELECT v FROM meta WHERE k='counts'")[0].v).n;
  const land = await (await guest.get(`/region/${encodeURIComponent("광주")}`)).text();
  ok(counts["r:광주"][0] > 0 && land.includes(`${counts["r:광주"][0].toLocaleString("ko-KR")}건`), "region page shows the count the hourly cron stored");
  const long = await guest.get("/?q=" + encodeURIComponent("가나다라마바사아자차카타파하거너더러"));
  ok(long.status === 200, "an 18-letter search word is not an error");
  sql("DELETE FROM bids WHERE id LIKE 'E2EFR%' OR id LIKE 'E2EFP%'");
}

// ---------------------------------------------------------------- [기초금액] 매시 25분 수집, 계산기 자동 채움, 사정률 표, 서류함 알림
{
  sql("DELETE FROM meta WHERE k LIKE 'basis!_%' ESCAPE '!' OR k LIKE 'svc:basis!_%' ESCAPE '!'");
  const n0 = sql("SELECT COUNT(*) AS n FROM bids")[0].n;
  await cron("25 * * * *");
  const sv = sql("SELECT k, v FROM meta WHERE k LIKE 'svc:basis!_%' ESCAPE '!'");
  ok(sv.length === 4 && sv.every((r) => JSON.parse(r.v).state === "ok"), `basis cron: four operations recorded (${sv.map((r) => r.k).join()})`);
  ok(sql("SELECT COUNT(*) AS n FROM bids")[0].n === n0, "basis cron adds no notices");
  const BID9 = "e2ef" + "b".repeat(28), until = new Date(Date.now() + 10 * 864e5).toISOString(), now5 = new Date(Date.now() - 5000).toISOString();
  sql(`INSERT INTO bids (id,no,ord,kind,name,org,dminstt,ntce_kind,contract_method,presmpt,category,ntce_dt,clse_dt,regions,licenses,first_seen,updated_at,src,attach) VALUES ${bid("E2EFB1-000", "E2EF 기초금액 청소 용역", "")};
    UPDATE bids SET award_method='적격심사제', lwlt_rate=87.745 WHERE id='E2EFB1-000';
    INSERT INTO subs (id,email,keywords,confirmed,paid_until,created_at,last_sent,freq) VALUES ('${BID9}','e2ef-bss@example.com','E2EF없는말',1,'${until}','${now5}','${now5}',3);`);
  const before = await (await guest.get("/bid/E2EFB1-000")).text();
  ok(before.includes("data-calc") && !before.includes("basis-fact") && !/name="range"[^>]*checked/.test(before), "no base amount yet: the calculator asks as before");
  const saved = await fetch(`${BASE}/api/sub/${BID9}/save`, { method: "POST", headers: { "content-type": "application/json", origin: BASE }, body: JSON.stringify({ bid_no: "E2EFB1" }) });
  ok(saved.status === 200, "notice saved");
  sql("UPDATE bids SET bssamt=110000000, bss_open_dt='2026-12-08 14:00:00', rng_lo=-3, rng_hi=3, bss_at='x' WHERE id='E2EFB1-000'");
  const FLOOR = "93,623,915원 ~ 99,415,085원"; // 110,000,000 × 97%·103% × 87.745%
  const br = await guest.get("/tools/bid-calc?bid=E2EFB1-000"), bh = await br.text();
  ok(bh.includes("나라장터에 등록된 기초금액 <b>110,000,000원</b>") && bh.includes(`<td data-o="floor">${FLOOR}</td>`) && bh.includes('<th scope="row">100%</th>') && inlineJs(bh) === 0 && strictCsp(br), "calculator opened from a notice: filled in and computed on the server");
  const own = await (await guest.get("/tools/bid-calc?bid=E2EFB1-000&base=110000000&range=n%3A-3%3A3&rate=87.745&s=99.8765")).text();
  ok(own.includes("99.8765% (직접 넣은 값)") && own.includes("추첨"), "typed 사정률 works without scripts");
  await cron("0 3,7 * * *"); await cron("0 3,7 * * *");
  const bm = sql("SELECT subject, html FROM outbox WHERE to_email='e2ef-bss@example.com'");
  ok(bm.length === 1 && bm[0].subject === "[입찰알리미 낮 소식] 기초금액 공개 · E2EF 기초금액 청소 용역" && bm[0].html.includes(`(하한가 범위 ${FLOOR}, 참고용)`) && inert(bm[0].html), `base amount announced once (${bm.map((x) => x.subject).join(" / ")})`);
  ok((await (await guest.get(`/manage/${BID9}/saved`)).text()).includes("기초금액 <b>110,000,000원</b>"), "saved list shows the base amount");
  sql(`DELETE FROM saved_bids WHERE sub_id='${BID9}'; DELETE FROM subs WHERE id='${BID9}'; DELETE FROM bids WHERE id='E2EFB1-000';`);
}

// ---------------------------------------------------------------- [투찰 장부] 적기, 계산, 비교, CSV, 개찰 결과 메일 한 번, 만료, 삭제
{
  const BID10 = "e2ef" + "c".repeat(28), until = new Date(Date.now() + 10 * 864e5).toISOString(), now5 = new Date(Date.now() - 5000).toISOString(), OPENED = kst(new Date(Date.now() - 864e5));
  sql(`DELETE FROM ledger WHERE sub_id='${BID10}';
    INSERT INTO bids (id,no,ord,kind,name,org,dminstt,ntce_kind,contract_method,presmpt,category,ntce_dt,clse_dt,regions,licenses,first_seen,updated_at,src,attach) VALUES ${bid("E2EFL1-000", "E2EF 장부 도로 정비 공사", "")};
    UPDATE bids SET kind='공사', lwlt_rate=89.745, bssamt=55000000, rng_lo=-3, rng_hi=3, a_yn='N', bss_at='x', openg_dt='${OPENED}' WHERE id='E2EFL1-000';
    INSERT INTO subs (id,email,keywords,confirmed,paid_until,created_at,last_sent,freq) VALUES ('${BID10}','e2ef-l@example.com','E2EF없는말',1,'${until}','${now5}','${now5}',3);`);
  const lg = browser(), post = (p, f, origin = BASE) => fetch(`${BASE}/api/sub/${BID10}/${p}`, { method: "POST", redirect: "manual", headers: { "content-type": "application/x-www-form-urlencoded", origin }, body: new URLSearchParams({ bid_no: "E2EFL1", base: "55,000,000", rng_lo: "-3", rng_hi: "3", rate: "89.745", ...f }).toString() });
  await lg.get(`/manage/${BID10}`);
  const lb = await (await lg.get("/bid/E2EFL1-000")).text();
  ok(lb.includes('id="ledger-btn"') && !lb.includes(BID10), "bid page links to the ledger without showing the manage address");
  const er = await lg.get(`/manage/${BID10}/ledger/edit?bid=E2EFL1`), eh = await er.text();
  ok(er.status === 200 && eh.includes('value="55,000,000"') && eh.includes('value="89.745"') && /id="lg-my_s"[^>]*value=""/.test(eh) && eh.includes("noindex") && /no-store/.test(er.headers.get("cache-control")) && inlineJs(eh) === 0 && strictCsp(er), "ledger form: filled from the notice, my own cells left empty");
  ok(eh.includes('id="ledger-who"') && eh.includes("e2***@example.com") && !eh.includes("e2ef-l@example.com") && !eh.includes('id="bound-other"') && eh.includes("순공사원가"), "ledger form says whose ledger it is (masked) and names the 98% rule for 공사");
  const OTHER = "e2ef" + "9".repeat(28);
  sql(`INSERT INTO subs (id,email,keywords,confirmed,paid_until,created_at,last_sent) VALUES ('${OTHER}','zz-other@example.com','E2EF없는말',1,'${until}','${now5}','${now5}');`);
  const oh = await (await fetch(`${BASE}/manage/${BID10}/ledger`, { headers: { cookie: `__Host-m=${OTHER}` } })).text();
  ok(oh.includes('id="bound-other"') && oh.includes("zz***@example.com") && oh.includes('name="to" value="ledger"') && !oh.includes(OTHER), "a browser bound to another alert is told on the ledger page and can switch");
  sql(`DELETE FROM subs WHERE id='${OTHER}'`);
  ok((await post("ledger", { my_s: "99.8765" }, "https://evil.example")).status === 403, "ledger write from another site refused");
  ok((await post("ledger", { my_s: "abc" })).status === 400, "bad 사정률 refused");
  ok((await post("ledger", { my_s: "99.8765", memo: XSS })).status === 303 && sql(`SELECT my_amt FROM ledger WHERE sub_id='${BID10}'`)[0].my_amt === 49298791, "사정률 typed, amount computed on the server");
  const lh = await (await lg.get(`/manage/${BID10}/ledger`)).text();
  ok(lh.includes("49,298,791원") && inert(lh) && inlineJs(lh) === 0 && !/실시간|예측|추천/.test(lh), "ledger list renders, memo escaped");
  // 유찰 뒤 재입찰이 진행 중이면 유찰로 알리지 않고, 재입찰의 낙찰 결과가 나오면 알린다
  sql(`INSERT INTO awards (id,no,ord,kind,name,openg_dt,prtcpt_n,winner_bizno,winner_nm,amt,rate,status,updated_at) VALUES ('E2EFL1-000-0-000','E2EFL1','000','공사','E2EF 장부','${OPENED}',1,'','',NULL,NULL,'nobid','${now5}'),('E2EFL1-000-0-001','E2EFL1','000','공사','E2EF 장부','${OPENED}',31,'','',NULL,NULL,'opened','${now5}');`, "bid-hist");
  await cron("0 3,7 * * *");
  ok(sql("SELECT COUNT(*) AS n FROM outbox WHERE to_email='e2ef-l@example.com'")[0].n === 0 && sql(`SELECT result FROM ledger WHERE sub_id='${BID10}'`)[0].result === "", "유찰 with a running 재입찰 is not told as the result");
  sql("UPDATE awards SET status='awarded', winner_bizno='9990001111', winner_nm='E2EF낙찰건설', amt=49500000, rate=89.837 WHERE id='E2EFL1-000-0-001'", "bid-hist");
  await cron("0 3,7 * * *"); await cron("0 3,7 * * *");
  const lm = sql("SELECT subject, html FROM outbox WHERE to_email='e2ef-l@example.com'");
  ok(lm.length === 1 && lm[0].subject.includes("개찰 결과 · E2EF 장부") && lm[0].html.includes("낙찰금액 49,500,000원") && inert(lm[0].html), `opening result mailed once (${lm.map((x) => x.subject).join(" / ")})`);
  await post("ledger", { my_s: "99.8765", my_amt: "49,298,791", win_amt: "49,500,000", bidders: "31", plan_price: "55,100,000" });
  const lr = sql(`SELECT result, result_src, win_amt FROM ledger WHERE sub_id='${BID10}'`)[0];
  ok(lr.result === "under" && lr.result_src === "g2b" && lr.win_amt === 49500000, "result filled from the award row; 예정가격 typed by hand gives 하한 미달");
  ok((await (await lg.get(`/manage/${BID10}/ledger?r=under`)).text()).includes("실제 사정률 <b>100.1818%</b>"), "actual 사정률 shown");
  const cr = await lg.get(`/manage/${BID10}/ledger.csv`), cb = Buffer.from(await cr.arrayBuffer());
  ok(cr.status === 200 && cb[0] === 0xef && cb[1] === 0xbb && cb.toString("utf8").includes("49298791") && /attachment/.test(cr.headers.get("content-disposition")) && /no-store/.test(cr.headers.get("cache-control")), "CSV with BOM downloads");
  sql(`UPDATE subs SET paid_until='2026-01-01T00:00:00.000Z' WHERE id='${BID10}'`);
  ok((await post("ledger", { my_s: "99" })).status === 403 && (await lg.get(`/manage/${BID10}/ledger`)).status === 200 && (await lg.get(`/manage/${BID10}/ledger.csv`)).status === 200, "expired: view and download only");
  await fetch(`${BASE}/unsubscribe/${BID10}`, { method: "POST", redirect: "manual", headers: { "content-type": "application/x-www-form-urlencoded", origin: BASE }, body: "" });
  ok(sql(`SELECT COUNT(*) AS n FROM ledger WHERE sub_id='${BID10}'`)[0].n === 0, "unsubscribe deletes the ledger");
  sql(`DELETE FROM ledger WHERE sub_id='${BID10}'; DELETE FROM subs WHERE id='${BID10}'; DELETE FROM bids WHERE id='E2EFL1-000';`);
  sql("DELETE FROM awards WHERE id LIKE 'E2EFL%'", "bid-hist");
}

// ---------------------------------------------------------------- [바로 알림] 기기 켜기·지우기·시험, 매시 25분 발송(밤에는 쉼), 화면 파일, 삭제
{
  const BID11 = "e2ef" + "d".repeat(28), until = new Date(Date.now() + 10 * 864e5).toISOString(), hourAgo = new Date(Date.now() - 3600e3).toISOString();
  sql(`DELETE FROM push_subs WHERE sub_id='${BID11}'; DELETE FROM outbox WHERE to_email LIKE 'push:%'; DELETE FROM meta WHERE k='push_cursor'; DELETE FROM rl WHERE k LIKE 'push%';
    INSERT INTO bids (id,no,ord,kind,name,org,dminstt,ntce_kind,contract_method,presmpt,category,ntce_dt,clse_dt,regions,licenses,first_seen,updated_at,src,attach) VALUES ${bid("E2EFW1-000", "E2EF 바로알림표 청소 용역", "")};
    INSERT INTO subs (id,email,keywords,confirmed,paid_until,created_at,last_sent) VALUES ('${BID11}','e2ef-w@example.com','바로알림표',1,'${until}','${hourAgo}','${hourAgo}');`);
  const pair = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const dev = { endpoint: `https://fcm.googleapis.com/fcm/send/e2ef-${Date.now()}`, p256dh: Buffer.from(await crypto.subtle.exportKey("raw", pair.publicKey)).toString("base64url"), auth: Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString("base64url") };
  const pb = browser(), post = (op, d, origin = BASE) => fetch(`${BASE}/api/sub/${BID11}/${op}`, { method: "POST", redirect: "manual", headers: { "content-type": "application/json", origin }, body: JSON.stringify(d) });
  const pr = await pb.get(`/manage/${BID11}`), ph = await pr.text();
  ok(ph.includes('id="push-card"') && /data-key="[\w-]{87}"/.test(ph) && ph.includes("보통 한 시간 안에") && inlineJs(ph) === 0 && strictCsp(pr) && /worker-src 'self'/.test(pr.headers.get("content-security-policy")) && !/실시간|예측|추천/.test(ph), "manage page offers push notices (needs APP_ENC_KEY)");
  const sw = await guest.get("/sw.js"), mf = await guest.get("/manifest.webmanifest"), ic = await guest.get("/icon-192.png");
  ok(sw.status === 200 && /javascript/.test(sw.headers.get("content-type")) && (await mf.json()).icons.length === 2 && ic.headers.get("content-type") === "image/png", "service worker, web manifest and icon are served");
  ok((await post("push", dev, "https://evil.example")).status === 403 && (await post("push", { ...dev, endpoint: "https://127.0.0.1/hook/aaaaaaaa" })).status === 400 && (await post("push", { ...dev, auth: "AAAA" })).status === 400, "other origins, unknown push hosts and bad keys refused");
  const on = await post("push", dev);
  ok(on.status === 200 && (on.headers.get("set-cookie") || "").startsWith(`__Host-m=${BID11};`) && (await on.json()).bound === false && sql(`SELECT COUNT(*) AS n FROM push_subs WHERE sub_id='${BID11}'`)[0].n === 1, "device registered");
  ok((await post("push-test", {})).status === 200, "test notice accepted");
  sql(`UPDATE subs SET push_mark='${hourAgo}' WHERE id='${BID11}'`);
  await cron("25 * * * *"); await cron("25 * * * *");
  const hour = new Date(Date.now() + 9 * 3600e3).getUTCHours(), night = hour >= 21 || hour < 7;
  const pm = sql("SELECT subject, html FROM outbox WHERE to_email LIKE 'push:%' ORDER BY id"), mark = sql(`SELECT push_mark, last_sent FROM subs WHERE id='${BID11}'`)[0];
  ok(pm[0]?.subject === "시험 알림" && (night ? pm.length === 1 && mark.push_mark === hourAgo : pm.length === 2 && pm[1].subject === "새 공고 1건" && JSON.parse(pm[1].html).u === "/bid/E2EFW1-000" && mark.push_mark > hourAgo), `hourly push: ${night ? "quiet at night, the mark stays" : "one notice, once"} (${pm.map((x) => x.subject).join(" / ")})`);
  ok(mark.last_sent === hourAgo && !pm.some((x) => x.html.includes(BID11)), "mail state untouched; the manage address is not in the message");
  const go = await pb.get(`/manage?since=${Math.floor(Date.parse(hourAgo) / 60e3)}`);
  ok(go.status === 303 && go.headers.get("location").startsWith(`/manage/${BID11}?since=`) && (await browser().get("/manage")).status === 404, "/manage resolves the subscription through the cookie only");
  ok((await (await pb.get(go.headers.get("location").split("#")[0])).text()).includes('id="fresh"'), "opened from a notice: what came in since is listed first");
  ok((await (await pb.get(`/manage/${BID11}/saved`)).text()).includes(`/manage/${BID11}#push-card`), "saved page links to the push section");
  await fetch(`${BASE}/unsubscribe/${BID11}`, { method: "POST", redirect: "manual", headers: { "content-type": "application/x-www-form-urlencoded", origin: BASE }, body: "" });
  ok(sql(`SELECT COUNT(*) AS n FROM push_subs WHERE sub_id='${BID11}'`)[0].n === 0, "unsubscribe deletes the devices");
  sql(`DELETE FROM subs WHERE id='${BID11}'; DELETE FROM bids WHERE id='E2EFW1-000'; DELETE FROM outbox WHERE to_email LIKE 'push:%';`);
}

// ---------------------------------------------------------------- 키워드 "청소"는 "청소년"에 걸리지 않는다
{
  sql(`INSERT OR REPLACE INTO bids (id, no, ord, kind, name, org, ntce_kind, ntce_dt, clse_dt, src, first_seen, updated_at) VALUES ('E2EFY1-000', 'E2EFY1', '000', '용역', '청소년수련관 프로그램 운영 e2efy', '조달청', '등록공고', '${T}', '${SOON}', 'g2b', '${T}', '${NOWISO}'), ('E2EFY2-000', 'E2EFY2', '000', '용역', '청소년센터 청소 용역 e2efy', '조달청', '등록공고', '${T}', '${SOON}', 'g2b', '${T}', '${NOWISO}')`);
  const list = async (q) => await (await fetch(`${BASE}/?q=${encodeURIComponent(q)}`)).text();
  const c = await list("청소 e2efy"), y = await list("청소년 e2efy");
  ok(!c.includes("/bid/E2EFY1-000") && c.includes("/bid/E2EFY2-000") && c.includes('id="kw-hint"'), "search 청소 skips notices that only say 청소년 and says so");
  ok(y.includes("/bid/E2EFY1-000") && y.includes("/bid/E2EFY2-000") && !y.includes('id="kw-hint"'), "search 청소년 finds both");
  sql("DELETE FROM bids WHERE id LIKE 'E2EFY%'");
}

// ---------------------------------------------------------------- AI 공고 요약: 모든 상태의 화면 (가짜 자료 /__mock/summaries)
{
  sql("DELETE FROM settings WHERE k = 'ai_monthly_budget_usd'"); // 앞의 예산 검사가 남긴 값. 예산을 다 쓰면 횟수 안내보다 예산 안내가 먼저 나온다
  const r0 = await fetch(`${BASE}/__mock/summaries`);
  ok(r0.status === 200, "mock summaries created on my PC");
  const LIVE = "5a".repeat(16), FULL = "5b".repeat(16), GONE = "5c".repeat(16);
  const view = async (sub, i) => { const r = await fetch(`${BASE}/manage/${sub}/summary?bid=MOCKSUM${i}`, { redirect: "manual" }); return { r, h: await r.text() }; };
  for (const [i, id] of ["summary-ask", "summary-wait", "summary-wait", "summary-label", "summary-stale", "summary-notext", "summary-failed", "summary-failed", "summary-block", "summary-block", "summary-block"].entries()) {
    const { r, h } = await view(LIVE, i + 1);
    ok(r.status === 200 && h.includes(`id="${id}"`) && inert(h) && inlineJs(h) === 0 && strictCsp(r) && /no-store/.test(r.headers.get("cache-control")) && h.includes("noindex") && !/실시간|예측|추천/.test(h), `summary page state ${i + 1}: ${id}`);
  }
  ok((await view(FULL, 1)).h.includes("다 쓰셨습니다"), "monthly limit reached -> plain message");
  ok((await view(GONE, 4)).h.includes('id="summary-expired"'), "expired alert sees the upgrade line only");
  const go = await fetch(`${BASE}/summary?bid=MOCKSUM4`, { redirect: "manual", headers: { cookie: `__Host-m=${LIVE}` } });
  ok(go.status === 303 && go.headers.get("location") === `/manage/${LIVE}/summary?bid=MOCKSUM4`, "/summary follows the cookie");
  sql(`DELETE FROM summary_reqs WHERE sub_id IN ('${LIVE}','${FULL}','${GONE}'); DELETE FROM subs WHERE id IN ('${LIVE}','${FULL}','${GONE}'); DELETE FROM bid_summaries WHERE bid_no LIKE 'MOCKSUM%'; DELETE FROM bids WHERE no LIKE 'MOCKSUM%'; DELETE FROM settings WHERE k='feat_summary'`);
}

sql(`DELETE FROM settings WHERE k IN ('ai_enabled','ai_engine','ai_monthly_budget_usd'); DELETE FROM jobs; DELETE FROM agents;`);
console.log(`\nAll ${passed} feature checks passed.`);
