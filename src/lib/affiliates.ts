/**
 * Affiliate / sponsored offers shown by <AffiliateCard>. Configure real links with env vars:
 *   NEXT_PUBLIC_AFF_{GOLD|FX|CRYPTO|STOCKS}_URL        landing page (https only; empty → card hidden or placeholder)
 *   NEXT_PUBLIC_AFF_{...}_NAME                         advertiser name shown on the card (optional)
 *   NEXT_PUBLIC_AFF_{...}_REVIEW_NO                    금융상품 광고 심의필 번호 (required by law for financial-product ads)
 *   NEXT_PUBLIC_AFF_{...}_BILLING                      "flat" (정액 광고, default) | "performance" (가입·이용 성과 수수료)
 *
 * Compliance rules (docs/research/02-competitors-monetization.md §5, §8):
 *  - Financial products (증권·은행·카드·가상자산) are sold as FLAT media ads with advertiser-provided, reviewed copy.
 *  - Crypto: only exchanges registered with 금융정보분석원(FIU) that run KRW markets. Never foreign/unregistered exchanges,
 *    never referral codes, never "거래하기"/"매수하기" buttons. A guard below drops known foreign-exchange URLs.
 *  - Every card says "광고" up front plus a concrete (non-conditional) disclosure sentence.
 *  - Do not put estimates (e.g. "연 OO만원 절약") in offer copy.
 */

export type AffiliateCategory = "gold" | "fx" | "crypto" | "stocks";
export type AffiliateBilling = "flat" | "performance";

export interface AffiliateOffer {
  category: AffiliateCategory;
  /** short kicker, e.g. "금 투자 계좌" */
  kicker: string;
  title: string;
  desc: string;
  /** factual bullet points (no estimates, no return claims) */
  points: string[];
  /** neutral CTA only: "자세히 보기" / "알아보기" */
  cta: string;
  /** sanitized https URL ("" when not configured or rejected) */
  url: string;
  advertiser: string;
  billing: AffiliateBilling;
  /** concrete disclosure sentence (표시광고법·추천보증 심사지침) */
  disclosure: string;
  /** 금융상품 광고 심의필 번호 — rendered when present */
  reviewNo: string;
  /** true for financial-product ads (need advertiser copy + reviewNo) */
  financial: boolean;
  /** risk note shown in small print */
  caution: string;
}

/** Foreign / unregistered crypto exchanges — never link to these (특금법 미신고 영업 조력 위험). */
const BLOCKED_CRYPTO_HOSTS = [
  "binance",
  "bybit",
  "okx",
  "bitget",
  "mexc",
  "gate.io",
  "gate.com",
  "kucoin",
  "htx",
  "huobi",
  "bingx",
  "coinbase",
  "kraken",
  "crypto.com",
  "bitmex",
  "deribit",
  "phemex",
  "lbank",
  "bitmart",
  "coinex",
  "poloniex",
  "whitebit",
  "bitfinex",
];

/** Query params that carry referral / invite codes — stripped from every affiliate URL. */
const REFERRAL_PARAMS = /^(ref|refid|ref_id|refcode|ref_code|referral|referral_code|referralcode|referrer|invite|invite_code|invitecode|invitation|inviter|affiliate_code|aff_code|promo_ref)$/i;

/**
 * https-only, referral params removed; crypto URLs pointing at foreign exchanges are rejected.
 * Returns "" for anything unusable.
 */
export function sanitizeAffiliateUrl(raw: string | undefined, category: AffiliateCategory): string {
  const s = (raw ?? "").trim();
  if (!s) return "";
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    return "";
  }
  if (u.protocol !== "https:") return "";
  const host = u.hostname.toLowerCase();
  // substring match on purpose: fail safe (also catches look-alike mirrors such as "binance-kr.example")
  if (category === "crypto" && BLOCKED_CRYPTO_HOSTS.some((b) => host.includes(b))) return "";
  for (const key of Array.from(u.searchParams.keys())) {
    if (REFERRAL_PARAMS.test(key)) u.searchParams.delete(key);
  }
  return u.toString();
}

function billingOf(v: string | undefined): AffiliateBilling {
  return v === "performance" ? "performance" : "flat";
}

export function disclosureFor(billing: AffiliateBilling, advertiser: string): string {
  return billing === "performance"
    ? "이 링크를 통해 가입·이용하면 운영자가 제휴사로부터 수수료를 받습니다."
    : `운영자가 광고주${advertiser ? `(${advertiser})` : ""}로부터 광고비를 받고 게재하는 광고입니다. 운영자는 상품을 판매·중개하지 않습니다.`;
}

