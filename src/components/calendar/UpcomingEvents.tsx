import Link from "next/link";
import { type CalendarKind, toEventRow, upcomingEvents } from "@/lib/calendar";
import { getCalendarReference } from "@/lib/calendar/server";
import { EventList } from "./EventList";

/**
 * Small "다가오는 경제 일정" card for the home page and market pages (Server Component).
 * Shows the next `limit` events with KST date/time; a client child hides ended ones and adds a countdown.
 *
 * ```tsx
 * <UpcomingEvents limit={3} />
 * <UpcomingEvents limit={3} kinds={["fomc", "cpi"]} title="다가오는 미국 지표" />
 * ```
 */
export async function UpcomingEvents({
  limit = 3,
  kinds,
  title = "다가오는 경제 일정",
  className = "",
}: {
  limit?: number;
  kinds?: CalendarKind[];
  title?: string;
  className?: string;
}) {
  const ref = await getCalendarReference();
  // a few spare rows so the list stays full after the client drops events that ended since the reference time
  const rows = upcomingEvents(ref, { kinds, limit: limit + 6 }).map(toEventRow);
  return (
    <section className={`card ${className}`} aria-label={title}>
      <div className="mb-1 flex items-end justify-between gap-3">
        <h2 className="text-base font-bold text-ink">
          {title} <span className="text-xs font-normal text-muted">한국시간</span>
        </h2>
        <Link href="/calendar" className="link shrink-0 text-sm">
          전체 일정
        </Link>
      </div>
      <EventList rows={rows} limit={limit} compact />
    </section>
  );
}
