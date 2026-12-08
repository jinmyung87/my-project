import Link from "next/link";
import { HEAT_SCALE } from "@/lib/analysis/heatmap/color";
import { coinTiles, HEAT_BOX, placeTiles, type HeatPeriod } from "@/lib/analysis/heatmap/tiles";
import { getCryptoData } from "@/lib/data/market";
import { fmtKstDateTime } from "@/lib/format";
import { HeatmapTreemap } from "./HeatmapTreemap";

const PERIODS: HeatPeriod[] = ["24h", "7d", "30d"];

/**
 * Compact coin heatmap (Server Component): top `limit` coins by market cap (stablecoins and pegged / wrapped tokens
 * excluded), colored by 24h change with a 7d/30d toggle. Links to /heatmap for the full map.
 *
 *   <CoinHeatmap limit={20} />
 */
export async function CoinHeatmap({ limit = 20, title = "코인 히트맵", showMoreLink = true, className = "" }: { limit?: number; title?: string; showMoreLink?: boolean; className?: string }) {
  const crypto = await getCryptoData();
  const tiles = crypto ? placeTiles(coinTiles(crypto.coins, crypto.usdkrw, limit), PERIODS, { mobile: HEAT_BOX.compactMobile, desktop: HEAT_BOX.compactDesktop }) : [];
  return (
    <section className={`card ${className}`} aria-label={title}>
      <div className="mb-2 flex items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-bold tracking-tight text-ink sm:text-lg">{title}</h2>
          <p className="text-xs text-muted">시가총액 상위 {tiles.length || limit}개 · 크기는 시가총액, 색은 등락률 (스테이블코인 제외)</p>
        </div>
        {showMoreLink && (
          <Link href="/heatmap" className="link shrink-0 text-sm">
            전체 히트맵
          </Link>
        )}
      </div>
      {tiles.length ? (
        <HeatmapTreemap tiles={tiles} periods={PERIODS} defaultPeriod="24h" scale={HEAT_SCALE} box={{ mobile: HEAT_BOX.compactMobile, desktop: HEAT_BOX.compactDesktop }} ariaLabel={`${title} — 코인 시가총액 상위 ${tiles.length}개`} />
      ) : (
        <p className="text-sm text-muted">코인 데이터를 불러오지 못했습니다. 잠시 후 다시 확인해 주세요.</p>
      )}
      {crypto && <p className="mt-2 text-[11px] text-muted">데이터: {crypto.status.source} · {fmtKstDateTime(crypto.status.fetchedAt)} 기준 (KST)</p>}
    </section>
  );
}
