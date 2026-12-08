import type { Metadata } from "next";
import { KIND_COPY } from "@/lib/calendar/content";
import { CPI_RELEASES } from "@/lib/calendar/events";
import { getCalendarReference } from "@/lib/calendar/server";
import { pageMetadata } from "@/lib/seo";
import { BlsSchedule } from "../_components/BlsSchedule";
import { KindPage } from "../_components/KindPage";

const copy = KIND_COPY.cpi;

export const metadata: Metadata = pageMetadata({ title: copy.title, description: copy.description, path: "/calendar/cpi", keywords: copy.keywords });

export default async function CpiCalendarPage() {
  const ref = await getCalendarReference();
  return (
    <KindPage kind="cpi" refUnix={ref} reactionName="미국 CPI">
      <BlsSchedule kind="cpi" releases={CPI_RELEASES} name="미국 CPI" refUnix={ref} />
    </KindPage>
  );
}
