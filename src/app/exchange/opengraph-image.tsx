import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { fmtFxRate } from "@/lib/analysis/content/briefing";
import { getFxData } from "@/lib/data/market";
import { fmtNum } from "@/lib/format";
import { SITE } from "@/lib/site";
import { OG_CONTENT_TYPE, OG_SIZE, OgQuote, ogFonts, type OgChip } from "../briefing/_lib/og";

export const alt = `오늘 달러 환율 — 원/달러 매매기준율과 전일 대비 등락 | ${SITE.name}`;
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

// Read once at module scope (not inside the handler) so the image stays prerenderable.
const font = await readFile(join(process.cwd(), "src/assets/fonts/Pretendard-Bold.subset.woff"));

export default async function Image() {
  const fx = await getFxData();
  const chips: OgChip[] = [];
  if (fx) {
    chips.push({ label: "현찰 살 때 (추정)", value: fmtFxRate(fx.usd.cashBuy) }, { label: "현찰 팔 때 (추정)", value: fmtFxRate(fx.usd.cashSell) });
    if (fx.dxy) chips.push({ label: "달러인덱스", value: fmtNum(fx.dxy.price, 2), pct: fx.dxy.changePct });
  }
  return new ImageResponse(
    (
      <OgQuote
        title="오늘 달러 환율"
        label="원/달러 매매기준율 (1달러)"
        value={fx ? fmtNum(fx.usd.price, 2) : undefined}
        unit="원"
        changePct={fx?.usd.changePct}
        changeLabel="전일 대비"
        chips={chips}
        asOf={fx?.status.fetchedAt}
      />
    ),
    { ...size, fonts: ogFonts(font) },
  );
}
