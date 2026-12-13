-- [WS6] 발주기관 분석 (PC 에이전트 compute_stats 가 바뀐 줄만 쓴다. awards=0 줄은 매일 정리에서 지운다)
CREATE TABLE IF NOT EXISTS org_profile (
  org_cd TEXT NOT NULL, kind TEXT NOT NULL, org TEXT DEFAULT '',
  awards INTEGER DEFAULT 0, nobids INTEGER DEFAULT 0, amt INTEGER DEFAULT 0, sole INTEGER DEFAULT 0, known INTEGER DEFAULT 0,
  sole_pct REAL, avg_prtcpt REAL, firms INTEGER DEFAULT 0, top_pct REAL, top_nm TEXT DEFAULT '',
  years TEXT DEFAULT '', kinds TEXT DEFAULT '', tops TEXT DEFAULT '', last_dt TEXT DEFAULT '', updated TEXT DEFAULT '',
  PRIMARY KEY (org_cd, kind)) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS idx_orgp_awards ON org_profile(kind, awards DESC);
CREATE INDEX IF NOT EXISTS idx_orgp_prtcpt ON org_profile(kind, avg_prtcpt);
CREATE INDEX IF NOT EXISTS idx_orgp_sole ON org_profile(kind, sole_pct DESC);
