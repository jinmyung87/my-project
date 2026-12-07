"use client"; // Error boundaries must be Client Components

import Link from "next/link";
import { useEffect } from "react";

export default function ErrorPage({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="mx-auto max-w-2xl py-8 sm:py-14">
      <div className="card text-center" role="alert">
        <h1 className="text-2xl font-extrabold tracking-tight text-ink">일시적인 오류가 발생했습니다</h1>
        <p className="mt-2 text-sm leading-6 text-sub">
          페이지를 불러오는 중 문제가 생겼습니다. 시세 데이터 제공처의 응답이 늦을 때 발생할 수 있습니다. 잠시 후 다시 시도해 주세요.
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <button type="button" className="btn-primary" onClick={() => retry()}>
            다시 시도
          </button>
          <Link href="/" className="btn-ghost">
            홈으로
          </Link>
        </div>
        {error.digest && <p className="num mt-4 text-[11px] text-muted">오류 코드: {error.digest}</p>}
      </div>
    </div>
  );
}
