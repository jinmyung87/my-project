import Link from "next/link";
import type { Impact, Sentiment } from "@/lib/analysis/contracts";
import { Badge, type BadgeVariant } from "@/components/ui/Badge";
import { Section } from "@/components/ui/Section";

/** Sentiment = good/bad FOR THE READER. Emerald/amber/gray on purpose (red/blue are reserved for price direction). */
const SENTIMENT: Record<Sentiment, { label: string; variant: BadgeVariant; bar: string }> = {
  positive: { label: "유리", variant: "positive", bar: "bg-emerald-500" },
  negative: { label: "불리", variant: "negative", bar: "bg-amber-500" },
  neutral: { label: "중립", variant: "neutral", bar: "bg-slate-300" },
};

/**
 * "내게 미치는 영향" cards — one per audience (여행 환전 / 금 보유 / 미국주식 투자 ...).
 * Pass `title=""` to omit the section heading.
 */
export function ImpactCards({
  impacts,
  title = "내게 미치는 영향",
  subtitle = "오늘 움직임이 상황별로 어떤 의미인지 계산했습니다",
  id = "impact",
  note = "일반적인 예시 계산이며, 실제 금액은 금융회사·업체 조건과 개인 상황에 따라 다릅니다.",
  linkLabel = "관련 계산기·페이지 보기",
  className = "",
}: {
  impacts: Impact[];
  title?: string;
  subtitle?: string;
  id?: string;
  /** footnote under the cards ("" to hide) */
  note?: string;
  /** text of the per-card link (shown when impact.href is set) */
  linkLabel?: string;
  className?: string;
}) {
  if (!impacts.length) return null;
  return (
    <Section id={id} title={title || undefined} subtitle={title ? subtitle : undefined} className={className}>
      <ul className="grid gap-3 sm:grid-cols-2">
        {impacts.map((im, i) => {
          const s = SENTIMENT[im.sentiment] ?? SENTIMENT.neutral;
          return (
            <li key={i} className="card relative flex flex-col overflow-hidden">
              <span aria-hidden="true" className={`absolute inset-x-0 top-0 h-1 ${s.bar}`} />
              <div className="flex flex-wrap items-start justify-between gap-2">
                <span className="chip">{im.audience}</span>
                <Badge variant={s.variant} className="shrink-0">
                  <span className="sr-only">이 상황에 </span>
                  {s.label}
                </Badge>
              </div>
              <h3 className="mt-2.5 text-[15px] leading-6 font-bold text-ink">{im.title}</h3>
              {im.metric && <p className="num mt-1.5 text-2xl font-extrabold tracking-tight text-ink">{im.metric}</p>}
              <p className="mt-1.5 flex-1 text-sm leading-6 text-sub">{im.body}</p>
              {im.href && (
                <Link href={im.href} className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-brand-2 hover:underline">
                  {linkLabel}
                  <span aria-hidden="true">→</span>
                </Link>
              )}
            </li>
          );
        })}
      </ul>
      {note && <p className="mt-2 text-[11px] text-muted">{note}</p>}
    </Section>
  );
}
