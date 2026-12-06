"use client";

import { useEffect, useRef, useState } from "react";
import { trackEvent } from "@/components/layout/Analytics";

/**
 * "공유하기" — Web Share sheet on mobile (KakaoTalk, 메시지 …), clipboard copy elsewhere.
 * `path` defaults to the current page; the URL is read only inside the click handler.
 */
export function ShareButton({
  title,
  text,
  path,
  label = "공유하기",
  className = "",
}: {
  /** share sheet title, e.g. "오늘 금시세" */
  title?: string;
  text?: string;
  /** internal path to share (default: current URL) */
  path?: string;
  label?: string;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  async function onClick() {
    const url = path ? new URL(path, window.location.origin).toString() : window.location.href;
    const nav = navigator as Navigator & { share?: (d: ShareData) => Promise<void> };
    if (typeof nav.share === "function") {
      try {
        await nav.share({ title: title ?? document.title, text, url });
        trackEvent("share", { method: "web_share" });
        return;
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return; // user closed the sheet
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      trackEvent("share", { method: "copy" });
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt("아래 주소를 복사해 주세요", url);
    }
  }

  return (
    <button type="button" onClick={onClick} className={`btn-ghost px-3 py-1.5 text-xs ${className}`}>
      <svg aria-hidden="true" viewBox="0 0 20 20" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.8">
        <path d="M10 3v9M6.5 6.5L10 3l3.5 3.5M4 11v4.5A1.5 1.5 0 005.5 17h9a1.5 1.5 0 001.5-1.5V11" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span aria-live="polite">{copied ? "링크 복사됨" : label}</span>
    </button>
  );
}
