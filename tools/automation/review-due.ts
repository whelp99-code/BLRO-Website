import { existsSync, readFileSync } from "node:fs"
import { dirname, join } from "node:path"

import { z } from "zod"

import { reviewDueSchema, type ReviewDue } from "../../lib/automation/contracts.ts"
import { AutomationError } from "./errors.ts"

const daySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u)
const registrySchema = z.object({
  approvals: z.array(z.object({
    approvalId: z.string().min(3).max(120),
    contentId: z.string().min(3).max(120).optional(),
    evidenceId: z.string().min(3).max(120).optional(),
    claimId: z.string().min(3).max(120).optional(),
    approverRole: z.string().trim().min(1).max(80).optional(),
    evidenceRefs: z.array(z.string().trim().min(1).max(500)).max(16).optional(),
    reviewAt: daySchema,
    expiresAt: daySchema,
  })),
})

type RegistryName = "public-approvals" | "external-evidence"

export function readReviewDue(registryPath: string, now: Date): readonly ReviewDue[] {
  const due = readOne(registryPath, now, "public-approvals")
  const externalPath = join(dirname(registryPath), "external-evidence-approvals.json")
  if (!existsSync(externalPath) || externalPath === registryPath) {
    return due
  }
  return [...due, ...readOne(externalPath, now, "external-evidence")]
}

function readOne(registryPath: string, now: Date, registry: RegistryName): readonly ReviewDue[] {
  let parsed: unknown
  try {
    parsed = JSON.parse(readFileSync(registryPath, "utf8"))
  } catch (error) {
    const message = error instanceof Error ? error.message : "unreadable"
    throw new AutomationError("review-registry-unreadable", message.slice(0, 200))
  }
  const loaded = registrySchema.safeParse(parsed)
  if (!loaded.success) {
    throw new AutomationError("review-registry-unreadable", "approval registry failed schema")
  }
  const observedOn = now.toISOString().slice(0, 10)
  const due: ReviewDue[] = []
  for (const approval of loaded.data.approvals) {
    const contentId = approval.contentId ?? approval.evidenceId
    if (contentId === undefined) {
      throw new AutomationError("review-registry-unreadable", "approval row has no content id")
    }
    const reason = approval.expiresAt < observedOn ? "expired" : approval.reviewAt < observedOn ? "review-date-passed" : undefined
    if (reason === undefined) {
      continue
    }
    due.push(reviewDueSchema.parse({
      approvalId: approval.approvalId,
      contentId,
      registry,
      reviewAt: approval.reviewAt,
      expiresAt: approval.expiresAt,
      observedOn,
      reason,
      writable: false,
      ...(approval.claimId === undefined ? {} : { claimId: approval.claimId }),
      ...(approval.approverRole === undefined ? {} : { approverRole: approval.approverRole }),
      ...(approval.evidenceRefs === undefined ? {} : { evidenceRefs: approval.evidenceRefs }),
    }))
  }
  return due
}
