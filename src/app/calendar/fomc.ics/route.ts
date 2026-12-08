import { icsResponse } from "@/lib/calendar/ics";

/** /calendar/fomc.ics — iCalendar file built from static schedule data (prerendered). */
export function GET() {
  return icsResponse("fomc");
}
