import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { fmtFxRate } from "@/lib/analysis/content/briefing";
import { getGoldData } from "@/lib/data/market";
import { fmtKrw, fmtNum, fmtUsd } from "@/lib/format";
import { SITE } from "@/lib/site";
import { OG_CONTENT_TYPE, OG_SIZE, OgQuote, ogFonts } from "../briefing/_lib/og";

export const alt = `오늘 금시세 — 금 1돈 국제시세 환산가와 전일 대비 등락 | ${SITE.name}`;
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

// Read once at module scope (not inside the handler) so the image stays prerenderable.
const font = await readFile(join(process.cwd(), "src/assets/fonts/Pretendard-Bold.subset.woff"));

export default async function Image() {
  const gold = await getGoldData();
  return new ImageResponse(
    (
      <OgQuote
        title="오늘 금시세"
        label="순금 1돈(3.75g) 국제시세 환산가"
        value={gold ? fmtNum(gold.krwPerDon) : undefined}
        unit="원"
        changePct={gold?.donChangePct}
        changeLabel="전일 대비"
        chips={
          gold
            ? [
                { label: "국제 금 (온스)", value: fmtUsd(gold.intl.price), pct: gold.intl.changePct },
                { label: "원/달러 환율", value: fmtFxRate(gold.usdkrw.price), pct: gold.usdkrw.changePct },
                { label: "순금 1g", value: fmtKrw(gold.krwPerGram) },
              ]
            : []
        }
        asOf={gold?.status.fetchedAt}
      />
    ),
    { ...size, fonts: ogFonts(font) },
  );
}
