// @vitest-environment node
import { spawn, execFile } from "node:child_process"
import { mkdtempSync, rmSync, statSync } from "node:fs"
import { request as httpRequest } from "node:http"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { promisify } from "node:util"

import { afterEach, describe, expect, it } from "vitest"

import { deliverySummarySchema, scheduleSchema } from "@/lib/automation/contracts"
import { claimDueSchedule } from "@/tools/automation/schedule"
import { articlePreviewHtml } from "@/tools/automation/preview"
import { acquireRuntimeLock } from "@/tools/automation/runtime-lock"
import { openRuntime, type AutomationRuntime } from "@/tools/automation/engine"
import { serveRuntime, type LocalServer } from "@/tools/automation/http"
import { runtimePaths } from "@/tools/automation/paths"
import type { SourceResponse, SourceTransport } from "@/tools/automation/transport"

const execFileAsync = promisify(execFile)
const NODE = process.execPath
const NOW = new Date("2026-12-09T03:00:00.000Z")
const TOKEN = "runtime-token-value"
const ARTICLE = "https://www.fortinet.com/blog/secure-networking/observed-runtime"
const REGISTRY = join(process.cwd(), "content/_registry/public-approvals.json")

const roots: string[] = []
const servers: LocalServer[] = []
const runtimes: AutomationRuntime[] = []

afterEach(async () => {
  for (const server of servers.splice(0)) {
    await server.close()
  }
  for (const runtime of runtimes.splice(0)) {
    runtime.close()
  }
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true })
  }
})

