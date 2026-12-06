import type { Insight, InsightKind } from "@/lib/analysis/contracts";
import type { Tone } from "@/lib/types";
import { Section } from "@/components/ui/Section";

export const INSIGHT_KIND_LABEL: Record<InsightKind, string> = {
  why: "왜 움직였나",
  driver: "움직이는 요인",
  watch: "주목할 점",
  context: "알아두면 좋은 배경",
};

const KIND_ORDER: InsightKind[] = ["why", "driver", "watch", "context"];

const KIND_STYLE: Record<InsightKind, { chip: string; icon: string }> = {
  why: { chip: "bg-brand text-white", icon: "M10 14.2v.2M7.6 7.4a2.5 2.5 0 114 2c-.9.6-1.6 1.1-1.6 2.3" },
  driver: { chip: "bg-brand-2/10 text-brand-2", icon: "M4 7h11l-3-3M16 13H5l3 3" },
  watch: { chip: "bg-amber-100 text-amber-800", icon: "M10 5.5v5.2M10 13.8v.2" },
  context: { chip: "bg-bg text-sub", icon: "M10 9v5M10 6.2v.2" },
};

const TONE_BORDER: Record<Tone, string> = {
  up: "border-l-up",
  down: "border-l-down",
  flat: "border-l-line",
};

const TONE_MARK: Record<Tone, { text: string; cls: string; sr: string }> = {
  up: { text: "▲", cls: "text-up", sr: "상승 요인" },
  down: { text: "▼", cls: "text-down", sr: "하락 요인" },
  flat: { text: "", cls: "", sr: "" },
};

/**
 * "왜 움직였나" insight cards, ordered by kind (why → driver → watch → context) and labelled per kind.
 * Left border = tone (up red / down blue / flat gray). All text comes from the analysis layer.
 * Pass `title=""` to omit the section heading.
 */
export function InsightList({
  insights,
  title = "시장 해설",
  subtitle = "가격 데이터로 자동 분석한 원인과 주목할 점",
  id = "insights",
  showNote = true,
  className = "",
}: {
  insights: Insight[];
  title?: string;
  subtitle?: string;
  id?: string;
  /** show the "자동 생성 해설" footnote */
  showNote?: boolean;
  className?: string;
}) {
  const list = KIND_ORDER.flatMap((k) => insights.filter((i) => i.kind === k));
  if (!list.length) return null;
  return (
    <Section id={id} title={title || undefined} subtitle={title ? subtitle : undefined} className={className}>
      <ul className="grid gap-3 sm:grid-cols-2">
        {list.map((ins, i) => {
          const kind = KIND_STYLE[ins.kind];
          const mark = TONE_MARK[ins.tone];
          return (
            <li key={`${ins.kind}-${i}`} className={`card border-l-4 ${TONE_BORDER[ins.tone]}`}>
              <p className="flex items-center gap-2">
                <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${kind.chip}`}>
                  <svg aria-hidden="true" viewBox="0 0 20 20" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d={kind.icon} strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                  {INSIGHT_KIND_LABEL[ins.kind]}
                </span>
                {mark.text && (
                  <span className={`text-xs ${mark.cls}`}>
                    <span aria-hidden="true">{mark.text}</span>
                    <span className="sr-only">{mark.sr}</span>
                  </span>
                )}
              </p>
              <h3 className="mt-2 text-[15px] leading-6 font-bold text-ink">{ins.title}</h3>
              <p className="mt-1 text-sm leading-6 text-sub">{ins.body}</p>
            </li>
          );
        })}
      </ul>
      {showNote && <p className="mt-2 text-[11px] text-muted">공개 데이터로 자동 생성한 해설이며 오류가 있을 수 있습니다. 추세 진단이며 투자 권유가 아닙니다.</p>}
    </Section>
  );
}
