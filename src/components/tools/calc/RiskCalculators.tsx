"use client";

import { fmtNum, fmtPct } from "@/lib/format";
import { leverageLiquidation, lossPctFromPrices, marginPnlPct, recoveryNeededPct, yearsToRecover, type Side } from "@/lib/analysis/calculators/math";
import { ChoiceGroup, EstimateTag, Notes, ResultPanel, ResultRow, ToolShell } from "../ToolParts";
import { CalcActions, EmptyResult, Headline, NumField, num } from "./CalcParts";
import { useUrlState, type FieldSpecs } from "./useUrlState";

function price(n: number): string {
  const r = Math.round(n * 100) / 100;
  return fmtNum(r, Number.isInteger(r) ? 0 : 2);
}

/* ───────────────────────────── 손실 복구 ───────────────────────────── */

const LOSS_SPECS: FieldSpecs<"md" | "l" | "bp" | "cp" | "r"> = {
  md: { kind: "choice", def: "pct", options: ["pct", "price"] },
  l: { kind: "num", def: "30", dec: 2 },
  bp: { kind: "num", def: "70,000", dec: 2 },
  cp: { kind: "num", def: "52,500", dec: 2 },
  r: { kind: "num", def: "7", dec: 2 },
};

export function LossRecoveryCalculator({ title = "손실 복구 계산기" }: { title?: string }) {
  const { values, set, reset } = useUrlState(LOSS_SPECS);
  const mode = values.md as "pct" | "price";
  const loss = mode === "pct" ? num(values.l) : lossPctFromPrices(num(values.bp), num(values.cp));
  const need = loss === null ? null : recoveryNeededPct(loss);
  const rate = num(values.r);
  const years = loss === null ? null : yearsToRecover(loss, rate);

  return (
    <ToolShell title={title} description="손실률을 직접 넣거나, 매입가와 현재가로 계산하세요.">
      <ChoiceGroup
        label="입력 방식"
        value={mode}
        onValueChange={(v) => set("md", v)}
        options={[
          { value: "pct", label: "손실률(%)" },
          { value: "price", label: "매입가·현재가" },
        ]}
      />
      <div className="mt-3 grid grid-cols-2 gap-3">
        {mode === "pct" ? (
          <NumField label="손실률 (0~99.99)" value={values.l} onValueChange={(v) => set("l", v)} dec={2} suffix="%" hint="−30%면 30 입력" />
        ) : (
          <>
            <NumField label="매입가(평단)" value={values.bp} onValueChange={(v) => set("bp", v)} dec={2} />
            <NumField label="현재가" value={values.cp} onValueChange={(v) => set("cp", v)} dec={2} />
          </>
        )}
        <NumField label="가정 연 수익률" value={values.r} onValueChange={(v) => set("r", v)} dec={2} suffix="%" hint="회복 기간 계산용" />
      </div>
      <ResultPanel>
        {need !== null && loss !== null ? (
          loss === 0 ? (
            <EmptyResult>손실이 없습니다. 현재가가 매입가보다 같거나 높습니다.</EmptyResult>
          ) : (
            <>
              <Headline label={`−${fmtNum(loss, 2)}% 손실 후 원금 회복에 필요한 수익률`} value={`+${fmtNum(need, 2)}%`} valueClassName="text-up" />
              <dl className="mt-3 divide-y divide-line/70">
                {mode === "price" && <ResultRow label="본전 가격" value={price(num(values.bp))} sub={`현재가 ${price(num(values.cp))}에서 +${fmtNum(need, 2)}%`} />}
                <ResultRow label="100만원 기준" value={`${fmtNum(Math.round(1_000_000 * (1 - loss / 100)))}원 → 1,000,000원`} />
                {years !== null && <ResultRow label={`연 ${fmtNum(rate, 2)}% 가정 시 회복 기간`} value={`약 ${fmtNum(years, 1)}년`} tag={<EstimateTag />} />}
              </dl>
            </>
          )
        ) : (
          <EmptyResult>손실률은 0 이상 100 미만으로 입력하세요. −100%는 원금을 모두 잃은 상태라 회복할 수 없습니다.</EmptyResult>
        )}
      </ResultPanel>
      <Notes items={["수수료·세금을 뺀 순수 수익률 계산입니다.", "회복 기간은 가정 수익률이 매년 유지된다는 전제의 추정이며 회복을 보장하지 않습니다."]} />
      <CalcActions onReset={reset} title={title} />
    </ToolShell>
  );
}

/* ───────────────────────────── 레버리지 ───────────────────────────── */

