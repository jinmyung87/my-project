"use client";

import { fmtNum, fmtPct } from "@/lib/format";
import { averageCost, moveToBreakEvenPct, qtyForTargetAvg, type Lot } from "@/lib/analysis/calculators/math";
import { fmtQty } from "../calc";
import { Notes, ResultPanel, ResultRow, ToolShell } from "../ToolParts";
import { CalcActions, EmptyResult, Headline, NumField, num, signTone } from "./CalcParts";
import { formatNumField, useUrlState, type FieldSpecs } from "./useUrlState";

const PRICE_DEC = 2;
const QTY_DEC = 8;
const MAX_ROWS = 20;
const LOTS_PATTERN = /^[0-9.]*x[0-9.]*(_[0-9.]*x[0-9.]*){0,19}$/;

type AvgKey = "hq" | "ha" | "lots" | "cp" | "tp" | "ta" | "fee";
type PlainKey = "lots" | "cp" | "fee";

const AVERAGING_SPECS: FieldSpecs<AvgKey> = {
  hq: { kind: "num", def: "10", dec: QTY_DEC },
  ha: { kind: "num", def: "70,000", dec: PRICE_DEC },
  lots: { kind: "raw", def: "56000x10", pattern: LOTS_PATTERN },
  cp: { kind: "num", def: "", dec: PRICE_DEC },
  tp: { kind: "num", def: "56,000", dec: PRICE_DEC },
  ta: { kind: "num", def: "65,000", dec: PRICE_DEC },
  fee: { kind: "num", def: "0", dec: 3 },
};

const AVERAGE_SPECS: FieldSpecs<PlainKey> = {
  lots: { kind: "raw", def: "50000x10_48000x20_52000x5", pattern: LOTS_PATTERN },
  cp: { kind: "num", def: "", dec: PRICE_DEC },
  fee: { kind: "num", def: "0", dec: 3 },
};

interface RowText {
  p: string;
  q: string;
}

function parseRows(raw: string): RowText[] {
  if (!raw) return [{ p: "", q: "" }];
  return raw.split("_").map((part) => {
    const [p = "", q = ""] = part.split("x");
    return { p, q };
  });
}

function rowsToRaw(rows: RowText[]): string {
  return rows.map((r) => `${r.p.replace(/,/g, "")}x${r.q.replace(/,/g, "")}`).join("_");
}

function toLots(rows: RowText[]): Lot[] {
  return rows.map((r) => ({ price: num(r.p), qty: num(r.q) }));
}

/** price with up to 2 decimals, trimmed: 63,000원 / 182.5 */
function price(n: number): string {
  const r = Math.round(n * 100) / 100;
  return fmtNum(r, Number.isInteger(r) ? 0 : 2);
}

function LotRows({ rows, onChange, labelPrefix }: { rows: RowText[]; onChange: (rows: RowText[]) => void; labelPrefix: string }) {
  function edit(i: number, key: keyof RowText, v: string) {
    onChange(rows.map((r, j) => (j === i ? { ...r, [key]: v } : r)));
  }
  return (
    <div className="space-y-2">
      {rows.map((r, i) => (
        <div key={i} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-end gap-2">
          <NumField label={`${labelPrefix} ${i + 1} 가격`} value={formatNumField(r.p, PRICE_DEC)} onValueChange={(v) => edit(i, "p", v)} dec={PRICE_DEC} />
          <NumField label="수량" value={formatNumField(r.q, QTY_DEC)} onValueChange={(v) => edit(i, "q", v)} dec={QTY_DEC} />
          <button
            type="button"
            onClick={() => onChange(rows.length > 1 ? rows.filter((_, j) => j !== i) : [{ p: "", q: "" }])}
            aria-label={`${labelPrefix} ${i + 1} 삭제`}
            className="mb-0.5 h-11 w-11 rounded-xl border border-line text-lg text-muted hover:bg-bg"
          >
            ×
          </button>
        </div>
      ))}
      {rows.length < MAX_ROWS && (
        <button type="button" onClick={() => onChange([...rows, { p: "", q: "" }])} className="btn-ghost w-full py-2 text-sm">
          + 매수 줄 추가
        </button>
      )}
    </div>
  );
}

