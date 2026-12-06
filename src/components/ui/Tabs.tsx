"use client";

import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

export interface TabItem {
  key: string;
  label: string;
  /** server-rendered content is fine (pass JSX from a Server Component) */
  content: ReactNode;
  /** small count/marker next to the label, e.g. "100" */
  badge?: string;
}

/**
 * Accessible tabs (WAI-ARIA tabs pattern, ←/→/Home/End keys).
 * ALL panels are rendered into the HTML (inactive ones get `hidden`) so crawlers still see every table.
 */
export function Tabs({
  items,
  defaultKey,
  ariaLabel,
  className = "",
}: {
  items: TabItem[];
  defaultKey?: string;
  ariaLabel?: string;
  className?: string;
}) {
  const baseId = useId();
  const [active, setActive] = useState(() => (defaultKey && items.some((t) => t.key === defaultKey) ? defaultKey : (items[0]?.key ?? "")));
  const btnRefs = useRef<Array<HTMLButtonElement | null>>([]);

  if (!items.length) return null;
  const activeIdx = Math.max(
    0,
    items.findIndex((t) => t.key === active),
  );

  function onKeyDown(e: KeyboardEvent<HTMLButtonElement>, idx: number) {
    let next = -1;
    if (e.key === "ArrowRight") next = (idx + 1) % items.length;
    else if (e.key === "ArrowLeft") next = (idx - 1 + items.length) % items.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = items.length - 1;
    if (next < 0) return;
    e.preventDefault();
    setActive(items[next].key);
    btnRefs.current[next]?.focus();
  }

  return (
    <div className={className}>
      <div role="tablist" aria-label={ariaLabel} className="no-scrollbar -mx-4 flex gap-1 overflow-x-auto border-b border-line px-4 sm:mx-0 sm:px-0">
        {items.map((t, i) => {
          const selected = i === activeIdx;
          return (
            <button
              key={t.key}
              ref={(el) => {
                btnRefs.current[i] = el;
              }}
              type="button"
              role="tab"
              id={`${baseId}-tab-${i}`}
              aria-selected={selected}
              aria-controls={`${baseId}-panel-${i}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => setActive(t.key)}
              onKeyDown={(e) => onKeyDown(e, i)}
              className={`-mb-px flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2.5 text-sm font-semibold whitespace-nowrap transition-colors ${
                selected ? "border-brand text-ink" : "border-transparent text-muted hover:text-sub"
              }`}
            >
              {t.label}
              {t.badge && <span className="num rounded-full bg-bg px-1.5 py-0.5 text-[10px] font-semibold text-muted">{t.badge}</span>}
            </button>
          );
        })}
      </div>
      {items.map((t, i) => (
        <div
          key={t.key}
          role="tabpanel"
          id={`${baseId}-panel-${i}`}
          aria-labelledby={`${baseId}-tab-${i}`}
          hidden={i !== activeIdx}
          tabIndex={0}
          className="pt-4 focus:outline-none"
        >
          {t.content}
        </div>
      ))}
    </div>
  );
}
