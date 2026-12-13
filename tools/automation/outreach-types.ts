import type { ConsentRecord } from "../../lib/automation/contracts.ts"
import type { AutomationStore } from "./store.ts"

export type OutreachDeps = {
  readonly store: AutomationStore
  readonly now: () => Date
  readonly outboxDir: string
  readonly actionOrigin: string
}

export type TokenPreview = {
  readonly purpose: "confirm" | "unsubscribe"
  readonly status: ConsentRecord["status"]
  readonly advertising: boolean
  readonly night: boolean
  readonly policyVersion: ConsentRecord["policyVersion"]
  readonly expiresAt: string
  readonly expired: boolean
  readonly changed: false
}

export type ConsentChange = {
  readonly status: "confirmed" | "withdrawn"
  readonly expiresAt: string
}
