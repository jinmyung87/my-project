/**
 * Brand, navigation, membership plans and monetization switches.
 * Change the brand here — every page reads it from SITE.
 */

export const SITE = {
  name: "시세나침반",
  englishName: "SiseCompass",
  tagline: "시세 너머, 방향과 영향까지",
  description:
    "금시세·달러환율·비트코인·코인·주식 시세를 한눈에. 왜 움직였는지, 어떤 추세인지, 내 지갑에 어떤 영향인지까지 매일 분석합니다.",
  url: (process.env.NEXT_PUBLIC_SITE_URL ?? "https://sisecompass.example.com").replace(/\/$/, ""),
  locale: "ko_KR",
  /** contact shown in footer / legal pages (set NEXT_PUBLIC_CONTACT_EMAIL) */
  contactEmail: process.env.NEXT_PUBLIC_CONTACT_EMAIL ?? "contact@example.com",
  /** operator info for footer/legal (전자상거래법 사업자 정보 표시) */
  company: {
    name: process.env.NEXT_PUBLIC_COMPANY_NAME ?? "(사업자명 입력 필요)",
    ceo: process.env.NEXT_PUBLIC_COMPANY_CEO ?? "(대표자 입력 필요)",
    bizNo: process.env.NEXT_PUBLIC_COMPANY_BIZNO ?? "(사업자등록번호 입력 필요)",
    mailOrderNo: process.env.NEXT_PUBLIC_COMPANY_MAILORDER ?? "(통신판매업 신고번호 입력 필요)",
    address: process.env.NEXT_PUBLIC_COMPANY_ADDRESS ?? "(주소 입력 필요)",
  },
} as const;

export interface NavItem {
  href: string;
  label: string;
  /** primary search keyword the page targets */
  keyword: string;
  short?: string;
}

export const NAV: NavItem[] = [
  { href: "/gold", label: "금시세", keyword: "금시세" },
  { href: "/exchange", label: "환율", keyword: "달러 환율" },
  { href: "/bitcoin", label: "비트코인", keyword: "비트코인 시세" },
  { href: "/analysis", label: "차트분석", keyword: "차트 분석 지지선 저항선" },
  { href: "/crypto", label: "코인", keyword: "코인 시세" },
  { href: "/stocks", label: "주식", keyword: "주식 시세" },
  { href: "/calculators", label: "계산기", keyword: "투자 계산기" },
  { href: "/calendar", label: "경제일정", keyword: "경제 캘린더 FOMC CPI 일정" },
  { href: "/history", label: "과거시세", keyword: "과거 시세 연도별 금값 환율" },
  { href: "/market-cap", label: "시총순위", keyword: "시가총액 순위" },
  { href: "/trending", label: "급등·핫", keyword: "급등 코인 주식" },
  { href: "/briefing", label: "브리핑", keyword: "오늘의 시장 브리핑" },
];

/* ───────────────────────────── Membership ───────────────────────────── */

export type PlanId = "free" | "premium" | "pro";

/** "available" = works today (free, or in the demo for paid plans); "soon" = not built yet → shown with a '준비 중' tag. */
export type FeatureStatus = "available" | "soon";

export interface PlanFeature {
  text: string;
  status: FeatureStatus;
}

export interface Plan {
  id: PlanId;
  name: string;
  priceMonthly: number; // KRW
  priceYearly?: number; // KRW
  highlight?: boolean;
  summary: string;
  /** Every feature carries its own status so pricing UIs never promise something that is not built. */
  features: PlanFeature[];
}

