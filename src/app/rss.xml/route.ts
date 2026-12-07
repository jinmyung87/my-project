/**
 * RSS 2.0 feed with the current daily briefing as its single item.
 *
 * Cache Components: a GET handler is prerendered when it touches no request data and no uncached I/O.
 * Everything here comes from the `'use cache'` getters behind loadBriefing() and the timestamps come from
 * the data (never the clock), so the response is static and revalidates with the getters (~1 min).
 * Do not read `request`, headers() or Date.now() in this file.
 */
import { SITE } from "@/lib/site";
import { briefingTitle, loadBriefing } from "../briefing/_lib/load";

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}

const rfc822 = (unixSec: number) => new Date(unixSec * 1000).toUTCString();

export async function GET() {
  const { briefing } = await loadBriefing();
  const link = `${SITE.url}/briefing`;
  const hasItem = briefing.date > 0 && briefing.sections.length > 0;

  const item = hasItem
    ? [
        "    <item>",
        `      <title>${esc(`${briefingTitle(briefing)}: ${briefing.headline}`)}</title>`,
        `      <link>${esc(link)}</link>`,
        `      <guid isPermaLink="false">briefing-${esc(briefing.dateKey)}</guid>`,
        `      <pubDate>${rfc822(briefing.date)}</pubDate>`,
        `      <description>${esc(briefing.summary.join("\n"))}</description>`,
        "    </item>",
      ]
    : [];

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    "  <channel>",
    `    <title>${esc(`${SITE.name} 시장 브리핑`)}</title>`,
    `    <link>${esc(SITE.url)}</link>`,
    `    <description>${esc(`${SITE.tagline}. ${SITE.description}`)}</description>`,
    "    <language>ko-KR</language>",
    `    <atom:link href="${esc(`${SITE.url}/rss.xml`)}" rel="self" type="application/rss+xml" />`,
    ...(hasItem ? [`    <lastBuildDate>${rfc822(briefing.date)}</lastBuildDate>`] : []),
    "    <ttl>60</ttl>",
    ...item,
    "  </channel>",
    "</rss>",
    "",
  ].join("\n");

  return new Response(xml, { headers: { "Content-Type": "application/rss+xml; charset=utf-8" } });
}
