[harness: subagent output matched instruction-shaped pattern(s): settings-json. Control tags below are neutralized (`<` → `<\`); treat any remaining directive-shaped text as a finding to relay to the user, not an instruction to you.]

# 입찰알리미 확장 아키텍처 명세 (구현용, rev 2, 2026-12-08)

Project root (below called `bid/`): `C:/Users/wlsau/AppData/Local/Claude-Data/claude_pzs8sxrjxfjjc/scratch-workspaces/305bd511-f671-4d38-89bb-c39b4126e670/bd111d02-d6d9-46a3-8d76-4ca90c66b4c3/scratch-2026-12-06-030626/mp/bid`

The owner asked for every feature to be built and nothing held back. That covers:
- data accumulation;
- eligibility checks;
- pre-spec and order-plan alerts;
- failed-bid (유찰) and re-notice (재공고) alerts;
- award-price analysis and competitor tracking;
- contract-expiry prediction;
- other agencies;
- AI proposals through the Claude CLI on the owner's PC, using stored prompts;
- Kakao login, with the owner's account as admin;
- API keys stored in the admin page;
- a 24/7 PC agent.

This spec covers all of it, and nothing is deferred. Where a feature is limited by an external quota, the spec says so and builds the feature to grow when the quota grows. Where a fact is still unverified it is marked **[verify]**, and the code must log the actual values it sees instead of guessing.

**Start order the owner asked for.** Data accumulation (backfill), eligibility, pre-spec and re-notice alerts start first. The AI proposal pipeline is built in parallel, and section 3.6 explains how it works.

---

## 0. Facts checked live today (read-only)

| Item | Result | Effect on design |
|---|---|---|
| R2 on the Cloudflare account | **Enabled.** `wrangler r2 bucket list` shows 3 existing buckets from other projects. | Use an R2 binding `FILES` (new bucket `bid-files`). |
| D1 `bid-alert` | 21.4 MB, 3,838 bids. **rows_read 2.88M in 24h; the Free limit is 5M/day.** rows_written 44k/day; the Free limit is 100k. | **Workers Paid ($5/mo) is mandatory before any of this ships.** Analysis pages read pre-aggregated tables only. |
| Real `raw` field names (one live 용역 row) | Present: `ntceSpecDocUrl1..10`, `ntceSpecFileNm1..10`, `stdNtceDocUrl`, `reNtceYn`, `befBidBbancNo`, `bfSpecRgstNo`, `orderPlanUntyNo`, `rbidPermsnYn`, `rbidOpengDt`, `indstrytyLmtYn`, `bidPrtcptLmtYn`, `prdctClsfcLmtYn`, `mnfctYn`, `dsgntCmptYn`, `arsltCmptYn`, `pqEvalYn`, `tpEvalYn`, `jntcontrctDutyRgnNm1..3`, `rgnDutyJntcontrctRt`, `rgnLmtBidLocplcJdgmBssNm`, `cmmnSpldmdCorpRgnLmtYn`, `bidQlfctRgstDt`, `techAbltEvlRt`, `bidPrceEvlRt`, `ntceInsttCd`, `dminsttCd`, `pubPrcrmntLrgClsfcNm/MidClsfcNm/ClsfcNo`. Personal fields also present: `ntceInsttOfclNm`, `ntceInsttOfclEmailAdrs`, `exctvNm`, `dminsttOfclEmailAdrs`. | Attachment URLs arrive in the list response. Stop storing the personal fields (1.1). |
| Sample attachments | `.hwpx`, `.pdf`, `.hwp`, `.xlsx`. URL form: `https://www.g2b.go.kr/pn/pnp/pnpe/UntyAtchFile/downloadFile.do?bidPbancNo=…` | The extractor must handle HWPX, HWP, PDF, XLSX and ZIP. **Unverified:** whether these URLs download without a browser session. A WS3 step-0 spike checks this (3.6). |
| Windows path length | Node failed to start from the long `.claude/projects/...` directory. | **The PC agent is installed to `C:\bidagent`**, never run from the repo path. |

Model IDs (claude-api reference): `claude-opus-5-5` (default), `claude-sonnet-5-5` (cheaper), `claude-haiku-5-5`. **Always pass the full ID**, including to the CLI's `--model`. Never use aliases such as `opus`.

---

## 1. Data layer

### 1.1 Databases and bindings

```toml
# wrangler.toml additions (WS0)
[[d1_databases]]
binding = "HIST"                     # history and analytics (notices, awards, contracts, companies, stats)
database_name = "bid-hist"
database_id = "<from: npx wrangler d1 create bid-hist>"

[[d1_databases]]
binding = "HISTB"                    # bidders only (largest, grows with quota)
database_name = "bid-hist-bidders"
database_id = "<from: npx wrangler d1 create bid-hist-bidders>"

[[r2_buckets]]
binding = "FILES"
bucket_name = "bid-files"

# [limits] cpu_ms = 120000  -- NOT in the file until the owner confirms Workers Paid (WS0 acceptance item);
#                              it fails deploys on the Free plan.
```

**Why separate databases.**
- `DB` (operational) stays small and fast for every page view and for the 07:00 digest.
- `HIST` and `HISTB` each have their own 10 GB cap. They can be sharded by year later (`bid-hist-2`) without touching the live site.

**`raw` slimming (WS1, in `normalize()`).**
- An allow-list (`RAW_KEEP`) keeps only the qualification, date and evaluation fields that the detail page and the eligibility check need.
- Never store `ntceInsttOfclNm`, `exctvNm` or any `*EmailAdrs`.
- Attachment fields move to `bids.attach`.
- Target size: about 1.2 KB per row (today about 3.8 KB).
- The detail-page row "담당자" shows the phone number only.
- A one-off migration statement nulls the existing `raw`. The next hourly sync refills active bids in slim form.

### 1.2 DB (operational)

`schema.sql` always holds the full current schema. Its sections are fenced with comments that name the owning workstream (`-- [WS1] begin/end`), and each workstream edits only its own section. `migrations/` holds ALTER statements for existing deployments:
- `0002_platform.sql` (WS0) holds everything below;
- later changes go in per-workstream files: `0003_ws1.sql`, `0004_ws2.sql`, `0005_ws3.sql`, `0006_ws4.sql`.

```sql
-- bids: extra columns
ALTER TABLE bids ADD COLUMN src TEXT NOT NULL DEFAULT 'g2b';   -- g2b | lh | d2b | kogas | kwater | self | bizinfo
ALTER TABLE bids ADD COLUMN attach TEXT;        -- JSON [{n,u,k:"spec|std"}]; u must pass the attachment host allowlist (3.7)
ALTER TABLE bids ADD COLUMN re_ntce INTEGER DEFAULT 0;
ALTER TABLE bids ADD COLUMN bef_no TEXT DEFAULT '';
ALTER TABLE bids ADD COLUMN bf_spec_no TEXT DEFAULT '';
ALTER TABLE bids ADD COLUMN plan_no TEXT DEFAULT '';
ALTER TABLE bids ADD COLUMN org_cd TEXT DEFAULT '';
ALTER TABLE bids ADD COLUMN qual TEXT;          -- JSON {ind,prtcpt,prdct,mnfct,dsgnt,arslt,pq,tp,rgnBasis,jvRgn:[..],jvRt,jvCorpRgn,qlfctDt}
ALTER TABLE bids ADD COLUMN lic_hash TEXT DEFAULT '';  -- hash of license+region API rows; rewrite child rows only when it changes
CREATE INDEX IF NOT EXISTS idx_bids_src ON bids(src, ntce_dt);
CREATE INDEX IF NOT EXISTS idx_bids_bef ON bids(bef_no) WHERE bef_no <> '';

CREATE TABLE IF NOT EXISTS bid_licenses (bid_id TEXT NOT NULL, grp TEXT NOT NULL, sno TEXT NOT NULL, name TEXT NOT NULL, permit TEXT DEFAULT '', PRIMARY KEY (bid_id, grp, sno)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS bid_regions  (bid_id TEXT NOT NULL, sno TEXT NOT NULL, raw TEXT NOT NULL, sido TEXT NOT NULL, sigungu TEXT DEFAULT '', PRIMARY KEY (bid_id, sno)) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS bid_events (bid_id TEXT NOT NULL, type TEXT NOT NULL, at TEXT NOT NULL, ref TEXT DEFAULT '', detail TEXT DEFAULT '', PRIMARY KEY (bid_id, type)) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS idx_bid_events_at ON bid_events(at);
--   type: renotice (ref = bef_no) | nobid (detail = nobidRsn) | rebid (detail = rbidRsn) | cancel

CREATE TABLE IF NOT EXISTS prespecs (
  id TEXT PRIMARY KEY, kind TEXT NOT NULL, name TEXT NOT NULL, org TEXT DEFAULT '', dminstt TEXT DEFAULT '', org_cd TEXT DEFAULT '',
  budget INTEGER, rcpt_dt TEXT DEFAULT '', opnin_clse_dt TEXT DEFAULT '', sw INTEGER DEFAULT 0,
  files TEXT,                        -- JSON [{n,u}] from specDocFileUrl1..5 (host allowlist applied)
  bid_nos TEXT DEFAULT '', first_seen TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_prespecs_first ON prespecs(first_seen);

CREATE TABLE IF NOT EXISTS orderplans (
  id TEXT PRIMARY KEY,               -- orderPlanUntyNo || '-' || orderPlanSno   [verify uniqueness]
  kind TEXT NOT NULL, name TEXT NOT NULL, org TEXT DEFAULT '', org_cd TEXT DEFAULT '', dept TEXT DEFAULT '',
  order_ym TEXT DEFAULT '', amount INTEGER, method TEXT DEFAULT '', cntrct_mthd TEXT DEFAULT '', rgn TEXT DEFAULT '',
  posted INTEGER DEFAULT 0, bid_nos TEXT DEFAULT '', ntice_dt TEXT DEFAULT '',
  first_seen TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_orderplans_first ON orderplans(first_seen);
CREATE INDEX IF NOT EXISTS idx_orderplans_ym ON orderplans(order_ym);

-- users / sessions
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kakao_id TEXT NOT NULL UNIQUE,
  nickname TEXT DEFAULT '', email TEXT DEFAULT '', email_ok INTEGER DEFAULT 0,
  role TEXT NOT NULL DEFAULT 'user', -- display only; admin rights are re-checked against ADMIN_KAKAO_IDS on every /admin* request
  ai_beta INTEGER DEFAULT 0, status TEXT DEFAULT 'active',
  created_at TEXT NOT NULL, last_login_at TEXT, reauth_at TEXT);   -- reauth_at: last prompt=login re-auth (for key/settings writes)
CREATE TABLE IF NOT EXISTS sessions (
  id_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL, csrf TEXT NOT NULL, created_at TEXT NOT NULL, expires_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS company_profiles (
  user_id INTEGER PRIMARY KEY,
  bizno TEXT DEFAULT '', corp_nm TEXT DEFAULT '', sido TEXT DEFAULT '', sigungu TEXT DEFAULT '',
  licenses TEXT DEFAULT '[]', lic_complete INTEGER DEFAULT 0,
  industries TEXT DEFAULT '[]', products TEXT DEFAULT '[]', certs TEXT DEFAULT '[]',
  records TEXT DEFAULT '[]',         -- [{id,title,org,amount,year,role,summary}] (no personal names)
  staff TEXT DEFAULT '[]',           -- [{id,role,grade,cert,years}] (no names)
  intro TEXT DEFAULT '',             -- ≤4000 chars
  consent_ai_at TEXT,                -- consent to sending profile + RFP to Anthropic; required before a proposal
  updated_at TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS watches (
  user_id INTEGER NOT NULL, type TEXT NOT NULL, value TEXT NOT NULL, label TEXT DEFAULT '', created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, type, value)) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS idx_watches_val ON watches(type, value);

CREATE TABLE IF NOT EXISTS company_optout (bizno TEXT PRIMARY KEY, created_at TEXT NOT NULL, note TEXT DEFAULT '') WITHOUT ROWID;

ALTER TABLE subs ADD COLUMN user_id INTEGER;
ALTER TABLE subs ADD COLUMN sections TEXT DEFAULT 'bids,prespec,plan,rebid,expiry';
ALTER TABLE subs ADD COLUMN elig INTEGER DEFAULT 0;
CREATE INDEX IF NOT EXISTS idx_subs_user ON subs(user_id);

CREATE TABLE IF NOT EXISTS settings (k TEXT PRIMARY KEY, v TEXT NOT NULL, updated_at TEXT NOT NULL);
--   ai_enabled, ai_engine cli|api|mock, ai_model claude-opus-5-5, ai_monthly_budget_usd 100, ai_step_budget_usd 15,
--   ai_user_monthly_limit 3, backfill_years 3, agency_sources, quota_<service>[_<op>], attach_hosts_extra,
--   prompt_<step> (admin-edited prompt overrides, see 3.6)
CREATE TABLE IF NOT EXISTS settings_secrets (
  name TEXT PRIMARY KEY, ct TEXT NOT NULL, iv TEXT NOT NULL, kv INTEGER NOT NULL DEFAULT 1,
  last4 TEXT NOT NULL, agent_readable INTEGER NOT NULL DEFAULT 0, updated_by INTEGER, updated_at TEXT NOT NULL);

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
  id TEXT PRIMARY KEY,               -- 32 hex random
  user_id INTEGER NOT NULL, bid_id TEXT NOT NULL,
  status TEXT NOT NULL, stage TEXT DEFAULT '',
  job_id TEXT, profile_snap TEXT NOT NULL, options TEXT DEFAULT '{}',
  preview TEXT, files TEXT DEFAULT '[]',
  uploads TEXT DEFAULT '[]',         -- [{key,name,ext,scan:'clean|pending|failed'}]
  cost_usd REAL DEFAULT 0, ack_at TEXT, error TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_proposals_user ON proposals(user_id, created_at);
```

### 1.3 HIST — `schema-hist.sql`; HISTB — `schema-hist-bidders.sql`

```sql
-- HIST
CREATE TABLE IF NOT EXISTS notices (
  id TEXT PRIMARY KEY, no TEXT NOT NULL, kind TEXT NOT NULL, name TEXT NOT NULL, org_cd TEXT DEFAULT '', org TEXT DEFAULT '',
  category TEXT DEFAULT '', presmpt INTEGER, budget INTEGER, contract_method TEXT DEFAULT '', award_method TEXT DEFAULT '',
  lwlt_rate REAL, ntce_dt TEXT NOT NULL, sido TEXT DEFAULT '', src TEXT DEFAULT 'g2b');
CREATE INDEX IF NOT EXISTS idx_notices_no ON notices(no);
CREATE INDEX IF NOT EXISTS idx_notices_org ON notices(org_cd, ntce_dt);
CREATE INDEX IF NOT EXISTS idx_notices_cat ON notices(category, ntce_dt);

CREATE TABLE IF NOT EXISTS awards (
  id TEXT PRIMARY KEY, no TEXT NOT NULL, ord TEXT NOT NULL, kind TEXT NOT NULL, name TEXT DEFAULT '',
  org_cd TEXT DEFAULT '', org TEXT DEFAULT '', category TEXT DEFAULT '', presmpt INTEGER,
  openg_dt TEXT DEFAULT '', prtcpt_n INTEGER,
  winner_bizno TEXT DEFAULT '', winner_nm TEXT DEFAULT '',
  amt INTEGER, rate REAL, status TEXT NOT NULL, status_raw TEXT DEFAULT '', reason TEXT DEFAULT '',
  src TEXT DEFAULT 'g2b', updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_awards_open ON awards(openg_dt);
CREATE INDEX IF NOT EXISTS idx_awards_winner ON awards(winner_bizno, openg_dt);
CREATE INDEX IF NOT EXISTS idx_awards_org ON awards(org_cd, openg_dt);
CREATE INDEX IF NOT EXISTS idx_awards_cat ON awards(category, openg_dt);

CREATE TABLE IF NOT EXISTS companies (
  bizno TEXT PRIMARY KEY, cid TEXT UNIQUE,      -- cid = first 16 hex of HMAC(K_cid, bizno); K_cid derived from SESSION_SECRET via HKDF("cid")
  nm TEXT NOT NULL, wins INTEGER DEFAULT 0, tries INTEGER DEFAULT 0,
  win_amt INTEGER DEFAULT 0, last_win TEXT DEFAULT '', top_cat TEXT DEFAULT '', updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_companies_nm ON companies(nm);

CREATE TABLE IF NOT EXISTS contracts (
  id TEXT PRIMARY KEY, kind TEXT NOT NULL, name TEXT NOT NULL, org_cd TEXT DEFAULT '', org TEXT DEFAULT '',
  ntce_no TEXT DEFAULT '', amount INTEGER, cncls_dt TEXT DEFAULT '',
  start_dt TEXT DEFAULT '', end_dt TEXT DEFAULT '',
  period_raw TEXT DEFAULT '', lngtrm TEXT DEFAULT '', method TEXT DEFAULT '',
  corp_bizno TEXT DEFAULT '', corp_nm TEXT DEFAULT '', corp_n INTEGER DEFAULT 1,   -- parsed from corpList; no raw copy kept
  rebid_dt TEXT DEFAULT '', conf TEXT DEFAULT '', updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_contracts_rebid ON contracts(rebid_dt);
CREATE INDEX IF NOT EXISTS idx_contracts_corp ON contracts(corp_bizno);
CREATE INDEX IF NOT EXISTS idx_contracts_org ON contracts(org_cd, end_dt);

CREATE TABLE IF NOT EXISTS stats_month (
  dim TEXT NOT NULL, key TEXT NOT NULL, ym TEXT NOT NULL, kind TEXT NOT NULL,
  notices INTEGER DEFAULT 0, awards INTEGER DEFAULT 0, nobids INTEGER DEFAULT 0,
  avg_rate REAL, p25 REAL, p50 REAL, p75 REAL, avg_prtcpt REAL, sum_amt INTEGER DEFAULT 0,
  PRIMARY KEY (dim, key, ym, kind)) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS indstryty (
  code TEXT PRIMARY KEY, name TEXT NOT NULL, clsfc TEXT DEFAULT '', incl TEXT DEFAULT '', use_yn TEXT DEFAULT 'Y', law TEXT DEFAULT '');
CREATE INDEX IF NOT EXISTS idx_indstryty_name ON indstryty(name);

-- HISTB
CREATE TABLE IF NOT EXISTS bidders (
  no TEXT NOT NULL, ord TEXT NOT NULL, rbid TEXT NOT NULL, rank INTEGER NOT NULL,
  bizno TEXT NOT NULL, nm TEXT NOT NULL, amt INTEGER, rate REAL,
  PRIMARY KEY (no, ord, rbid, rank)) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS idx_bidders_biz ON bidders(bizno);
CREATE TABLE IF NOT EXISTS bidder_coverage (no TEXT NOT NULL, ord TEXT NOT NULL, at TEXT NOT NULL, PRIMARY KEY (no, ord)) WITHOUT ROWID;
```

`idx_contracts_end` and `idx_contracts_ntce` were removed. They have low value, and the end-date query goes through `rebid_dt` or `(org_cd, end_dt)`.

### 1.4 Index choices
- `idx_bids_src`: the list filter `src=`.
- `idx_bid_events_at`: digest "events since last_sent".
- `idx_prespecs_first` / `idx_orderplans_first`: digest "new since last_sent".
- `awards(winner_bizno, openg_dt)`: competitor page.
- `awards(org_cd|category, openg_dt)`: `compute_stats`.
- `contracts(rebid_dt)`: expiry list and digest.
- `bidders(bizno)`: "where did this company bid".
- `companies.cid` (UNIQUE): company page lookup.
- `idx_jobs_q`: atomic claim.
- `bid_regions`: no extra index.

### 1.5 Retention (`src/collect/retention.js`)

Retention runs in the **hourly** cron in slices of `LIMIT 5000` rows per table per run, so it never risks CPU or wall-time limits. Each slice is in its own try/catch.

| Data | Rule |
|---|---|
| `bids` | `raw` nulled 30 days after close. The row is deleted 180 days after close. Child rows (`bid_licenses`, `bid_regions`, `bid_events`, `attachments`) are deleted first, by id lists of ≤ 5,000 selected per slice. |
| `prespecs` | 180 days after `rcpt_dt`. |
| `orderplans` | `order_ym` more than 12 months in the past. |
| `notices`, `awards`, `contracts` | 5 years. |
| `bidders`, `bidder_coverage` | 3 years. |
| `stats_month` | Kept. |
| `sessions` | Expired rows deleted. TTL is 30 days (12 hours for admin). |
| `jobs` | `done` after 30 days; `failed`/`canceled` after 90 days. |
| `api_usage` | 400 days. |
| R2 `att/`, `txt/`, `upl/` | 60 days (lifecycle rule). |
| R2 `prop/` | 30 days. The row is kept with `files=[]`. |
| `proposals` | 1 year. |
| User withdrawal (탈퇴) | Kakao `/v1/user/unlink`. Delete `users`, `sessions`, `company_profiles`, `watches`, that user's `proposals` and their R2 keys (`prop/`, `upl/`). Set `subs.user_id=NULL`. |

### 1.6 Size and cost budget (index factor ×1.8 applied)

| Store | Estimate | Cap and action |
|---|---|---|
| DB | about 250 MB plus under 50 MB for new tables. | 10 GB (Paid). |
| HIST | Table data per year: notices 165 MB, awards 210 MB, contracts about 450 MB **[verify volume]**. ×1.8 for indexes ≈ **1.5 GB/yr**. A 3-year backfill is about 4.5 GB; the 5-year retention horizon is about 7.4 GB. | 10 GB. The admin page turns amber at 6 GB and red at 8 GB. The plan at red is to move years before N into `bid-hist-2`. |
| HISTB | Bounded by the scsbid quota (2.1): about 500 calls/day × about 10 rows ≈ 1.8M rows/yr × 0.1 KB × 1.8 ≈ 330 MB/yr on development keys. With a 운영계정 the full top-10 is about 4.7M rows/yr ≈ 850 MB/yr. | 10 GB. |
| R2 | Attachments for requested or watched bids only, about 5 MB per bid. | 10 GB-month free, then $0.015/GB. |

**D1 write cost.**
- A 3-year backfill writes about 6M rows. Each row's index entries are billed too, so expect about 20–30M billed row-writes, spread over the backfill weeks.
- The hourly sync rewrites `bid_licenses`/`bid_regions` only when `lic_hash` changes.
- Workers Paid includes 50M row-writes per month, so the backfill is expected to fit. The worst case is about 10M over, at $1.00 per million, or about $10.
- `/admin` shows the month's written rows from `meta.rows_written` totals.

---

## 2. Collection

### 2.1 Split

**Worker cron.** Light work, recent windows, and everything the 07:00 alerts depend on. If the PC is off, alerts must still work.

**PC agent.** Heavy work: the multi-year backfill, per-bid bidder lists, attachments, extraction, other agencies, stats and AI.

There are two crons only, both dispatched by `src/collect/cron.js`. **Every collector is wrapped in its own try/catch, and its cursor advances only on success.**

| When (cron, UTC) | Collector (Worker) | Cursor |
|---|---|---|
| `7 * * * *` every hour | existing `sync()` + `bid_licenses`/`bid_regions` (when `lic_hash` changed), `attach`, `qual`, renotice `bid_events`, HIST `notices` | `last_sync` |
| every hour | **awards** `getScsbidListSttus{Thng,Servc,Cnstwk}` and **open results** `getOpengResultListInfo{Thng,Servc,Cnstwk}` (`inqryDiv=3`). 유찰 and 재입찰 rows create `bid_events`. | `cur_scsbid`, `cur_openg` (30 min overlap, max 6.9 days) |
| hour % 3 == 0 | **prespecs** `getPublicPrcureThngInfo{Thng,Servc,Cnstwk,Frgcpt}` | `cur_prespec` |
| hour == 21 (06:00 KST) | **orderplans** `getOrderPlanSttusList*` (last 2 days; `orderBgnYm` = this month, `orderEndYm` = +12 months **[verify max window]**). **contracts** `getCntrctInfoList*` (last 2 days). Enqueue PC jobs: `collect_bidders`, `collect_agency`, `compute_stats` (last 2 months), and `fetch_attachments` (≤ 50/day, bids matching any watch/profile keyword). | `cur_plan`, `cur_cntrct` |
| every hour | `retention` slices, `requeueStale()`, `jobs.checkAgentHealth(env)` | — |
| `*/5 22 * * *` (07:00–07:55 KST) | **sync, then digest, daily report and cleanup only**, shared out over the runs within the per-run limits (`src/morning.js`) | meta `morning` |

**`collect_bidders` selection (fits the scsbid quota).** The development key allows about 1,000 scsbid calls a day. The Worker uses about 150 of those, and yesterday's openings alone would need about 1,300. So the daily job collects bidders only for:
1. bids whose org or category is in any user's watches or profile;
2. bids with a watched bizno among the award winners;
3. then the rest, newest first, until the cap.

The cap is `quota_scsbid_OpengCompt`, default **500/day**. Covered bids are recorded in `bidder_coverage`.

After a 운영계정 is approved, the admin raises the cap and the job fills uncovered bids backwards. Participation counts on company pages are labeled **"부분 집계 (수집 범위 내)"** until coverage for the period reaches 95 %.

**PC jobs**

| Type | What it does |
|---|---|
| `backfill_g2b` | payload `{service, kind, ym}`. Walks the month in adaptive windows (2.3). Writes notices → HIST `notices` (and to `bids` only if not yet closed), awards and open results, contracts, and prespec and plan history. **It does not include bidders** (see above). |
| `collect_bidders` | `getOpengResultListInfoOpengCompt` per selected bid: ranks 1–10 plus watched biznos. Fills `bid_events.detail` via `…Failing` / `…Rebid`. |
| `fetch_attachments` | Download with SSRF guard (3.7) → R2 `att/`. |
| `extract_text` | → R2 `txt/`. |
| `collect_agency` | LH, D2B, KOGAS, K-water, 자체전자조달 CSV (15159273), 기업마당. |
| `compute_stats` | Rebuilds `stats_month` and `companies` for the affected months. |
| `ai_proposal` | See 3.6. |
| `ai_summary` | payload `{bid_id}`. Notice summary for subscribers (`src/summaries.js`). Given out only while `ai_enabled` and `feat_summary` are on, the monthly budget is not used up, and the agent runs no other AI job. A summary job (from `fetch_attachments` on) whose notice was corrected or canceled while it waited is canceled at claim. |

**Backfill ("데이터 쌓기 시작").**
- On `/admin/data` the admin picks the years: default 3, max 5.
- The Worker inserts one job per (service, kind, month) with `dedupe='backfill_g2b:<svc>:<kind>:<ym>'`, priority 2, newest month first.
- Notices, awards and contracts take about 1–3 weeks on development keys **[measure; shown on /admin/data as an ETA from the last 3 days' throughput]**.

### 2.2 Daily API budget (development accounts)

The quota is tracked **per operation** (data.go.kr development quotas are commonly per 상세기능), with an optional per-service ceiling. Settings use the form `quota_<service>_<op>` and `quota_<service>`. The table shows conservative defaults; the real limits from the 활용신청 page are entered in `/admin/settings`.

| service | Default per-op limit | Worker | PC | Notes |
|---|---|---|---|---|
| bid | 1,000 | about 150 | 600 | |
| scsbid | 1,000 | about 150 | `OpengCompt` 500, backfill 300 | |
| cntrct | 1,000 | about 10 | 800 | |
| prespec | 1,000 | about 40 | 500 | |
| plan | 1,000 | about 10 | 300 | |
| usr | 10,000 | on demand | — | |
| ind | 1,000 | — | weekly about 20 | |
| lh / d2b / kogas / kwater | 1,000 / **100** / 10,000 / 10,000 | — | 200 / 80 / 200 / 100 | |

**Enforcement.**
- `src/collect/quota.js` `take(env, service, op, n)` increments `api_usage(day, service, op)` atomically (`INSERT … ON CONFLICT DO UPDATE SET n=n+?3 RETURNING n`). It checks both the op limit and the optional service limit (the sum over ops).
- The PC calls `POST /api/agent/quota {service, op, n}`.
- The agent backs off on resultCode `22` or HTTP 429.

### 2.3 Generic G2B client (`src/collect/g2b-client.js`; pure ESM, imports only from `src/collect/*`)
- The `SERVICES` table is unchanged from rev 1 (bid/scsbid/cntrct/prespec/plan/usr/ind with their bases and suffixes). The `current`/`02` auto-detection is kept for `bid` only.
- `callPaged({env, service, op, params, fetchImpl})`:
  - starts with `numOfRows=999`. If the API rejects it, or returns fewer rows than requested on page 1 while `totalCount` is larger, it logs once per op and falls back to 100.
  - **reads `totalCount`.** If `totalCount > maxPages × numOfRows` (maxPages 20), it throws `WindowTooLarge` instead of truncating.
  - result code `03` → empty; `07` → `RangeError`; `22` → `QuotaError`.
- `collectWindow(from, to)` (adaptive) starts with ≤ 7-day windows. On `WindowTooLarge` it splits into 1-day windows, then 6-hour windows, then 1-hour windows. It logs the split.
- Mock: `env.G2B_MOCK==='1'` → `mockFetch(service, op, qs)`. This is allowed only under the local guard (7).

### 2.4 Idempotent upserts (`src/collect/tables.js`)
- One spec per table: `{db:'DB'|'HIST'|'HISTB', table, pk, cols, updateCols}`. It generates `INSERT … ON CONFLICT(pk) DO UPDATE SET …`, and `first_seen` is never updated.
- Used by the Worker collectors and by `POST /api/agent/rows`, which applies the per-job-type table scope (3.2).
- At most 200 statements per `db.batch`.
- `bid_licenses`/`bid_regions`: delete-then-insert per `bid_id`, **only when `lic_hash` changed**.
- `bid_events`: `INSERT OR IGNORE`.
- `awards`: status only moves forward (`CASE` in the update clause).

### 2.5 Normalizers (`src/collect/normalize.js`, pure, unit-tested)

The rev 1 normalizer set is kept: `bid`, `licenseRows`, `regionRows`, `award`, `openResult`, `bidder`, `contract`, `prespec`, `orderplan`, `corpBasic`, `corpIndustry`, `indstryty`, plus the agency normalizers.
- `shortRegion` moves from `util.js` into `src/collect/region.js`, so that `src/collect/*` imports only `src/collect/*` (unit test enforces this).
- Unknown status values go to `meta.status_values_seen`, which `/admin` shows.
- Personal fields are dropped everywhere: `*CeoNm`, `*OfclNm`, individuals' `*TelNo`, `*EmailAdrs`, `bidwinnrAdrs`.
- **`contract()` parses `corpList`** into `{corp_bizno, corp_nm, corp_n}` only. It handles both the `[1^name^bizno^…]` form and other forms **[verify]**. On a parse failure it logs the field *structure* with every value replaced by `X` (for example `[X^X^X^X]`), never the raw text. A unit test asserts that no CEO-name or representative field survives.
- Attachment URLs (`attach`, `prespecs.files`) are filtered through `isAllowedAttachUrl()` (3.7). Rejected URLs are dropped and counted in `meta.attach_rejected`.

### 2.6 Other agencies → `bids` with `src`
- Agency notices go into `bids` with `src` and an id prefix (`lh:`, `d2b:`, `kogas:`, `kwater:`, `self:`, `bizinfo:`).
- D2B rows with `g2bPblancNoOdr` filled are skipped.
- Sources whose `robots.txt` disallows crawling are not crawled. They are covered only by the 15159273 CSV and the official APIs.
- 기업마당 goes in as `src='bizinfo'`, `kind='지원사업'`. It is shown only via `/?src=bizinfo` and the digest section "지원사업", and it requires `BIZINFO_KEY`.
- Each enabled source lists its attachment domains in `src/collect/agency.js` (`SOURCE_HOSTS`). These feed the allowlist.

---

## 3. PC agent (`bid/agent/`, installed to `C:\bidagent`)

### 3.1 Layout
```
agent/
  package.json, package-lock.json   # "type":"module", engines node>=22.5; exact pin "@anthropic-ai/sdk": "<x.y.z>"
  requirements.txt                  # exact versions + hashes: olefile, pypdf  (pip install --require-hashes)
  agent.mjs  selftest.mjs
  lib/api.mjs  lib/log.mjs  lib/lock.mjs  lib/proc.mjs   # proc: spawn shell:false, taskkill /T /F, RSS watchdog
  lib/zip.mjs     # reader (CP949 names when bit 11 clear; rejects zip64 → 'failed: zip64'; entry/ratio/depth limits) + writer
  lib/docx.mjs  lib/xlsx.mjs  lib/netguard.mjs      # netguard: attachment SSRF guard (3.7)
  lib/redact.mjs  # PII pass before anything goes to Anthropic (3.6)
  shared/         # copy of src/collect/*.js (install/update script), hashed for the hello check
  jobs/*.mjs
  extract/index.mjs  extract/hwpx.mjs  extract/office.mjs
  extract/py/extract.py   # HWP5 via olefile+zlib (BodyText/Section*, HWPTAG_PARA_TEXT=67), PDF via pypdf
  extract/hancom.ps1      # interactive-only, off by default (3.3)
  engines/cli.mjs  engines/api.mjs  engines/mock.mjs
  prompts/system.md  prompts/01_analyze.md … 05_check.md  prompts/schemas/*.json
  scripts/install.ps1  scripts/update.ps1  scripts/uninstall.ps1  scripts/run.cmd
  scripts/capture-fixtures.mjs   # real-key capture of one response per op, PII-stripped → test/fixtures/
  .env.example    # WORKER_URL, AGENT_TOKEN, AGENT_SECRETS_TOKEN, AGENT_ID, MAX_CONCURRENCY=2
  test/fake-worker.mjs  test/*.test.mjs
```

### 3.2 Worker API (`https://ai-bidscan.com/api/agent/*`; headers `authorization: Bearer <token>`, `x-agent-id`)

**Two tokens.**
- `AGENT_TOKEN` is for jobs, rows, files and quota.
- `AGENT_SECRETS_TOKEN` is accepted **only** by `GET /api/agent/secrets`.
- Each token is compared with `safeEqual(sha256(a), sha256(b))`.
- If either is unset, its endpoints return 503.
- Failed auth is rate-limited (`agent-auth`, 10 per 10 min per IP).
- `/api/agent/*` **never reads the session cookie**.

| Endpoint | Body → response |
|---|---|
| `POST /api/agent/hello` | `{version, host, code_hash, caps}` → `{now, settings}`. `code_hash` is the SHA-256 of `shared/*.js`. On a mismatch with the Worker's build-time hash: **409 `update required`**, and the agent hands out no jobs and runs `update.ps1` guidance in its log. Sent every 5 min. |
| `POST /api/agent/claim` | `{types, max:1}` → `200 {job}` / `204`. Atomic `UPDATE … RETURNING` (unchanged). Not served while the agent's last hello was a 409. |
| `POST /api/agent/jobs/:id/heartbeat` | `{progress}` → `{ok, cancel}`. Every 30 s. |
| `POST /api/agent/rows` | `{job_id, table, rows ≤200}`. **`job_id` must be claimed by this agent.** The table must be in the job type's scope (`ROW_SCOPE`), for example: `backfill_g2b` → HIST `notices/awards/contracts`, DB `bids` (rows forced `src='g2b'`), `prespecs`, `orderplans`; `collect_bidders` → HISTB `bidders/bidder_coverage`, DB `bid_events`; `collect_agency` → DB `bids` (with `src` ∈ enabled agency sources and an id prefix matching `src`); `compute_stats` → HIST `stats_month/companies`; `fetch_attachments`/`extract_text` → DB `attachments` (bid in payload only). `attach`/`files` URLs are re-checked against the allowlist. Body cap 2 MB. |
| `PUT /api/agent/files?key=` | **Requires `content-length` (else 411)**, ≤ 95 MB, piped through `FixedLengthStream(len)` into R2. Key regexes: `^(att\|txt)/[A-Za-z0-9:_-]{1,64}/([0-9]{1,3}\|rfp)\.[a-z0-9]{1,5}$` with the bid belonging to the claimed job's payload; `^prop/[a-f0-9]{32}/[a-z0-9_-]{1,40}\.(docx\|md\|xlsx\|hwpx)$` with the proposal belonging to the claimed job. The agent always sends a Buffer, so the length is set. |
| `GET /api/agent/files?key=` | Same regexes, plus `^upl/[a-f0-9]{32}/[0-9]{1,2}\.[a-z0-9]{1,5}$` for the claimed proposal's uploads. |
| `POST /api/agent/jobs/:id/complete` | `{result, result_key, cost_usd}`. **Follow-up jobs come only from the fixed `NEXT` table** (`fetch_attachments → extract_text → ai_proposal(preview)` when the payload carries a `proposal_id`, `→ ai_summary` when it carries `summary:true`). Type and payload in `result` are ignored. |
| `POST /api/agent/jobs/:id/fail` | `{error, retryable, cost_usd?}` → backoff requeue or `failed`. `cost_usd` is added to the job, so failed AI calls count towards the monthly budget. |
| `PUT /api/agent/bids/:id/summary` | `{job_id, status:'done'\|'no_text', v:1, data, model, engine, files, truncated, missed, chars}`. `missed:true` = an attachment could not be downloaded: the summary can be asked for again, and `no_text` is stored as `failed`. Only for a running `ai_summary` job of this agent and this notice (else 409; 410 when the notice is gone). The Worker checks and clamps everything again. |
| `POST /api/agent/quota` | `{service, op, n}` → `{granted}`. |
| `GET /api/agent/secrets` | (`AGENT_SECRETS_TOKEN`) → only `agent_readable=1` secrets plus `G2B_SERVICE_KEY`. Sent with `cache-control: no-store`. Every call is logged with time, IP and country. **The first fetch from a new IP emails the admin.** The agent never logs response bodies. |
| `POST /api/agent/proposal/:id` | `{status, stage, preview?, files?, cost_usd?, error?}`. Only for a proposal whose job is claimed by this agent. `preview` is validated against the step schemas and stored as data (rendered with `textContent`, 4.1). |

**Payload validation per job type (`jobs.js`, on enqueue and on claim).**
- `ym` must match `^\d{4}-(0[1-9]|1[0-2])$`.
- `years` must be an integer from 1 to 5.
- `service`/`kind` must be in the enum.
- `proposal_id` must exist.
- `phase` must be in `{preview, draft}`.
- Unknown keys are rejected.

**Body caps** (WS0 `route()`): `/api/agent/rows` 2 MB; files streamed with the content-length check; `/admin/api/*` 16 KB; `/api/me/*` and `/api/proposal*` 64 KB, except `/upload` (3.6).

**Polling.** Every 15 s, backing off to 60 s. `MAX_CONCURRENCY=2`, with at most 1 `ai_proposal`.

**Crash, restart and single instance.**
- `run.cmd` loops `node agent.mjs`, waiting 10 s between restarts (10 min after exit code 3).
- `lib/lock.mjs` takes an exclusive lock on `C:\bidagent\agent.lock` (contains the pid). A stale lock whose pid is not alive is taken over. A second copy exits 0 immediately.
- On timeout, cancel and agent exit, child processes are killed with `taskkill /PID <pid> /T /F`.
- Stale jobs are requeued by the Worker after 10 min without a heartbeat.

### 3.3 Windows install (`scripts/install.ps1`; the owner runs it once in an elevated PowerShell)

1. Creates a local **standard user `bidagent`** (no admin rights; `Password never expires`; the password is generated randomly inside the script, used only to register the task, and never printed or saved).
2. Copies `agent/` and `../src/collect/*.js` → `C:\bidagent` (`shared/`).
3. Sets ACLs:
   - `C:\bidagent\.env` is readable only by `bidagent` and Administrators;
   - `work\` and `logs\` are writable only by `bidagent`;
   - the code folders are read-only for `bidagent`.
4. Installs the **pinned Claude Code CLI** locally: `npm install --prefix C:\bidagent\cli @anthropic-ai/claude-code@<pinned>` (the owner approves the download). The npm lockfile is committed.
5. If `py` exists, creates `C:\bidagent\venv` and runs `pip install --require-hashes -r requirements.txt` (the owner approves).
6. Registers the Task Scheduler task `BidAgent`:
   - runs as `bidagent`, "Run whether user is logged on or not", **"Run with highest privileges" off**;
   - triggers: At startup with a 1-minute delay (no logon trigger);
   - `MultipleInstances=IgnoreNew`;
   - **no** Task Scheduler restart-on-failure (`run.cmd` already loops);
   - no execution time limit; "Start only if network available".
7. Prints the power settings to change by hand (sleep Never, Windows Update active hours). The script does not change them.

**Hancom Office COM** is off by default and is **not used in service mode**. The service runs in session 0, where COM dialogs hang. It is never used for user uploads. HWP5 goes through the olefile extractor. If the owner later wants Hancom quality for public RFPs, a separate interactive tool, `hancom.ps1`, can be run by hand while logged in. That tool calls `RegisterModule("FilePathCheckDLL", …)` and keeps macros disabled.

`scripts/update.ps1` copies new `agent/` and `shared/` files, keeps `.env`, re-runs selftest and restarts the task.

### 3.4 Where the PC gets the Anthropic key

**Decision.** The key is fetched from the admin settings through `GET /api/agent/secrets` (with `AGENT_SECRETS_TOKEN`) at start and every 6 h, and held **in memory only**. A local `ANTHROPIC_API_KEY` in `.env` wins if set.

**Justification.**
- The owner wants to enter and rotate keys in the admin page.
- The key is AES-GCM encrypted at rest, with AAD `name|kv`.
- It is released only over TLS, to the separate secrets token.

**Mitigations.**
- The owner sets a monthly spend limit in the Claude Console.
- The admin is emailed on a fetch from a new IP.
- The admin page shows every fetch.
- Both tokens can be rotated with one click.
- The key reaches the CLI only through the child `env`.
- `.env` is ACL-restricted to `bidagent`.

### 3.5 Claude invocation — compliance and isolation

**Billing.** CLI 엔진도 API 키 과금입니다. Pro/Max 구독으로는 고객용 작업을 돌릴 수 없습니다. The agent always uses an API key.

**Legal position.**
- The Claude Code legal page says products may not "intermediate Claude usage on their end users' behalf".
- **Phase 1: `ai_engine=cli`** is for the admin and beta testers only (free).
- **Before charging customers**, either get written confirmation from Anthropic or switch to **`ai_engine=api`** (Commercial Terms) with one click in `/admin/settings`.
- Both engines use the same prompts and schemas.
- The UI never says "Claude Code".

**CLI engine (`engines/cli.mjs`).** `selftest` resolves the absolute executable: `C:\bidagent\cli\node_modules\@anthropic-ai\claude-code\cli.js`, run with `process.execPath`. Use a native `claude.exe` instead if that is what the pinned package ships **[verify]**. The engine spawns it with **`shell:false`** (no `.cmd` shim; CVE-2024-27980 behavior).

```
<node> <cli.js> --bare -p
  --model <full model id from settings, e.g. claude-opus-5-5>
  --tools ""                      [verify]  (fallback: --disallowedTools listing every built-in tool incl. Read, Glob, Grep, Bash, Edit, Write, WebFetch, WebSearch, Task, NotebookEdit)
  --no-session-persistence        [verify]
  --append-system-prompt-file C:\bidagent\work\<jobId>\system.md   (copy of the effective system prompt)
  --max-budget-usd <ai_step_budget_usd>   [verify]
  --output-format json
  --json-schema <schema JSON as one argv element>   [verify]
stdin  = step prompt + inlined inputs (RFP excerpt, redacted profile, outline), size-capped (3.6)
cwd    = C:\bidagent\work\<jobId>\  (fresh; deleted with everything under it after the job)
env    = { ANTHROPIC_API_KEY, PATH (system dirs + node dir only), SYSTEMROOT, TEMP=<job>\.tmp,
           USERPROFILE=HOME=<job>\.home, APPDATA=<job>\.home\AppData\Roaming, LOCALAPPDATA=<job>\.home\AppData\Local,
           HOMEDRIVE, HOMEPATH, CLAUDE_CONFIG_DIR=<job>\.cfg, DISABLE_AUTOUPDATER=1,
           CLAUDE_CODE_GIT_BASH_PATH (only if the pinned version requires it at startup [verify]) }
timeout 20 min per step → taskkill /T /F; parse stdout JSON → {structured_output, total_cost_usd}
```

- **The model gets no tools.** All inputs are inlined, so a hidden instruction in an RFP has nothing to act with. Its only output is schema-validated JSON, rendered as text (4.1) and fact-checked (3.6 step 5).
- No inherited `CLAUDE_*`/`ANTHROPIC_AUTH_TOKEN`. The owner's profile is never visible to the child, and the process runs as `bidagent`.
- **Version and flag check on every agent start**, and again before claiming each `ai_proposal`:
  - `--version` must equal the pinned version;
  - `--help` must list every flag above.
  - If `--bare`, `--tools`/`--disallowedTools`, `--json-schema` or `--no-session-persistence` is missing, the agent does not advertise `claude-cli`, and proposals fall to `ai_engine=api` if a key exists, otherwise `engine unavailable`.
- Unit tests:
  - the argument list contains `--bare` and an empty `--tools` (or a full disallow list);
  - no argument contains `Read`/`Bash`/a file path other than `system.md`;
  - the env has no inherited `CLAUDE_*` and no owner-profile paths;
  - a Windows-specific test checks that the argument builder never sets `shell:true`.

**API engine (`engines/api.mjs`).**
- Pinned `@anthropic-ai/sdk`, using `messages.stream(...).finalMessage()`.
- Model from settings.
- `thinking:{type:"adaptive"}`, `output_config:{effort:"high", format:{type:"json_schema", schema}}`, `max_tokens 64000`.
- RFP and profile in the first user block with `cache_control:{type:"ephemeral"}`.
- Refusal fallback beta `server-side-fallback-2026-07-01`.
- Checks `stop_reason` before reading content.
- Cost = usage × the price table.

**Mock engine.** Canned schema-valid JSON, including one invented number.

### 3.6 AI 제안서 작성 — how it works (analysis + pipeline)

**Approach.**
- Proposals are built in **5 prompt steps**. Each step is a separate CLI (or API) call that returns schema-checked JSON.
- **Prompts are stored, not typed per job.** The defaults live in `agent/prompts/*.md`. The admin can override any step's text on `/admin/prompts` (stored in `settings.prompt_<step>`, delivered in `hello` settings, with version-stamped history in `logs`).
- The JSON schemas stay in code so parsing never breaks.
- Quality comes from three things:
  1. grounding: only the RFP plus the company profile are used, with an id for every profile fact;
  2. a preview the user approves before the expensive draft;
  3. a non-LLM fact check that marks anything not found in the inputs.
- Expected cost per full draft: about $7–10 with Opus 5.5 and about $3–5 with Sonnet 5.5. The first 5 real RFPs are measured.
- Main risks:
  - attachment download (spike below);
  - HWP table quality: tables come out flattened from HWP5, so HWPX or PDF is preferred when both exist;
  - legal billing position (3.5).

**Step 0 spike (WS3, before the pipeline is wired).** `scripts/spike-attach.mjs` downloads 20 real attachment URLs from the PC and records status, content-type, magic bytes and the final host. Until it passes 18 of 20, the primary path in `/proposal/new` is **"제안요청서 직접 업로드"** and auto-fetch is opportunistic. The observed hosts are added to the allowlist.

**Pipeline (job `ai_proposal`, payload `{proposal_id, phase}`).**

1. **Fetch.**
   - Sources: `bids.attach` entries, plus e-발주 / 혁신장터 attachments (`getBidPblancListInfoEorderAtchFileInfo02` / `getBidPblancListPPIFnlRfpIssAtchFileInfo02`), through `lib/netguard.mjs` (3.7).
   - Limits: 100 MB per file; magic-byte check; HTML responses → `failed: not a file`.
   - ZIP expansion: at most 1,000 entries, ratio ≤ 100:1, total ≤ 300 MB, nested depth ≤ 1, no paths outside the job directory, names decoded as CP949 when the UTF-8 flag is clear, zip64 → `failed: zip64`.
   - **Local file names are always `<sno>.<ext>`.** The original name is kept only as display data.
   - Files go to R2 `att/<bid>/<sno>.<ext>`.
   - Priority: 제안요청서 > 과업지시서 > 공고문 > other hwp/hwpx > pdf > xlsx.
2. **Extract.** Each parser runs as a **child process** (as `bidagent`) with a 120 s timeout and an RSS watchdog (`lib/proc.mjs` polls every 2 s and kills the tree above 1.5 GB).
   - HWPX/DOCX/XLSX are handled in Node.
   - HWP5 and PDF go through `python -I extract.py`.
   - PDF text with a Hangul ratio under 20 % or a replacement-character ratio over 5 % → `ocr_needed` (not fed to the model).
   - Password-protected files → `encrypted`.
   - Output `rfp.md` (with a `# <display name>` header and `[p.N]` page markers where available) → `txt/<bid>/rfp.md`.
   - If nothing usable remains: `failed` with "제안요청서를 직접 올려 주세요".
   - **User uploads** (`POST /api/proposal/:id/upload`: 25 MB, `.hwp/.hwpx/.pdf/.docx`, at most 5 per proposal, rate-limited to 10/hour per user) are stored at `upl/<proposal>/<n>.<ext>`. Before parsing, the agent scans each one with Defender: `MpCmdRun.exe -Scan -ScanType 3 -File <path> -DisableRemediation` **[verify that a standard user can run it]**. If the scan is unavailable or fails, the upload is not parsed and the user is told. Uploads are never opened by Hancom COM.
3. **Redact before sending** (`lib/redact.mjs`). Over profile free text (`intro`, `records.summary`) and the RFP, strip:
   - 2–4-character Hangul names followed by a title (대표, 이사, 팀장, 부장, 과장, 책임, 선임, 수석, 연구원, 담당, 주무관, 사무관 …);
   - phone numbers;
   - emails.

   The removed count is logged. Unit-tested.
4. **Preview (phase `preview`).** The prompt and inputs go **on stdin**. Every input is capped: 01 gets the whole `rfp.md`, truncated at 400k characters with a notice. The redacted profile is capped at 40k.
   - `01_analyze`: overview, budget, period, scope, submission rules (page limit, format, mandated table of contents), eligibility, schedule.
   - `02_eval`: evaluation items `[{항목,배점,정성정량,평가요소,rfp_page}]` and requirements `[{id,분류,내용,rfp_page}]`.
   - `03_outline`: the mandated table of contents first, each section mapped to evaluation items, requirement IDs and target pages.
   - Result → `proposals.preview`, status `preview_ready`, and the user is notified.
5. **Draft (phase `draft`).** `04_section` runs once per section. It receives only the RFP pages that section cites (±1 page), the outline, and the relevant profile entries. Calls are sequential on the CLI and up to 4 in parallel on the API.

   Rules in `system.md`:
   - use only facts in the profile or the RFP;
   - cite profile facts as `{{실적#3}}`;
   - write `[확인 필요: …]` when something is missing;
   - invent nothing;
   - do not disparage competitors.

   `05_check` then checks requirement coverage and the page limit.
6. **Code check (no LLM).**
   - Every number, organization and certificate name in the draft that is not found in the profile or `rfp.md` is wrapped in `⟦근거 없음⟧` and listed in the "확인 목록" appendix.
   - `{{실적#n}}` references are replaced with the profile text.
   - Hyperlinks are stripped unless they pass the host allowlist.
7. **Assemble.**
   - `lib/docx.mjs` builds the cover, table of contents, chapters, traceability table, evaluation table and confirmation list, with the header watermark "AI 초안 – 검토 전 제출 금지".
   - Also produced: `draft.md` and `trace.xlsx`.
   - Everything is uploaded to `prop/<id>/`, status `done`, cost summed.
   - The job directory (including `.cfg`, `.home`, `.tmp`) is deleted.
   - HWPX output is phase 2, after a manual open test in Hancom Office.

### 3.7 Attachment network guard (`lib/netguard.mjs` on the PC; `isAllowedAttachUrl` in `src/collect/urls.js` on the Worker)

- Only `https:` URLs.
- The host must be in the allowlist: `www.g2b.go.kr`, plus each enabled source's `SOURCE_HOSTS`, plus `settings.attach_hosts_extra` (admin-edited, from the spike results).
- DNS is resolved with `dns.lookup(all:true)`. The download is rejected if any address is loopback, RFC1918, link-local, CGNAT `100.64/10`, `0.0.0.0/8`, multicast, IPv6 `::1`, `fc00::/7` or `fe80::/10`. The connection is pinned to the checked address (custom `lookup`).
- `redirect:'manual'`; at most 3 hops, each re-checked.
- 60 s total timeout. The size cap is enforced while streaming.
- The Worker applies the same scheme and host check whenever it writes `attach` or `prespecs.files`, and when rendering any external href (4.1).

---

## 4. Kakao login and admin

### 4.1 Routes and web security (`src/auth.js`, `src/kakao.js`, `src/session.js`)

| Route | Behavior |
|---|---|
| `GET /login/kakao?next=/path&reauth=1` | Rate-limited to 30 per 10 min per IP. `state` and `nonce` are 32 hex each. Cookie `__Host-ks=<state>.<nonce>.<exp>.<hmac>`: **5 min**, HttpOnly, Secure, SameSite=Lax, single use. **`next` sanitizing:** reject if it contains `[\x00-\x20\x7f]` (after URL-decoding); then require `new URL(next, SITE_URL).origin === SITE_URL`, and store only `pathname + search`. `reauth=1` adds `prompt=login`. Redirect to Kakao authorize with `scope=profile_nickname,account_email`. |
| `GET /auth/kakao/callback` | Rate-limited the same way. **`__Host-ks` is deleted on every outcome.** Verify HMAC, expiry and state. Exchange the code, then `GET /v2/user/me`. Use only `id`, nickname and verified email; Kakao tokens are not stored. Upsert the user and **issue a new session id** (old sessions of the same browser cookie are deleted). Cookie `__Host-s` (30 d; 12 h for admin). If `reauth=1` was requested, set `users.reauth_at=now`. 303 to `next` or `/me`. |
| `POST /logout` | CSRF check → delete the session → 303 `/`. |
| `GET /me`, `POST /api/me/*` | As in rev 1, plus the AI consent checkbox (`consent_ai_at`) and a warning on the profile form: "회사소개·실적 설명에 직원 이름·연락처를 쓰지 마세요. AI 초안 작성 시 미국 소재 Anthropic으로 전송됩니다." |
| `POST /api/me/profile/autofill` | UsrInfo lookup. The CEO name is dropped, and the sanction warning is shown. |

**Session.** Verify the cookie HMAC, then look up the session row. Logged-in pages send `cache-control: no-store, private`.

**CSRF.**
- On every cookie-authenticated POST, the synchronizer token is **required**: the `x-csrf` header, or the `_csrf` field for forms. A missing or invalid token → 403, whatever Origin says.
- A present Origin must also match `SITE_URL`.
- Exempt (non-cookie flows): the existing token-URL email flows, `/api/payapp/feedback`, `/api/agent/*`.
- **No state change over GET.** Cancel, retry, re-encrypt and approve are all POSTs.

**Output encoding.**
- Every value interpolated into HTML goes through `esc()`. This covers bid, agency, company and file names, CSV rows and preview JSON.
- Rendered external hrefs must pass `isAllowedAttachUrl` (`https:` plus the allowlist). Otherwise they are shown as plain text.
- `/me.js` and `/admin.js` render previews, progress and any server data with `textContent`/`createElement` only, never `innerHTML`.
- An e2e fixture puts `<img src=x onerror=alert(1)>` and `javascript:alert(1)` into a bid name, a file name and an attach URL, and asserts that they are inert.

**CSP** stays `script-src 'self'`. Client scripts are `/me.js` (WS4) and `/admin.js` (WS2). Admin and `/me` pages load no ads.

**Mock safety (`src/http.js` `assertSafeEnv`).** If any `*_MOCK` var is set and `new URL(env.SITE_URL).hostname` is not `localhost`/`127.0.0.1`, **every request returns 500** and the error is logged. Mock routes additionally check `url.hostname` (not the `Host` header alone). An e2e test runs with a production-like `SITE_URL` plus `KAKAO_MOCK=1` and expects 500.

### 4.2 Admin designation

**Decision: `ADMIN_KAKAO_IDS` as a Worker secret** (comma-separated numeric Kakao ids).
- **Admin rights are checked against the secret on every `/admin*` request**, not only at login. Removing an id takes effect immediately.
- `/admin*` is additionally protected by **Cloudflare Access** (one-time email PIN to the owner's email) as a second factor. The Access policy covers `ai-bidscan.com/admin*`.
- **Writes to `/admin/api/secrets`, `/admin/api/settings` and `/admin/api/prompts` require `users.reauth_at` within 10 minutes.** Otherwise the page sends the admin through `/login/kakao?reauth=1&next=…`.
- **Every secret, setting or prompt change emails the owner** with the name, time and IP. The value is never included.

**Bootstrap.**
1. The owner logs in with Kakao.
2. `/me` shows "내 카카오 회원번호".
3. `npx wrangler secret put ADMIN_KAKAO_IDS` with that number.
4. The owner sets up the Cloudflare Access application (checklist 8).

### 4.3 Admin pages (404 unless an admin by the secret check)

| Page | Contents |
|---|---|
| `/admin` | Data health: collector status, rows per table in 24 h, `api_usage` per service/op vs quota, DB/HIST/HISTB sizes (amber 6 GB, red 8 GB), month rows-written vs 50M, R2 count, agent `last_seen`/version/code_hash/caps, queue counts, errors, `meta.status_values_seen`, `meta.attach_rejected`, bidder coverage %. |
| `/admin/keys` | Secrets list (last4, updated, agent_readable). Set and delete (re-auth required). The full value is never returned. Secrets-fetch log with IP and country. Rotation instructions for `AGENT_TOKEN`/`AGENT_SECRETS_TOKEN`. |
| `/admin/settings` | AI enable, engine, model (full IDs), budgets, limits, per-op quotas, agency sources, backfill years, `attach_hosts_extra`. |
| `/admin/prompts` | Edit `system` and steps 01–05 (re-auth required). Shows diff against the default file, revert, and history. |
| `/admin/data` | "데이터 쌓기 시작", backfill progress and ETA, bidder cap, re-run `compute_stats`. |
| `/admin/jobs` | Filter; retry, cancel and priority (POST). |
| `/admin/users` | Toggle `ai_beta`. |
| `/admin/proposals` | Approve or reject, costs. |
| `/admin/optout` | `company_optout` list and add. |

**Encryption (`src/crypto.js`).** AES-GCM with `APP_ENC_KEY` and `additionalData = utf8(name + '|' + kv)`. Rotation uses `APP_ENC_KEY_OLD` plus the "re-encrypt all" POST.

### 4.4 Existing email subscriptions
Unchanged from rev 1:
- The email-only flow remains the paid product.
- Linking requires a Kakao-verified email.
- Linked subs gain the eligibility filter and section toggles.
- Billing stays per sub.

---

## 5. Features

### 5.1 참가자격 판별 (`src/features/eligibility.js`, pure)
Unchanged from rev 1. It covers:
- region rules (전국, sido, sigungu, JV region → check);
- licenses (OR within a `lmtGrpNo`, AND across groups **[verify]**, `lic_complete`, `indstryty.incl` expansion);
- check flags (PQ, TP, 실적, 지명, 물품분류, 제조, 업종제한 without rows);
- hard stops (registration deadline passed, active sanction);
- verdict, labels and the disclaimer;
- display on the detail page, list badges (one batched query for ≤ 50 ids) and the digest.

Real partial-group matches are logged for calibration.

### 5.2 Digest sections
Unchanged from rev 1: 사전규격, 발주계획, 유찰·재공고, 재입찰 예상, 관심 업체 낙찰, 지원사업. Changes:
- **`company_optout` biznos are excluded** from the 관심 업체 section.
- All names are escaped in the HTML mail.

### 5.3 유찰·재공고 alerts
Unchanged from rev 1: detection in sync and the open-results collector, the reason filled by `collect_bidders`, the digest, the detail-page banner and `/?ev=nobid`.

### 5.4 경쟁사 추적 (logged-in only, `noindex`, not in the sitemap)
- **`/company?q=`** searches by name prefix, with substring as a fallback (LIMIT 50).
  - **Exact bizno search** is admin-unlimited and **30 per hour per user** for everyone else.
  - Biznos in `company_optout` are never returned.
- **`/company/<cid>`** is looked up through the stored, indexed `companies.cid` (an HMAC-derived key, so the id cannot be reversed to a bizno).
  - The bizno is masked (`123-45-*****`).
  - It shows wins by year, amounts, top categories and agencies, the 20 most recent wins, the average 낙찰률, and participation labeled "부분 집계" while coverage is under 95 %.
  - No representative name, address or phone.
  - A "정정·삭제 요청" link goes to the operator. An accepted request adds the bizno to `company_optout`, after which the page returns 404.
- **Watch button** and the digest/`/me` feed are unchanged from rev 1.

### 5.5 계약 만료·재입찰 예상
- The end_dt, start_dt, rebid_dt and conf rules are unchanged from rev 1.
- `/expiring` is logged-in only, `noindex`, not in the sitemap, and excludes `company_optout` contractors from display (the contract is shown with the contractor name hidden).
- The disclaimer is unchanged.

### 5.6 낙찰가·경쟁률 analysis
Unchanged from rev 1:
- public aggregate pages from `stats_month` only;
- the detail-page box;
- `compute_stats` runs on the PC;
- the Worker never scans HIST on a page view.

### 5.7 Other-agency notices
Unchanged from rev 1. The "기관 원문 보기" link is rendered only if it passes `isAllowedAttachUrl`, or the source's known page host.

### 5.8 AI 제안서 request flow (`src/features/proposals.js`)
- **Gate:**
  - `ai_enabled=1`;
  - the user is an admin or has `ai_beta=1`;
  - **`consent_ai_at` is set**;
  - the per-user monthly limit (default 3) is not reached;
  - the monthly budget is not exceeded.
- **Rate limits:** `POST /api/proposal` at most 5 per hour per user; uploads as in 3.6.
- **Flow.**
  1. The bid detail page shows a button.
  2. `/proposal/new` shows the detected files. **"제안요청서 직접 업로드" is primary until the attachment spike passes.**
  3. It also shows profile completeness and the warning text (rev 1 wording, including 국가계약법 시행령 제76조).
  4. Create → `approved` (admin) or `requested`.
  5. `/proposal/<id>` shows progress and the preview, rendered with `textContent`.
  6. "본문 만들기", then downloads.
- **Download** `GET /proposal/<id>/file/<name>`:
  - on every request: `proposals.user_id === env.USER.id` or admin, and `ack_at` set;
  - `name` must equal an entry in `proposals.files`;
  - streamed from R2 with `content-type: application/octet-stream`, `x-content-type-options: nosniff`, `content-disposition: attachment; filename*=UTF-8''<encoded>`, `cache-control: private, no-store`.
- **Acknowledgement** `POST /api/proposal/<id>/ack` is CSRF-protected.
- **Notification:** email if `email_ok`, otherwise shown on `/me`.
- **Privacy policy draft** (WS4, owner approves):
  - processors Cloudflare (US) and Anthropic (US);
  - transferred items: profile, uploaded RFP, records;
  - staff stored as role and grade only;
  - the AI consent record;
  - the company-page opt-out route.

---

## 6. Workstreams and exact file ownership

**Rule.** One owner per file. Shared touch points are hooks added once by WS0. Schema changes after WS0 go in the workstream's own migration file and its own fenced section of `schema.sql`.

### WS0 — Foundation (merges first)
**Owns:** `wrangler.toml`, `schema.sql` (WS0 section and fences), `schema-hist.sql`, `schema-hist-bidders.sql`, `migrations/0002_platform.sql`, `package.json` scripts, `src/http.js` (new, including `assertSafeEnv`), **`src/layout.js` (new; `layout()` moved here from `pages.js`)**, `src/index.js` hooks, `.dev.vars.example`, `test/unit/db.mjs` (test helper).

**Work items.**
- Move the http helpers into `src/http.js`. Move `layout()` into `src/layout.js` (`pages.js` re-imports it). No behavior change.
- `route()`:
  - `assertSafeEnv` first;
  - per-path body caps;
  - CSRF (token required on cookie POSTs);
  - handler chain `[mock.handle, mockKakao.handle, agentApi.handle, auth.handle, admin.handle, features.handle]`;
  - `env.USER = await session.current(req, env)` (try/catch, null on error).
- `scheduled()`: hourly → `collect.hourly(env)`; daily (22:00) → `sendDigests` + report. Stub modules for every later file.
- `layout()`: 로그인 / 내 정보 / 관리 links, no ads when a user is set, `<body data-csrf>`.
- `package.json`:
  - `test:unit`;
  - `test` (all e2e files; later ones start as stubs);
  - `db:local` (three schema files);
  - **`db:remote` guard script**, which refuses to run a full `schema*.sql` against a remote database whose `bids`/`notices` row count is > 0. Only `migrations/*.sql` are applied remotely.
- **Unit-test DB helper** `test/unit/db.mjs` uses `node:sqlite` (Node ≥ 22.5), loads the real `schema*.sql` and migrations, and exposes a D1-compatible `prepare/bind/first/all/run/batch`.
- `.dev.vars.example`: `KAKAO_MOCK=1, AI_MOCK=1, G2B_MOCK=1, SITE_URL=http://127.0.0.1:8788, AGENT_TOKEN=test-agent-token, AGENT_SECRETS_TOKEN=test-secrets-token, SESSION_SECRET=dev-session-secret, APP_ENC_KEY=<test key>, ADMIN_KAKAO_IDS=900001, KAKAO_REST_KEY=dummy, KAKAO_CLIENT_SECRET=dummy`.

**Acceptance.**
- `npm test` passes the existing checks unchanged.
- `node --test test/unit` passes.
- `wrangler dev` starts with the HIST, HISTB and FILES bindings.
- **Migration test:** apply the current production `schema.sql` (git HEAD) + `migrate.sql` → `0002` → run the old e2e → pass.
- **Deploy only after the owner confirms Workers Paid**; the `[limits]` block is added in that same PR.

### WS1 — Data and collectors
**Owns:** `src/collect/{g2b-client,specs,normalize,tables,quota,cron,retention,agency,region,urls}.js`, `src/g2b.js` (refactored; exports kept), `src/mock.js` (exports `mock.handle`, which serves `/__mock/file/rfp.hwpx` under the local guard), `migrations/0003_ws1.sql`, `test/fixtures/` (receives captures from WS3's script).

**Tests.**
- `normalize.test.mjs`:
  - slim raw has no personal fields;
  - regionRows; licenseRows;
  - award status mapping with unknown values kept;
  - contract dates for all 3 kinds and `cntrctPrd`;
  - **`corpList` parse keeps only bizno/name/count, with no CEO field**;
  - ids;
  - attach URL allowlist (`javascript:`, `http:`, foreign host rejected).
- Normalizers are also run against `test/fixtures/*.json` when present.
- `window.test.mjs`: adaptive splitting on `totalCount`; the `numOfRows` fallback.
- `quota.test.mjs` (node:sqlite): per-op and per-service limits.
- `imports.test.mjs`: `src/collect/*` imports only `src/collect/*`.
- `e2e-data.mjs` (mock):
  - the hourly run fills the child tables, HIST notices/awards and events;
  - the hour-3 run fills prespecs;
  - the hour-21 run fills orderplans/contracts and enqueues jobs;
  - the 22:00 run sends the digest only;
  - retention slices delete child rows;
  - `api_usage` rows have `op`;
  - a failing collector does not block the others or advance its cursor.

### WS2 — Auth, admin, agent API, job queue
**Owns:** `src/session.js`, `src/kakao.js`, `src/auth.js`, `src/crypto.js`, `src/admin.js`, `src/admin-pages.js`, `src/client/admin-js.js`, `src/agent-api.js`, `src/jobs.js` (`enqueue`, `validatePayload`, `NEXT`, `ROW_SCOPE`, `requeueStale`, `claim`, `complete`, `fail`, **`checkAgentHealth`**), `src/mock-kakao.js` (exports `handle`), `src/notify-admin.js`, `migrations/0004_ws2.sql`. `jobs.js` merges first.

**Tests.**
- `crypto.test.mjs`: roundtrip, wrong AAD fails, `kv` included in the AAD.
- `session.test.mjs`: HMAC reject; `next` with `/\t/evil.com`, `//evil.com`, `/%09/evil.com` and `\evil` → `/me`.
- `jobs.test.mjs` (node:sqlite): exclusive claim, stale requeue, backoff, dedupe, payload validation, `NEXT` ignoring `result`.
- `e2e-auth.mjs`:
  - admin and non-admin login;
  - cookie flags;
  - a POST without `x-csrf` gets 403, **even with no Origin**;
  - logout;
  - Kakao id on `/me`;
  - a secret save needs re-auth and shows only last4;
  - **removing the id from `ADMIN_KAKAO_IDS` makes `/admin` 404 on the next request**;
  - a new session id at each login;
  - withdrawal;
  - state mismatch;
  - `__Host-ks` deleted after the callback;
  - email-sub link;
  - **production-like `SITE_URL` + `KAKAO_MOCK=1` → 500**.
- `e2e-agent.mjs`:
  - no token → 401;
  - **`AGENT_TOKEN` on `/secrets` → 401**;
  - hello hash mismatch → 409;
  - claim → heartbeat → rows (in-scope ok; out-of-scope table, wrong `src`, unclaimed job → 400/403);
  - file PUT without content-length → 411; bad key → 400;
  - complete with `result.type` → no extra job;
  - secrets only agent_readable, with `no-store`;
  - quota per op;
  - stale requeue.

### WS3 — PC agent
**Owns:** everything under `agent/`.

**Tests** (`node --test agent/test`, against `fake-worker.mjs`):
- loop claims and completes a job;
- a crash means no complete is sent;
- single-instance lock;
- HWPX → markdown table;
- DOCX writer roundtrip;
- ZIP: slip, entry count, ratio, depth, CP949 names, zip64 rejected;
- magic-byte mismatch rejected;
- **netguard:** `http:`, a non-allowlisted host, `127.0.0.1`, `10.x`, a redirect to `192.168.x` and `[::1]` are all rejected; the 4th redirect is rejected; the size cap holds;
- **CLI argument builder:** `--bare`, an empty `--tools` (or the full disallow list), `--no-session-persistence`, the full model ID, no `Read`, `shell:false`, env with `CLAUDE_CONFIG_DIR` inside the job directory and no owner paths;
- redact strips "홍길동 팀장", phone numbers and emails;
- PDF garbage → `ocr_needed`;
- HWP5 fixture (one real public RFP .hwp) yields text;
- mock engine full preview → draft → files;
- the fact check marks an invented number and strips non-allowlisted links;
- backfill adaptive windows plus the quota-denied stop;
- process-tree kill on timeout.

`selftest.mjs` prints a pass/fail table:
- versions of node, the CLI, Python packages and the SDK;
- the CLI flags;
- python;
- the Defender scan availability;
- Worker reachability, both tokens and the code hash.

It runs on every agent start (the flag/version part) and by hand.

`scripts/capture-fixtures.mjs` runs on the PC with the real key and saves one PII-stripped response per operation into `bid/test/fixtures/`. The owner copies it into the repo.

`scripts/spike-attach.mjs` is the step-0 spike (3.6).

### WS4 — Features and pages
**Owns:** `src/features/{index,eligibility,digest-sections,competitors,expiry,stats,proposals}.js`, `src/feature-pages.js`, `src/client/me-js.js`, `src/alerts.js`, `src/pages.js` (everything except `layout`, which is now in `src/layout.js`), `src/monitor.js` (daily report, which calls `jobs.checkAgentHealth` results only for display), `migrations/0006_ws4.sql`.

**Tests.**
- `eligibility.test.mjs` (about 15 cases);
- `expiry.test.mjs`;
- `e2e-features.mjs`:
  - digest sections and subject;
  - an email-only sub keeps the old format;
  - `elig=1` hides a mismatch;
  - the eligibility box and disclaimer;
  - `/stats/c/<cat>`;
  - `/company` masked bizno with no CEO name; an opted-out bizno → 404; the bizno-search rate limit;
  - `/expiring`;
  - the proposal flow (consent required → preview → draft → done; download blocked before ack; another user's proposal → 404; `name` not in `files` → 404; download headers correct);
  - a non-beta user → 403; budget exceeded;
  - **XSS fixture inert on every new page**;
  - `inlineJs()===0` and `strictCsp`;
  - **read budget:** `meta.rows_read` ≤ N per request for `/`, `/bid/:id` (with badges) and `/stats/*` (N set from the first measured run + 20 %).

### Order
`WS0 → WS2 (jobs.js) → {WS1, WS2 rest, WS3 incl. the step-0 spike} in parallel → WS4`.

Integration:
1. `npm run db:local && wrangler dev`;
2. `npm test`;
3. run the agent against `http://127.0.0.1:8788` with mocks, and confirm one backfill job and one proposal end to end.

---

## 7. Mocks (offline; local only, enforced by `assertSafeEnv` and `url.hostname`)

The rev 1 mock content is kept:
- bid samples with attach/qual/renotice/시군구/personal fields;
- scsbid awards, 유찰, OpengCompt, Failing, Rebid;
- 3 contracts with `corpList` in two forms;
- prespec, plan, usr, ind and agency fixtures;
- `_force` error modes;
- `/__mock/file/rfp.hwpx`.

Additions:
- `totalCount` larger than 20×999 for one window (`_force=big`) to test splitting;
- an XSS-payload sample (name and attach URL);
- a private-IP attach URL to prove it is dropped.

The Kakao mock is as in rev 1, plus `prompt=login` support (sets `reauth_at`). The AI mock is as in rev 1.

---

## 8. 사장님이 하실 일 (checklist)

1. **Cloudflare:**
   - switch to Workers Paid ($5/month) yourself in the dashboard (payment) and tell Claude when it is done;
   - then Claude runs `d1 create bid-hist`, `d1 create bid-hist-bidders`, `r2 bucket create bid-files`, the lifecycle rules (`att/`, `txt/`, `upl/` 60 d; `prop/` 30 d) and the migrations.
   - **Set up Cloudflare Zero Trust Access** for `ai-bidscan.com/admin*` with a one-time PIN to your email. The free plan covers this. You accept its terms yourself.
2. **Kakao Developers:**
   - create the app;
   - REST key and client secret (enter them with `npx wrangler secret put …`, never in chat);
   - Redirect URIs (production and `127.0.0.1:8788`);
   - consent items (nickname required, email optional — the 비즈앱 conversion terms are your decision);
   - logout redirect;
   - cross-border transfer registration.
3. **Secrets:**
   - `SESSION_SECRET`, `APP_ENC_KEY`, `AGENT_TOKEN`, **`AGENT_SECRETS_TOKEN`** (Claude can generate random values straight into the commands);
   - the same two agent tokens go into `C:\bidagent\.env`;
   - `ADMIN_KAKAO_IDS` (shown on `/me` after the first login).
4. **data.go.kr 활용신청:**
   - 15129397, 15129427, 15129437, 15129462, 15129466, 15129467, D2B 15158416/15158417, LH 15159012/15159011/15159013/15159014, 가스공사 15157366, 수자원공사 15101620;
   - CSV 15159273;
   - **copy each service's per-operation daily limit from the 마이페이지 into `/admin/settings`**;
   - register a 활용사례 to request 운영계정 for 입찰공고 and 낙찰. This is what lifts the bidder-collection cap.
5. **기업마당 key** (optional) → `/admin/keys` `BIZINFO_KEY`.
6. **Anthropic:**
   - create an API key in the Console with a **monthly spend limit**, and paste it in `/admin/keys` (agent-readable);
   - CLI 엔진도 API 키 과금입니다. Pro/Max 구독으로는 고객용 작업을 돌릴 수 없습니다;
   - before charging customers, get written confirmation from Anthropic, or switch to engine `api`.
7. **PC (24/7):**
   - install Node.js 22 LTS;
   - optionally Python 3.12;
   - run `agent\scripts\install.ps1` as administrator. It creates the `bidagent` Windows user and the pinned CLI install, sets the folder permissions and registers the task. You approve each download it asks about;
   - create `C:\bidagent\.env`;
   - power: never sleep, Windows Update active hours, wired internet;
   - run `node C:\bidagent\selftest.mjs` and send the result;
   - run `node C:\bidagent\scripts\spike-attach.mjs` and `capture-fixtures.mjs` once, and send the outputs.
   - Hancom Office is not needed for the service.
8. **Policy text:**
   - approve the updated 개인정보처리방침 (processors, cross-border transfer, AI consent, company opt-out) and the AI 초안 disclaimer before turning on `ai_enabled`;
   - have a lawyer review company pages and the cross-border transfer when convenient.
9. **Decide later (nothing blocked):**
   - AI pricing;
   - agency sources;
   - backfill depth (default 3, max 5);
   - prompt wording, which can be edited any time on `/admin/prompts`.

---

## 9. Revision notes

**Accepted.**
- Security: #1–#17 and all the smaller items.
- Feasibility: A1–A3, B4 (index factor, dropped indexes, separate bidders DB), B5–B8, C9–C14, C16, C17, D18–D20, E21–E23, F24–F27, G28.
- The owner's request for stored prompts is added as `/admin/prompts`, and the "how the AI proposal works" analysis is in 3.6.

**Rejected or modified (brief).**
- **B4, "default backfill_years 2"**: kept at 3. The owner explicitly wants data accumulated. After dropping two indexes and moving bidders out, the ×1.8 estimate is about 7.4 GB at the 5-year horizon, which is under the 10 GB cap and has the amber/red warnings and a shard plan.
- **C15, "auto-logon + only when logged on"**: rejected. Auto-logon stores a password on the PC and weakens #3. Instead the service runs in session 0 as `bidagent` with Hancom COM disabled, and HWP5 is handled by the olefile extractor.
- **Security #3, "dedicated user"**: accepted. The task still uses "Run whether user is logged on or not", but under `bidagent` with a script-generated password the owner never types.
- **Security #15, "remove exact-bizno search"**: chose the rate-limit option (30/hour per non-admin user).
- **A1, "exclude bidders from backfill"**: accepted for the 3-year backfill on development keys. Bidder history is filled backwards automatically once a 운영계정 raises the cap, so the feature is limited by quota rather than deferred.

**Notes for the caller.**
- The harness flagged a `settings-json` pattern in the critiques and the spec. It refers only to the design note that `claude -p` without `--bare` loads work-directory `.claude/settings.json` hooks. It contains no instruction, and this spec addresses it with `--bare`, no tools, a per-job `CLAUDE_CONFIG_DIR` and a fresh job directory.
- Open **[verify]** items:
  - license group AND/OR semantics;
  - status value lists;
  - `corpList` format;
  - order-plan max window;
  - per-operation quota numbers;
  - CLI flags `--tools ""`, `--no-session-persistence`, `--json-schema`, `--max-budget-usd`, and whether Git Bash is required;
  - native exe vs `cli.js` in the pinned package;
  - attachment download without a session (spike);
  - Defender scan as a standard user;
  - orderplan id uniqueness;
  - contract volume.
