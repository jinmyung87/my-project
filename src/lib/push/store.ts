/**
 * PushStore — where web-push registrations live (server only).
 *
 *   createUpstashStore()  Upstash Redis via its REST API (plain fetch, no SDK). Records are kept with a 90-day
 *                         TTL that is reset on every browser sync; a set holds the ids for the check run.
 *   createFileStore()     .data/push.json — local development only (never selected in production).
 *   createMemoryStore()   tests.
 *
 * Secrets (REST token, subscription keys) are never logged.
 */
import { promises as fs } from "node:fs";
import path from "node:path";
import { pushStoreKind, upstashEnv } from "./config";
import type { PushRecord } from "./types";
import { RECORD_TTL_MS, parseRecord } from "./validate";

export interface PushStore {
  readonly kind: "upstash" | "file" | "memory";
  get(id: string): Promise<PushRecord | null>;
  getMany(ids: readonly string[]): Promise<Array<PushRecord | null>>;
  /** `fromBrowser` = sync from the client (resets the expiry). Otherwise only updates an existing record. */
  put(rec: PushRecord, opts?: { fromBrowser?: boolean }): Promise<void>;
  delete(id: string): Promise<void>;
  listIds(): Promise<string[]>;
  count(): Promise<number>;
}

/* ───────────────────────────── memory (tests) ───────────────────────────── */

export function createMemoryStore(initial: PushRecord[] = []): PushStore & { records: Map<string, PushRecord> } {
  const records = new Map(initial.map((r) => [r.id, structuredClone(r)]));
  return {
    kind: "memory",
    records,
    async get(id) {
      const r = records.get(id);
      return r ? structuredClone(r) : null;
    },
    async getMany(ids) {
      return ids.map((id) => {
        const r = records.get(id);
        return r ? structuredClone(r) : null;
      });
    },
    async put(rec, opts) {
      if (!opts?.fromBrowser && !records.has(rec.id)) return;
      records.set(rec.id, structuredClone(rec));
    },
    async delete(id) {
      records.delete(id);
    },
    async listIds() {
      return [...records.keys()];
    },
    async count() {
      return records.size;
    },
  };
}

/* ───────────────────────────── file (development) ───────────────────────────── */

const FILE_PATH = path.join(process.cwd(), ".data", "push.json");
let fileQueue: Promise<unknown> = Promise.resolve();

async function readFileRecords(): Promise<Record<string, unknown>> {
  try {
    const o: unknown = JSON.parse(await fs.readFile(FILE_PATH, "utf8"));
    const recs = o && typeof o === "object" ? (o as { records?: unknown }).records : undefined;
    return recs && typeof recs === "object" && !Array.isArray(recs) ? (recs as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

async function writeFileRecords(records: Record<string, unknown>) {
  await fs.mkdir(path.dirname(FILE_PATH), { recursive: true });
  const tmp = `${FILE_PATH}.tmp`;
  await fs.writeFile(tmp, JSON.stringify({ v: 1, records }, null, 1), "utf8");
  await fs.rename(tmp, FILE_PATH);
}

/** Serialise read-modify-write cycles within this process. */
function withFile<T>(fn: (records: Record<string, unknown>) => Promise<T> | T): Promise<T> {
  const run = fileQueue.then(async () => fn(await readFileRecords()));
  fileQueue = run.catch(() => {});
  return run;
}

export function createFileStore(): PushStore {
  return {
    kind: "file",
    get: (id) => withFile((r) => parseRecord(r[id])),
    getMany: (ids) => withFile((r) => ids.map((id) => parseRecord(r[id]))),
    put: (rec, opts) =>
      withFile(async (r) => {
        if (!opts?.fromBrowser && !r[rec.id]) return;
        r[rec.id] = rec;
        await writeFileRecords(r);
      }),
    delete: (id) =>
      withFile(async (r) => {
        if (!(id in r)) return;
        delete r[id];
        await writeFileRecords(r);
      }),
    listIds: () => withFile((r) => Object.keys(r)),
    count: () => withFile((r) => Object.keys(r).length),
  };
}

/* ───────────────────────────── Upstash Redis (REST) ───────────────────────────── */

const KEY_PREFIX = "st:push:rec:";
const IDS_KEY = "st:push:ids";
const TTL_SECONDS = Math.floor(RECORD_TTL_MS / 1000);

type Cmd = Array<string | number>;

export function createUpstashStore(env: { url: string; token: string }, fetchImpl: typeof fetch = fetch): PushStore {
  async function call<T>(pathname: string, body: unknown): Promise<T> {
    const res = await fetchImpl(`${env.url}${pathname}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${env.token}`, "content-type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(5_000),
    });
    if (!res.ok) throw new Error(`upstash http ${res.status}`);
    return (await res.json()) as T;
  }
  async function cmd<T>(c: Cmd): Promise<T> {
    const j = await call<{ result?: T; error?: string }>("", c);
    if (j.error) throw new Error("upstash command failed");
    return j.result as T;
  }
  async function pipeline(cmds: Cmd[]): Promise<void> {
    const j = await call<Array<{ error?: string }>>("/pipeline", cmds);
    if (!Array.isArray(j) || j.some((r) => r && r.error)) throw new Error("upstash pipeline failed");
  }
  const parse = (raw: unknown) => {
    if (typeof raw !== "string") return null;
    try {
      return parseRecord(JSON.parse(raw));
    } catch {
      return null;
    }
  };
  return {
    kind: "upstash",
    async get(id) {
      return parse(await cmd<string | null>(["GET", KEY_PREFIX + id]));
    },
    async getMany(ids) {
      if (!ids.length) return [];
      const raws = await cmd<Array<string | null>>(["MGET", ...ids.map((id) => KEY_PREFIX + id)]);
      return ids.map((_, i) => parse(raws?.[i]));
    },
    async put(rec, opts) {
      const value = JSON.stringify(rec);
      if (opts?.fromBrowser) {
        await pipeline([
          ["SET", KEY_PREFIX + rec.id, value, "EX", TTL_SECONDS],
          ["SADD", IDS_KEY, rec.id],
        ]);
      } else {
        // state update from the check run: only if the record still exists, keep its expiry
        await cmd(["SET", KEY_PREFIX + rec.id, value, "XX", "KEEPTTL"]);
      }
    },
    async delete(id) {
      await pipeline([
        ["DEL", KEY_PREFIX + id],
        ["SREM", IDS_KEY, id],
      ]);
    },
    async listIds() {
      const ids = await cmd<string[]>(["SMEMBERS", IDS_KEY]);
      return Array.isArray(ids) ? ids.filter((x) => typeof x === "string") : [];
    },
    async count() {
      const n = await cmd<number>(["SCARD", IDS_KEY]);
      return typeof n === "number" ? n : 0;
    },
  };
}

/** Store for this deployment, or null when web push has no usable store. */
export function getPushStore(): PushStore | null {
  const kind = pushStoreKind();
  if (kind === "upstash") {
    const env = upstashEnv();
    return env ? createUpstashStore(env) : null;
  }
  if (kind === "file") return createFileStore();
  return null;
}
