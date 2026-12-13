import { AutomationError } from "./errors.ts"
import { checkRef, externalDigest, readRegistries, type IndexedContent } from "./review-pack-read.ts"
import {
  REVIEW_PACK_ELIGIBILITY,
  reviewDaySchema,
  type ExternalApproval,
  type PublicApproval,
  type ReviewAction,
  type ReviewPack,
  type ReviewPackRecord,
  type CaseRecord,
  type EvidenceCheck,
} from "./review-pack-types.ts"

type DueKind = "review-date-passed" | "expired" | "not-due"

function dueKind(reviewAt: string, expiresAt: string, observedOn: string): DueKind {
  if (expiresAt < observedOn) {
    return "expired"
  }
  if (reviewAt < observedOn) {
    return "review-date-passed"
  }
  return "not-due"
}

function decide(input: {
  readonly reason: "review-date-passed" | "expired"
  readonly role: string
  readonly drift: ReviewPackRecord["digest"]["drift"]
  readonly statusDrift: boolean
  readonly claimDrift: boolean
  readonly scopeDrift: boolean
  readonly evidenceRefsDrift: boolean
  readonly evidence: readonly EvidenceCheck[]
}): ReviewAction {
  const localMissing = input.evidence.some((item) => item.kind !== "url" && item.kind !== "token" && !item.verified)
  const tokenOnly = input.evidence.length > 0 && input.evidence.every((item) => item.kind === "token")
  if (input.reason === "expired") {
    return "expired-unpublish"
  }
  if (input.drift === "mismatch") {
    return "digest-changed-do-not-renew"
  }
  if (input.drift === "unverifiable") {
    return "content-missing-do-not-renew"
  }
  if (input.statusDrift) {
    return "status-drift-exclude"
  }
  if (input.claimDrift) {
    return "claim-drift-do-not-renew"
  }
  if (input.scopeDrift) {
    return "scope-drift-do-not-renew"
  }
  if (input.evidenceRefsDrift) {
    return "evidence-changed-do-not-renew"
  }
  if (tokenOnly) {
    return "find-approval-source-or-unpublish"
  }
  if (localMissing) {
    return "evidence-unverified-do-not-renew"
  }
  if (input.role === "planning-source-owner") {
    return "re-read-planning-range"
  }
  if (input.role === "site-owner") {
    return "reread-same-url-in-existing-session"
  }
  return "reread-official-url-before-any-renewal"
}

function packRecord(input: {
  readonly registry: ReviewPackRecord["registry"]
  readonly approvalId: string
  readonly subjectId: string
  readonly role: string
  readonly claim: string
  readonly reviewAt: string
  readonly expiresAt: string
  readonly observedOn: string
  readonly reason: "review-date-passed" | "expired"
  readonly status: string
  readonly recorded: string
  readonly current: string | null
  readonly statusDrift: boolean
  readonly claimDrift: boolean
  readonly scopeDrift: boolean
  readonly evidenceRefsDrift: boolean
  readonly evidence: readonly EvidenceCheck[]
  readonly links: readonly string[]
}): ReviewPackRecord {
  const drift = input.current === null ? "unverifiable" : input.current === input.recorded ? "match" : "mismatch"
  return {
    registry: input.registry,
    approvalId: input.approvalId,
    subjectId: input.subjectId,
    role: input.role,
    claim: input.claim,
    reviewAt: input.reviewAt,
    expiresAt: input.expiresAt,
    observedOn: input.observedOn,
    reason: input.reason,
    status: input.status,
    digest: { recorded: input.recorded, current: input.current, drift },
    evidence: input.evidence,
    links: input.links,
    scopeDrift: input.scopeDrift,
    evidenceRefsDrift: input.evidenceRefsDrift,
    action: decide({
      reason: input.reason,
      role: input.role,
      drift,
      statusDrift: input.statusDrift,
      claimDrift: input.claimDrift,
      scopeDrift: input.scopeDrift,
      evidenceRefsDrift: input.evidenceRefsDrift,
      evidence: input.evidence,
    }),
    eligibleForAutomaticApproval: false,
  }
}

function sameRefs(left: readonly string[], right: readonly string[]): boolean {
  return [...left].sort().join("\0") === [...right].sort().join("\0")
}

function scopeMatches(scopes: readonly string[], locale: string): boolean {
  return scopes.includes(`website:public:${locale}`)
}

