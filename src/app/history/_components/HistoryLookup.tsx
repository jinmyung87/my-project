"use client";

import Link from "next/link";
import { useId, useMemo, useState } from "react";
import { SelectField } from "@/components/tools/ToolParts";
import { historyAsset, historyPath } from "@/lib/analysis/history/assets";
import { fmtDateKo, fmtValue } from "@/lib/analysis/history/content";
import { dayKeyOf, kstDay, lookupDay, parseDayKey, type LookupResult } from "@/lib/analysis/history/stats";
import type { Point } from "@/lib/types";
import { fmtPct, toneClass, toneOf } from "@/lib/format";
import { useHistorySeries } from "./useHistorySeries";

export interface LookupOption {
  id: string;
  label: string;
  /** "YYYY-MM-DD" first / last close (KST) */
  min: string;
  max: string;
  /** years that have a /history/<id>/<year> page */
  years: number[];
}

const PRESETS = [1, 3, 5, 10];

type LookupView = { error: string } | { hit: LookupResult; last: Point; pct: number };

/** 과거 시세 조회 — pick an asset and a date, see that day's close and the change to the latest close. */
export function HistoryLookup({ options, defaultId, defaultDate }: { options: LookupOption[]; defaultId: string; defaultDate: string }) {
  const [id, setId] = useState(defaultId);
  const [date, setDate] = useState(defaultDate);
  const dateId = useId();
  const opt = options.find((o) => o.id === id) ?? options[0];
  const def = historyAsset(opt?.id ?? "");
  const series = useHistorySeries(opt ? [opt.id] : []);
  const data = series.status === "ready" ? series.data[opt.id] : undefined;

  const result = useMemo((): LookupView | null => {
    if (!data || !def) return null;
    const day = parseDayKey(date);
    if (day === null) return { error: "날짜를 YYYY-MM-DD 형식으로 입력해 주세요." };
    const hit = lookupDay(data.display, day);
    const last = data.display[data.display.length - 1];
    if (!hit || !last) return { error: "선택한 날짜에는 데이터가 없습니다. 조회 가능한 기간 안에서 골라 주세요." };
    const pct = (last[1] / hit.point[1] - 1) * 100;
    return { hit, last, pct };
  }, [data, def, date]);

  if (!opt || !def) return null;
  const maxDay = parseDayKey(opt.max);

  function preset(years: number) {
    if (maxDay === null) return;
    const d = new Date(maxDay * 86400 * 1000);
    d.setUTCFullYear(d.getUTCFullYear() - years);
    const k = dayKeyOf(Math.floor(d.getTime() / 86400000));
    setDate(k < opt.min ? opt.min : k);
  }

  const year = result && "hit" in result ? new Date(kstDay(result.hit.point[0]) * 86400000).getUTCFullYear() : undefined;

  return (
    <div className="card">
      <div className="grid gap-3 sm:grid-cols-2">
        <SelectField label="자산" value={id} onValueChange={setId} options={options.map((o) => ({ value: o.id, label: o.label }))} />
        <div className="min-w-0">
          <label htmlFor={dateId} className="text-xs font-semibold text-sub">
            날짜
          </label>
          <input
            id={dateId}
            type="date"
            value={date}
            min={opt.min}
            max={opt.max}
            onChange={(e) => setDate(e.currentTarget.value)}
            className="num mt-1.5 block h-12 w-full rounded-xl border border-line bg-surface px-3.5 text-base font-semibold text-ink outline-none focus:border-brand-2 focus:ring-2 focus:ring-brand-2/15"
          />
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2" aria-label="빠른 선택">
        {PRESETS.map((y) => (
          <button key={y} type="button" className="chip hover:bg-bg" onClick={() => preset(y)}>
            {y}년 전
          </button>
        ))}
        <span className="self-center text-xs text-muted">
          조회 가능: {opt.min} ~ {opt.max}
        </span>
      </div>

      <div className="mt-4 rounded-xl bg-bg p-4" aria-live="polite">
        {series.status === "error" ? (
          <p className="text-sm text-sub">
            데이터를 불러오지 못했습니다.{" "}
            <button type="button" className="link" onClick={series.retry}>
              다시 시도
            </button>
          </p>
        ) : !data ? (
          <p className="text-sm text-muted">시세 데이터를 불러오는 중…</p>
        ) : result && "error" in result ? (
          <p className="text-sm text-sub">{result.error}</p>
        ) : result ? (
          <div className="space-y-3">
            <div>
              <p className="text-xs text-muted">
                {fmtDateKo(result.hit.point[0])} {def.priceName}
                {result.hit.exact ? "" : result.hit.before ? " (휴장일이라 직전 거래일 종가)" : " (조회 가능한 첫 거래일 종가)"}
              </p>
              <p className="num text-2xl font-extrabold tracking-tight text-ink">{fmtValue(def, result.hit.point[1])}</p>
            </div>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <p className="text-xs text-muted">최근 종가 ({fmtDateKo(result.last[0])})</p>
                <p className="num font-bold text-ink">{fmtValue(def, result.last[1])}</p>
              </div>
              <div>
                <p className="text-xs text-muted">그날 대비 지금</p>
                <p className={`num font-bold ${toneClass(toneOf(result.pct))}`}>{fmtPct(result.pct, 2)}</p>
              </div>
            </div>
            <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
              {year && opt.years.includes(year) ? (
                <Link className="link" href={historyPath(opt.id, year)}>
                  {year}년 {def.priceName} 월별 보기
                </Link>
              ) : null}
              <Link className="link" href={historyPath(opt.id)}>
                {def.priceName} 역대 최고가·연도별 추이
              </Link>
            </p>
          </div>
        ) : null}
      </div>
      <p className="mt-2 text-[11px] leading-5 text-muted">일별 종가 기준입니다. {def.note}</p>
    </div>
  );
}
