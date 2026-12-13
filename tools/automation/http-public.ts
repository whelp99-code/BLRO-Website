import type { IncomingMessage, ServerResponse } from "node:http"
import { z } from "zod"

import { LOCAL_MAILING_POLICY_TEXT } from "../../lib/automation/contracts.ts"
import { AutomationError } from "./errors.ts"
import type { AutomationRuntime } from "./engine.ts"
import type { TokenPreview } from "./outreach-types.ts"

const PUBLIC_BODY_LIMIT = 2_048
const PUBLIC_WINDOW_MS = 60_000
const PUBLIC_MAX = 8
const tokenSchema = z.string().min(16).max(200)

export type HitWindow = {
  readonly hits: number[]
}

export type PublicKind = "confirm" | "unsubscribe"

export function publicKindOf(pathname: string): PublicKind | null {
  if (pathname === "/automation/confirm" || pathname === "/api/automation/public/confirm") {
    return "confirm"
  }
  if (pathname === "/automation/unsubscribe" || pathname === "/api/automation/public/unsubscribe") {
    return "unsubscribe"
  }
  return null
}

export async function writePublic(
  runtime: AutomationRuntime,
  hits: Map<string, HitWindow>,
  request: IncomingMessage,
  response: ServerResponse,
  kind: PublicKind,
  url: URL,
  writeJson: (response: ServerResponse, status: number, body: unknown) => void,
): Promise<void> {
  if (!allowPublic(hits, kind, runtime.now().getTime())) {
    throw new AutomationError("rate-limited", "public token route is rate limited")
  }
  const token = await presentedToken(request, url, kind)
  if (request.method === "GET") {
    const preview = runtime.previewToken(kind, token)
    if (preview.purpose !== kind) {
      throw new AutomationError("token-wrong-purpose", "이 링크로는 그 작업을 할 수 없습니다.")
    }
    if (wantsJson(request)) {
      writeJson(response, 200, preview)
      return
    }
    writeHtml(response, 200, publicForm(kind, token, preview))
    return
  }
  if (request.method === "POST") {
    const changed = await runtime.confirmToken(kind, token)
    if (wantsJson(request)) {
      writeJson(response, 200, changed)
      return
    }
    writeHtml(response, 200, donePage(kind, changed.status))
    return
  }
  throw new AutomationError("method-not-allowed", "method is not allowed")
}

export function headerValue(request: IncomingMessage, name: string): string | undefined {
  const value = request.headers[name]
  return typeof value === "string" ? value : undefined
}

export async function readLimited(request: IncomingMessage, limit: number): Promise<string> {
  const declared = Number(headerValue(request, "content-length") ?? "0")
  if (Number.isFinite(declared) && declared > limit) {
    throw new AutomationError("body-limit", "request body exceeds the limit")
  }
  const chunks: Buffer[] = []
  let total = 0
  for await (const chunk of request) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    total += buf.length
    if (total > limit) {
      throw new AutomationError("body-limit", "request body exceeds the limit")
    }
    chunks.push(buf)
  }
  return Buffer.concat(chunks).toString("utf8")
}

async function presentedToken(request: IncomingMessage, url: URL, kind: PublicKind): Promise<string> {
  const fromQuery = oneQueryToken(url)
  if (request.method === "GET") {
    return fromQuery ?? headerToken(request)
  }
  const bodyToken = await bodyTokenOf(request, kind)
  return bodyToken ?? fromQuery ?? headerToken(request)
}

function oneQueryToken(url: URL): string | undefined {
  const values = url.searchParams.getAll("token")
  if (values.length === 0) {
    return undefined
  }
  if (values.length !== 1) {
    throw new AutomationError("token-invalid", "public token was not accepted")
  }
  return parseToken(values[0] ?? "")
}

function headerToken(request: IncomingMessage): string {
  return parseToken(headerValue(request, "x-blro-token") ?? "")
}

async function bodyTokenOf(request: IncomingMessage, kind: PublicKind): Promise<string | undefined> {
  const type = headerValue(request, "content-type") ?? ""
  if (type.includes("application/json")) {
    const parsed: unknown = parseJson(await readLimited(request, PUBLIC_BODY_LIMIT))
    if (typeof parsed !== "object" || parsed === null || !("token" in parsed)) {
      return undefined
    }
    return parseToken(typeof parsed.token === "string" ? parsed.token : "")
  }
  if (!type.includes("application/x-www-form-urlencoded") && type.length > 0) {
    return undefined
  }
  const params = new URLSearchParams(await readLimited(request, PUBLIC_BODY_LIMIT))
  if (kind === "unsubscribe" && params.get("List-Unsubscribe") === "One-Click") {
    return undefined
  }
  const token = params.get("token")
  return token === null ? undefined : parseToken(token)
}

