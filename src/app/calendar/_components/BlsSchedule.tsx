import { Section } from "@/components/ui/Section";
import { eventsOfKind } from "@/lib/calendar";
import { type BlsRelease, SOURCES, type SourceKey } from "@/lib/calendar/events";
import { fmtDateKeyKo, isUsEasternDst } from "@/lib/calendar/time";
import { PastMark, SourceLine, Table } from "./parts";

/** Yearly tables of a BLS release (CPI / PPI / 고용보고서) with the KST time per date. */
export function BlsSchedule({ kind, releases, name, refUnix }: { kind: "cpi" | "ppi" | "jobs"; releases: BlsRelease[]; name: string; refUnix: number }) {
  const events = new Map(eventsOfKind(kind).map((e) => [e.localDate, e]));
  const years = [...new Set(releases.map((r) => Number(r.date.slice(0, 4))))].sort();
  return (
    <>
      {years.map((y) => {
        const list = releases.filter((r) => r.date.startsWith(`${y}-`));
        const sourceKeys = [...new Set(list.map((r) => r.source))] as SourceKey[];
        return (
          <Section key={y} id={`${kind}-${y}`} title={`${y}년 ${name} 발표 일정`}>
            <div className="card">
              <Table caption={`${y}년 ${name} 발표일과 한국시간`} head={["대상 월", "발표일(미 동부)", "발표 시각(한국시간)"]}>
                {list.map((r) => {
                  const e = events.get(r.date);
                  const past = e ? e.unix < refUnix : false;
                  return (
                    <tr key={r.date} className={past ? "text-muted" : ""}>
                      <td>
                        {Number(r.ref.slice(0, 4))}년 {Number(r.ref.slice(5, 7))}월분
                      </td>
                      <td>{fmtDateKeyKo(r.date)} 오전 8:30</td>
                      <td className="num font-semibold text-ink">
                        {e ? `${fmtDateKeyKo(e.kstDate)} ${e.kstTime}` : "-"}
                        <span className="ml-1 text-xs font-normal text-muted">{isUsEasternDst(r.date, "08:30") ? "서머타임" : "표준시"}</span>
                        <PastMark past={past} />
                      </td>
                    </tr>
                  );
                })}
              </Table>
              <SourceLine sources={sourceKeys.map((k) => SOURCES[k])} note={sourceKeys.some((k) => k.endsWith("Archive")) ? "지난 발표일은 BLS 발표 자료 목록 기준" : undefined} />
            </div>
          </Section>
        );
      })}
    </>
  );
}
