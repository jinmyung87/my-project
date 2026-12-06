import type { ReactNode } from "react";

type Variant = "default" | "up" | "down" | "premium" | "warn" | "ad";

const styles: Record<Variant, string> = {
  default: "bg-bg text-sub border-line",
  up: "bg-up-soft text-up border-transparent",
  down: "bg-down-soft text-down border-transparent",
  premium: "bg-accent-soft text-premium border-accent/40",
  warn: "bg-amber-50 text-amber-700 border-amber-200",
  ad: "bg-bg text-muted border-line",
};

export function Badge({ children, variant = "default", className = "" }: { children: ReactNode; variant?: Variant; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-semibold leading-none ${styles[variant]} ${className}`}>
      {children}
    </span>
  );
}
