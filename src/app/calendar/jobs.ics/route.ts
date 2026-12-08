import { icsResponse } from "@/lib/calendar/ics";

/** /calendar/jobs.ics — iCalendar file built from static schedule data (prerendered). */
export function GET() {
  return icsResponse("jobs");
}