export const PLANS: Plan[] = [
  {
    id: "free",
    name: "무료",
    priceMonthly: 0,
    summary: "매일 확인하는 시세와 추세 진단",
    features: [
      { text: "금·환율·코인·주식 시세 (약 1분 주기 갱신, 일부 환율은 하루 단위)", status: "available" },
      { text: "추세 진단 점수와 3줄 요약", status: "available" },
      { text: "내게 미치는 영향 카드", status: "available" },
      { text: "환전·금·김프 계산기", status: "available" },
      { text: "관심자산 5개", status: "available" },
    ],
  },
  {
    id: "premium",
    name: "프리미엄",
    priceMonthly: 9900,
    priceYearly: 99000,
    highlight: true,
    summary: "코인·환율·금의 과거 유사 국면 통계와 도구",
    features: [
      { text: "코인·환율·금 유사 국면 통계 (비슷했던 과거 시점 이후의 등락 분포)", status: "available" },
      { text: "관심자산 무제한 · 광고 제거", status: "available" },
      { text: "브라우저를 닫아도 오는 가격·김프·공포탐욕지수 알림 (탭이 열려 있을 때의 알림은 무료)", status: "soon" },
      { text: "코인·환율·금 데이터 리포트", status: "soon" },
      { text: "매일 아침 브리핑 이메일 (코인·환율·금)", status: "soon" },
    ],
  },
  {
    id: "pro",
    name: "프로",
    priceMonthly: 29900,
    priceYearly: 299000,
    summary: "데이터를 직접 다루는 분을 위한 도구",
    features: [
      { text: "프리미엄의 모든 기능", status: "available" },
      { text: "알림 무제한 · 우선 발송", status: "soon" },
      { text: "지표·시세 데이터 CSV 다운로드", status: "soon" },
      { text: "블로그·카페용 시세 위젯 (광고 없음)", status: "soon" },
      { text: "신규 기능 우선 체험", status: "soon" },
    ],
  },
];

/** Length of the no-payment demo trial (days). Shared by server pages and the client PremiumProvider. */
export const DEMO_DAYS = 7;

/** Free-plan watchlist limit */
export const FREE_WATCHLIST_LIMIT = 5;

/* ───────────────────────────── Monetization switches ───────────────────────────── */

export const ADS = {
  /** Google AdSense publisher id, e.g. ca-pub-1234567890 */
  adsenseClient: process.env.NEXT_PUBLIC_ADSENSE_CLIENT ?? "",
  /** Kakao AdFit unit ids by slot name */
  adfitUnits: {
    top: process.env.NEXT_PUBLIC_ADFIT_UNIT_TOP ?? "",
    middle: process.env.NEXT_PUBLIC_ADFIT_UNIT_MIDDLE ?? "",
    side: process.env.NEXT_PUBLIC_ADFIT_UNIT_SIDE ?? "",
  },
  /** Show labeled placeholder boxes where ads will go when no ad network is configured */
  showPlaceholders: (process.env.NEXT_PUBLIC_SHOW_AD_PLACEHOLDERS ?? "true") === "true",
} as const;

export const ANALYTICS = {
  ga4Id: process.env.NEXT_PUBLIC_GA4_ID ?? "",
  naverWcsId: process.env.NEXT_PUBLIC_NAVER_ANALYTICS_ID ?? "",
  naverSiteVerification: process.env.NEXT_PUBLIC_NAVER_SITE_VERIFICATION ?? "",
  googleSiteVerification: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION ?? "",
} as const;

/** Owned channels used for retention (set real links in env) */
export const CHANNELS = {
  kakaoChannelUrl: process.env.NEXT_PUBLIC_KAKAO_CHANNEL_URL ?? "",
  telegramUrl: process.env.NEXT_PUBLIC_TELEGRAM_URL ?? "",
} as const;

/**
 * One-line nature-of-service note for premium teasers. Lives here (a plain module) on purpose: a constant
 * exported from a "use client" file becomes a client reference and breaks when a Server Component reads it.
 */
export const PREMIUM_NOTE =
  "프리미엄은 데이터·통계·알림 도구이며 투자 권유나 수익 보장이 아닙니다. 자동 생성된 통계·문장에는 오류가 있을 수 있습니다.";

export const DISCLAIMER =
  "본 서비스의 시세·추세 진단·통계는 공개 데이터를 기계적으로 가공한 참고 자료이며, 특정 자산의 매수·매도를 권유하거나 수익을 보장하지 않습니다. 시세는 출처별로 지연되거나 실제 거래 가격과 다를 수 있으며, 투자 판단과 그 결과에 대한 책임은 이용자 본인에게 있습니다. 본 서비스는 투자자문업자·금융회사가 아니며 개별 투자 상담을 제공하지 않습니다.";