/** 물타기 계산기: 보유분 + 추가 매수 → 새 평단, 목표 평단에 필요한 수량. */
export function AveragingDownCalculator({ title = "물타기 계산기" }: { title?: string }) {
  const { values, set, reset } = useUrlState(AVERAGING_SPECS);
  const rows = parseRows(values.lots);
  const holdQty = num(values.hq);
  const holdAvg = num(values.ha);
  const fee = num(values.fee) || 0;
  const adds = toLots(rows);
  const all = averageCost([{ price: holdAvg, qty: holdQty }, ...adds], fee);
  const hold = averageCost([{ price: holdAvg, qty: holdQty }], fee);
  const addOnly = averageCost(adds);
  const lastAdd = [...adds].reverse().find((l) => l.price > 0 && l.qty > 0);
  const cpInput = num(values.cp);
  const current = cpInput > 0 ? cpInput : (lastAdd?.price ?? NaN);
  const moveBefore = hold ? moveToBreakEvenPct(current, hold.avgPrice) : null;
  const moveAfter = all ? moveToBreakEvenPct(current, all.avgPrice) : null;
  const target = qtyForTargetAvg({ holdQty, holdAvg, buyPrice: num(values.tp), targetAvg: num(values.ta) });

  return (
    <ToolShell title={title} description="지금 보유분과 추가로 살 가격·수량을 넣으세요. 입력값은 주소에만 남아 공유할 수 있습니다.">
      <div className="grid grid-cols-2 gap-3">
        <NumField label="보유 수량" value={values.hq} onValueChange={(v) => set("hq", v)} dec={QTY_DEC} suffix="주·개" />
        <NumField label="현재 평단가" value={values.ha} onValueChange={(v) => set("ha", v)} dec={PRICE_DEC} />
      </div>
      <p className="mt-4 mb-2 text-xs font-semibold text-sub">추가 매수</p>
      <LotRows rows={rows} onChange={(r) => set("lots", rowsToRaw(r))} labelPrefix="추가 매수" />
      <div className="mt-3 grid grid-cols-2 gap-3">
        <NumField label="현재가 (선택)" value={values.cp} onValueChange={(v) => set("cp", v)} dec={PRICE_DEC} hint="비우면 마지막 추가 매수가" />
        <NumField label="수수료율 (선택)" value={values.fee} onValueChange={(v) => set("fee", v)} dec={3} suffix="%" />
      </div>

      <ResultPanel>
        {all && hold ? (
          <>
            <Headline
              label="물타기 후 평단가"
              value={price(all.avgPrice)}
              sub={`${price(hold.avgPrice)} → ${price(all.avgPrice)} (${fmtPct((all.avgPrice / hold.avgPrice - 1) * 100)})`}
              valueClassName={signTone(all.avgPrice - hold.avgPrice)}
            />
            <dl className="mt-3 divide-y divide-line/70">
              <ResultRow label="총 보유 수량" value={fmtQty(all.totalQty)} />
              <ResultRow label="추가 매수 금액" value={addOnly ? price(addOnly.totalAmount) : "0"} />
              <ResultRow label="총 매수 금액" value={price(all.totalAmount)} />
              {fee > 0 && <ResultRow label="수수료 포함 평단" value={price(all.avgPriceWithFee)} />}
              {moveBefore !== null && moveAfter !== null && (
                <ResultRow
                  label={`본전까지 (현재가 ${price(current)} 기준)`}
                  value={`${fmtPct(moveBefore)} → ${fmtPct(moveAfter)}`}
                  sub="평단까지 필요한 가격 변동률 (수수료 제외)"
                />
              )}
            </dl>
          </>
        ) : (
          <EmptyResult>보유 수량과 평단가를 입력하면 결과가 나옵니다.</EmptyResult>
        )}
      </ResultPanel>

      <div className="mt-5 border-t border-line pt-4">
        <p className="text-sm font-bold text-ink">목표 평단 만들기</p>
        <p className="mt-0.5 text-xs text-muted">위 보유 수량·평단 기준, 이 가격에 몇 개를 더 사야 목표 평단이 되는지 계산합니다.</p>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <NumField label="추가 매수가" value={values.tp} onValueChange={(v) => set("tp", v)} dec={PRICE_DEC} />
          <NumField label="목표 평단가" value={values.ta} onValueChange={(v) => set("ta", v)} dec={PRICE_DEC} />
        </div>
        <ResultPanel>
          {target.kind === "ok" ? (
            <>
              <Headline label="필요한 추가 매수 수량" value={fmtQty(target.qty)} sub={`필요 금액 ${price(target.amount)} · 매수 후 보유 ${fmtQty(target.newQty)}`} />
            </>
          ) : target.kind === "already" ? (
            <EmptyResult>이미 목표 평단과 같습니다.</EmptyResult>
          ) : target.reason === "price-above-target" ? (
            <EmptyResult>추가 매수가가 목표 평단보다 낮아야 평단을 목표까지 낮출 수 있습니다.</EmptyResult>
          ) : target.reason === "price-below-target" ? (
            <EmptyResult>평단을 높이려면 추가 매수가가 목표 평단보다 높아야 합니다.</EmptyResult>
          ) : (
            <EmptyResult>보유 수량·평단, 추가 매수가, 목표 평단을 모두 입력하세요.</EmptyResult>
          )}
        </ResultPanel>
      </div>

      <Notes
        items={[
          "평단은 매수가를 수량으로 가중평균한 값입니다. 통화 단위는 입력한 가격과 같습니다(원·달러 등).",
          "평단이 낮아져도 이미 난 손실 금액은 줄지 않고, 추가 투자금만큼 위험이 커집니다. 매수 권유가 아닙니다.",
        ]}
      />
      <CalcActions onReset={reset} title={title} />
    </ToolShell>
  );
}

