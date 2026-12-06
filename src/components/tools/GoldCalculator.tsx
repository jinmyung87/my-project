"use client";

import { useState } from "react";
import { fmtKrw, fmtNum, fmtPct } from "@/lib/format";
import {
  GOLD_PURITIES,
  amountToInput,
  convertWeight,
  fmtTrim,
  goldEstimate,
  parseAmount,
  type GoldPurity,
  type GoldRetailRange,
  type WeightUnit,
} from "./calc";
import { AmountField, ChoiceGroup, EstimateTag, Notes, PresetChips, ResultPanel, ResultRow, ToolShell } from "./ToolParts";

export interface GoldCalculatorProps {
  /** 국제시세 환산 24K 순금 1돈(3.75g) 가격 — GoldData.krwPerDon */
  krwPerDon: number;
  /** 24K 1돈 소매 살 때/팔 때 추정 범위 (KRW) — GoldData.retail */
  retail: GoldRetailRange;
  /** initial weight in `defaultUnit` (default 1) */
  defaultWeight?: number;
  /** "don" (돈, default) or "g" */
  defaultUnit?: WeightUnit;
  /** "24K" (default) | "18K" | "14K" */
  defaultPurity?: GoldPurity;
  /** optional <h3> inside the card */
  title?: string;
  /** unix seconds of the prices (e.g. gold.status.fetchedAt) */
  asOf?: number;
  className?: string;
}

const PURITIES: GoldPurity[] = ["24K", "18K", "14K"];
const WEIGHT_DECIMALS = 3;
const PRESETS: Record<WeightUnit, Array<{ v: number; label: string }>> = {
  don: [
    { v: 0.5, label: "반 돈" },
    { v: 1, label: "1돈" },
    { v: 3, label: "3돈" },
    { v: 10, label: "10돈" },
  ],
  g: [
    { v: 1, label: "1g" },
    { v: 3.75, label: "3.75g" },
    { v: 10, label: "10g" },
    { v: 100, label: "100g" },
  ],
};

/**
 * 내 금 계산기 — 무게(돈/g)·순도(24K/18K/14K)별 국제시세 환산가와 금은방 팔 때/살 때 예상 범위(추정).
 * The 24K 1돈 ranges from the data layer are scaled by weight × gold content.
 */
