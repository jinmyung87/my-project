import Link from "next/link";
import { NAV, SITE } from "@/lib/site";

/** 404 — Korean message with links back to the market hubs. (Next adds noindex for not-found responses.) */
export default function NotFound() {
  return (
    <div className="mx-auto max-w-2xl space-y-6 py-8 sm:py-14">
      <div className="card text-center">
        <p className="num text-sm font-semibold text-muted">404</p>
        <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-ink">페이지를 찾을 수 없습니다</h1>
        <p className="mt-2 text-sm leading-6 text-sub">
          주소가 바뀌었거나 삭제된 페이지입니다. 주소를 다시 확인하시거나 아래 시세 페이지에서 찾아보세요.
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <Link href="/" className="btn-primary">
            {SITE.name} 홈으로
          </Link>
          <Link href="/briefing" className="btn-ghost">
            오늘의 시장 브리핑
          </Link>
        </div>
      </div>
      <nav aria-label="시세 바로가기" className="card">
        <h2 className="text-base font-bold text-ink">시세 바로가기</h2>
        <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {NAV.map((n) => (
            <li key={n.href}>
              <Link href={n.href} className="block rounded-xl border border-line px-3 py-2.5 text-center text-sm font-medium text-ink hover:bg-bg">
                {n.label}
              </Link>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-xs text-muted">
          찾는 통화나 코인이 있다면{" "}
          <Link href="/exchange" className="link">
            환율 전체
          </Link>
          {" · "}
          <Link href="/crypto" className="link">
            코인 시세 전체
          </Link>
          에서 확인할 수 있습니다.
        </p>
      </nav>
    </div>
  );
}
