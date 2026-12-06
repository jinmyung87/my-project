"use client";

import type { ReactNode } from "react";
import { usePremium } from "./PremiumProvider";

/**
 * Renders children only for FREE users (also during SSR / before hydration, so free users never see a layout jump).
 * Use it to hide ads, affiliate cards or upsell banners for premium members ("광고 제거").
 */
export function FreeOnly({ children }: { children: ReactNode }) {
  const { isPremium } = usePremium();
  return isPremium ? null : <>{children}</>;
}

/**
 * Renders children only for premium members (after hydration); otherwise `fallback`.
 * Children from Server Components are still in the page payload — do not pass secrets.
 */
export function PremiumOnly({ children, fallback = null }: { children: ReactNode; fallback?: ReactNode }) {
  const { ready, isPremium } = usePremium();
  return ready && isPremium ? <>{children}</> : <>{fallback}</>;
}
