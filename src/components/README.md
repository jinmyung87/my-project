# Component catalog (src/components)

Everything a page needs to render a 시세나침반(SiseCompass) market page. Server Components unless marked **(client)**.
Calculators live in [`./tools/README.md`](./tools/README.md) (documented by the tools agent).

## Ground rules

- **Server → Client props must be plain data** (strings, numbers, arrays, objects, JSX). Never pass functions.
  Format numbers on the server with `src/lib/format.ts` and pass strings + numeric sort keys.
- **Never hard-code market numbers or narratives.** All text comes from the data / `src/lib/analysis/*`.
- Price direction colors: up = red (`text-up`), down = blue (`text-down`). "Good/bad for the reader" uses
  emerald/amber/gray (`ImpactCards`, `Badge variant="positive|negative|neutral"`) — never red/blue.
- No `Date.now()` / `new Date()` / `Math.random()` while rendering. Use data timestamps (`status.fetchedAt`, `quote.time`).
- Client components that read localStorage are hydration-safe: they render the free / empty state first and switch after mount.
- Premium state is a **demo** (localStorage `st_plan` + cookie `st_premium=demo`, 7 days). Server routes may check the cookie
  (`/api/premium/analogs` does). Pages must never read cookies.
- Ads: fixed positions **outside** live-updating price widgets, never refreshed, always labelled "광고", hidden for premium.
  Affiliate cards: "광고 · 제휴" + concrete disclosure, neutral CTA, no foreign crypto exchanges, no referral codes.
- Copy guardrails: trend *diagnosis* only, no buy/sell calls, no target prices, no promised returns or hit rates,
  estimates labelled "추정", no fake testimonials / user counts.

## Recommended market-page skeleton

```tsx
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { PriceHero } from "@/components/market/PriceHero";
import { SummaryLines } from "@/components/ui/SummaryLines";
import { SignalCard } from "@/components/market/SignalCard";
import { PriceChart } from "@/components/market/PriceChart";
import { InsightList } from "@/components/market/InsightList";
import { ImpactCards } from "@/components/market/ImpactCards";
import { AdSlot } from "@/components/monetization/AdSlot";
import { AffiliateCard } from "@/components/monetization/AffiliateCard";
import { AnalogsPanel } from "@/components/premium/AnalogsPanel";
import { WatchButton } from "@/components/retention/WatchButton";
import { SubscribeBox } from "@/components/retention/SubscribeBox";
import { Faq } from "@/components/ui/Faq";
import { RelatedLinks } from "@/components/ui/RelatedLinks";
import { Disclaimer } from "@/components/ui/Disclaimer";
import { Section } from "@/components/ui/Section";

export default async function GoldPage() {
  const gold = await getGoldData();
  const content = buildGoldContent(gold); // PageContent from src/lib/analysis/content/*
  return (
    <div className="space-y-6 sm:space-y-8">
      <Breadcrumbs items={[{ name: "금시세", href: "/gold" }]} />
      <PriceHero title="오늘 금시세" price={gold.krwPerDon} changePct={gold.donChangePct} status={gold.status}>
        <WatchButton item={{ id: "gold", label: "금시세", href: "/gold" }} className="mt-3" />
      </PriceHero>
      <SummaryLines lines={content.summary} asOf={gold.status.fetchedAt} />
      <AdSlot slot="top" />
      <SignalCard signal={computeSignal(gold.donHistory, { subject: "금값" })} />
      <div className="card"><PriceChart points={gold.donHistory} currency="KRW" title="금 1돈 환산가" /></div>
      <InsightList insights={content.insights} />
      <ImpactCards impacts={content.impacts} />
      {/* calculator from ./tools */}
      <AnalogsPanel asset="gold" assetName="금" />
      <AdSlot slot="middle" />
      <AffiliateCard category="gold" />
      <Faq items={content.faq} />
      <SubscribeBox source="gold" />
      <RelatedLinks current="/gold" />
      <Disclaimer extra="금 소매가격은 업체 공제율을 반영한 추정치입니다." />
    </div>
  );
}
```

