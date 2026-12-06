import type { ReactNode } from "react";

export type CalloutTone = "info" | "warn" | "estimate" | "premium";

const TONE: Record<CalloutTone, { box: string; icon: string; label: string }> = {
  info: { box: "border-brand-2/15 bg-brand-2/5 text-sub", icon: "text-brand-2", label: "참고" },
  warn: { box: "border-amber-200 bg-amber-50 text-amber-900", icon: "text-amber-600", label: "주의" },
  estimate: { box: "border-line bg-bg text-sub", icon: "text-muted", label: "추정" },
  premium: { box: "border-accent/40 bg-accent-soft text-ink", icon: "text-premium", label: "프리미엄" },
};

/**
 * Inline note box. Use tone="estimate" for numbers that are estimates (규칙: 추정치는 반드시 '추정' 표기),
 * tone="warn" for risk notes, tone="info" for how-to tips.
 */
export function Callout({
  tone = "info",
  title,
  children,
  className = "",
}: {
  tone?: CalloutTone;
  /** bold first line; defaults to the tone label (참고/주의/추정/프리미엄) */
  title?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  const t = TONE[tone];
  return (
    <div role="note" className={`flex gap-2.5 rounded-xl border px-3.5 py-3 text-sm leading-6 ${t.box} ${className}`}>
      <svg aria-hidden="true" viewBox="0 0 20 20" className={`mt-1 h-4 w-4 shrink-0 ${t.icon}`} fill="none" stroke="currentColor" strokeWidth="1.8">
        <circle cx="10" cy="10" r="7.5" />
        <path d={tone === "warn" ? "M10 6v5M10 13.8v.2" : "M10 9v5M10 6.2v.2"} strokeLinecap="round" />
      </svg>
      <div className="min-w-0">
        <p className="font-semibold">{title ?? t.label}</p>
        {children && <div className="mt-0.5 text-[13px] leading-6 opacity-90">{children}</div>}
      </div>
    </div>
  );
}
