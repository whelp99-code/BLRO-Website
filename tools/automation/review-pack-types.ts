import { z } from "zod"

export const reviewDaySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u).refine((value) => {
  const parsed = new Date(`${value}T00:00:00.000Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}, "impossible calendar date")
const shaSchema = z.string().regex(/^[a-f0-9]{64}$/u)

export const publicApprovalSchema = z.object({
  approvalId: z.string().min(3).max(120),
  contentId: z.string().min(3).max(120),
  claimId: z.string().min(3).max(120),
  approverRole: z.string().min(3).max(80),
  locale: z.enum(["ko", "en"]),
  publicScopes: z.array(z.string().min(3).max(80)).min(1),
  evidenceRefs: z.array(z.string().min(3).max(240)).min(1),
  contentSha256: shaSchema,
  reviewAt: reviewDaySchema,
  expiresAt: reviewDaySchema,
})

export const externalApprovalSchema = z.object({
  approvalId: z.string().min(3).max(120),
  evidenceId: z.string().min(3).max(120),
  approverRole: z.string().min(3).max(80),
  publicScopes: z.array(z.string().min(3).max(80)).min(1),
  evidenceRefs: z.array(z.string().min(3).max(240)).min(1),
  contentSha256: shaSchema,
  reviewAt: reviewDaySchema,
  expiresAt: reviewDaySchema,
})

export const approvalRegistrySchema = z.object({
  approvals: z.array(z.unknown()),
}).strict()

export const caseRecordSchema = z.object({
  approvalRef: z.string().min(3),
  evidenceId: z.string().min(3),
  customer: z.string().min(1),
  productTag: z.string().min(1),
  category: z.string().min(1),
  featured: z.boolean(),
  fact: z.string().min(1),
  sourceTitle: z.string().min(1),
  sourceUrl: z.string().min(8),
  verifiedAt: reviewDaySchema,
}).strict()

export const REVIEW_PACK_ELIGIBILITY = {
  automaticApproval: false,
  eligibleForAutomaticApproval: false,
  renewsDates: false,
  writesRegistry: false,
  writesContent: false,
  publicRelease: false,
} as const

export type ReviewAction =
  | "expired-unpublish"
  | "digest-changed-do-not-renew"
  | "content-missing-do-not-renew"
  | "status-drift-exclude"
  | "claim-drift-do-not-renew"
  | "evidence-unverified-do-not-renew"
  | "evidence-changed-do-not-renew"
  | "scope-drift-do-not-renew"
  | "find-approval-source-or-unpublish"
  | "re-read-planning-range"
  | "reread-official-url-before-any-renewal"
  | "reread-same-url-in-existing-session"

export type EvidenceCheck = {
  readonly ref: string
  readonly kind: "file-range" | "file" | "url" | "token"
  readonly verified: boolean
  readonly detail: string
}

export type ReviewPackRecord = {
  readonly registry: "public-approvals" | "external-evidence"
  readonly approvalId: string
  readonly subjectId: string
  readonly role: string
  readonly claim: string
  readonly reviewAt: string
  readonly expiresAt: string
  readonly observedOn: string
  readonly reason: "review-date-passed" | "expired"
  readonly status: string
  readonly digest: {
    readonly recorded: string
    readonly current: string | null
    readonly drift: "match" | "mismatch" | "unverifiable"
  }
  readonly evidence: readonly EvidenceCheck[]
  readonly links: readonly string[]
  readonly scopeDrift: boolean
  readonly evidenceRefsDrift: boolean
  readonly action: ReviewAction
  readonly eligibleForAutomaticApproval: false
}

export type ReviewPack = {
  readonly kind: "owner-review-pack"
  readonly observedOn: string
  readonly eligibility: typeof REVIEW_PACK_ELIGIBILITY
  readonly counts: {
    readonly duePublic: number
    readonly dueExternal: number
    readonly excludedNotDue: number
  }
  readonly excluded: readonly {
    readonly approvalId: string
    readonly registry: "public-approvals" | "external-evidence"
    readonly reviewAt: string
    readonly expiresAt: string
    readonly reason: "not-due"
  }[]
  readonly records: readonly ReviewPackRecord[]
}

export type PublicApproval = z.infer<typeof publicApprovalSchema>
export type ExternalApproval = z.infer<typeof externalApprovalSchema>
export type CaseRecord = z.infer<typeof caseRecordSchema>

export const ACTION_TEXT = {
  "expired-unpublish": "만료일이 오늘보다 앞입니다. 날짜를 연장하지 말고 공개에서 내리세요.",
  "digest-changed-do-not-renew": "현재 본문 digest가 승인 기록과 다릅니다. 날짜를 고치지 말고, 공개에서 내리거나 내용을 다시 검토한 뒤 새 승인 기록을 만드세요.",
  "content-missing-do-not-renew": "승인 대상 본문이나 사례 레코드를 찾지 못했습니다. 레지스트리 날짜를 바꾸지 마세요.",
  "status-drift-exclude": "콘텐츠 상태가 approved가 아닙니다. 공개 경로에서 빼고 날짜를 바꾸지 마세요.",
  "claim-drift-do-not-renew": "클레임 또는 승인 참조가 현재 기록과 다릅니다. 빠진 승인 참조만으로 날짜를 바꾸지 마세요.",
  "evidence-unverified-do-not-renew": "로컬 근거 파일이 없거나, 줄 범위가 파일 밖이거나, 저장소 밖을 가리킵니다. 그 파일을 열지 않았습니다. 근거를 확인하기 전에는 날짜를 바꾸지 마세요.",
  "evidence-changed-do-not-renew": "승인 기록의 근거 참조와 현재 본문의 근거 참조가 다릅니다. 날짜만 고치지 말고, 어떤 근거가 맞는지 다시 맞춘 뒤에 검토하세요.",
  "scope-drift-do-not-renew": "공개 범위가 website:public와 해당 로캘과 맞지 않습니다. 범위를 확인하기 전에는 검토일이나 만료일을 바꾸지 마세요.",
  "find-approval-source-or-unpublish": "근거가 파일이 아닌 승인 토큰입니다. 승인 원문을 찾거나 공개에서 내리세요. 토큰만으로 날짜를 바꾸지 마세요.",
  "re-read-planning-range": "기획 문서의 줄 범위는 파일 안에 있습니다. 기획 담당자가 그 범위를 다시 읽은 뒤에만 절차대로 검토일을 다루거나 공개에서 내리세요.",
  "reread-official-url-before-any-renewal": "공식 URL은 이 팩이 다시 읽지 않았습니다. 담당자가 페이지 문구를 직접 대조하기 전에는 근거 참조나 날짜를 바꾸지 마세요.",
  "reread-same-url-in-existing-session": "site-owner가 같은 공식 URL을 이미 가진 세션에서 다시 읽을 때까지 갱신하지 마세요. 이 팩은 삭제나 변경의 증거가 아닙니다.",
} as const satisfies Record<ReviewAction, string>
