"use client";

import { fmtNum, fmtPct } from "@/lib/format";
import {
  DIVIDEND_TAX_PCT,
  US_CGT_DEDUCTION,
  US_CGT_PCT,
  dividendIncome,
  investmentForMonthlyDividend,
  tradeProfit,
  tradingFees,
  usStockTrade,
  type PayoutFrequency,
  BROKER_FEE_EXAMPLE_PCT,
  COIN_FEE_EXAMPLE_PCT,
  STOCK_SELL_TAX_EXAMPLE_PCT,
  US_FEE_EXAMPLE_PCT,
} from "@/lib/analysis/calculators/math";
import { ChoiceGroup, EstimateTag, Notes, ResultPanel, ResultRow, ToolShell } from "../ToolParts";
import { CalcActions, EmptyResult, Headline, NumField, num, signTone } from "./CalcParts";
import { useUrlState, type FieldSpecs } from "./useUrlState";

function won(n: number): string {
  return `${fmtNum(Math.round(n))}원`;
}

function signedWon(n: number): string {
  const v = Math.round(n);
  return `${v > 0 ? "+" : v < 0 ? "-" : ""}${fmtNum(Math.abs(v))}원`;
}

function usd(n: number): string {
  return `${n < 0 ? "-" : ""}$${fmtNum(Math.abs(n), 2)}`;
}

function signedUsd(n: number): string {
  return `${n > 0.004 ? "+" : ""}${usd(n)}`;
}

/** price that may have decimals */
function money(n: number): string {
  const r = Math.round(n * 100) / 100;
  return `${fmtNum(r, Number.isInteger(r) ? 0 : 2)}원`;
}

function pctText(n: number): string {
  return String(n);
}

/* ───────────────────────────── 수익률 ───────────────────────────── */

const PROFIT_SPECS: FieldSpecs<"bp" | "sp" | "q" | "fb" | "fs" | "tx"> = {
  bp: { kind: "num", def: "50,000", dec: 2 },
  sp: { kind: "num", def: "56,000", dec: 2 },
  q: { kind: "num", def: "30", dec: 8 },
  fb: { kind: "num", def: pctText(BROKER_FEE_EXAMPLE_PCT), dec: 4 },
  fs: { kind: "num", def: pctText(BROKER_FEE_EXAMPLE_PCT), dec: 4 },
  tx: { kind: "num", def: pctText(STOCK_SELL_TAX_EXAMPLE_PCT), dec: 3 },
};

export function ProfitCalculator({ title = "수익률 계산기" }: { title?: string }) {
  const { values, set, update, reset } = useUrlState(PROFIT_SPECS);
  const res = tradeProfit({
    buyPrice: num(values.bp),
    sellPrice: num(values.sp),
    qty: num(values.q),
    buyFeePct: num(values.fb) || 0,
    sellFeePct: num(values.fs) || 0,
    sellTaxPct: num(values.tx) || 0,
  });
  const isCoin = values.tx === "0" && values.fb === pctText(COIN_FEE_EXAMPLE_PCT);

  return (
    <ToolShell title={title} description="수수료·세율 기본값은 예시입니다. 본인 증권사·거래소 요율로 바꿔 넣으세요.">
      <div className="grid grid-cols-2 gap-3">
        <NumField label="매수가" value={values.bp} onValueChange={(v) => set("bp", v)} dec={2} suffix="원" />
        <NumField label="매도가" value={values.sp} onValueChange={(v) => set("sp", v)} dec={2} suffix="원" />
        <NumField label="수량" value={values.q} onValueChange={(v) => set("q", v)} dec={8} suffix="주·개" className="col-span-2" />
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="수수료 예시 불러오기">
        <button
          type="button"
          aria-pressed={!isCoin}
          onClick={() => update({ fb: pctText(BROKER_FEE_EXAMPLE_PCT), fs: pctText(BROKER_FEE_EXAMPLE_PCT), tx: pctText(STOCK_SELL_TAX_EXAMPLE_PCT) })}
          className={`min-h-10 rounded-full border px-3.5 text-xs font-semibold ${!isCoin ? "border-brand bg-brand text-white" : "border-line bg-surface text-sub"}`}
        >
          국내 주식 예시
        </button>
        <button
          type="button"
          aria-pressed={isCoin}
          onClick={() => update({ fb: pctText(COIN_FEE_EXAMPLE_PCT), fs: pctText(COIN_FEE_EXAMPLE_PCT), tx: "0" })}
          className={`min-h-10 rounded-full border px-3.5 text-xs font-semibold ${isCoin ? "border-brand bg-brand text-white" : "border-line bg-surface text-sub"}`}
        >
          코인 예시
        </button>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2">
        <NumField label="매수 수수료" value={values.fb} onValueChange={(v) => set("fb", v)} dec={4} suffix="%" />
        <NumField label="매도 수수료" value={values.fs} onValueChange={(v) => set("fs", v)} dec={4} suffix="%" />
        <NumField label="매도 세율" value={values.tx} onValueChange={(v) => set("tx", v)} dec={3} suffix="%" />
      </div>
      <ResultPanel>
        {res ? (
          <>
            <Headline label="수익금 (수수료·세금 차감)" value={signedWon(res.profit)} sub={`수익률 ${fmtPct(res.profitPct)}`} valueClassName={signTone(res.profit)} />
            <dl className="mt-3 divide-y divide-line/70">
              <ResultRow label="매수 금액" value={money(res.buyAmount)} />
              <ResultRow label="매도 금액" value={money(res.sellAmount)} />
              <ResultRow label="수수료 합계" value={money(res.buyFee + res.sellFee)} />
              <ResultRow label="매도 세금" value={money(res.sellTax)} />
              <ResultRow label="가격 변동률" value={fmtPct(res.pricePct)} valueClassName={signTone(res.pricePct)} />
              <ResultRow label="본전 매도가" value={money(res.breakEvenPrice)} sub="수수료·세금을 모두 뺐을 때 손익 0" />
            </dl>
          </>
        ) : (
          <EmptyResult>매수가, 매도가, 수량을 입력하세요.</EmptyResult>
        )}
      </ResultPanel>
      <Notes items={["국내 일반 투자자의 상장주식 매매 차익 양도소득세, 해외주식·코인 세금은 포함하지 않았습니다.", "계산 결과는 매도 권유가 아닙니다."]} />
      <CalcActions onReset={reset} title={title} />
    </ToolShell>
  );
}

