"use client";

import { useId, useState } from "react";
import { fmtKrw, fmtKrwUnit, fmtNum, fmtPct } from "@/lib/format";
import {
  EXCHANGE_MODES,
  amountToInput,
  clamp,
  exchangeQuote,
  fxDigits,
  parseAmount,
  type AmountSide,
  type ExchangeMode,
  type ExchangeRateInput,
} from "./calc";
import {
  AmountField,
  ChoiceGroup,
  EstimateTag,
  Notes,
  PresetChips,
  ResultPanel,
  ResultRow,
  SelectField,
  ToolShell,
} from "./ToolParts";

export interface ExchangeCalculatorProps {
  /** light currency rows, e.g. `toExchangeRates(fx.rates)` (price = KRW per `unit` units) */
  rates: ExchangeRateInput[];
  /** initially selected currency code (default "USD", falls back to the first row) */
  defaultCode?: string;
  /** default "cashBuy" (현찰 살 때) */
  defaultMode?: ExchangeMode;
  /** initial KRW amount (default 1,000,000) */
  defaultKrw?: number;
  /** initial 환율 우대율 0–100 (default 50) */
  defaultPreference?: number;
  /** initial foreign-currency amount; when set it wins over defaultKrw and the foreign field drives */
  defaultFx?: number;
  /** optional <h3> inside the card */
  title?: string;
  /** unix seconds of the rates (e.g. fx.status.fetchedAt) — shown as "시세 기준" */
  asOf?: number;
  className?: string;
}

const MODES: ExchangeMode[] = ["cashBuy", "cashSell", "wireSend"];
const PREF_PRESETS = [0, 30, 50, 70, 90, 100];

const COPY: Record<ExchangeMode, { krwLabel: string; fxLabel: string; savings: string }> = {
  cashBuy: { krwLabel: "내는 원화", fxLabel: "받는 외화", savings: "우대 0% 대비 아끼는 돈" },
  cashSell: { krwLabel: "받는 원화", fxLabel: "파는 외화", savings: "우대 0% 대비 더 받는 돈" },
  wireSend: { krwLabel: "내는 원화", fxLabel: "보내는 외화", savings: "우대 0% 대비 아끼는 돈" },
};

/**
 * 환전 계산기 — 현찰 살 때 / 현찰 팔 때 / 송금 보낼 때, 환율 우대율 반영.
 * 적용 환율 = 매매기준율 × (1 ± 스프레드 × (1 − 우대율)) — bank spreads are typical values, so results are 추정.
 * Both amount fields are editable: the one typed in last drives the other.
 */
