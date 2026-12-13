import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http"
import { z } from "zod"

import { idSchema } from "../../lib/automation/schema-primitives.ts"
import { assertAuthorized, assertHost, assertWriteOrigin, trustedPageOrigins } from "./auth.ts"
import { AutomationError, errorBody } from "./errors.ts"
import { parseAction, type AutomationRuntime } from "./engine.ts"
import { headerValue, publicKindOf, readLimited, writePublic, type HitWindow } from "./http-public.ts"
import { articlePreviewHtml, contentTypeFor, readUnderRoot } from "./preview.ts"

const BODY_LIMIT = 16_384

export type LocalServer = {
  readonly port: number
  close(): Promise<void>
}

export async function serveRuntime(runtime: AutomationRuntime, port: number): Promise<LocalServer> {
  const hits = new Map<string, HitWindow>()
  const server = createServer((request, response) => {
    request.setTimeout(10_000, () => {
      request.destroy()
    })
    void handle(runtime, hits, server, request, response)
  })
  server.headersTimeout = 5_000
  server.requestTimeout = 10_000
  const bound = await listen(server, port)
  runtime.setActionOrigin(`http://127.0.0.1:${bound}`)
  return {
    port: bound,
    close() {
      return new Promise((resolve, reject) => {
        server.close((error) => {
          if (error) {
            reject(error)
            return
          }
          resolve()
        })
      })
    },
  }
}

