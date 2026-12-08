/**
 * Registry of the /calculators pages (투자 계산기 종합센터). Pure data — safe to import anywhere.
 * The main app uses `calculatorSitemapEntries()` (sitemap) and `CALCULATOR_LINKS` (nav/home/related links).
 */

export type CalculatorSlug =
  | "averaging-down"
  | "average-price"
  | "compound-interest"
  | "dca"
  | "dividend"
  | "loss-recovery"
  | "profit-rate"
  | "us-stock-profit"
  | "trading-fee"
  | "leverage-liquidation";

export type CalculatorGroup = "stock" | "growth" | "cost" | "risk";

export const CALCULATOR_GROUPS: Record<CalculatorGroup, { label: string; desc: string }> = {
  stock: { label: "매수·매도 손익", desc: "평단가, 수익률, 미국주식 환차손익" },
  growth: { label: "자산 불리기", desc: "복리, 적립식, 배당금" },
  cost: { label: "비용·세금", desc: "수수료, 증권거래세, 배당소득세" },
  risk: { label: "손실·위험 관리", desc: "손실 복구, 레버리지 청산가" },
};

export interface CalculatorDef {
  slug: CalculatorSlug;
  /** short name, also the search keyword: "물타기 계산기" */
  name: string;
  /** H1 (contains the keyword) */
  h1: string;
  /** <title> without brand, keyword first */
  title: string;
  description: string;
  keywords: string[];
  /** one-line card description (no market numbers) */
  desc: string;
  group: CalculatorGroup;
  priority: number;
  /** related calculators shown at the bottom */
  related: CalculatorSlug[];
}