function publicRecord(approval: PublicApproval, observedOn: string, reason: "review-date-passed" | "expired", content: IndexedContent | undefined, repoRoot: string): ReviewPackRecord {
  const evidence = approval.evidenceRefs.map((ref) => checkRef(repoRoot, ref))
  const links = evidence.map((item) => item.ref)
  return packRecord({
    registry: "public-approvals",
    approvalId: approval.approvalId,
    subjectId: approval.contentId,
    role: approval.approverRole,
    claim: approval.claimId,
    reviewAt: approval.reviewAt,
    expiresAt: approval.expiresAt,
    observedOn,
    reason,
    status: content?.status ?? "missing",
    recorded: approval.contentSha256,
    current: content?.digest ?? null,
    statusDrift: content !== undefined && content.status !== "approved",
    claimDrift: content !== undefined && (!content.claimIds.includes(approval.claimId) || !content.approvalRefs.includes(approval.approvalId)),
    scopeDrift: !scopeMatches(approval.publicScopes, approval.locale),
    evidenceRefsDrift: content !== undefined && !sameRefs(content.evidenceRefs, approval.evidenceRefs),
    evidence,
    links: content === undefined ? links : [content.relativePath, ...links],
  })
}

function externalRecord(approval: ExternalApproval, observedOn: string, reason: "review-date-passed" | "expired", record: CaseRecord | undefined, repoRoot: string): ReviewPackRecord {
  const evidence = approval.evidenceRefs.map((ref) => checkRef(repoRoot, ref))
  return packRecord({
    registry: "external-evidence",
    approvalId: approval.approvalId,
    subjectId: approval.evidenceId,
    role: approval.approverRole,
    claim: record?.fact ?? approval.evidenceId,
    reviewAt: approval.reviewAt,
    expiresAt: approval.expiresAt,
    observedOn,
    reason,
    status: record === undefined ? "missing" : "published-record",
    recorded: approval.contentSha256,
    current: record === undefined ? null : externalDigest(record),
    statusDrift: false,
    claimDrift: record !== undefined && record.approvalRef !== approval.approvalId,
    scopeDrift: !approval.publicScopes.some((scope) => scope === "website:public:ko" || scope === "website:public:en"),
    evidenceRefsDrift: record !== undefined && !approval.evidenceRefs.includes(record.sourceUrl),
    evidence,
    links: evidence.map((item) => item.ref),
  })
}

export function buildReviewPack(repoRoot: string, observedOn: string): ReviewPack {
  if (!reviewDaySchema.safeParse(observedOn).success) {
    throw new AutomationError("review-pack-now-invalid", "observed date must be YYYY-MM-DD")
  }
  const loaded = readRegistries(repoRoot)
  const records: ReviewPackRecord[] = []
  const excluded: ReviewPack["excluded"][number][] = []
  for (const approval of loaded.publicApprovals) {
    const kind = dueKind(approval.reviewAt, approval.expiresAt, observedOn)
    if (kind === "not-due") {
      excluded.push({ approvalId: approval.approvalId, registry: "public-approvals", reviewAt: approval.reviewAt, expiresAt: approval.expiresAt, reason: "not-due" })
      continue
    }
    records.push(publicRecord(approval, observedOn, kind, loaded.content.get(approval.contentId), repoRoot))
  }
  for (const approval of loaded.externalApprovals) {
    const kind = dueKind(approval.reviewAt, approval.expiresAt, observedOn)
    if (kind === "not-due") {
      excluded.push({ approvalId: approval.approvalId, registry: "external-evidence", reviewAt: approval.reviewAt, expiresAt: approval.expiresAt, reason: "not-due" })
      continue
    }
    const record = loaded.cases.find((item) => item.evidenceId === approval.evidenceId)
    records.push(externalRecord(approval, observedOn, kind, record, repoRoot))
  }
  records.sort((left, right) => left.approvalId.localeCompare(right.approvalId))
  return {
    kind: "owner-review-pack",
    observedOn,
    eligibility: REVIEW_PACK_ELIGIBILITY,
    counts: {
      duePublic: records.filter((item) => item.registry === "public-approvals").length,
      dueExternal: records.filter((item) => item.registry === "external-evidence").length,
      excludedNotDue: excluded.length,
    },
    excluded,
    records,
  }
}

export { renderReviewPack } from "./review-pack-render.ts"