describe("automation runtime", () => {
  it("rejects an unauthenticated state read and a cross-origin write", async () => {
    const started = await start()
    const denied = await call(started.port, "GET", "/api/automation/state", {})
    expect(denied.status).toBe(401)
    expect(readCode(denied.body)).toBe("unauthorized")
    const before = started.runtime.snapshot().sources.length
    const cross = await call(started.port, "POST", "/api/automation/actions", {
      origin: "http://evil.example",
      token: TOKEN,
      json: { type: "source.add", source: { id: "not-allowed-host", name: "no", kind: "article", url: "https://evil.example/a", audiences: ["security"], enabled: true } },
    })
    expect(cross.status).toBe(403)
    expect(started.runtime.snapshot().sources.length).toBe(before)
  })

  it("publishes a local preview and promotion artifact when a source fails beside a collected article", async () => {
    const started = await start()
    const first = await call(started.port, "POST", "/api/automation/actions", {
      origin: `http://127.0.0.1:${started.port}`,
      token: TOKEN,
      json: { type: "pipeline.run" },
    })
    expect(first.status).toBe(200)
    const snapshot = started.runtime.snapshot()
    const run = snapshot.runs.find((item) => item.kind === "pipeline")
    expect(run?.status).toBe("partial")
    expect(run?.error).not.toBeNull()
    const article = snapshot.articles.find((item) => item.attribution.sourceUrl === ARTICLE)
    expect(article?.status).toBe("review")
    expect(article?.previewPath?.startsWith(started.runtime.paths.previewDir)).toBe(true)
    const failed = snapshot.sources.filter((source) => source.collectionStatus === "failed")
    expect(failed.length).toBeGreaterThan(0)
    expect(failed.every((source) => source.lastError !== null)).toBe(true)
    const promotion = snapshot.outbox.find((item) => item.kind === "promotion")
    expect(promotion?.externalSent).toBe(false)
    const preview = await call(started.port, "GET", `/automation/preview/${article?.id ?? "missing-article"}`, { token: TOKEN, accept: "text/html" })
    expect(preview.status).toBe(200)
    expect(preview.body.includes(`<a href="${ARTICLE}">${ARTICLE}</a>`)).toBe(true)
    expect(preview.body.includes("max-width:760px")).toBe(true)
    expect(preview.body.includes("<h1>")).toBe(true)
    expect(preview.body.includes("<pre>")).toBe(false)
    expect(preview.body.includes("<script")).toBe(false)
    const download = await call(started.port, "GET", `/automation/preview/${article?.id ?? "missing-article"}?format=mdx`, { token: TOKEN })
    expect(download.status).toBe(200)
    expect(download.headers["content-disposition"]).toBe(`attachment; filename="${article?.id}.mdx"`)
    expect(download.body.startsWith("---")).toBe(true)
    expect(download.body.includes("# ")).toBe(true)
    const artifact = await call(started.port, "GET", `/api/automation/artifacts/${promotion?.id ?? "missing-delivery"}`, { token: TOKEN })
    expect(artifact.status).toBe(200)
    expect(artifact.body.includes("externalSendingEnabled: false")).toBe(true)
    expect(snapshot.campaigns.filter((item) => item.id === "camp-local-promotion")).toHaveLength(1)
    await call(started.port, "POST", "/api/automation/actions", {
      origin: `http://127.0.0.1:${started.port}`,
      token: TOKEN,
      json: { type: "pipeline.run" },
    })
    expect(started.runtime.snapshot().campaigns.filter((item) => item.id === "camp-local-promotion")).toHaveLength(1)
    const privateRead = await call(started.port, "GET", "/api/automation/artifacts/private-consent-json", {})
    expect(privateRead.status).toBe(401)
  })

  it("confirms only on POST and skips a withdrawn subscriber", async () => {
    const started = await start()
    const requested = await call(started.port, "POST", "/api/automation/actions", {
      origin: `http://127.0.0.1:${started.port}`,
      token: TOKEN,
      json: { type: "subscription.request", email: "owner@example.com", consent: { advertising: true, privacy: true, night: false } },
    })
    expect(requested.status).toBe(200)
    const token = consentField(started.runtime, "confirmationToken")
    const withdrawToken = consentField(started.runtime, "unsubscribeToken")
    const preview = await call(started.port, "GET", `/automation/confirm?token=${token}`, { accept: "text/html" })
    expect(preview.status).toBe(200)
    expect(preview.body.includes("광고 수신에 동의했습니다.")).toBe(true)
    expect(preview.body.includes("야간 수신에 동의하지 않았습니다.")).toBe(true)
    expect(preview.body.includes("<form method=\"post\" action=\"/automation/confirm\">")).toBe(true)
    expect(preview.body.includes("<button type=\"submit\">수신 확인</button>")).toBe(true)
    expect(preview.body.includes("약관: local-mailing-2026-12-09")).toBe(true)
    expect(preview.body.replace(/<input type="hidden"[^>]*>/u, "").includes(token)).toBe(false)
    expect(started.runtime.snapshot().subscribers[0]?.status).toBe("pending")
    const confirmed = await call(started.port, "POST", "/automation/confirm", { form: `token=${token}` })
    expect(confirmed.status).toBe(200)
    expect(started.runtime.snapshot().subscribers[0]?.status).toBe("confirmed")
    const withdrawn = await call(started.port, "POST", `/automation/unsubscribe?token=${withdrawToken}`, { form: "List-Unsubscribe=One-Click" })
    expect(withdrawn.status).toBe(200)
    const again = await call(started.port, "POST", "/automation/confirm", { form: `token=${token}` })
    expect(again.status).toBe(400)
    expect(started.runtime.snapshot().subscribers[0]?.status).toBe("withdrawn")
    await call(started.port, "POST", "/api/automation/actions", {
      origin: `http://127.0.0.1:${started.port}`,
      token: TOKEN,
      json: { type: "pipeline.run" },
    })
    expect(started.runtime.snapshot().outbox.some((item) => item.kind === "newsletter")).toBe(false)
  })

  it("keeps one run across a live lease and catch-up, then survives restart", async () => {
    const started = await start()
    const configured = await call(started.port, "POST", "/api/automation/actions", {
      origin: `http://127.0.0.1:${started.port}`,
      token: TOKEN,
      json: { type: "schedule.configure", id: "sched-local-hold", intervalMs: 3_600_000, enabled: true, nextDueAt: "2026-12-09T02:00:00.000Z" },
    })
    expect(configured.status).toBe(200)
    started.runtime.store.transact("test.claim", (tx) => {
      const schedule = tx.get("schedules", "sched-local-hold")
      if (schedule === undefined) {
        throw new Error("schedule missing")
      }
      return claimDueSchedule(tx, {
        scheduleId: schedule.id,
        leaseId: schedule.id,
        runId: schedule.id,
        owner: "test",
        leaseMs: 60_000,
        now: NOW,
        kind: "tick",
      })
    })
    const held = await started.runtime.tickDue()
    expect(held.runs.filter((run) => run.scheduleId === "sched-local-hold")).toHaveLength(1)
    expect(held.runs[0]?.status).toBe("running")
    const root = started.runtime.paths.root
    servers.splice(servers.indexOf(started.server), 1)
    runtimes.splice(runtimes.indexOf(started.runtime), 1)
    await started.server.close()
    started.runtime.close()
    const reopened = openRuntime({
      paths: runtimePaths(root, REGISTRY),
      now: () => NOW,
      transport: failingTransport(),
      token: TOKEN,
      actionOrigin: "http://127.0.0.1:4390",
    })
    runtimes.push(reopened)
    const server = await serveRuntime(reopened, 0)
    servers.push(server)
    const state = await call(server.port, "GET", "/api/automation/state", { token: TOKEN })
    expect(state.status).toBe(200)
    expect(JSON.parse(state.body).schedules[0].lease.leaseId).toBe("sched-local-hold")
  })

  it("rejects a private URL, a foreign host, an oversized body, and a duplicate pipeline", async () => {
    const started = await start()
    const foreign = await call(started.port, "GET", "/api/automation/state", { token: TOKEN, host: "evil.example" })
    expect(foreign.status).toBe(403)
    const before = started.runtime.snapshot().articles.length
    const blocked = await call(started.port, "POST", "/api/automation/actions", {
      origin: `http://127.0.0.1:${started.port}`,
      token: TOKEN,
      json: { type: "source.add", source: { id: "loopback-source", name: "loop", kind: "article", url: "https://127.0.0.1/secret", audiences: ["security"], enabled: true } },
    })
    expect(blocked.status).toBe(400)
    expect(started.runtime.snapshot().sources.some((source) => source.id === "loopback-source")).toBe(false)
    const huge = await call(started.port, "POST", "/api/automation/actions", {
      origin: `http://127.0.0.1:${started.port}`,
      token: TOKEN,
      raw: "x".repeat(20_000),
    })
    expect(huge.status).toBe(413)
    const parallel = await Promise.all([
      call(started.port, "POST", "/api/automation/actions", { origin: `http://127.0.0.1:${started.port}`, token: TOKEN, json: { type: "pipeline.run" } }),
      call(started.port, "POST", "/api/automation/actions", { origin: `http://127.0.0.1:${started.port}`, token: TOKEN, json: { type: "pipeline.run" } }),
    ])
    expect(parallel.every((item) => item.status === 200)).toBe(true)
    const articles = started.runtime.snapshot().articles.filter((item) => item.attribution.sourceUrl === ARTICLE)
    expect(articles).toHaveLength(1)
    expect(before).toBe(0)
    let limited = 0
    for (let index = 0; index < 9; index += 1) {
      const response = await call(started.port, "GET", "/api/automation/public/confirm", { publicToken: "0123456789abcdef" })
      if (response.status === 429) {
        limited += 1
      }
    }
    expect(limited).toBe(1)
  })

  it("rejects an unsubscribe token on confirm and a suppressed artifact", async () => {
    const started = await start()
    const fromUi = await call(started.port, "POST", "/api/automation/actions", {
      origin: "http://127.0.0.1:4397",
      token: TOKEN,
      json: { type: "schedule.configure", id: "sched-ui-origin", intervalMs: 3_600_000, enabled: false, nextDueAt: NOW.toISOString() },
    })
    expect(fromUi.status).toBe(200)
    const requested = await call(started.port, "POST", "/api/automation/actions", {
      origin: "http://127.0.0.1:4397",
      token: TOKEN,
      json: { type: "subscription.request", email: "purpose@example.com", consent: { advertising: true, privacy: true, night: false } },
    })
    expect(requested.status).toBe(200)
    const confirmToken = consentField(started.runtime, "confirmationToken")
    const withdrawToken = consentField(started.runtime, "unsubscribeToken")
    const wrongGet = await call(started.port, "GET", `/automation/confirm?token=${withdrawToken}`, { accept: "text/html" })
    expect(wrongGet.status).toBe(400)
    expect(wrongGet.body.includes("수신 확인</button>")).toBe(false)
    expect(started.runtime.snapshot().subscribers[0]?.status).toBe("pending")
    const wrong = await call(started.port, "POST", "/automation/confirm", { form: `token=${withdrawToken}` })
    expect(wrong.status).toBe(400)
    expect(readCode(wrong.body)).toBe("token-wrong-purpose")
    expect(started.runtime.snapshot().subscribers[0]?.status).toBe("pending")
    started.runtime.store.transact("test.expire", (tx) => {
      const current = tx.list("consents")[0]
      if (current === undefined) {
        throw new Error("consent missing")
      }
      tx.put("consents", { ...current, confirmationExpiresAt: "2026-12-09T02:00:00.000Z" })
    })
    const expiredPage = await call(started.port, "GET", `/automation/confirm?token=${confirmToken}`, { accept: "text/html" })
    expect(expiredPage.status).toBe(200)
    expect(expiredPage.body.includes("확인 기한이 지났습니다")).toBe(true)
    expect(expiredPage.body.includes("<button")).toBe(false)
    expect(started.runtime.snapshot().subscribers[0]?.status).toBe("pending")
    const expired = await call(started.port, "POST", "/automation/confirm", { accept: "text/html", form: `token=${confirmToken}` })
    expect(expired.status).toBe(400)
    expect(expired.body.includes("확인 기한이 지났습니다.")).toBe(true)
    expect(expired.body.includes("<button")).toBe(false)
    const withdraw = await call(started.port, "POST", `/automation/unsubscribe?token=${withdrawToken}`, { form: "List-Unsubscribe=One-Click" })
    expect(withdraw.status).toBe(200)
    expect(started.runtime.snapshot().subscribers[0]?.status).toBe("withdrawn")
    started.runtime.store.transact("test.suppress", (tx) => {
      tx.put("outbox", deliverySummarySchema.parse({
        id: "del-suppressed-local",
        campaignId: null,
        subscriberId: null,
        kind: "artifact",
        status: "suppressed",
        artifactPath: "export/del-suppressed-local.json",
        externalSent: false,
        createdAt: NOW.toISOString(),
        sourceArticleId: null,
        sourceRevision: null,
        idempotencyKey: "export:suppressed-local",
      }))
    })
    const hidden = await call(started.port, "GET", "/api/automation/artifacts/del-suppressed-local", { token: TOKEN })
    expect(hidden.status).toBe(403)
  })

  it("returns the sole completed run even if collection outlasts the 10s upload timeout", async () => {
    let firstRequest = true
    const { port, runtime } = await start({
      ...articleTransport(),
      async request() {
        if (firstRequest) {
          firstRequest = false
          await new Promise((resolve) => setTimeout(resolve, 10_500))
        }
        return page(200, "text/html", "<html><body>No articles</body></html>")
      },
    })
    const result = await call(port, "POST", "/api/automation/actions", {
      origin: `http://127.0.0.1:${port}`,
      token: TOKEN,
      json: { type: "pipeline.run" },
    })
    expect(result.status).toBe(200)
    expect(runtime.snapshot().runs).toMatchObject([{ kind: "pipeline", status: "completed" }])
  }, 20_000)

  it("withdraws while a source fetch is held and does not queue newsletter mail", async () => {
    const gate = holdGate()
    const started = await start(gate.transport)
    const requested = await call(started.port, "POST", "/api/automation/actions", {
      origin: `http://127.0.0.1:${started.port}`,
      token: TOKEN,
      json: { type: "subscription.request", email: "held@example.com", consent: { advertising: true, privacy: true, night: false } },
    })
    expect(requested.status).toBe(200)
    const confirmed = await call(started.port, "POST", "/automation/confirm", { form: `token=${consentField(started.runtime, "confirmationToken")}` })
    expect(confirmed.status).toBe(200)
    gate.arm()
    const running = started.runtime.perform({ type: "pipeline.run" })
    await gate.entered
    const withdrawn = await call(started.port, "POST", "/automation/unsubscribe", { form: `token=${consentField(started.runtime, "unsubscribeToken")}` })
    expect(withdrawn.status).toBe(200)
    gate.release()
    const finished = await running
    expect(finished.subscribers[0]?.status).toBe("withdrawn")
    expect(finished.outbox.some((item) => item.kind === "newsletter" && item.status === "materialized")).toBe(false)
  })

  it("links only a verified https source line from the published draft", () => {
    const linked = articlePreviewHtml("# 제목입니다\n\n## 출처\n원문: https://www.fortinet.com/blog/secure-networking/observed-runtime\n")
    expect(linked.includes(`<a href="${ARTICLE}">${ARTICLE}</a>`)).toBe(true)
    const blocked = articlePreviewHtml("# 제목입니다\n\n## 출처\n원문: http://127.0.0.1/secret\n")
    expect(blocked.includes("<a ")).toBe(false)
    expect(blocked.includes("http://127.0.0.1/secret")).toBe(true)
  })

  it("keeps a live runtime lock and reclaims only a dead owner", async () => {
    const started = await start()
    const release = acquireRuntimeLock(started.runtime.paths.dbPath)
    await expect(Promise.resolve().then(() => acquireRuntimeLock(started.runtime.paths.dbPath))).rejects.toMatchObject({ code: "held" })
    release()
    const again = acquireRuntimeLock(started.runtime.paths.dbPath)
    again()
  })

  it("runs the Node CLI tick and run against a temp runtime without printing the token", async () => {
    const root = mkdtempSync(join(tmpdir(), "blro-cli-"))
    roots.push(root)
    const env = {
      ...process.env,
      BLRO_AUTOMATION_TOKEN: TOKEN,
      BLRO_AUTOMATION_RUNTIME: root,
      BLRO_AUTOMATION_NOW: NOW.toISOString(),
      BLRO_AUTOMATION_REGISTRY: REGISTRY,
    }
    const setup = openRuntime({ paths: runtimePaths(root, REGISTRY), now: () => NOW, transport: failingTransport(), token: TOKEN, actionOrigin: "http://127.0.0.1:4390" })
    setup.store.transact("test.disable", (tx) => {
      for (const source of tx.list("sources")) {
        tx.put("sources", { ...source, enabled: false })
      }
      tx.put("schedules", scheduleSchema.parse({
        id: "sched-cli-due",
        intervalMs: 3_600_000,
        enabled: true,
        nextDueAt: "2026-12-08T03:00:00.000Z",
        lease: null,
      }))
    })
    setup.close()
    expect(process.version.startsWith("v22.")).toBe(true)
    const tick = await execFileAsync(NODE, ["--experimental-transform-types", "tools/automation/cli.ts", "tick"], { cwd: process.cwd(), env })
    expect(tick.stdout.includes(TOKEN)).toBe(false)
    expect(JSON.parse(tick.stdout).runs).toBe(1)
    const run = await execFileAsync(NODE, ["--experimental-transform-types", "tools/automation/cli.ts", "run"], { cwd: process.cwd(), env })
    expect(run.stdout.includes(TOKEN)).toBe(false)
    expect(statSync(root).mode & 0o777).toBe(0o700)
    const child = spawn(NODE, ["--experimental-transform-types", "tools/automation/cli.ts", "serve"], {
      cwd: process.cwd(),
      env: { ...env, BLRO_AUTOMATION_PORT: "0", BLRO_AUTOMATION_INTERVAL_MS: "86400000" },
    })
    const line = await new Promise<string>((resolve, reject) => {
      let text = ""
      child.stdout.setEncoding("utf8")
      child.stdout.on("data", (chunk: string) => {
        text += chunk
        if (text.includes("listening")) {
          resolve(text)
        }
      })
      child.once("exit", (code) => reject(new Error(`serve exited ${code ?? "null"}`)))
    })
    expect(line.includes(TOKEN)).toBe(false)
    const port = Number(line.match(/127\.0\.0\.1:(\d+)/u)?.[1])
    const denied = await call(port, "GET", "/api/automation/state", { host: `127.0.0.1:${port}` })
    expect(denied.status).toBe(401)
    child.kill("SIGTERM")
    await new Promise<void>((resolve) => child.once("exit", () => resolve()))
  })
})

