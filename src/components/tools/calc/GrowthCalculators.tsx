"use client";

import { fmtNum, fmtPct } from "@/lib/format";
import { compoundGrowth, dcaGrowth, doublingYears, monthlyForTarget, type Compounding } from "@/lib/analysis/calculators/math";
import { ChoiceGroup, EstimateTag, Notes, ResultPanel, ResultRow, ToolShell } from "../ToolParts";
import { CalcActions, EmptyResult, Headline, NumField, num, signTone } from "./CalcParts";
import { GrowthChart, GrowthTable } from "./GrowthView";
import { useUrlState, type FieldSpecs } from "./useUrlState";

function won(n: number): string {
  return `${fmtNum(Math.round(n))}원`;
}

function manHint(n: number): string {
  if (!(n >= 1e4)) return "";
  const man = Math.round(n / 1e4);
  return man >= 1e4 ? `${fmtNum(Math.floor(man / 1e4))}억${man % 1e4 ? ` ${fmtNum(man % 1e4)}만` : ""}원` : `${fmtNum(man)}만원`;
}

const COMPOUND_SPECS: FieldSpecs<"p" | "m" | "r" | "y" | "c"> = {
  p: { kind: "num", def: "10,000,000" },
  m: { kind: "num", def: "300,000" },
  r: { kind: "num", def: "5", dec: 2, neg: true },
  y: { kind: "num", def: "10" },
  c: { kind: "choice", def: "monthly", options: ["yearly", "quarterly", "monthly", "daily"] },
};

/** 복리 계산기 */
export function CompoundCalculator({ title = "복리 계산기" }: { title?: string }) {
  const { values, set, reset } = useUrlState(COMPOUND_SPECS);
  const years = Math.min(50, Math.max(0, Math.round(num(values.y))));
  const rate = num(values.r);
  const res = years >= 1 && Number.isFinite(rate) ? compoundGrowth({ principal: num(values.p), monthly: num(values.m), annualPct: rate, years, compounding: values.c as Compounding }) : null;
  const dbl = doublingYears(rate);

  return (
    <ToolShell title={title} description="세전 기준이며 적립액은 매달 말에 넣는다고 가정합니다.">
      <div className="grid grid-cols-2 gap-3">
        <NumField label="초기 원금" value={values.p} onValueChange={(v) => set("p", v)} suffix="원" hint={manHint(num(values.p))} />
        <NumField label="월 적립액" value={values.m} onValueChange={(v) => set("m", v)} suffix="원" hint={manHint(num(values.m))} />
        <NumField label="연 수익률(이율)" value={values.r} onValueChange={(v) => set("r", v)} dec={2} neg suffix="%" />
        <NumField label="기간 (1~50년)" value={values.y} onValueChange={(v) => set("y", v)} suffix="년" />
      </div>
      <ChoiceGroup
        className="mt-3"
        label="복리 주기"
        value={values.c as Compounding}
        onValueChange={(v) => set("c", v)}
        options={[
          { value: "yearly", label: "연" },
          { value: "quarterly", label: "분기" },
          { value: "monthly", label: "월" },
          { value: "daily", label: "일" },
        ]}
      />
      <ResultPanel>
        {res ? (
          <>
            <Headline label={`${years}년 뒤 예상 금액`} value={won(res.value)} sub={manHint(res.value)} tag={<EstimateTag />} />
            <dl className="mt-3 divide-y divide-line/70">
              <ResultRow label="납입 원금 합계" value={won(res.contributed)} />
              <ResultRow label="수익(이자)" value={`${res.gain > 0 ? "+" : ""}${won(res.gain)}`} sub={fmtPct(res.gainPct)} valueClassName={signTone(res.gain)} />
              <ResultRow label="같은 조건 단리 결과" value={won(res.simpleValue)} sub={`복리 효과 ${won(res.value - res.simpleValue)}`} />
              {dbl && <ResultRow label="원금 두 배 기간 (72의 법칙)" value={`약 ${fmtNum(dbl.rule72, 1)}년`} sub={`정확한 값 ${fmtNum(dbl.exact, 1)}년`} />}
            </dl>
            <GrowthChart rows={res.rows} />
            <GrowthTable rows={res.rows} />
          </>
        ) : (
          <EmptyResult>원금 또는 월 적립액, 수익률, 기간(1~50년)을 입력하세요.</EmptyResult>
        )}
      </ResultPanel>
      <Notes items={["가정 수익률이 매년 유지된다고 계산한 추정치이며 세금(이자소득세 15.4% 등)과 수수료는 빼지 않았습니다.", "미래 수익을 보장하지 않습니다."]} />
      <CalcActions onReset={reset} title={title} />
    </ToolShell>
  );
}

