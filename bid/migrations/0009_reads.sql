-- [읽기 비용] 0009: 읽는 행을 줄이는 인덱스 둘. 인덱스만 더한다 (열·자료는 그대로). schema.sql 에도 같은 내용이 있다.
--   idx_bids_reord    두 번째 차수부터만 담는 부분 인덱스. '최신 차수인가' 확인(util.js latestOf)이 공고 한 건마다 2행 대신 1행을 읽는다.
--                     전체 공고의 일부(정정·재공고)만 담으므로 쓰기는 거의 늘지 않는다
--   idx_bids_dminstt  공고 상세의 '같은 기관의 다른 공고'. 지금은 이것 하나 때문에 마감된 공고를 열 때마다 진행 중 공고 전체를 읽는다
-- 적용할 때 쓰는 행: idx_bids_dminstt 가 공고 수만큼, idx_bids_reord 가 정정 공고 수만큼 (하루 쓰기 한도 10만 행에 들어간다).
-- 적용 전에도 코드는 그대로 돈다 (느릴 뿐이다)
CREATE INDEX IF NOT EXISTS idx_bids_reord ON bids(no, ord) WHERE ord > '000';
CREATE INDEX IF NOT EXISTS idx_bids_dminstt ON bids(dminstt);
