"use client";

import { useEffect, useRef } from "react";
import { ADS } from "@/lib/site";
import { usePremium } from "@/components/premium/PremiumProvider";

export type AdSlotName = "top" | "middle" | "side" | "bottom" | "infeed";

/**
 * AdSense ad-unit ids per slot. NEXT_PUBLIC_* vars must be read statically to be inlined into the client bundle.
 * Without a slot id the unit is rendered as a responsive auto-format unit.
 */
const ADSENSE_SLOT_IDS: Record<AdSlotName, string> = {
  top: process.env.NEXT_PUBLIC_ADSENSE_SLOT_TOP ?? "",
  middle: process.env.NEXT_PUBLIC_ADSENSE_SLOT_MIDDLE ?? "",
  side: process.env.NEXT_PUBLIC_ADSENSE_SLOT_SIDE ?? "",
  bottom: process.env.NEXT_PUBLIC_ADSENSE_SLOT_BOTTOM ?? "",
  infeed: process.env.NEXT_PUBLIC_ADSENSE_SLOT_INFEED ?? "",
};

/** Kakao AdFit unit sizes per slot — must match the size chosen when creating the unit in the AdFit console. */
const ADFIT_SIZE: Record<AdSlotName, [number, number]> = {
  top: [320, 100],
  middle: [300, 250],
  side: [160, 600],
  bottom: [320, 100],
  infeed: [320, 100],
};

/** Reserved heights (CLS 방지). Full class strings so Tailwind can see them. */
const RESERVE: Record<AdSlotName, string> = {
  top: "min-h-[100px] sm:min-h-[90px]",
  middle: "min-h-[250px]",
  side: "min-h-[250px] lg:min-h-[600px]",
  bottom: "min-h-[250px] sm:min-h-[90px]",
  infeed: "min-h-[120px]",
};

export const ADFIT_SRC = "https://t1.daumcdn.net/kas/static/ba.min.js";

/** Validated AdSense publisher id ("ca-pub-…") or "" — never inject anything else into script URLs/attributes. */
export function adsenseClientId(): string {
  const id = ADS.adsenseClient.trim();
  return /^ca-pub-\d{6,20}$/.test(id) ? id : "";
}

export function adfitUnit(slot: AdSlotName): string {
  return ((ADS.adfitUnits as Partial<Record<AdSlotName, string>>)[slot] ?? "").trim();
}

type Mode = "adsense" | "adfit" | "placeholder" | "none";

function modeFor(slot: AdSlotName): Mode {
  if (adsenseClientId()) return "adsense";
  if (adfitUnit(slot)) return "adfit";
  if (ADS.showPlaceholders) return "placeholder";
  return "none";
}

/**
 * Display-ad slot, always labelled "광고", with reserved height (no layout shift).
 * Policy (AdSense / docs §4.5): place it in a FIXED position OUTSIDE live-updating price widgets; it never
 * refreshes or reloads by itself (one request per mount). Hidden for premium members ("광고 제거").
 */
export function AdSlot({ slot, className = "" }: { slot: AdSlotName; className?: string }) {
  const { ready, isPremium } = usePremium();
  const mode = modeFor(slot);
  const insRef = useRef<HTMLModElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const show = ready && !isPremium;

  useEffect(() => {
    if (!show) return;
    const ins = insRef.current;
    if (!ins || ins.dataset.stRequested) return;
    ins.dataset.stRequested = "1"; // guard against double effects (StrictMode) — one request per mount, no refresh
    if (mode === "adsense") {
      try {
        const w = window as unknown as { adsbygoogle?: unknown[] };
        (w.adsbygoogle = w.adsbygoogle || []).push({});
      } catch {
        /* ad blockers etc. */
      }
    } else if (mode === "adfit") {
      // First page load: <AdScripts> loads ba.min.js, which scans the page for .kakao_ad_area.
      // Client-side navigation: the script already ran, so append it again to render this new unit.
      if (document.querySelector(`script[src="${ADFIT_SRC}"]`) && boxRef.current) {
        const s = document.createElement("script");
        s.src = ADFIT_SRC;
        s.async = true;
        boxRef.current.appendChild(s);
      }
    }
  }, [show, mode]);

  if (mode === "none" || (ready && isPremium)) return null;

  return (
    <aside aria-label="광고" className={`w-full ${className}`}>
      <p className="mb-1 text-[10px] leading-none font-medium tracking-wider text-muted">광고</p>
      <div ref={boxRef} className={`flex w-full items-center justify-center overflow-hidden ${RESERVE[slot]}`}>
        {show && mode === "adsense" && (
          <ins
            ref={insRef}
            className="adsbygoogle"
            style={{ display: "block", width: "100%" }}
            data-ad-client={adsenseClientId()}
            data-ad-slot={ADSENSE_SLOT_IDS[slot] || undefined}
            data-ad-format="auto"
            data-full-width-responsive="true"
          />
        )}
        {show && mode === "adfit" && (
          <ins
            ref={insRef}
            className="kakao_ad_area"
            style={{ display: "none" }}
            data-ad-unit={adfitUnit(slot)}
            data-ad-width={String(ADFIT_SIZE[slot][0])}
            data-ad-height={String(ADFIT_SIZE[slot][1])}
          />
        )}
        {show && mode === "placeholder" && (
          <div className={`flex w-full flex-col items-center justify-center rounded-xl border border-dashed border-line bg-surface/60 text-muted ${RESERVE[slot]}`}>
            <span className="text-xs font-semibold">광고</span>
            <span className="mt-0.5 text-[10px]">광고 영역</span>
          </div>
        )}
      </div>
    </aside>
  );
}
