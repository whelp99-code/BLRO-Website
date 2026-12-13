import { join } from "node:path"

import { loadOperatorToken } from "./auth.ts"
import { openRuntime, productionTransport } from "./engine.ts"
import { serveRuntime } from "./http.ts"
import { runtimePaths } from "./paths.ts"
import { startScheduler } from "./scheduler.ts"

const DEFAULT_PORT = 4390
const DEFAULT_INTERVAL_MS = 60_000

type Command = "serve" | "run" | "tick"

const command = parseCommand(process.argv.slice(2))
const runtimeRoot = envText("BLRO_AUTOMATION_RUNTIME") ?? join(process.cwd(), ".automation-runtime")
const registryPath = envText("BLRO_AUTOMATION_REGISTRY") ?? join(process.cwd(), "content/_registry/public-approvals.json")
const fixedNow = envText("BLRO_AUTOMATION_NOW")
const clock = fixedNow === undefined ? () => new Date() : () => new Date(fixedNow)
const token = loadOperatorToken(envText("BLRO_AUTOMATION_TOKEN"), runtimePaths(runtimeRoot, registryPath).tokenPath)
const runtime = openRuntime({
  paths: runtimePaths(runtimeRoot, registryPath),
  now: clock,
  transport: productionTransport(),
  token,
  actionOrigin: `http://127.0.0.1:${readPort(envText("BLRO_AUTOMATION_PORT"))}`,
})

try {
  if (command === "serve") {
    const port = readPort(envText("BLRO_AUTOMATION_PORT"))
    const server = await serveRuntime(runtime, port)
    const scheduler = startScheduler(runtime, readInterval(envText("BLRO_AUTOMATION_INTERVAL_MS")))
    process.stdout.write(`automation listening http://127.0.0.1:${server.port}\n`)
    const stop = () => {
      scheduler.stop()
      void server.close().then(() => {
        runtime.close()
        process.exit(0)
      })
    }
    process.on("SIGINT", stop)
    process.on("SIGTERM", stop)
  } else if (command === "run") {
    const before = new Set(runtime.snapshot().runs.map((run) => run.id))
    const snapshot = await runtime.perform({ type: "pipeline.run" })
    const created = snapshot.runs.filter((run) => !before.has(run.id))
    const outcome = created[0]?.status ?? "failed"
    process.stdout.write(`${JSON.stringify({ outcome, runs: snapshot.runs.length, articles: snapshot.articles.length, outbox: snapshot.outbox.length })}\n`)
    runtime.close()
    if (outcome !== "completed") {
      process.exit(1)
    }
  } else {
    const before = new Map(runtime.snapshot().runs.map((run) => [run.id, `${run.status}:${run.finishedAt ?? ""}`]))
    const snapshot = await runtime.tickDue()
    const changed = snapshot.runs.filter((run) => before.get(run.id) !== `${run.status}:${run.finishedAt ?? ""}`)
    const outcome = changed.some((run) => run.status === "failed" || run.status === "partial") ? "failed" : "completed"
    process.stdout.write(`${JSON.stringify({ outcome, runs: snapshot.runs.length, schedules: snapshot.schedules.length })}\n`)
    runtime.close()
    if (changed.length > 0 && outcome !== "completed") {
      process.exit(1)
    }
  }
} catch (error) {
  // no-excuse-ok: catch
  runtime.close()
  const message = error instanceof Error ? error.message : "automation command failed"
  process.stderr.write(`${message.slice(0, 200)}\n`)
  process.exit(1)
}

function parseCommand(argv: readonly string[]): Command {
  const head = argv[0]
  if (head === "serve" || head === "run" || head === "tick") {
    return head
  }
  process.stderr.write("usage: automation serve|run|tick\n")
  process.exit(2)
}

function envText(name: string): string | undefined {
  const value = process.env[name]
  if (value === undefined || value.trim().length === 0) {
    return undefined
  }
  return value.trim()
}

function readPort(value: string | undefined): number {
  if (value === undefined) {
    return DEFAULT_PORT
  }
  const port = Number(value)
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error("BLRO_AUTOMATION_PORT is not a port")
  }
  return port
}

function readInterval(value: string | undefined): number {
  if (value === undefined) {
    return DEFAULT_INTERVAL_MS
  }
  const interval = Number(value)
  if (!Number.isInteger(interval) || interval < 1 || interval > 86_400_000) {
    throw new Error("BLRO_AUTOMATION_INTERVAL_MS is outside 1..86400000")
  }
  return interval
}
