-- [바로 알림] 0012: 휴대폰·PC 바로 알림(웹 푸시)을 켠 기기. 표 하나와 열 하나를 더한다. schema.sql 에도 같은 내용이 있다.
-- 배포 전에 먼저 적용한다: 새 코드의 관리 페이지·수신 중단·정리 질의가 이 표를 읽는다. 적용 전에는 기능이 숨겨지고 발송도 하지 않는다.
--   push_subs        구독(관리 주소)마다 5대까지(코드에서 제한). 브라우저 하나는 한 구독에만 이어진다 (endpoint_hash 유일)
--     endpoint       브라우저가 준 푸시 서비스 주소 (구글·모질라·애플·MS 호스트만 받는다. src/webpush.js)
--     p256dh, auth   그 브라우저만 풀 수 있게 알림을 잠그는 공개키와 인증값 (base64url)
--     last_ok        마지막으로 푸시 서비스가 받아 준 시각(ISO)
--     fails          이어진 실패 점수. 잠깐의 오류 1점, 거절 5점, 성공하면 0. 25점이 되면 더 보내지 않는다 (404·410 은 바로 지운다)
--   subs.push_mark   마지막으로 바로 알림을 마친 시각(ISO). 이 뒤의 소식만 보낸다. 메일의 시각(last_sent·day_sent)과 서로 건드리지 않는다
CREATE TABLE IF NOT EXISTS push_subs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sub_id TEXT NOT NULL,
  endpoint_hash TEXT NOT NULL UNIQUE,     -- endpoint 의 SHA-256
  endpoint TEXT NOT NULL,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  created_at TEXT NOT NULL,
  last_ok TEXT,
  fails INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_push_sub ON push_subs(sub_id);
ALTER TABLE subs ADD COLUMN push_mark TEXT;
