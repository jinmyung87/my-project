"use client";

import { useState } from "react";
import { fmtKrw, fmtKrwUnit, fmtPct, toneClass, toneOf } from "@/lib/format";
import { amountToInput, fmtQty, kimchiQuote, parseAmount, type KimchiCoinInput } from "./calc";
import { AmountField, Notes, PresetChips, ResultPanel, ResultRow, SelectField, ToolShell } from "./ToolParts";

export interface KimchiCalculatorProps {
  /** coins listed on Upbit, e.g. `toKimchiCoins(crypto.coins)` */
  coins: KimchiCoinInput[];
  /** initially selected symbol (default "BTC", falls back to the first coin) */
  defaultSymbol?: string;
  /** initial KRW amount (default 1,000,000) */
  defaultKrw?: number;
  /** optional <h3> inside the card */
  title?: string;
  /** unix seconds of the prices (e.g. crypto.status.fetchedAt) */
  asOf?: number;
  className?: string;
}

const AMOUNT_PRESETS = [100_000, 1_000_000, 10_000_000];
/** |premium| below this is shown as "거의 차이 없음" */
const FLAT_PCT = 0.1;

/**
 * 김치 프리미엄 계산기 — 같은 원화로 업비트에서 사는 수량 vs 해외 시세(달러 가격 × 원/달러 환율) 기준 수량,
 * 프리미엄 %, 해외 시세 대비 더(덜) 내는 원화. Negative premium is explained as 역프리미엄.
 */
export function KimchiCalculator({ coins, defaultSymbol = "BTC", defaultKrw = 1_000_000, title, asOf, className = "" }: KimchiCalculatorProps) {
  const valid = coins.filter((c) => c.upbitKrw > 0 && c.globalKrw > 0);
  const [symbol, setSymbol] = useState(() =>
    valid.some((c) => c.symbol === defaultSymbol) ? defaultSymbol : (valid[0]?.symbol ?? ""),
  );
  const [text, setText] = useState(() => amountToInput(defaultKrw, 0));

  const coin = valid.find((c) => c.symbol === symbol) ?? valid[0];
  if (!coin) return null;

  const amount = parseAmount(text);
  const q = Number.isNaN(amount) ? null : kimchiQuote(coin, amount);
  const pct = q?.premiumPct ?? (coin.upbitKrw / coin.globalKrw - 1) * 100;
  const state = Math.abs(pct) < FLAT_PCT ? "flat" : pct > 0 ? "premium" : "reverse";
  const amountStr = q ? fmtKrw(amount) : "-";

  let explain: string;
  if (!q) {
    explain = "금액을 입력하면 업비트와 해외 시세 기준 수량을 비교합니다.";
  } else if (state === "flat") {
    explain = `업비트 가격과 해외 시세 차이가 ${FLAT_PCT}% 미만으로 거의 없습니다. 같은 금액으로 받는 수량도 사실상 같습니다.`;
  } else if (state === "premium") {
    explain = `업비트 가격이 해외 시세보다 ${fmtPct(pct, 2, false)} 높습니다. ${amountStr}으로 사면 해외 시세 기준보다 약 ${fmtKrw(q.diffKrw)} 더 내는 셈이며, 해외 가격과 환율이 그대로인 채 프리미엄만 0%로 줄어들면 원화 평가액이 그만큼 줄어듭니다.`;
  } else {
    explain = `업비트 가격이 해외 시세보다 ${fmtPct(Math.abs(pct), 2, false)} 낮은 ‘역프리미엄(역김프)’ 상태입니다. 같은 금액으로 해외 시세 기준보다 ${fmtQty(q.qtyUpbit - q.qtyGlobal)} ${coin.symbol} 더 받는 셈이며, 역프리미엄은 국내 매도세가 해외보다 강하거나 환율이 빠르게 움직일 때 나타나고 수시로 바뀝니다.`;
  }

  return (
    <ToolShell title={title} asOf={asOf} className={className}>
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          label="코인"
          value={coin.symbol}
          onValueChange={setSymbol}
          options={valid.map((c) => ({ value: c.symbol, label: `${c.nameKo} (${c.symbol})` }))}
        />
        <div>
          <AmountField
            label="살 금액 (원화)"
            value={text}
            onValueChange={setText}
            suffix="원"
            size="md"
            hint={q && amount >= 10_000 ? `약 ${fmtKrwUnit(amount)}` : " "}
          />
          <PresetChips
            label="금액 빠른 선택"
            fill
            className="mt-1"
            items={AMOUNT_PRESETS.map((v) => ({
              key: String(v),
              label: fmtKrwUnit(v),
              pressed: amount === v,
              onSelect: () => setText(amountToInput(v, 0)),
            }))}
          />
        </div>
      </div>

      <ResultPanel>
        <p className="text-xs font-semibold text-sub">
          {state === "reverse" ? "역프리미엄 (업비트가 더 쌈)" : state === "premium" ? "김치 프리미엄 (업비트가 더 비쌈)" : "김치 프리미엄"}
        </p>
        <p className={`num mt-1 text-3xl font-extrabold tracking-tight ${toneClass(toneOf(pct, FLAT_PCT))}`}>{fmtPct(pct)}</p>
        <p className="num mt-0.5 text-xs text-muted">
          업비트 {fmtKrw(coin.upbitKrw)} · 해외 시세 {fmtKrw(coin.globalKrw)}
        </p>
        {q && (
          <dl className="mt-3 divide-y divide-line border-t border-line">
            <ResultRow label="업비트에서 받는 수량" value={`${fmtQty(q.qtyUpbit)} ${coin.symbol}`} sub={`${amountStr} ÷ 업비트 가격`} />
            <ResultRow
              label="해외 시세 기준 수량"
              value={`${fmtQty(q.qtyGlobal)} ${coin.symbol}`}
              sub={`차이 ${q.qtyDiff > 0 ? "+" : ""}${fmtQty(q.qtyDiff)} ${coin.symbol}`}
            />
            <ResultRow
              label="해외 시세 대비"
              value={
                state === "flat"
                  ? "차이 거의 없음"
                  : q.diffKrw > 0
                    ? `${fmtKrw(q.diffKrw)} 더 냄`
                    : `${fmtKrw(-q.diffKrw)} 덜 냄`
              }
              valueClassName={toneClass(toneOf(pct, FLAT_PCT))}
              sub={`업비트 수량의 해외 시세 가치 ${fmtKrw(q.globalValueKrw)}`}
            />
          </dl>
        )}
        <p className="mt-3 text-sm leading-6 text-sub">{explain}</p>
      </ResultPanel>

      <Notes
        items={[
          "해외 시세 = 글로벌 평균 달러 가격 × 원/달러 환율로 환산한 값입니다. 업비트 USDT 가격 등 다른 기준으로 환산하면 프리미엄 수치가 달라질 수 있습니다.",
          "거래·출금 수수료는 반영하지 않았습니다. 국내외 가격 차이를 보여 주는 참고 계산이며, 해외 거래소 이용이나 차익거래를 권하지 않습니다.",
        ]}
      />
    </ToolShell>
  );
}