---

## ui/

### `Section` (existing)
`{ id?, title?, subtitle?, action?: ReactNode, children, className? }` — titled block with `<h2>`; `scroll-mt-20` for anchors.

### `Badge` (existing, extended)
`{ children, variant?: "default"|"up"|"down"|"premium"|"warn"|"ad"|"positive"|"negative"|"neutral"|"brand", className? }`
`up/down` = price direction (red/blue). `positive/negative/neutral` = good/bad for the reader (emerald/amber/gray).
```tsx
<Badge variant="warn">유의</Badge> <Badge variant="premium">PREMIUM</Badge>
```

### `Breadcrumbs`
`{ items: { name: string; href: string }[], className? }` — visible trail + BreadcrumbList JSON-LD. **Do not include 홈** (auto-prepended). Last item = current page.
```tsx
<Breadcrumbs items={[{ name: "환율", href: "/exchange" }, { name: "엔화 환율", href: "/exchange/jpy" }]} />
```

### `SummaryLines`
`{ lines: readonly string[] (3), title? = "3줄 요약", asOf?: unixSec, id?, className? }` — numbered card; `asOf` shows "12월 7일(월) 09:00 기준".
```tsx
<SummaryLines lines={content.summary} asOf={data.status.fetchedAt} />
```

### `Faq`
`{ items: FaqItem[], title? = "자주 묻는 질문", subtitle?, id? = "faq", jsonLd? = true, defaultOpen? = 0, className? }`
`<details>` accordion (works without JS) + FAQPage JSON-LD. Answers may contain `\n` (→ paragraphs). Only one FAQPage per page: pass `jsonLd={false}` for a second FAQ block. `title=""` hides the heading.
```tsx
<Faq items={content.faq} />
```

### `RelatedLinks`
`{ current?: string, extra?: { href; label; desc? }[], title? = "함께 보면 좋은 시세", limit?, id? = "related", className? }`
Grid of internal links: `extra` first, then all NAV hubs, then popular sub pages (`/exchange/jpy`, `/exchange/eur`, `/crypto/ethereum`, `/crypto/ripple`, `/crypto/solana`). `current` is excluded. Descriptions are generic (no prices). Also exports `POPULAR_SUB_PAGES`.
```tsx
<RelatedLinks current="/exchange/jpy" extra={[{ href: "/exchange/usd", label: "달러 환율", desc: "원/달러 환율과 환전 계산" }]} />
```

### `Disclaimer`
`{ extra?: string | string[], className? }` — `DISCLAIMER` box + link to `/disclaimer`. Put at the bottom of every market page.

### `Callout`
`{ tone?: "info"|"warn"|"estimate"|"premium", title?: ReactNode, children?, className? }` — note box. Use `tone="estimate"` next to estimated numbers (title defaults to "추정").
```tsx
<Callout tone="estimate">소매 시세는 업체 공제율 범위를 반영한 추정치입니다. 거래 전 매장 고시가를 확인하세요.</Callout>
```

### `Toc`
`{ items: { id; label }[], title? = "바로가기", className? }` — chip row of in-page anchors (targets are `Section id`s).

### `Tabs` (client)
`{ items: { key; label; content: ReactNode; badge?: string }[], defaultKey?, ariaLabel?, className? }` — WAI-ARIA tabs (←/→/Home/End). **All panels are in the HTML** (inactive ones `hidden`) so crawlers see every table. Content can be server-rendered JSX.
```tsx
<Tabs ariaLabel="시가총액 순위" items={[
  { key: "world", label: "세계 자산", badge: "50", content: <SortableTable … /> },
  { key: "kr", label: "국내 주식", content: <SortableTable … /> },
]} />
```

## market/

