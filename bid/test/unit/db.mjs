// [WS0] 단위 테스트용 D1 흉내 (node:sqlite, Node 22.5 이상). 실제 schema*.sql / migrations 를 읽어 메모리 DB 를 만든다.
// D1 과 같은 모양: db.prepare(sql).bind(...args).first(col?) / .all() / .run() / .raw(), db.batch([...]), db.exec(sql)
//   import { makeEnv, openD1 } from "./db.mjs";
//   const env = makeEnv();                       // DB + HIST + HISTB 를 schema 파일로 만든다 (FILES 는 없음)
//   const env = makeEnv({ files: true });        // 메모리 R2 흉내(FILES)도 붙인다
//   const DB = openD1(["migrations/0001_baseline.sql", "migrations/0002_platform.sql"]);
// 이 파일은 테스트가 아니다 (node --test 가 읽어도 검사 항목이 없다).
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const ROOT = fileURLToPath(new URL("../../", import.meta.url));
export const read = (rel) => readFileSync(ROOT + rel, "utf8");
// migrations 폴더의 .sql 파일을 번호 순서대로 (하위 폴더 제외)
export const migrationFiles = (dir = "migrations") => readdirSync(ROOT + dir).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort().map((f) => `${dir}/${f}`);

const plain = (row) => (row ? { ...row } : row);
// D1 은 undefined 를 받지 않는다. 같은 오류를 내서 실수를 테스트에서 잡는다. boolean 은 D1 처럼 1/0 으로 바꾼다
const norm = (args) => args.map((a) => {
  if (a === undefined) throw new Error("D1_TYPE_ERROR: Type 'undefined' not supported for value 'undefined'");
  return typeof a === "boolean" ? (a ? 1 : 0) : a;
});

class Stmt {
  constructor(db, sql, args = []) { this.db = db; this.sql = sql; this.args = args; }
  bind(...args) { return new Stmt(this.db, this.sql, norm(args)); }
  _st() { return this.db.prepare(this.sql); }
  async first(col) {
    const row = plain(this._st().get(...this.args));
    if (row === undefined) return null;
    return col ? (row[col] ?? null) : row;
  }
  async all() {
    const st = this._st();
    const results = st.columns().length ? st.all(...this.args).map(plain) : (st.run(...this.args), []);
    return { success: true, results, meta: { rows_read: results.length, rows_written: 0, changes: 0 } };
  }
  async run() {
    const st = this._st();
    // RETURNING 이 있는 문장은 결과도 함께 돌려준다 (D1 과 같다)
    if (st.columns().length) {
      const results = st.all(...this.args).map(plain);
      return { success: true, results, meta: { changes: results.length, last_row_id: 0 } };
    }
    const r = st.run(...this.args);
    return { success: true, results: [], meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid), rows_written: Number(r.changes) } };
  }
  async raw() { const st = this._st(); st.setReturnArrays?.(true); return st.all(...this.args); }
  // batch 안에서 쓰는 동기 실행
  _runSync() {
    const st = this._st();
    if (st.columns().length) return { success: true, results: st.all(...this.args).map(plain), meta: {} };
    const r = st.run(...this.args);
    return { success: true, results: [], meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } };
  }
}

export class D1 {
  constructor(sync) { this.sync = sync; }
  prepare(sql) { return new Stmt(this.sync, sql); }
  // D1 batch 는 하나의 트랜잭션: 하나라도 실패하면 모두 되돌린다
  async batch(stmts) {
    this.sync.exec("BEGIN");
    try { const out = stmts.map((s) => s._runSync()); this.sync.exec("COMMIT"); return out; }
    catch (e) { this.sync.exec("ROLLBACK"); throw e; }
  }
  async exec(sql) { this.sync.exec(sql); return { count: 1, duration: 0 }; }
  // 테스트 편의: 동기 조회
  q(sql, ...args) { return this.sync.prepare(sql).all(...args).map(plain); }
  close() { this.sync.close(); }
}

// files: 순서대로 실행할 SQL 파일(ROOT 기준 경로) 목록
export function openD1(files = []) {
  const sync = new DatabaseSync(":memory:");
  for (const f of files) sync.exec(read(f));
  return new D1(sync);
}

// 메모리 R2 흉내 (get/put/delete/head/list 의 기본 모양만)
export function memR2() {
  const m = new Map();
  return {
    _map: m,
    async put(key, value) { const buf = typeof value === "string" ? new TextEncoder().encode(value) : new Uint8Array(await new Response(value).arrayBuffer()); m.set(key, buf); return { key, size: buf.byteLength }; },
    async get(key) { const b = m.get(key); return b ? { key, size: b.byteLength, body: new Response(b).body, arrayBuffer: async () => b.buffer, text: async () => new TextDecoder().decode(b) } : null; },
    async head(key) { const b = m.get(key); return b ? { key, size: b.byteLength } : null; },
    async delete(key) { for (const k of [].concat(key)) m.delete(k); },
    async list({ prefix = "" } = {}) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key, size: m.get(key).byteLength })), truncated: false }; },
  };
}

// Worker 의 env 흉내. vars 로 SITE_URL 같은 값을 덮어쓴다. hist/histb:false 면 해당 바인딩을 빼서 '없을 때' 동작을 시험한다
export function makeEnv({ vars = {}, hist = true, histb = true, files = false } = {}) {
  const env = { SITE_URL: "http://127.0.0.1:8790", DB: openD1(["schema.sql"]), ...vars };
  if (hist) env.HIST = openD1(["schema-hist.sql"]);
  if (histb) env.HISTB = openD1(["schema-hist-bidders.sql"]);
  if (files) env.FILES = memR2();
  return env;
}

// Worker 의 ctx 흉내: waitUntil 로 넘긴 작업을 모아 두었다가 done() 으로 기다린다
export function makeCtx() {
  const jobs = [];
  return { waitUntil: (p) => jobs.push(Promise.resolve(p)), passThroughOnException() {}, done: () => Promise.allSettled(jobs) };
}

// 표·열·인덱스 구조 요약 (스키마 비교용)
export function structure(d1) {
  const tables = d1.q("SELECT name, sql FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name <> 'd1_migrations' ORDER BY name");
  const out = {};
  for (const t of tables) {
    out[t.name] = {
      cols: d1.q(`PRAGMA table_info("${t.name}")`).map((c) => `${c.name} ${c.type} ${c.notnull ? "NN" : ""} ${c.dflt_value ?? ""} ${c.pk}`.trim()).sort(),
      withoutRowid: /WITHOUT ROWID/i.test(t.sql),
    };
  }
  out.__indexes = d1.q("SELECT name, tbl_name FROM sqlite_master WHERE type='index' AND name NOT LIKE 'sqlite_autoindex_%' ORDER BY name").map((i) => `${i.tbl_name}.${i.name}`);
  return out;
}
