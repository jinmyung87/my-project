-- 과거 자료 DB (binding HIST, bid-hist): 공고·낙찰·계약·업체·월별 통계·업종 코드. 페이지는 stats_month 같은 요약 표만 읽는다.
-- 새 DB 는 이 파일로 만든다 (npm run db:local). 운영 DB 에는 migrations/hist/*.sql 만 적용한다.

-- [WS0] begin ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS notices (
  id TEXT PRIMARY KEY, no TEXT NOT NULL, kind TEXT NOT NULL, name TEXT NOT NULL, org_cd TEXT DEFAULT '', org TEXT DEFAULT '',
  category TEXT DEFAULT '', presmpt INTEGER, budget INTEGER, contract_method TEXT DEFAULT '', award_method TEXT DEFAULT '',
  lwlt_rate REAL, ntce_dt TEXT NOT NULL, sido TEXT DEFAULT '', src TEXT DEFAULT 'g2b');
CREATE INDEX IF NOT EXISTS idx_notices_no ON notices(no);
CREATE INDEX IF NOT EXISTS idx_notices_org ON notices(org_cd, ntce_dt);
CREATE INDEX IF NOT EXISTS idx_notices_cat ON notices(category, ntce_dt);

CREATE TABLE IF NOT EXISTS awards (
  id TEXT PRIMARY KEY, no TEXT NOT NULL, ord TEXT NOT NULL, kind TEXT NOT NULL, name TEXT DEFAULT '',
  org_cd TEXT DEFAULT '', org TEXT DEFAULT '', category TEXT DEFAULT '', presmpt INTEGER,
  openg_dt TEXT DEFAULT '', prtcpt_n INTEGER,
  winner_bizno TEXT DEFAULT '', winner_nm TEXT DEFAULT '',
  amt INTEGER, rate REAL, status TEXT NOT NULL, status_raw TEXT DEFAULT '', reason TEXT DEFAULT '',
  src TEXT DEFAULT 'g2b', updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_awards_open ON awards(openg_dt);
CREATE INDEX IF NOT EXISTS idx_awards_winner ON awards(winner_bizno, openg_dt);
CREATE INDEX IF NOT EXISTS idx_awards_org ON awards(org_cd, openg_dt);
CREATE INDEX IF NOT EXISTS idx_awards_cat ON awards(category, openg_dt);

-- cid = HMAC(K_cid, bizno) 앞 16자리 hex (K_cid 는 SESSION_SECRET 에서 HKDF "cid" 로 만든다). 업체 페이지 주소에 쓴다
CREATE TABLE IF NOT EXISTS companies (
  bizno TEXT PRIMARY KEY, cid TEXT UNIQUE,
  nm TEXT NOT NULL, wins INTEGER DEFAULT 0, tries INTEGER DEFAULT 0,
  win_amt INTEGER DEFAULT 0, last_win TEXT DEFAULT '', top_cat TEXT DEFAULT '', updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_companies_nm ON companies(nm);

-- 계약 (대표자 이름 등 원문은 보관하지 않는다)
CREATE TABLE IF NOT EXISTS contracts (
  id TEXT PRIMARY KEY, kind TEXT NOT NULL, name TEXT NOT NULL, org_cd TEXT DEFAULT '', org TEXT DEFAULT '',
  ntce_no TEXT DEFAULT '', amount INTEGER, cncls_dt TEXT DEFAULT '',
  start_dt TEXT DEFAULT '', end_dt TEXT DEFAULT '',
  period_raw TEXT DEFAULT '', lngtrm TEXT DEFAULT '', method TEXT DEFAULT '',
  corp_bizno TEXT DEFAULT '', corp_nm TEXT DEFAULT '', corp_n INTEGER DEFAULT 1,
  rebid_dt TEXT DEFAULT '', conf TEXT DEFAULT '', updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_contracts_rebid ON contracts(rebid_dt);
CREATE INDEX IF NOT EXISTS idx_contracts_corp ON contracts(corp_bizno);
CREATE INDEX IF NOT EXISTS idx_contracts_org ON contracts(org_cd, end_dt);

CREATE TABLE IF NOT EXISTS stats_month (
  dim TEXT NOT NULL, key TEXT NOT NULL, ym TEXT NOT NULL, kind TEXT NOT NULL,
  notices INTEGER DEFAULT 0, awards INTEGER DEFAULT 0, nobids INTEGER DEFAULT 0,
  avg_rate REAL, p25 REAL, p50 REAL, p75 REAL, avg_prtcpt REAL, sum_amt INTEGER DEFAULT 0,
  PRIMARY KEY (dim, key, ym, kind)) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS indstryty (
  code TEXT PRIMARY KEY, name TEXT NOT NULL, clsfc TEXT DEFAULT '', incl TEXT DEFAULT '', use_yn TEXT DEFAULT 'Y', law TEXT DEFAULT '');
CREATE INDEX IF NOT EXISTS idx_indstryty_name ON indstryty(name);
-- [WS0] end -----------------------------------------------------------------

-- [WS1] begin (migrations/hist/ 에도) ---------------------------------------
CREATE INDEX IF NOT EXISTS idx_notices_dt ON notices(ntce_dt);
CREATE INDEX IF NOT EXISTS idx_contracts_cncls ON contracts(cncls_dt);
-- [WS1] end -----------------------------------------------------------------

-- [WS4] begin (migrations/hist/ 에도) ---------------------------------------
-- [WS4] end -----------------------------------------------------------------

-- [WS5] begin (migrations/hist/0003_concentration.sql 와 같게) -----------------
CREATE TABLE IF NOT EXISTS concentration (
  org_cd TEXT NOT NULL, bizno TEXT NOT NULL, kind TEXT NOT NULL,
  org TEXT DEFAULT '', nm TEXT DEFAULT '',
  wins INTEGER DEFAULT 0, sole INTEGER DEFAULT 0, known INTEGER DEFAULT 0, org_awards INTEGER DEFAULT 0,
  hi INTEGER DEFAULT 0, rated INTEGER DEFAULT 0, amt INTEGER DEFAULT 0,
  years TEXT DEFAULT '', streak INTEGER DEFAULT 0, first_dt TEXT DEFAULT '', last_dt TEXT DEFAULT '',
  score INTEGER DEFAULT 0, run TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (org_cd, bizno, kind)) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS idx_conc_rank ON concentration(run, score DESC, wins DESC);
CREATE INDEX IF NOT EXISTS idx_conc_kind ON concentration(run, kind, score DESC, wins DESC);
CREATE INDEX IF NOT EXISTS idx_conc_biz ON concentration(bizno);
-- [WS5] end -----------------------------------------------------------------

-- [WS6] begin (migrations/hist/0004_org_profile.sql 와 같게) -------------------
CREATE TABLE IF NOT EXISTS org_profile (
  org_cd TEXT NOT NULL, kind TEXT NOT NULL, org TEXT DEFAULT '',
  awards INTEGER DEFAULT 0, nobids INTEGER DEFAULT 0, amt INTEGER DEFAULT 0, sole INTEGER DEFAULT 0, known INTEGER DEFAULT 0,
  sole_pct REAL, avg_prtcpt REAL, firms INTEGER DEFAULT 0, top_pct REAL, top_nm TEXT DEFAULT '',
  years TEXT DEFAULT '', kinds TEXT DEFAULT '', tops TEXT DEFAULT '', last_dt TEXT DEFAULT '', updated TEXT DEFAULT '',
  PRIMARY KEY (org_cd, kind)) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS idx_orgp_awards ON org_profile(kind, awards DESC);
CREATE INDEX IF NOT EXISTS idx_orgp_prtcpt ON org_profile(kind, avg_prtcpt);
CREATE INDEX IF NOT EXISTS idx_orgp_sole ON org_profile(kind, sole_pct DESC);
-- [WS6] end -----------------------------------------------------------------
