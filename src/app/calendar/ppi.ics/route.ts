import { icsResponse } from "@/lib/calendar/ics";

/** /calendar/ppi.ics — iCalendar file built from static schedule data (prerendered). */
export function GET() {
  return icsResponse("ppi");
}
