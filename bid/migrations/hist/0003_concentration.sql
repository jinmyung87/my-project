-- 기관-업체 수주 집중도 (PC 에이전트 compute_stats 가 계산해 쓴다). schema-hist.sql 의 [WS5] 구역과 같아야 한다. 적용: npm run db:remote
-- run = 계산한 날(YYYY-MM-DD). 화면은 가장 최근 run 만 읽고, 하루 정리가 예전 run 을 지운다.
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
