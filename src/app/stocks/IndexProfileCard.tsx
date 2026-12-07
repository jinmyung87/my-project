import type { IndexProfile } from "@/lib/analysis/content/stocks";
import { toneClass } from "@/lib/format";
import { StatGrid } from "@/components/market/StatGrid";

/**
 * Free descriptive panel for an index: 52주 위치 · 변동성 · 기간 수익률 · 최대 낙폭.
 * (/stocks deliberately has no premium-gated block — 주식·지수 정보는 전부 무료 설명 정보로 제공한다.)
 */
export function IndexProfileCard({ profile }: { profile: IndexProfile }) {
  return (
    <div className="card">
      <h3 className="text-base font-bold text-ink">{profile.name}</h3>
      <p className="mt-1.5 text-sm leading-6 text-sub">{profile.sentence}</p>
      {profile.items.length > 0 && (
        <div className="mt-3">
          <StatGrid
            cols={2}
            items={profile.items.map((it) => ({
              label: it.label,
              value: it.tone ? <span className={toneClass(it.tone)}>{it.value}</span> : it.value,
              sub: it.sub,
            }))}
          />
        </div>
      )}
    </div>
  );
}
