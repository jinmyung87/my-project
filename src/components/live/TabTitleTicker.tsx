"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { SITE } from "@/lib/site";
import { useLive } from "./LiveProvider";
import { tickerTitle } from "./format";
import { useLivePrefs } from "./stores";

/**
 * Tab-title ticker: on market pages the document title becomes "₩64,325,000 ▲1.29% · 비트코인 시세 | 시세나침반".
 * Only after mount (effects), only when the user has not switched it off (st_live_prefs.tabTitle), and the page's
 * own title is restored on navigation/unmount. A MutationObserver notices when Next.js replaces the <title>
 * (client navigation) and re-applies the ticker on top of the new base title. Renders nothing.
 */
export function TabTitleTicker() {
  const pathname = usePathname();
  const { data } = useLive();
  const { tabTitle } = useLivePrefs();
  const st = useRef<{ base: string | null; last: string | null }>({ base: null, last: null });

  useEffect(() => {
    if (!tabTitle || !pathname) return;
    const title = tickerTitle(pathname, data, SITE.name);
    if (!title) return;
    const s = st.current;
    const applyTitle = () => {
      if (document.title === title) return;
      if (document.title !== s.last) s.base = document.title; // page (Next.js) set a new title
      s.last = title;
      document.title = title;
    };
    applyTitle();
    const observer = new MutationObserver(() => {
      if (document.title !== s.last) applyTitle();
    });
    observer.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => {
      observer.disconnect();
      if (document.title === s.last && s.base !== null) document.title = s.base;
      s.last = null;
    };
  }, [pathname, data, tabTitle]);

  return null;
}
