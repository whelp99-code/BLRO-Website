import type { StatementSync } from "node:sqlite"

import {
  articleSchema,
  campaignSchema,
  consentRecordSchema,
  deliverySummarySchema,
  improvementSchema,
  runSchema,
  scheduleSchema,
  sourceItemSchema,
  sourceSchema,
  subscriberSummarySchema,
  type Article,
  type Campaign,
  type CollectionName,
  type ConsentRecord,
  type DeliverySummary,
  type Improvement,
  type Run,
  type Schedule,
  type Source,
  type SourceItem,
  type SubscriberSummary,
} from "../../lib/automation/contracts.ts"
import { AutomationError } from "./errors.ts"

export type StoreTx = {
  list(collection: "sources"): Source[]
  list(collection: "items"): SourceItem[]
  list(collection: "articles"): Article[]
  list(collection: "improvements"): Improvement[]
  list(collection: "campaigns"): Campaign[]
  list(collection: "subscribers"): SubscriberSummary[]
  list(collection: "outbox"): DeliverySummary[]
  list(collection: "schedules"): Schedule[]
  list(collection: "runs"): Run[]
  list(collection: "consents"): ConsentRecord[]
  get(collection: "sources", id: string): Source | undefined
  get(collection: "items", id: string): SourceItem | undefined
  get(collection: "articles", id: string): Article | undefined
  get(collection: "improvements", id: string): Improvement | undefined
  get(collection: "campaigns", id: string): Campaign | undefined
  get(collection: "subscribers", id: string): SubscriberSummary | undefined
  get(collection: "outbox", id: string): DeliverySummary | undefined
  get(collection: "schedules", id: string): Schedule | undefined
  get(collection: "runs", id: string): Run | undefined
  get(collection: "consents", id: string): ConsentRecord | undefined
  put(collection: "sources", row: Source): void
  put(collection: "items", row: SourceItem): void
  put(collection: "articles", row: Article): void
  put(collection: "improvements", row: Improvement): void
  put(collection: "campaigns", row: Campaign): void
  put(collection: "subscribers", row: SubscriberSummary): void
  put(collection: "outbox", row: DeliverySummary): void
  put(collection: "schedules", row: Schedule): void
  put(collection: "runs", row: Run): void
  put(collection: "consents", row: ConsentRecord): void
  remove(collection: CollectionName, id: string): void
}

type Statements = {
  readonly list: StatementSync
  readonly get: StatementSync
  readonly put: StatementSync
  readonly remove: StatementSync
}

export class SqliteTx implements StoreTx {
  constructor(private readonly statements: Statements) {}

  list(collection: "sources"): Source[]
  list(collection: "items"): SourceItem[]
  list(collection: "articles"): Article[]
  list(collection: "improvements"): Improvement[]
  list(collection: "campaigns"): Campaign[]
  list(collection: "subscribers"): SubscriberSummary[]
  list(collection: "outbox"): DeliverySummary[]
  list(collection: "schedules"): Schedule[]
  list(collection: "runs"): Run[]
  list(collection: "consents"): ConsentRecord[]
  list(collection: CollectionName): Source[] | SourceItem[] | Article[] | Improvement[] | Campaign[] | SubscriberSummary[] | DeliverySummary[] | Schedule[] | Run[] | ConsentRecord[] {
    const payloads = this.statements.list.all(collection).map((row) => stringField(row, "payload"))
    switch (collection) {
      case "sources":
        return payloads.map((payload) => parseRow(sourceSchema, payload, collection))
      case "items":
        return payloads.map((payload) => parseRow(sourceItemSchema, payload, collection))
      case "articles":
        return payloads.map((payload) => parseRow(articleSchema, payload, collection))
      case "improvements":
        return payloads.map((payload) => parseRow(improvementSchema, payload, collection))
      case "campaigns":
        return payloads.map((payload) => parseRow(campaignSchema, payload, collection))
      case "subscribers":
        return payloads.map((payload) => parseRow(subscriberSummarySchema, payload, collection))
      case "outbox":
        return payloads.map((payload) => parseRow(deliverySummarySchema, payload, collection))
      case "schedules":
        return payloads.map((payload) => parseRow(scheduleSchema, payload, collection))
      case "runs":
        return payloads.map((payload) => parseRow(runSchema, payload, collection))
      case "consents":
        return payloads.map((payload) => parseRow(consentRecordSchema, payload, collection))
      default:
        return assertNever(collection)
    }
  }

