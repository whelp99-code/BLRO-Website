import { z } from "zod"
import { automationErrorBodySchema, idSchema, instantSchema } from "./schema-primitives.ts"

export const LOCAL_MAILING_POLICY_VERSION = "local-mailing-2026-12-09" as const
export const LOCAL_MAILING_POLICY_TEXT = "로컬 메일함만 사용한다. 외부 발송은 하지 않는다. 광고, 개인정보, 야간 안내는 각각 동의해야 하며, 철회하면 대기 중인 로컬 발송을 멈춘다." as const

const hashSchema = z.string().regex(/^[a-f0-9]{64}$/u)
const tokenSchema = z.string().min(16).max(200)

export const campaignSchema = z
  .object({
    id: idSchema,
    name: z.string().trim().min(1).max(120),
    channel: z.enum(["promotion", "newsletter"]),
    status: z.enum(["draft", "materialized"]),
    sourceArticleId: idSchema.nullable(),
    sourceRevision: z.number().int().positive().nullable(),
    materializeAt: instantSchema.nullable(),
    updatedAt: instantSchema,
  })
  .strict()

export const subscriberSummarySchema = z
  .object({
    id: idSchema,
    status: z.enum(["pending", "confirmed", "withdrawn"]),
    contactHash: hashSchema,
    updatedAt: instantSchema,
  })
  .strict()

export const deliverySummarySchema = z
  .object({
    id: idSchema,
    campaignId: idSchema.nullable(),
    subscriberId: idSchema.nullable().optional(),
    kind: z.enum(["promotion", "newsletter", "confirmation", "artifact"]),
    status: z.enum(["materialized", "suppressed"]),
    artifactPath: z.string().min(1).max(240),
    externalSent: z.literal(false),
    createdAt: instantSchema,
    sourceArticleId: idSchema.nullable(),
    sourceRevision: z.number().int().positive().nullable(),
    idempotencyKey: z.string().min(8).max(160),
  })
  .strict()
  .superRefine((delivery, context) => {
    const needsCampaign = delivery.kind === "promotion" || delivery.kind === "newsletter"
    if (needsCampaign && delivery.campaignId === null) {
      context.addIssue({ code: "custom", message: "campaign delivery requires campaignId", path: ["campaignId"] })
    }
  })

export const consentRecordSchema = z
  .object({
    id: idSchema,
    contactHash: hashSchema,
    email: z.string().email().max(200),
    status: z.enum(["pending", "confirmed", "withdrawn"]),
    purpose: z.object({
      advertising: z.boolean(),
      privacy: z.boolean(),
      night: z.boolean(),
    }).strict(),
    policyVersion: z.literal(LOCAL_MAILING_POLICY_VERSION),
    consentedAt: instantSchema,
    confirmedAt: instantSchema.nullable(),
    withdrawnAt: instantSchema.nullable(),
    updatedAt: instantSchema,
    confirmationToken: tokenSchema.nullable(),
    confirmationTokenHash: hashSchema.nullable(),
    confirmationExpiresAt: instantSchema.nullable(),
    unsubscribeToken: tokenSchema,
    unsubscribeTokenHash: hashSchema,
  })
  .strict()

export const leaseSchema = z
  .object({
    leaseId: idSchema,
    owner: z.string().min(1).max(80),
    claimedAt: instantSchema,
    expiresAt: instantSchema,
    missedIntervals: z.number().int().positive().max(10_000),
  })
  .strict()

export const scheduleSchema = z
  .object({
    id: idSchema,
    intervalMs: z.number().int().positive().max(86_400_000),
    enabled: z.boolean(),
    nextDueAt: instantSchema,
    lease: leaseSchema.nullable(),
  })
  .strict()

export const runSchema = z
  .object({
    id: idSchema,
    kind: z.enum(["tick", "pipeline"]),
    status: z.enum(["running", "partial", "completed", "failed"]),
    startedAt: instantSchema,
    finishedAt: instantSchema.nullable(),
    scheduleId: idSchema.nullable(),
    leaseId: idSchema.nullable(),
    error: automationErrorBodySchema.nullable(),
  })
  .strict()
  .superRefine((run, context) => {
    if (run.status === "running" && run.finishedAt !== null) {
      context.addIssue({ code: "custom", message: "running run cannot be finished", path: ["finishedAt"] })
    }
    if ((run.status === "completed" || run.status === "failed") && run.finishedAt === null) {
      context.addIssue({ code: "custom", message: "closed run requires finishedAt", path: ["finishedAt"] })
    }
  })
