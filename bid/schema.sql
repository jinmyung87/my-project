-- 운영 DB (binding DB, bid-alert) 전체 스키마. 새 DB 는 이 파일 하나로 만든다 (npm run db:local).
-- 이미 운영 중인 DB 에는 이 파일을 다시 돌리지 않는다: migrations/*.sql 만 적용한다 (npm run db:remote 가 막는다).
-- 구역마다 주인 워크스트림이 있다. 자기 구역만 고치고, 같은 내용을 자기 migrations 파일(0003_ws1 / 0004_ws2 / 0006_ws4)에도 넣는다.

-- [WS0] begin ---------------------------------------------------------------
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
  updated_at TEXT NOT NULL,
  -- [WS0] 확장 (migrations/0002_platform.sql)
  src TEXT NOT NULL DEFAULT 'g2b',       -- g2b | lh | d2b | kogas | kwater | self | bizinfo
  attach TEXT,                        -- JSON [{n,u,k:"spec|std"}]; u 는 첨부 주소 허용 목록을 통과한 것만
  re_ntce INTEGER DEFAULT 0,
  bef_no TEXT DEFAULT '',
  bf_spec_no TEXT DEFAULT '',
  plan_no TEXT DEFAULT '',
  org_cd TEXT DEFAULT '',
  qual TEXT,                          -- JSON {ind,prtcpt,prdct,mnfct,dsgnt,arslt,pq,tp,rgnBasis,jvRgn:[..],jvRt,jvCorpRgn,qlfctDt}
  lic_hash TEXT DEFAULT '',             -- 면허·지역 API 행의 해시. 바뀔 때만 자식 행을 다시 쓴다
  -- [기초금액] (migrations/0010_basis.sql). 매시 25분 크론(src/hourly2.js)이 채운다. 비어 있을 수 있다
  bssamt INTEGER,                       -- 나라장터에 등록된 기초금액(원). 소수는 올림 (하한가가 실제보다 낮게 나오지 않게)
  bss_open_dt TEXT,                     -- 기초금액 공개일시 (KST)
  rng_lo REAL,                          -- 예비가격 범위 낮은 쪽 (기초금액 대비 %, 예: -3). 알 수 없으면 NULL
  rng_hi REAL,                          -- 예비가격 범위 높은 쪽 (예: 3)
  a_amt INTEGER,                        -- 공사 A값(원). 다 읽지 못했으면 NULL
  a_yn TEXT,                            -- 입찰가격산식 A 적용 여부 Y | N. Y 일 때만 계산에 쓴다
  bss_at TEXT,                          -- 우리가 처음 본 시각(ISO). 있는데 bssamt 가 NULL 이면 분류마다 금액이 다른 공고
  bss_cls TEXT                          -- 적어 둔 기초금액의 분류(bidClsfcNo). "*" = 여러 분류 (migrations/0013_rounds.sql). 예전 행은 NULL
);
CREATE INDEX IF NOT EXISTS idx_bids_first ON bids(first_seen);
CREATE INDEX IF NOT EXISTS idx_bids_ntce ON bids(ntce_dt);
CREATE INDEX IF NOT EXISTS idx_bids_clse ON bids(clse_dt);
CREATE INDEX IF NOT EXISTS idx_bids_no ON bids(no);

-- 알림 구독 (유료)
CREATE TABLE IF NOT EXISTS subs (
  id TEXT PRIMARY KEY,            -- 관리 토큰 (추측 불가 랜덤)
  email TEXT NOT NULL,
  keywords TEXT NOT NULL,         -- 쉼표 구분, 하나라도 맞으면 매칭 (한 항목 안의 띄어쓰기는 모두 포함)
  excludes TEXT DEFAULT '',       -- 제외 키워드
  kinds TEXT DEFAULT '물품,용역,공사',
  region TEXT DEFAULT '',         -- 우리 회사 소재지 (시/도). 지역제한 공고 중 참가 불가 지역 제외
  min_amt INTEGER DEFAULT 0,
  max_amt INTEGER DEFAULT 0,      -- 0 = 제한 없음
  confirmed INTEGER DEFAULT 0,    -- 이메일 확인 여부 (확인해야 체험·발송 시작)
  paid_until TEXT,                -- 이용 만료일시(ISO). 무료체험도 여기에 기록
  trial_used INTEGER DEFAULT 0,
  last_sent TEXT,
  sent_bids INTEGER DEFAULT 0,    -- 지금까지 아침 메일로 보낸 새 공고 수 (누적)
  nudged INTEGER DEFAULT 0,       -- '아직 맞는 공고가 없었습니다' 안내를 보냈는지 (구독당 1회)
  reminded INTEGER DEFAULT 0,     -- 확인 전 신청에 '아직 이메일 확인 전입니다' 재안내를 보냈는지 (주소당 1회)
  paused_until TEXT,              -- 이 시각(ISO)까지 아침 메일을 쉼. 이용 기간(paid_until)은 그대로 지나감
  src TEXT DEFAULT '',            -- 유입 경로: 신청한 날 첫 방문의 출처(utm_source 또는 Referer 호스트). 모르면 unknown
  med TEXT DEFAULT '',            -- organic | referral | ai | email | link | none | (utm_medium)
  camp TEXT DEFAULT '',           -- utm_campaign
  land TEXT DEFAULT '',           -- 처음 도착한 페이지 종류
  heard TEXT DEFAULT '',          -- 확인 화면의 선택 문항 "어디서 알게 되셨나요" 응답 코드
  confirmed_at TEXT,              -- 이메일 확인 시각(ISO)
  closing_upto TEXT,              -- 지난번 메일에서 마감 임박 재알림으로 다룬 범위의 끝(KST 문자열). 같은 공고를 두 번 재알림하지 않는 데 쓴다
  created_at TEXT NOT NULL,
  -- [WS0] 확장
  user_id INTEGER,                -- 로그인 계정과 연결된 경우 users.id
  sections TEXT DEFAULT 'bids,prespec,plan,rebid,expiry',
  elig INTEGER DEFAULT 0,         -- 1 이면 참가자격이 맞지 않는 공고를 뺀다
  -- [출시 2] 상세 조건 (migrations/0007_launch.sql)
  methods TEXT DEFAULT '',        -- 받을 낙찰방법 묶음 (쉼표: quote,sidam,qual,nego,low,etc). 빈 값 = 전체
  lic TEXT DEFAULT '',            -- 보유 면허 이름 (쉼표, 최대 20개)
  sigungu TEXT DEFAULT '',        -- 회사 소재지 시·군·구 (region 이 시·도)
  lic_complete INTEGER DEFAULT 0, -- 1 = 보유 면허를 전부 적었다
  -- [출시 5] 달력 구독 주소(/cal/<값>.ics)에만 쓰는 난수. 관리 주소를 달력 앱에 넘기지 않기 위해 따로 둔다
  cal_token TEXT,
  -- [낮 발송] (migrations/0008_dayslot.sql)
  freq INTEGER DEFAULT 1,         -- 받는 횟수: 1 = 아침 7시만, 3 = 아침 7시 + 낮 12시·오후 4시(새 공고·정정·취소가 있을 때만)
  day_sent TEXT,                  -- 마지막 낮 메일 시각(ISO). last_sent(마지막 아침 메일)와 따로 적는다
  -- [바로 알림] (migrations/0012_push.sql)
  push_mark TEXT                  -- 마지막으로 휴대폰·PC 바로 알림을 마친 시각(ISO). 이 뒤의 소식만 보낸다. 메일의 시각과 서로 건드리지 않는다
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_subs_cal ON subs(cal_token) WHERE cal_token IS NOT NULL;

-- [출시 5] 관심공고 서류함 (migrations/0007_launch.sql). 구독(관리 주소)마다 담아 둔 공고.
-- 공고번호(no) 기준이라 정정으로 차수가 바뀌어도 유지된다. 구독당 200건(코드에서 제한)
CREATE TABLE IF NOT EXISTS saved_bids (
  sub_id TEXT NOT NULL,
  bid_no TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'review',  -- review(검토 중) | join(참가 예정) | done(투찰 완료) | drop(포기)
  memo TEXT NOT NULL DEFAULT '',          -- 200자 이내
  remind INTEGER NOT NULL DEFAULT 0,      -- 다시 알림을 보낸 표시(비트): 1 = 마감 3일 전, 2 = 마감 1일 전, 4 = 참가자격 등록마감 전날
  created_at TEXT NOT NULL,
  checks TEXT NOT NULL DEFAULT '[]',      -- [출시 7] 체크한 준비서류·확인사항 항목 키(JSON 배열). 키는 src/features/checklist.js 의 고정 목록
  remind_for TEXT NOT NULL DEFAULT '',    -- remind 비트를 찍은 일정("투찰 마감|등록마감"). 최신 차수의 일정과 다르면 remind 를 0 으로 본다
  bss_for TEXT NOT NULL DEFAULT '',       -- [기초금액] 서류함 알림에서 마지막으로 알린 기초금액. 지금 값과 다르면 한 번 알린다 (migrations/0010_basis.sql)
  res_at TEXT NOT NULL DEFAULT '',        -- [투찰 장부] 개찰 결과를 메일로 알린 시각(ISO). '' = 아직 (migrations/0011_ledger.sql)
  res_open TEXT,                          -- 유찰·취소로 알린 개찰 "open:<차수>:<재입찰>". 뒤의 결과가 나오면 한 번 더 알린다 (migrations/0013_rounds.sql)
  PRIMARY KEY (sub_id, bid_no)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS idx_saved_bid ON saved_bids(bid_no);

-- [투찰 장부] 내가 투찰한 공고와 개찰 결과 (migrations/0011_ledger.sql). 공고 행이 지워져도 남도록 이름·기관·개찰일시·계산 값을 옮겨 둔다. 구독당 500건(코드에서 제한)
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
  res_open TEXT,                          -- 유찰·취소로 알린 개찰 (saved_bids.res_open 과 같다. migrations/0013_rounds.sql)
  PRIMARY KEY (sub_id, bid_no)
) WITHOUT ROWID;
-- 개찰 결과를 아직 알리지 않은 줄만 담는 부분 색인: 메일 발송 때 장부 전체를 읽지 않는다
CREATE INDEX IF NOT EXISTS idx_ledger_wait ON ledger(openg_dt) WHERE notified = '';
CREATE INDEX IF NOT EXISTS idx_ledger_open ON ledger(openg_dt) WHERE res_open <> ''; -- 유찰·취소로 알렸고 뒤의 결과를 기다리는 줄

-- [바로 알림] 휴대폰·PC 바로 알림(웹 푸시)을 켠 기기 (migrations/0012_push.sql). 구독당 5대(코드에서 제한), 브라우저 하나는 한 구독에만 이어진다
CREATE TABLE IF NOT EXISTS push_subs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sub_id TEXT NOT NULL,
  endpoint_hash TEXT NOT NULL UNIQUE,     -- endpoint 의 SHA-256
  endpoint TEXT NOT NULL,                 -- 브라우저가 준 푸시 서비스 주소 (허용 호스트만. src/webpush.js)
  p256dh TEXT NOT NULL,                   -- 그 브라우저의 공개키 (base64url)
  auth TEXT NOT NULL,                     -- 그 브라우저의 인증값 (base64url)
  created_at TEXT NOT NULL,
  last_ok TEXT,                           -- 마지막으로 푸시 서비스가 받아 준 시각(ISO)
  fails INTEGER NOT NULL DEFAULT 0        -- 이어진 실패 점수 (잠깐의 오류 1, 거절 5, 성공하면 0). 25점이 되면 더 보내지 않는다
);
CREATE INDEX IF NOT EXISTS idx_push_sub ON push_subs(sub_id);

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

-- 요청 횟수 제한 (IP 원문이 아니라 비밀값을 섞은 해시만 저장, 만료된 행은 매일 정리)
CREATE TABLE IF NOT EXISTS rl (k TEXT PRIMARY KEY, n INTEGER NOT NULL, exp TEXT NOT NULL);

-- 방문·전환 집계 (개인정보 없음). vid 는 날짜+IP+브라우저 정보를 비밀값으로 해시한 값(하루마다 바뀜, IP 원문은 저장하지 않음). 서버 확정 이벤트는 vid NULL. 90일 뒤 삭제
-- name: site_visited | alerts_viewed | form_started | subscribe_submitted | subscribe_confirmed | pay_clicked | payment_completed | renewal_completed | payment_refunded | unsubscribed
CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, day TEXT NOT NULL, name TEXT NOT NULL, vid TEXT, src TEXT DEFAULT '', med TEXT DEFAULT '', camp TEXT DEFAULT '', land TEXT DEFAULT '', cohort TEXT DEFAULT '', prop TEXT DEFAULT '', val INTEGER DEFAULT 0);
CREATE UNIQUE INDEX IF NOT EXISTS idx_events_once ON events(day, name, vid) WHERE vid IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_events_day ON events(day, name);
CREATE INDEX IF NOT EXISTS idx_events_cohort ON events(cohort, name);
-- 검색엔진·AI 봇이 가져간 페이지 종류별 횟수 (하루 단위)
CREATE TABLE IF NOT EXISTS crawls (day TEXT NOT NULL, bot TEXT NOT NULL, land TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (day, bot, land));

-- 공고 자식 행 (면허 제한·참가 가능 지역)
CREATE TABLE IF NOT EXISTS bid_licenses (bid_id TEXT NOT NULL, grp TEXT NOT NULL, sno TEXT NOT NULL, name TEXT NOT NULL, permit TEXT DEFAULT '', PRIMARY KEY (bid_id, grp, sno)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS bid_regions  (bid_id TEXT NOT NULL, sno TEXT NOT NULL, raw TEXT NOT NULL, sido TEXT NOT NULL, sigungu TEXT DEFAULT '', PRIMARY KEY (bid_id, sno)) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS idx_bids_src ON bids(src, ntce_dt);
CREATE INDEX IF NOT EXISTS idx_bids_bef ON bids(bef_no) WHERE bef_no <> '';

-- 공고 사건: renotice (ref = bef_no) | nobid (detail = 유찰 사유) | rebid (detail = 재입찰 사유) | cancel
--          | change ([출시 3] 정정공고: ref = 직전 차수 id, detail = 전후 비교 JSON 1000자 이내. src/collect/diff.js. 표 구조는 그대로)
CREATE TABLE IF NOT EXISTS bid_events (bid_id TEXT NOT NULL, type TEXT NOT NULL, at TEXT NOT NULL, ref TEXT DEFAULT '', detail TEXT DEFAULT '', PRIMARY KEY (bid_id, type)) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS idx_bid_events_at ON bid_events(at);

-- 사전규격
CREATE TABLE IF NOT EXISTS prespecs (
  id TEXT PRIMARY KEY, kind TEXT NOT NULL, name TEXT NOT NULL, org TEXT DEFAULT '', dminstt TEXT DEFAULT '', org_cd TEXT DEFAULT '',
  budget INTEGER, rcpt_dt TEXT DEFAULT '', opnin_clse_dt TEXT DEFAULT '', sw INTEGER DEFAULT 0,
  files TEXT,                        -- JSON [{n,u}] (허용 목록 통과분만)
  bid_nos TEXT DEFAULT '', first_seen TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_prespecs_first ON prespecs(first_seen);

-- 발주계획
CREATE TABLE IF NOT EXISTS orderplans (
  id TEXT PRIMARY KEY,               -- orderPlanUntyNo || '-' || orderPlanSno
  kind TEXT NOT NULL, name TEXT NOT NULL, org TEXT DEFAULT '', org_cd TEXT DEFAULT '', dept TEXT DEFAULT '',
  order_ym TEXT DEFAULT '', amount INTEGER, method TEXT DEFAULT '', cntrct_mthd TEXT DEFAULT '', rgn TEXT DEFAULT '',
  posted INTEGER DEFAULT 0, bid_nos TEXT DEFAULT '', ntice_dt TEXT DEFAULT '',
  first_seen TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_orderplans_first ON orderplans(first_seen);
CREATE INDEX IF NOT EXISTS idx_orderplans_ym ON orderplans(order_ym);

-- 로그인 계정: 카카오와 구글을 함께 쓴다. (provider, provider_id) 가 한 사람.
-- 관리자 권한은 이 표가 아니라 비밀값 ADMIN_KAKAO_IDS / ADMIN_GOOGLE_SUBS 로 요청마다 다시 확인한다 (role 은 표시용)
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  provider TEXT NOT NULL,            -- kakao | google
  provider_id TEXT NOT NULL,         -- 카카오 회원번호 / 구글 sub
  nickname TEXT DEFAULT '', email TEXT DEFAULT '', email_ok INTEGER DEFAULT 0,   -- email_ok: 제공자가 확인한 이메일
  role TEXT NOT NULL DEFAULT 'user',
  ai_beta INTEGER DEFAULT 0, status TEXT DEFAULT 'active',
  created_at TEXT NOT NULL, last_login_at TEXT, reauth_at TEXT,   -- reauth_at: 마지막 재인증(키·설정 저장에 필요)
  UNIQUE (provider, provider_id));
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email) WHERE email <> '';
CREATE TABLE IF NOT EXISTS sessions (
  id_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL, csrf TEXT NOT NULL, created_at TEXT NOT NULL, expires_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS company_profiles (
  user_id INTEGER PRIMARY KEY,
  bizno TEXT DEFAULT '', corp_nm TEXT DEFAULT '', sido TEXT DEFAULT '', sigungu TEXT DEFAULT '',
  licenses TEXT DEFAULT '[]', lic_complete INTEGER DEFAULT 0,
  industries TEXT DEFAULT '[]', products TEXT DEFAULT '[]', certs TEXT DEFAULT '[]',
  records TEXT DEFAULT '[]',         -- [{id,title,org,amount,year,role,summary}] (사람 이름 없음)
  staff TEXT DEFAULT '[]',           -- [{id,role,grade,cert,years}] (이름 없음)
  intro TEXT DEFAULT '',             -- 4000자 이하
  consent_ai_at TEXT,                -- AI 초안 작성(해외 전송) 동의 시각
  updated_at TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS watches (
  user_id INTEGER NOT NULL, type TEXT NOT NULL, value TEXT NOT NULL, label TEXT DEFAULT '', created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, type, value)) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS idx_watches_val ON watches(type, value);

CREATE TABLE IF NOT EXISTS company_optout (bizno TEXT PRIMARY KEY, created_at TEXT NOT NULL, note TEXT DEFAULT '') WITHOUT ROWID;

CREATE INDEX IF NOT EXISTS idx_subs_user ON subs(user_id);

-- 관리 페이지에서 바꾸는 값 (src/platform.js SETTING_DEFAULTS)
--   ai_enabled, ai_engine api|cli|mock, ai_cli_auth api_key|subscription, ai_model claude-opus-5-5, ai_monthly_budget_usd, ai_step_budget_usd,
--   ai_user_monthly_limit, backfill_years, agency_sources, quota_<service>[_<op>], attach_hosts_extra, prompt_<step>
CREATE TABLE IF NOT EXISTS settings (k TEXT PRIMARY KEY, v TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS settings_secrets (
  name TEXT PRIMARY KEY, ct TEXT NOT NULL, iv TEXT NOT NULL, kv INTEGER NOT NULL DEFAULT 1,
  last4 TEXT NOT NULL, agent_readable INTEGER NOT NULL DEFAULT 0, updated_by INTEGER, updated_at TEXT NOT NULL);

-- PC 에이전트 작업 큐
CREATE TABLE IF NOT EXISTS jobs (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,                -- backfill_g2b | fetch_attachments | extract_text | ai_proposal | ai_summary | collect_agency | collect_bidders | compute_stats
  status TEXT NOT NULL DEFAULT 'queued',
  priority INTEGER NOT NULL DEFAULT 5,
  payload TEXT NOT NULL DEFAULT '{}', result TEXT, result_key TEXT,
  dedupe TEXT UNIQUE,
  attempts INTEGER NOT NULL DEFAULT 0, max_attempts INTEGER NOT NULL DEFAULT 3,
  claimed_by TEXT, claimed_at TEXT, heartbeat_at TEXT, progress TEXT,
  error TEXT, cost_usd REAL DEFAULT 0, created_by INTEGER,
  run_after TEXT NOT NULL, created_at TEXT NOT NULL, finished_at TEXT);
CREATE INDEX IF NOT EXISTS idx_jobs_q ON jobs(status, priority DESC, run_after);
CREATE INDEX IF NOT EXISTS idx_jobs_type ON jobs(type, status);

CREATE TABLE IF NOT EXISTS agents (id TEXT PRIMARY KEY, host TEXT, version TEXT, code_hash TEXT, caps TEXT, last_seen TEXT NOT NULL, last_ip TEXT);

CREATE TABLE IF NOT EXISTS api_usage (day TEXT NOT NULL, service TEXT NOT NULL, op TEXT NOT NULL DEFAULT '*', n INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, service, op)) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS attachments (
  bid_id TEXT NOT NULL, sno INTEGER NOT NULL, name TEXT NOT NULL, url TEXT NOT NULL, ext TEXT DEFAULT '',
  size INTEGER, sha256 TEXT, file_key TEXT, text_key TEXT, chars INTEGER,
  status TEXT NOT NULL DEFAULT 'new', -- new | fetched | extracted | failed | ocr_needed | encrypted | blocked
  error TEXT, updated_at TEXT NOT NULL, PRIMARY KEY (bid_id, sno)) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS proposals (
  id TEXT PRIMARY KEY,               -- 32자리 hex 임의값
  user_id INTEGER NOT NULL, bid_id TEXT NOT NULL,
  status TEXT NOT NULL, stage TEXT DEFAULT '',
  job_id TEXT, profile_snap TEXT NOT NULL, options TEXT DEFAULT '{}',
  preview TEXT, files TEXT DEFAULT '[]',
  uploads TEXT DEFAULT '[]',         -- [{key,name,ext,scan:'clean|pending|failed'}]
  cost_usd REAL DEFAULT 0, ack_at TEXT, error TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_proposals_user ON proposals(user_id, created_at);
-- [WS0] end -----------------------------------------------------------------

-- [WS1] begin (데이터·수집기. 바꾼 내용은 migrations/0003_ws1.sql 에도) ------
-- 보관 기간 정리용 색인 (src/collect/retention.js)
CREATE INDEX IF NOT EXISTS idx_bids_rawclse ON bids(clse_dt) WHERE raw IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_prespecs_rcpt ON prespecs(rcpt_dt);
-- [WS1] end -----------------------------------------------------------------

-- [WS2] begin (로그인·관리·에이전트 API·작업 큐. migrations/0004_ws2.sql) ---
-- 감사 기록: 비밀값·설정·프롬프트 변경, 에이전트 비밀값 가져가기, 사용자 권한 변경. 값 자체는 남기지 않는다
CREATE TABLE IF NOT EXISTS audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, user_id INTEGER, action TEXT NOT NULL,
  target TEXT DEFAULT '', ip TEXT DEFAULT '', country TEXT DEFAULT '');
CREATE INDEX IF NOT EXISTS idx_audit_at ON audit(at);
CREATE INDEX IF NOT EXISTS idx_audit_action ON audit(action, at);

-- AI 제안서 프롬프트: PC 에이전트가 agent/prompts/*.md 기본 파일을 올려 두고(prompt_defaults),
-- 관리자가 고친 내용은 settings.prompt_<이름> 에, 바뀐 이력은 prompt_history 에 남긴다
CREATE TABLE IF NOT EXISTS prompt_defaults (name TEXT PRIMARY KEY, body TEXT NOT NULL, sha TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS prompt_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, body TEXT, sha TEXT NOT NULL, action TEXT NOT NULL DEFAULT 'set',
  at TEXT NOT NULL, user_id INTEGER);
CREATE INDEX IF NOT EXISTS idx_prompt_history ON prompt_history(name, at);

-- 비밀값을 가져간 에이전트 IP (처음 보는 IP 면 운영자에게 메일)
CREATE TABLE IF NOT EXISTS agent_ips (ip TEXT PRIMARY KEY, first_seen TEXT NOT NULL, last_seen TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 0, country TEXT DEFAULT '') WITHOUT ROWID;
-- [WS2] end -----------------------------------------------------------------

-- [WS4] begin (기능·페이지. migrations/0006_ws4.sql) -------------------------
-- 조달청 사용자정보로 회사 정보를 채울 때 얻은 부정당업자 제재 기간 (참가자격 판별의 '바로 막힘'에 쓴다). 대표자 이름은 받지 않는다
CREATE TABLE IF NOT EXISTS profile_extra (user_id INTEGER PRIMARY KEY, sanction_to TEXT DEFAULT '', sanction_note TEXT DEFAULT '', autofill_at TEXT);
-- [WS4] end -----------------------------------------------------------------

-- [읽기 비용] begin (migrations/0009_reads.sql 와 같게) -------------------
-- 최신 차수 확인용(두 번째 차수부터만 담는다), 공고 상세의 '같은 기관의 다른 공고'용
CREATE INDEX IF NOT EXISTS idx_bids_reord ON bids(no, ord) WHERE ord > '000';
CREATE INDEX IF NOT EXISTS idx_bids_dminstt ON bids(dminstt);
-- [읽기 비용] end -------------------

-- [AI 공고 요약] begin (migrations/0014_summary.sql 와 같게) -------------------
-- 공고번호마다 요약 하나. 모든 구독자가 함께 본다. 차수(bids.id)가 곧 공고 내용의 판이다: 정정되면 새 차수가 생기므로 data_id 와 최신 차수가 다르면 '정정됨'이다
CREATE TABLE IF NOT EXISTS bid_summaries (
  bid_no TEXT PRIMARY KEY,
  bid_id TEXT NOT NULL,                   -- 마지막으로 요청한 차수
  status TEXT NOT NULL,                   -- queued | done | no_text(원문에서 글자를 읽지 못함) | failed
  job_id TEXT,                            -- 지금 이 요약을 만드는 작업 (첨부 받기 → 글 뽑기 → 요약으로 넘어갈 때마다 바뀐다)
  tries INTEGER NOT NULL DEFAULT 1,       -- 이 차수로 만들기 시작한 횟수
  error TEXT,                             -- 실패한 이유 (관리자용. 사용자 화면에는 정해진 문구만 보인다)
  requested_at TEXT NOT NULL,
  done_at TEXT,                           -- 마지막 상태가 정해진 시각 (queued 이면 비어 있다)
  -- 마지막으로 완성된 요약. 정정 뒤 다시 만드는 동안에도 남아 있다
  data TEXT, data_id TEXT, data_at TEXT,
  model TEXT, engine TEXT, files TEXT, truncated INTEGER NOT NULL DEFAULT 0, chars INTEGER NOT NULL DEFAULT 0,
  missed INTEGER NOT NULL DEFAULT 0       -- 1 = 내려받지 못한 첨부가 있는 채로 만든 요약. 같은 차수로도 다시 요청할 수 있다
);
CREATE INDEX IF NOT EXISTS idx_summaries_bid ON bid_summaries(bid_id);
CREATE INDEX IF NOT EXISTS idx_summaries_wait ON bid_summaries(requested_at) WHERE status = 'queued';
-- 누가 어느 공고의 요약을 요청했는지 (이용 횟수와 완료 알림). 구독이 지워지면 함께 지운다
CREATE TABLE IF NOT EXISTS summary_reqs (
  sub_id TEXT NOT NULL, bid_id TEXT NOT NULL, bid_no TEXT NOT NULL,
  at TEXT NOT NULL, ym TEXT NOT NULL,     -- 요청한 시각(ISO)과 달(한국 시각 YYYY-MM)
  used INTEGER NOT NULL DEFAULT 0,        -- 1 = 이 요청으로 새로 만들기 시작함(이용 횟수에 센다). 실패·읽을 글 없음이면 0 으로 되돌린다
  starts INTEGER NOT NULL DEFAULT 0,      -- 그 달에 새로 만들기 시작한 횟수. 실패해도 되돌리지 않는다 (한 사람이 하루 총량과 비용을 다 쓰지 못하게)
  PRIMARY KEY (sub_id, bid_id)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS idx_sumreq_bid ON summary_reqs(bid_id);
-- [AI 공고 요약] end -------------------
