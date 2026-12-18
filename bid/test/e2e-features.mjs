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
const sqlOnce = (q, db = "bid-alert") => JSON.parse(execSync(`npx wrangler d1 execute ${db} --local --json${PERSIST} --command "${q.replace(/\s*\n\s*/g, " ").replace(/"/g, '\\"')}"`, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 90000 }))[0].results;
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
const cron = async (c) => { await fetch(`${BASE}/__scheduled?cron=${encodeURIComponent(c)}`); await new Promise((r) => setTimeout(r, 2000)); };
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

sql(`DELETE FROM settings WHERE k IN ('ai_enabled','ai_engine','ai_monthly_budget_usd'); DELETE FROM jobs; DELETE FROM agents;`);
console.log(`\nAll ${passed} feature checks passed.`);