/* ───────────────────────────── 수수료 ───────────────────────────── */

const FEE_SPECS: FieldSpecs<"mk" | "b" | "s" | "f" | "tx" | "n"> = {
  mk: { kind: "choice", def: "stock", options: ["stock", "coin"] },
  b: { kind: "num", def: "10,000,000" },
  s: { kind: "num", def: "" },
  f: { kind: "num", def: pctText(BROKER_FEE_EXAMPLE_PCT), dec: 4 },
  tx: { kind: "num", def: pctText(STOCK_SELL_TAX_EXAMPLE_PCT), dec: 3 },
  n: { kind: "num", def: "4" },
};

export function FeeCalculator({ title = "수수료 계산기" }: { title?: string }) {
  const { values, set, update, reset } = useUrlState(FEE_SPECS);
  const coin = values.mk === "coin";
  const sellInput = num(values.s);
  const res = tradingFees({ buyAmount: num(values.b), sellAmount: sellInput > 0 ? sellInput : undefined, feePct: num(values.f) || 0, sellTaxPct: coin ? 0 : num(values.tx) || 0 });
  const trips = Math.min(1000, Math.max(0, Math.round(num(values.n) || 0)));

  return (
    <ToolShell title={title} description="기본 요율은 예시입니다. 실제 요율은 증권사·거래소 안내를 확인해 넣으세요.">
      <ChoiceGroup
        label="시장"
        value={values.mk as "stock" | "coin"}
        onValueChange={(v) =>
          update(
            v === "coin"
              ? { mk: "coin", f: pctText(COIN_FEE_EXAMPLE_PCT) }
              : { mk: "stock", f: pctText(BROKER_FEE_EXAMPLE_PCT), tx: pctText(STOCK_SELL_TAX_EXAMPLE_PCT) },
          )
        }
        options={[
          { value: "stock", label: "국내 주식" },
          { value: "coin", label: "코인" },
        ]}
      />
      <div className="mt-3 grid grid-cols-2 gap-3">
        <NumField label="매수 금액" value={values.b} onValueChange={(v) => set("b", v)} suffix="원" />
        <NumField label="매도 금액 (선택)" value={values.s} onValueChange={(v) => set("s", v)} suffix="원" hint="비우면 매수 금액과 같음" />
        <NumField label={coin ? "거래 수수료율 (예시)" : "매매 수수료율 (예시)"} value={values.f} onValueChange={(v) => set("f", v)} dec={4} suffix="%" />
        {coin ? (
          <div className="flex items-end pb-3 text-xs text-muted">코인 매매에는 증권거래세가 없습니다.</div>
        ) : (
          <NumField label="증권거래세율 (예시)" value={values.tx} onValueChange={(v) => set("tx", v)} dec={3} suffix="%" />
        )}
      </div>
      <ResultPanel>
        {res ? (
          <>
            <Headline label="한 번 사고팔 때 비용" value={won(res.total)} sub={`매수 금액의 ${fmtNum(res.totalPctOfBuy, 3)}%`} />
            <dl className="mt-3 divide-y divide-line/70">
              <ResultRow label="매수 수수료" value={money(res.buyFee)} />
              <ResultRow label="매도 수수료" value={money(res.sellFee)} />
              {!coin && <ResultRow label="증권거래세 (매도)" value={money(res.sellTax)} />}
              <ResultRow label="왕복 비용률" value={`${fmtNum(res.roundTripPct, 3)}%`} sub="매도 금액 = 매수 금액일 때" />
            </dl>
          </>
        ) : (
          <EmptyResult>매수 금액을 입력하세요.</EmptyResult>
        )}
      </ResultPanel>
      <div className="mt-5 border-t border-line pt-4">
        <p className="text-sm font-bold text-ink">자주 사고팔면 1년에 얼마?</p>
        <NumField className="mt-3" label="한 달 왕복 매매 횟수" value={values.n} onValueChange={(v) => set("n", v)} suffix="회" />
        <ResultPanel>
          {res ? (
            <Headline label={`월 ${fmtNum(trips)}회 × 12개월 비용`} value={won(res.total * trips * 12)} sub={`매수 금액 대비 ${fmtNum(res.totalPctOfBuy * trips * 12, 2)}%`} />
          ) : (
            <EmptyResult>매수 금액을 입력하세요.</EmptyResult>
          )}
        </ResultPanel>
      </div>
      <Notes items={["유관기관 제비용, 해외주식 환전 비용 등은 포함하지 않았습니다.", "세율은 국세청 고시, 수수료는 증권사·거래소 안내가 기준입니다."]} />
      <CalcActions onReset={reset} title={title} />
    </ToolShell>
  );
}

