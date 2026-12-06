import type { ReactNode } from "react";

/**
 * Small inline label.
 * - up / down: price direction (Korean convention: up = red, down = blue)
 * - positive / negative / neutral: "good / bad for the reader" (emerald / amber / gray) — never use red/blue for sentiment
 * - premium, warn, ad, brand: UI markers
 */
export type BadgeVariant = "default" | "up" | "down" | "premium" | "warn" | "ad" | "positive" | "negative" | "neutral" | "brand";

const styles: Record<BadgeVariant, string> = {
  default: "bg-bg text-sub border-line",
  up: "bg-up-soft text-up border-transparent",
  down: "bg-down-soft text-down border-transparent",
  premium: "bg-accent-soft text-premium border-accent/40",
  warn: "bg-amber-50 text-amber-700 border-amber-200",
  ad: "bg-bg text-muted border-line",
  positive: "bg-emerald-50 text-emerald-700 border-emerald-200",
  negative: "bg-amber-50 text-amber-800 border-amber-200",
  neutral: "bg-slate-50 text-slate-600 border-slate-200",
  brand: "bg-brand text-white border-transparent",
};

export function Badge({ children, variant = "default", className = "" }: { children: ReactNode; variant?: BadgeVariant; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-semibold leading-none ${styles[variant]} ${className}`}>
      {children}
    </span>
  );
}
