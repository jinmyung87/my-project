-- [WS0] 플랫폼 확장: 0001_baseline(= 2026-12-08 운영 스키마) 위에 적용한다.
-- 적용: npx wrangler d1 migrations apply bid-alert --remote  (npm run db:remote 가 이 방법만 쓴다)
-- 이 파일을 적용한 결과는 schema.sql 로 새로 만든 DB 와 같아야 한다 (test/unit/schema.test.mjs 가 확인).

-- 공고: 추가 열
ALTER TABLE bids ADD COLUMN src TEXT NOT NULL DEFAULT 'g2b';
ALTER TABLE bids ADD COLUMN attach TEXT;
ALTER TABLE bids ADD COLUMN re_ntce INTEGER DEFAULT 0;
ALTER TABLE bids ADD COLUMN bef_no TEXT DEFAULT '';
ALTER TABLE bids ADD COLUMN bf_spec_no TEXT DEFAULT '';
ALTER TABLE bids ADD COLUMN plan_no TEXT DEFAULT '';
ALTER TABLE bids ADD COLUMN org_cd TEXT DEFAULT '';
ALTER TABLE bids ADD COLUMN qual TEXT;
ALTER TABLE bids ADD COLUMN lic_hash TEXT DEFAULT '';

-- 알림 구독: 로그인 계정 연결
ALTER TABLE subs ADD COLUMN user_id INTEGER;
ALTER TABLE subs ADD COLUMN sections TEXT DEFAULT 'bids,prespec,plan,rebid,expiry';
ALTER TABLE subs ADD COLUMN elig INTEGER DEFAULT 0;

