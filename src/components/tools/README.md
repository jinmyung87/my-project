# src/components/tools — 계산기 ("내게 미치는 영향"을 내 숫자로)

Four interactive calculators for the market pages. Each one is a **`"use client"` component that takes plain-data props
only** (no functions), renders its own `.card`, and keeps all math in `calc.ts` (pure, unit-tested,
server-safe).

| Component | File | Used on | What it answers |
|---|---|---|---|
| `ExchangeCalculator` | `ExchangeCalculator.tsx` | `/exchange`, `/exchange/[currency]` | "100만원 환전하면 얼마 받나, 우대율로 얼마 아끼나" |
| `GoldCalculator` | `GoldCalculator.tsx` | `/gold` (팔 때 섹션) | "내 금(돈/g, 24K/18K/14K) 팔면·사면 얼마" |
| `KimchiCalculator` | `KimchiCalculator.tsx` | `/bitcoin`, `/crypto`, `/crypto/[coin]` | "업비트에서 사면 해외보다 얼마 더(덜) 내나" |
| `ReturnCalculator` | `ReturnCalculator.tsx` | `/bitcoin`, `/crypto/[coin]`, `/stocks` (종목 카드), `/exchange/usd` (환테크) | "내 평단 기준 손익·수익률·본전까지 몇 %" |

## Rules for pages

- Import each calculator **directly** from its file (there is no barrel, so a page only ships the calculator it uses).
- Wrap it in your page's section, e.g. `<Section id="calculator" title="환전 계산기">…</Section>`. The calculator
  renders a `.card`; its optional `title` prop becomes an `<h3>` inside the card, so you can leave it out when the
  section already has an `<h2>`.
- Pass `asOf={data.status.fetchedAt}` (unix seconds) so the card shows "시세 기준: 12월 7일(월) 03:06 (KST)".
- Map heavy data with the helpers in `calc.ts` **on the server**. `toExchangeRates(fx.rates)` and
  `toKimchiCoins(crypto.coins)` drop the 1-year histories, which would otherwise be serialized into the client
  payload.
- Each calculator returns `null` when it gets an empty list (`rates=[]`, `coins=[]`). Guard with `data && …` as
  usual.
- Initial render is deterministic (no clock, no random, no localStorage), so it is prerender- and hydration-safe.
- Everything is labeled honestly: estimated outputs carry an amber **추정** tag plus a one-line explanation, formulas
  are shown, and there are no buy/sell calls and no exchange links. Do not add "지금 사세요"-type copy around them.
- Colors follow the Korean convention via `toneOf`/`toneClass`: 이익·프리미엄 = red (`text-up`), 손실·역프리미엄 = blue
  (`text-down`).

---

## ExchangeCalculator

환전 계산기: 현찰 살 때 (원화 → 외화) / 현찰 팔 때 (외화 → 원화) / 송금 보낼 때, with a 환율 우대율 slider and
presets (0·30·50·70·90·100%).
Applied rate = 매매기준율 × (1 ± spread × (1 − 우대율)). Both amount fields are editable, and the one typed in last
drives the other, so "100만원으로 몇 달러?" and "¥50,000 사려면 얼마?" both work. Output: the converted amount, the
applied rate (per 1 or per 100 units), savings vs 0% 우대 (KRW), and the spread cost vs 매매기준율. JPY/VND are
quoted per 100.

```ts
interface ExchangeCalculatorProps {
  rates: ExchangeRateInput[];   // toExchangeRates(fx.rates)
  defaultCode?: string;         // "USD" (falls back to the first row)
  defaultMode?: "cashBuy" | "cashSell" | "wireSend"; // "cashBuy"
  defaultKrw?: number;          // 1_000_000
  defaultPreference?: number;   // 우대율 0–100, default 50
  title?: string; asOf?: number; className?: string;
}
// ExchangeRateInput = { code, name, flag, unit, price /* KRW per `unit` */, cashSpread, wireSpread }
```

```tsx
// src/app/exchange/[currency]/page.tsx (Server Component)
import { getFxData } from "@/lib/data/market";
import { ExchangeCalculator } from "@/components/tools/ExchangeCalculator";
import { toExchangeRates } from "@/components/tools/calc";

const fx = await getFxData();
{fx && (
  <ExchangeCalculator rates={toExchangeRates(fx.rates)} defaultCode={def.code /* "JPY" */} asOf={fx.status.fetchedAt} />
)}
```

