"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ShareButton } from "@/components/retention/ShareButton";
import { AmountField, SelectField } from "@/components/tools/ToolParts";
import { formatAmountInput, parseAmount } from "@/components/tools/calc";
import { whatIfPath } from "@/lib/analysis/history/assets";
import { fmtDateKo, PAST_NOT_FUTURE } from "@/lib/analysis/history/content";
import { dayOfYmd, kstYmd, simulate, type Simulation } from "@/lib/analysis/history/stats";
import { fmtKoUnit, fmtKrw, fmtKrwUnit, fmtNum, fmtPct, isNum, toneClass, toneOf } from "@/lib/format";
import { useHistorySeries } from "../../history/_components/useHistorySeries";

export interface WhatIfOption {
  id: string;
  label: string;
  /** "YYYY-MM" of the first close */
  min: string;
  /** years with a /what-if/<id>/<year> page */
  years: number[];
}

const MAX_PICK = 5;
const AMOUNT_PRESETS = [1_000_000, 10_000_000, 100_000_000];

/** 그때 투자했더라면? — lump-sum buy-and-hold comparison of several assets in KRW. */
export function WhatIfSimulator({
  options,
  latest,
  defaultIds,
  defaultStart,
}: {
  options: WhatIfOption[];
  /** "YYYY-MM" of the latest close */
  latest: string;
  defaultIds: string[];
  /** "YYYY-MM" */
  defaultStart: string;
}) {
  const [ids, setIds] = useState<string[]>(defaultIds);
  const [year, setYear] = useState(defaultStart.slice(0, 4));
  const [month, setMonth] = useState(String(Number(defaultStart.slice(5, 7))));
  const [amountText, setAmountText] = useState(formatAmountInput("1000000"));
  const amount = parseAmount(amountText);
  const series = useHistorySeries(ids);

  const minYear = Math.min(...options.map((o) => Number(o.min.slice(0, 4))));
  const maxYear = Number(latest.slice(0, 4));
  const years = Array.from({ length: maxYear - minYear + 1 }, (_, i) => String(maxYear - i));
  const startDay = dayOfYmd(Number(year), Number(month), 1);

  const rows = useMemo(() => {
    if (series.status !== "ready") return [];
    return ids.map((id) => {
      const opt = options.find((o) => o.id === id);
      const s = series.data[id];
      const sim: Simulation | null = s && amount > 0 ? simulate(s.krw, startDay, amount) : null;
      // a start month before the data begins is not simulated (first close would be much later)
      const tooEarly = sim ? kstYmd(sim.start.t).y * 12 + kstYmd(sim.start.t).m > Number(year) * 12 + Number(month) : false;
      return { id, label: opt?.label ?? id, min: opt?.min ?? "", pageYears: opt?.years ?? [], sim: tooEarly ? null : sim };
    });
  }, [series, ids, options, amount, startDay, year, month]);

  const ranked = [...rows].sort((a, b) => (b.sim?.finalValue ?? -1) - (a.sim?.finalValue ?? -1));
  const top = ranked.find((r) => r.sim);

  function toggle(id: string) {
    setIds((cur) => (cur.includes(id) ? (cur.length > 1 ? cur.filter((x) => x !== id) : cur) : cur.length >= MAX_PICK ? cur : [...cur, id]));
  }

  const shareText = top?.sim
    ? `${year}년 ${month}월에 ${fmtKoUnit(amount)}원을 ${top.label}에 넣었다면 지금 ${fmtKrwUnit(top.sim.finalValue)} (${fmtPct(top.sim.returnPct, 1)})`
    : undefined;

  return (
    <div className="card space-y-4">
      <fieldset>
        <legend className="text-xs font-semibold text-sub">비교할 자산 (최대 {MAX_PICK}개)</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {options.map((o) => {
            const on = ids.includes(o.id);
            return (
              <button
                key={o.id}
                type="button"
                aria-pressed={on}
                onClick={() => toggle(o.id)}
                className={`chip ${on ? "border-brand-2 bg-brand-2/10 text-brand-2" : "hover:bg-bg"}`}
              >
                {on ? "✓ " : ""}
                {o.label}
              </button>
            );
          })}
        </div>
      </fieldset>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <SelectField label="시작 연도" value={year} onValueChange={setYear} options={years.map((y) => ({ value: y, label: `${y}년` }))} />
        <SelectField
          label="시작 월"
          value={month}
          onValueChange={setMonth}
          options={Array.from({ length: 12 }, (_, i) => ({ value: String(i + 1), label: `${i + 1}월` }))}
        />
        <AmountField
          className="col-span-2"
          size="md"
          label="투자 금액"
          value={amountText}
          onValueChange={setAmountText}
          suffix="원"
          hint={isNum(amount) && amount > 0 ? `${fmtKoUnit(amount)}원` : "금액을 입력해 주세요"}
        />
      </div>
      <div className="flex flex-wrap gap-2">
        {AMOUNT_PRESETS.map((a) => (
          <button key={a} type="button" className="chip hover:bg-bg" onClick={() => setAmountText(formatAmountInput(String(a)))}>
            {fmtKoUnit(a)}원
          </button>
        ))}
      </div>

      <div aria-live="polite">
        {series.status === "error" ? (
          <p className="rounded-xl bg-bg p-4 text-sm text-sub">
            데이터를 불러오지 못했습니다.{" "}
            <button type="button" className="link" onClick={series.retry}>
              다시 시도
            </button>
          </p>
        ) : series.status === "loading" || rows.length === 0 ? (
          <p className="rounded-xl bg-bg p-4 text-sm text-muted">시세 데이터를 불러오는 중…</p>
        ) : (
          <div className="table-scroll">
            <table className="data-table num">
              <caption className="sr-only">투자 시뮬레이션 결과</caption>
              <thead>
                <tr>
                  <th>자산</th>
                  <th className="text-right">평가액</th>
                  <th className="text-right">수익률</th>
                  <th className="text-right">연평균(CAGR)</th>
                  <th className="text-right">최대 낙폭</th>
                  <th>매수일 → 평가일</th>
                </tr>
              </thead>
              <tbody>
                {ranked.map((r) => {
                  const pageYear = r.sim ? kstYmd(r.sim.start.t).y : undefined;
                  return (
                    <tr key={r.id}>
                      <td className="font-semibold text-ink">
                        {pageYear && r.pageYears.includes(pageYear) && Number(month) === 1 ? (
                          <Link className="link" href={whatIfPath(r.id, pageYear)}>
                            {r.label}
                          </Link>
                        ) : (
                          r.label
                        )}
                      </td>
                      {r.sim ? (
                        <>
                          <td className="text-right font-bold text-ink">{fmtKrw(Math.round(r.sim.finalValue))}</td>
                          <td className={`text-right font-semibold ${toneClass(toneOf(r.sim.returnPct))}`}>{fmtPct(r.sim.returnPct, 1)}</td>
                          <td className={`text-right ${toneClass(toneOf(r.sim.cagrPct))}`}>{isNum(r.sim.cagrPct) ? fmtPct(r.sim.cagrPct, 1) : "1년 미만"}</td>
                          <td className="text-right text-down">{fmtPct(r.sim.mdd.pct, 1)}</td>
                          <td className="text-xs text-muted">
                            {fmtDateKo(r.sim.start.t)} → {fmtDateKo(r.sim.end.t)} ({fmtNum(r.sim.years, 1)}년)
                          </td>
                        </>
                      ) : (
                        <td colSpan={5} className="text-sm text-muted">
                          {r.min ? `${r.min.replace("-", "년 ")}월부터 데이터가 있습니다` : "데이터 없음"}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {shareText ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-bg p-3">
          <p className="text-sm text-sub">{shareText}</p>
          <ShareButton title="그때 투자했더라면?" text={shareText} className="btn-ghost" />
        </div>
      ) : null}

      <ul className="space-y-1 text-[11px] leading-5 text-muted">
        <li>· 시작 월의 첫 거래일 종가에 한 번에 사서 최근 종가까지 들고 있었다고 가정한 계산입니다. 수수료·세금·환전 비용은 빼지 않았습니다.</li>
        <li>· 달러로 거래되는 자산(금·은·비트코인·이더리움·S&amp;P 500·나스닥)은 그날그날의 원/달러 환율로 원화 평가액을 계산해 환율 변동이 포함됩니다.</li>
        <li>· 코스피·S&amp;P 500·나스닥은 배당을 뺀 가격 지수 기준이라 실제 지수 펀드·ETF 수익률과 다릅니다.</li>
        <li>· {PAST_NOT_FUTURE} 계산 결과는 투자 권유가 아닙니다.</li>
      </ul>
    </div>
  );
}