/** 평단가 계산기: 여러 번 매수한 기록 → 평균 단가. */
export function AveragePriceCalculator({ title = "평단가 계산기" }: { title?: string }) {
  const { values, set, reset } = useUrlState(AVERAGE_SPECS);
  const rows = parseRows(values.lots);
  const fee = num(values.fee) || 0;
  const res = averageCost(toLots(rows), fee);
  const cp = num(values.cp);
  const pnl = res && cp > 0 ? cp * res.totalQty - res.totalAmount - res.fee : null;

  return (
    <ToolShell title={title} description="매수한 가격과 수량을 줄마다 입력하세요. 줄은 20개까지 추가할 수 있습니다.">
      <LotRows rows={rows} onChange={(r) => set("lots", rowsToRaw(r))} labelPrefix="매수" />
      <div className="mt-3 grid grid-cols-2 gap-3">
        <NumField label="수수료율 (선택)" value={values.fee} onValueChange={(v) => set("fee", v)} dec={3} suffix="%" />
        <NumField label="현재가 (선택)" value={values.cp} onValueChange={(v) => set("cp", v)} dec={PRICE_DEC} hint="넣으면 평가손익 표시" />
      </div>
      <ResultPanel>
        {res ? (
          <>
            <Headline label="평균 매수 단가 (평단가)" value={price(res.avgPrice)} sub={`${res.lots.length}건 매수 · 총 ${fmtQty(res.totalQty)}`} />
            <dl className="mt-3 divide-y divide-line/70">
              <ResultRow label="총 매수 금액" value={price(res.totalAmount)} />
              {fee > 0 && <ResultRow label="수수료" value={price(res.fee)} />}
              {fee > 0 && <ResultRow label="수수료 포함 평단" value={price(res.avgPriceWithFee)} />}
              {pnl !== null && (
                <ResultRow
                  label="현재가 기준 평가손익"
                  value={`${pnl > 0 ? "+" : ""}${price(pnl)}`}
                  sub={fmtPct((pnl / (res.totalAmount + res.fee)) * 100)}
                  valueClassName={signTone(pnl)}
                />
              )}
              {cp > 0 && <ResultRow label="본전까지 필요한 변동률" value={fmtPct(moveToBreakEvenPct(cp, res.avgPriceWithFee) ?? 0)} />}
            </dl>
          </>
        ) : (
          <EmptyResult>가격과 수량을 한 줄 이상 입력하면 평단가가 나옵니다.</EmptyResult>
        )}
      </ResultPanel>
      <Notes items={["가격·수량이 비어 있거나 0인 줄은 계산에서 빠집니다.", "평가손익은 매도 수수료·세금을 빼지 않은 값입니다."]} />
      <CalcActions onReset={reset} title={title} />
    </ToolShell>
  );
}