## GoldCalculator

내 금 계산기. Inputs are weight (돈/g toggle, which converts the value, plus presets 반 돈·1돈·3돈·10돈 / 1g·3.75g·10g·100g)
and purity (24K 99.9% / 18K 75% / 14K 58.5%). Output: **금은방에 팔 때 예상** range (headline), 국제시세 환산가 (gold
content value), 살 때 예상 range, and the gap between buying and selling. The data layer's 24K 1돈 `retail` ranges are
scaled by weight × gold content. For 18K/14K it adds two notes: 매입 may deduct more, and buying adds 공임, so only the
metal value is estimated. It also explains VAT 10% and 매입 수수료, shows the multipliers (산식), and includes a short
store checklist.

```ts
interface GoldCalculatorProps {
  krwPerDon: number;                 // gold.krwPerDon (국제시세 환산 24K 1돈)
  retail: { buyLow; buyHigh; sellLow; sellHigh }; // gold.retail (24K 1돈, KRW, already 추정)
  defaultWeight?: number;            // 1 (in defaultUnit)
  defaultUnit?: "don" | "g";         // "don"
  defaultPurity?: "24K" | "18K" | "14K"; // "24K"
  title?: string; asOf?: number; className?: string;
}
```

```tsx
// src/app/gold/page.tsx
import { GoldCalculator } from "@/components/tools/GoldCalculator";
const gold = await getGoldData();
{gold && <GoldCalculator krwPerDon={gold.krwPerDon} retail={gold.retail} asOf={gold.status.fetchedAt} />}
// 돌반지 section: <GoldCalculator … defaultWeight={1} /> · 18K 반지 매도 section: defaultPurity="18K"
```

## KimchiCalculator

김프 계산기. The user enters a KRW amount (presets 10만·100만·1,000만원) and picks a coin. Output: premium % (red, or
blue for 역프리미엄), coins received on Upbit vs at the global price, and how much more (or less) KRW you pay than the
global price. Positive premium: explains that if the premium shrinks to 0% the KRW value falls by that amount.
Negative: explains 역프리미엄(역김프). Global price = global USD price × USD/KRW. Fees are excluded, and it states that it
does not recommend foreign exchanges or arbitrage.

```ts
interface KimchiCalculatorProps {
  coins: KimchiCoinInput[];   // toKimchiCoins(crypto.coins, limit = 30)
  defaultSymbol?: string;     // "BTC" (falls back to the first coin!)
  defaultKrw?: number;        // 1_000_000
  title?: string; asOf?: number; className?: string;
}
// KimchiCoinInput = { symbol, nameKo, globalKrw /* coin.priceKrw */, upbitKrw }
```

```tsx
// src/app/bitcoin/page.tsx
import { KimchiCalculator } from "@/components/tools/KimchiCalculator";
import { toKimchiCoins } from "@/components/tools/calc";
const crypto = await getCryptoData();
const kimchiCoins = crypto ? toKimchiCoins(crypto.coins) : [];
{crypto && kimchiCoins.length > 0 && (
  <KimchiCalculator coins={kimchiCoins} defaultSymbol="BTC" asOf={crypto.status.fetchedAt} />
)}

// src/app/crypto/[coin]/page.tsx: render ONLY when the coin is on Upbit, and widen the list so it is included
{coin.upbitKrw && <KimchiCalculator coins={toKimchiCoins(crypto.coins, 100)} defaultSymbol={coin.symbol} asOf={…} />}
```

## ReturnCalculator

수익률(평가손익) 계산기. Inputs: 매수 평균가, then 투자금(매입금액) **or** 보유 수량 (toggle; switching keeps the same
position), and an optional fee % applied to the buy and again to the sell. Output: 평가손익 (signed, colored), 수익률,
평가금액, 매입금액, 손익분기 가격, and the move needed to break even ("현재가에서 +9.88% 올라야 본전"). Defaults are a
labeled example (평균가 = 현재가 × 1.1, rounded) so a result shows before typing. For **USD assets with `usdkrw`** it
adds a collapsible "원화 환산 · 환차손익" panel: you enter the 매수 당시 환율, and it splits KRW P&L into 가격 변동 효과 +
환율 변동 효과. Taxes are not included. Inputs are not stored.

