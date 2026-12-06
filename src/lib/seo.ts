/**
 * Metadata + JSON-LD builders. Every page should use `pageMetadata()` so titles, canonicals and
 * Open Graph tags stay consistent for Naver/Google/KakaoTalk previews.
 */
import type { Metadata } from "next";
import { SITE } from "./site";

export interface PageMetaInput {
  /** page title WITHOUT the brand suffix; put the primary keyword first */
  title: string;
  description: string;
  /** path starting with '/', e.g. '/gold' */
  path: string;
  keywords?: string[];
  /** set for article-like pages (briefing) */
  type?: "website" | "article";
  /** unix seconds — article published/modified time */
  modifiedAt?: number;
  noindex?: boolean;
}

export function absoluteUrl(path: string): string {
  return `${SITE.url}${path.startsWith("/") ? path : `/${path}`}`;
}

export function pageMetadata(p: PageMetaInput): Metadata {
  const url = absoluteUrl(p.path);
  const fullTitle = `${p.title} | ${SITE.name}`;
  return {
    title: fullTitle,
    description: p.description,
    keywords: p.keywords,
    alternates: { canonical: url },
    openGraph: {
      type: p.type ?? "website",
      url,
      title: fullTitle,
      description: p.description,
      siteName: SITE.name,
      locale: SITE.locale,
      ...(p.type === "article" && p.modifiedAt ? { modifiedTime: new Date(p.modifiedAt * 1000).toISOString() } : {}),
    },
    twitter: { card: "summary_large_image", title: fullTitle, description: p.description },
    robots: p.noindex ? { index: false, follow: true } : { index: true, follow: true },
  };
}

/* ───────────────────────────── JSON-LD ───────────────────────────── */

export type JsonLd = Record<string, unknown>;

export interface Faq {
  q: string;
  a: string;
}

export function faqJsonLd(faqs: Faq[]): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((f) => ({
      "@type": "Question",
      name: f.q,
      acceptedAnswer: { "@type": "Answer", text: f.a },
    })),
  };
}

export function breadcrumbJsonLd(items: Array<{ name: string; path: string }>): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [{ name: "홈", path: "/" }, ...items].map((it, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: it.name,
      item: absoluteUrl(it.path),
    })),
  };
}

export function organizationJsonLd(): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: SITE.name,
    alternateName: SITE.englishName,
    url: SITE.url,
    logo: absoluteUrl("/icon.svg"),
  };
}

export function websiteJsonLd(): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: SITE.name,
    alternateName: SITE.englishName,
    url: SITE.url,
    inLanguage: "ko-KR",
    description: SITE.description,
  };
}

export function articleJsonLd(a: { headline: string; description: string; path: string; publishedAt: number; modifiedAt?: number }): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: a.headline,
    description: a.description,
    mainEntityOfPage: absoluteUrl(a.path),
    datePublished: new Date(a.publishedAt * 1000).toISOString(),
    dateModified: new Date((a.modifiedAt ?? a.publishedAt) * 1000).toISOString(),
    inLanguage: "ko-KR",
    author: { "@type": "Organization", name: SITE.name, url: SITE.url },
    publisher: { "@type": "Organization", name: SITE.name, logo: { "@type": "ImageObject", url: absoluteUrl("/icon.svg") } },
  };
}