function parseToken(value: string): string {
  const parsed = tokenSchema.safeParse(value)
  if (!parsed.success) {
    throw new AutomationError("token-invalid", "public token was not accepted")
  }
  return parsed.data
}

function wantsJson(request: IncomingMessage): boolean {
  const accept = headerValue(request, "accept") ?? ""
  return accept.includes("application/json") && !accept.includes("text/html")
}

function publicForm(kind: PublicKind, token: string, preview: TokenPreview): string {
  const action = kind === "confirm" ? "수신 확인" : "수신 거부"
  const path = kind === "confirm" ? "/automation/confirm" : "/automation/unsubscribe"
  const grants = grantLines(preview)
  if (kind === "confirm" && preview.expired) {
    return page([
      "<h1>확인 기한이 지났습니다</h1>",
      `<p>상태: ${escapeHtml(statusLabel(preview.status))}. 이 조회는 수신을 확인하지 않습니다.</p>`,
      grants,
      "<p>이 링크로는 수신을 확인할 수 없습니다. 수신 거부는 메일에 있는 거부 링크를 사용하세요. 다시 확인이 필요하면 운영자에게 새 요청을 맡기세요.</p>",
    ].join(""))
  }
  return page([
    `<h1>${action}</h1>`,
    `<p>상태: ${escapeHtml(statusLabel(preview.status))}. 이 조회는 상태를 바꾸지 않습니다.</p>`,
    grants,
    `<form method="post" action="${path}">`,
    `<input type="hidden" name="token" value="${escapeHtml(token)}">`,
    `<button type="submit">${action}</button>`,
    "</form>",
  ].join(""))
}

function grantLines(preview: TokenPreview): string {
  return [
    choiceLine("광고 수신", preview.advertising),
    choiceLine("야간 수신", preview.night),
    `<p>약관: ${escapeHtml(preview.policyVersion)}</p>`,
    `<p>${escapeHtml(LOCAL_MAILING_POLICY_TEXT)}</p>`,
  ].join("")
}

function choiceLine(label: string, value: boolean): string {
  return `<p>${label}${value ? "에 동의했습니다." : "에 동의하지 않았습니다."}</p>`
}

function donePage(kind: PublicKind, status: string): string {
  const title = kind === "confirm" ? "수신 확인 완료" : "수신 거부 완료"
  const detail = kind === "confirm" ? "수신 확인을 반영했습니다." : "수신 거부를 반영했습니다."
  return page(`<h1>${title}</h1><p>${detail} 상태: ${escapeHtml(statusLabel(status))}. 외부 발송은 하지 않습니다.</p>`)
}

function statusLabel(status: string): string {
  if (status === "pending") return "확인 대기"
  if (status === "confirmed") return "확인됨"
  if (status === "withdrawn") return "철회됨"
  return "알 수 없음"
}

function writeHtml(response: ServerResponse, status: number, body: string): void {
  response.writeHead(status, {
    "content-type": "text/html; charset=utf-8",
    "cache-control": "no-store",
    "referrer-policy": "no-referrer",
  })
  response.end(body)
}

function page(body: string): string {
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>BLRO 수신 선택</title><style>body{margin:0;background:#fffcf7;color:#102033;font:400 1rem/1.75 system-ui,sans-serif;padding:1.25rem;word-break:keep-all}main{max-width:40rem}h1{font-size:1.5rem;line-height:1.3;overflow-wrap:normal}button{min-height:44px;min-width:44px;border:1px solid #d7d0c4;border-radius:0.5rem;background:#fff;color:#102033;font:400 1rem/1.4 system-ui,sans-serif;padding:0.5rem 0.75rem}</style></head><body><main>${body}</main></body></html>`
}

function escapeHtml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll("\"", "&quot;")
}

function allowPublic(hits: Map<string, HitWindow>, kind: string, now: number): boolean {
  const current = hits.get(kind) ?? { hits: [] }
  const fresh = current.hits.filter((at) => at > now - PUBLIC_WINDOW_MS)
  if (fresh.length >= PUBLIC_MAX) {
    hits.set(kind, { hits: fresh })
    return false
  }
  hits.set(kind, { hits: [...fresh, now] })
  return true
}

function parseJson(text: string): unknown {
  const value: unknown = JSON.parse(text)
  return value
}
