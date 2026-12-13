import { randomBytes } from "node:crypto"

import {
  campaignSchema,
  runSchema,
  scheduleSchema,
  type AutomationId,
  type AutomationSnapshot,
  type Campaign,
  type Run,
} from "../../lib/automation/contracts.ts"
import { idSchema } from "../../lib/automation/schema-primitives.ts"
import { AutomationError, asAutomationError } from "./errors.ts"
import { runLocalPipeline, type DomainDeps, type PipelineResult } from "./pipeline.ts"
import { materializeCampaign } from "./outreach-campaign.ts"
import { claimDueSchedule, finishScheduledRun } from "./schedule.ts"
import type { AutomationStore, StoreTx } from "./store.ts"
import type { OutreachDeps } from "./outreach-types.ts"

const LEASE_MS = 60_000
const LOCAL_CAMPAIGNS = [
  { id: "camp-local-promotion", name: "local-promotion", channel: "promotion" },
  { id: "camp-local-newsletter", name: "local-newsletter", channel: "newsletter" },
] as const

export type RunLink = {
  readonly runId: AutomationId
  readonly scheduleId: AutomationId | null
  readonly leaseId: AutomationId | null
  readonly kind: Run["kind"]
}

export function runtimeId(prefix: "run" | "lease"): AutomationId {
  return idSchema.parse(`${prefix}-${randomBytes(8).toString("hex")}`)
}

export async function executeLinkedRun(
  store: AutomationStore,
  domain: DomainDeps,
  outreach: OutreachDeps,
  link: RunLink,
  now: () => Date,
): Promise<PipelineResult> {
  try {
    const result = await runLocalPipeline(domain)
    const deliveryError = materializeLocal(store, outreach)
    const sourceError = result.failedSources === 0 ? null : new AutomationError("source-failed", `${result.failedSources} sources failed`)
    const visible = deliveryError ?? sourceError
    const status = runStatus(result, visible)
    closeRun(store, link, now(), status, visible)
    return result
  } catch (error) {
    const wrapped = asAutomationError(error, "pipeline-failed")
    closeRun(store, link, now(), "failed", wrapped)
    throw wrapped
  }
}

export function claimDue(store: AutomationStore, now: Date, owner: string): readonly RunLink[] {
  recoverExpired(store, now)
  const due = store.transact("tick.list", (tx) => {
    return tx.list("schedules").filter((schedule) => schedule.enabled && schedule.nextDueAt <= now.toISOString())
  })
  const claimed: RunLink[] = []
  for (const schedule of due) {
    const leaseId = runtimeId("lease")
    const runId = runtimeId("run")
    const result = store.transact("tick.claim", (tx) => claimDueSchedule(tx, {
      scheduleId: schedule.id,
      leaseId,
      runId,
      owner,
      leaseMs: LEASE_MS,
      now,
      kind: "tick",
    }))
    if (!result.claimed || result.schedule.lease === null) {
      continue
    }
    claimed.push({
      runId: result.run.id,
      scheduleId: schedule.id,
      leaseId: result.schedule.lease.leaseId,
      kind: "tick",
    })
  }
  return claimed
}

export function openManualRun(store: AutomationStore, now: Date): RunLink {
  const runId = runtimeId("run")
  const run = runSchema.parse({
    id: runId,
    kind: "pipeline",
    status: "running",
    startedAt: now.toISOString(),
    finishedAt: null,
    scheduleId: null,
    leaseId: null,
    error: null,
  })
  store.transact("pipeline.open", (tx) => tx.put("runs", run))
  return { runId, scheduleId: null, leaseId: null, kind: "pipeline" }
}

export function configureSchedule(
  store: AutomationStore,
  input: { readonly id: AutomationId; readonly intervalMs: number; readonly enabled: boolean; readonly nextDueAt: string },
): void {
  store.transact("schedule.configure", (tx) => {
    const current = tx.get("schedules", input.id)
    tx.put("schedules", {
      id: input.id,
      intervalMs: input.intervalMs,
      enabled: input.enabled,
      nextDueAt: input.nextDueAt,
      lease: current?.lease ?? null,
    })
  })
}

