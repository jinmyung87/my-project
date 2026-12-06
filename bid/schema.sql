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

-- 무료 체험 사용 기록. 이메일 원문이 아니라 비밀값을 섞은 해시만 보관한다 (수신 중단 후에도 중복 체험 방지)
CREATE TABLE IF NOT EXISTS trials (email_hash TEXT PRIMARY KEY, used_at TEXT NOT NULL);

CREATE INDEX IF NOT EXISTS idx_subs_email ON subs(email);
CREATE INDEX IF NOT EXISTS idx_outbox_to ON outbox(to_email, created_at);
CREATE INDEX IF NOT EXISTS idx_orders_sub ON orders(sub_id);
CREATE INDEX IF NOT EXISTS idx_bids_category ON bids(category);

-- 운영 감시: 오류 기록, 검색어 집계, 일일 성과 스냅샷 (매일 자동 점검이 읽는다)
CREATE TABLE IF NOT EXISTS logs (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, level TEXT NOT NULL, area TEXT NOT NULL, msg TEXT);
CREATE INDEX IF NOT EXISTS idx_logs_at ON logs(at);
CREATE TABLE IF NOT EXISTS searches (day TEXT NOT NULL, q TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 0, hits INTEGER, PRIMARY KEY (day, q));
CREATE TABLE IF NOT EXISTS daily (day TEXT PRIMARY KEY, json TEXT NOT NULL, created_at TEXT NOT NULL);
