import { fireEvent, render, screen, within } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"
import { automationSnapshotSchema, type AutomationSnapshot, type ReviewDue } from "@/lib/automation/contracts.ts"
import { AutomationConsole } from "@/components/automation/console.tsx"
import { ReviewQueue } from "@/components/automation/review-queue.tsx"
import { filterReviewDue, formatReviewHandoff } from "@/components/automation/review-queue-format.ts"
import type { AutomationExchange, AutomationTransport } from "@/components/automation/client.ts"

const expired: ReviewDue = {
  approvalId: "approval-local-expired",
  contentId: "draft-local-expired",
  claimId: "claim-local-expired",
  registry: "public-approvals",
  reviewAt: "2026-11-01",
  expiresAt: "2026-12-01",
  observedOn: "2026-12-13",
  reason: "expired",
  writable: false,
  approverRole: "publication-approver",
  evidenceRefs: ["docs/publishing-approval.md"],
}

const reviewPassed: ReviewDue = {
  approvalId: "approval-local-review",
  contentId: "evidence-local-review",
  registry: "external-evidence",
  reviewAt: "2026-11-18",
  expiresAt: "2027-08-18",
  observedOn: "2026-12-13",
  reason: "review-date-passed",
  writable: false,
  approverRole: "site-owner",
  evidenceRefs: ["docs/sangfor-korea-case-evidence.md"],
}

function snapshot(reviewDue: readonly ReviewDue[]): AutomationSnapshot {
  return automationSnapshotSchema.parse({
    mode: "local",
    publishingEnabled: false,
    externalSendingEnabled: false,
    sources: [],
    items: [],
    articles: [],
    improvements: [],
    campaigns: [],
    subscribers: [],
    outbox: [],
    schedules: [],
    runs: [],
    reviewDue,
  })
}

function queue() {
  return within(screen.getByRole("region", { name: "검토 대기" }))
}

describe("ReviewQueue", () => {
  it("keeps an accessible caption and an empty state", () => {
    render(<ReviewQueue items={[]} />)
    expect(queue().getByRole("table", { name: "검토 기한" })).toBeVisible()
    expect(queue().getByText("넘긴 검토가 없습니다.")).toBeVisible()
    expect(queue().queryByRole("button", { name: "승인" })).not.toBeInTheDocument()
    expect(queue().queryByRole("link")).not.toBeInTheDocument()
  })

  it("exports only the filtered subset and does not write", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch")
    const createUrl = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:review-material")
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined)
    const writeText = vi.fn(() => Promise.resolve())
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } })
    render(<ReviewQueue items={[expired, reviewPassed]} />)
    fireEvent.change(queue().getByRole("combobox", { name: "레지스트리" }), { target: { value: "public-approvals" } })
    fireEvent.change(queue().getByRole("combobox", { name: "역할" }), { target: { value: "publication-approver" } })
    fireEvent.change(queue().getByRole("combobox", { name: "구분" }), { target: { value: "expired" } })
    fireEvent.change(queue().getByRole("textbox", { name: "검색" }), { target: { value: "claim-local-expired" } })
    expect(queue().getByRole("row", { name: /draft-local-expired/u })).toBeVisible()
    expect(queue().queryByRole("row", { name: /evidence-local-review/u })).not.toBeInTheDocument()
    expect(queue().getByText("읽기 전용")).toBeVisible()
    const handoff = queue().getByLabelText("필터된 검토 자료").textContent ?? ""
    expect(handoff).toContain("approval-local-expired")
    expect(handoff).toContain("claim-local-expired")
    expect(handoff).toContain("공개 승인자")
    expect(handoff).toContain("docs/publishing-approval.md")
    expect(handoff).not.toContain("approval-local-review")
    expect(handoff).not.toContain("http://")
    expect(handoff).not.toContain("<a")
    fireEvent.click(queue().getByRole("button", { name: "자세히" }))
    expect(queue().getByText("approval-local-expired")).toBeVisible()
    expect(queue().queryByRole("link")).not.toBeInTheDocument()
    fireEvent.click(queue().getByRole("button", { name: "검토 자료 복사" }))
    expect(await queue().findByText("검토 자료를 복사했습니다.")).toBeVisible()
    expect(writeText).toHaveBeenCalledWith(handoff)
    fireEvent.change(queue().getByRole("textbox", { name: "검색" }), { target: { value: "다른-검색" } })
    expect(queue().queryByText("검토 자료를 복사했습니다.")).not.toBeInTheDocument()
    fireEvent.change(queue().getByRole("textbox", { name: "검색" }), { target: { value: "claim-local-expired" } })
    fireEvent.click(queue().getByRole("button", { name: "검토 자료 내려받기" }))
    expect(createUrl).toHaveBeenCalledOnce()
    const downloaded = createUrl.mock.calls[0]?.[0]
    if (!(downloaded instanceof Blob)) throw new Error("download did not receive a blob")
    expect(await downloaded.text()).toContain("claim-local-expired")
    expect(await downloaded.text()).not.toContain("approval-local-review")
    expect(fetchSpy).not.toHaveBeenCalled()
    fetchSpy.mockRestore()
    vi.restoreAllMocks()
  })
})

