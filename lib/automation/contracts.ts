import { z } from "zod"
import { automationErrorBodySchema, daySchema, httpsUrlSchema, idSchema, instantSchema } from "./schema-primitives.ts"
export { automationErrorBodySchema, idSchema } from "./schema-primitives.ts"
import { campaignSchema, consentRecordSchema, deliverySummarySchema, runSchema, scheduleSchema, subscriberSummarySchema } from "./outreach-contracts.ts"
export { LOCAL_MAILING_POLICY_TEXT, LOCAL_MAILING_POLICY_VERSION, campaignSchema, consentRecordSchema, deliverySummarySchema, leaseSchema, runSchema, scheduleSchema, subscriberSummarySchema } from "./outreach-contracts.ts"

export const AUTOMATION_MODE = "local" as const
export const PUBLISHING_ENABLED = false as const
export const EXTERNAL_SENDING_ENABLED = false as const

export const audienceSchema = z.enum([
  "security",
  "infrastructure",
  "engineer",
  "customer",
  "partner",
])

export const sourceKindSchema = z.enum(["sitemap", "article-index", "article"])
export const collectionStatusSchema = z.enum(["unknown", "empty", "collected", "failed"])
export const itemKindSchema = z.enum(["index", "article"])
export const itemStatusSchema = z.enum(["collected", "failed", "unchanged"])
export const articleStatusSchema = z.enum(["draft", "review"])
export const articleFieldSchema = z.enum(["title", "summary", "checklist", "limits", "attribution"])
export const improvementKindSchema = z.enum(["stale-source"])
export const improvementStatusSchema = z.enum(["suggested", "applied", "blocked"])

export const sourceSchema = z
  .object({
    id: idSchema,
    name: z.string().trim().min(1).max(120),
    kind: sourceKindSchema,
    url: httpsUrlSchema,
    audiences: z.array(audienceSchema).min(1),
    enabled: z.boolean(),
    collectionStatus: collectionStatusSchema,
    lastCollectedAt: instantSchema.nullable(),
    lastError: automationErrorBodySchema.nullable(),
  })
  .strict()

export const sourceInputSchema = z
  .object({
    id: idSchema,
    name: z.string().trim().min(1).max(120),
    kind: sourceKindSchema,
    url: httpsUrlSchema,
    audiences: z.array(audienceSchema).min(1),
    enabled: z.boolean().default(true),
  })
  .strict()

export const itemRevisionSchema = z
  .object({
    revision: z.number().int().positive(),
    contentHash: z.string().regex(/^[a-f0-9]{64}$/u),
    fetchedAt: instantSchema,
    observedAt: daySchema.nullable(),
  })
  .strict()

export const sourceItemSchema = z
  .object({
    id: idSchema,
    sourceId: idSchema,
    url: httpsUrlSchema,
    kind: itemKindSchema,
    title: z.string().min(1).max(300).nullable(),
    observedAt: daySchema.nullable(),
    fetchedAt: instantSchema,
    contentHash: z.string().regex(/^[a-f0-9]{64}$/u).nullable(),
    revision: z.number().int().nonnegative(),
    status: itemStatusSchema,
    failure: automationErrorBodySchema.nullable(),
    truncated: z.boolean(),
    description: z.string().min(1).max(240).nullable(),
    excerpt: z.string().min(1).max(180).nullable(),
    revisions: z.array(itemRevisionSchema),
  })
  .strict()

export const attributionSchema = z
  .object({
    sourceUrl: httpsUrlSchema,
    sourceTitle: z.string().min(1).max(300).nullable(),
    fetchedAt: instantSchema,
    observedAt: daySchema.nullable(),
    contentHash: z.string().regex(/^[a-f0-9]{64}$/u),
    sourceRevision: z.number().int().positive(),
  })
  .strict()

export const articleSchema = z
  .object({
    id: idSchema,
    sourceItemId: idSchema,
    title: z.string().trim().min(3).max(100),
    summary: z.string().trim().min(10).max(240),
    checklist: z.array(z.string().trim().min(3).max(160)).min(1).max(8),
    limits: z.array(z.string().trim().min(3).max(240)).min(1).max(8),
    excerpt: z.string().min(1).max(180),
    attribution: attributionSchema,
    status: articleStatusSchema,
    revision: z.number().int().positive(),
    manualFields: z.array(articleFieldSchema),
    previewPath: z.string().min(1).max(240).nullable(),
    updatedAt: instantSchema,
  })
  .strict()

export const improvementSchema = z
  .object({
    id: idSchema,
    articleId: idSchema,
    kind: improvementKindSchema,
    status: improvementStatusSchema,
    reason: z.string().min(1).max(240),
    baseRevision: z.number().int().positive(),
  })
  .strict()

export const reviewDueSchema = z
  .object({
    approvalId: z.string().min(3).max(120),
    contentId: z.string().min(3).max(120),
    registry: z.enum(["public-approvals", "external-evidence"]),
    reviewAt: daySchema,
    expiresAt: daySchema,
    observedOn: daySchema,
    reason: z.enum(["review-date-passed", "expired"]),
    writable: z.literal(false),
    claimId: z.string().min(3).max(120).optional(),
    approverRole: z.string().trim().min(1).max(80).optional(),
    evidenceRefs: z.array(z.string().trim().min(1).max(500)).max(16).optional(),
  })
  .strict()

