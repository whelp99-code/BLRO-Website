import { runSchema, scheduleSchema, type Run, type Schedule } from "../../lib/automation/contracts.ts"
import { AutomationError } from "./errors.ts"
import type { StoreTx } from "./store.ts"

export type LeaseClaim = {
  readonly scheduleId: string
  readonly leaseId: string
  readonly runId: string
  readonly owner: string
  readonly leaseMs: number
  readonly now: Date
  readonly kind: Run["kind"]
}

export type ClaimResult =
  | { readonly claimed: false; readonly reason: "missing" | "disabled" | "not-due" | "held" }
  | { readonly claimed: true; readonly schedule: Schedule; readonly run: Run; readonly missedIntervals: number }

const MAX_CATCH_UP = 10_000

export function claimDueSchedule(tx: StoreTx, claim: LeaseClaim): ClaimResult {
  const current = tx.get("schedules", claim.scheduleId)
  if (current === undefined) {
    return { claimed: false, reason: "missing" }
  }
  if (!current.enabled) {
    return { claimed: false, reason: "disabled" }
  }
  const held = current.lease !== null && current.lease.expiresAt > claim.now.toISOString()
  if (held) {
    return { claimed: false, reason: "held" }
  }
  if (current.nextDueAt > claim.now.toISOString()) {
    if (current.lease !== null) {
      tx.put("schedules", scheduleSchema.parse({ ...current, lease: null }))
    }
    return { claimed: false, reason: "not-due" }
  }
  const missedIntervals = catchUpCount(current.nextDueAt, current.intervalMs, claim.now)
  const expiresAt = new Date(claim.now.getTime() + claim.leaseMs).toISOString()
  const schedule = scheduleSchema.parse({
    ...current,
    lease: {
      leaseId: claim.leaseId,
      owner: claim.owner,
      claimedAt: claim.now.toISOString(),
      expiresAt,
      missedIntervals,
    },
  })
  const run = runSchema.parse({
    id: claim.runId,
    kind: claim.kind,
    status: "running",
    startedAt: claim.now.toISOString(),
    finishedAt: null,
    scheduleId: current.id,
    leaseId: claim.leaseId,
    error: null,
  })
  tx.put("schedules", schedule)
  tx.put("runs", run)
  return { claimed: true, schedule, run, missedIntervals }
}

export function finishScheduledRun(
  tx: StoreTx,
  input: {
    readonly scheduleId: string
    readonly leaseId: string
    readonly runId: string
    readonly now: Date
    readonly status: "partial" | "completed" | "failed"
    readonly error: Run["error"]
  },
): Run {
  const schedule = tx.get("schedules", input.scheduleId)
  const run = tx.get("runs", input.runId)
  if (schedule === undefined || run === undefined || schedule.lease?.leaseId !== input.leaseId) {
    throw new AutomationError("lease-lost", "schedule lease does not match this run")
  }
  const missed = schedule.lease.missedIntervals
  const nextDueAt = new Date(Date.parse(schedule.nextDueAt) + missed * schedule.intervalMs).toISOString()
  tx.put("schedules", scheduleSchema.parse({ ...schedule, nextDueAt, lease: null }))
  const finished = runSchema.parse({
    ...run,
    status: input.status,
    finishedAt: input.now.toISOString(),
    error: input.error,
  })
  tx.put("runs", finished)
  return finished
}

function catchUpCount(nextDueAt: string, intervalMs: number, now: Date): number {
  const elapsed = now.getTime() - Date.parse(nextDueAt)
  const missed = Math.floor(elapsed / intervalMs) + 1
  return Math.min(Math.max(missed, 1), MAX_CATCH_UP)
}