export const CALCULATORS: readonly CalculatorDef[] = [
  {
    slug: "averaging-down",
    name: "물타기 계산기",
    h1: "물타기 계산기 — 추가 매수 후 평단가 계산",
    title: "물타기 계산기 - 주식·코인 평단가 낮추기, 목표 평단 수량 계산",
    description:
      "보유 수량과 평단가, 추가 매수 가격·수량을 넣으면 물타기 후 새 평단가와 본전까지 필요한 상승률을 계산합니다. 목표 평단가를 만들려면 몇 주를 더 사야 하는지도 바로 확인하세요.",
    keywords: ["물타기 계산기", "주식 물타기 계산기", "코인 물타기 계산기", "평단 낮추기", "물타기 평단 계산", "목표 평단 계산"],
    desc: "추가 매수 후 새 평단가, 목표 평단까지 필요한 수량",
    group: "stock",
    priority: 0.8,
    related: ["average-price", "loss-recovery", "profit-rate", "trading-fee"],
  },
  {
    slug: "average-price",
    name: "평단가 계산기",
    h1: "평단가 계산기 — 여러 번 나눠 산 평균 매수 단가",
    title: "평단가 계산기 - 여러 번 매수한 주식·코인 평균 단가 계산",
    description:
      "분할 매수한 가격과 수량을 줄마다 입력하면 가중평균으로 평균 매수 단가(평단가), 총 매수 금액, 수수료 포함 평단을 계산합니다. 주식·코인·ETF 모두 쓸 수 있습니다.",
    keywords: ["평단가 계산기", "평균단가 계산기", "주식 평단 계산", "코인 평단가 계산", "분할매수 평단", "평균 매수가 계산"],
    desc: "분할 매수한 가격·수량으로 가중평균 매수 단가",
    group: "stock",
    priority: 0.8,
    related: ["averaging-down", "profit-rate", "trading-fee", "loss-recovery"],
  },
  {
    slug: "profit-rate",
    name: "수익률 계산기",
    h1: "주식 수익률 계산기 — 매수가·매도가로 수익금 계산",
    title: "수익률 계산기 - 주식·코인 매수가 매도가 수익금, 수익률 계산",
    description:
      "매수가, 매도가, 수량과 수수료·증권거래세를 넣으면 실제 손에 남는 수익금과 수익률, 수수료를 반영한 본전 매도가를 계산합니다.",
    keywords: ["수익률 계산기", "주식 수익률 계산기", "코인 수익률 계산기", "주식 수익금 계산", "매도 수익 계산", "본전 매도가"],
    desc: "매수가·매도가·수량으로 수수료 뺀 수익금과 수익률",
    group: "stock",
    priority: 0.8,
    related: ["trading-fee", "us-stock-profit", "average-price", "loss-recovery"],
  },
  {
    slug: "us-stock-profit",
    name: "미국주식 손익 계산기",
    h1: "미국주식 손익 계산기 — 환차손익·양도소득세까지",
    title: "미국주식 손익 계산기 - 환율 포함 원화 수익, 환차손익, 양도소득세 22%",
    description:
      "매수·매도 가격(달러)과 매수·매도 시 환율을 넣으면 원화 기준 손익을 주가 효과와 환율 효과로 나눠 보여 주고, 250만원 공제 후 양도소득세 22%를 추정합니다.",
    keywords: ["미국주식 손익 계산기", "미국주식 수익률 계산기", "해외주식 양도소득세 계산기", "미국주식 환차손익", "해외주식 세금 계산", "미국주식 양도세 250만원"],
    desc: "달러 손익을 원화로, 환차손익 분리, 양도세 22% 추정",
    group: "stock",
    priority: 0.8,
    related: ["profit-rate", "trading-fee", "dividend", "compound-interest"],
  },
  {
    slug: "compound-interest",
    name: "복리 계산기",
    h1: "복리 계산기 — 원금·월 적립·수익률로 미래 금액 계산",
    title: "복리 계산기 - 월 적립식 복리 이자, 연도별 금액표",
    description:
      "원금과 월 적립액, 연 수익률(이율), 기간, 복리 주기를 넣으면 연도별 평가액과 이자를 표와 그래프로 보여 줍니다. 단리와 비교하고 72의 법칙으로 원금이 두 배가 되는 기간도 확인하세요.",
    keywords: ["복리 계산기", "월복리 계산기", "적금 복리 계산기", "복리 이자 계산", "72의 법칙", "연복리 계산"],
    desc: "원금+월 적립, 복리 주기별 연도별 금액표·그래프",
    group: "growth",
    priority: 0.9,
    related: ["dca", "dividend", "loss-recovery", "us-stock-profit"],
  },
  {
    slug: "dca",
    name: "적립식 투자 계산기",
    h1: "적립식 투자 계산기 — 매달 모으면 얼마가 될까",
    title: "적립식 투자 계산기 - 월 적립 투자 미래 금액, 목표 금액 월 투자금",
    description:
      "매달 투자하는 금액과 기간, 가정 연 수익률로 적립식(DCA) 투자의 미래 평가액을 계산하고, 목표 금액을 만들려면 매달 얼마씩 모아야 하는지도 거꾸로 계산합니다.",
    keywords: ["적립식 투자 계산기", "적립식 계산기", "DCA 계산기", "월 적립 투자 계산", "목표 금액 계산기", "ETF 적립식 계산"],
    desc: "월 투자금으로 미래 금액, 목표 금액에 필요한 월 투자금",
    group: "growth",
    priority: 0.8,
    related: ["compound-interest", "dividend", "average-price", "loss-recovery"],
  },
  {
    slug: "dividend",
    name: "배당금 계산기",
    h1: "배당금 계산기 — 월배당·세후 배당금 계산",
    title: "배당금 계산기 - 월배당 세후 금액, 배당소득세 15.4% 계산",
    description:
      "투자금과 배당수익률(또는 주식 수와 주당 배당금), 배당 주기를 넣으면 배당소득세 15.4%를 뺀 세후 배당금과 월평균 배당금을 계산합니다. 월 N만원 배당에 필요한 투자금도 확인하세요.",
    keywords: ["배당금 계산기", "월배당 계산기", "배당소득세 계산", "세후 배당금 계산", "배당수익률 계산기", "월배당 ETF 계산기"],
    desc: "세후 배당금·월평균 배당, 월 목표 배당에 필요한 투자금",
    group: "growth",
    priority: 0.9,
    related: ["compound-interest", "dca", "us-stock-profit", "trading-fee"],
  },
  {
    slug: "trading-fee",
    name: "수수료 계산기",
    h1: "주식 수수료 계산기 — 매매 수수료·증권거래세 계산",
    title: "주식 수수료 계산기 - 매매 수수료, 증권거래세, 코인 거래 수수료",
    description:
      "매수·매도 금액과 수수료율, 증권거래세율을 넣으면 한 번 사고팔 때 드는 비용과 왕복 비용률을 계산합니다. 코인 거래 수수료와 잦은 매매의 연간 비용도 확인하세요.",
    keywords: ["주식 수수료 계산기", "증권거래세 계산", "매매 수수료 계산", "코인 수수료 계산기", "주식 거래 비용", "왕복 수수료"],
    desc: "매매 수수료·증권거래세, 왕복 비용과 연간 비용",
    group: "cost",
    priority: 0.7,
    related: ["profit-rate", "average-price", "us-stock-profit", "averaging-down"],
  },
  {
    slug: "loss-recovery",
    name: "손실 복구 계산기",
    h1: "손실 복구 계산기 — 본전까지 필요한 수익률",
    title: "손실 복구 계산기 - 손실률별 원금 회복에 필요한 수익률 표",
    description:
      "−30% 손실이면 원금을 되찾는 데 몇 %가 올라야 할까요? 손실률 또는 매입가·현재가를 넣으면 원금 회복에 필요한 수익률과, 연 수익률 가정별 회복 기간을 계산합니다.",
    keywords: ["손실 복구 계산기", "본전 계산기", "손실률 회복 수익률", "원금 회복 계산", "주식 본전 계산", "마이너스 수익률 회복"],
    desc: "−X% 손실 후 원금 회복에 필요한 수익률과 기간",
    group: "risk",
    priority: 0.7,
    related: ["averaging-down", "average-price", "leverage-liquidation", "compound-interest"],
  },
  {
    slug: "leverage-liquidation",
    name: "레버리지 청산가 계산기",
    h1: "레버리지 청산가 계산기 — 대략적 청산 가격과 위험",
    title: "레버리지 청산가 계산기 - 롱·숏 배율별 대략적 청산 가격",
    description:
      "진입가와 레버리지 배율, 롱·숏 방향, 증거금으로 격리 마진 기준 대략적인 청산 가격과 진입가 대비 거리를 계산합니다. 배율이 높을수록 작은 가격 변동에도 증거금 전부를 잃을 수 있습니다.",
    keywords: ["레버리지 청산가 계산기", "청산가 계산기", "선물 청산가 계산", "코인 레버리지 계산기", "롱 숏 청산가", "레버리지 계산기"],
    desc: "롱·숏, 배율별 대략적 청산가와 증거금 손실 위험",
    group: "risk",
    priority: 0.6,
    related: ["loss-recovery", "profit-rate", "trading-fee", "averaging-down"],
  },
];