const DCA_SPECS: FieldSpecs<"m" | "r" | "y" | "i" | "t"> = {
  m: { kind: "num", def: "500,000" },
  r: { kind: "num", def: "6", dec: 2, neg: true },
  y: { kind: "num", def: "10" },
  i: { kind: "num", def: "0" },
  t: { kind: "num", def: "100,000,000" },
};

/** 적립식(DCA) 투자 계산기 + 목표 금액 역산 */
export function DcaCalculator({ title = "적립식 투자 계산기" }: { title?: string }) {
  const { values, set, reset } = useUrlState(DCA_SPECS);
  const years = Math.min(50, Math.max(0, Math.round(num(values.y))));
  const rate = num(values.r);
  const initial = num(values.i) || 0;
  const ok = years >= 1 && Number.isFinite(rate);
  const res = ok ? dcaGrowth({ monthly: num(values.m), annualPct: rate, years, initial }) : null;
  const need = ok ? monthlyForTarget({ target: num(values.t), annualPct: rate, years, initial }) : null;

  return (
    <ToolShell title={title} description="매달 같은 금액을 투자하고, 가정한 연 수익률이 매년 유지된다고 계산합니다.">
      <div className="grid grid-cols-2 gap-3">
        <NumField label="월 투자금" value={values.m} onValueChange={(v) => set("m", v)} suffix="원" hint={manHint(num(values.m))} />
        <NumField label="가정 연 수익률" value={values.r} onValueChange={(v) => set("r", v)} dec={2} neg suffix="%" />
        <NumField label="투자 기간 (1~50년)" value={values.y} onValueChange={(v) => set("y", v)} suffix="년" />
        <NumField label="시작 금액 (선택)" value={values.i} onValueChange={(v) => set("i", v)} suffix="원" hint={manHint(initial)} />
      </div>
      <ResultPanel>
        {res ? (
          <>
            <Headline label={`${years}년 뒤 예상 평가액`} value={won(res.value)} sub={manHint(res.value)} tag={<EstimateTag />} />
            <dl className="mt-3 divide-y divide-line/70">
              <ResultRow label="총 투자 원금" value={won(res.contributed)} />
              <ResultRow label="예상 수익" value={`${res.gain > 0 ? "+" : ""}${won(res.gain)}`} sub={fmtPct(res.gainPct)} valueClassName={signTone(res.gain)} />
              <ResultRow label="월 환산 수익률" value={`${fmtNum(res.monthlyRatePct, 3)}%`} />
            </dl>
            <GrowthChart rows={res.rows} />
            <GrowthTable rows={res.rows} />
          </>
        ) : (
          <EmptyResult>월 투자금, 수익률, 기간(1~50년)을 입력하세요.</EmptyResult>
        )}
      </ResultPanel>

      <div className="mt-5 border-t border-line pt-4">
        <p className="text-sm font-bold text-ink">목표 금액 만들기</p>
        <p className="mt-0.5 text-xs text-muted">위 수익률·기간·시작 금액으로 목표에 필요한 월 투자금을 계산합니다.</p>
        <NumField className="mt-3" label="목표 금액" value={values.t} onValueChange={(v) => set("t", v)} suffix="원" hint={manHint(num(values.t))} />
        <ResultPanel>
          {need !== null ? (
            <Headline
              label="필요한 월 투자금"
              value={need === 0 ? "추가 적립 없이 도달" : won(Math.ceil(need))}
              sub={need === 0 ? "시작 금액만으로 목표에 도달하는 가정입니다" : manHint(need)}
              tag={<EstimateTag />}
            />
          ) : (
            <EmptyResult>목표 금액과 기간을 입력하세요.</EmptyResult>
          )}
        </ResultPanel>
      </div>
      <Notes items={["수익률은 매년 달라지며 손실이 날 수도 있습니다. 결과는 가정에 따른 추정치이며 수익을 보장하지 않습니다.", "세금·보수·매매 수수료는 반영하지 않았습니다."]} />
      <CalcActions onReset={reset} title={title} />
    </ToolShell>
  );
}
