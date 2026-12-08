-- [WS1] 과거 자료 DB. schema-hist.sql 의 [WS1] 구역과 같아야 한다. 적용: npm run db:remote
-- 보관 기간(5년) 정리가 표 전체를 읽지 않게 하는 색인
CREATE INDEX IF NOT EXISTS idx_notices_dt ON notices(ntce_dt);
CREATE INDEX IF NOT EXISTS idx_contracts_cncls ON contracts(cncls_dt);