### Existing foundation (summary)
- `PriceHero` `{ title (H1 keyword), kicker?, priceLabel?, price?, currency?="KRW", change?, changePct?, priceSuffix?, subs?: {label, value: ReactNode, pct?}[], status?, children? }`
- `SignalCard` `{ signal: TrendSignal, title?="추세 진단", compact? }` — from `computeSignal(points, { periodsPerYear, subject })`.
- `PriceChart` (client) `{ points: Point[], currency?, height?=240, ranges?, defaultRange?, title?, refLines?: {value,label}[], valueSuffix? }`
- `Sparkline` `{ values: number[], width?=96, height?=32, tone?, fill?=true, className?, label? }`
- `StatGrid` `{ items: { label, value: ReactNode, sub?, tag? }[], cols?: 2|3|4 }`
- `ChangeText` `{ value?, pct?, currency?, digits?=2, showArrow?, className? }` → "▲ 1.23%"; `PctText` `{ pct, digits?, className? }` → "+1.23%".
- `DataStatusNote` `{ status?: DataStatus, extra?, className? }` → "데이터: … · 12월 7일(월) 02:46 기준 (KST)" (+ 지연 데이터 badge).

### `InsightList`
`{ insights: Insight[], title? = "시장 해설", subtitle?, id? = "insights", showNote? = true, className? }`
Cards ordered why → driver → watch → context, labelled 왜 움직였나 / 움직이는 요인 / 주목할 점 / 알아두면 좋은 배경; left border = tone (red/blue/gray). Footnote says it is auto-generated. Also exports `INSIGHT_KIND_LABEL`.
```tsx
<InsightList insights={content.insights} />
```

### `ImpactCards`
`{ impacts: Impact[], title? = "내게 미치는 영향", subtitle?, id? = "impact", note?, linkLabel? = "관련 계산기·페이지 보기", className? }`
Audience chip, title, big `metric`, body, sentiment badge 유리/불리/중립 (emerald/amber/gray), optional link (`impact.href`). `note=""` hides the footnote.
```tsx
<ImpactCards impacts={content.impacts} />
```

### `MiniQuote`
`{ name, href?, price: number, currency: string, changePct?, spark?: number[], sub?, priceSuffix?, className? }` — small linked quote card.
```tsx
<div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
  <MiniQuote name="비트코인" sub="BTC" href="/bitcoin" price={btc.priceKrw} currency="KRW" changePct={btc.change24h} spark={btc.sparkline7d} />
  <MiniQuote name="금 1돈" href="/gold" price={gold.krwPerDon} currency="KRW" changePct={gold.donChangePct} priceSuffix="/돈" />
</div>
```

### `SortableTable` (client)
```ts
headers: { label: string; align?: "left"|"right"; sortable?: boolean; hideOnMobile?: boolean }[]
rows: { key: string; href?: string; cells: { text: string; sort?: number; tone?: "up"|"down"|"flat"; sub?: string; image?: string; badge?: string }[] }[]
initialSort?: { col: number; dir: "asc"|"desc" }   pageSize?: number ("더 보기")   caption?: string
linkCol? = 0 (column rendered as the row <Link>; use 1 when column 0 is a rank)   emptyText?   tableClassName?   className?
```
Pre-formatted strings only. Numeric columns: `align: "right"` + `sort` (raw number); first click sorts right-aligned columns descending. Cells without `sort` go last. Whole row is clickable when `href` is set; the `linkCol` cell is a real `<Link>` (crawlable). Exports types `SortableHeader`, `SortableCell`, `SortableRow`, `SortDir`.
```tsx
<SortableTable
  caption="코인 시가총액 순위"
  headers={[{ label: "#", align: "right" }, { label: "코인" }, { label: "현재가", align: "right", sortable: true }, { label: "24시간", align: "right", sortable: true }, { label: "시가총액", align: "right", sortable: true, hideOnMobile: true }]}
  rows={coins.map((c) => ({
    key: c.id,
    href: `/crypto/${c.id}`,
    cells: [
      { text: String(c.rank), sort: c.rank },
      { text: c.nameKo, sub: c.symbol, image: c.image, badge: c.upbitWarning ? "유의" : undefined },
      { text: fmtKrw(c.priceKrw), sort: c.priceKrw },
      { text: fmtPct(c.change24h), sort: c.change24h, tone: toneOf(c.change24h) },
      { text: fmtKrwUnit(c.marketCapUsd * usdkrw), sort: c.marketCapUsd },
    ],
  }))}
  linkCol={1}
  pageSize={30}
/>
```

