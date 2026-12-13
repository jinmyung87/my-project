// PC 로컬 사본 (node:sqlite). 백필·투찰업체 수집 때 보낸 행을 여기에도 둔다.
// compute_stats 는 Worker 의 HIST 를 읽지 않고 (읽기 API 가 없다) 이 사본으로 월별 통계와 업체 요약을 만든다.
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";

let DatabaseSync = null;
export async function sqliteAvailable() {
  if (DatabaseSync) return true;
  try { ({ DatabaseSync } = await import("node:sqlite")); return true; } catch { return false; }
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS notices (id TEXT PRIMARY KEY, kind TEXT, org_cd TEXT, category TEXT, ntce_dt TEXT);
CREATE TABLE IF NOT EXISTS awards (id TEXT PRIMARY KEY, no TEXT, ord TEXT, kind TEXT, org_cd TEXT, org TEXT, category TEXT, openg_dt TEXT,
  prtcpt_n INTEGER, winner_bizno TEXT, winner_nm TEXT, amt INTEGER, rate REAL, status TEXT);
CREATE INDEX IF NOT EXISTS idx_m_awards_open ON awards(openg_dt);
CREATE TABLE IF NOT EXISTS bidders (no TEXT, ord TEXT, rbid TEXT, rank INTEGER, bizno TEXT, nm TEXT, amt INTEGER, rate REAL, PRIMARY KEY (no, ord, rbid, rank));
CREATE INDEX IF NOT EXISTS idx_m_bidders_biz ON bidders(bizno);
CREATE TABLE IF NOT EXISTS months (svc TEXT, ym TEXT, at TEXT, PRIMARY KEY (svc, ym));
CREATE TABLE IF NOT EXISTS sent (tbl TEXT, k TEXT, h TEXT, PRIMARY KEY (tbl, k));
`;

const STATUS_RANK = { other: 0, opened: 1, rebid: 2, nobid: 3, canceled: 3, awarded: 4 };

export class Mirror {
  constructor(file) {
    if (!DatabaseSync) throw new Error("node:sqlite 를 쓸 수 없습니다 (Node 22.5 이상 필요)");
    if (file !== ":memory:") mkdirSync(dirname(file), { recursive: true });
    this.db = new DatabaseSync(file);
    this.db.exec("PRAGMA journal_mode=WAL;" + SCHEMA);
  }
  close() { try { this.db.close(); } catch {} }

  tx(fn) {
    this.db.exec("BEGIN");
    try { const r = fn(); this.db.exec("COMMIT"); return r; } catch (e) { this.db.exec("ROLLBACK"); throw e; }
  }

  putNotices(rows) {
    const st = this.db.prepare("INSERT INTO notices (id,kind,org_cd,category,ntce_dt) VALUES (?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET kind=excluded.kind, org_cd=excluded.org_cd, category=excluded.category, ntce_dt=excluded.ntce_dt");
    this.tx(() => { for (const r of rows) st.run(r.id, r.kind, r.org_cd || "", r.category || "", r.ntce_dt || ""); });
  }

  putAwards(rows) {
    const get = this.db.prepare("SELECT status, category, winner_bizno, amt, rate FROM awards WHERE id=?");
    const st = this.db.prepare(`INSERT INTO awards (id,no,ord,kind,org_cd,org,category,openg_dt,prtcpt_n,winner_bizno,winner_nm,amt,rate,status)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET org_cd=excluded.org_cd, org=excluded.org, openg_dt=excluded.openg_dt,
      prtcpt_n=COALESCE(excluded.prtcpt_n, awards.prtcpt_n), category=CASE WHEN excluded.category<>'' THEN excluded.category ELSE awards.category END,
      winner_bizno=CASE WHEN excluded.winner_bizno<>'' THEN excluded.winner_bizno ELSE awards.winner_bizno END,
      winner_nm=CASE WHEN excluded.winner_nm<>'' THEN excluded.winner_nm ELSE awards.winner_nm END,
      amt=COALESCE(excluded.amt, awards.amt), rate=COALESCE(excluded.rate, awards.rate), status=excluded.status`);
    this.tx(() => {
      for (const r of rows) {
        const old = get.get(r.id);
        // 상태는 앞으로만 간다 (낙찰 > 유찰 > 재입찰 > 개찰)
        const status = old && (STATUS_RANK[old.status] ?? 0) > (STATUS_RANK[r.status] ?? 0) ? old.status : r.status;
        st.run(r.id, r.no, r.ord, r.kind, r.org_cd || "", r.org || "", r.category || "", r.openg_dt || "", r.prtcpt_n ?? null,
          r.winner_bizno || "", r.winner_nm || "", r.amt ?? null, r.rate ?? null, status);
      }
    });
  }

  putBidders(rows) {
    const st = this.db.prepare("INSERT OR REPLACE INTO bidders (no,ord,rbid,rank,bizno,nm,amt,rate) VALUES (?,?,?,?,?,?,?,?)");
    this.tx(() => { for (const r of rows) st.run(r.no, r.ord, r.rbid, r.rank, r.bizno, r.nm, r.amt ?? null, r.rate ?? null); });
  }

  markMonth(svc, ym, at = new Date().toISOString()) {
    this.db.prepare("INSERT INTO months (svc, ym, at) VALUES (?,?,?) ON CONFLICT(svc, ym) DO UPDATE SET at=excluded.at").run(svc, ym, at);
  }
  monthAt(svc, ym) { return this.db.prepare("SELECT at FROM months WHERE svc=? AND ym=?").get(svc, ym)?.at || null; }

  /** 월 통계 행 (HIST stats_month 모양) */
  statsMonth(ym) {
    const like = `${ym}%`;
    const out = [];
    const pct = (arr, p) => { if (!arr.length) return null; const i = (arr.length - 1) * p; const lo = Math.floor(i), hi = Math.ceil(i); return +(arr[lo] + (arr[hi] - arr[lo]) * (i - lo)).toFixed(3); };
    const dims = [["all", "'*'"], ["org", "org_cd"], ["cat", "category"]];
    for (const [dim, keyExpr] of dims) {
      const nrows = this.db.prepare(`SELECT ${keyExpr} AS key, kind, COUNT(*) AS n FROM notices WHERE ntce_dt LIKE ? AND ${keyExpr} <> '' GROUP BY 1,2`).all(like);
      const arows = this.db.prepare(`SELECT ${keyExpr} AS key, kind, status, rate, prtcpt_n, amt FROM awards WHERE openg_dt LIKE ? AND ${keyExpr} <> ''`).all(like);
      const map = new Map();
      const slot = (key, kind) => {
        const k = `${key}\u0000${kind}`;
        if (!map.has(k)) map.set(k, { dim, key, ym, kind, notices: 0, awards: 0, nobids: 0, rates: [], prt: [], sum_amt: 0 });
        return map.get(k);
      };
      for (const r of nrows) slot(r.key, r.kind).notices += r.n;
      for (const r of arows) {
        const s = slot(r.key, r.kind);
        if (r.status === "awarded") { s.awards++; if (r.rate > 0 && r.rate < 200) s.rates.push(r.rate); s.sum_amt += r.amt || 0; }
        if (r.status === "nobid") s.nobids++;
        if (r.prtcpt_n > 0) s.prt.push(r.prtcpt_n);
      }
      for (const s of map.values()) {
        const rates = s.rates.sort((a, b) => a - b);
        out.push({
          dim: s.dim, key: String(s.key).slice(0, 120), ym: s.ym, kind: s.kind, notices: s.notices, awards: s.awards, nobids: s.nobids,
          avg_rate: rates.length ? +(rates.reduce((a, b) => a + b, 0) / rates.length).toFixed(3) : null,
          p25: pct(rates, 0.25), p50: pct(rates, 0.5), p75: pct(rates, 0.75),
          avg_prtcpt: s.prt.length ? +(s.prt.reduce((a, b) => a + b, 0) / s.prt.length).toFixed(2) : null, sum_amt: s.sum_amt,
        });
      }
    }
    return out;
  }

  /** 업체 요약 (HIST companies 모양, cid 는 Worker 가 채운다) */
  companies(biznos, now) {
    const out = [];
    const win = this.db.prepare("SELECT winner_nm AS nm, COUNT(*) AS wins, COALESCE(SUM(amt),0) AS win_amt, MAX(openg_dt) AS last_win FROM awards WHERE winner_bizno=? AND status='awarded'");
    const cat = this.db.prepare("SELECT category, COUNT(*) AS n FROM awards WHERE winner_bizno=? AND status='awarded' AND category<>'' GROUP BY category ORDER BY n DESC LIMIT 1");
    const tries = this.db.prepare("SELECT COUNT(DISTINCT no || '-' || ord) AS n, MAX(nm) AS nm FROM bidders WHERE bizno=?");
    for (const b of biznos) {
      if (!b) continue;
      const w = win.get(b), t = tries.get(b);
      const nm = w?.nm || t?.nm || "";
      if (!nm) continue;
      out.push({ bizno: b, nm: nm.slice(0, 120), wins: w?.wins || 0, tries: Math.max(t?.n || 0, w?.wins || 0), win_amt: w?.win_amt || 0,
        last_win: (w?.last_win || "").slice(0, 10), top_cat: (cat.get(b)?.category || "").slice(0, 120), updated_at: now });
    }
    return out;
  }

  /** 기관-업체 집중도 계산용 낙찰 행 (since 'YYYY-MM-DD' 이후 개찰, 낙찰만) */
  awardsSince(since) {
    return this.db.prepare("SELECT org_cd, org, kind, winner_bizno, winner_nm, prtcpt_n, rate, amt, openg_dt, status FROM awards WHERE status='awarded' AND openg_dt >= ? AND org_cd <> '' AND winner_bizno <> ''").all(since);
  }

  /** 발주기관 분석용 개찰 결과 (since 이후, 낙찰·유찰 모두, 기관 코드 있는 것) */
  orgAwardsSince(since) {
    return this.db.prepare("SELECT org_cd, org, kind, status, winner_bizno, winner_nm, prtcpt_n, amt, openg_dt FROM awards WHERE openg_dt >= ? AND org_cd <> '' AND status IN ('awarded','nobid')").all(since);
  }

  /** 서버에 이미 보낸 줄의 해시 (바뀐 줄만 보내려고 PC 에 기억한다) → Map(key → hash) */
  sentMap(tbl) {
    return new Map(this.db.prepare("SELECT k, h FROM sent WHERE tbl=?").all(tbl).map((r) => [r.k, r.h]));
  }

  /** marks: [[key, hash|null]] (null 이면 기록을 지운다) */
  markSent(tbl, marks) {
    const up = this.db.prepare("INSERT INTO sent (tbl, k, h) VALUES (?, ?, ?) ON CONFLICT(tbl, k) DO UPDATE SET h=excluded.h");
    const del = this.db.prepare("DELETE FROM sent WHERE tbl=? AND k=?");
    this.tx(() => { for (const [k, h] of marks) h == null ? del.run(tbl, k) : up.run(tbl, k, h); });
  }

  biznosForMonth(ym) {
    const like = `${ym}%`;
    const a = this.db.prepare("SELECT DISTINCT winner_bizno AS b FROM awards WHERE openg_dt LIKE ? AND winner_bizno<>''").all(like).map((r) => r.b);
    return [...new Set(a)];
  }
}
