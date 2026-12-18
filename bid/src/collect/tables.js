// [WS1] 테이블별 멱등 upsert (명세 2.4). Worker 수집기와 POST /api/agent/rows 가 함께 쓴다. src/collect 만 import 한다.
// - 표마다 { db, pk, cols, update, coalesce, mode }. 행에 들어 있는 열만 쓴다 (없는 열은 건드리지 않는다).
// - first_seen 은 처음 넣을 때만 쓴다. awards.status 는 앞으로만 간다. bid_events 는 처음 값을 지키고 빈 detail 만 채운다.
// - 값은 형식·길이를 정리하고, 첨부 주소(attach·files·attachments.url)는 허용 목록을 다시 확인한다.
// - D1 batch 한 번에 200문장까지. 바인딩이 없으면 쓰지 않고 { missing:true } 를 돌려준다 (기능 꺼짐).
import { isAllowedAttachUrl, filterAttach } from "./urls.js";
import { STATUS_RANK, licHash } from "./normalize.js";

const TXT = "t", INT = "i", REAL = "r", JSONA = "j";
const kstNow = (d = new Date()) => new Date(d.getTime() + 9 * 3600e3).toISOString().slice(0, 19).replace("T", " ");

// 열 정의: 이름 → [형식, 최대 길이]
const C = (type, max = 300) => [type, max];
const BID_COLS = {
  id: C(TXT, 80), no: C(TXT, 60), ord: C(TXT, 5), kind: C(TXT, 10), name: C(TXT, 300), org: C(TXT, 120), dminstt: C(TXT, 120),
  ntce_kind: C(TXT, 40), contract_method: C(TXT, 60), award_method: C(TXT, 120), presmpt: C(INT), budget: C(INT), lwlt_rate: C(REAL),
  category: C(TXT, 120), ntce_dt: C(TXT, 20), clse_dt: C(TXT, 20), openg_dt: C(TXT, 20), url: C(TXT, 500), regions: C(TXT, 300), licenses: C(TXT, 300),
  raw: C(TXT, 8000), first_seen: C(TXT, 20), updated_at: C(TXT, 30), src: C(TXT, 10), attach: C(JSONA, 6000), re_ntce: C(INT), bef_no: C(TXT, 40),
  bf_spec_no: C(TXT, 40), plan_no: C(TXT, 60), org_cd: C(TXT, 20), qual: C(TXT, 2000), lic_hash: C(TXT, 40),
};

