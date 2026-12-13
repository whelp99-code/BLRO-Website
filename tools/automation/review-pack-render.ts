import { ACTION_TEXT, type ReviewPack } from "./review-pack-types.ts"

export function renderReviewPack(pack: ReviewPack): string {
  const lines = [
    "# 오너 검토 팩",
    "",
    "이 문서는 검토 준비 자료다. 승인, 날짜 갱신, 레지스트리 수정, 전송, 배포가 아니다.",
    "",
    `observedOn: ${pack.observedOn}`,
    "eligibleForAutomaticApproval: false",
    "automaticApproval: false",
    "renewsDates: false",
    "writesRegistry: false",
    "publicRelease: false",
    "",
    `공개 승인 검토 대상: ${pack.counts.duePublic}건`,
    `외부 근거 검토 대상: ${pack.counts.dueExternal}건`,
    `아직 기한이 남지 않아 뺀 항목: ${pack.counts.excludedNotDue}건`,
    "",
  ]
  for (const record of pack.records) {
    lines.push(`## ${record.approvalId}`, "")
    lines.push(`- 담당 역할: ${record.role}`)
    lines.push(`- 클레임: ${record.claim}`)
    lines.push(`- 레지스트리: ${record.registry}`)
    lines.push(`- 검토일: ${record.reviewAt}`)
    lines.push(`- 만료일: ${record.expiresAt}`)
    lines.push(`- 기한 상태: ${record.reason}`)
    lines.push(`- 현재 상태: ${record.status}`)
    lines.push(`- digest: ${record.digest.drift}`)
    lines.push(`- 권장 조치: ${record.action}`)
    lines.push("- 자동 승인 가능: 아니오")
    lines.push(`- 담당자에게: ${ACTION_TEXT[record.action]}`)
    for (const link of record.links) {
      lines.push(`- 링크: ${link}`)
    }
    for (const item of record.evidence) {
      const state = item.verified ? "확인함" : "확인하지 못함"
      lines.push(`- 근거: ${state} (${item.detail}) ${item.ref}`)
    }
    lines.push("")
  }
  return `${lines.join("\n")}\n`
}
