import type { Metadata } from "next"
import { parsePublicEnvironment } from "@/lib/env"

type BreadcrumbStructuredDataItem = {
  readonly href: string
  readonly label: string
}

const environment = parsePublicEnvironment(process.env)

export const siteUrl = new URL(environment.NEXT_PUBLIC_SITE_URL)

export const siteName = "BLRO"

export const siteDescription =
  "베를로는 서버 가상화(HCI), VDI, 네트워크 보안을 구축하고 운영까지 지원합니다."

export const siteTitle = "BLRO | 서버 가상화·VDI·네트워크 보안 구축과 운영"

export const company = {
  name: "주식회사 베를로",
  representative: "박재민",
  registrationNumber: "420-87-02727",
  address: "경기도 하남시 미사강변중앙로7번안길 25, C동 314호",
  phone: "010-8896-1260",
  email: "jm.park@blro.co.kr",
  since: "2023년 8월",
  partnership: "Sangfor 플래티넘 파트너",
  replyWithin: "영업일 1일 이내",
} as const

const shareImage = { url: "/og.png", width: 1200, height: 630, alt: "베를로: 서버 가상화, VDI, 네트워크 보안 구축과 운영" } as const

export function absoluteUrl(pathname = "/"): string {
  return new URL(pathname, siteUrl).toString()
}

export function isIndexableSite(): boolean {
  return (
    siteUrl.protocol === "https:" &&
    siteUrl.hostname !== "localhost" &&
    !siteUrl.hostname.endsWith(".pages.dev") &&
    !siteUrl.hostname.endsWith(".example")
  )
}

export function canonicalMetadata(pathname: string): Pick<Metadata, "alternates" | "openGraph" | "twitter"> {
  return {
    alternates: { canonical: pathname },
    openGraph: { type: "website", locale: "ko_KR", siteName, url: pathname, images: [shareImage] },
    twitter: { card: "summary_large_image", images: [shareImage.url] },
  }
}

export const organizationStructuredData = {
  "@context": "https://schema.org",
  "@type": "Organization",
  name: siteName,
  url: absoluteUrl(),
  description: siteDescription,
  legalName: company.name,
  logo: absoluteUrl("/og.png"),
  foundingDate: "2023-08-16",
  founder: { "@type": "Person", name: company.representative },
  telephone: "+82-10-8896-1260",
  email: company.email,
  address: { "@type": "PostalAddress", addressCountry: "KR", addressRegion: "경기도", addressLocality: "하남시", streetAddress: "미사강변중앙로7번안길 25, C동 314호" },
}

export const websiteStructuredData = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: siteName,
  url: absoluteUrl(),
  inLanguage: "ko-KR",
}

export function breadcrumbStructuredData(items: readonly BreadcrumbStructuredDataItem[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.label,
      item: absoluteUrl(item.href),
    })),
  }
}
