-- [투찰 장부] 0011: 구독(관리 주소)마다 내가 투찰한 공고와 개찰 결과를 적는 장부. 표 하나와 열 하나를 더한다. schema.sql 에도 같은 내용이 있다.
-- 배포 전에 먼저 적용한다: 새 코드의 서류함·메일·정리 질의가 이 표와 열을 읽는다.
-- 공고 이름·기관·개찰일시와 계산에 쓴 값(기초금액·범위·하한율·A값)은 적을 때의 값을 그대로 옮겨 둔다: 보관 기간이 지나 공고 행이 지워져도 장부는 남는다.
-- 구독당 500건(코드에서 제한). 업체 이름과 사람 이름은 저장하지 않는다.
CREATE TABLE IF NOT EXISTS ledger (
  sub_id TEXT NOT NULL,
  bid_no TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  org TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL DEFAULT '',
  openg_dt TEXT NOT NULL DEFAULT '',      -- 개찰일시 (KST "YYYY-MM-DD HH:MM:SS")
  base INTEGER,                           -- 기초금액(원)
  rng_lo REAL,                            -- 예비가격 범위 (기초금액 대비 %, 예: -3 / 3)
  rng_hi REAL,
  rate REAL,                              -- 낙찰하한율(%)
  a_yn TEXT,                              -- 공고의 A값 적용 여부 (Y | N, 모르면 NULL)
  a_amt INTEGER,                          -- A값(원). NULL = 적지 않음 (a_yn 이 Y 인데 NULL 이면 계산하지 않는다)
  my_s REAL,                              -- 내 사정률(%, 소수 넷째 자리까지)
  my_amt INTEGER,                         -- 내 투찰금액(원)
  result TEXT NOT NULL DEFAULT '',        -- '' (아직) | win(낙찰) | lose(패찰) | under(하한 미달) | fail(유찰) | cancel(취소)
  plan_price INTEGER,                     -- 예정가격(원). 쓰는 사람이 적는다 (나라장터 낙찰 자료에는 없다)
  win_amt INTEGER,                        -- 낙찰금액(원)
  win_rate REAL,                          -- 나라장터에 적힌 낙찰률(%). 낙찰금액을 나라장터 자료로 채웠을 때만
  bidders INTEGER,                        -- 참가 업체 수
  result_src TEXT NOT NULL DEFAULT '',    -- '' | me(직접 적음) | g2b(낙찰금액·참가 업체 수를 나라장터 개찰 결과로 채움)
  notified TEXT NOT NULL DEFAULT '',      -- 개찰 결과를 메일로 알린 시각(ISO). '' = 아직
  memo TEXT NOT NULL DEFAULT '',          -- 200자 이내
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (sub_id, bid_no)
) WITHOUT ROWID;
-- 개찰 결과를 아직 알리지 않은 줄만 담는 부분 색인: 메일 발송 때 장부 전체를 읽지 않는다
CREATE INDEX IF NOT EXISTS idx_ledger_wait ON ledger(openg_dt) WHERE notified = '';
-- 서류함 공고의 개찰 결과를 메일로 알린 시각(ISO). '' = 아직
ALTER TABLE saved_bids ADD COLUMN res_at TEXT NOT NULL DEFAULT '';