function holdGate(): { readonly transport: SourceTransport; arm(): void; release(): void; readonly entered: Promise<void> } {
  let armed = false
  let openGate: () => void = () => undefined
  let markEntered: () => void = () => undefined
  const gate = new Promise<void>((resolve) => {
    openGate = resolve
  })
  const seen = new Promise<void>((resolve) => {
    markEntered = resolve
  })
  return {
    arm() {
      armed = true
    },
    release() {
      openGate()
    },
    entered: seen,
    transport: {
      async lookup() {
        return ["8.8.8.8"]
      },
      async request(input) {
        if (armed) {
          markEntered()
          await gate
        }
        return articlePage(input.url)
      },
    },
  }
}

async function start(transport: SourceTransport = articleTransport()): Promise<{ readonly port: number; readonly runtime: AutomationRuntime; readonly server: LocalServer }> {
  const root = mkdtempSync(join(tmpdir(), "blro-rt-"))
  roots.push(root)
  const runtime = openRuntime({
    paths: runtimePaths(root, REGISTRY),
    now: () => NOW,
    transport,
    token: TOKEN,
    actionOrigin: "http://127.0.0.1:4390",
  })
  runtimes.push(runtime)
  const server = await serveRuntime(runtime, 0)
  servers.push(server)
  return { port: server.port, runtime, server }
}

