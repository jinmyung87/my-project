-- [WS4] 기능·페이지
-- 조달청 사용자정보로 회사 정보를 채울 때 얻은 부정당업자 제재 기간 (참가자격 판별의 '바로 막힘'에 쓴다). 대표자 이름은 받지 않는다
CREATE TABLE IF NOT EXISTS profile_extra (user_id INTEGER PRIMARY KEY, sanction_to TEXT DEFAULT '', sanction_note TEXT DEFAULT '', autofill_at TEXT);
