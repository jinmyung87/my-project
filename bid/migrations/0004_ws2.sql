-- [WS2] 로그인·관리·에이전트 API 보조 테이블. schema.sql 의 [WS2] 구역과 같아야 한다 (test/unit/schema.test.mjs).
-- 적용: npm run db:remote (wrangler d1 migrations apply)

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
