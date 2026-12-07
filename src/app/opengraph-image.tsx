import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { findBtc, fmtFxRate } from "@/lib/analysis/content/briefing";
import { getCryptoData, getFxData, getGoldData, getStockData } from "@/lib/data/market";
import { fmtKrw, fmtNum } from "@/lib/format";
import { SITE } from "@/lib/site";
import { OG_CONTENT_TYPE, OG_SIZE, OgBoard, ogFonts, type OgBoardRow } from "./briefing/_lib/og";

/** Site-wide Open Graph image (also the default for every page: DEFAULT_OG_IMAGE in src/lib/seo.ts). */
export const alt = `${SITE.name} — 오늘의 원/달러 환율, 금 1돈, 비트코인, 코스피 시세`;
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

// Read once at module scope (not inside the handler) so the image stays prerenderable.
const font = await readFile(join(process.cwd(), "src/assets/fonts/Pretendard-Bold.subset.woff"));

export default async function Image() {
  const [fx, gold, crypto, stocks] = await Promise.all([getFxData(), getGoldData(), getCryptoData(), getStockData()]);
  const btc = findBtc(crypto);
  const kospi = stocks?.indices.find((i) => i.key === "kospi");
  const rows: OgBoardRow[] = [];
  if (fx) rows.push({ label: "원/달러 환율", value: fmtFxRate(fx.usd.price), changePct: fx.usd.changePct });
  if (gold) rows.push({ label: "금 1돈 (국제시세 환산)", value: fmtKrw(gold.krwPerDon), changePct: gold.donChangePct });
  if (btc) rows.push({ label: btc.upbitKrw ? "비트코인 (업비트)" : "비트코인", value: fmtKrw(btc.upbitKrw ?? btc.priceKrw), changePct: btc.change24h });
  if (kospi) rows.push({ label: "코스피", value: fmtNum(kospi.price, 2), changePct: kospi.changePct });
  const times = [fx?.status.fetchedAt, gold?.status.fetchedAt, crypto?.status.fetchedAt, stocks?.status.fetchedAt].filter((t): t is number => typeof t === "number" && t > 0);
  return new ImageResponse(<OgBoard title="오늘의 시세와 방향" rows={rows} asOf={times.length ? Math.max(...times) : undefined} />, { ...size, fonts: ogFonts(font) });
}
