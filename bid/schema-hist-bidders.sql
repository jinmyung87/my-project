-- 투찰업체 DB (binding HISTB, bid-hist-bidders): 가장 커지는 표만 따로 둔다 (수집 한도가 늘면 함께 커진다).
-- 새 DB 는 이 파일로 만든다 (npm run db:local). 운영 DB 에는 migrations/histb/*.sql 만 적용한다.

-- [WS0] begin ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS bidders (
  no TEXT NOT NULL, ord TEXT NOT NULL, rbid TEXT NOT NULL, rank INTEGER NOT NULL,
  bizno TEXT NOT NULL, nm TEXT NOT NULL, amt INTEGER, rate REAL,
  PRIMARY KEY (no, ord, rbid, rank)) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS idx_bidders_biz ON bidders(bizno);
CREATE TABLE IF NOT EXISTS bidder_coverage (no TEXT NOT NULL, ord TEXT NOT NULL, at TEXT NOT NULL, PRIMARY KEY (no, ord)) WITHOUT ROWID;
-- [WS0] end -----------------------------------------------------------------

-- [WS1] begin (migrations/histb/ 에도) --------------------------------------
CREATE INDEX IF NOT EXISTS idx_bidder_cov_at ON bidder_coverage(at);
-- [WS1] end -----------------------------------------------------------------
