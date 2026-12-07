import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { findBtc } from "@/lib/analysis/content/briefing";
import { getCryptoData } from "@/lib/data/market";
import { fmtNum, fmtPct, fmtUsd, isNum } from "@/lib/format";
import { SITE } from "@/lib/site";
import { OG_CONTENT_TYPE, OG_SIZE, OgQuote, ogFonts, type OgChip } from "../briefing/_lib/og";

export const alt = `비트코인 시세 — 원화 가격, 24시간 등락, 김치프리미엄 | ${SITE.name}`;
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

// Read once at module scope (not inside the handler) so the image stays prerenderable.
const font = await readFile(join(process.cwd(), "src/assets/fonts/Pretendard-Bold.subset.woff"));

export default async function Image() {
  const crypto = await getCryptoData();
  const btc = findBtc(crypto);
  const chips: OgChip[] = [];
  if (btc) {
    chips.push({ label: "달러 가격", value: fmtUsd(btc.priceUsd) });
    if (isNum(btc.kimchiPct)) chips.push({ label: "김치프리미엄", value: fmtPct(btc.kimchiPct), pct: btc.kimchiPct });
    const fg = crypto?.fearGreed;
    if (fg) chips.push({ label: "공포탐욕지수", value: `${fmtNum(fg.value)} (${fg.labelKo})` });
  }
  return new ImageResponse(
    (
      <OgQuote
        title="비트코인 시세"
        label={btc?.upbitKrw ? "업비트 원화 가격 (1 BTC)" : "글로벌 시세 원화 환산 (1 BTC)"}
        value={btc ? fmtNum(btc.upbitKrw ?? btc.priceKrw) : undefined}
        unit="원"
        changePct={btc?.change24h}
        changeLabel="24시간"
        chips={chips}
        asOf={crypto?.status.fetchedAt}
      />
    ),
    { ...size, fonts: ogFonts(font) },
  );
}
