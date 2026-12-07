import Link from "next/link";
import { DISCLAIMER, NAV, SITE } from "@/lib/site";

export function Footer() {
  return (
    <footer className="mt-16 border-t border-line bg-surface">
      <div className="mx-auto max-w-6xl px-4 py-10 text-sm text-sub">
        <div className="grid gap-8 sm:grid-cols-3">
          <div>
            <p className="text-base font-extrabold text-ink">{SITE.name}</p>
            <p className="mt-1 text-xs text-muted">{SITE.tagline}</p>
            <p className="mt-3 text-xs leading-5 text-muted">{SITE.description}</p>
          </div>
          <nav aria-label="시세 바로가기">
            <p className="font-semibold text-ink">시세·분석</p>
            <ul className="mt-1 grid grid-cols-2 gap-x-3">
              {NAV.map((n) => (
                <li key={n.href}>
                  <Link href={n.href} className="inline-block py-1.5 hover:text-ink hover:underline">
                    {n.label}
                  </Link>
                </li>
              ))}
              <li>
                <Link href="/exchange/jpy" className="inline-block py-1.5 hover:text-ink hover:underline">
                  엔화 환율
                </Link>
              </li>
              <li>
                <Link href="/crypto/ethereum" className="inline-block py-1.5 hover:text-ink hover:underline">
                  이더리움 시세
                </Link>
              </li>
              <li>
                <Link href="/crypto/ripple" className="inline-block py-1.5 hover:text-ink hover:underline">
                  리플 시세
                </Link>
              </li>
            </ul>
          </nav>
          <nav aria-label="서비스 정보">
            <p className="font-semibold text-ink">서비스</p>
            <ul className="mt-1">
              <li>
                <Link href="/alerts" className="inline-block py-1.5 hover:text-ink hover:underline">
                  내 알림 (가격 알림)
                </Link>
              </li>
              <li>
                <Link href="/premium" className="inline-block py-1.5 hover:text-ink hover:underline">
                  프리미엄 멤버십
                </Link>
              </li>
              <li>
                <Link href="/about" className="inline-block py-1.5 hover:text-ink hover:underline">
                  서비스 소개·데이터 출처
                </Link>
              </li>
              <li>
                <Link href="/terms" className="inline-block py-1.5 hover:text-ink hover:underline">
                  이용약관
                </Link>
              </li>
              <li>
                <Link href="/privacy" className="inline-block py-1.5 font-semibold text-ink hover:underline">
                  개인정보처리방침
                </Link>
              </li>
              <li>
                <Link href="/disclaimer" className="inline-block py-1.5 hover:text-ink hover:underline">
                  투자 유의사항·광고 고지
                </Link>
              </li>
            </ul>
          </nav>
        </div>

        <p className="mt-8 rounded-xl bg-bg p-3 text-xs leading-5 text-muted">{DISCLAIMER}</p>
        <p className="mt-3 text-[11px] leading-5 text-muted">
          데이터 출처: Yahoo Finance, CoinGecko(Data by CoinGecko), 업비트 Open API, Alternative.me(Crypto Fear &amp; Greed Index),
          ExchangeRate-API(Rates by Exchange Rate API), gold-api.com. 시세는 지연될 수 있으며 거래 기준 가격이 아닙니다.
        </p>
        <p className="mt-3 text-[11px] leading-5 text-muted">
          상호 {SITE.company.name} · 대표 {SITE.company.ceo} · 사업자등록번호 {SITE.company.bizNo} · 통신판매업 {SITE.company.mailOrderNo} ·{" "}
          {SITE.company.address} · 문의 {SITE.contactEmail}
        </p>
        <p className="mt-2 text-[11px] text-muted">
          © {SITE.englishName}. All rights reserved.
        </p>
      </div>
    </footer>
  );
}
