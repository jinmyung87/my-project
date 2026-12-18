-- [출시] 0007: 출시 기능 묶음의 DB 변경. 한 번만 적용된다 (wrangler d1 migrations apply). schema.sql 에도 같은 내용이 있다.

-- [출시 2] 낼 수 있는 공고만 받기: 구독의 상세 조건
--   methods      받을 낙찰방법 묶음 (쉼표: quote,sidam,qual,nego,low,etc). 빈 값 = 전체
--   lic          보유 면허 이름 (쉼표, 최대 20개). 참가자격 판별에 쓴다
--   sigungu      회사 소재지 시·군·구 (region 이 시·도)
--   lic_complete 1 = 보유 면허를 전부 적었다 (이때만 면허가 없는 공고를 '참가 어려움'으로 본다)
ALTER TABLE subs ADD COLUMN methods TEXT DEFAULT '';
ALTER TABLE subs ADD COLUMN lic TEXT DEFAULT '';
ALTER TABLE subs ADD COLUMN sigungu TEXT DEFAULT '';
ALTER TABLE subs ADD COLUMN lic_complete INTEGER DEFAULT 0;

-- [출시 5] 관심공고 서류함과 달력 구독
--   saved_bids: 구독(관리 주소)마다 담아 둔 공고. 공고번호(no) 기준이라 정정으로 차수가 바뀌어도 유지된다. 구독당 200건(코드에서 제한)
--     status  review(검토 중) | join(참가 예정) | done(투찰 완료) | drop(포기)
--     memo    200자 이내
--     remind  다시 알림을 보낸 표시(비트): 1 = 마감 3일 전, 2 = 마감 1일 전, 4 = 참가자격 등록마감 전날
--   subs.cal_token: 달력 구독 주소(/cal/<값>.ics)에만 쓰는 난수. 관리 주소를 달력 앱에 넘기지 않기 위해 따로 둔다
CREATE TABLE IF NOT EXISTS saved_bids (
  sub_id TEXT NOT NULL,
  bid_no TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'review',
  memo TEXT NOT NULL DEFAULT '',
  remind INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  PRIMARY KEY (sub_id, bid_no)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS idx_saved_bid ON saved_bids(bid_no);
ALTER TABLE subs ADD COLUMN cal_token TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_subs_cal ON subs(cal_token) WHERE cal_token IS NOT NULL;

-- [출시 7] 준비서류·확인사항 체크 표시
--   saved_bids.checks: 체크한 항목 키의 JSON 배열 (예: ["a_rfp","q_pq"]). 키는 src/features/checklist.js 의 고정 목록만 받는다
ALTER TABLE saved_bids ADD COLUMN checks TEXT NOT NULL DEFAULT '[]';

-- [출시 5] 다시 알림 표시가 어느 일정을 두고 찍힌 것인지 ("투찰 마감|참가자격 등록마감". src/features/schedule.js remindKey)
--   최신 차수의 일정과 다르면(정정으로 마감이 바뀜) remind 를 0 으로 보고 새 마감 기준으로 다시 알린다. 빈 값 = 적어 둔 것이 없음
ALTER TABLE saved_bids ADD COLUMN remind_for TEXT NOT NULL DEFAULT '';