async function handle(
  runtime: AutomationRuntime,
  hits: Map<string, HitWindow>,
  server: Server,
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> {
  const port = boundPort(server)
  try {
    assertHost(headerValue(request, "host"), port)
    applyCors(request, response, port)
    if (request.method === "OPTIONS") {
      response.writeHead(204)
      response.end()
      return
    }
    const url = new URL(request.url ?? "/", `http://127.0.0.1:${port}`)
    await route(runtime, hits, request, response, url, port)
  } catch (error) {
    writeError(request, response, error)
  }
}

async function route(
  runtime: AutomationRuntime,
  hits: Map<string, HitWindow>,
  request: IncomingMessage,
  response: ServerResponse,
  url: URL,
  port: number,
): Promise<void> {
  if (request.method === "GET" && url.pathname === "/api/automation/state") {
    assertAuthorized(runtime.token, headerValue(request, "authorization"))
    writeJson(response, 200, runtime.snapshot())
    return
  }
  if (request.method === "POST" && url.pathname === "/api/automation/actions") {
    assertAuthorized(runtime.token, headerValue(request, "authorization"))
    assertWriteOrigin(headerValue(request, "origin"), port)
    const action = parseAction(parseJson(await readLimited(request, BODY_LIMIT)))
    // The upload is complete. Collection has its own per-source deadlines;
    // a socket idle timeout here drops the reply while the write still runs.
    request.setTimeout(0)
    writeJson(response, 200, await runtime.perform(action))
    return
  }
  if (request.method === "GET" && url.pathname.startsWith("/automation/preview/")) {
    assertAuthorized(runtime.token, headerValue(request, "authorization"))
    writePreview(runtime, response, url)
    return
  }
  if (request.method === "GET" && url.pathname.startsWith("/api/automation/artifacts/")) {
    assertAuthorized(runtime.token, headerValue(request, "authorization"))
    writeArtifact(runtime, response, url.pathname.slice("/api/automation/artifacts/".length))
    return
  }
  const publicKind = publicKindOf(url.pathname)
  if (publicKind !== null) {
    await writePublic(runtime, hits, request, response, publicKind, url, writeJson)
    return
  }
  throw new AutomationError("not-found", "route was not found")
}

function writePreview(runtime: AutomationRuntime, response: ServerResponse, url: URL): void {
  const id = idSchema.parse(decodeURIComponent(url.pathname.slice("/automation/preview/".length)))
  const article = runtime.store.transact("preview.read", (tx) => tx.get("articles", id))
  if (article === undefined || article.previewPath === null) {
    throw new AutomationError("preview-missing", "local preview was not published")
  }
  const published = readUnderRoot(runtime.paths.previewDir, article.previewPath)
  const format = url.searchParams.get("format")
  if (format === "mdx") {
    response.writeHead(200, {
      "content-type": "text/markdown; charset=utf-8",
      "content-disposition": `attachment; filename="${id}.mdx"`,
      "cache-control": "no-store",
    })
    response.end(published)
    return
  }
  if (format !== null) {
    throw new AutomationError("preview-format", "preview format was not accepted")
  }
  response.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" })
  response.end(articlePreviewHtml(published))
}

function writeArtifact(runtime: AutomationRuntime, response: ServerResponse, rawId: string): void {
  const id = idSchema.parse(decodeURIComponent(rawId))
  const delivery = runtime.store.transact("artifact.read", (tx) => tx.get("outbox", id))
  if (delivery === undefined) {
    throw new AutomationError("delivery-missing", "delivery was not materialized")
  }
  if (delivery.status === "suppressed") {
    throw new AutomationError("delivery-suppressed", "suppressed delivery is not exported")
  }
  const body = readUnderRoot(runtime.paths.outboxDir, delivery.artifactPath)
  response.writeHead(200, {
    "content-type": contentTypeFor(delivery.artifactPath),
    "cache-control": "no-store",
  })
  response.end(body)
}

function applyCors(request: IncomingMessage, response: ServerResponse, port: number): void {
  const origin = headerValue(request, "origin")
  if (origin !== undefined && trustedPageOrigins(port).includes(origin)) {
    response.setHeader("access-control-allow-origin", origin)
    response.setHeader("vary", "Origin")
    response.setHeader("access-control-allow-headers", "authorization, content-type, x-blro-token")
    response.setHeader("access-control-allow-methods", "GET, POST, OPTIONS")
  }
}

function writeJson(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" })
  response.end(JSON.stringify(body))
}

function writeError(request: IncomingMessage, response: ServerResponse, error: unknown): void {
  const wrapped = error instanceof AutomationError ? error : jsonFailure(error)
  const status = statusFor(wrapped.code)
  if (response.headersSent) {
    response.end()
    return
  }
  if (wantsHtml(request)) {
    response.writeHead(status, {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "referrer-policy": "no-referrer",
    })
    response.end(errorPage(koreanError(wrapped.code)))
    return
  }
  writeJson(response, status, { error: errorBody(wrapped) })
}

function wantsHtml(request: IncomingMessage): boolean {
  const accept = headerValue(request, "accept") ?? ""
  return accept.includes("text/html")
}

function errorPage(message: string): string {
  const safe = message.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>요청을 처리하지 못했습니다</title></head><body style="margin:0;background:#fffcf7;color:#102033;font:400 1rem/1.75 system-ui,sans-serif;padding:1.25rem"><h1>요청을 처리하지 못했습니다</h1><p>${safe}</p></body></html>`
}

function koreanError(code: string): string {
  if (code === "token-expired") return "확인 기한이 지났습니다."
  if (code === "token-wrong-purpose") return "이 링크로는 그 작업을 할 수 없습니다."
  if (code === "token-invalid" || code === "token-unknown") return "발급된 링크가 아닙니다."
  if (code === "rate-limited") return "요청이 너무 많습니다. 잠시 후 다시 시도하세요."
  if (code === "body-limit") return "요청이 너무 큽니다."
  return "요청을 처리하지 못했습니다."
}

function jsonFailure(error: unknown): AutomationError {
  if (error instanceof SyntaxError) {
    return new AutomationError("invalid-json", "request body was not json")
  }
  if (error instanceof z.ZodError) {
    return new AutomationError("invalid-id", "identifier was not accepted")
  }
  return new AutomationError("internal", "request failed")
}

function statusFor(code: string): number {
  if (code === "unauthorized") return 401
  if (code === "forbidden" || code === "delivery-suppressed") return 403
  if (code === "not-found" || code === "preview-missing" || code === "delivery-missing") return 404
  if (code === "method-not-allowed") return 405
  if (code === "body-limit") return 413
  if (code === "rate-limited") return 429
  if (code === "internal") return 500
  return 400
}

function parseJson(text: string): unknown {
  const value: unknown = JSON.parse(text)
  return value
}

function boundPort(server: Server): number {
  const address = server.address()
  if (address === null || typeof address === "string") {
    throw new AutomationError("bind-failed", "listener has no local port")
  }
  return address.port
}

function listen(server: Server, port: number): Promise<number> {
  return new Promise((resolve, reject) => {
    server.once("error", reject)
    server.listen(port, "127.0.0.1", () => {
      const address = server.address()
      if (address === null || typeof address === "string" || address.address !== "127.0.0.1") {
        reject(new AutomationError("bind-failed", "listener did not bind the loopback address"))
        return
      }
      resolve(address.port)
    })
  })
}
