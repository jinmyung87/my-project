/**
 * One loader for the home page, /briefing and /rss.xml so all three show the same briefing.
 * Only cached getters are used, so callers stay prerenderable under Cache Components.
 */
import { buildBriefing } from "@/lib/analysis/content/briefing";
import type { Briefing } from "@/lib/analysis/contracts";
import { getCoinDetail, getCryptoData, getFxData, getGoldData, getStockData } from "@/lib/data/market";
import { fmtKstDay } from "@/lib/format";
import type { CryptoData, FxData, GoldData, Point, StockData } from "@/lib/types";

export interface BriefingBundle {
  fx: FxData | null;
  gold: GoldData | null;
  crypto: CryptoData | null;
  stocks: StockData | null;
  /** Upbit daily KRW closes of bitcoin (null when unavailable) */
  btcHistory: Point[] | null;
  briefing: Briefing;
}

export async function loadBriefing(): Promise<BriefingBundle> {
  const [fx, gold, crypto, stocks, btc] = await Promise.all([getFxData(), getGoldData(), getCryptoData(), getStockData(), getCoinDetail("bitcoin")]);
  const btcHistory = btc?.krwHistory ?? null;
  return { fx, gold, crypto, stocks, btcHistory, briefing: buildBriefing({ fx, gold, crypto, stocks, btcHistory }) };
}

/** "12월 7일(월) 시장 브리핑" — falls back to "오늘의 시장 브리핑" when no data time is known. */
export function briefingTitle(b: Briefing): string {
  return b.date > 0 ? `${fmtKstDay(b.date)} 시장 브리핑` : "오늘의 시장 브리핑";
}
