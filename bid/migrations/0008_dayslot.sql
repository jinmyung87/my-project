-- [낮 발송] 0008: 하루 3번 받기 (아침 7시 + 낮 12시·오후 4시). 열만 더한다. 한 번만 적용된다 (wrangler d1 migrations apply). schema.sql 에도 같은 내용이 있다.
--   subs.freq      받는 횟수: 1 = 아침 7시만 (기본값. 이미 있는 구독은 모두 1 로 남는다), 3 = 아침 7시 + 낮 12시·오후 4시
--   subs.day_sent  마지막 낮 메일 시각(ISO). last_sent(마지막 아침 메일)와 따로 적는다:
--                  새 공고·정정·취소는 둘 중 나중 시각 뒤의 것만 보내고, 아침에만 하는 일(마감 임박, 서류함 일정)은 last_sent 만 본다
ALTER TABLE subs ADD COLUMN freq INTEGER DEFAULT 1;
ALTER TABLE subs ADD COLUMN day_sent TEXT;
