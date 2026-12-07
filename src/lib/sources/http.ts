/**
 * Minimal JSON fetcher with timeout + retry. No Next.js imports (also used by scripts/build-snapshot.ts).
 */

export const USER_AGENT = "Mozilla/5.0 (compatible; SiseCompass/1.0; +market-info)";

export class HttpError extends Error {
  constructor(
    public status: number,
    public url: string,
  ) {
    super(`HTTP ${status} for ${url}`);
    this.name = "HttpError";
  }
}

export interface FetchJsonOptions {
  timeoutMs?: number;
  retries?: number;
  headers?: Record<string, string>;
}

export function isOffline(): boolean {
  return process.env.MARKET_DATA_OFFLINE === "1";
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function fetchJson<T>(url: string, opts: FetchJsonOptions = {}): Promise<T> {
  if (isOffline()) throw new Error(`offline mode (MARKET_DATA_OFFLINE=1): ${url}`);
  const { timeoutMs = 9000, retries = 1, headers } = opts;
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        headers: { "User-Agent": USER_AGENT, Accept: "application/json", ...headers },
        signal: ctrl.signal,
      });
      if (!res.ok) throw new HttpError(res.status, url);
      return (await res.json()) as T;
    } catch (err) {
      lastErr = err;
      // Don't hammer on client errors other than rate limiting.
      if (err instanceof HttpError && err.status < 500 && err.status !== 429) break;
      // Rate limits (429) get a longer, jittered backoff so parallel prerender workers spread out.
      const rateLimited = err instanceof HttpError && err.status === 429;
      if (attempt < retries) await sleep(rateLimited ? 800 * (attempt + 1) + Math.random() * 1200 : 500 * (attempt + 1));
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

/** Split an array into chunks of `size`. */
export function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

/** Round to `sig` significant digits — keeps snapshot JSON small without visible loss. */
export function roundSig(n: number, sig = 7): number {
  if (!Number.isFinite(n) || n === 0) return n;
  const d = Math.ceil(Math.log10(Math.abs(n)));
  const p = sig - d;
  if (p <= 0) {
    const f = 10 ** -p;
    return Math.round(n / f) * f;
  }
  const f = 10 ** p;
  return Math.round(n * f) / f;
}