export const TABLES = Object.freeze({
  bids: { db: "DB", pk: ["id"], cols: BID_COLS, stamp: "kst", required: { name: "(공고명 없음)", kind: "기타", no: "", ord: "000" },
    // 예전 sync 와 같이 공고번호·기관·공고일시는 처음 값을 둔다
    noUpdate: ["id", "no", "ord", "kind", "org", "dminstt", "ntce_dt", "first_seen", "src", "lic_hash"] },
  prespecs: { db: "DB", pk: ["id"], stamp: "kst", noUpdate: ["id", "first_seen"], required: { name: "(사업명 없음)", kind: "기타" },
    cols: { id: C(TXT, 40), kind: C(TXT, 10), name: C(TXT, 300), org: C(TXT, 120), dminstt: C(TXT, 120), org_cd: C(TXT, 20), budget: C(INT), rcpt_dt: C(TXT, 20),
      opnin_clse_dt: C(TXT, 20), sw: C(INT), files: C(JSONA, 3000), bid_nos: C(TXT, 300), first_seen: C(TXT, 20), updated_at: C(TXT, 30) } },
  orderplans: { db: "DB", pk: ["id"], stamp: "kst", noUpdate: ["id", "first_seen"], required: { name: "(사업명 없음)", kind: "기타" },
    cols: { id: C(TXT, 80), kind: C(TXT, 10), name: C(TXT, 300), org: C(TXT, 120), org_cd: C(TXT, 20), dept: C(TXT, 120), order_ym: C(TXT, 7), amount: C(INT),
      method: C(TXT, 60), cntrct_mthd: C(TXT, 60), rgn: C(TXT, 60), posted: C(INT), bid_nos: C(TXT, 300), ntice_dt: C(TXT, 20), first_seen: C(TXT, 20), updated_at: C(TXT, 30) } },
  bid_events: { db: "DB", pk: ["bid_id", "type"], stamp: "iso", mode: "event",
    cols: { bid_id: C(TXT, 80), type: C(TXT, 20), at: C(TXT, 30), ref: C(TXT, 60), detail: C(TXT, 1000) } }, // detail: change 사건은 전후 비교 JSON (collect/diff.js, 1000자 이내)
  bid_licenses: { db: "DB", pk: ["bid_id", "grp", "sno"], cols: { bid_id: C(TXT, 80), grp: C(TXT, 10), sno: C(TXT, 10), name: C(TXT, 200), permit: C(TXT, 500) } },
  bid_regions: { db: "DB", pk: ["bid_id", "sno"], cols: { bid_id: C(TXT, 80), sno: C(TXT, 10), raw: C(TXT, 100), sido: C(TXT, 10), sigungu: C(TXT, 40) } },
  attachments: { db: "DB", pk: ["bid_id", "sno"], stamp: "iso", coalesce: ["size", "sha256", "file_key", "text_key", "chars", "ext"],
    cols: { bid_id: C(TXT, 80), sno: C(INT), name: C(TXT, 200), url: C(TXT, 1000), ext: C(TXT, 10), size: C(INT), sha256: C(TXT, 64), file_key: C(TXT, 120),
      text_key: C(TXT, 120), chars: C(INT), status: C(TXT, 20), error: C(TXT, 300), updated_at: C(TXT, 30) } },
  notices: { db: "HIST", pk: ["id"], coalesce: ["sido", "org_cd", "category"],
    cols: { id: C(TXT, 80), no: C(TXT, 60), kind: C(TXT, 10), name: C(TXT, 300), org_cd: C(TXT, 20), org: C(TXT, 120), category: C(TXT, 120), presmpt: C(INT),
      budget: C(INT), contract_method: C(TXT, 60), award_method: C(TXT, 120), lwlt_rate: C(REAL), ntce_dt: C(TXT, 20), sido: C(TXT, 10), src: C(TXT, 10) },
    required: { name: "(공고명 없음)", kind: "기타", no: "", ntce_dt: "" } },
  awards: { db: "HIST", pk: ["id"], stamp: "iso", mode: "award",
    coalesce: ["name", "org_cd", "org", "category", "presmpt", "openg_dt", "prtcpt_n", "winner_bizno", "winner_nm", "amt", "rate", "reason"],
    cols: { id: C(TXT, 100), no: C(TXT, 60), ord: C(TXT, 5), kind: C(TXT, 10), name: C(TXT, 300), org_cd: C(TXT, 20), org: C(TXT, 120), category: C(TXT, 120),
      presmpt: C(INT), openg_dt: C(TXT, 20), prtcpt_n: C(INT), winner_bizno: C(TXT, 10), winner_nm: C(TXT, 120), amt: C(INT), rate: C(REAL),
      status: C(TXT, 12), status_raw: C(TXT, 40), reason: C(TXT, 300), src: C(TXT, 10), updated_at: C(TXT, 30) },
    required: { no: "", ord: "000", kind: "기타", status: "unknown" } },
  contracts: { db: "HIST", pk: ["id"], stamp: "iso",
    cols: { id: C(TXT, 80), kind: C(TXT, 10), name: C(TXT, 300), org_cd: C(TXT, 20), org: C(TXT, 120), ntce_no: C(TXT, 40), amount: C(INT), cncls_dt: C(TXT, 10),
      start_dt: C(TXT, 10), end_dt: C(TXT, 10), period_raw: C(TXT, 120), lngtrm: C(TXT, 20), method: C(TXT, 60), corp_bizno: C(TXT, 10), corp_nm: C(TXT, 120),
      corp_n: C(INT), rebid_dt: C(TXT, 10), conf: C(TXT, 6), updated_at: C(TXT, 30) },
    required: { name: "(계약명 없음)", kind: "기타" } },
  companies: { db: "HIST", pk: ["bizno"], stamp: "iso",
    cols: { bizno: C(TXT, 10), cid: C(TXT, 16), nm: C(TXT, 120), wins: C(INT), tries: C(INT), win_amt: C(INT), last_win: C(TXT, 20), top_cat: C(TXT, 120), updated_at: C(TXT, 30) },
    required: { nm: "" } },
  stats_month: { db: "HIST", pk: ["dim", "key", "ym", "kind"],
    cols: { dim: C(TXT, 10), key: C(TXT, 120), ym: C(TXT, 7), kind: C(TXT, 10), notices: C(INT), awards: C(INT), nobids: C(INT), avg_rate: C(REAL), p25: C(REAL),
      p50: C(REAL), p75: C(REAL), avg_prtcpt: C(REAL), sum_amt: C(INT) } },
  concentration: { db: "HIST", pk: ["org_cd", "bizno", "kind"], required: { run: "" },
    cols: { org_cd: C(TXT, 20), bizno: C(TXT, 10), kind: C(TXT, 10), org: C(TXT, 120), nm: C(TXT, 120), wins: C(INT), sole: C(INT), known: C(INT),
      org_awards: C(INT), hi: C(INT), rated: C(INT), amt: C(INT), years: C(TXT, 60), streak: C(INT), first_dt: C(TXT, 10), last_dt: C(TXT, 10),
      score: C(INT), run: C(TXT, 10) } },
  org_profile: { db: "HIST", pk: ["org_cd", "kind"],
    cols: { org_cd: C(TXT, 20), kind: C(TXT, 10), org: C(TXT, 120), awards: C(INT), nobids: C(INT), amt: C(INT), sole: C(INT), known: C(INT),
      sole_pct: C(REAL), avg_prtcpt: C(REAL), firms: C(INT), top_pct: C(REAL), top_nm: C(TXT, 120), years: C(TXT, 2000), kinds: C(TXT, 500),
      tops: C(TXT, 3000), last_dt: C(TXT, 10), updated: C(TXT, 10) } },
  indstryty: { db: "HIST", pk: ["code"], cols: { code: C(TXT, 20), name: C(TXT, 120), clsfc: C(TXT, 60), incl: C(TXT, 500), use_yn: C(TXT, 1), law: C(TXT, 200) }, required: { name: "" } },
  bidders: { db: "HISTB", pk: ["no", "ord", "rbid", "rank"], cols: { no: C(TXT, 60), ord: C(TXT, 5), rbid: C(TXT, 5), rank: C(INT), bizno: C(TXT, 10), nm: C(TXT, 120), amt: C(INT), rate: C(REAL) }, required: { nm: "" } },
  bidder_coverage: { db: "HISTB", pk: ["no", "ord"], stamp: "iso", cols: { no: C(TXT, 60), ord: C(TXT, 5), at: C(TXT, 30) } },
});

