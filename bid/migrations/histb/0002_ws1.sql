-- [WS1] 투찰업체 DB. schema-hist-bidders.sql 의 [WS1] 구역과 같아야 한다. 적용: npm run db:remote
-- 보관 기간(3년) 정리와 수집 범위 계산이 표 전체를 읽지 않게 하는 색인
CREATE INDEX IF NOT EXISTS idx_bidder_cov_at ON bidder_coverage(at);