```ts
interface ReturnCalculatorProps {
  currentPrice: number;
  currency: "KRW" | "USD";        // narrow Quote.currency: q.currency === "KRW" ? "KRW" : "USD"
  label: string;                  // "비트코인", "삼성전자", "엔비디아"
  unitLabel?: string;             // "BTC", "주" (default "개")
  quantityDecimals?: number;      // default 8; pass 0 for whole shares
  defaultAvgPrice?: number;       // default: example = currentPrice × 1.1 (2 significant digits)
  defaultMode?: "amount" | "quantity"; // default "amount" (투자금)
  defaultInvest?: number;         // default 1,000,000 (KRW) / 1,000 (USD)
  defaultQuantity?: number;       // default 투자금 ÷ 평균가
  defaultFeePct?: number;         // default 0 (0–10 accepted)
  usdkrw?: number;                // USD assets only: enables 원화 환산 + 환차손익
  title?: string; asOf?: number; className?: string;
}
```

```tsx
import { ReturnCalculator } from "@/components/tools/ReturnCalculator";
// 비트코인 (업비트 원화 가격)
{btc?.upbitKrw && (
  <ReturnCalculator currentPrice={btc.upbitKrw} currency="KRW" label="비트코인" unitLabel="BTC" asOf={crypto.status.fetchedAt} />
)}
// 국내 주식
<ReturnCalculator currentPrice={s.price} currency="KRW" label={s.name} unitLabel="주" quantityDecimals={0} defaultMode="quantity" asOf={s.time} />
// 미국 주식 + 환차손익
<ReturnCalculator currentPrice={q.price} currency="USD" label={q.name} unitLabel="주" quantityDecimals={0}
  defaultMode="quantity" usdkrw={stocks.macro.usdkrw.price} asOf={q.time} />
// 달러 환테크 (/exchange/usd): 평균 매입 환율 vs 현재 환율 (매매기준율; 실제 매도 기준이면 fx.usd.cashSell)
<ReturnCalculator currentPrice={fx.usd.price} currency="KRW" label="미국 달러" unitLabel="달러" quantityDecimals={2}
  defaultMode="quantity" defaultQuantity={1000} asOf={fx.status.fetchedAt} />
```

---

## `calc.ts`: pure helpers (server-safe, tested)

Use these in pages or analysis code when you want "내게 미치는 영향" sentences that match the calculators exactly.

- Mappers: `toExchangeRates(FxRate[])`, `toKimchiCoins(Coin[], limit?)`
- FX: `preferentialRate(base, spread, 우대율%, ±1)`, `exchangeQuote({ rate, mode, preferencePct, amount, amountSide })`
  → `{ krw, fx, rate, baseRate, rateNoPref, spread, spreadApplied, savingsKrw, costKrw }`, `fxDigits(code)`,
  `EXCHANGE_MODES`
- Gold: `goldEstimate({ krwPerDon, retail, weight, unit, purity })` → `{ intlValue, sellLow…buyHigh, spreadKrw,
  roundTripPct, mult, grams, fineGrams }`, `GOLD_PURITIES`, `DON_GRAMS`, `toDon`, `convertWeight`
- Kimchi: `kimchiPremiumPct(upbit, global)`, `kimchiQuote(coin, krw)` → `{ premiumPct, qtyUpbit, qtyGlobal, qtyDiff,
  diffKrw }`
- Returns: `returnQuote({ currentPrice, avgPrice, quantity, feePct })` → `{ pnl, pnlPct, breakEvenPrice,
  breakEvenMovePct, … }`, `recoveryPct(lossPct)` (−50 → +100), `fxSplit(quote, fxBuy, fxNow)`
- Inputs/formatting: `parseAmount`, `formatAmountInput`, `amountToInput`, `mapCaret`, `roundSig`, `fmtTrim`, `fmtQty`,
  `fmtSignedMoney` (these wrap `src/lib/format.ts`)

Example: `exchangeQuote({ rate: toExchangeRates([fx.usd])[0], mode: "cashBuy", preferencePct: 90, amount: 1_000_000,
amountSide: "krw" })?.savingsKrw` gives "우대 90%면 100만원 환전 시 약 N원 절약 (추정)".

`ToolParts.tsx` holds internal building blocks (`AmountField` with live thousands separators and caret kept,
`ChoiceGroup` radiogroup, `PresetChips` with aria-pressed, `ResultPanel` aria-live, `ResultRow`, `EstimateTag`,
`Notes`). These are only for calculators in this folder. They take callbacks, so never import them from a Server
Component.

Tests: `npx vitest run src/components/tools`.
