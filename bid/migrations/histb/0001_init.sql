-- [WS0] HISTB 첫 스키마 (schema-hist-bidders.sql 의 WS0 구역과 같다)
-- [WS0] begin ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS bidders (
  no TEXT NOT NULL, ord TEXT NOT NULL, rbid TEXT NOT NULL, rank INTEGER NOT NULL,
  bizno TEXT NOT NULL, nm TEXT NOT NULL, amt INTEGER, rate REAL,
  PRIMARY KEY (no, ord, rbid, rank)) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS idx_bidders_biz ON bidders(bizno);
CREATE TABLE IF NOT EXISTS bidder_coverage (no TEXT NOT NULL, ord TEXT NOT NULL, at TEXT NOT NULL, PRIMARY KEY (no, ord)) WITHOUT ROWID;
-- [WS0] end -----------------------------------------------------------------
