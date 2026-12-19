import type { Metadata } from "next"
import type { ReactNode } from "react"
import { AnalyticsProvider } from "@/components/analytics/analytics-provider"
import { ConsentManager } from "@/components/analytics/consent-manager"
import { SiteFooterShell } from "@/components/layout/site-footer"
import { SiteHeader } from "@/components/layout/site-header"
import { MotionBoot } from "@/components/redesign/motion-boot"
import { canonicalMetadata, organizationStructuredData, siteDescription, siteTitle, siteUrl, websiteStructuredData } from "@/lib/site"
import "./pretendard.css"
import "./globals.css"
import "./home.css"
import "./insights.css"
import "./navigation.css"
import "./contact.css"
import "./strategic.css"
import "./redesign.css"

export const metadata: Metadata = {
  metadataBase: siteUrl,
  title: { default: siteTitle, template: "%s | BLRO" },
  description: siteDescription,
  ...canonicalMetadata("/"),
  verification: {
    other: {
      "naver-site-verification": "31a34b84b4e54d714d367bded4b7a007ffea207b",
    },
  },
  icons: {
    icon: [{ url: "/favicon.ico", type: "image/x-icon" }],
    shortcut: "/favicon.ico",
  },
}

const FONT_STYLESHEET = "/fonts/pretendard/pretendard.css?v=1"
// 첫 화면을 그린 다음 글꼴을 받는다. 그동안은 폭을 맞춘 대체 글꼴로 보인다.
const FONT_LOADER = `requestAnimationFrame(function(){setTimeout(function(){var l=document.createElement("link");l.rel="stylesheet";l.href="${FONT_STYLESHEET}";document.head.append(l)})})`

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="ko">
      <body>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify([organizationStructuredData, websiteStructuredData]).replaceAll("<", "\\u003c") }} />
        <script dangerouslySetInnerHTML={{ __html: FONT_LOADER }} />
        <noscript><link href={FONT_STYLESHEET} rel="stylesheet" /></noscript>
        <a className="blro-skip-link" href="#main-content">
          본문으로 건너뛰기
        </a>
        <SiteHeader />
        <ConsentManager />
        <AnalyticsProvider />
        <MotionBoot />
        <main id="main-content" tabIndex={-1}>
          {children}
        </main>
        <SiteFooterShell />
      </body>
    </html>
  )
}
