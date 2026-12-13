import { chmodSync, mkdirSync, statSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import type { Article } from "../../lib/automation/contracts.ts"
import { AutomationError } from "./errors.ts"
import { DIR_MODE, FILE_MODE, SENDER_MAIL, SENDER_NAME, type AudienceLink, articleFacts } from "./outreach-facts.ts"

export type RenderedFile = {
  readonly relativePath: string
  readonly bytes: number
}

export function writeText(outboxDir: string, relativePath: string, body: string): RenderedFile {
  const path = join(outboxDir, relativePath)
  mkdirSync(join(path, ".."), { recursive: true, mode: DIR_MODE })
  chmodSync(join(path, ".."), DIR_MODE)
  try {
    writeFileSync(path, body, { flag: "wx", mode: FILE_MODE })
  } catch (error) {
    if (!isExists(error)) {
      throw new AutomationError("artifact-unreadable", "artifact could not be written")
    }
  }
  chmodSync(path, FILE_MODE)
  return { relativePath, bytes: statSync(path).size }
}

export function promotionMarkdown(article: Article, links: readonly AudienceLink[], when: string): string {
  return [
    `# ${article.title}`,
    "",
    `예약 시각: ${when}`,
    "transport: local-file",
    "externalSendingEnabled: false",
    "",
    ...articleFacts(article),
    "",
    "## 독자 경로",
    ...links.map((link) => `- ${link.audience}: ${link.fact} ${link.href}`),
    "",
  ].join("\n")
}

export function promotionHtml(article: Article, links: readonly AudienceLink[], when: string): string {
  const items = links
    .map((link) => `<li>${escapeHtml(link.audience)}: ${escapeHtml(link.fact)} <a href="${escapeHtml(link.href)}">${escapeHtml(link.href)}</a></li>`)
    .join("")
  const facts = articleFacts(article).map((fact) => `<p>${escapeHtml(fact)}</p>`).join("")
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${escapeHtml(article.title)}</title></head><body><h1>${escapeHtml(article.title)}</h1><p>예약 시각: ${escapeHtml(when)}</p><p>transport: local-file. externalSendingEnabled: false.</p>${facts}<ul>${items}</ul></body></html>\n`
}

export function confirmationEml(email: string, confirmUrl: string, unsubscribeUrl: string, when: Date): string {
  return eml({
    email,
    when,
    subject: "BLRO 수신 확인 요청",
    extra: [],
    body: [
      SENDER_NAME,
      `연락처: ${SENDER_MAIL}`,
      "이 메일은 광고가 아니다. 광고 수신은 별도 동의 후에만 준비한다.",
      "문의 접수 동의와 이 확인은 다른 기록이다.",
      `확인: ${confirmUrl}`,
      `수신거부: ${unsubscribeUrl}`,
      "GET은 미리보기만 한다. 상태 변경은 POST다.",
      "외부 발송은 꺼져 있다. transport: local-file.",
    ],
  })
}

export function newsletterEml(input: {
  readonly email: string
  readonly unsubscribeUrl: string
  readonly article: Article
  readonly links: readonly AudienceLink[]
  readonly when: Date
  readonly key: string
}): string {
  return eml({
    email: input.email,
    when: input.when,
    subject: `[광고] ${input.article.title}`,
    extra: [
      `List-Unsubscribe: <${input.unsubscribeUrl}>`,
      "List-Unsubscribe-Post: List-Unsubscribe=One-Click",
      `X-BLRO-Delivery-Key: ${input.key}`,
    ],
    body: [
      SENDER_NAME,
      `연락처: ${SENDER_MAIL}`,
      "영리 목적 광고. 별도 광고 수신 동의가 확인된 수신자에게만 로컬 파일을 만든다.",
      ...articleFacts(input.article),
      ...input.links.map((link) => `${link.audience}: ${link.fact} ${link.href}`),
      `수신거부: POST ${input.unsubscribeUrl}`,
      "GET은 미리보기만 한다.",
      "DKIM 서명은 하지 않았다.",
      "externalSendingEnabled: false",
      "transport: local-file",
    ],
  })
}

export function exportEnvelope(deliveryId: string, sourceArtifact: string): string {
  return `${JSON.stringify({
    deliveryId,
    sourceArtifact,
    transport: "unconfigured",
    externalSendingEnabled: false,
    provider: null,
  })}\n`
}

export function actionUrl(actionOrigin: string, purpose: "confirm" | "unsubscribe", token: string): string {
  return `${localOrigin(actionOrigin)}/automation/${purpose}?token=${encodeURIComponent(token)}`
}

function eml(input: {
  readonly email: string
  readonly when: Date
  readonly subject: string
  readonly extra: readonly string[]
  readonly body: readonly string[]
}): string {
  return [
    `From: ${encodeWords(SENDER_NAME)} <${SENDER_MAIL}>`,
    `To: ${input.email}`,
    `Subject: ${encodeWords(input.subject)}`,
    `Date: ${input.when.toUTCString()}`,
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=utf-8",
    "Content-Transfer-Encoding: 8bit",
    "X-BLRO-Transport: local-file",
    "X-BLRO-External-Sending: disabled",
    ...input.extra,
    "",
    ...input.body,
    "",
  ].join("\r\n")
}

function localOrigin(actionOrigin: string): string {
  let url: URL
  try {
    url = new URL(actionOrigin)
  } catch {
    throw new AutomationError("action-origin-invalid", "action origin is not a URL")
  }
  if ((url.protocol !== "http:" && url.protocol !== "https:") || url.username !== "" || url.password !== "") {
    throw new AutomationError("action-origin-invalid", "action origin must be a local http origin")
  }
  if (url.hostname === "blro.co.kr" || url.hostname === "www.blro.co.kr") {
    throw new AutomationError("action-origin-invalid", "action links must not use the public site")
  }
  return url.origin
}

function encodeWords(value: string): string {
  if (/^[\u0020-\u007e]*$/u.test(value)) {
    return value
  }
  const bytes = Buffer.from(value, "utf8")
  const words: string[] = []
  for (let offset = 0; offset < bytes.length; offset += 45) {
    words.push(`=?UTF-8?B?${bytes.subarray(offset, offset + 45).toString("base64")}?=`)
  }
  return words.join("\r\n ")
}

function escapeHtml(value: string): string {
  const map: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }
  return value.replace(/[&<>"']/gu, (char) => map[char] ?? char)
}

function isExists(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "EEXIST"
}
