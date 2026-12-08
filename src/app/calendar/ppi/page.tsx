import type { Metadata } from "next";
import { KIND_COPY } from "@/lib/calendar/content";
import { PPI_RELEASES } from "@/lib/calendar/events";
import { getCalendarReference } from "@/lib/calendar/server";
import { pageMetadata } from "@/lib/seo";
import { BlsSchedule } from "../_components/BlsSchedule";
import { KindPage } from "../_components/KindPage";

const copy = KIND_COPY.ppi;

export const metadata: Metadata = pageMetadata({ title: copy.title, description: copy.description, path: "/calendar/ppi", keywords: copy.keywords });

export default async function PpiCalendarPage() {
  const ref = await getCalendarReference();
  return (
    <KindPage kind="ppi" refUnix={ref} reactionName="미국 PPI">
      <BlsSchedule kind="ppi" releases={PPI_RELEASES} name="미국 PPI" refUnix={ref} />
    </KindPage>
  );
}
