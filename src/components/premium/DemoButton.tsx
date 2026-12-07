"use client";

import { fmtKstDateTime } from "@/lib/format";
import { DEMO_DAYS, PLANS } from "@/lib/site";
import { Badge } from "@/components/ui/Badge";
import { usePremium, type PaidPlan } from "./PremiumProvider";

/**
 * Demo trial button for plan cards (/premium). Shows the current status when this plan's demo is active
 * ("프리미엄 데모 이용 중 · 12월 13일(일) 21:40까지" + 종료), otherwise a button that starts / switches the demo.
 */
export function DemoButton({
  plan = "premium",
  label,
  className = "btn-premium w-full",
}: {
  plan?: PaidPlan;
  /** default: "7일 무료 데모 체험" (or "프로 데모로 전환" when another paid demo is active) */
  label?: string;
  className?: string;
}) {
  const { ready, plan: current, isPremium, isDemo, expiresAt, startDemo, endDemo } = usePremium();
  const planName = PLANS.find((p) => p.id === plan)?.name ?? "프리미엄";

  if (ready && current === plan) {
    return (
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm" role="status">
        <Badge variant="premium">
          {planName} {isDemo ? "데모 " : ""}이용 중
        </Badge>
        {expiresAt !== null && <span className="text-xs text-muted">{fmtKstDateTime(expiresAt / 1000)}까지</span>}
        <button type="button" onClick={endDemo} className="inline-flex min-h-8 items-center text-xs font-medium text-sub underline underline-offset-2 hover:text-ink">
          {isDemo ? "데모 종료" : "무료로 전환"}
        </button>
      </div>
    );
  }

  return (
    <button type="button" className={className} onClick={() => startDemo(plan)}>
      {label ?? (ready && isPremium ? `${planName} 데모로 전환` : `${DEMO_DAYS}일 무료 데모 체험`)}
    </button>
  );
}