// 숫자만 받는 열(0 이상 정수가 아닌 값도 있음: 낙찰률 등은 REAL). 정수 열의 음수는 그대로 둔다 (집계 값)
function cleanValue([type, max], v) {
  if (v === undefined || v === null || v === "") return type === TXT ? (v === "" ? "" : null) : null;
  if (type === INT) { const n = Number(String(v).replace(/,/g, "")); return Number.isFinite(n) ? Math.round(n) : null; }
  if (type === REAL) { const n = Number(String(v).replace(/,/g, "")); return Number.isFinite(n) ? n : null; }
  if (type === JSONA) return v; // cleanRow 에서 따로 처리
  if (typeof v === "object") v = JSON.stringify(v);
  return String(v).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, "").slice(0, max);
}

/**
 * 행 하나를 표 명세에 맞게 정리한다 (agent-api 도 쓴다). 열이 아닌 키는 버린다.
 * opts: { hosts: 첨부 허용 호스트(기본 외 추가분), now: Date, stats: { rejected } }
 * → 정리된 행 | null (기본 키가 비었으면)
 */
export function cleanRow(table, row, opts = {}) {
  const t = TABLES[table];
  if (!t || !row || typeof row !== "object") return null;
  const now = opts.now || new Date();
  const out = {};
  for (const [k, def] of Object.entries(t.cols)) if (Object.prototype.hasOwnProperty.call(row, k)) out[k] = cleanValue(def, row[k]);
  for (const [k, def] of Object.entries(t.cols)) {
    if (def[0] !== JSONA || !(k in out)) continue;
    let v = out[k];
    if (v == null || v === "") { out[k] = null; continue; }
    if (typeof v === "string") { try { v = JSON.parse(v); } catch { v = []; } }
    const list = (Array.isArray(v) ? v : []).slice(0, 30).map((a) => ({ n: String(a?.n ?? "").slice(0, 200), u: String(a?.u ?? ""), ...(a?.k ? { k: String(a.k).slice(0, 10) } : {}) }));
    const f = filterAttach(list, opts.hosts || []);
    if (opts.stats) opts.stats.rejected = (opts.stats.rejected || 0) + f.rejected;
    out[k] = f.list.length ? JSON.stringify(f.list).slice(0, def[1]) : null;
  }
  if (table === "attachments" && "url" in out && out.url && !isAllowedAttachUrl(out.url, opts.hosts || [])) {
    out.url = ""; out.status = "blocked";
    if (opts.stats) opts.stats.rejected = (opts.stats.rejected || 0) + 1;
  }
  if (table === "awards" && "status" in out && !(out.status in STATUS_RANK)) out.status = "unknown";
  // NOT NULL 열이 비면 기본값을 넣되, 행에 없던 열은 UPDATE 하지 않는다 (부분 행이 기존 값을 덮지 않게)
  const defaulted = new Set();
  for (const [k, v] of Object.entries(t.required || {})) if (out[k] == null) { if (!(k in out)) defaulted.add(k); out[k] = v; }
  if (t.stamp) {
    const s = t.stamp === "kst" ? kstNow(now) : now.toISOString();
    if (t.cols.updated_at && !out.updated_at) out.updated_at = s;
    if (t.cols.first_seen && !out.first_seen) out.first_seen = s;
    if (t.cols.at && !out.at) out.at = s;
  }
  // NOT NULL 텍스트 열이 비어 있으면 '' 로
  for (const [k, def] of Object.entries(t.cols)) if (def[0] === TXT && k in out && out[k] == null && t.pk.includes(k)) out[k] = "";
  if (t.pk.some((k) => out[k] == null || out[k] === "")) return null;
  Object.defineProperty(out, "__defaulted", { value: defaulted, enumerable: false });
  return out;
}

