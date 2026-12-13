import { automationActionSchema, type AutomationAction, type AutomationSnapshot } from "../../lib/automation/contracts.ts"
import { AutomationError, asAutomationError } from "./errors.ts"
import { applyDomainAction, seedOfficialSources, snapshotWithReviews, type DomainDeps } from "./pipeline.ts"
import { applyOutreachAction, previewOutreachToken } from "./outreach.ts"
import type { OutreachDeps, TokenPreview } from "./outreach-types.ts"
import { prepareRuntimeDirs, type RuntimePaths } from "./paths.ts"
import { nodeTransport, type SourceTransport } from "./transport.ts"
import { openAutomationStore, type AutomationStore } from "./store.ts"
import {
  claimDue,
  configureSchedule,
  executeLinkedRun,
  openManualRun,
} from "./engine-run.ts"
import { acquireRuntimeLock } from "./runtime-lock.ts"

export type RuntimeOptions = {
  readonly paths: RuntimePaths
  readonly now: () => Date
  readonly transport: SourceTransport
  readonly token: string
  readonly actionOrigin: string
}

export type AutomationRuntime = {
  readonly token: string
  readonly paths: RuntimePaths
  readonly store: AutomationStore
  now(): Date
  snapshot(): AutomationSnapshot
  perform(action: AutomationAction): Promise<AutomationSnapshot>
  tickDue(): Promise<AutomationSnapshot>
  previewToken(kind: "confirm" | "unsubscribe", token: string): TokenPreview
  confirmToken(kind: "confirm" | "unsubscribe", token: string): Promise<TokenPreview>
  setActionOrigin(value: string): void
  noteSchedulerError(error: unknown): void
  lastSchedulerError(): AutomationError | null
  close(): void
}

export function openRuntime(options: RuntimeOptions): AutomationRuntime {
  prepareRuntimeDirs(options.paths)
  const store = openAutomationStore({ path: options.paths.dbPath, now: options.now })
  seedOfficialSources(store)
  const domain: DomainDeps = {
    store,
    transport: options.transport,
    now: options.now,
    previewDir: options.paths.previewDir,
    registryPath: options.paths.registryPath,
  }
  const origin = { current: options.actionOrigin }
  const outreach: OutreachDeps = {
    store,
    now: options.now,
    outboxDir: options.paths.outboxDir,
    get actionOrigin() {
      return origin.current
    },
  }
  let chain: Promise<void> = Promise.resolve()
  let schedulerError: AutomationError | null = null

  const runtime: AutomationRuntime = {
    token: options.token,
    paths: options.paths,
    store,
    now: options.now,
    snapshot: () => snapshotWithReviews(domain),
    lastSchedulerError: () => schedulerError,
    noteSchedulerError(error) {
      schedulerError = asAutomationError(error, "scheduler-failed")
    },
    async perform(action) {
      if (isConsent(action)) {
        return applyNow(action)
      }
      return exclusive(() => applyNow(action))
    },
    tickDue() {
      return exclusive(() => runTicks(store, domain, outreach, options.now))
    },
    previewToken(_kind, token) {
      return previewOutreachToken(outreach, token)
    },
    confirmToken(kind, token) {
      const type = kind === "confirm" ? "subscription.confirm" : "subscription.unsubscribe"
      applyOutreachAction(outreach, { type, token })
      return Promise.resolve(previewOutreachToken(outreach, token))
    },
    setActionOrigin(value: string) {
      origin.current = value
    },
    close() {
      store.close()
    },
  }

  function exclusive<T>(work: () => Promise<T>): Promise<T> {
    const run = chain.then(async () => {
      const release = acquireRuntimeLock(options.paths.dbPath)
      try {
        return await work()
      } finally {
        release()
      }
    }, async () => {
      const release = acquireRuntimeLock(options.paths.dbPath)
      try {
        return await work()
      } finally {
        release()
      }
    })
    chain = run.then(() => undefined, () => undefined)
    return run
  }

  function applyNow(action: AutomationAction): Promise<AutomationSnapshot> {
    store.transact(`http.${action.type}`, () => undefined)
    return dispatch(domain, outreach, runtime, action).then(() => snapshotWithReviews(domain))
  }

  return runtime
}

function isConsent(action: AutomationAction): boolean {
  return action.type === "subscription.request" || action.type === "subscription.confirm" || action.type === "subscription.unsubscribe"
}

export function productionTransport(): SourceTransport {
  return nodeTransport()
}

async function dispatch(
  domain: DomainDeps,
  outreach: OutreachDeps,
  runtime: AutomationRuntime,
  action: AutomationAction,
): Promise<void> {
  switch (action.type) {
    case "source.add":
    case "source.collect":
    case "article.generate":
    case "article.edit":
    case "article.publishLocal":
    case "improvement.apply":
      await applyDomainAction(domain, action)
      return
    case "pipeline.run": {
      const link = openManualRun(runtime.store, runtime.now())
      await executeLinkedRun(runtime.store, domain, outreach, link, runtime.now)
      return
    }
    case "campaign.create":
    case "campaign.materialize":
    case "subscription.request":
    case "subscription.confirm":
    case "subscription.unsubscribe":
      applyOutreachAction(outreach, action)
      return
    case "schedule.configure":
      configureSchedule(runtime.store, action)
      return
    case "tick.due":
      await runTicks(runtime.store, domain, outreach, runtime.now)
      return
    default:
      throw new AutomationError("action-unknown", `unsupported action ${assertNever(action)}`)
  }
}

async function runTicks(
  store: AutomationStore,
  domain: DomainDeps,
  outreach: OutreachDeps,
  now: () => Date,
): Promise<AutomationSnapshot> {
  const claimed = claimDue(store, now(), "local-runtime")
  for (const link of claimed) {
    await executeLinkedRun(store, domain, outreach, link, now)
  }
  return snapshotWithReviews(domain)
}

function assertNever(value: never): string {
  return JSON.stringify(value)
}

export function parseAction(value: unknown): AutomationAction {
  const parsed = automationActionSchema.safeParse(value)
  if (!parsed.success) {
    throw new AutomationError("action-invalid", "action did not match the contract")
  }
  return parsed.data
}
