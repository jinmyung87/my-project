import { icsResponse } from "@/lib/calendar/ics";

/** /calendar/krx-holidays.ics — iCalendar file built from static schedule data (prerendered). */
export function GET() {
  return icsResponse("krx");
}
