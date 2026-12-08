/**
 * Refresh src/lib/data/snapshot.json — the offline fallback used when a live API fails.
 * Run: `npm run snapshot` (in the cloud container: `NODE_USE_ENV_PROXY=1 npm run snapshot`).
 * Keeps previous entries for any source that fails now.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import * as cg from "../src/lib/sources/coingecko";
import * as upbit from "../src/lib/sources/upbit";
import * as yahoo from "../src/lib/sources/yahoo";
import * as misc from "../src/lib/sources/misc";
import { CORE_SYMBOLS, KEYS, KR_SYMBOLS, LONG_SYMBOLS, SCREENERS } from "../src/lib/data/sourceKeys";
import { STOCK_PAGES, US_STOCK_PAGES } from "../src/lib/data/stockPages";

const FILE = join(process.cwd(), "src/lib/data/snapshot.json");

interface SnapshotFile {
  createdAt: number;
  entries: Record<string, { t: number; v: unknown }>;
}

async function main() {
  let prev: SnapshotFile = { createdAt: 0, entries: {} };
  try {
    prev = JSON.parse(readFileSync(FILE, "utf8")) as SnapshotFile;
  } catch {
    /* first run */
  }
  const now = Math.floor(Date.now() / 1000);
  const entries: SnapshotFile["entries"] = { ...prev.entries };

  const jobs: Array<[string, () => Promise<unknown>]> = [
    [KEYS.cgMarkets, () => cg.fetchMarkets(100)],
    [KEYS.cgTrending, () => cg.fetchTrending()],
    [KEYS.cgGlobal, () => cg.fetchGlobal()],
    [KEYS.upbitMarkets, () => upbit.fetchUpbitMarkets()],
    [KEYS.upbitTickers, () => upbit.fetchUpbitTickers()],
    [KEYS.upbitCandles("KRW-BTC"), () => upbit.fetchUpbitDailyCandles("KRW-BTC", 200)],
    [KEYS.upbitCandles("KRW-ETH"), () => upbit.fetchUpbitDailyCandles("KRW-ETH", 200)],
    [KEYS.upbitCandles("KRW-XRP"), () => upbit.fetchUpbitDailyCandles("KRW-XRP", 200)],
    [KEYS.fng, () => misc.fetchFearGreed(90)],
    [KEYS.erUsd, () => misc.fetchErApiUsd()],
    [KEYS.spot("XAU"), () => misc.fetchSpotMetal("XAU")],
    [KEYS.spot("XAG"), () => misc.fetchSpotMetal("XAG")],
    [KEYS.sparkCore, () => yahoo.fetchSpark(CORE_SYMBOLS, "1y")],
    [KEYS.sparkKr, () => yahoo.fetchSpark(KR_SYMBOLS, "3mo")],
    [KEYS.sparkLong, () => yahoo.fetchSpark(LONG_SYMBOLS, "10y")],
    // individual stock pages (/stocks/<ticker>) — keys must match src/lib/data/stockPagesData.ts
    ["yahoo:spark:stockpages:1y", () => yahoo.fetchSpark(STOCK_PAGES.map((d) => d.symbol), "1y")],
    ["yahoo:spark:stockpages:us:5d", () => yahoo.fetchSpark(US_STOCK_PAGES.map((d) => d.symbol), "5d")],
    ...SCREENERS.map((id) => [KEYS.screener(id), () => yahoo.fetchScreener(id, 25)] as [string, () => Promise<unknown>]),
  ];

  let ok = 0;
  for (const [key, fn] of jobs) {
    try {
      const v = await fn();
      entries[key] = { t: now, v };
      ok++;
      const size = JSON.stringify(v).length;
      console.log(`✓ ${key} (${(size / 1024).toFixed(1)} KB)`);
    } catch (e) {
      console.warn(`✗ ${key}: ${e instanceof Error ? e.message : e}${entries[key] ? " (kept previous)" : ""}`);
    }
    await new Promise((r) => setTimeout(r, 250)); // be polite to free APIs
  }

  if (!ok) {
    console.error("No source succeeded — snapshot left unchanged.");
    process.exit(1);
  }
  const out: SnapshotFile = { createdAt: now, entries };
  writeFileSync(FILE, JSON.stringify(out));
  console.log(`\nWrote ${FILE} — ${ok}/${jobs.length} sources, ${(JSON.stringify(out).length / 1024).toFixed(0)} KB`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