function recoverExpired(store: AutomationStore, now: Date): void {
  store.transact("tick.recover", (tx) => {
    const nowIso = now.toISOString()
    for (const schedule of tx.list("schedules")) {
      if (schedule.lease === null || schedule.lease.expiresAt > nowIso) {
        continue
      }
      for (const run of tx.list("runs")) {
        if (run.leaseId === schedule.lease.leaseId && run.status === "running") {
          tx.put("runs", runSchema.parse({
            ...run,
            status: "failed",
            finishedAt: nowIso,
            error: { code: "lease-recovered", message: "expired lease was reclaimed" },
          }))
        }
      }
    }
  })
}

function advancePastCompletion(tx: StoreTx, scheduleId: AutomationId, now: Date): void {
  const schedule = tx.get("schedules", scheduleId)
  if (schedule === undefined) {
    return
  }
  let next = Date.parse(schedule.nextDueAt)
  let steps = 0
  while (next <= now.getTime() && steps < 10_000) {
    next += schedule.intervalMs
    steps += 1
  }
  if (steps === 0) {
    return
  }
  tx.put("schedules", scheduleSchema.parse({ ...schedule, nextDueAt: new Date(next).toISOString() }))
}

function materializeLocal(store: AutomationStore, outreach: OutreachDeps): AutomationError | null {
  try {
    for (const spec of LOCAL_CAMPAIGNS) {
      const campaign = ensureCampaign(store, outreach, spec)
      materializeCampaign(outreach, campaign.id)
    }
    return null
  } catch (error) {
    const wrapped = asAutomationError(error, "delivery-failed")
    if (wrapped.code === "campaign-empty") {
      return null
    }
    return wrapped
  }
}

function ensureCampaign(store: AutomationStore, outreach: OutreachDeps, spec: (typeof LOCAL_CAMPAIGNS)[number]): Campaign {
  const id = idSchema.parse(spec.id)
  const existing = store.transact("campaign.lookup", (tx) => tx.get("campaigns", id))
  if (existing !== undefined) {
    return existing
  }
  const row = campaignSchema.parse({
    id,
    name: spec.name,
    channel: spec.channel,
    status: "draft",
    sourceArticleId: null,
    sourceRevision: null,
    materializeAt: null,
    updatedAt: outreach.now().toISOString(),
  })
  store.transact("campaign.ensure", (tx) => tx.put("campaigns", row))
  return row
}

function runStatus(result: PipelineResult, deliveryError: AutomationError | null): "partial" | "completed" | "failed" {
  if (deliveryError !== null && result.drafted === 0) {
    return "failed"
  }
  if (deliveryError !== null || result.failedSources > 0) {
    return result.failedSources > 0 && result.drafted === 0 ? "failed" : "partial"
  }
  return "completed"
}

function closeRun(
  store: AutomationStore,
  link: RunLink,
  now: Date,
  status: "partial" | "completed" | "failed",
  error: AutomationError | null,
): void {
  const body = error === null ? null : { code: error.code, message: error.message.slice(0, 400) }
  if (link.scheduleId !== null && link.leaseId !== null) {
    const scheduleId = link.scheduleId
    const leaseId = link.leaseId
    store.transact("tick.finish", (tx) => {
      finishScheduledRun(tx, {
        scheduleId,
        leaseId,
        runId: link.runId,
        now,
        status,
        error: body,
      })
      advancePastCompletion(tx, scheduleId, now)
    })
    return
  }
  store.transact("pipeline.finish", (tx) => {
    const current = tx.get("runs", link.runId)
    if (current === undefined) {
      throw new AutomationError("run-missing", "pipeline run was not opened")
    }
    tx.put("runs", runSchema.parse({
      ...current,
      status,
      finishedAt: now.toISOString(),
      error: body,
    }))
  })
}

export type { AutomationSnapshot }
