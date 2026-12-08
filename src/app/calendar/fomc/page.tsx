import type { Metadata } from "next";
import { Section } from "@/components/ui/Section";
import { eventsOfKind } from "@/lib/calendar";
import { KIND_COPY } from "@/lib/calendar/content";
import { FOMC_MEETINGS, SOURCES } from "@/lib/calendar/events";
import { getCalendarReference } from "@/lib/calendar/server";
import { fmtDateKeyKo, isUsEasternDst } from "@/lib/calendar/time";
import { pageMetadata } from "@/lib/seo";
import { KindPage } from "../_components/KindPage";
import { PastMark, SourceLine, Table } from "../_components/parts";

const copy = KIND_COPY.fomc;

export const metadata: Metadata = pageMetadata({ title: copy.title, description: copy.description, path: "/calendar/fomc", keywords: copy.keywords });

export default async function FomcCalendarPage() {
  const ref = await getCalendarReference();
  const events = new Map(eventsOfKind("fomc").map((e) => [e.localDate, e]));
  const years = [2026, 2027];

  return (
    <KindPage kind="fomc" refUnix={ref} reactionName="FOMC">
      {years.map((y) => {
        const list = FOMC_MEETINGS.filter((m) => m.end.startsWith(`${y}-`));
        return (
          <Section key={y} id={`fomc-${y}`} title={`${y}년 FOMC 일정`} subtitle={y === 2027 ? "연준 잠정 일정 — 각 날짜는 직전 회의에서 확정됩니다" : "연준 확정 일정"}>
            <div className="card">
              <Table caption={`${y}년 FOMC 회의 날짜와 금리 결정 발표 한국시간`} head={["회의 일정(미 동부)", "결과 발표(한국시간)", "점도표", "비고"]}>
                {list.map((m) => {
                  const e = events.get(m.end);
                  const past = e ? e.unix < ref : false;
                  const dst = isUsEasternDst(m.end, "14:00");
                  return (
                    <tr key={m.end} className={past ? "text-muted" : ""}>
                      <td>
                        {fmtDateKeyKo(m.start)}~{fmtDateKeyKo(m.end)}
                        <PastMark past={past} />
                      </td>
                      <td className="num font-semibold text-ink">
                        {m.decision && e ? (
                          <>
                            {fmtDateKeyKo(e.kstDate)} {e.kstTime}
                            <span className="ml-1 text-xs font-normal text-muted">{dst ? "서머타임" : "표준시"}</span>
                          </>
                        ) : (
                          <span className="font-normal text-muted">금리 결정 발표 없음</span>
                        )}
                      </td>
                      <td>{m.sep === true ? "발표" : m.sep === false ? "-" : "미정"}</td>
                      <td className="whitespace-normal text-xs text-muted">{m.note ?? (m.tentative ? "잠정" : "")}</td>
                    </tr>
                  );
                })}
              </Table>
              <p className="mt-3 text-xs leading-5 text-muted">
                결과 발표는 회의 마지막 날 미 동부시간 오후 2시(성명서)이며, 한국시간은 날짜별 미국 서머타임 여부를 반영해 계산했습니다.
                {y === 2027 ? " 2027년 점도표(SEP) 회의는 연준이 아직 표시하지 않아 '미정'으로 두었습니다. 2027년에는 12월 회의가 없고, 다음 회의는 2028년 1월 25~26일로 예정돼 있습니다." : ""}
              </p>
              <SourceLine sources={y === 2027 ? [SOURCES.fomc, SOURCES.fomc2027] : [SOURCES.fomc]} />
            </div>
          </Section>
        );
      })}
    </KindPage>
  );
}
