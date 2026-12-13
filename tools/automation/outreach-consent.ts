import { DatabaseSync } from "node:sqlite"

import {
  consentRecordSchema,
  type ConsentRecord,
  type DeliverySummary,
} from "../../lib/automation/contracts.ts"
import { AutomationError } from "./errors.ts"
import { putDelivery, suppressQueued } from "./outreach-delivery.ts"
import { deliveryId, digest, normalizeEmail, subscriberId } from "./outreach-facts.ts"
import { decideGrant } from "./outreach-grants.ts"
import { actionUrl, confirmationEml, writeText } from "./outreach-render.ts"
import type { ConsentChange, OutreachDeps, TokenPreview } from "./outreach-types.ts"

export function previewOutreachToken(deps: OutreachDeps, token: string): TokenPreview {
  const record = findConsent(readConsents(deps.store.path), token)
  const purpose = purposeOf(record, token)
  return {
    purpose,
    status: record.status,
    advertising: record.purpose.advertising,
    night: record.purpose.night,
    policyVersion: record.policyVersion,
    expiresAt: purpose === "confirm" ? record.confirmationExpiresAt ?? record.updatedAt : record.updatedAt,
    expired: purpose === "confirm" && (record.confirmationExpiresAt === null || Date.parse(record.confirmationExpiresAt) <= deps.now().getTime()),
    changed: false,
  }
}

export function requestSubscription(
  deps: OutreachDeps,
  email: string,
  consent: { readonly advertising: boolean; readonly privacy: boolean; readonly night: boolean },
): DeliverySummary {
  if (!consent.privacy) {
    throw new AutomationError("consent-privacy-required", "privacy consent is required")
  }
  return deps.store.transact("subscription.request", (tx) => {
    const normalized = normalizeEmail(email)
    const contactHash = digest(normalized)
    const id = subscriberId(contactHash)
    const decision = decideGrant(tx.get("consents", id), { ...consent, privacy: true }, id, contactHash, normalized, deps.now())
    tx.put("consents", decision.record)
    tx.put("subscribers", {
      id,
      status: decision.record.status,
      contactHash,
      updatedAt: decision.record.updatedAt,
    })
    if (decision.suppressNewsletters) {
      suppressQueued(tx, id, ["newsletter"])
    }
    if (decision.suppressConfirmations) {
      suppressQueued(tx, id, ["confirmation"])
    }
    const key = `confirmation:${id}:${decision.record.confirmationTokenHash ?? "none"}`
    if (!decision.renewConfirmation || decision.confirmToken === null || decision.record.unsubscribeToken === undefined) {
      const existing = tx.list("outbox").find((item) => item.idempotencyKey === key && item.status === "materialized")
      if (existing !== undefined) {
        return existing
      }
      throw new AutomationError("token-unknown", "confirmation token was not retained")
    }
    const delivery = deliveryId(key)
    writeText(deps.outboxDir, `mail/${delivery}.eml`, confirmationEml(
      normalized,
      actionUrl(deps.actionOrigin, "confirm", decision.confirmToken),
      actionUrl(deps.actionOrigin, "unsubscribe", decision.record.unsubscribeToken),
      deps.now(),
    ))
    return putDelivery(deps, tx, {
      id: delivery,
      campaignId: null,
      subscriberId: id,
      kind: "confirmation",
      artifactPath: `mail/${delivery}.eml`,
      sourceArticleId: null,
      sourceRevision: null,
      idempotencyKey: key,
    })
  })
}

export function changeConsent(deps: OutreachDeps, token: string, status: "confirmed" | "withdrawn"): ConsentChange {
  return deps.store.transact(`subscription.${status}`, (tx) => {
    const found = findConsent(tx.list("consents"), token)
    const purpose = purposeOf(found, token)
    if (status === "confirmed" && purpose !== "confirm") {
      throw new AutomationError("token-wrong-purpose", "unsubscribe token cannot confirm")
    }
    if (status === "withdrawn" && purpose !== "unsubscribe") {
      throw new AutomationError("token-wrong-purpose", "confirmation token cannot unsubscribe")
    }
    if (status === "confirmed" && (found.confirmationExpiresAt === null || Date.parse(found.confirmationExpiresAt) <= deps.now().getTime())) {
      throw new AutomationError("token-expired", "token expired")
    }
    if (found.status === "withdrawn" && status === "confirmed") {
      throw new AutomationError("consent-withdrawn", "withdrawn consent cannot be confirmed")
    }
    const at = deps.now().toISOString()
    const next: ConsentRecord = status === "withdrawn" || found.status === "withdrawn"
      ? { ...found, status: "withdrawn", withdrawnAt: found.withdrawnAt ?? at, updatedAt: at }
      : { ...found, status: "confirmed", confirmedAt: at, confirmationToken: null, updatedAt: at }
    tx.put("consents", next)
    tx.put("subscribers", { id: found.id, status: next.status, contactHash: found.contactHash, updatedAt: at })
    if (next.status === "withdrawn") {
      suppressQueued(tx, found.id, ["newsletter", "confirmation"])
    }
    if (next.status !== "confirmed" && next.status !== "withdrawn") {
      throw new AutomationError("consent-corrupt", "consent status was not closed")
    }
    return { status: next.status, expiresAt: found.confirmationExpiresAt ?? at }
  })
}

function findConsent(records: readonly ConsentRecord[], token: string): ConsentRecord {
  const hashed = digest(token)
  const found = records.find((record) => record.confirmationTokenHash === hashed || record.unsubscribeTokenHash === hashed)
  if (found === undefined) {
    throw new AutomationError("token-unknown", "token was not issued")
  }
  return found
}

function purposeOf(record: ConsentRecord, token: string): "confirm" | "unsubscribe" {
  const hashed = digest(token)
  if (record.confirmationTokenHash === hashed) {
    return "confirm"
  }
  if (record.unsubscribeTokenHash === hashed) {
    return "unsubscribe"
  }
  throw new AutomationError("token-unknown", "token was not issued")
}

function readConsents(path: string): ConsentRecord[] {
  const db = new DatabaseSync(path, { readOnly: true })
  try {
    const rows = db.prepare("SELECT payload FROM records WHERE collection = ? ORDER BY id").all("consents")
    return rows.map((row) => consentRecordSchema.parse(JSON.parse(textField(row))))
  } finally {
    db.close()
  }
}

function textField(row: unknown): string {
  if (typeof row !== "object" || row === null || !("payload" in row) || typeof row.payload !== "string") {
    throw new AutomationError("store-corrupt", "consent payload missing")
  }
  return row.payload
}
