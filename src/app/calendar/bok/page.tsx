import type { Metadata } from "next";
import { Section } from "@/components/ui/Section";
import { KIND_COPY } from "@/lib/calendar/content";
import { BOK_MEETINGS, SOURCES } from "@/lib/calendar/events";
import { getCalendarReference } from "@/lib/calendar/server";
import { fmtDateKeyKo, kstToUnix } from "@/lib/calendar/time";
import { pageMetadata } from "@/lib/seo";
import { KindPage } from "../_components/KindPage";
import { PastMark, SourceLine, Table } from "../_components/parts";

const copy = KIND_COPY.bok;

export const metadata: Metadata = pageMetadata({ title: copy.title, description: copy.description, path: "/calendar/bok", keywords: copy.keywords });

export default async function BokCalendarPage() {
  const ref = await getCalendarReference();
  const years = [2026, 2027];
  return (
    <KindPage kind="bok" refUnix={ref}>
      {years.map((y) => {
        const list = BOK_MEETINGS.filter((m) => m.date.startsWith(`${y}-`));
        return (
          <Section key={y} id={`bok-${y}`} title={`${y}년 한국은행 기준금리 결정 일정`} subtitle="금융통화위원회 통화정책방향 결정회의">
            <div className="card">
              <Table caption={`${y}년 금통위 통화정책방향 결정회의 날짜`} head={["회차", "회의 날짜", "결과 발표"]} minWidth={false}>
                {list.map((m, i) => {
                  const past = kstToUnix(m.date, "12:00") < ref;
                  return (
                    <tr key={m.date} className={past ? "text-muted" : ""}>
                      <td className="num">{i + 1}차</td>
                      <td className="font-medium">
                        {fmtDateKeyKo(m.date)}
                        <PastMark past={past} />
                      </td>
                      <td className="text-sm">회의 당일 오전</td>
                    </tr>
                  );
                })}
              </Table>
              <SourceLine sources={[SOURCES[list[0]?.source ?? "bok2027"]]} />
            </div>
          </Section>
        );
      })}
    </KindPage>
  );
}