// NEXT_PUBLIC_* must be read with static property access so Next.js can inline them in client bundles.
const ENV = {
  gold: {
    url: process.env.NEXT_PUBLIC_AFF_GOLD_URL,
    name: process.env.NEXT_PUBLIC_AFF_GOLD_NAME,
    reviewNo: process.env.NEXT_PUBLIC_AFF_GOLD_REVIEW_NO,
    billing: process.env.NEXT_PUBLIC_AFF_GOLD_BILLING,
  },
  fx: {
    url: process.env.NEXT_PUBLIC_AFF_FX_URL,
    name: process.env.NEXT_PUBLIC_AFF_FX_NAME,
    reviewNo: process.env.NEXT_PUBLIC_AFF_FX_REVIEW_NO,
    billing: process.env.NEXT_PUBLIC_AFF_FX_BILLING,
  },
  crypto: {
    url: process.env.NEXT_PUBLIC_AFF_CRYPTO_URL,
    name: process.env.NEXT_PUBLIC_AFF_CRYPTO_NAME,
    reviewNo: process.env.NEXT_PUBLIC_AFF_CRYPTO_REVIEW_NO,
    billing: process.env.NEXT_PUBLIC_AFF_CRYPTO_BILLING,
  },
  stocks: {
    url: process.env.NEXT_PUBLIC_AFF_STOCKS_URL,
    name: process.env.NEXT_PUBLIC_AFF_STOCKS_NAME,
    reviewNo: process.env.NEXT_PUBLIC_AFF_STOCKS_REVIEW_NO,
    billing: process.env.NEXT_PUBLIC_AFF_STOCKS_BILLING,
  },
} satisfies Record<AffiliateCategory, { url?: string; name?: string; reviewNo?: string; billing?: string }>;

type OfferCopy = Pick<AffiliateOffer, "kicker" | "title" | "desc" | "points" | "cta" | "financial" | "caution">;

const COPY: Record<AffiliateCategory, OfferCopy> = {
  gold: {
    kicker: "금 투자 계좌",
    title: "KRX 금시장 금현물 계좌 (증권사)",
    desc: "한국거래소(KRX) 금시장에서 순도 99.99% 금을 1g 단위로 사고팔 수 있는 증권사 계좌입니다.",
    points: [
      "장내 매매차익은 현행 세법상 양도소득세·배당소득세가 과세되지 않습니다",
      "계좌에 보유하는 동안에는 부가가치세가 붙지 않고, 실물로 인출할 때 부가가치세 10%가 부과됩니다",
      "매매 수수료와 실물 인출 비용은 증권사마다 다르니 조건을 비교해 보세요",
    ],
    cta: "자세히 보기",
    financial: true,
    caution: "세제는 법령 개정으로 바뀔 수 있으며, 금 가격 변동으로 원금 손실이 발생할 수 있습니다.",
  },
  fx: {
    kicker: "환전·해외결제",
    title: "환전 수수료 우대 · 외화 충전 카드",
    desc: "은행 환전 우대나 외화를 미리 충전해 쓰는 카드를 이용하면 창구 현찰 환전보다 환전 비용을 줄일 수 있습니다.",
    points: [
      "환전 우대율·충전 수수료·해외 결제 수수료는 은행·카드사마다 다릅니다",
      "현지 ATM 인출 수수료와 재환전 조건도 함께 확인하세요",
    ],
    cta: "자세히 보기",
    financial: true,
    caution: "환율과 수수료 조건은 수시로 바뀔 수 있습니다. 이용 전 금융회사의 상품설명서와 약관을 확인하세요.",
  },
  crypto: {
    kicker: "가상자산 거래소",
    title: "금융정보분석원(FIU)에 신고된 국내 원화마켓 거래소",
    desc: "특정금융정보법에 따라 금융정보분석원(FIU)에 신고를 마친 국내 가상자산사업자인지 먼저 확인하세요. 신고 현황은 FIU 홈페이지에 공개됩니다.",
    points: [
      "미신고 해외 거래소는 국내 이용자 보호를 받기 어렵습니다",
      "원화 입출금은 거래소와 제휴한 실명확인 은행 계좌로만 가능합니다",
    ],
    cta: "알아보기",
    financial: true,
    caution: "가상자산은 가격 변동성이 매우 크고 원금 손실이 발생할 수 있으며, 예금자보호 대상이 아닙니다.",
  },
  stocks: {
    kicker: "증권 계좌",
    title: "증권사 비대면 계좌 개설 이벤트",
    desc: "여러 증권사가 비대면으로 계좌를 처음 개설하는 고객에게 수수료 우대 등의 혜택을 제공합니다.",
    points: ["혜택 조건·기간은 증권사 공지에서 확인하세요", "우대 기간이 끝나면 일반 수수료가 적용됩니다"],
    cta: "자세히 보기",
    financial: true,
    caution: "투자 전 상품설명서를 확인하세요. 주식은 원금 손실이 발생할 수 있으며, 예금자보호 대상이 아닙니다.",
  },
};

export function getAffiliate(category: AffiliateCategory): AffiliateOffer {
  const env = ENV[category];
  const advertiser = (env.name ?? "").trim();
  const billing = billingOf(env.billing);
  return {
    category,
    ...COPY[category],
    url: sanitizeAffiliateUrl(env.url, category),
    advertiser,
    billing,
    disclosure: disclosureFor(billing, advertiser),
    reviewNo: (env.reviewNo ?? "").trim(),
  };
}

export const AFFILIATE_CATEGORIES: AffiliateCategory[] = ["gold", "fx", "crypto", "stocks"];
