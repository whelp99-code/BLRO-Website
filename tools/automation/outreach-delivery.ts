import { deliverySummarySchema, type AutomationId, type DeliverySummary } from "../../lib/automation/contracts.ts"
import { AutomationError } from "./errors.ts"
import { newId } from "./outreach-facts.ts"
import { exportEnvelope, writeText } from "./outreach-render.ts"
import type { StoreTx } from "./store.ts"
import type { OutreachDeps } from "./outreach-types.ts"

export function putDelivery(deps: OutreachDeps, tx: StoreTx, row: Omit<DeliverySummary, "status" | "externalSent" | "createdAt">): DeliverySummary {
  const delivery = deliverySummarySchema.parse({
    ...row,
    status: "materialized",
    externalSent: false,
    createdAt: deps.now().toISOString(),
  })
  const prior = tx.list("outbox").find((item) => item.idempotencyKey === delivery.idempotencyKey)
  if (prior !== undefined) {
    return prior
  }
  tx.put("outbox", delivery)
  return delivery
}

export function suppressQueued(tx: StoreTx, subscriberId: AutomationId, kinds: readonly DeliverySummary["kind"][]): number {
  let count = 0
  for (const row of tx.list("outbox")) {
    if (row.subscriberId !== subscriberId || !kinds.includes(row.kind) || row.status !== "materialized") {
      continue
    }
    tx.put("outbox", { ...row, status: "suppressed" })
    count += 1
  }
  return count
}

export function exportDeliveryArtifact(deps: OutreachDeps, deliveryIdValue: string): DeliverySummary {
  return deps.store.transact("artifact.export", (tx) => {
    const existing = tx.get("outbox", deliveryIdValue)
    if (existing === undefined) {
      throw new AutomationError("delivery-missing", "delivery was not materialized")
    }
    if (existing.status !== "materialized") {
      throw new AutomationError("delivery-suppressed", "suppressed delivery is not eligible")
    }
    const relativePath = `export/${existing.id}.json`
    writeText(deps.outboxDir, relativePath, exportEnvelope(existing.id, existing.artifactPath))
    const row = deliverySummarySchema.parse({
      id: newId("exp"),
      campaignId: null,
      subscriberId: null,
      kind: "artifact",
      status: "materialized",
      artifactPath: relativePath,
      externalSent: false,
      createdAt: deps.now().toISOString(),
      sourceArticleId: existing.sourceArticleId,
      sourceRevision: existing.sourceRevision,
      idempotencyKey: `export:${existing.idempotencyKey}`.slice(0, 160),
    })
    const prior = tx.list("outbox").find((item) => item.idempotencyKey === row.idempotencyKey)
    if (prior !== undefined) {
      return prior
    }
    tx.put("outbox", row)
    return row
  })
}
