"use client";

import Script from "next/script";
import { ADS } from "@/lib/site";
import { usePremium } from "@/components/premium/PremiumProvider";
import { ADFIT_SRC, adsenseClientId } from "./AdSlot";

/**
 * Loads ad-network scripts once per document (next/script, afterInteractive):
 * AdSense when ADS.adsenseClient is set, otherwise Kakao AdFit when any AdFit unit is set
 * (same precedence as <AdSlot>: AdSense first).
 * Mounted once in the root layout (inside <PremiumProvider>); premium members get no ad scripts at all.
 */
export function AdScripts() {
  const { ready, isPremium } = usePremium();
  if (!ready || isPremium) return null;
  const client = adsenseClientId();
  // AdSlot uses AdFit only when AdSense is not configured, so the AdFit script is needed only then.
  const hasAdfit = Object.values(ADS.adfitUnits).some((u) => Boolean(u.trim()));
  if (!client && !hasAdfit) return null;
  return (
    <>
      {client && (
        <Script
          id="adsbygoogle-js"
          src={`https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${client}`}
          strategy="afterInteractive"
          crossOrigin="anonymous"
        />
      )}
      {!client && hasAdfit && <Script id="kakao-adfit-js" src={ADFIT_SRC} strategy="afterInteractive" />}
    </>
  );
}
