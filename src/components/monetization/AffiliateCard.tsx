import { getAffiliate, type AffiliateCategory } from "@/lib/affiliates";
import { ADS } from "@/lib/site";
import { FreeOnly } from "@/components/premium/PlanGate";

/**
 * Sponsored / affiliate card ("광고 · 제휴"). Server Component.
 * - Label "광고 · 제휴" and a concrete disclosure sentence come FIRST (공정위 추천·보증 심사지침: 제목 또는 첫 부분).
 * - Neutral CTA ("자세히 보기"/"알아보기"), rel="sponsored nofollow noopener", new tab.
 * - Optional 심의필 번호 (NEXT_PUBLIC_AFF_*_REVIEW_NO) is rendered when set.
 * - No URL configured → rendered only when ADS.showPlaceholders (CTA disabled: "제휴사 연결 예정").
 * - Hidden for premium members by default ("광고 제거").
 * Place it OUTSIDE live price widgets and away from neutral comparison tables.
 */
export function AffiliateCard({
  category,
  hideForPremium = true,
  className = "",
}: {
  category: AffiliateCategory;
  hideForPremium?: boolean;
  className?: string;
}) {
  const o = getAffiliate(category);
  const live = Boolean(o.url);
  if (!live && !ADS.showPlaceholders) return null;

  const reviewText = o.reviewNo ? (o.reviewNo.includes("심의") ? o.reviewNo : `광고 심의필 ${o.reviewNo}`) : "";

  const card = (
    <aside aria-label={`광고 · 제휴: ${o.title}`} className={`rounded-2xl border border-line bg-surface p-4 shadow-[0_1px_2px_rgba(15,27,51,0.04)] sm:p-5 ${className}`}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="inline-flex items-center rounded-md border border-sub/30 bg-bg px-1.5 py-0.5 text-[11px] leading-none font-bold text-sub">광고 · 제휴</span>
        {o.advertiser && <span className="text-xs font-semibold text-sub">{o.advertiser}</span>}
        <span className="text-[11px] text-muted">{o.kicker}</span>
      </div>
      <p className="mt-1.5 text-[11px] leading-5 text-muted">
        {live ? o.disclosure : "제휴사 연결 전 미리보기입니다. 광고주가 연결되면 광고비·수수료 관계를 이곳에 표시합니다."}
      </p>

      <h3 className="mt-2.5 text-[15px] leading-6 font-bold text-ink">{o.title}</h3>
      <p className="mt-1 text-sm leading-6 text-sub">{o.desc}</p>
      {o.points.length > 0 && (
        <ul className="mt-2 space-y-1">
          {o.points.map((p, i) => (
            <li key={i} className="flex gap-2 text-[13px] leading-5 text-sub">
              <span aria-hidden="true" className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-muted" />
              <span>{p}</span>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-3.5">
        {live ? (
          <a href={o.url} target="_blank" rel="sponsored nofollow noopener" className="btn-ghost">
            {o.cta}
            <svg aria-hidden="true" viewBox="0 0 20 20" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="M8 5h7v7M15 5l-9 9" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span className="sr-only">(새 창, 광고)</span>
          </a>
        ) : (
          <button type="button" disabled className="btn-ghost cursor-not-allowed opacity-60">
            제휴사 연결 예정
          </button>
        )}
      </div>

      {reviewText && <p className="mt-2.5 text-[11px] text-muted">{reviewText}</p>}
      <p className="mt-1.5 text-[11px] leading-5 text-muted">{o.caution}</p>
    </aside>
  );

  return hideForPremium ? <FreeOnly>{card}</FreeOnly> : card;
}