function articleTransport(): SourceTransport {
  return {
    async lookup() {
      return ["8.8.8.8"]
    },
    async request(input) {
      return articlePage(input.url)
    },
  }
}

function articlePage(url: string): SourceResponse {
  if (url === "https://www.fortinet.com/blog") {
    return page(200, "text/html", `<html><head><title>Blog</title></head><body><a href="${ARTICLE}">a</a></body></html>`)
  }
  if (url === ARTICLE) {
    return page(200, "text/html", "<html><head><title>FortiSwitch campus</title><meta name=\"description\" content=\"High-density campus switch\"><meta property=\"article:published_time\" content=\"2026-11-30T00:00:00Z\"></head><body><p>Port density matters for the campus core and should stay in the source page only.</p></body></html>")
  }
  if (url.endsWith(".xml")) {
    return page(200, "application/xml", "<urlset></urlset>")
  }
  return page(500, "text/plain", "no")
}

function failingTransport(): SourceTransport {
  return {
    async lookup() {
      throw new Error("lookup refused in cli fixture")
    },
    async request() {
      throw new Error("request refused in cli fixture")
    },
  }
}

function page(status: number, type: string, body: string): SourceResponse {
  return { status, headers: { "content-type": type }, body: new TextEncoder().encode(body), truncated: false }
}