## premium/

### `PremiumProvider` (client) — already mounted in `src/app/layout.tsx`
Exports:
- `usePremium(): { plan: "free"|"premium"|"pro"; isPremium; ready; isDemo; expiresAt: number|null (epoch ms); startDemo(plan = "premium"); endDemo() }`
  (`ready` is false during SSR/hydration — the plan is always "free" until then.)
- `startDemo(plan?)`, `endDemo()` (call from event handlers), `useHydrated()`, constants `PLAN_STORAGE_KEY` ("st_plan"), `PREMIUM_COOKIE` ("st_premium").
- **Never import a constant from a `"use client"` module into a Server Component** — it arrives as a client reference, not a value. `DEMO_DAYS` and `PREMIUM_NOTE` live in `@/lib/site`; import them from there (the `DEMO_DAYS` re-export here is deprecated and client-only).
- Demo expiry is enforced client-side and the cookie is kept in sync with localStorage.

### `PremiumTeaser` (client)
`{ title, bullets: string[], children?, cta? = "프리미엄 알아보기", id?, className? }`
Free: blurred fake preview (no numbers), lock, bullets, buttons "프리미엄 알아보기" → `/premium` and "결제 없이 7일 데모 체험" → `startDemo()`, plus the no-advice / may-contain-errors note. Premium: renders `children` (or "프리미엄 이용 중 · {title}").
**Children from a Server Component are in the page payload even for free users** — pass only non-sensitive UI or client components that fetch premium data themselves. The note text is `PREMIUM_NOTE` in `@/lib/site`.
Only tease features that actually exist today (유사 국면 통계 = `AnalogsPanel`, 관심자산 무제한, 광고 제거). Alerts, reports, CSV and widgets are not built yet — label them "준비 중" if mentioned at all.
```tsx
<PremiumTeaser
  title="관심자산 무제한 · 광고 제거"
  bullets={[`무료 플랜은 관심자산을 ${FREE_WATCHLIST_LIMIT}개까지 저장합니다`, "프리미엄은 개수 제한 없이 저장합니다", "모든 페이지의 광고·제휴 영역이 사라집니다"]}
/>
```

### `AnalogsPanel` (client)
`{ asset: "btc"|"gold"|"usdkrw"|"kospi"|"spx", assetName: string, title? = "과거 10년, 지금과 비슷했던 순간들", id? = "analogs", className? }`
Free → `PremiumTeaser`. Premium → `GET /api/premium/analogs?asset=…` (same-origin cookie) and renders `AnalogResult`: condition chips, 5/20/60(거래)일 table (표본·평균·중앙값·상승 비율·하위10%~상위10%) vs 전체 기간, range bars, recent episodes with 20-day results, method note, the API's `note`, data status. Loading skeleton; 402 → "데모 다시 시작"; 503/network → "다시 시도". (BTC horizons are calendar days "일", others "거래일".)
```tsx
<AnalogsPanel asset="btc" assetName="비트코인" />
```

### `FreeOnly` / `PremiumOnly` (client, `premium/PlanGate.tsx`)
`FreeOnly { children }` — hidden for premium (rendered during SSR). `PremiumOnly { children, fallback? }` — premium after hydration only.

### `DemoButton` (client)
`{ plan?: "premium"|"pro" = "premium", label?, className? = "btn-premium w-full" }` — for plan cards on `/premium`: starts/switches the demo, or shows "프리미엄 데모 이용 중 · …까지 · 데모 종료".
```tsx
{PLANS.filter((p) => p.id !== "free").map((p) => <DemoButton key={p.id} plan={p.id as "premium" | "pro"} />)}
```

## monetization/

