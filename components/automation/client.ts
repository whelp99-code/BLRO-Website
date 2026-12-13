import { automationErrorBodySchema, automationSnapshotSchema, type AutomationAction, type AutomationSnapshot } from "@/lib/automation/contracts.ts"
import type { AutomationSession } from "./connection.ts"
import { redactSecret } from "./connection.ts"
import { AutomationClientError } from "./errors.ts"

export type AutomationExchange = {
  readonly method: "GET" | "POST"
  readonly url: string
  readonly headers: Readonly<Record<string, string>>
  readonly body?: string
}

export type AutomationTransport = {
  readonly exchange: (request: AutomationExchange) => Promise<{ readonly status: number; readonly body: string }>
}

export type ActionResult = { readonly ok: true } | { readonly ok: false; readonly message: string }

export const STATE_BODY_LIMIT = 1_048_576

export function fetchTransport(): AutomationTransport {
  return {
    async exchange(request) {
      const init = {
        method: request.method,
        headers: { ...request.headers },
        credentials: "omit" as const,
        cache: "no-store" as const,
      }
      const response = await fetch(request.url, request.body === undefined ? init : { ...init, body: request.body })
      return { status: response.status, body: await boundedText(response, STATE_BODY_LIMIT) }
    },
  }
}

export async function readAutomationState(session: AutomationSession, transport: AutomationTransport): Promise<AutomationSnapshot> {
  return parseSnapshot(await exchangeJson(session, transport, "/api/automation/state"))
}

export async function submitAutomationAction(session: AutomationSession, transport: AutomationTransport, action: AutomationAction): Promise<AutomationSnapshot> {
  return parseSnapshot(await exchangeJson(session, transport, "/api/automation/actions", action))
}

export async function readAutomationDocument(session: AutomationSession, transport: AutomationTransport, path: string): Promise<string> {
  const response = await callTransport(session, transport, { method: "GET", url: session.origin + path, headers: authHeaders(session) })
  if (response.status < 200 || response.status >= 300) throw errorFromResponse(session, response.status, response.body)
  return response.body
}

async function exchangeJson(session: AutomationSession, transport: AutomationTransport, path: string, action?: AutomationAction): Promise<unknown> {
  const request: AutomationExchange = action === undefined
    ? { method: "GET", url: session.origin + path, headers: authHeaders(session) }
    : { method: "POST", url: session.origin + path, headers: { ...authHeaders(session), "content-type": "application/json" }, body: JSON.stringify(action) }
  const response = await callTransport(session, transport, request)
  if (response.status < 200 || response.status >= 300) throw errorFromResponse(session, response.status, response.body)
  try {
    const value: unknown = JSON.parse(response.body)
    return value
  } catch {
    throw new AutomationClientError("unreadable", "응답을 읽지 못했습니다.")
  }
}

async function callTransport(session: AutomationSession, transport: AutomationTransport, request: AutomationExchange): Promise<{ readonly status: number; readonly body: string }> {
  try {
    const response = await transport.exchange(request)
    return { status: response.status, body: boundBody(response.body) }
  } catch (error) {
    if (error instanceof AutomationClientError) throw error
    throw new AutomationClientError("unavailable", redactSecret("연결하지 못했습니다.", session.token))
  }
}

export function boundBody(body: string): string {
  if (body.length > STATE_BODY_LIMIT) throw new AutomationClientError("body-limit", "응답이 허용 크기를 넘었습니다.")
  return body
}

async function boundedText(response: Response, limit: number): Promise<string> {
  const text = await response.text()
  if (text.length > limit) throw new AutomationClientError("body-limit", "응답이 허용 크기를 넘었습니다.")
  return text
}

function authHeaders(session: AutomationSession): Readonly<Record<string, string>> {
  return { accept: "application/json", authorization: `Bearer ${session.token}` }
}

function parseSnapshot(value: unknown): AutomationSnapshot {
  const parsed = automationSnapshotSchema.safeParse(value)
  if (!parsed.success) throw new AutomationClientError("snapshot", "응답 형식이 계약과 다릅니다.")
  return parsed.data
}

function errorFromResponse(session: AutomationSession, status: number, body: string): AutomationClientError {
  try {
    const envelope = readEnvelope(body)
    if (envelope) return new AutomationClientError(envelope.code, redactSecret(envelope.message, session.token))
  } catch {
    return new AutomationClientError("unreadable", "오류 응답을 읽지 못했습니다.")
  }
  return new AutomationClientError("http-status", `요청이 거절되었습니다 (${status}).`)
}

function readEnvelope(body: string): { readonly code: string; readonly message: string } | null {
  let value: unknown
  try {
    value = JSON.parse(body)
  } catch {
    return null
  }
  if (typeof value !== "object" || value === null) return null
  const direct = automationErrorBodySchema.safeParse(value)
  if (direct.success && !("error" in value)) return direct.data
  if (!("error" in value)) return null
  const parsed = automationErrorBodySchema.safeParse(value.error)
  return parsed.success ? parsed.data : null
}
