import type { ReactNode } from "react";
import { EventList } from "@/components/calendar/EventList";
import { AdSlot } from "@/components/monetization/AdSlot";
import { SubscribeBox } from "@/components/retention/SubscribeBox";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { Disclaimer } from "@/components/ui/Disclaimer";
import { Faq } from "@/components/ui/Faq";
import { RelatedLinks } from "@/components/ui/RelatedLinks";
import { Section } from "@/components/ui/Section";
import { CALENDAR_LINKS, KIND_META, type CalendarKind, toEventRow, upcomingEvents } from "@/lib/calendar";
import { KIND_COPY, kindFaq } from "@/lib/calendar/content";
import { getReactionTable } from "@/lib/calendar/server";
import { IcsLink, ReactionSection, WhySection } from "./parts";

/**
 * Shared layout for /calendar/<kind> pages: H1 + intro, next events with countdown, the schedule table(s)
 * passed as children, why-markets-watch cards, optional 발표일 시장 반응, FAQ, related links, disclaimer.
 */
export async function KindPage({
  kind,
  refUnix,
  reactionName,
  children,
  after,
}: {
  kind: CalendarKind;
  refUnix: number;
  /** show the reaction table, e.g. "FOMC" */
  reactionName?: string;
  /** schedule table(s) */
  children: ReactNode;
  /** extra sections after the why cards */
  after?: ReactNode;
}) {
  const meta = KIND_META[kind];
  const copy = KIND_COPY[kind];
  const upcoming = upcomingEvents(refUnix, { kinds: [kind], limit: 6 }).map(toEventRow);
  const reaction = reactionName ? await getReactionTable(kind, refUnix) : null;

  return (
    <div className="space-y-6 sm:space-y-8">
      <Breadcrumbs items={[{ name: "경제 캘린더", href: "/calendar" }, { name: meta.linkLabel, href: meta.href }]} />

      <header className="space-y-3">
        <p className="text-sm font-semibold text-brand-2">경제 캘린더 · 한국시간 기준</p>
        <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">{copy.h1}</h1>
        <div className="space-y-2 text-[15px] leading-7 text-sub">
          {copy.intro.map((p) => (
            <p key={p}>{p}</p>
          ))}
        </div>
        <IcsLink kind={kind} />
      </header>

      <Section id="next" title="다가오는 일정" subtitle="남은 시간은 접속한 기기의 현재 시각 기준으로 계산합니다">
        <div className="card">
          <EventList rows={upcoming} pageSize={6} emptyText="표에 남은 일정이 없습니다." />
        </div>
      </Section>

      <AdSlot slot="top" />

      {children}

      <WhySection items={copy.why} />

      {reaction && reactionName && <ReactionSection table={reaction} name={reactionName} />}

      {after}

      <AdSlot slot="middle" />

      <Faq items={kindFaq(kind, refUnix)} />

      <SubscribeBox source={`calendar-${kind}`} />

      <RelatedLinks
        current={meta.href}
        title="함께 보면 좋은 일정·시세"
        extra={CALENDAR_LINKS.filter((l) => l.href !== meta.href).map((l) => ({ href: l.href, label: l.label, desc: l.desc }))}
      />
      <Disclaimer extra="일정은 공식 출처에서 확인한 날짜이며, 발표 기관 사정으로 바뀔 수 있습니다. 시장 반응 설명은 일반적인 해석이며 투자 권유가 아닙니다." />
    </div>
  );
}