### `AdSlot` (client)
`{ slot: "top"|"middle"|"side"|"bottom"|"infeed", className? }`
AdSense (`NEXT_PUBLIC_ADSENSE_CLIENT`, unit id from `NEXT_PUBLIC_ADSENSE_SLOT_<SLOT>`, else responsive auto) → else Kakao AdFit (`ADS.adfitUnits[slot]`; sizes top/bottom/infeed 320×100, middle 300×250, side 160×600) → else a dashed "광고" placeholder when `NEXT_PUBLIC_SHOW_AD_PLACEHOLDERS` ≠ "false" → else nothing.
Always labelled "광고", height reserved (top 100/90px, middle 250px, side 250/600px, bottom 250/90px, infeed 120px), one request per mount (no refresh), hidden for premium.
**Placement:** between static sections (after the 3줄 요약, between insights and FAQ, before related links) — never inside `PriceHero`, charts, tables or anything that updates live. At most ~3 per page.

### `AdScripts` (client) — already mounted in the root layout
Loads AdSense (or, if AdSense is not configured, Kakao AdFit) once per document; nothing for premium users.

### `AffiliateCard` (Server) + `src/lib/affiliates.ts`
`{ category: "gold"|"fx"|"crypto"|"stocks", hideForPremium? = true, className? }`
Top label "광고 · 제휴" + concrete disclosure first; title/desc/factual bullets; neutral CTA ("자세히 보기"/"알아보기") with `rel="sponsored nofollow noopener"` (new tab); 심의필 번호 when set; risk note.
No URL configured → shown only when placeholders are on, with a disabled "제휴사 연결 예정" button.
Copy: gold = KRX 금시장 금현물 계좌, fx = 환전 우대·외화 충전 카드, crypto = FIU 신고 국내 원화마켓 거래소, stocks = 증권사 비대면 계좌 개설 이벤트.
Env per category (`GOLD|FX|CRYPTO|STOCKS`): `NEXT_PUBLIC_AFF_<CAT>_URL` (https only; referral params stripped; foreign crypto exchanges rejected), `_NAME` (advertiser), `_REVIEW_NO` (금융상품 광고 심의필), `_BILLING` (`flat` default → "광고비" disclosure | `performance` → "수수료" disclosure).
Keep it away from neutral comparison tables (금소법: 광고와 중립 정보 분리).
```tsx
<AffiliateCard category="crypto" />
```
`lib/affiliates.ts` also exports `getAffiliate(category)`, `sanitizeAffiliateUrl(url, category)`, `disclosureFor(billing, advertiser)`, `AFFILIATE_CATEGORIES`.

## retention/

### Watchlist store (`retention/watchlistStore.ts`, client-only module)
localStorage `st_watchlist`, synced across components and tabs (useSyncExternalStore). Exports `useWatchlist() → { items, ready }`, `addWatch(item, limit?)`, `removeWatch(id)`, `toggleWatch(item, limit?) → "added"|"removed"|"limit"`, `clearWatchlist()`, `getWatchlist()`, type `WatchItem { id; label; href (internal path only); addedAt? }`.
**Id convention** (the home page maps ids → quotes): `gold`, `fx:usd`, `fx:jpy`, `coin:bitcoin`, `coin:ethereum`, `stock:005930`, `stock:AAPL`, `index:kospi`.

### `WatchButton` (client)
`{ item: { id; label; href }, size?: "sm"|"md", className? }` — "☆ 관심 추가" toggle (`aria-pressed`). Free plan: `FREE_WATCHLIST_LIMIT` (5) items, then an inline message linking `/premium`.
```tsx
<WatchButton item={{ id: "coin:ethereum", label: "이더리움", href: "/crypto/ethereum" }} />
```

### `WatchlistBar` (client) — for the home page
`{ quotes?: Record<id, { price: string; changePct?: number }>, suggestions?: WatchItem[], title? = "내 관심자산", className? }`
Chips of saved items (link + live quote when `quotes[id]` exists + remove button); empty state explains the ☆ buttons and offers one-tap `suggestions`.
```tsx
<WatchlistBar
  quotes={{ gold: { price: fmtKrw(gold.krwPerDon) + "/돈", changePct: gold.donChangePct }, "coin:bitcoin": { price: fmtKrw(btc.priceKrw), changePct: btc.change24h } }}
  suggestions={[{ id: "coin:bitcoin", label: "비트코인", href: "/bitcoin" }, { id: "gold", label: "금시세", href: "/gold" }, { id: "fx:usd", label: "달러 환율", href: "/exchange/usd" }]}
/>
```

