import { createHash, randomBytes } from "node:crypto"

import type { Article, AutomationId, Source } from "../../lib/automation/contracts.ts"
import { idSchema } from "../../lib/automation/schema-primitives.ts"

export const SITE_ORIGIN = "https://blro.co.kr"
export const SENDER_NAME = "주식회사 베를로"
export const SENDER_MAIL = "jm.park@blro.co.kr"
export const TOKEN_TTL_MS = 48 * 60 * 60 * 1000
export const FILE_MODE = 0o600
export const DIR_MODE = 0o700

const AUDIENCE_ROUTES = {
  security: "/solutions/network-security",
  infrastructure: "/solutions/hci",
  engineer: "/engineer",
  customer: "/customer",
  partner: "/partner",
} as const

type Audience = keyof typeof AUDIENCE_ROUTES

const AUDIENCE_FACT: Record<Audience, string> = {
  security: "공개 사이트에 네트워크·보안 솔루션 경로가 있다.",
  infrastructure: "공개 사이트에 HCI 솔루션 경로가 있다.",
  engineer: "공개 사이트에 기술 엔지니어 경로가 있다.",
  customer: "공개 사이트에 기업 고객 경로가 있다.",
  partner: "공개 사이트에 국내 파트너 경로가 있다.",
}

export type AudienceLink = {
  readonly audience: Audience
  readonly fact: string
  readonly href: string
}

export function digest(value: string): string {
  return createHash("sha256").update(value).digest("hex")
}

export function newToken(): string {
  return randomBytes(32).toString("hex")
}

export function newId(prefix: "camp" | "del" | "exp"): AutomationId {
  return idSchema.parse(`${prefix}-${randomBytes(8).toString("hex")}`)
}

export function subscriberId(contactHash: string): AutomationId {
  return idSchema.parse(`sub-${contactHash.slice(0, 16)}`)
}

export function deliveryId(key: string): AutomationId {
  return idSchema.parse(`del-${digest(key).slice(0, 16)}`)
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase()
}

export function seoulParts(now: Date): { readonly hour: number; readonly minute: number; readonly second: number } {
  const shifted = new Date(now.getTime() + 9 * 60 * 60 * 1000)
  return { hour: shifted.getUTCHours(), minute: shifted.getUTCMinutes(), second: shifted.getUTCSeconds() }
}

export function isNightSeoul(now: Date): boolean {
  const parts = seoulParts(now)
  const minutes = parts.hour * 60 + parts.minute
  return minutes >= 21 * 60 || minutes < 8 * 60
}

export function audienceLinks(source: Source | undefined, campaignId: string, medium: "promotion" | "email"): readonly AudienceLink[] {
  const selected = source === undefined ? (Object.keys(AUDIENCE_ROUTES) as Audience[]) : source.audiences.filter(isAudience)
  return selected.map((audience) => {
    const url = new URL(AUDIENCE_ROUTES[audience], SITE_ORIGIN)
    url.searchParams.set("utm_source", "blro-local")
    url.searchParams.set("utm_medium", medium)
    url.searchParams.set("utm_campaign", campaignId)
    url.searchParams.set("utm_content", audience)
    return { audience, fact: AUDIENCE_FACT[audience], href: url.toString() }
  })
}

export function articleFacts(article: Article): readonly string[] {
  return [
    `로컬 검토 글 제목: ${article.title}`,
    `로컬 요약: ${article.summary}`,
    `출처 URL: ${article.attribution.sourceUrl}`,
    `관측일: ${article.attribution.observedAt ?? "확인되지 않음"}`,
    ...article.limits.map((limit) => `한계: ${limit}`),
    "이 문안은 원문을 번역했다고 말하지 않는다.",
    "외부 발송은 꺼져 있다.",
  ]
}

function isAudience(value: string): value is Audience {
  return value in AUDIENCE_ROUTES
}