export function GoldCalculator({
  krwPerDon,
  retail,
  defaultWeight = 1,
  defaultUnit = "don",
  defaultPurity = "24K",
  title,
  asOf,
  className = "",
}: GoldCalculatorProps) {
  const [unit, setUnit] = useState<WeightUnit>(defaultUnit);
  const [text, setText] = useState(() => amountToInput(defaultWeight, WEIGHT_DECIMALS));
  const [purity, setPurity] = useState<GoldPurity>(defaultPurity);

  const weight = parseAmount(text);
  const est = Number.isNaN(weight) ? null : goldEstimate({ krwPerDon, retail, weight, unit, purity });
  const p = GOLD_PURITIES[purity];
  const isPure = purity === "24K";

  function changeUnit(next: WeightUnit) {
    if (next === unit) return;
    if (!Number.isNaN(weight)) {
      setText(amountToInput(Number(convertWeight(weight, unit, next).toFixed(WEIGHT_DECIMALS)), WEIGHT_DECIMALS));
    }
    setUnit(next);
  }

  const weightHint = est
    ? unit === "don"
      ? `= ${fmtTrim(est.grams, 2)}g`
      : `= ${fmtTrim(est.don, 3)}돈 (1돈 = 3.75g)`
    : " ";

  return (
    <ToolShell title={title} asOf={asOf} className={className}>
      <div className="grid gap-4">
        <div>
          <div className="grid grid-cols-[minmax(0,1fr)_8.5rem] items-start gap-2">
            <AmountField
              label="금 무게"
              value={text}
              onValueChange={setText}
              suffix={unit === "don" ? "돈" : "g"}
              maxDecimals={WEIGHT_DECIMALS}
              hint={weightHint}
            />
            <ChoiceGroup
              label="무게 단위"
              value={unit}
              onValueChange={changeUnit}
              options={[
                { value: "don", label: "돈" },
                { value: "g", label: "g" },
              ]}
              size="lg"
            />
          </div>
          <PresetChips
            label="자주 쓰는 무게"
            fill
            className="mt-1"
            items={PRESETS[unit].map((o) => ({
              key: o.label,
              label: o.label,
              pressed: weight === o.v,
              onSelect: () => setText(amountToInput(o.v, WEIGHT_DECIMALS)),
            }))}
          />
        </div>

        <ChoiceGroup
          label="순도"
          value={purity}
          onValueChange={setPurity}
          options={PURITIES.map((k) => ({ value: k, label: GOLD_PURITIES[k].label, sub: GOLD_PURITIES[k].fineness }))}
        />
      </div>

      <ResultPanel>
        <p className="flex items-center gap-1.5 text-xs font-semibold text-sub">
          금은방에 팔 때 예상
          <EstimateTag />
        </p>
        {est ? (
          <>
            <p className="num mt-1 text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">
              {fmtKrw(est.sellLow)} ~ {fmtKrw(est.sellHigh)}
            </p>
            <p className="num mt-0.5 text-xs text-muted">
              {p.label} {fmtTrim(est.grams, 2)}g ({fmtTrim(est.don, 3)}돈)
              {isPure ? "" : ` · 순금 환산 ${fmtTrim(est.fineGrams, 2)}g (금 함량 ${p.fineness})`}
            </p>
            <dl className="mt-3 divide-y divide-line border-t border-line">
              <ResultRow
                label="국제시세 환산가"
                value={fmtKrw(est.intlValue)}
                sub={`순금 1돈 ${fmtKrw(krwPerDon)} × ${fmtTrim(est.don * est.factor, 3)}돈 상당`}
              />
              <ResultRow
                label={isPure ? "살 때 예상" : "살 때 예상 (금값만)"}
                tag={<EstimateTag />}
                value={`${fmtKrw(est.buyLow)} ~ ${fmtKrw(est.buyHigh)}`}
                sub={isPure ? "부가세 10%·판매 마진 포함" : "부가세 10%·판매 마진 포함 · 공임(세공비) 별도"}
              />
              <ResultRow
                label="살 때·팔 때 차이"
                tag={<EstimateTag />}
                value={`약 ${fmtKrw(est.spreadKrw)}`}
                sub={`중간값 기준 · 살 때 가격의 ${fmtPct(est.roundTripPct, 1, false)}`}
              />
            </dl>
          </>
        ) : (
          <p className="mt-2 text-sm text-muted">금 무게를 입력하면 예상 금액을 계산합니다.</p>
        )}
      </ResultPanel>

      <Notes
        items={[
          est
            ? `추정: 국제 금 시세를 원/달러 환율로 환산한 순금 1돈(3.75g) ${fmtKrw(krwPerDon)} × 금 함량에 팔 때 ×${fmtNum(est.mult.sellLow, 2)}~${fmtNum(est.mult.sellHigh, 2)}, 살 때 ×${fmtNum(est.mult.buyLow, 2)}~${fmtNum(est.mult.buyHigh, 2)} 배율을 적용한 값입니다. 실제 고시가는 업체·제품·시점마다 다릅니다.`
            : `추정: 국제 금 시세를 원/달러 환율로 환산한 순금 1돈(3.75g) ${fmtKrw(krwPerDon)}을 기준으로 계산합니다. 실제 고시가는 업체·제품·시점마다 다릅니다.`,
          "살 때 가격에는 부가가치세 10%와 판매 마진이, 팔 때 가격에는 업체의 매입 수수료(마진)가 반영되어 두 가격에 차이가 납니다.",
          !isPure &&
            "18K·14K는 금은방이 매입할 때 감량·공제를 더 크게 적용하는 경우가 많아 실제 팔 때 가격은 이보다 낮을 수 있습니다(추정). 18K·14K 제품을 살 때는 공임(세공비)·디자인 비용이 더해지므로 금 함량 가치만 추정했습니다.",
          `거래 전 2곳 이상의 매입·판매 고시가를 비교하고, 순도 각인(${PURITIES.map((k) => GOLD_PURITIES[k].mark).join("·")})과 실제 무게(g)를 확인하세요.`,
        ]}
      />
    </ToolShell>
  );
}
