import { icsResponse } from "@/lib/calendar/ics";

/** /calendar/bok.ics — iCalendar file built from static schedule data (prerendered). */
export function GET() {
  return icsResponse("bok");
}
