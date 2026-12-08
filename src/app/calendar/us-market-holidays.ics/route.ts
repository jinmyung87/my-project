import { icsResponse } from "@/lib/calendar/ics";

/** /calendar/us-market-holidays.ics — iCalendar file built from static schedule data (prerendered). */
export function GET() {
  return icsResponse("us-market");
}
