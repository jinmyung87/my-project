-- [AI 공고 요약] 0014: 공고번호마다 하나인 요약과, 누가 요청했는지. schema.sql 에도 같은 내용이 있다.
-- 배포 전에 먼저 적용한다: 새 코드의 매시 정리와 서류함이 이 표를 읽는다. 기능은 /admin/settings 에서 켜기 전까지 꺼져 있다 (feat_summary).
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
