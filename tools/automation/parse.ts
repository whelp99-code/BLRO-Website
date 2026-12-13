import { createHash } from "node:crypto"

import type { SourceItem } from "../../lib/automation/contracts.ts"

export type ParsedPage = {
  readonly kind: SourceItem["kind"]
  readonly title: string | null
  readonly observedAt: string | null
  readonly description: string | null
  readonly excerpt: string | null
  readonly links: readonly string[]
  readonly contentHash: string
}

const DATE = /^(\d{4}-\d{2}-\d{2})/u

export function parseDocument(url: string, body: string, contentType: string): ParsedPage {
  if (contentType.includes("xml") || body.includes("<urlset") || body.includes("<sitemapindex")) {
    const links = sitemapLinks(body, url).filter(articleUrl)
    const title = titleOf(body)
    return {
      kind: "index",
      title,
      observedAt: null,
      description: null,
      excerpt: null,
      links,
      contentHash: evidenceHash(title, null, null, [...links].sort().join("\n")),
    }
  }
  const title = titleOf(body)
  const observedAt = observedDate(body)
  const description = metaDescription(body)
  return {
    kind: "article",
    title,
    observedAt,
    description,
    excerpt: excerptOf(body),
    links: htmlLinks(body, url).filter(articleUrl),
    contentHash: evidenceHash(title, description, observedAt, evidenceText(body)),
  }
}

function evidenceHash(title: string | null, description: string | null, observedAt: string | null, text: string): string {
  return createHash("sha256").update([title ?? "", description ?? "", observedAt ?? "", text].join("\n")).digest("hex")
}

function evidenceText(body: string): string {
  const quiet = body
    .replace(/<script[\s\S]*?<\/script>/giu, " ")
    .replace(/<style[\s\S]*?<\/style>/giu, " ")
    .replace(/<nav[\s\S]*?<\/nav>/giu, " ")
    .replace(/<header[\s\S]*?<\/header>/giu, " ")
    .replace(/<footer[\s\S]*?<\/footer>/giu, " ")
  const main = /<(?:article|main)[^>]*>([\s\S]*?)<\/(?:article|main)>/iu.exec(quiet)
  return strip(main?.[1] ?? quiet).slice(0, 4_000)
}

export function articleUrl(value: string): boolean {
  let url: URL
  try {
    url = new URL(value)
  } catch (error) {
    if (error instanceof TypeError) {
      return false
    }
    throw error
  }
  if (url.searchParams.has("wr_id")) {
    return true
  }
  const path = url.pathname
  if (/\/a\/y\d{4}\//u.test(path) || /\/\d+\.html$/iu.test(path) || /\/blog\/[^/]+\/[^/]+/u.test(path)) {
    return true
  }
  return /\/(?:news|press-release)\/[^/]+/u.test(path) && !path.endsWith("/news/") && !path.endsWith("/about/news/")
}

function titleOf(body: string): string | null {
  const match = /<title[^>]*>([^<]{1,300})<\/title>/iu.exec(body)
  const raw = match?.[1]
  if (raw === undefined) {
    return null
  }
  const title = decode(raw).replace(/\s+/gu, " ").trim()
  return title.length > 0 ? title.slice(0, 300) : null
}

function metaDescription(body: string): string | null {
  const match = /name=["']description["'][^>]*content=["']([^"']{1,400})["']/iu.exec(body)
    ?? /content=["']([^"']{1,400})["'][^>]*name=["']description["']/iu.exec(body)
  const raw = match?.[1]
  return raw === undefined ? null : clip(decode(raw), 240)
}

function excerptOf(body: string): string | null {
  const withoutScripts = body.replace(/<script[\s\S]*?<\/script>/giu, " ")
  for (const match of withoutScripts.matchAll(/<p[^>]*>([\s\S]{1,800}?)<\/p>/giu)) {
    const text = clip(strip(match[1] ?? ""), 180)
    if (text !== null && text.length >= 24) {
      return text
    }
  }
  return null
}

function observedDate(body: string): string | null {
  const patterns = [
    /property=["']article:published_time["'][^>]*content=["']([^"']+)["']/iu,
    /content=["']([^"']+)["'][^>]*property=["']article:published_time["']/iu,
    /"datePublished"\s*:\s*"([^"]+)"/u,
  ]
  for (const pattern of patterns) {
    const raw = pattern.exec(body)?.[1]
    const day = raw === undefined ? undefined : DATE.exec(raw)?.[1]
    if (day !== undefined && validDay(day)) {
      return day
    }
  }
  return null
}

function sitemapLinks(body: string, pageUrl: string): readonly string[] {
  return [...body.matchAll(/<loc>([^<]+)<\/loc>/giu)].flatMap((match) => {
    const raw = match[1]
    return raw === undefined ? [] : compact(absolutize(decode(raw).trim(), pageUrl))
  })
}

function htmlLinks(body: string, pageUrl: string): readonly string[] {
  return [...body.matchAll(/href=["']([^"']+)["']/giu)].flatMap((match) => {
    const raw = match[1]
    return raw === undefined ? [] : compact(absolutize(decode(raw).trim(), pageUrl))
  })
}

function compact(value: string | null): readonly string[] {
  return value === null ? [] : [value]
}

function absolutize(value: string, pageUrl: string): string | null {
  if (value.startsWith("javascript:") || value.startsWith("data:")) {
    return null
  }
  try {
    const url = new URL(value, pageUrl)
    if (url.protocol !== "https:" || url.username !== "" || url.password !== "") {
      return null
    }
    url.hash = ""
    return url.toString()
  } catch (error) {
    if (error instanceof TypeError) {
      return null
    }
    throw error
  }
}

function strip(value: string): string {
  return decode(value.replace(/<[^>]+>/gu, " ")).replace(/\s+/gu, " ").trim()
}

function clip(value: string, max: number): string | null {
  const text = value.replace(/\s+/gu, " ").trim()
  if (text.length === 0) {
    return null
  }
  return text.slice(0, max)
}

function decode(value: string): string {
  return value
    .replace(/&#x([0-9a-f]+);/giu, (_match, hex: string) => character(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/gu, (_match, digits: string) => character(Number.parseInt(digits, 10)))
    .replaceAll("&amp;", "&")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", "\"")
    .replaceAll("&#39;", "'")
}

function character(code: number): string {
  return code > 0 && code < 0x110000 ? String.fromCodePoint(code) : ""
}

function validDay(value: string): boolean {
  const parsed = new Date(`${value}T00:00:00.000Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}

export function sitemapDates(body: string): ReadonlyMap<string, string> {
  const dates = new Map<string, string>()
  const pattern = /<url>\s*<loc>([^<]+)<\/loc>\s*<lastmod>([^<]+)<\/lastmod>/giu
  for (const match of body.matchAll(pattern)) {
    const loc = match[1]
    const lastmod = match[2]
    if (loc === undefined || lastmod === undefined) {
      continue
    }
    const day = DATE.exec(lastmod.trim())?.[1]
    if (day !== undefined && validDay(day)) {
      dates.set(decode(loc).trim(), day)
    }
  }
  return dates
}