/* ───────────────────────────── 배당 ───────────────────────────── */

const DIV_SPECS: FieldSpecs<"md" | "a" | "y" | "sh" | "d" | "pr" | "f" | "tx" | "goal"> = {
  md: { kind: "choice", def: "amount", options: ["amount", "shares"] },
  a: { kind: "num", def: "50,000,000" },
  y: { kind: "num", def: "4", dec: 2 },
  sh: { kind: "num", def: "300", dec: 4 },
  d: { kind: "num", def: "3,600", dec: 4 },
  pr: { kind: "num", def: "", dec: 2 },
  f: { kind: "choice", def: "quarterly", options: ["yearly", "semiannual", "quarterly", "monthly"] },
  tx: { kind: "num", def: String(DIVIDEND_TAX_PCT), dec: 2 },
  goal: { kind: "num", def: "1,000,000" },
};

const FREQ_LABEL: Record<PayoutFrequency, string> = { yearly: "연 1회", semiannual: "반기", quarterly: "분기", monthly: "월" };

export function DividendCalculator({ title = "배당금 계산기" }: { title?: string }) {
  const { values, set, reset } = useUrlState(DIV_SPECS);
  const mode = values.md as "amount" | "shares";
  const freq = values.f as PayoutFrequency;
  const taxPct = Number.isFinite(num(values.tx)) ? num(values.tx) : DIVIDEND_TAX_PCT;
  const res = dividendIncome({
    mode,
    investment: num(values.a),
    yieldPct: num(values.y),
    shares: num(values.sh),
    dps: num(values.d),
    price: num(values.pr),
    frequency: freq,
    taxPct,
  });
  const goalYield = mode === "amount" ? num(values.y) : (res?.yieldPct ?? NaN);
  const need = investmentForMonthlyDividend({ monthlyNet: num(values.goal), yieldPct: goalYield, taxPct });

  return (
    <ToolShell title={title} description="배당수익률·배당금이 1년 동안 유지된다고 가정한 계산입니다.">
      <ChoiceGroup
        label="입력 방식"
        value={mode}
        onValueChange={(v) => set("md", v)}
        options={[
          { value: "amount", label: "투자금 + 배당수익률" },
          { value: "shares", label: "주식 수 + 주당 배당금" },
        ]}
      />
      <div className="mt-3 grid grid-cols-2 gap-3">
        {mode === "amount" ? (
          <>
            <NumField label="투자금" value={values.a} onValueChange={(v) => set("a", v)} suffix="원" />
            <NumField label="배당수익률 (연)" value={values.y} onValueChange={(v) => set("y", v)} dec={2} suffix="%" />
          </>
        ) : (
          <>
            <NumField label="보유 주식 수" value={values.sh} onValueChange={(v) => set("sh", v)} dec={4} suffix="주" />
            <NumField label="주당 배당금 (연)" value={values.d} onValueChange={(v) => set("d", v)} dec={4} suffix="원" />
            <NumField label="주가 (선택)" value={values.pr} onValueChange={(v) => set("pr", v)} dec={2} suffix="원" hint="넣으면 배당수익률 계산" />
          </>
        )}
        <NumField label="세율" value={values.tx} onValueChange={(v) => set("tx", v)} dec={2} suffix="%" hint={`국내 배당 ${DIVIDEND_TAX_PCT}% · 미국 15%`} />
      </div>
      <ChoiceGroup
        className="mt-3"
        label="배당 주기"
        value={freq}
        onValueChange={(v) => set("f", v)}
        options={(["yearly", "semiannual", "quarterly", "monthly"] as const).map((f) => ({ value: f, label: FREQ_LABEL[f] }))}
      />
      <ResultPanel>
        {res ? (
          <>
            <Headline label="연 세후 배당금" value={won(res.netYear)} sub={`월평균 ${won(res.netMonthly)}`} />
            <dl className="mt-3 divide-y divide-line/70">
              <ResultRow label="연 세전 배당금" value={won(res.grossYear)} />
              <ResultRow label={`원천징수 세금 (${fmtNum(taxPct, 1)}%)`} value={won(res.taxYear)} />
              <ResultRow label={`${FREQ_LABEL[freq]} 지급 시 1회 세후`} value={won(res.netPerPayout)} sub={`1회 세전 ${won(res.grossPerPayout)} · 연 ${res.payouts}회`} />
              {res.yieldPct !== null && <ResultRow label="배당수익률 (세전)" value={`${fmtNum(res.yieldPct, 2)}%`} />}
            </dl>
            {res.overThreshold && (
              <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-800">
                연 세전 배당이 2,000만원을 넘습니다. 이자·배당을 합친 금융소득이 연 2,000만원을 넘으면 금융소득종합과세 대상이 될 수 있습니다(2026년 기준, 국세청 확인).
              </p>
            )}
          </>
        ) : (
          <EmptyResult>{mode === "amount" ? "투자금과 배당수익률을 입력하세요." : "주식 수와 주당 배당금을 입력하세요."}</EmptyResult>
        )}
      </ResultPanel>
      <div className="mt-5 border-t border-line pt-4">
        <p className="text-sm font-bold text-ink">월 배당 목표에 필요한 투자금</p>
        <p className="mt-0.5 text-xs text-muted">위 배당수익률과 세율을 그대로 사용합니다.</p>
        <NumField className="mt-3" label="목표 세후 월 배당" value={values.goal} onValueChange={(v) => set("goal", v)} suffix="원" />
        <ResultPanel>
          {need !== null ? (
            <Headline label="필요 투자금" value={won(need)} tag={<EstimateTag />} sub={`배당수익률 ${fmtNum(goalYield, 2)}% 가정`} />
          ) : (
            <EmptyResult>목표 금액과 배당수익률(또는 주가)을 입력하세요.</EmptyResult>
          )}
        </ResultPanel>
      </div>
      <Notes
        items={[
          "세율은 2026년 기준 국내 배당소득세(소득세 14% + 지방소득세 1.4%)를 기본값으로 둔 예시입니다. ISA·연금계좌 등은 과세 방식이 다릅니다. 국세청 안내를 확인하세요.",
          "배당금은 회사·운용사 결정에 따라 줄거나 중단될 수 있습니다.",
        ]}
      />
      <CalcActions onReset={reset} title={title} />
    </ToolShell>
  );
}

