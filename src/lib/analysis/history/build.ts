/**
 * Turn raw Yahoo closes into the series /history and /what-if use. Pure.
 */
import type { Point } from "../../types";
import type { HistoryAssetDef } from "./assets";
import { alignAsOf, dailyByKst, usdOzToKrwDon } from "./stats";

export interface AssetSeries {
  /** values as shown on the history pages (원/돈, 원, 원/100엔, index points), one per KST day */
  display: Point[];
  /** KRW valuation per unit for the what-if simulator (US indices × USD/KRW of the same day) */
  krw: Point[];
  /** underlying USD series for USD-priced assets (달러/온스, 달러) */
  usd?: Point[];
}

/**
 * @param raw     the asset's LONG_HISTORY closes
 * @param usdkrw  USD/KRW closes (required for assets with `needsFx`; ignored otherwise)
 * Returns null when a needed series is missing or nothing survives alignment.
 */
export function buildAssetSeries(def: HistoryAssetDef, raw: Point[] | null | undefined, usdkrw: Point[] | null | undefined): AssetSeries | null {
  if (!raw?.length) return null;
  const base = dailyByKst(raw);
  const fx = usdkrw?.length ? dailyByKst(usdkrw) : null;
  if (def.needsFx && !fx) return null;
  let display: Point[];
  let krw: Point[];
  let usd: Point[] | undefined;
  switch (def.kind) {
    case "don":
      display = alignAsOf(base, fx!, usdOzToKrwDon);
      krw = display;
      usd = base;
      break;
    case "usdToKrw":
      display = alignAsOf(base, fx!, (u, k) => u * k);
      krw = display;
      usd = base;
      break;
    case "jpy100":
      display = base.map(([t, v]) => [t, v * 100] as Point);
      krw = display;
      break;
    case "krw":
      display = base;
      krw = base;
      break;
    case "index":
      display = base;
      krw = def.needsFx ? alignAsOf(base, fx!, (p, k) => p * k) : base;
      break;
  }
  if (!display.length || !krw.length) return null;
  return { display, krw, usd };
}