export const CALCULATOR_HUB_PATH = "/calculators";

export function calculatorPath(slug: CalculatorSlug): string {
  return `${CALCULATOR_HUB_PATH}/${slug}`;
}

export function calculatorBySlug(slug: string): CalculatorDef | undefined {
  return CALCULATORS.find((c) => c.slug === slug);
}

export interface CalculatorLink {
  href: string;
  label: string;
  desc: string;
}

/** Calculators that already live inside market pages (linked from the hub). */
export const EMBEDDED_CALCULATOR_LINKS: readonly CalculatorLink[] = [
  { href: "/exchange#calculator", label: "환전 계산기", desc: "환율 우대율별 받는 외화와 아끼는 금액" },
  { href: "/gold#calculator", label: "금 계산기", desc: "금 무게·순도별 팔 때·살 때 예상 금액" },
  { href: "/bitcoin#calculator", label: "김프 계산기", desc: "국내 원화 시세와 해외 시세의 차이" },
  { href: "/bitcoin#return-calculator", label: "코인 평가손익 계산기", desc: "현재 시세 기준 내 평단의 평가손익" },
];

/** All calculator links for nav / home / related links (new pages first, then embedded tools). */
export const CALCULATOR_LINKS: readonly CalculatorLink[] = [
  ...CALCULATORS.map((c) => ({ href: calculatorPath(c.slug), label: c.name, desc: c.desc })),
  ...EMBEDDED_CALCULATOR_LINKS,
];

/** Sitemap entries for the hub and each calculator page (static content → monthly). */
export function calculatorSitemapEntries(): { path: string; changeFrequency: "monthly"; priority: number }[] {
  return [
    { path: CALCULATOR_HUB_PATH, changeFrequency: "monthly", priority: 0.8 },
    ...CALCULATORS.map((c) => ({ path: calculatorPath(c.slug), changeFrequency: "monthly" as const, priority: c.priority })),
  ];
}
