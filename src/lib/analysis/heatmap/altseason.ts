/**
 * 알트코인 시즌 지수 (our own calculation) and the coin filter shared with the heatmap.
 *
 * Definition used here: among the top 50 coins by market cap EXCLUDING Bitcoin, stablecoins, fiat/treasury-pegged
 * tokens, commodity-backed tokens and wrapped/staked derivatives, the share (0–100) whose 30-day USD return beat
 * Bitcoin's 30-day return. Commonly cited versions use a 90-day window; our data has 30-day changes, so this is a
 * 30-day variant and can differ from other sites' numbers. Descriptive only.
 */
import { STABLECOINS } from "../../data/universe";
import type { Coin } from "../../types";

/** Window (days) of our variant. */
export const ALTSEASON_DAYS = 30;
/** How many alts are compared. */
export const ALTSEASON_TOP = 50;
/** ≥ this → "알트코인 시즌" (same thresholds as the commonly cited index). */
export const ALTSEASON_HIGH = 75;
/** ≤ this → "비트코인 시즌" */
export const ALTSEASON_LOW = 25;
/** Fewer comparable coins than this → no index. */
export const ALTSEASON_MIN_COINS = 20;

/** Commodity-backed, wrapped and liquid-staking tokens: they track another asset, so they are not "alts". */
const DERIVATIVE_SYMBOLS = new Set([
  "XAUT", "PAXG", "KAU", "KAG",
  "WBTC", "CBBTC", "BTCB", "LBTC", "SOLVBTC", "TBTC", "CLBTC", "FBTC", "UNIBTC", "ENZOBTC", "BBTC",
  "WETH", "STETH", "WSTETH", "WEETH", "EETH", "RETH", "METH", "CBETH", "RSETH", "EZETH", "OETH", "FRXETH", "SFRXETH", "BETH", "WBETH", "ETHX", "LSETH",
  "JITOSOL", "MSOL", "BNSOL", "JUPSOL", "BBSOL", "SSOL", "STSOL",
  "WBNB", "SAVAX", "STKAITER", "WTRX", "STX_WRAPPED", "BSC-USD", "SUSDE", "SUSDS", "SDAI", "SYRUPUSDC", "SYRUPUSDT",
]);

/** Tokenized real-world funds / loans: excluded whatever their recent moves. */
const RWA_WORDS = /(treasury|t-bill|government securities|securities fund|money market|liquidity fund|clo fund|heloc|overnight|swap fund|\bfund\b)/i;
/** Dollar / euro / yield-named tokens: excluded only when they barely move (pegs). */
const PEG_WORDS = /(usd|dollar|euro|\beur\b|yield|stable)/i;

/**
 * True for coins whose price is designed to follow something else (stablecoins, tokenized funds,
 * gold tokens, wrapped / staked copies). Heuristic on symbol, name and very low realized volatility.
 */
export function isPeggedOrDerivative(c: Pick<Coin, "symbol" | "name" | "isStable" | "change24h" | "change7d" | "change30d">): boolean {
  const sym = c.symbol.toUpperCase();
  if (c.isStable || STABLECOINS.has(sym) || DERIVATIVE_SYMBOLS.has(sym)) return true;
  if (/^(USD|EUR)|USD$|^W(BTC|ETH)$/.test(sym)) return true;
  if (RWA_WORDS.test(c.name)) return true;
  if (PEG_WORDS.test(c.name) && !/^(ondo|ethena|sky|usual|falcon|frax share)/i.test(c.name)) {
    // tokens named after a dollar/fund that barely move are pegs (ONDO, ENA … are governance tokens that do move)
    const quiet = [c.change24h, c.change7d, c.change30d].every((v) => v === undefined || v === null || Math.abs(v) < 2);
    if (quiet) return true;
  }
  // nearly flat over 24h, 7d and 30d at the same time → pegged asset whatever its name
  const vals = [c.change24h, c.change7d, c.change30d];
  if (vals.every((v) => typeof v === "number" && Number.isFinite(v)) && Math.abs(c.change24h as number) < 0.3 && Math.abs(c.change7d as number) < 0.6 && Math.abs(c.change30d as number) < 1.2) return true;
  return false;
}

export type AltSeasonPhase = "alt" | "neutral" | "btc";

export interface AltSeasonRow {
  id: string;
  symbol: string;
  nameKo: string;
  rank: number;
  change30d: number;
  /** coin 30d − BTC 30d, percentage points */
  diff: number;
  outperform: boolean;
}

export interface AltSeasonResult {
  /** 0–100, rounded */
  index: number;
  phase: AltSeasonPhase;
  btcChange30d: number;
  /** comparable alts (≤ ALTSEASON_TOP) */
  total: number;
  outperformers: AltSeasonRow[];
  underperformers: AltSeasonRow[];
  /** median 30d change of the compared alts */
  medianAlt30d: number;
  /** excluded tokens among the top ranks (stable / pegged / derivative), for transparency */
  excluded: Array<{ symbol: string; nameKo: string }>;
}

export function altSeasonPhase(index: number): AltSeasonPhase {
  if (index >= ALTSEASON_HIGH) return "alt";
  if (index <= ALTSEASON_LOW) return "btc";
  return "neutral";
}

export function altSeasonLabel(phase: AltSeasonPhase): string {
  return phase === "alt" ? "알트코인 시즌" : phase === "btc" ? "비트코인 시즌" : "중립 구간";
}

function median(xs: number[]): number {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** null when BTC's 30d change is missing or fewer than ALTSEASON_MIN_COINS alts have one. */
export function computeAltSeason(coins: readonly Coin[], top = ALTSEASON_TOP): AltSeasonResult | null {
  const btc = coins.find((c) => c.id === "bitcoin" || c.symbol === "BTC");
  const b30 = btc?.change30d;
  if (typeof b30 !== "number" || !Number.isFinite(b30)) return null;

  const sorted = [...coins].filter((c) => c !== btc).sort((a, b) => a.rank - b.rank);
  const excluded: Array<{ symbol: string; nameKo: string }> = [];
  const alts: Coin[] = [];
  for (const c of sorted) {
    if (alts.length >= top) break;
    if (isPeggedOrDerivative(c)) {
      excluded.push({ symbol: c.symbol, nameKo: c.nameKo });
      continue;
    }
    if (typeof c.change30d !== "number" || !Number.isFinite(c.change30d)) continue;
    alts.push(c);
  }
  if (alts.length < ALTSEASON_MIN_COINS) return null;

  const rows: AltSeasonRow[] = alts.map((c) => {
    const ch = c.change30d as number;
    return { id: c.id, symbol: c.symbol, nameKo: c.nameKo, rank: c.rank, change30d: ch, diff: ch - b30, outperform: ch > b30 };
  });
  const out = rows.filter((r) => r.outperform).sort((a, b) => b.diff - a.diff);
  const under = rows.filter((r) => !r.outperform).sort((a, b) => a.diff - b.diff);
  const index = Math.round((out.length / rows.length) * 100);
  return {
    index,
    phase: altSeasonPhase(index),
    btcChange30d: b30,
    total: rows.length,
    outperformers: out,
    underperformers: under,
    medianAlt30d: median(rows.map((r) => r.change30d)),
    excluded,
  };
}

/** Share (%) of a list of market caps held by the first entry — used for "top-N 안에서 비트코인 비중". */
export function shareOfFirst(caps: readonly number[]): number {
  const total = caps.reduce((s, v) => s + (v > 0 ? v : 0), 0);
  return total > 0 && caps[0] > 0 ? (caps[0] / total) * 100 : NaN;
}
