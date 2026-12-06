"use client";

import Script from "next/script";
import { usePathname } from "next/navigation";
import { Suspense, useEffect, useRef } from "react";
import { ANALYTICS } from "@/lib/site";

/**
 * GA4 (gtag.js) + Naver Analytics (wcslog.js), loaded afterInteractive. Renders nothing when the ids are unset.
 * - GA4 page views on client-side navigation are collected by GA4 enhanced measurement ("browser history events").
 * - Naver Analytics needs wcs_do() per page view → called on every pathname change.
 * Mounted once in the root layout.
 */

type Gtag = (...args: unknown[]) => void;
interface AnalyticsWindow {
  gtag?: Gtag;
  dataLayer?: unknown[];
  wcs?: { inflow?: (domain?: string) => void };
  wcs_add?: Record<string, string>;
  wcs_do?: (nasa?: unknown) => void;
  _nasa?: Record<string, unknown>;
}

/** ids are inlined into script text/URLs → allow only safe characters */
function safeId(id: string): string {
  const v = id.trim();
  return /^[A-Za-z0-9_-]{4,40}$/.test(v) ? v : "";
}

const GA4_ID = safeId(ANALYTICS.ga4Id);
const NAVER_ID = safeId(ANALYTICS.naverWcsId);

function naverPageView() {
  const w = window as unknown as AnalyticsWindow;
  if (!NAVER_ID || !w.wcs || !w.wcs_do) return;
  w.wcs_add = w.wcs_add || {};
  w.wcs_add.wa = NAVER_ID;
  w._nasa = w._nasa || {};
  w.wcs_do(w._nasa);
}

/** Calls wcs_do() on client-side navigations (the first page view is sent by the script's onReady). */
function NaverRouteTracker() {
  const pathname = usePathname();
  const last = useRef(pathname);
  useEffect(() => {
    if (last.current === pathname) return; // first mount (and StrictMode re-runs) — no duplicate page view
    last.current = pathname;
    naverPageView();
  }, [pathname]);
  return null;
}

/**
 * Send a custom GA4 event from Client Components (no-op when GA4 is not configured or blocked).
 * e.g. trackEvent("subscribe", { source: "home" })
 */
export function trackEvent(name: string, params?: Record<string, string | number | boolean>) {
  if (typeof window === "undefined") return;
  const w = window as unknown as AnalyticsWindow;
  try {
    w.gtag?.("event", name, params ?? {});
  } catch {
    /* never break the UI for analytics */
  }
}

export function Analytics() {
  if (!GA4_ID && !NAVER_ID) return null;
  return (
    <>
      {GA4_ID && (
        <>
          <Script id="ga4-src" src={`https://www.googletagmanager.com/gtag/js?id=${GA4_ID}`} strategy="afterInteractive" />
          <Script id="ga4-init" strategy="afterInteractive">
            {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}window.gtag=gtag;gtag('js',new Date());gtag('config','${GA4_ID}');`}
          </Script>
        </>
      )}
      {NAVER_ID && (
        <>
          <Script id="naver-wcs" src="https://wcs.pstatic.net/wcslog.js" strategy="afterInteractive" onReady={naverPageView} />
          {/* usePathname can suspend on routes with runtime params under Cache Components → own Suspense boundary */}
          <Suspense fallback={null}>
            <NaverRouteTracker />
          </Suspense>
        </>
      )}
    </>
  );
}
