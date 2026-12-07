"use client";

import Link from "next/link";
import { useState } from "react";
import { DemoButton } from "@/components/premium/DemoButton";
import { usePremium } from "@/components/premium/PremiumProvider";
import { Badge } from "@/components/ui/Badge";
import { fmtKstDateTime, fmtNum } from "@/lib/format";
import { DEMO_DAYS, PLANS, type Plan } from "@/lib/site";

type Billing = "monthly" | "yearly";

const BILLING_OPTIONS: Array<{ key: Billing; label: string; recommended?: boolean }> = [
  { key: "monthly", label: "월간 결제" },
  { key: "yearly", label: "연간 결제", recommended: true },
];

function won(n: number): string {
  return `${fmtNum(n)}원`;
}

/** Current plan line — free until hydrated, then the demo state from localStorage. */
function PlanStatus() {
  const { ready, plan, isPremium, isDemo, expiresAt } = usePremium();
  const planName = PLANS.find((p) => p.id === plan)?.name ?? "무료";
  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm text-sub" role="status" aria-live="polite">
      <span className="font-semibold text-ink">현재 이용 상태</span>
      {!ready ? (
        <span className="text-muted">확인 중…</span>
      ) : isPremium ? (
        <>
          <Badge variant="premium">
            {planName}
            {isDemo ? " 데모" : ""} 이용 중
          </Badge>
          {expiresAt !== null && <span className="num text-xs text-muted">{fmtKstDateTime(expiresAt / 1000)}까지 · 끝나면 결제 없이 무료 플랜으로 돌아갑니다</span>}
        </>
      ) : (
        <>
          <Badge>무료 플랜</Badge>
          <span className="text-xs text-muted">가입·결제 없이 이용 중</span>
        </>
      )}
    </p>
  );
}

function PriceBlock({ plan, billing }: { plan: Plan; billing: Billing }) {
  if (plan.priceMonthly === 0) {
    return (
      <div>
        <p className="num text-2xl font-extrabold text-ink">0원</p>
        <p className="mt-1 text-xs leading-5 text-muted">가입·결제 없이 이용합니다.</p>
      </div>
    );
  }
  const yearly = plan.priceYearly;
  const showYearly = billing === "yearly" && yearly !== undefined;
  const fullYear = plan.priceMonthly * 12;
  const saving = yearly !== undefined ? fullYear - yearly : 0;
  return (
    <div>
      <p className="num text-2xl font-extrabold text-ink">
        <span className="mr-1 text-sm font-semibold text-sub">{showYearly ? "연" : "월"}</span>
        {won(showYearly ? yearly : plan.priceMonthly)}
        <span className="ml-1.5 text-xs font-medium text-muted">부가세 포함</span>
      </p>
      {showYearly ? (
        <p className="num mt-1 text-xs leading-5 text-sub">
          월 환산 {won(Math.round(yearly / 12))}
          {saving > 0 && ` · 월간 결제 12개월(${won(fullYear)})보다 ${won(saving)}(약 ${Math.round((saving / fullYear) * 100)}%) 절약`}
        </p>
      ) : (
        <p className="num mt-1 text-xs leading-5 text-sub">12개월 이용 시 합계 {won(fullYear)}</p>
      )}
      <p className="mt-1 text-xs leading-5 text-muted">
        {showYearly ? "매년 같은 금액으로 자동 갱신" : "매월 같은 금액으로 자동 갱신"} · 언제든 해지·중도 해지 가능
      </p>
      {yearly !== undefined && (
        <p className="num mt-1 text-xs leading-5 text-muted">
          {showYearly ? `월간 결제를 선택하면 월 ${won(plan.priceMonthly)}` : `연간 결제를 선택하면 연 ${won(yearly)}`} (부가세 포함)
        </p>
      )}
    </div>
  );
}

/** Pricing cards with a monthly / yearly toggle. Neutral default (월간), both options visible, no urgency. */
export function PricingPlans() {
  const [billing, setBilling] = useState<Billing>("monthly");

  return (
    <div className="space-y-4">
      <PlanStatus />

      <div className="flex flex-wrap items-center gap-3">
        <div role="radiogroup" aria-label="결제 주기" className="inline-grid grid-cols-2 gap-1 rounded-xl border border-line bg-surface p-1">
          {BILLING_OPTIONS.map((o) => {
            const active = billing === o.key;
            return (
              <button
                key={o.key}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setBilling(o.key)}
                className={`inline-flex min-h-11 min-w-28 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold transition-colors ${
                  active ? "bg-brand text-white" : "text-sub hover:bg-bg"
                }`}
              >
                {o.label}
                {o.recommended && <Badge variant="premium">추천</Badge>}
              </button>
            );
          })}
        </div>
        <p className="text-xs text-muted">가격은 모두 부가세 포함 총액입니다. 결제 단계에서 추가되는 금액은 없습니다.</p>
      </div>

      <ul className="grid gap-3 lg:grid-cols-3">
        {PLANS.map((plan) => {
          const paid = plan.priceMonthly > 0;
          const builtCount = plan.features.filter((f) => f.status === "available").length;
          return (
            <li key={plan.id} className={`card flex flex-col gap-4 ${plan.highlight ? "border-accent/60" : ""}`}>
              <div>
                <h3 className="text-lg font-bold text-ink">{plan.name}</h3>
                <p className="mt-0.5 text-sm text-sub">{plan.summary}</p>
              </div>
              <PriceBlock plan={plan} billing={billing} />
              <ul className="space-y-1.5 text-sm leading-6 text-sub">
                {plan.features.map((f) => {
                  const pending = f.status === "soon";
                  return (
                    <li key={f.text} className="flex gap-2">
                      <span aria-hidden="true" className="mt-2.5 h-1 w-1 shrink-0 rounded-full bg-muted" />
                      <span className={pending ? "text-muted" : undefined}>
                        {f.text}
                        {pending && (
                          <Badge variant="neutral" className="ml-1.5 align-middle">
                            준비 중
                          </Badge>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ul>
              <div className="mt-auto space-y-2">
                {paid ? (
                  <>
                    <DemoButton plan={plan.id === "pro" ? "pro" : "premium"} className={plan.highlight ? "btn-premium w-full" : "btn-ghost w-full"} />
                    <p className="text-xs leading-5 text-muted">
                      결제 연동 준비 중 — 지금은 {DEMO_DAYS}일 무료 데모로 체험할 수 있습니다. 결제 정보를 받지 않으며, 데모가 끝나면 자동으로 무료 플랜으로
                      돌아갑니다.
                      {builtCount < plan.features.length && ` 데모에서는 '준비 중' 표시가 없는 기능 ${builtCount}가지만 볼 수 있습니다.`}
                    </p>
                  </>
                ) : (
                  <>
                    <Link href="/" className="btn-ghost w-full">
                      무료로 계속 이용하기
                    </Link>
                    <p className="text-xs leading-5 text-muted">시세·추세 진단·계산기는 계속 무료입니다.</p>
                  </>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
