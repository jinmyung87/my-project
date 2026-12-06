"use client";

import { useState } from "react";
import { fmtKrw, fmtMoney, fmtNum, fmtPct, toneClass, toneOf } from "@/lib/format";
import { amountToInput, clamp, fmtQty, fmtSignedMoney, fxSplit, parseAmount, returnQuote, roundSig } from "./calc";
import { AmountField, ChoiceGroup, Notes, ResultPanel, ResultRow, ToolShell } from "./ToolParts";

export type ReturnInputMode = "amount" | "quantity";

export interface ReturnCalculatorProps {
  /** current price in `currency` (e.g. coin.upbitKrw, quote.price) */
  currentPrice: number;
  currency: "KRW" | "USD";
  /** asset name used in the copy, e.g. "비트코인", "삼성전자", "엔비디아" */
  label: string;
  /** quantity unit, e.g. "BTC", "주" (default "개") */
  unitLabel?: string;
  /** decimals allowed when typing a quantity (default 8; pass 0 for whole shares) */
  quantityDecimals?: number;
  /** initial 매수 평균가 (default: an example = 현재가 × 1.1, 2 significant digits) */
  defaultAvgPrice?: number;
  /** "amount" = 투자금(매입금액) 입력 (default), "quantity" = 보유 수량 입력 */
  defaultMode?: ReturnInputMode;
  /** initial 투자금 (default 1,000,000 for KRW, 1,000 for USD) */
  defaultInvest?: number;
  /** initial 수량 (default: 투자금 ÷ 평균가, 2 significant digits) */
  defaultQuantity?: number;
  /** fee % applied to the buy and again to the sell (default 0) */
  defaultFeePct?: number;
  /** USD/KRW rate — for USD assets adds 원화 환산 + 환차손익 (주가 효과 vs 환율 효과) */
  usdkrw?: number;
  /** optional <h3> inside the card */
  title?: string;
  /** unix seconds of `currentPrice` (e.g. quote.time or status.fetchedAt) */
  asOf?: number;
  className?: string;
}

/** Indented breakdown label ("└" is decorative). */
function SubLabel({ children }: { children: string }) {
  return (
    <>
      <span aria-hidden="true" className="mr-1 text-muted">
        └
      </span>
      {children}
    </>
  );
}

function priceDecimals(price: number, currency: "KRW" | "USD"): number {
  if (price > 0 && price < 1) return 8;
  return currency === "KRW" ? 2 : 4;
}

/**
 * 수익률 계산기 — 매수 평균가와 수량(또는 투자금)으로 평가금액·평가손익·수익률·손익분기 상승률을 계산.
 * Pure arithmetic on the user's inputs (no estimate), fees optional; taxes are not included.
 */