### `SubscribeBox` (client)
`{ source? = "unknown", title? = "매일 아침 3줄 시장 브리핑", description?, className? }`
Email + required 개인정보 수집·이용 동의 (항목·목적·보유기간·거부권, link `/privacy`, not pre-checked) + optional 광고성 정보 수신 동의 (정보통신망법 제50조) → `POST /api/subscribe`. Honest success text in demo mode ("이메일이 저장되지 않았습니다"). Shows 카카오톡 채널 / 텔레그램 buttons when `NEXT_PUBLIC_KAKAO_CHANNEL_URL` / `NEXT_PUBLIC_TELEGRAM_URL` are set.
```tsx
<SubscribeBox source="home" />
```

### `ShareButton` (client)
`{ title?, text?, path?, label? = "공유하기", className? }` — Web Share sheet on mobile, clipboard copy elsewhere ("링크 복사됨").

## layout/

- `Header`, `Footer` (existing, in the root layout).
- `Analytics` (client, mounted in the root layout): GA4 (`NEXT_PUBLIC_GA4_ID`) + Naver Analytics (`NEXT_PUBLIC_NAVER_ANALYTICS_ID`, `wcs_do()` on every client navigation). Renders nothing when unset.
  Also exports `trackEvent(name, params?)` for **client components** (no-op without GA4). Events used: `subscribe`, `watchlist_add`, `channel_click`, `share`.

## seo/

- `JsonLd { data: JsonLd | JsonLd[] }` — use with builders from `src/lib/seo.ts` (`faqJsonLd`, `breadcrumbJsonLd`, `articleJsonLd`, …). `Faq` and `Breadcrumbs` already emit their own JSON-LD.

## API

### `POST /api/subscribe`
Body `{ email, privacyConsent: true, marketingConsent?: boolean, source?: string, hp?: "" }` (`consent: true` also accepted).
→ `200 { ok: true, mode: "webhook" | "demo" }`, `400 { ok: false, error: "invalid_json"|"invalid_email"|"consent_required", message }`, `413`, `502 { error: "upstream_error" }`; other methods 405.
Forwards `{ email, privacyConsent, marketingConsent, marketingConsentAt, source, createdAt }` to `NEWSLETTER_WEBHOOK_URL` (5 s timeout, optional `X-Webhook-Secret` from `NEWSLETTER_WEBHOOK_SECRET`); without it, logs a masked email and returns `mode: "demo"`.

## Environment variables used by these components

| Variable | Used by |
|---|---|
| `NEXT_PUBLIC_ADSENSE_CLIENT`, `NEXT_PUBLIC_ADSENSE_SLOT_{TOP,MIDDLE,SIDE,BOTTOM,INFEED}` | AdSlot, AdScripts |
| `NEXT_PUBLIC_ADFIT_UNIT_{TOP,MIDDLE,SIDE}` | AdSlot, AdScripts |
| `NEXT_PUBLIC_SHOW_AD_PLACEHOLDERS` (default `"true"`) | AdSlot, AffiliateCard |
| `NEXT_PUBLIC_AFF_{GOLD,FX,CRYPTO,STOCKS}_{URL,NAME,REVIEW_NO,BILLING}` | AffiliateCard |
| `NEXT_PUBLIC_GA4_ID`, `NEXT_PUBLIC_NAVER_ANALYTICS_ID` | Analytics |
| `NEXT_PUBLIC_KAKAO_CHANNEL_URL`, `NEXT_PUBLIC_TELEGRAM_URL` | SubscribeBox |
| `NEWSLETTER_WEBHOOK_URL`, `NEWSLETTER_WEBHOOK_SECRET` (server only) | /api/subscribe |
