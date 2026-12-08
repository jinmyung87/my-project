import type { Metadata } from "next";
import { Section } from "@/components/ui/Section";
import { KIND_COPY } from "@/lib/calendar/content";
import { NYSE_EARLY_CLOSES, NYSE_HOLIDAYS, NYSE_HOURS, SOURCES } from "@/lib/calendar/events";
import { etToKst, etToUnix, fmtDateKeyKo, usDstRange } from "@/lib/calendar/time";
import { getCalendarReference } from "@/lib/calendar/server";
import { pageMetadata } from "@/lib/seo";
import { KindPage } from "../_components/KindPage";
import { PastMark, SourceLine, Table } from "../_components/parts";

const copy = KIND_COPY["us-market"];

export const metadata: Metadata = pageMetadata({ title: copy.title, description: copy.description, path: "/calendar/us-market-holidays", keywords: copy.keywords });

/** KST open/close for a sample ET date — computed, not hard-coded */
function kstSession(dateKey: string) {
  const open = etToKst(dateKey, NYSE_HOURS.open);
  const close = etToKst(dateKey, NYSE_HOURS.close);
  return `${open.hhmm} ~ 다음 날 ${close.hhmm}`;
}

export default async function UsMarketHolidaysPage() {
  const ref = await getCalendarReference();
  const years = [2026, 2027];

  return (
    <KindPage kind="us-market" refUnix={ref}>
      <Section id="hours" title="미국 증시 개장 시간 (한국시간)" subtitle="NYSE·나스닥 정규장 기준">
        <div className="card">
          <Table caption="미국 서머타임 기간별 뉴욕증시 정규장 한국시간" head={["기간(미 동부)", "미국 시간", "한국시간"]}>
            {years.map((y) => {
              const r = usDstRange(y);
              return (
                <tr key={y}>
                  <td className="whitespace-normal">
                    {y}년 서머타임 {fmtDateKeyKo(r.start)} ~ {fmtDateKeyKo(r.end)}
                  </td>
                  <td>오전 9:30 ~ 오후 4:00</td>
                  <td className="num font-semibold text-ink">{kstSession(`${y}-07-01`)}</td>
                </tr>
              );
            })}
            <tr>
              <td className="whitespace-normal">그 밖의 기간 (표준시)</td>
              <td>오전 9:30 ~ 오후 4:00</td>
              <td className="num font-semibold text-ink">{kstSession("2027-01-15")}</td>
            </tr>
            <tr>
              <td className="whitespace-normal">조기 폐장일</td>
              <td>오전 9:30 ~ 오후 1:00</td>
              <td className="num font-semibold text-ink">
                표준시 {etToKst("2026-11-27", NYSE_HOURS.earlyClose).hhmm} 종료
              </td>
            </tr>
          </Table>
          <p className="mt-3 text-xs leading-5 text-muted">
            서머타임 시작일(3월 둘째 일요일)과 종료일(11월 첫째 일요일)은 미국 법정 규칙으로 계산했습니다. 프리마켓·애프터마켓 시간은 증권사마다 다르니 이용하는 증권사 안내를 확인하세요.
          </p>
          <SourceLine sources={[SOURCES.nyse]} />
        </div>
      </Section>

      {years.map((y) => (
        <Section key={y} id={`holidays-${y}`} title={`${y}년 미국 증시 휴장일`}>
          <div className="card">
            <Table caption={`${y}년 뉴욕증시 휴장일과 조기 폐장일`} head={["날짜(미국)", "휴장 사유", "한국시간 영향"]}>
              {[...NYSE_HOLIDAYS.filter((h) => h.date.startsWith(`${y}-`)).map((h) => ({ ...h, early: false })), ...NYSE_EARLY_CLOSES.filter((h) => h.date.startsWith(`${y}-`)).map((h) => ({ ...h, early: true }))]
                .sort((a, b) => a.date.localeCompare(b.date))
                .map((h) => {
                  const past = etToUnix(h.date, "16:00") < ref;
                  const close = etToKst(h.date, NYSE_HOURS.earlyClose);
                  return (
                    <tr key={`${h.date}-${h.early}`} className={past ? "text-muted" : ""}>
                      <td className="font-medium">
                        {fmtDateKeyKo(h.date)}
                        <PastMark past={past} />
                      </td>
                      <td className="whitespace-normal">
                        {h.name}
                        {h.nameEn && <span className="block text-xs text-muted">{h.nameEn}</span>}
                      </td>
                      <td className="whitespace-normal text-sm">
                        {h.early ? `조기 폐장 — 한국시간 ${fmtDateKeyKo(close.dateKey)} ${close.hhmm}에 정규장 종료` : `${fmtDateKeyKo(h.date)} 밤 정규장 없음`}
                      </td>
                    </tr>
                  );
                })}
            </Table>
            <SourceLine sources={[SOURCES.nyse]} />
          </div>
        </Section>
      ))}
    </KindPage>
  );
}