const RANK_SQL = (expr) => `(CASE ${expr} ${Object.entries(STATUS_RANK).map(([s, r]) => `WHEN '${s}' THEN ${r}`).join(" ")} ELSE 0 END)`;

/** 열 목록에 맞는 upsert SQL (열 목록별로 한 번 만든다) */
export function upsertSql(table, cols, keepCols = []) {
  const t = TABLES[table];
  const ph = cols.map((_, i) => `?${i + 1}`).join(",");
  const head = `INSERT INTO ${table} (${cols.join(",")}) VALUES (${ph})`;
  const upd = cols.filter((c) => !t.pk.includes(c) && !(t.noUpdate || []).includes(c) && c !== "first_seen" && !keepCols.includes(c));
  const co = new Set(t.coalesce || []);
  const set = upd.map((c) => {
    if (t.mode === "award" && c === "status") return `status = CASE WHEN ${RANK_SQL("excluded.status")} >= ${RANK_SQL(`${table}.status`)} THEN excluded.status ELSE ${table}.status END`;
    if (t.mode === "award" && c === "status_raw") return `status_raw = CASE WHEN ${RANK_SQL("excluded.status")} >= ${RANK_SQL(`${table}.status`)} THEN excluded.status_raw ELSE ${table}.status_raw END`;
    // awards.updated_at = '새로 알게 된 때': 처음 넣을 때, 낙찰자가 새로 생기거나 바뀔 때, 상태가 앞으로 갈 때만 바꾼다.
    // 같은 행을 다시 받아도 그대로라서 아침 메일 '관심 업체 낙찰' 이 이 값으로 새 소식만 고를 수 있다 (features/digest-sections.js)
    if (t.mode === "award" && c === "updated_at") return `updated_at = CASE WHEN COALESCE(NULLIF(excluded.winner_bizno, ''), ${table}.winner_bizno, '') <> COALESCE(${table}.winner_bizno, '') OR ${RANK_SQL("excluded.status")} > ${RANK_SQL(`${table}.status`)} THEN excluded.updated_at ELSE ${table}.updated_at END`;
    if (t.mode === "event") return c === "detail" || c === "ref" ? `${c} = CASE WHEN COALESCE(${table}.${c},'') = '' THEN excluded.${c} ELSE ${table}.${c} END` : null;
    if (co.has(c)) return `${c} = COALESCE(NULLIF(excluded.${c}, ''), ${table}.${c})`;
    return `${c} = excluded.${c}`;
  }).filter(Boolean);
  return set.length ? `${head} ON CONFLICT(${t.pk.join(",")}) DO UPDATE SET ${set.join(", ")}` : `${head} ON CONFLICT(${t.pk.join(",")}) DO NOTHING`;
}

