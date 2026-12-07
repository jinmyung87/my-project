import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { JsonLd } from "@/components/seo/JsonLd";
import { Analytics } from "@/components/layout/Analytics";
import { AdScripts } from "@/components/monetization/AdScripts";
import { PremiumProvider } from "@/components/premium/PremiumProvider";
import { LiveProvider } from "@/components/live/LiveProvider";
import { LiveTickerBar } from "@/components/live/LiveTicker";
import { organizationJsonLd, websiteJsonLd } from "@/lib/seo";
import { ANALYTICS, SITE } from "@/lib/site";

export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  title: {
    default: `${SITE.name} — 금시세·환율·비트코인·주식 시세와 방향 분석`,
    template: `%s`,
  },
  description: SITE.description,
  applicationName: SITE.name,
  verification: {
    google: ANALYTICS.googleSiteVerification || undefined,
    other: ANALYTICS.naverSiteVerification ? { "naver-site-verification": ANALYTICS.naverSiteVerification } : undefined,
  },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: "#0f1b33",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className="h-full antialiased">
      <body className="flex min-h-full flex-col">
        <PremiumProvider>
          <LiveProvider>
            <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-white focus:p-2">
              본문 바로가기
            </a>
            <Header />
            <LiveTickerBar />
            <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-4 py-5 sm:py-8">
              {children}
            </main>
            <Footer />
            <AdScripts />
          </LiveProvider>
        </PremiumProvider>
        <JsonLd data={[organizationJsonLd(), websiteJsonLd()]} />
        <Analytics />
      </body>
    </html>
  );
}