/* ───────────────────────────── 미국주식 ───────────────────────────── */

const US_SPECS: FieldSpecs<"bp" | "sp" | "q" | "bf" | "sf" | "fee" | "og"> = {
  bp: { kind: "num", def: "150", dec: 4 },
  sp: { kind: "num", def: "180", dec: 4 },
  q: { kind: "num", def: "50", dec: 6 },
  bf: { kind: "num", def: "1,350", dec: 2 },
  sf: { kind: "num", def: "1,450", dec: 2 },
  fee: { kind: "num", def: pctText(US_FEE_EXAMPLE_PCT), dec: 3 },
  og: { kind: "num", def: "0", neg: true },
};

export function UsStockCalculator({ title = "미국주식 손익 계산기" }: { title?: string }) {
  const { values, set, reset } = useUrlState(US_SPECS);
  const other = num(values.og);
  const res = usStockTrade({
    buyPrice: num(values.bp),
    sellPrice: num(values.sp),
    qty: num(values.q),
    buyFx: num(values.bf),
    sellFx: num(values.sf),
    feePct: num(values.fee) || 0,
    otherGainKrw: Number.isFinite(other) ? other : 0,
  });

  return (
    <ToolShell title={title} description="가격은 달러, 환율은 1달러당 원화로 입력하세요. 수수료 기본값은 예시입니다.">
      <div className="grid grid-cols-2 gap-3">
        <NumField label="매수가" value={values.bp} onValueChange={(v) => set("bp", v)} dec={4} suffix="USD" />
        <NumField label="매도가 (또는 현재가)" value={values.sp} onValueChange={(v) => set("sp", v)} dec={4} suffix="USD" />
        <NumField label="매수 시 환율" value={values.bf} onValueChange={(v) => set("bf", v)} dec={2} suffix="원" />
        <NumField label="매도 시 환율" value={values.sf} onValueChange={(v) => set("sf", v)} dec={2} suffix="원" />
        <NumField label="수량" value={values.q} onValueChange={(v) => set("q", v)} dec={6} suffix="주" />
        <NumField label="매매 수수료율 (예시)" value={values.fee} onValueChange={(v) => set("fee", v)} dec={3} suffix="%" />
      </div>
      <NumField className="mt-3" label="올해 이미 실현한 다른 해외주식 손익 (선택)" value={values.og} onValueChange={(v) => set("og", v)} neg suffix="원" hint="손실은 앞에 - 를 붙이세요" />
      <ResultPanel>
        {res ? (
          <>
            <Headline label="원화 손익 (세전)" value={signedWon(res.krwProfit)} sub={`원화 수익률 ${fmtPct(res.krwProfitPct)} · 달러 수익률 ${fmtPct(res.usdProfitPct)}`} valueClassName={signTone(res.krwProfit)} />
            <dl className="mt-3 divide-y divide-line/70">
              <ResultRow label="달러 손익" value={signedUsd(res.usdProfit)} valueClassName={signTone(res.usdProfit)} />
              <ResultRow label="└ 주가 효과 (매수 환율 환산)" value={signedWon(res.priceEffectKrw)} valueClassName={signTone(res.priceEffectKrw)} />
              <ResultRow label="└ 환율 효과 (환차손익)" value={signedWon(res.fxEffectKrw)} valueClassName={signTone(res.fxEffectKrw)} />
              <ResultRow label="원화 매수 비용" value={won(res.krwCost)} />
              <ResultRow label="원화 매도 대금" value={won(res.krwProceeds)} />
              <ResultRow label={`과세 대상 (공제 ${fmtNum(US_CGT_DEDUCTION / 1e4)}만원 후)`} value={won(res.taxableGain)} tag={<EstimateTag />} />
              <ResultRow label={`양도소득세 ${US_CGT_PCT}%`} value={won(res.taxEstimate)} tag={<EstimateTag />} />
              <ResultRow label="세후 원화 손익" value={signedWon(res.netAfterTaxKrw)} tag={<EstimateTag />} valueClassName={signTone(res.netAfterTaxKrw)} />
            </dl>
          </>
        ) : (
          <EmptyResult>매수가, 매도가, 수량, 매수·매도 시 환율을 입력하세요.</EmptyResult>
        )}
      </ResultPanel>
      <Notes
        items={[
          `양도소득세는 2026년 기준 연간 해외주식 양도차익에서 ${fmtNum(US_CGT_DEDUCTION / 1e4)}만원을 공제한 뒤 ${US_CGT_PCT}%로 단순 추정했습니다. 실제 신고는 결제일 기준환율 등으로 계산하니 국세청 안내를 확인하세요.`,
          "다른 손익을 넣으면 세금은 합산 기준 전체 세액이며, 세후 손익은 이 거래 손익에서 그 세액을 뺀 값입니다.",
          "환전 수수료(환율 스프레드)는 매수·매도 환율에 반영해 넣으세요.",
        ]}
      />
      <CalcActions onReset={reset} title={title} />
    </ToolShell>
  );
}
