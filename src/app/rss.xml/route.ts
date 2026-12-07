/**
 * RSS 2.0 feed: the current daily briefing and the daily chart-analysis digest (one item each per day).
 *
 * Cache Components: a GET handler is prerendered when it touches no request data and no uncached I/O.
 * Everything here comes from the `'use cache'` getters behind loadBriefing() and the timestamps come from
 * the data (never the clock), so the response is static and revalidates with the getters (~1 min).
 * Do not read `request`, headers() or Date.now() in this file.
 */
import { analysisDigest } from "@/lib/analysis/chart/page-content";
import { getAllChartAnalyses } from "@/lib/data/chart-analysis";
import { kstDateKey } from "@/lib/format";
import { SITE } from "@/lib/site";
import { briefingTitle, loadBriefing } from "../briefing/_lib/load";

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}

const rfc822 = (unixSec: number) => new Date(unixSec * 1000).toUTCString();

export async function GET() {
  const [{ briefing }, analyses] = await Promise.all([loadBriefing(), getAllChartAnalyses().catch(() => [])]);
  const digest = analysisDigest(analyses);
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

  const analysisItem = digest
    ? [
        "    <item>",
        `      <title>${esc(digest.title)}</title>`,
        `      <link>${esc(`${SITE.url}/analysis`)}</link>`,
        `      <guid isPermaLink="false">analysis-${esc(kstDateKey(digest.asOf))}</guid>`,
        `      <pubDate>${rfc822(digest.asOf)}</pubDate>`,
        `      <description>${esc([...digest.lines, "일봉 종가로 계산한 구조 진단이며 매매 권유가 아닙니다."].join("\n"))}</description>`,
        "    </item>",
      ]
    : [];
  const buildAt = Math.max(hasItem ? briefing.date : 0, digest?.asOf ?? 0);

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    "  <channel>",
    `    <title>${esc(`${SITE.name} 시장 브리핑·차트 분석`)}</title>`,
    `    <link>${esc(SITE.url)}</link>`,
    `    <description>${esc(`${SITE.tagline}. ${SITE.description}`)}</description>`,
    "    <language>ko-KR</language>",
    `    <atom:link href="${esc(`${SITE.url}/rss.xml`)}" rel="self" type="application/rss+xml" />`,
    ...(buildAt > 0 ? [`    <lastBuildDate>${rfc822(buildAt)}</lastBuildDate>`] : []),
    "    <ttl>60</ttl>",
    ...item,
    ...analysisItem,
    "  </channel>",
    "</rss>",
    "",
  ].join("\n");

  return new Response(xml, { headers: { "Content-Type": "application/rss+xml; charset=utf-8" } });
}
