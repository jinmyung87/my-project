"use client"; // Error boundaries must be Client Components

import { useEffect } from "react";
import { SITE } from "@/lib/site";
import "./globals.css";

/** Replaces the root layout when the layout itself throws — must render its own <html> and <body>. */
export default function GlobalError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <html lang="ko">
      <body className="flex min-h-screen items-center justify-center p-4">
        <title>{`일시적인 오류 | ${SITE.name}`}</title>
        <main className="card w-full max-w-md text-center" role="alert">
          <p className="text-sm font-extrabold text-ink">{SITE.name}</p>
          <h1 className="mt-2 text-xl font-extrabold tracking-tight text-ink">일시적인 오류가 발생했습니다</h1>
          <p className="mt-2 text-sm leading-6 text-sub">서비스를 불러오는 중 문제가 생겼습니다. 잠시 후 다시 시도해 주세요.</p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <button type="button" className="btn-primary" onClick={() => retry()}>
              다시 시도
            </button>
            {/* a plain <a>: the router may be unusable when the root layout has failed */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/" className="btn-ghost">
              홈으로
            </a>
          </div>
          {error.digest && <p className="num mt-4 text-[11px] text-muted">오류 코드: {error.digest}</p>}
        </main>
      </body>
    </html>
  );
}
