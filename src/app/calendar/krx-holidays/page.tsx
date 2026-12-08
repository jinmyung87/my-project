import type { Metadata } from "next";
import { Callout } from "@/components/ui/Callout";
import { Section } from "@/components/ui/Section";
import { KIND_COPY } from "@/lib/calendar/content";
import { KRX_HOLIDAYS, KRX_HOURS, SOURCES, type SourceKey } from "@/lib/calendar/events";
import { getCalendarReference } from "@/lib/calendar/server";
import { fmtDateKeyKo, kstToUnix } from "@/lib/calendar/time";
import { pageMetadata } from "@/lib/seo";
import { KindPage } from "../_components/KindPage";
import { PastMark, SourceLine, Table } from "../_components/parts";

const copy = KIND_COPY.krx;

export const metadata: Metadata = pageMetadata({ title: copy.title, description: copy.description, path: "/calendar/krx-holidays", keywords: copy.keywords });

const STATUS_LABEL = { official: "확정", rule: "규정상 휴장", provisional: "예정" } as const;

export default async function KrxHolidaysPage() {
  const ref = await getCalendarReference();
  const years = [2026, 2027];

  return (
    <KindPage kind="krx" refUnix={ref}>
      <Section id="hours" title="한국 증시 거래 시간" subtitle="유가증권시장(코스피)·코스닥 정규장">
        <div className="card">
          <Table caption="한국거래소 정규장 거래 시간" head={["구분", "시간(한국시간)"]} minWidth={false}>
            <tr>
              <td>주문 접수 시작</td>
              <td className="num font-semibold text-ink">{KRX_HOURS.preOrder}</td>
            </tr>
            <tr>
              <td>정규장</td>
              <td className="num font-semibold text-ink">
                {KRX_HOURS.open} ~ {KRX_HOURS.close}
              </td>
            </tr>
            <tr>
              <td>장 마감 단일가 매매</td>
              <td className="num font-semibold text-ink">
                {KRX_HOURS.closingAuction} ~ {KRX_HOURS.close}
              </td>
            </tr>
          </Table>
          <SourceLine sources={[SOURCES.krxRules]} />
        </div>
      </Section>

      {years.map((y) => {
        const list = KRX_HOLIDAYS.filter((h) => h.date.startsWith(`${y}-`));
        const sourceKeys = [...new Set(list.map((h) => h.source))] as SourceKey[];
        const provisional = list.some((h) => h.status === "provisional");
        return (
          <Section key={y} id={`krx-${y}`} title={`${y}년 한국 증시 휴장일`} subtitle={`평일 기준 ${list.length}일 (토·일요일 제외)`}>
            <div className="card">
              {provisional && (
                <Callout tone="warn" title="거래소 공지 전 예정일" className="mb-3">
                  {y}년 휴장일은 정부 공휴일(월력요항)과 한국거래소 휴장 규정을 바탕으로 정리한 예정일입니다. 한국거래소는 보통 연말에 다음 해 휴장일을 공지하며, 선거일 등 임시공휴일이 지정되면 추가됩니다.
                </Callout>
              )}
              <Table caption={`${y}년 코스피·코스닥 휴장일`} head={["날짜", "휴장 사유", "구분"]} minWidth={false}>
                {list.map((h) => {
                  const past = kstToUnix(h.date, "15:30") < ref;
                  return (
                    <tr key={h.date} className={past ? "text-muted" : ""}>
                      <td className="font-medium">
                        {fmtDateKeyKo(h.date)}
                        <PastMark past={past} />
                      </td>
                      <td className="whitespace-normal">{h.name}</td>
                      <td className="text-xs text-sub">{STATUS_LABEL[h.status]}</td>
                    </tr>
                  );
                })}
              </Table>
              <SourceLine sources={[...sourceKeys.map((k) => SOURCES[k]), SOURCES.krxRules]} />
            </div>
          </Section>
        );
      })}
    </KindPage>
  );
}