const LEV_SPECS: FieldSpecs<"e" | "lv" | "sd" | "mg" | "mm"> = {
  e: { kind: "num", def: "100,000,000", dec: 4 },
  lv: { kind: "num", def: "10", dec: 1 },
  sd: { kind: "choice", def: "long", options: ["long", "short"] },
  mg: { kind: "num", def: "1,000,000", dec: 2 },
  mm: { kind: "num", def: "0.5", dec: 2 },
};

const MOVES = [1, 2, 5, 10] as const;

export function LeverageCalculator({ title = "레버리지 청산가 계산기" }: { title?: string }) {
  const { values, set, reset } = useUrlState(LEV_SPECS);
  const side = values.sd as Side;
  const lv = num(values.lv);
  const levOk = lv >= 1 && lv <= 125;
  const res = levOk ? leverageLiquidation({ entry: num(values.e), leverage: lv, side, margin: num(values.mg), mmrPct: num(values.mm) || 0 }) : null;

  return (
    <ToolShell title={title} description="격리 마진 기준 단순식으로 구한 대략적 추정치입니다. 실제 청산가와 다릅니다.">
      <div role="alert" className="mb-4 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-3 text-sm leading-6 text-amber-900">
        <strong className="font-bold">고위험 경고</strong> · 레버리지 거래는 작은 가격 변동에도 증거금 전부를 잃을 수 있습니다. 이 계산기는 위험을 이해하기 위한 참고용이며 레버리지 거래를 권유하지 않습니다.
      </div>
      <ChoiceGroup
        label="방향"
        value={side}
        onValueChange={(v) => set("sd", v)}
        options={[
          { value: "long", label: "롱 (상승 쪽)" },
          { value: "short", label: "숏 (하락 쪽)" },
        ]}
      />
      <div className="mt-3 grid grid-cols-2 gap-3">
        <NumField label="진입가" value={values.e} onValueChange={(v) => set("e", v)} dec={4} />
        <NumField label="레버리지 (1~125배)" value={values.lv} onValueChange={(v) => set("lv", v)} dec={1} suffix="배" />
        <NumField label="증거금" value={values.mg} onValueChange={(v) => set("mg", v)} dec={2} />
        <NumField label="유지증거금률 (예시)" value={values.mm} onValueChange={(v) => set("mm", v)} dec={2} suffix="%" />
      </div>
      <ResultPanel>
        {res ? (
          <>
            <Headline
              label="대략적 청산가"
              value={price(res.liquidationPrice)}
              sub={`진입가 대비 ${side === "long" ? "하락" : "상승"} ${fmtNum(res.distancePct, 2)}%에서 청산될 수 있음`}
              valueClassName={side === "long" ? "text-down" : "text-up"}
              tag={<EstimateTag />}
            />
            <dl className="mt-3 divide-y divide-line/70">
              <ResultRow label="포지션 규모" value={price(res.positionSize)} sub={`수량 ${fmtNum(res.qty, 6)}`} />
              <ResultRow label="가격 1% 불리할 때 증거금 손실" value={`−${fmtNum(res.marginLossPerPct, 1)}%`} valueClassName="text-down" />
            </dl>
            <div className="table-scroll mt-3">
              <table className="data-table">
                <caption className="sr-only">가격 변동별 증거금 손익률</caption>
                <thead>
                  <tr>
                    <th scope="col">가격 변동</th>
                    <th scope="col" className="text-right">
                      증거금 손익
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {MOVES.flatMap((m) => [m, -m]).map((m) => {
                    const p = marginPnlPct(side, lv, m);
                    return (
                      <tr key={m}>
                        <td className={`num ${m > 0 ? "text-up" : "text-down"}`}>{fmtPct(m, 0)}</td>
                        <td className={`num text-right font-semibold ${p > 0 ? "text-up" : p < 0 ? "text-down" : "text-ink"}`}>
                          {p <= -100 ? "−100% (청산)" : fmtPct(p, 1)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <EmptyResult>진입가, 1~125배 사이의 레버리지, 증거금을 입력하세요.</EmptyResult>
        )}
      </ResultPanel>
      <Notes
        items={[
          "롱 = 진입가 × (1 − 1/배율 + 유지증거금률), 숏 = 진입가 × (1 + 1/배율 − 유지증거금률). 수수료·펀딩비·표시 가격·유지증거금 구간은 반영하지 않았습니다.",
          "손익 표는 청산 전까지의 단순 계산이며 실제로는 청산가 근처에서 포지션이 정리됩니다.",
        ]}
      />
      <CalcActions onReset={reset} title={title} />
    </ToolShell>
  );
}
