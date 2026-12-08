import type { Metadata } from "next";
import { KIND_COPY } from "@/lib/calendar/content";
import { JOBS_RELEASES } from "@/lib/calendar/events";
import { getCalendarReference } from "@/lib/calendar/server";
import { pageMetadata } from "@/lib/seo";
import { BlsSchedule } from "../_components/BlsSchedule";
import { KindPage } from "../_components/KindPage";

const copy = KIND_COPY.jobs;

export const metadata: Metadata = pageMetadata({ title: copy.title, description: copy.description, path: "/calendar/jobs", keywords: copy.keywords });

export default async function JobsCalendarPage() {
  const ref = await getCalendarReference();
  return (
    <KindPage kind="jobs" refUnix={ref} reactionName="미국 고용보고서">
      <BlsSchedule kind="jobs" releases={JOBS_RELEASES} name="미국 고용보고서" refUnix={ref} />
    </KindPage>
  );
}
