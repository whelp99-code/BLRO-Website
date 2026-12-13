import type { ReviewDue } from "@/lib/automation/contracts.ts"

export const reviewRegistries = ["public-approvals", "external-evidence"] as const
export const reviewReasons = ["expired", "review-date-passed"] as const

export type ReviewRegistry = (typeof reviewRegistries)[number]
export type ReviewReason = (typeof reviewReasons)[number]

export type ReviewQueueFilter = {
  readonly registry: "all" | ReviewRegistry
  readonly role: string
  readonly kind: "all" | ReviewReason
  readonly keyword: string
}

export const emptyReviewFilter: ReviewQueueFilter = {
  registry: "all",
  role: "all",
  kind: "all",
  keyword: "",
}

const roleLabels = {
  "planning-source-owner": "기획 출처 담당",
  "publication-approver": "공개 승인자",
  "site-owner": "사이트 소유자",
} as const

export function registryLabel(registry: ReviewRegistry): string {
  switch (registry) {
    case "public-approvals":
      return "공개 승인"
    case "external-evidence":
      return "외부 근거"
    default:
      return assertRegistry(registry)
  }
}

export function reasonLabel(reason: ReviewReason): string {
  switch (reason) {
    case "expired":
      return "승인 만료"
    case "review-date-passed":
      return "검토 기한 지남"
    default:
      return assertReason(reason)
  }
}

export function roleLabel(role: string | undefined): string {
  if (role === "planning-source-owner") return roleLabels["planning-source-owner"]
  if (role === "publication-approver") return roleLabels["publication-approver"]
  if (role === "site-owner") return roleLabels["site-owner"]
  if (role === undefined || role.length === 0) return "역할 없음"
  return plain(role)
}

export function lookupListed<T extends string>(value: string, options: readonly T[]): T | undefined {
  return options.find((option) => option === value)
}

export function roleKey(item: ReviewDue): string {
  return item.approverRole ?? "none"
}

export function filterReviewDue(items: readonly ReviewDue[], filter: ReviewQueueFilter): readonly ReviewDue[] {
  const keyword = filter.keyword.trim().toLocaleLowerCase("ko")
  return items.filter((item) => {
    if (filter.registry !== "all" && item.registry !== filter.registry) return false
    if (filter.role !== "all" && roleKey(item) !== filter.role) return false
    if (filter.kind !== "all" && item.reason !== filter.kind) return false
    if (keyword.length === 0) return true
    return searchText(item).toLocaleLowerCase("ko").includes(keyword)
  })
}

export function nextStep(item: ReviewDue): string {
  switch (item.reason) {
    case "expired":
      return "만료일과 공개 범위를 담당자가 별도 승인 경로에서 다시 확인한다. 이 화면에서는 승인하거나 레지스트리를 바꾸지 않는다."
    case "review-date-passed":
      return "검토일이 지났다. 기술 검토자와 공개 승인자가 범위, 검토일, 만료일을 확인한다. 이 화면에서는 승인하거나 레지스트리를 바꾸지 않는다."
    default:
      return assertReason(item.reason)
  }
}

export function claimOrContent(item: ReviewDue): string {
  return item.claimId ?? item.contentId
}

export function formatReviewHandoff(items: readonly ReviewDue[], filter: ReviewQueueFilter): string {
  const header = [
    "검토 자료",
    "범위: 현재 연결된 스냅샷의 필터 결과만. 읽기 전용.",
    `레지스트리: ${filter.registry === "all" ? "전체" : registryLabel(filter.registry)}`,
    `역할: ${filter.role === "all" ? "전체" : roleLabel(filter.role === "none" ? undefined : filter.role)}`,
    `구분: ${filter.kind === "all" ? "전체" : reasonLabel(filter.kind)}`,
    `검색: ${filter.keyword.trim().length === 0 ? "없음" : plain(filter.keyword)}`,
    `건수: ${items.length}`,
    "",
  ]
  const body = items.map((item, index) => {
    const refs = item.evidenceRefs ?? []
    return [
      `${index + 1}. 승인 식별자: ${plain(item.approvalId)}`,
      `주장 또는 콘텐츠: ${plain(claimOrContent(item))}`,
      `콘텐츠 식별자: ${plain(item.contentId)}`,
      `역할: ${roleLabel(item.approverRole)}`,
      `레지스트리: ${registryLabel(item.registry)}`,
      `검토일: ${item.reviewAt}`,
      `만료일: ${item.expiresAt}`,
      `관측일: ${item.observedOn}`,
      `상태: ${reasonLabel(item.reason)}`,
      "쓰기: 읽기 전용",
      `근거: ${refs.length === 0 ? "없음" : refs.map(plain).join(", ")}`,
      `다음 단계: ${nextStep(item)}`,
    ].join("\n")
  })
  return `${header.join("\n")}${body.join("\n\n")}${body.length === 0 ? "" : "\n"}`
}

export function downloadReviewHandoff(filename: string, text: string): void {
  const blob = new Blob([`\uFEFF${text}`], { type: "text/plain;charset=utf-8" })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement("a")
  anchor.href = url
  anchor.download = filename
  anchor.rel = "noopener"
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(url)
}

function searchText(item: ReviewDue): string {
  return [
    item.approvalId,
    item.contentId,
    item.claimId ?? "",
    item.approverRole ?? "",
    roleLabel(item.approverRole),
    registryLabel(item.registry),
    reasonLabel(item.reason),
    ...(item.evidenceRefs ?? []),
  ].join(" ")
}

function plain(value: string): string {
  let out = ""
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0
    out += code <= 31 || code === 127 || char === "<" || char === ">" ? " " : char
  }
  return out.replace(/\s+/gu, " ").trim()
}

function assertRegistry(value: never): never {
  throw new Error(`unknown registry ${String(value)}`)
}

function assertReason(value: never): never {
  throw new Error(`unknown reason ${String(value)}`)
}
