-- [기초금액] 0010: 나라장터에 등록된 기초금액·예비가격 범위·공사 A값. 열만 더한다 (인덱스 없음). schema.sql 에도 같은 내용이 있다.
-- 배포 전에 먼저 적용한다: 새 코드의 목록·메일 질의가 이 열을 읽는다. 값은 매시 25분 크론(src/hourly2.js)이 채우고, 비어 있으면 화면은 예전 모양 그대로다.
-- bids
--   bssamt       기초금액(원). 소수로 오면 원 단위로 올린 값: 낮춰 적으면 하한가가 실제보다 낮게 나오기 때문이다
--   bss_open_dt  기초금액 공개일시 (나라장터 값, KST "YYYY-MM-DD HH:MM:SS")
--   rng_lo       예비가격 범위의 낮은 쪽 (기초금액 대비 %, 예: -3). 형식을 알 수 없거나 말이 안 되는 값이면 NULL
--   rng_hi       예비가격 범위의 높은 쪽 (예: 3)
--   a_amt        A값(원). 품질관리비는 'A값 대상'으로 표시된 때만 더한다. 금액을 다 읽지 못했으면 NULL
--   a_yn         입찰가격산식 A 적용 여부 (Y | N). Y 일 때만 계산에 쓴다
--   bss_at       우리가 기초금액 행을 처음 본 시각(ISO). bss_at 은 있는데 bssamt 가 NULL 이면 분류(bidClsfcNo)마다 금액이 달라 하나로 적지 않은 공고다
-- saved_bids
--   bss_for      서류함 알림에서 마지막으로 알린 기초금액(원, 문자열). 지금 값과 다르면 한 번 알린다 ('' = 아직 알린 적 없음)
ALTER TABLE bids ADD COLUMN bssamt INTEGER;
ALTER TABLE bids ADD COLUMN bss_open_dt TEXT;
ALTER TABLE bids ADD COLUMN rng_lo REAL;
ALTER TABLE bids ADD COLUMN rng_hi REAL;
ALTER TABLE bids ADD COLUMN a_amt INTEGER;
ALTER TABLE bids ADD COLUMN a_yn TEXT;
ALTER TABLE bids ADD COLUMN bss_at TEXT;
ALTER TABLE saved_bids ADD COLUMN bss_for TEXT NOT NULL DEFAULT '';