export function ReturnCalculator({
  currentPrice,
  currency,
  label,
  unitLabel = "개",
  quantityDecimals = 8,
  defaultAvgPrice,
  defaultMode = "amount",
  defaultInvest,
  defaultQuantity,
  defaultFeePct = 0,
  usdkrw,
  title,
  asOf,
  className = "",
}: ReturnCalculatorProps) {
  const pDec = priceDecimals(currentPrice, currency);
  const iDec = currency === "KRW" ? 0 : 2;
  const unitSuffix = currency === "KRW" ? "원" : "USD";

  const [avgText, setAvgText] = useState(() => {
    const avg = defaultAvgPrice ?? (currentPrice > 0 ? roundSig(currentPrice * 1.1, 2) : 0);
    return amountToInput(avg, pDec);
  });
  const [mode, setMode] = useState<ReturnInputMode>(defaultMode);
  const [investText, setInvestText] = useState(() =>
    amountToInput(defaultInvest ?? (currency === "KRW" ? 1_000_000 : 1_000), iDec),
  );
  const [qtyText, setQtyText] = useState(() => {
    if (defaultQuantity !== undefined) return amountToInput(defaultQuantity, quantityDecimals);
    const avg = defaultAvgPrice ?? roundSig(currentPrice * 1.1, 2);
    const invest = defaultInvest ?? (currency === "KRW" ? 1_000_000 : 1_000);
    const qty = avg > 0 ? roundSig(invest / avg, 2) : 1;
    const shown = Number(qty.toFixed(quantityDecimals));
    return amountToInput(shown > 0 ? shown : 1, quantityDecimals);
  });
  const [feeText, setFeeText] = useState(() => amountToInput(Math.max(0, defaultFeePct), 3));
  const [fxBuyText, setFxBuyText] = useState(() => (usdkrw && usdkrw > 0 ? amountToInput(usdkrw, 2) : ""));
  const [touched, setTouched] = useState(false);

  const avg = parseAmount(avgText);
  const invest = parseAmount(investText);
  const qty = mode === "quantity" ? parseAmount(qtyText) : avg > 0 && !Number.isNaN(invest) ? invest / avg : NaN;
  const feeRaw = parseAmount(feeText);
  // returnQuote accepts 0–10%; clamp here too so the labels match the math.
  const feePct = clamp(Number.isNaN(feeRaw) ? 0 : feeRaw, 0, 10);
  const q = Number.isNaN(avg) || Number.isNaN(qty) ? null : returnQuote({ currentPrice, avgPrice: avg, quantity: qty, feePct });
  const tone = toneClass(toneOf(q?.pnlPct));

  const showFx = currency === "USD" && !!usdkrw && usdkrw > 0;
  const fxBuy = parseAmount(fxBuyText);
  const split = showFx && q && usdkrw ? fxSplit(q, fxBuy, usdkrw) : null;

  function edit(setter: (v: string) => void) {
    return (v: string) => {
      setTouched(true);
      setter(v);
    };
  }

  function changeMode(next: ReturnInputMode) {
    if (next === mode) return;
    // Keep the same position when switching between 투자금 and 수량.
    if (avg > 0 && !Number.isNaN(qty)) {
      if (next === "amount") setInvestText(amountToInput(qty * avg, iDec));
      else setQtyText(amountToInput(qty, quantityDecimals));
    }
    setMode(next);
  }

  const avgHint =
    avg > 0 && currentPrice > 0
      ? `${touched ? "" : "예시 값 · "}평균가가 현재가보다 ${fmtPct(Math.abs((avg / currentPrice - 1) * 100), 2, false)} ${avg >= currentPrice ? "높음" : "낮음"}`
      : " ";

  let breakEvenSub = "";
  if (q) {
    const move = q.breakEvenMovePct;
    if (move > 0.005) breakEvenSub = `현재가에서 ${fmtPct(move)} 올라야 본전`;
    else if (move < -0.005) breakEvenSub = `현재가보다 ${fmtPct((1 - q.breakEvenPrice / currentPrice) * 100, 2, false)} 낮은 가격까지 이익 구간`;
    else breakEvenSub = "현재가가 손익분기 가격과 같음";
  }

  return (
    <ToolShell title={title} asOf={asOf} className={className}>
      <p className="mb-3 text-sm text-sub">
        {label} 현재가 <span className="num font-bold text-ink">{fmtMoney(currentPrice, currency)}</span>
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <AmountField
          label="매수 평균가"
          value={avgText}
          onValueChange={edit(setAvgText)}
          suffix={unitSuffix}
          maxDecimals={pDec}
          hint={avgHint}
        />
        <div className="grid gap-2">
          <ChoiceGroup
            label="입력 방식"
            value={mode}
            onValueChange={changeMode}
            options={[
              { value: "amount", label: "투자금" },
              { value: "quantity", label: "수량" },
            ]}
          />
          {mode === "amount" ? (
            <AmountField
              label="투자금 (매입금액)"
              value={investText}
              onValueChange={edit(setInvestText)}
              suffix={unitSuffix}
              maxDecimals={iDec}
              hint={q ? `보유 수량 약 ${fmtQty(q.quantity)} ${unitLabel}` : " "}
            />
          ) : (
            <AmountField
              label="보유 수량"
              value={qtyText}
              onValueChange={edit(setQtyText)}
              suffix={unitLabel}
              maxDecimals={quantityDecimals}
              hint={q ? `매입금액 ${fmtMoney(q.invested, currency)}` : " "}
            />
          )}
        </div>
        <AmountField
          label="수수료 (매수·매도 각각)"
          value={feeText}
          onValueChange={setFeeText}
          suffix="%"
          size="md"
          maxDecimals={3}
          hint={q && feePct > 0 ? `매수·매도 합계 약 ${fmtMoney(q.buyFee + q.sellFee, currency)}` : "모르면 0으로 두세요"}
        />
      </div>

      <ResultPanel>
        <p className="text-xs font-semibold text-sub">평가손익{feePct > 0 ? " (수수료 차감)" : ""}</p>
        {q ? (
          <>
            <p className={`num mt-1 flex flex-wrap items-baseline gap-x-2 font-extrabold tracking-tight ${tone}`}>
              <span className="text-3xl">{fmtSignedMoney(q.pnl, currency)}</span>
              <span className="text-lg">{fmtPct(q.pnlPct)}</span>
            </p>
            <dl className="mt-3 divide-y divide-line border-t border-line">
              <ResultRow
                label="평가금액"
                value={fmtMoney(q.value, currency)}
                sub={`${fmtQty(q.quantity)} ${unitLabel} × 현재가`}
              />
              <ResultRow
                label="매입금액"
                value={fmtMoney(q.invested, currency)}
                sub={
                  feePct > 0
                    ? `매수 수수료 ${fmtMoney(q.buyFee, currency)} 별도`
                    : `평균가 ${fmtMoney(avg, currency)} × ${fmtQty(q.quantity)} ${unitLabel}`
                }
              />
              <ResultRow label="손익분기 가격" value={fmtMoney(q.breakEvenPrice, currency)} sub={breakEvenSub} />
            </dl>
          </>
        ) : (
          <p className="mt-2 text-sm text-muted">매수 평균가와 투자금(또는 수량)을 입력하세요.</p>
        )}
      </ResultPanel>

      {showFx && (
        <details className="mt-3 rounded-xl border border-line p-3">
          <summary className="cursor-pointer text-sm font-semibold text-ink">원화 환산 · 환차손익 보기</summary>
          <div className="mt-3 grid gap-3">
            <AmountField
              label="매수 당시 원/달러 환율"
              value={fxBuyText}
              onValueChange={setFxBuyText}
              suffix="원"
              size="md"
              maxDecimals={2}
              hint={`현재 환율 ${fmtNum(usdkrw, 2)}원 — 매수 시 환율을 넣으면 환율 효과를 따로 계산합니다`}
            />
            <div aria-live="polite">
              {split ? (
                <dl className="divide-y divide-line">
                  <ResultRow
                    label="원화 평가금액"
                    value={fmtKrw(split.valueKrw)}
                    sub={`현재 환율 ${fmtNum(usdkrw, 2)}원 기준${feePct > 0 ? " · 매도 수수료 차감" : ""}`}
                  />
                  <ResultRow
                    label="원화 기준 손익"
                    value={fmtSignedMoney(split.pnlKrw, "KRW")}
                    valueClassName={toneClass(toneOf(split.pnlKrwPct))}
                    sub={`${fmtPct(split.pnlKrwPct)} · 원금 ${fmtKrw(split.costKrw)}`}
                  />
                  <ResultRow
                    label={<SubLabel>가격 변동 효과</SubLabel>}
                    value={fmtSignedMoney(split.assetPnlKrw, "KRW")}
                    valueClassName={toneClass(toneOf(split.assetPnlKrw))}
                    sub="달러 기준 손익 × 매수 시 환율"
                  />
                  <ResultRow
                    label={<SubLabel>환율 변동 효과</SubLabel>}
                    value={fmtSignedMoney(split.fxPnlKrw, "KRW")}
                    valueClassName={toneClass(toneOf(split.fxPnlKrw))}
                    sub={`환율 ${fmtPct(split.fxChangePct)} (${fmtNum(fxBuy, 2)} → ${fmtNum(usdkrw, 2)}원)`}
                  />
                </dl>
              ) : (
                <p className="text-sm text-muted">매수 당시 환율을 입력하세요.</p>
              )}
            </div>
            <p className="text-[11px] text-muted">환전 수수료(스프레드)는 제외했습니다.</p>
          </div>
        </details>
      )}

      <Notes
        items={[
          `${label} 현재가 ${fmtMoney(currentPrice, currency)} 기준 단순 계산입니다. 수익률 = 평가손익 ÷ (매입금액 + 매수 수수료)이며, 세금은 반영하지 않았습니다.`,
          "하락률과 본전에 필요한 상승률은 다릅니다: −20%는 +25%, −50%는 +100% 올라야 원금이 됩니다.",
          "입력값은 이 화면에서만 계산에 쓰이며 저장·전송되지 않습니다.",
        ]}
      />
    </ToolShell>
  );
}