describe("ReviewQueue copy failures", () => {
  it("points to download when clipboard is missing", async () => {
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: undefined })
    render(<ReviewQueue items={[expired]} />)
    fireEvent.click(queue().getByRole("button", { name: "검토 자료 복사" }))
    expect(await queue().findByRole("alert")).toHaveTextContent("검토 자료 내려받기")
    expect(queue().queryByText("검토 자료를 복사했습니다.")).not.toBeInTheDocument()
  })

  it("points to download when writeText rejects", async () => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: () => Promise.reject(new Error("denied")) },
    })
    render(<ReviewQueue items={[expired]} />)
    fireEvent.click(queue().getByRole("button", { name: "검토 자료 복사" }))
    expect(await queue().findByRole("alert")).toHaveTextContent("복사에 실패했습니다.")
  })
})

describe("filterReviewDue", () => {
  it("keeps only the registry, role, reason, and keyword that match", () => {
    const matched = filterReviewDue([expired, reviewPassed], {
      registry: "external-evidence",
      role: "site-owner",
      kind: "review-date-passed",
      keyword: "sangfor",
    })
    expect(matched.map((item) => item.approvalId)).toEqual(["approval-local-review"])
    expect(formatReviewHandoff(matched, {
      registry: "external-evidence",
      role: "site-owner",
      kind: "review-date-passed",
      keyword: "sangfor",
    })).not.toContain("approval-local-expired")
  })
})

describe("AutomationConsole review queue", () => {
  it("shows the queue from the connected snapshot without a write", async () => {
    const calls: AutomationExchange[] = []
    const client: AutomationTransport = {
      async exchange(request) {
        calls.push(request)
        return { status: 200, body: JSON.stringify(snapshot([expired])) }
      },
    }
    render(<AutomationConsole transport={client} />)
    fireEvent.change(screen.getByRole("textbox", { name: "루프백 주소" }), { target: { value: "http://127.0.0.1:4390" } })
    fireEvent.change(screen.getByLabelText("인증 키"), { target: { value: "local-test-key" } })
    fireEvent.click(screen.getByRole("button", { name: "연결" }))
    fireEvent.click(await screen.findByRole("tab", { name: "일정" }))
    expect(await queue().findByText("draft-local-expired")).toBeVisible()
    expect(queue().queryByRole("button", { name: "승인" })).not.toBeInTheDocument()
    expect(calls.every((call) => call.method === "GET" && call.url.endsWith("/api/automation/state"))).toBe(true)
    expect(calls.some((call) => call.url.includes("local-test-key"))).toBe(false)
  })
})
