"use client";

import Link from "next/link";
import { useEffect } from "react";

export interface Toast {
  id: number;
  title: string;
  body: string;
  href?: string;
}

const AUTO_CLOSE_MS = 20_000;

function ToastItem({ toast, onDismiss }: { toast: Toast; onDismiss: (id: number) => void }) {
  useEffect(() => {
    const t = window.setTimeout(() => onDismiss(toast.id), AUTO_CLOSE_MS);
    return () => window.clearTimeout(t);
  }, [toast.id, onDismiss]);
  return (
    <li className="pointer-events-auto flex items-start gap-2 rounded-xl border border-line bg-surface p-3 shadow-lg">
      <svg aria-hidden="true" viewBox="0 0 20 20" className="mt-0.5 h-4 w-4 shrink-0 text-accent" fill="currentColor">
        <path d="M10 2a5 5 0 00-5 5v2.6L3.6 12.4A1 1 0 004.5 14h11a1 1 0 00.9-1.6L15 9.6V7a5 5 0 00-5-5zm-2 13a2 2 0 004 0H8z" />
      </svg>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-bold text-ink">{toast.title}</p>
        <p className="mt-0.5 text-xs leading-5 text-sub">{toast.body}</p>
        {toast.href && (
          <Link
            href={toast.href}
            onClick={() => onDismiss(toast.id)}
            className="mt-1 inline-flex min-h-11 items-center text-sm font-semibold text-brand-2 underline underline-offset-2"
          >
            바로 보기
          </Link>
        )}
      </div>
      <button
        type="button"
        onClick={() => onDismiss(toast.id)}
        aria-label="알림 닫기"
        className="-m-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-bg hover:text-ink"
      >
        <svg aria-hidden="true" viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M5.5 5.5l9 9M14.5 5.5l-9 9" strokeLinecap="round" />
        </svg>
      </button>
    </li>
  );
}

/** In-page alert messages (bottom right). Shown when an alert fires while the tab is visible or OS notifications are off. */
export function Toasts({ toasts, onDismiss }: { toasts: Toast[]; onDismiss: (id: number) => void }) {
  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-3 bottom-3 z-50 sm:left-auto sm:w-96">
      <ul className="flex flex-col gap-2">
        {toasts.map((t) => (
          <ToastItem key={t.id} toast={t} onDismiss={onDismiss} />
        ))}
      </ul>
    </div>
  );
}
