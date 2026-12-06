"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/Badge";
import { DEMO_DAYS, usePremium } from "./PremiumProvider";

export const PREMIUM_NOTE =
  "프리미엄은 데이터·통계·알림 도구이며 투자 권유나 수익 보장이 아닙니다. 자동 생성된 통계·문장에는 오류가 있을 수 있습니다.";

function LockIcon({ className = "" }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8">
      <rect x="4.5" y="10.5" width="15" height="10" rx="2.5" />
      <path d="M8 10.5V7.8a4 4 0 018 0v2.7" strokeLinecap="round" />
      <circle cx="12" cy="15.5" r="1.3" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** Decorative blurred "table + chart" skeleton. Contains NO real numbers. */
function FakePreview() {
  const widths = ["w-10/12", "w-8/12", "w-11/12", "w-7/12", "w-9/12"];
  return (
    <div aria-hidden="true" className="pointer-events-none col-start-1 row-start-1 p-5 opacity-70 blur-[3px] select-none">
      <div className="h-3 w-40 rounded-full bg-line" />
      <div className="mt-2 flex gap-2">
        <div className="h-5 w-20 rounded-full bg-accent-soft" />
        <div className="h-5 w-24 rounded-full bg-accent-soft" />
        <div className="h-5 w-16 rounded-full bg-accent-soft" />
      </div>
      <svg viewBox="0 0 300 70" preserveAspectRatio="none" className="mt-4 h-16 w-full">
        <path d="M0 50 C30 40 50 58 80 42 S130 20 160 34 S220 60 250 30 S290 18 300 22" fill="none" stroke="var(--color-brand-2)" strokeWidth="2.5" />
        <path d="M0 50 C30 40 50 58 80 42 S130 20 160 34 S220 60 250 30 S290 18 300 22 V70 H0Z" fill="var(--color-brand-2)" opacity="0.08" />
      </svg>
      <div className="mt-4 space-y-2.5">
        {widths.map((w, i) => (
          <div key={i} className="flex items-center gap-3">
            <div className="h-3 w-14 shrink-0 rounded bg-line" />
            <div className={`h-3 rounded bg-bg ${w}`} />
            <div className="h-3 w-10 shrink-0 rounded bg-up-soft" />
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Premium gate with a teaser. Free users (and the first, pre-hydration render) see a blurred fake preview,
 * the feature bullets and CTAs ("프리미엄 알아보기" → /premium, "7일 무료 데모 체험" → startDemo()).
 * Premium users see `children` (or a short "프리미엄 이용 중" note).
 *
 * NOTE: `children` passed from a Server Component are part of the page payload even for free users —
 * only pass non-sensitive UI or client components that fetch premium data themselves (e.g. <AnalogsPanel>).
 */
export function PremiumTeaser({
  title,
  bullets,
  children,
  cta = "프리미엄 알아보기",
  id,
  className = "",
}: {
  title: string;
  /** what the premium feature shows — describe the feature, never promise returns or hit rates */
  bullets: string[];
  children?: ReactNode;
  /** label of the primary button (links to /premium) */
  cta?: string;
  id?: string;
  className?: string;
}) {
  const { ready, isPremium, startDemo } = usePremium();

  if (ready && isPremium) {
    if (children) return <>{children}</>;
    return (
      <div id={id} className={`card flex items-center gap-2 text-sm text-sub ${className}`}>
        <Badge variant="premium">PREMIUM</Badge>
        <span>
          프리미엄 이용 중 · <span className="font-semibold text-ink">{title}</span>
        </span>
      </div>
    );
  }

  return (
    <section
      id={id}
      aria-label={`프리미엄 기능: ${title}`}
      className={`grid scroll-mt-20 overflow-hidden rounded-2xl border border-accent/40 bg-surface shadow-[0_1px_2px_rgba(15,27,51,0.04)] ${className}`}
    >
      <FakePreview />
      <div className="relative z-10 col-start-1 row-start-1 flex items-center justify-center bg-gradient-to-b from-surface/50 via-surface/90 to-surface px-4 py-6 sm:px-6">
        <div className="w-full max-w-md">
          <div className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-brand text-accent">
              <LockIcon className="h-5 w-5" />
            </span>
            <Badge variant="premium">PREMIUM</Badge>
          </div>
          <h3 className="mt-3 text-lg leading-7 font-bold tracking-tight text-ink">{title}</h3>
          {bullets.length > 0 && (
            <ul className="mt-2 space-y-1.5">
              {bullets.map((b, i) => (
                <li key={i} className="flex gap-2 text-sm leading-6 text-sub">
                  <svg aria-hidden="true" viewBox="0 0 20 20" className="mt-1 h-4 w-4 shrink-0 text-premium" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M4.5 10.5l3.5 3.5 7.5-8" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                  <span>{b}</span>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            <Link href="/premium" className="btn-premium">
              {cta}
            </Link>
            <button type="button" className="btn-ghost" onClick={() => startDemo()}>
              {DEMO_DAYS}일 무료 데모 체험
            </button>
          </div>
          <p className="mt-3 text-[11px] leading-5 text-muted">
            데모는 결제 없이 이 브라우저에서 {DEMO_DAYS}일간 프리미엄 기능을 미리 써 보는 기능입니다. {PREMIUM_NOTE}
          </p>
        </div>
      </div>
    </section>
  );
}
