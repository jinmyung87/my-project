import Link from "next/link";
import { NAV } from "@/lib/site";
import { Section } from "./Section";

export interface RelatedLink {
  href: string;
  label: string;
  /** one-line description (no market numbers — they would go stale) */
  desc?: string;
}

/** One-line descriptions for hub pages. Generic on purpose: no prices, so they never go stale. */
const HUB_DESC: Record<string, string> = {
  "/gold": "국제 금값을 순금 1돈 원화 가격으로 환산하고 추세를 진단합니다",
  "/exchange": "달러·엔·유로 등 주요 통화 환율과 환전 금액 계산",
  "/bitcoin": "비트코인 원화·달러 시세, 김치 프리미엄, 공포·탐욕 지수",
  "/analysis": "지지선·저항선과 ICT 구조로 본 오늘의 상승·하락 우위",
  "/crypto": "시가총액 상위 코인과 업비트 원화마켓 시세 한눈에",
  "/stocks": "코스피·코스닥·미국 지수와 국내외 대형주 시세",
  "/market-cap": "세계 자산·기업·코인 시가총액 순위를 원화로",
  "/trending": "지금 많이 오르고 많이 거래되는 코인·주식",
  "/briefing": "금·환율·코인·주식의 오늘 움직임을 3줄로 정리",
  "/calculators": "물타기·평단가·복리·배당·손실 복구 등 투자 계산기 모음",
  "/calendar": "FOMC·CPI·고용지표 발표와 증시 휴장일을 한국시간으로",
  "/history": "연도별·날짜별 금값·환율·비트코인·지수 과거 시세",
};

/** Popular sub pages (high search volume) linked from every page for internal linking. */
export const POPULAR_SUB_PAGES: RelatedLink[] = [
  { href: "/exchange/jpy", label: "엔화 환율", desc: "100엔 기준 엔화 시세와 여행 환전 계산" },
  { href: "/exchange/eur", label: "유로 환율", desc: "유로화 원화 환율과 환전 시 받는 금액" },
  { href: "/crypto/ethereum", label: "이더리움 시세", desc: "이더리움 원화 가격·김프와 추세 진단" },
  { href: "/crypto/ripple", label: "리플 시세", desc: "리플(XRP) 원화 시세와 거래 동향" },
  { href: "/crypto/solana", label: "솔라나 시세", desc: "솔라나(SOL) 원화 시세와 추세 진단" },
];

/** Tool pages appended after the popular sub pages (return-visit features). */
export const TOOL_PAGES: RelatedLink[] = [
  { href: "/alerts", label: "내 가격 알림", desc: "정한 가격·등락폭·김프·지지/저항 구간 도달 시 브라우저 알림" },
  { href: "/what-if", label: "그때 투자했더라면?", desc: "과거에 넣은 돈이 지금 얼마인지 자산별로 비교" },
  { href: "/heatmap", label: "시장 히트맵", desc: "코인·국내·미국 주식 등락을 한 화면 색으로" },
  { href: "/precious-metals", label: "귀금속 시세", desc: "금·은·백금·팔라듐 1g·1돈 원화 환산" },
];

const KEYWORD_LABEL: Record<string, string> = {
  "/gold": "오늘 금시세",
  "/exchange": "달러 환율",
  "/bitcoin": "비트코인 시세",
  "/analysis": "오늘의 차트 분석",
  "/crypto": "코인 시세",
  "/stocks": "주식 시세",
  "/market-cap": "시가총액 순위",
  "/trending": "급등·인기 종목",
  "/briefing": "오늘의 시장 브리핑",
  "/calculators": "투자 계산기",
  "/calendar": "경제 일정(한국시간)",
  "/history": "과거 시세 조회",
};

/**
 * Internal-link grid: `extra` links first, then all hub pages (NAV) and popular sub pages.
 * `current` (the page's own path) is excluded. Good for SEO crawl depth and for "다음에 볼 것" UX.
 */
export function RelatedLinks({
  current,
  extra = [],
  title = "함께 보면 좋은 시세",
  limit,
  id = "related",
  className = "",
}: {
  /** current page path to exclude, e.g. "/gold" */
  current?: string;
  extra?: RelatedLink[];
  title?: string;
  /** max number of links (default: all) */
  limit?: number;
  id?: string;
  className?: string;
}) {
  const hubs: RelatedLink[] = NAV.map((n) => ({ href: n.href, label: KEYWORD_LABEL[n.href] ?? n.label, desc: HUB_DESC[n.href] }));
  const seen = new Set<string>();
  const links: RelatedLink[] = [];
  for (const l of [...extra, ...hubs, ...POPULAR_SUB_PAGES, ...TOOL_PAGES]) {
    const href = l.href.replace(/\/$/, "") || "/";
    if (href === current || seen.has(href)) continue;
    seen.add(href);
    links.push(l);
  }
  const shown = typeof limit === "number" ? links.slice(0, limit) : links;
  if (!shown.length) return null;
  return (
    <Section id={id} title={title || undefined} className={className}>
      <nav aria-label={title || "관련 페이지"}>
        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((l) => (
            <li key={l.href}>
              <Link
                href={l.href}
                className="group flex h-full items-start justify-between gap-3 rounded-xl border border-line bg-surface px-4 py-3 transition-colors hover:border-brand-2/40 hover:bg-bg"
              >
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-ink group-hover:text-brand-2">{l.label}</span>
                  {l.desc && <span className="mt-0.5 block text-xs leading-5 text-muted">{l.desc}</span>}
                </span>
                <span aria-hidden="true" className="mt-0.5 shrink-0 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-brand-2">
                  →
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </Section>
  );
}
