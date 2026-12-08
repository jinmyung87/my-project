import type { Metadata } from "next";
import Link from "next/link";
import { EventList } from "@/components/calendar/EventList";
import { AdSlot } from "@/components/monetization/AdSlot";
import { SubscribeBox } from "@/components/retention/SubscribeBox";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { Disclaimer } from "@/components/ui/Disclaimer";
import { Faq } from "@/components/ui/Faq";
import { RelatedLinks } from "@/components/ui/RelatedLinks";
import { Section } from "@/components/ui/Section";
import { CALENDAR_KINDS, CALENDAR_LINKS, KIND_META, kstWhen, toEventRow, upcomingEvents } from "@/lib/calendar";
import { HUB_COPY, hubFaq } from "@/lib/calendar/content";
import { SOURCES } from "@/lib/calendar/events";
import { getCalendarReference } from "@/lib/calendar/server";
import { addDays, fmtDateKeyKo, kstToUnix, kstWall } from "@/lib/calendar/time";
import { pageMetadata } from "@/lib/seo";
import { IcsLink, SourceLine } from "./_components/parts";

export const metadata: Metadata = pageMetadata({ title: HUB_COPY.title, description: HUB_COPY.description, path: "/calendar", keywords: HUB_COPY.keywords });

/** Monday–Sunday (KST) week containing `ref`. */
function weekOf(ref: number) {
  const k = kstWall(ref);
  const monday = addDays(k.dateKey, -((k.weekday + 6) % 7));
  return { start: monday, end: addDays(monday, 6) };
}

export default async function CalendarHubPage() {
  const ref = await getCalendarReference();
  const upcoming = upcomingEvents(ref);
  const week = weekOf(ref);
  const weekEnd = kstToUnix(addDays(week.end, 1), "00:00");
  const thisWeek = upcoming.filter((e) => e.unix < weekEnd);
  const nextByKind = CALENDAR_KINDS.map((k) => ({ kind: k, next: upcoming.find((e) => e.kind === k && !e.title.includes("금리 결정 없음")) }));

  return (
    <div className="space-y-6 sm:space-y-8">
      <Breadcrumbs items={[{ name: "경제 캘린더", href: "/calendar" }]} />

      <header className="space-y-3">
        <p className="text-sm font-semibold text-brand-2">경제 캘린더</p>
        <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">{HUB_COPY.h1}</h1>
        <p className="text-[15px] leading-7 text-sub">
          FOMC 금리 결정, 미국 CPI·PPI·고용보고서, 한국은행 금통위, 미국·한국 증시 휴장일을 모두 한국시간으로 바꿔 모았습니다. 미국 일정은 날짜마다 서머타임을 반영해 계산하고, 남은
          시간은 지금 보고 있는 기기의 시각으로 셉니다.
        </p>
      </header>

      <Section id="this-week" title={`이번 주 일정 (${fmtDateKeyKo(week.start)} ~ ${fmtDateKeyKo(week.end)})`} subtitle="한국시간 기준 · 지난 일정은 자동으로 숨겨집니다">
        <div className="card">
          <EventList rows={thisWeek.map(toEventRow)} pageSize={20} emptyText="이번 주에 남은 주요 일정이 없습니다. 아래 전체 일정을 확인하세요." />
        </div>
      </Section>

      <AdSlot slot="top" />

      <Section id="next-by-type" title="종류별 다음 일정">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {nextByKind.map(({ kind, next }) => (
            <Link key={kind} href={KIND_META[kind].href} className="card block transition-colors hover:bg-bg">
              <span className="text-xs font-semibold text-brand-2">{KIND_META[kind].label}</span>
              <span className="mt-1 block font-semibold text-ink">{KIND_META[kind].linkLabel}</span>
              <span className="num mt-1 block text-sm text-sub">{next ? `다음: ${kstWhen(next)}` : "표에 남은 일정 없음"}</span>
              {next && <span className="mt-0.5 block text-xs text-muted">{next.title}</span>}
            </Link>
          ))}
        </div>
      </Section>

      <Section id="all" title="다가오는 전체 일정" subtitle="종류를 눌러 골라 볼 수 있습니다">
        <div className="card">
          <EventList rows={upcoming.map(toEventRow)} filters={CALENDAR_KINDS.map((k) => ({ kind: k, label: KIND_META[k].label }))} pageSize={25} />
          <SourceLine
            sources={[SOURCES.fomc, SOURCES.cpi, SOURCES.ppi, SOURCES.jobs, SOURCES.nyse, SOURCES.bok2027, SOURCES.krxRules, SOURCES.kasi2027]}
            note="2027년 한국 증시 휴장일은 거래소 공지 전 예정일"
          />
        </div>
      </Section>

      <Section id="ics" title="내 캘린더에 추가하기" subtitle="아이폰·안드로이드·구글 캘린더·아웃룩에서 .ics 파일을 가져올 수 있습니다">
        <div className="flex flex-wrap gap-2">
          {CALENDAR_KINDS.map((k) => (
            <div key={k} className="flex items-center gap-2">
              <span className="text-sm text-sub">{KIND_META[k].label}</span>
              <IcsLink kind={k} />
            </div>
          ))}
        </div>
      </Section>

      <AdSlot slot="middle" />

      <Faq items={hubFaq(ref)} />

      <SubscribeBox source="calendar" />

      <RelatedLinks current="/calendar" title="함께 보면 좋은 일정·시세" extra={CALENDAR_LINKS.filter((l) => l.href !== "/calendar")} />
      <Disclaimer extra="일정은 공식 출처에서 확인한 날짜이며, 발표 기관 사정으로 바뀔 수 있습니다. 시장 영향 설명은 일반적인 해석이며 투자 권유가 아닙니다." />
    </div>
  );
}