  get(collection: "sources", id: string): Source | undefined
  get(collection: "items", id: string): SourceItem | undefined
  get(collection: "articles", id: string): Article | undefined
  get(collection: "improvements", id: string): Improvement | undefined
  get(collection: "campaigns", id: string): Campaign | undefined
  get(collection: "subscribers", id: string): SubscriberSummary | undefined
  get(collection: "outbox", id: string): DeliverySummary | undefined
  get(collection: "schedules", id: string): Schedule | undefined
  get(collection: "runs", id: string): Run | undefined
  get(collection: "consents", id: string): ConsentRecord | undefined
  get(collection: CollectionName, id: string): Source | SourceItem | Article | Improvement | Campaign | SubscriberSummary | DeliverySummary | Schedule | Run | ConsentRecord | undefined {
    const row = this.statements.get.get(collection, id)
    if (row === undefined) {
      return undefined
    }
    const payload = stringField(row, "payload")
    switch (collection) {
      case "sources":
        return parseRow(sourceSchema, payload, collection)
      case "items":
        return parseRow(sourceItemSchema, payload, collection)
      case "articles":
        return parseRow(articleSchema, payload, collection)
      case "improvements":
        return parseRow(improvementSchema, payload, collection)
      case "campaigns":
        return parseRow(campaignSchema, payload, collection)
      case "subscribers":
        return parseRow(subscriberSummarySchema, payload, collection)
      case "outbox":
        return parseRow(deliverySummarySchema, payload, collection)
      case "schedules":
        return parseRow(scheduleSchema, payload, collection)
      case "runs":
        return parseRow(runSchema, payload, collection)
      case "consents":
        return parseRow(consentRecordSchema, payload, collection)
      default:
        return assertNever(collection)
    }
  }

  put(collection: "sources", row: Source): void
  put(collection: "items", row: SourceItem): void
  put(collection: "articles", row: Article): void
  put(collection: "improvements", row: Improvement): void
  put(collection: "campaigns", row: Campaign): void
  put(collection: "subscribers", row: SubscriberSummary): void
  put(collection: "outbox", row: DeliverySummary): void
  put(collection: "schedules", row: Schedule): void
  put(collection: "runs", row: Run): void
  put(collection: "consents", row: ConsentRecord): void
  put(collection: CollectionName, row: { readonly id: string }): void {
    const encoded = encode(collection, row)
    this.statements.put.run(collection, encoded.id, encoded.payload)
  }

  remove(collection: CollectionName, id: string): void {
    this.statements.remove.run(collection, id)
  }
}

function encode(collection: CollectionName, row: { readonly id: string }): { readonly id: string; readonly payload: string } {
  switch (collection) {
    case "sources":
      return packed(sourceSchema.parse(row))
    case "items":
      return packed(sourceItemSchema.parse(row))
    case "articles":
      return packed(articleSchema.parse(row))
    case "improvements":
      return packed(improvementSchema.parse(row))
    case "campaigns":
      return packed(campaignSchema.parse(row))
    case "subscribers":
      return packed(subscriberSummarySchema.parse(row))
    case "outbox":
      return packed(deliverySummarySchema.parse(row))
    case "schedules":
      return packed(scheduleSchema.parse(row))
    case "runs":
      return packed(runSchema.parse(row))
    case "consents":
      return packed(consentRecordSchema.parse(row))
    default:
      return assertNever(collection)
  }
}

function packed(row: { readonly id: string }): { readonly id: string; readonly payload: string } {
  return { id: row.id, payload: JSON.stringify(row) }
}

function parseRow<T>(schema: { safeParse(value: unknown): { success: true; data: T } | { success: false } }, payload: string, collection: string): T {
  const result = schema.safeParse(JSON.parse(payload))
  if (!result.success) {
    throw new AutomationError("store-corrupt", `${collection} row failed schema`)
  }
  return result.data
}

function stringField(row: unknown, key: string): string {
  if (typeof row !== "object" || row === null || !(key in row)) {
    throw new AutomationError("store-corrupt", "missing payload")
  }
  const value = Reflect.get(row, key)
  if (typeof value !== "string") {
    throw new AutomationError("store-corrupt", "payload was not text")
  }
  return value
}

function assertNever(value: never): never {
  throw new AutomationError("store-corrupt", `unknown collection ${String(value)}`)
}
