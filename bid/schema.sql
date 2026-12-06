-- 입찰공고 (공고번호+차수 단위)
CREATE TABLE IF NOT EXISTS bids (
  id TEXT PRIMARY KEY,            -- bidNtceNo-bidNtceOrd
  no TEXT NOT NULL,
  ord TEXT NOT NULL,
  kind TEXT NOT NULL,             -- 물품 | 용역 | 공사
  name TEXT NOT NULL,
  org TEXT,                       -- 공고기관
  dminstt TEXT,                   -- 수요기관
  ntce_kind TEXT,                 -- 등록공고/변경공고/취소공고/재공고
  contract_method TEXT,           -- 계약체결방법 (일반경쟁, 제한경쟁…)
  award_method TEXT,              -- 낙찰방법
  presmpt INTEGER,                -- 추정가격
  budget INTEGER,                 -- 배정예산
  lwlt_rate REAL,                 -- 낙찰하한율
  category TEXT,                  -- 공공조달분류명
  ntce_dt TEXT,                   -- 공고일시
  clse_dt TEXT,                   -- 입찰마감일시
  openg_dt TEXT,                  -- 개찰일시
  url TEXT,
  regions TEXT DEFAULT '',        -- 참가가능지역 (쉼표 구분)
  licenses TEXT DEFAULT '',       -- 면허(업종) 제한
  raw TEXT,                       -- 원본 JSON (상세 페이지용)
  first_seen TEXT NOT NULL,       -- 처음 수집된 시각(KST). 새 공고 판단 기준
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_bids_first ON bids(first_seen);
CREATE INDEX IF NOT EXISTS idx_bids_ntce ON bids(ntce_dt);
CREATE INDEX IF NOT EXISTS idx_bids_clse ON bids(clse_dt);
CREATE INDEX IF NOT EXISTS idx_bids_no ON bids(no);

-- 알림 구독 (유료)
CREATE TABLE IF NOT EXISTS subs (
  id TEXT PRIMARY KEY,            -- 관리 토큰 (추측 불가 랜덤)
  email TEXT NOT NULL,
  keywords TEXT NOT NULL,         -- 쉼표 구분, 하나라도 포함되면 매칭
  excludes TEXT DEFAULT '',       -- 제외 키워드
  kinds TEXT DEFAULT '물품,용역,공사',
  region TEXT DEFAULT '',         -- 우리 회사 소재지 (시/도). 지역제한 공고 중 참가 불가 지역 제외
  min_amt INTEGER DEFAULT 0,
  max_amt INTEGER DEFAULT 0,      -- 0 = 제한 없음
  confirmed INTEGER DEFAULT 0,    -- 이메일 확인 여부 (확인해야 체험·발송 시작)
  paid_until TEXT,                -- 이용 만료일시(ISO). 무료체험도 여기에 기록
  trial_used INTEGER DEFAULT 0,
  last_sent TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  sub_id TEXT NOT NULL,
  phone TEXT NOT NULL,
  price INTEGER NOT NULL,
  days INTEGER NOT NULL,
  status TEXT NOT NULL,           -- pending | paid | refunded | canceled
  mul_no TEXT,
  created_at TEXT NOT NULL,
  paid_at TEXT
);

CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT);

-- 발송 기록 (테스트 모드에서는 실제 발송 대신 여기에만 남김)
CREATE TABLE IF NOT EXISTS outbox (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  to_email TEXT, subject TEXT, html TEXT, status TEXT, created_at TEXT
);