// ---------------------------------------------------------------- 업체 공개 id (companies.cid)
// cid = HMAC-SHA256(K_cid, bizno) 앞 16자리 hex. K_cid = HKDF-SHA256(SESSION_SECRET, info "cid"). 비밀값이 없으면 null.
// 업체 페이지(WS4)는 이 함수로 만든 값만 쓴다. 에이전트가 보낸 cid 는 무시하고 여기서 다시 만든다.
const cidKeys = new Map();
export async function cidOf(env, bizno) {
  const secret = env?.SESSION_SECRET;
  if (!secret || !/^\d{10}$/.test(String(bizno || ""))) return null;
  let key = cidKeys.get(secret);
  if (!key) {
    const enc = new TextEncoder();
    const base = await crypto.subtle.importKey("raw", enc.encode(secret), "HKDF", false, ["deriveKey"]);
    key = await crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(0), info: enc.encode("cid") }, base, { name: "HMAC", hash: "SHA-256", length: 256 }, false, ["sign"]);
    cidKeys.set(secret, key);
  }
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(String(bizno))));
  return [...sig.slice(0, 8)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * 행 묶음을 upsert 한다. → { written, skipped, rejected, rows_written, missing? }
 * opts: { hosts, now, d1 (바인딩을 직접 줄 때) }
 */
export async function upsert(env, table, rows, opts = {}) {
  const t = TABLES[table];
  if (!t) throw new Error(`알 수 없는 표: ${table}`);
  const d = opts.d1 || env?.[t.db];
  const list = Array.isArray(rows) ? rows : [];
  if (!d || typeof d.prepare !== "function") return { written: 0, skipped: list.length, rejected: 0, rows_written: 0, missing: true };
  const stats = { rejected: 0 };
  const clean = [];
  for (const r of list) {
    const c = cleanRow(table, r, { ...opts, stats });
    if (c) clean.push(c);
  }
  if (table === "companies") for (const c of clean) c.cid = await cidOf(env, c.bizno);
  const sqlCache = new Map();
  const stmts = clean.map((r) => {
    const cols = Object.keys(r);
    const keep = [...(r.__defaulted || [])];
    const k = cols.join(",") + "|" + keep.join(",");
    if (!sqlCache.has(k)) sqlCache.set(k, upsertSql(table, cols, keep));
    return d.prepare(sqlCache.get(k)).bind(...cols.map((c) => r[c]));
  });
  let rowsWritten = 0;
  for (let i = 0; i < stmts.length; i += 200) {
    const res = await d.batch(stmts.slice(i, i + 200));
    for (const x of res || []) rowsWritten += Number(x?.meta?.rows_written ?? x?.meta?.changes ?? 0) || 0;
  }
  return { written: clean.length, skipped: list.length - clean.length, rejected: stats.rejected, rows_written: rowsWritten };
}

// ---------------------------------------------------------------- 면허·지역 자식 행 (bid_licenses / bid_regions)
// lic_hash = 면허 부분 8자리 + 지역 부분 8자리. 두 API 는 각자 다른 공고 묶음을 돌려줄 수 있으므로 부분별로 따로 비교한다
// (한쪽 결과에 없는 공고의 다른 쪽 행은 지우지 않는다). 바뀐 공고만 지우고 다시 넣는다.
// 예전 화면이 쓰는 bids.regions("," 로 이음)·bids.licenses(" / " 로 이음)도 함께 바꾼다.
// lic: Map(bid_id → 면허 행[]), reg: Map(bid_id → 지역 행[]). → { changed, unchanged }
export async function replaceChildren(env, lic, reg) {
  const d = env.DB;
  const ids = [...new Set([...lic.keys(), ...reg.keys()])];
  const have = new Map();
  for (let i = 0; i < ids.length; i += 90) {
    const part = ids.slice(i, i + 90);
    const { results } = await d.prepare(`SELECT id, lic_hash FROM bids WHERE id IN (${part.map(() => "?").join(",")})`).bind(...part).all();
    for (const r of results) have.set(r.id, r.lic_hash || "");
  }
  const stmts = [];
  let changed = 0, unchanged = 0;
  for (const id of ids) {
    if (!have.has(id)) continue; // bids 에 없는 공고(다른 기간)의 자식 행은 만들지 않는다
    const old = have.get(id).padEnd(16, "-");
    let hl = old.slice(0, 8), hr = old.slice(8, 16);
    const sets = [];
    if (lic.has(id)) {
      const rows = lic.get(id), h = licHash(rows, []).slice(0, 8);
      if (h !== hl) {
        hl = h;
        stmts.push(d.prepare("DELETE FROM bid_licenses WHERE bid_id=?").bind(id));
        for (const r of rows) stmts.push(d.prepare("INSERT OR REPLACE INTO bid_licenses (bid_id,grp,sno,name,permit) VALUES (?,?,?,?,?)").bind(id, r.grp, r.sno, r.name, r.permit || ""));
        sets.push(["licenses", [...new Set(rows.map((r) => r.name))].join(" / ").slice(0, 300)]);
      }
    }
    if (reg.has(id)) {
      const rows = reg.get(id), h = licHash([], rows).slice(8, 16);
      if (h !== hr) {
        hr = h;
        stmts.push(d.prepare("DELETE FROM bid_regions WHERE bid_id=?").bind(id));
        for (const r of rows) stmts.push(d.prepare("INSERT OR REPLACE INTO bid_regions (bid_id,sno,raw,sido,sigungu) VALUES (?,?,?,?,?)").bind(id, r.sno, r.raw, r.sido, r.sigungu || ""));
        sets.push(["regions", [...new Set(rows.map((r) => r.raw))].join(",").slice(0, 300)]);
      }
    }
    if (!sets.length) { unchanged++; continue; }
    changed++;
    stmts.push(d.prepare(`UPDATE bids SET lic_hash=?, ${sets.map(([c]) => `${c}=?`).join(", ")} WHERE id=?`).bind(hl + hr, ...sets.map(([, v]) => v), id));
  }
  for (let i = 0; i < stmts.length; i += 200) await d.batch(stmts.slice(i, i + 200));
  return { changed, unchanged };
}
