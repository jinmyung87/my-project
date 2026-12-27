-- [투찰 장부 · 기초금액] 0013: 유찰 뒤의 재입찰·재공고 결과와, 분류마다 따로 등록되는 기초금액을 가려내는 열 세 개와 부분 색인 하나. schema.sql 에도 같은 내용이 있다.
-- 배포 전에 먼저 적용한다: 새 코드의 메일·수집 질의가 이 열을 읽는다. 예전 행의 NULL 은 '모름'으로 다룬다 (다시 알리지 않음, 같은 분류로 봄).
-- ledger.res_open · saved_bids.res_open
--   유찰·취소로 알린 개찰의 표시 "open:<차수>:<재입찰 번호의 합>". 이보다 뒤의 결과가 나오면 한 번 더 알린다. 낙찰로 알렸으면 ''
-- bids.bss_cls
--   적어 둔 기초금액이 어느 분류(bidClsfcNo)의 것인지. "*" = 여러 분류가 같은 금액이거나, 분류마다 금액이 달라 비운 공고
ALTER TABLE ledger ADD COLUMN res_open TEXT;
ALTER TABLE saved_bids ADD COLUMN res_open TEXT;
ALTER TABLE bids ADD COLUMN bss_cls TEXT;
CREATE INDEX IF NOT EXISTS idx_ledger_open ON ledger(openg_dt) WHERE res_open <> '';
