@AGENTS.md

# 시세나침반 (SiseCompass) — 프로젝트 규칙 (구 임시명 superTrader; 폴더·패키지명은 그대로)

Korean premium market-information site: 금시세 · 환율(달러시세) · 비트코인 · 코인 · 주식 · 시총순위 · 핫한 종목.
Not just prices — every page answers **"왜 움직였나 / 어디로 향하나(추세 진단) / 내게 어떤 영향인가"**.

## Stack & commands
- Next.js 16 App Router with **Cache Components** (`cacheComponents: true`, `partialPrefetching: true`), React 19, TypeScript strict, Tailwind CSS v4 (CSS-first config in `src/app/globals.css`).
- `npm run dev` / `npm run build` / `npm run lint` / `npm test` (vitest) / `npm run snapshot` (refresh fallback data).
- **In this cloud container only**: Node's `fetch` needs `NODE_USE_ENV_PROXY=1` to reach the internet (e.g. `NODE_USE_ENV_PROXY=1 npm run build`). Never commit that into scripts.
- Offline / API failure is normal: every data source falls back to `src/lib/data/snapshot.json`. `MARKET_DATA_OFFLINE=1` forces the snapshot (useful for tests and builds without network).
- Parallel agents: do NOT run `next build` or `next dev` unless your task says so (they share `.next/`). Use `npx tsc --noEmit -p .` and `npx eslint <files>` and `npx vitest run <files>` to check your work.

## Next.js 16 rules that differ from older versions (read `node_modules/next/dist/docs/` when unsure)
- Caching is opt-in with the `'use cache'` directive + `cacheLife(...)` from `next/cache`. Route segment configs like `export const revalidate` / `dynamic` are NOT allowed.
- All market data goes through the cached getters in `src/lib/data/market.ts` (already `'use cache'`d). Pages just `await getGoldData()` etc. and get fully prerendered HTML (good for Naver/Google crawlers) that revalidates every ~1 min.
- Never call `Date.now()`, `new Date()` (no args) or `Math.random()` while rendering a Server Component: it breaks prerendering. Use timestamps that come with the data (`status.fetchedAt`, `quote.time`). In Client Components only read the clock inside `useEffect`/event handlers.
- `cookies()`, `headers()`, `searchParams` make a component request-time: avoid them in pages; if needed, wrap in `<Suspense>`. Premium/demo state lives on the client (localStorage) — never read cookies in pages.
- Dynamic routes (`[id]`) must export `generateStaticParams` returning at least one param. `params` is a Promise: `const { id } = await params`.
- Page/layout props helpers `PageProps<'/route/[id]'>` and `LayoutProps<'/'>` are global types.
- `next/font/google` is not reachable from this container: use the system Korean font stack already in `globals.css`.

## Code layout
- `src/lib/site.ts` — brand, nav, plans/prices, monetization config. Brand text must come from here (`SITE.name`).
- `src/lib/types.ts` — shared domain types. `src/lib/format.ts` — ALL number/date formatting (KRW 조/억/만, %, signs, KST time).
- `src/lib/sources/*` — pure fetch + normalize per provider (no Next imports; used by `scripts/build-snapshot.ts`).
- `src/lib/data/cached.ts` — `'use cache'` wrappers with snapshot fallback. `src/lib/data/market.ts` — domain aggregators used by pages: `getFxData`, `getGoldData`, `getCryptoData`, `getStockData`, `getMarketCapData`, `getTrendingData`, `getLongHistory`, `getUpbitDailyCandles`.
- `src/lib/data/universe.ts` — currencies, indices, Korean stock universe, coin Korean names, gold constants.
- `src/lib/analysis/*` — pure, unit-tested analysis (indicators, trend signal, narratives, impact, analogs, briefing). No React, no fetching.
- `src/components/*` — UI. `src/components/market/*` data display, `src/components/monetization/*` ads/affiliate/premium, `src/components/tools/*` calculators (client), `src/components/layout/*`.

## UI / content conventions
- Korean market colors: **상승 = red (`text-up`), 하락 = blue (`text-down`)**, 보합 gray. Use `ChangeText` / `toneOf()`; never hard-code green for up.
- Mobile-first (most search traffic is mobile). Tables scroll horizontally on small screens. Numbers use `tabular-nums`.
- Every market page: H1 with the search keyword (e.g. "오늘 금시세"), 3줄 요약, 추세 진단, chart, "내게 미치는 영향", calculator/tool, premium teaser, FAQ (with FAQPage JSON-LD), related links, data source + update time (KST), investment disclaimer.
- Wording: trend *diagnosis*, never buy/sell recommendations or guaranteed returns ("추세 진단이며 투자 권유가 아닙니다"). No fake testimonials, fake user counts, or fabricated statistics. Estimates must be labeled "추정".
- Affiliate/ad blocks must be labeled "광고" or "제휴" (표시광고법).