export function ExchangeCalculator({
  rates,
  defaultCode = "USD",
  defaultMode = "cashBuy",
  defaultKrw = 1_000_000,
  defaultPreference = 50,
  defaultFx,
  title,
  asOf,
  className = "",
}: ExchangeCalculatorProps) {
  const sliderId = useId();
  const valid = rates.filter((r) => r.price > 0 && r.unit > 0);
  const [code, setCode] = useState(() => (valid.some((r) => r.code === defaultCode) ? defaultCode : (valid[0]?.code ?? "")));
  const [mode, setMode] = useState<ExchangeMode>(defaultMode);
  const [pref, setPref] = useState(() => clamp(defaultPreference, 0, 100));
  const [side, setSide] = useState<AmountSide>(defaultFx != null && defaultFx > 0 ? "fx" : "krw");
  const [text, setText] = useState(() =>
    defaultFx != null && defaultFx > 0 ? amountToInput(defaultFx, fxDigits(defaultCode)) : amountToInput(defaultKrw, 0),
  );

  const rate = valid.find((r) => r.code === code) ?? valid[0];
  if (!rate) return null;

  const digits = fxDigits(rate.code);
  const amount = parseAmount(text);
  const q = Number.isNaN(amount) ? null : exchangeQuote({ rate, mode, preferencePct: pref, amount, amountSide: side });
  const krwText = side === "krw" ? text : q ? amountToInput(Math.round(q.krw), 0) : "";
  const fxText = side === "fx" ? text : q ? amountToInput(q.fx, digits) : "";
  const copy = COPY[mode];
  const m = EXCHANGE_MODES[mode];
  const perUnit = `${rate.unit === 1 ? "1" : fmtNum(rate.unit)} ${rate.code}`;
  const spreadName = m.spread === "cash" ? "현찰" : "송금";
  const spreadPct = (m.spread === "cash" ? rate.cashSpread : rate.wireSpread) * 100;

  function changeCode(next: string) {
    // A typed foreign amount means nothing in another currency: keep the KRW side instead.
    if (side === "fx" && q) {
      setSide("krw");
      setText(amountToInput(Math.round(q.krw), 0));
    }
    setCode(next);
  }

  const krwField = (
    <AmountField
      label={copy.krwLabel}
      value={krwText}
      onValueChange={(v) => {
        setSide("krw");
        setText(v);
      }}
      suffix="원"
      hint={q ? `약 ${fmtKrwUnit(q.krw)}` : " "}
    />
  );
  const fxField = (
    <AmountField
      label={`${copy.fxLabel} (${rate.code})`}
      value={fxText}
      onValueChange={(v) => {
        setSide("fx");
        setText(v);
      }}
      suffix={rate.code}
      maxDecimals={digits}
      hint={`${rate.flag} ${rate.name}`}
    />
  );

  const headlineIsFx = side === "krw";
  const fxStr = q ? `${fmtNum(q.fx, digits)} ${rate.code}` : "-";
  const krwStr = q ? fmtKrw(Math.round(q.krw)) : "-";

  return (
    <ToolShell title={title} asOf={asOf} className={className}>
      <div className="grid gap-4">
        <SelectField
          label="통화"
          value={rate.code}
          onValueChange={changeCode}
          options={valid.map((r) => ({ value: r.code, label: `${r.flag} ${r.name} (${r.code})` }))}
        />
        <ChoiceGroup
          label="거래 종류"
          value={mode}
          onValueChange={setMode}
          options={MODES.map((k) => ({ value: k, label: EXCHANGE_MODES[k].label, sub: EXCHANGE_MODES[k].hint }))}
        />
        <div className="grid gap-3 sm:grid-cols-2">
          {m.from === "krw" ? (
            <>
              {krwField}
              {fxField}
            </>
          ) : (
            <>
              {fxField}
              {krwField}
            </>
          )}
        </div>

        <div>
          <div className="flex items-center justify-between gap-3">
            <label htmlFor={sliderId} className="text-xs font-semibold text-sub">
              환율 우대율
            </label>
            <output htmlFor={sliderId} className="num text-sm font-bold text-ink">
              {fmtNum(pref)}%
            </output>
          </div>
          <input
            id={sliderId}
            type="range"
            min={0}
            max={100}
            step={5}
            value={pref}
            onChange={(e) => setPref(clamp(Number(e.currentTarget.value), 0, 100))}
            aria-valuetext={`${fmtNum(pref)}%`}
            className="mt-1 h-7 w-full cursor-pointer accent-brand"
          />
          <PresetChips
            label="우대율 빠른 선택"
            fill
            className="mt-1"
            items={PREF_PRESETS.map((p) => ({ key: String(p), label: `${p}%`, pressed: pref === p, onSelect: () => setPref(p) }))}
          />
        </div>
      </div>

      <ResultPanel>
        <p className="flex items-center gap-1.5 text-xs font-semibold text-sub">
          {headlineIsFx ? copy.fxLabel : copy.krwLabel}
          <EstimateTag />
        </p>
        <p className="num mt-1 text-3xl font-extrabold tracking-tight text-ink">{headlineIsFx ? fxStr : krwStr}</p>
        <p className="num mt-0.5 text-xs text-muted">
          {headlineIsFx ? `${copy.krwLabel} ${krwStr}` : `${copy.fxLabel} ${fxStr}`} · {EXCHANGE_MODES[mode].label} · 우대 {fmtNum(pref)}%
        </p>
        {q ? (
          <dl className="mt-3 divide-y divide-line border-t border-line">
            <ResultRow
              label={`적용 환율 (${perUnit})`}
              tag={<EstimateTag />}
              value={`${fmtNum(q.rate, 2)}원`}
              sub={`매매기준율 ${fmtNum(q.baseRate, 2)}원`}
            />
            <ResultRow
              label={copy.savings}
              value={fmtKrw(Math.round(q.savingsKrw))}
              sub={`우대 0% 환율 ${fmtNum(q.rateNoPref, 2)}원 기준`}
            />
            <ResultRow
              label="환전 비용 (매매기준율 대비)"
              tag={<EstimateTag />}
              value={fmtKrw(Math.round(q.costKrw))}
              sub={`스프레드 ${fmtPct(q.spread * 100, 2, false)} × (1 − 우대 ${fmtNum(pref)}%) = ${fmtPct(q.spreadApplied * 100, 2, false)}`}
            />
          </dl>
        ) : (
          <p className="mt-3 text-sm text-muted">금액을 입력하면 적용 환율과 우대 효과를 계산합니다.</p>
        )}
      </ResultPanel>

      <Notes
        items={[
          `추정: 매매기준율에 은행 평균 수준의 ${spreadName} 스프레드(${fmtPct(spreadPct, 2, false)})를 적용한 값입니다. 실제 환율과 우대율은 은행·통화·시간대·금액마다 다르니 거래 전 은행 고시 환율을 확인하세요.`,
          `적용 환율 = 매매기준율 × (1 ${m.side > 0 ? "+" : "−"} 스프레드 × (1 − 우대율)). 우대율은 환전 마진(스프레드)을 깎아 주는 비율이며, 은행마다 통화별 우대 한도가 다릅니다.`,
          m.spread === "cash"
            ? "현찰은 지폐로만 주고받으며, 외화 동전은 매입하지 않거나 불리한 환율이 적용될 수 있습니다."
            : "송금 수수료·전신료·중계은행 수수료는 별도이며, 받는 쪽 은행 수수료가 더해질 수 있습니다.",
        ]}
      />
    </ToolShell>
  );
}