export const automationSnapshotSchema = z
  .object({
    mode: z.literal(AUTOMATION_MODE),
    publishingEnabled: z.literal(PUBLISHING_ENABLED),
    externalSendingEnabled: z.literal(EXTERNAL_SENDING_ENABLED),
    sources: z.array(sourceSchema),
    items: z.array(sourceItemSchema),
    articles: z.array(articleSchema),
    improvements: z.array(improvementSchema),
    campaigns: z.array(campaignSchema),
    subscribers: z.array(subscriberSummarySchema),
    outbox: z.array(deliverySummarySchema),
    schedules: z.array(scheduleSchema),
    runs: z.array(runSchema),
    reviewDue: z.array(reviewDueSchema),
  })
  .strict()

export const articleEditSchema = z
  .object({
    articleId: idSchema,
    title: z.string().trim().min(3).max(100).optional(),
    summary: z.string().trim().min(10).max(240).optional(),
    checklist: z.array(z.string().trim().min(3).max(160)).min(1).max(8).optional(),
    limits: z.array(z.string().trim().min(3).max(240)).min(1).max(8).optional(),
  })
  .strict()

export const domainActionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("source.add"), source: sourceInputSchema }).strict(),
  z.object({ type: z.literal("source.collect"), sourceId: idSchema.optional() }).strict(),
  z.object({ type: z.literal("article.generate"), sourceItemId: idSchema }).strict(),
  z.object({ type: z.literal("article.edit"), edit: articleEditSchema }).strict(),
  z.object({ type: z.literal("article.publishLocal"), articleId: idSchema }).strict(),
  z.object({ type: z.literal("improvement.apply"), improvementId: idSchema }).strict(),
  z.object({ type: z.literal("pipeline.run") }).strict(),
])

export const automationActionSchema = z.discriminatedUnion("type", [
  ...domainActionSchema.options,
  z.object({ type: z.literal("campaign.create"), name: z.string().trim().min(1).max(120), channel: z.enum(["promotion", "newsletter"]) }).strict(),
  z.object({ type: z.literal("campaign.materialize"), campaignId: idSchema }).strict(),
  z.object({
    type: z.literal("subscription.request"),
    email: z.string().email().max(200),
    consent: z.object({
      advertising: z.boolean(),
      privacy: z.boolean(),
      night: z.boolean(),
    }).strict(),
  }).strict(),
  z.object({ type: z.literal("subscription.confirm"), token: z.string().min(16).max(200) }).strict(),
  z.object({ type: z.literal("subscription.unsubscribe"), token: z.string().min(16).max(200) }).strict(),
  z.object({ type: z.literal("schedule.configure"), id: idSchema, intervalMs: z.number().int().positive().max(86_400_000), enabled: z.boolean(), nextDueAt: instantSchema }).strict(),
  z.object({ type: z.literal("tick.due") }).strict(),
])

export const collectionNameSchema = z.enum([
  "sources",
  "items",
  "articles",
  "improvements",
  "campaigns",
  "subscribers",
  "outbox",
  "schedules",
  "runs",
  "consents",
])

export const collectionSchemas = {
  sources: sourceSchema,
  items: sourceItemSchema,
  articles: articleSchema,
  improvements: improvementSchema,
  campaigns: campaignSchema,
  subscribers: subscriberSummarySchema,
  outbox: deliverySummarySchema,
  schedules: scheduleSchema,
  runs: runSchema,
  consents: consentRecordSchema,
} as const

export type AutomationId = z.output<typeof idSchema>
export type Source = z.output<typeof sourceSchema>
export type SourceInput = z.output<typeof sourceInputSchema>
export type SourceItem = z.output<typeof sourceItemSchema>
export type Article = z.output<typeof articleSchema>
export type ArticleEdit = z.output<typeof articleEditSchema>
export type Improvement = z.output<typeof improvementSchema>
export type Campaign = z.output<typeof campaignSchema>
export type SubscriberSummary = z.output<typeof subscriberSummarySchema>
export type DeliverySummary = z.output<typeof deliverySummarySchema>
export type Schedule = z.output<typeof scheduleSchema>
export type Run = z.output<typeof runSchema>
export type ConsentRecord = z.output<typeof consentRecordSchema>
export type ReviewDue = z.output<typeof reviewDueSchema>
export type AutomationSnapshot = z.output<typeof automationSnapshotSchema>
export type DomainAction = z.output<typeof domainActionSchema>
export type AutomationAction = z.output<typeof automationActionSchema>
export type CollectionName = z.output<typeof collectionNameSchema>
export type AutomationErrorBody = z.output<typeof automationErrorBodySchema>

export type CollectionRow = {
  readonly sources: Source
  readonly items: SourceItem
  readonly articles: Article
  readonly improvements: Improvement
  readonly campaigns: Campaign
  readonly subscribers: SubscriberSummary
  readonly outbox: DeliverySummary
  readonly schedules: Schedule
  readonly runs: Run
  readonly consents: ConsentRecord
}