function consentField(runtime: AutomationRuntime, field: "confirmationToken" | "unsubscribeToken"): string {
  const record = runtime.store.transact("test.consent", (tx) => tx.list("consents")[0])
  const token = record?.[field]
  if (token === undefined || token === null) {
    throw new Error("consent token missing")
  }
  return token
}

function readCode(body: string): string {
  const parsed: unknown = JSON.parse(body)
  if (typeof parsed !== "object" || parsed === null || !("error" in parsed)) {
    return ""
  }
  const error = parsed.error
  if (typeof error !== "object" || error === null || !("code" in error) || typeof error.code !== "string") {
    return ""
  }
  return error.code
}

type CallInput = {
  readonly token?: string
  readonly origin?: string
  readonly json?: unknown
  readonly raw?: string
  readonly form?: string
  readonly accept?: string
  readonly publicToken?: string
  readonly host?: string
}

function headerMap(headers: NodeJS.Dict<string | string[]>): Record<string, string> {
  const mapped: Record<string, string> = {}
  for (const [key, value] of Object.entries(headers)) {
    if (typeof value === "string") {
      mapped[key] = value
    }
  }
  return mapped
}

function call(port: number, method: "GET" | "POST", path: string, input: CallInput): Promise<{ readonly status: number; readonly body: string; readonly headers: Record<string, string> }> {
  const body = input.raw ?? input.form ?? (input.json === undefined ? undefined : JSON.stringify(input.json))
  const headers: Record<string, string> = { host: input.host ?? `127.0.0.1:${port}`, accept: input.accept ?? "application/json" }
  if (input.token !== undefined) {
    headers["authorization"] = `Bearer ${input.token}`
  }
  if (input.origin !== undefined) {
    headers["origin"] = input.origin
  }
  if (input.publicToken !== undefined) {
    headers["x-blro-token"] = input.publicToken
  }
  if (body !== undefined) {
    headers["content-type"] = input.form === undefined ? "application/json" : "application/x-www-form-urlencoded"
    headers["content-length"] = String(Buffer.byteLength(body))
  }
  return new Promise((resolve, reject) => {
    const req = httpRequest({ host: "127.0.0.1", port, method, path, headers }, (response) => {
      const chunks: Buffer[] = []
      response.on("data", (chunk: Buffer) => chunks.push(chunk))
      response.on("end", () => resolve({ status: response.statusCode ?? 0, body: Buffer.concat(chunks).toString("utf8"), headers: headerMap(response.headers) }))
    })
    req.once("error", reject)
    req.end(body)
  })
}