-- 공고 자식 행 (면허 제한·참가 가능 지역)
CREATE TABLE IF NOT EXISTS bid_licenses (bid_id TEXT NOT NULL, grp TEXT NOT NULL, sno TEXT NOT NULL, name TEXT NOT NULL, permit TEXT DEFAULT '', PRIMARY KEY (bid_id, grp, sno)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS bid_regions  (bid_id TEXT NOT NULL, sno TEXT NOT NULL, raw TEXT NOT NULL, sido TEXT NOT NULL, sigungu TEXT DEFAULT '', PRIMARY KEY (bid_id, sno)) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS idx_bids_src ON bids(src, ntce_dt);
CREATE INDEX IF NOT EXISTS idx_bids_bef ON bids(bef_no) WHERE bef_no <> '';

-- 공고 사건: renotice (ref = bef_no) | nobid (detail = 유찰 사유) | rebid (detail = 재입찰 사유) | cancel
CREATE TABLE IF NOT EXISTS bid_events (bid_id TEXT NOT NULL, type TEXT NOT NULL, at TEXT NOT NULL, ref TEXT DEFAULT '', detail TEXT DEFAULT '', PRIMARY KEY (bid_id, type)) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS idx_bid_events_at ON bid_events(at);

-- 사전규격
CREATE TABLE IF NOT EXISTS prespecs (
  id TEXT PRIMARY KEY, kind TEXT NOT NULL, name TEXT NOT NULL, org TEXT DEFAULT '', dminstt TEXT DEFAULT '', org_cd TEXT DEFAULT '',
  budget INTEGER, rcpt_dt TEXT DEFAULT '', opnin_clse_dt TEXT DEFAULT '', sw INTEGER DEFAULT 0,
  files TEXT,                        -- JSON [{n,u}] (허용 목록 통과분만)
  bid_nos TEXT DEFAULT '', first_seen TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_prespecs_first ON prespecs(first_seen);

-- 발주계획
CREATE TABLE IF NOT EXISTS orderplans (
  id TEXT PRIMARY KEY,               -- orderPlanUntyNo || '-' || orderPlanSno
  kind TEXT NOT NULL, name TEXT NOT NULL, org TEXT DEFAULT '', org_cd TEXT DEFAULT '', dept TEXT DEFAULT '',
  order_ym TEXT DEFAULT '', amount INTEGER, method TEXT DEFAULT '', cntrct_mthd TEXT DEFAULT '', rgn TEXT DEFAULT '',
  posted INTEGER DEFAULT 0, bid_nos TEXT DEFAULT '', ntice_dt TEXT DEFAULT '',
  first_seen TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_orderplans_first ON orderplans(first_seen);
CREATE INDEX IF NOT EXISTS idx_orderplans_ym ON orderplans(order_ym);

-- 로그인 계정: 카카오와 구글을 함께 쓴다. (provider, provider_id) 가 한 사람.
-- 관리자 권한은 이 표가 아니라 비밀값 ADMIN_KAKAO_IDS / ADMIN_GOOGLE_SUBS 로 요청마다 다시 확인한다 (role 은 표시용)
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  provider TEXT NOT NULL,            -- kakao | google
  provider_id TEXT NOT NULL,         -- 카카오 회원번호 / 구글 sub
  nickname TEXT DEFAULT '', email TEXT DEFAULT '', email_ok INTEGER DEFAULT 0,   -- email_ok: 제공자가 확인한 이메일
  role TEXT NOT NULL DEFAULT 'user',
  ai_beta INTEGER DEFAULT 0, status TEXT DEFAULT 'active',
  created_at TEXT NOT NULL, last_login_at TEXT, reauth_at TEXT,   -- reauth_at: 마지막 재인증(키·설정 저장에 필요)
  UNIQUE (provider, provider_id));
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email) WHERE email <> '';
CREATE TABLE IF NOT EXISTS sessions (
  id_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL, csrf TEXT NOT NULL, created_at TEXT NOT NULL, expires_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS company_profiles (
  user_id INTEGER PRIMARY KEY,
  bizno TEXT DEFAULT '', corp_nm TEXT DEFAULT '', sido TEXT DEFAULT '', sigungu TEXT DEFAULT '',
  licenses TEXT DEFAULT '[]', lic_complete INTEGER DEFAULT 0,
  industries TEXT DEFAULT '[]', products TEXT DEFAULT '[]', certs TEXT DEFAULT '[]',
  records TEXT DEFAULT '[]',         -- [{id,title,org,amount,year,role,summary}] (사람 이름 없음)
  staff TEXT DEFAULT '[]',           -- [{id,role,grade,cert,years}] (이름 없음)
  intro TEXT DEFAULT '',             -- 4000자 이하
  consent_ai_at TEXT,                -- AI 초안 작성(해외 전송) 동의 시각
  updated_at TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS watches (
  user_id INTEGER NOT NULL, type TEXT NOT NULL, value TEXT NOT NULL, label TEXT DEFAULT '', created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, type, value)) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS idx_watches_val ON watches(type, value);

CREATE TABLE IF NOT EXISTS company_optout (bizno TEXT PRIMARY KEY, created_at TEXT NOT NULL, note TEXT DEFAULT '') WITHOUT ROWID;

CREATE INDEX IF NOT EXISTS idx_subs_user ON subs(user_id);

-- 관리 페이지에서 바꾸는 값 (src/platform.js SETTING_DEFAULTS)
--   ai_enabled, ai_engine api|cli|mock, ai_cli_auth api_key|subscription, ai_model claude-opus-5-5, ai_monthly_budget_usd, ai_step_budget_usd,
--   ai_user_monthly_limit, backfill_years, agency_sources, quota_<service>[_<op>], attach_hosts_extra, prompt_<step>
CREATE TABLE IF NOT EXISTS settings (k TEXT PRIMARY KEY, v TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS settings_secrets (
  name TEXT PRIMARY KEY, ct TEXT NOT NULL, iv TEXT NOT NULL, kv INTEGER NOT NULL DEFAULT 1,
  last4 TEXT NOT NULL, agent_readable INTEGER NOT NULL DEFAULT 0, updated_by INTEGER, updated_at TEXT NOT NULL);

-- PC 에이전트 작업 큐
CREATE TABLE IF NOT EXISTS jobs (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,                -- backfill_g2b | fetch_attachments | extract_text | ai_proposal | collect_agency | collect_bidders | compute_stats
  status TEXT NOT NULL DEFAULT 'queued',
  priority INTEGER NOT NULL DEFAULT 5,
  payload TEXT NOT NULL DEFAULT '{}', result TEXT, result_key TEXT,
  dedupe TEXT UNIQUE,
  attempts INTEGER NOT NULL DEFAULT 0, max_attempts INTEGER NOT NULL DEFAULT 3,
  claimed_by TEXT, claimed_at TEXT, heartbeat_at TEXT, progress TEXT,
  error TEXT, cost_usd REAL DEFAULT 0, created_by INTEGER,
  run_after TEXT NOT NULL, created_at TEXT NOT NULL, finished_at TEXT);
CREATE INDEX IF NOT EXISTS idx_jobs_q ON jobs(status, priority DESC, run_after);
CREATE INDEX IF NOT EXISTS idx_jobs_type ON jobs(type, status);

CREATE TABLE IF NOT EXISTS agents (id TEXT PRIMARY KEY, host TEXT, version TEXT, code_hash TEXT, caps TEXT, last_seen TEXT NOT NULL, last_ip TEXT);

CREATE TABLE IF NOT EXISTS api_usage (day TEXT NOT NULL, service TEXT NOT NULL, op TEXT NOT NULL DEFAULT '*', n INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, service, op)) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS attachments (
  bid_id TEXT NOT NULL, sno INTEGER NOT NULL, name TEXT NOT NULL, url TEXT NOT NULL, ext TEXT DEFAULT '',
  size INTEGER, sha256 TEXT, file_key TEXT, text_key TEXT, chars INTEGER,
  status TEXT NOT NULL DEFAULT 'new', -- new | fetched | extracted | failed | ocr_needed | encrypted | blocked
  error TEXT, updated_at TEXT NOT NULL, PRIMARY KEY (bid_id, sno)) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS proposals (
  id TEXT PRIMARY KEY,               -- 32자리 hex 임의값
  user_id INTEGER NOT NULL, bid_id TEXT NOT NULL,
  status TEXT NOT NULL, stage TEXT DEFAULT '',
  job_id TEXT, profile_snap TEXT NOT NULL, options TEXT DEFAULT '{}',
  preview TEXT, files TEXT DEFAULT '[]',
  uploads TEXT DEFAULT '[]',         -- [{key,name,ext,scan:'clean|pending|failed'}]
  cost_usd REAL DEFAULT 0, ack_at TEXT, error TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_proposals_user ON proposals(user_id, created_at);
