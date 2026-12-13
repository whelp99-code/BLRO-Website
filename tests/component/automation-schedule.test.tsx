import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { automationSnapshotSchema, type AutomationAction, type AutomationSnapshot } from "@/lib/automation/contracts.ts"
import { SchedulePanel } from "@/components/automation/schedule-panel.tsx"
import { parseScheduleDue } from "@/components/automation/schedule-time.ts"

const OFFSET_EXAMPLE = "2026-12-13T14:00:00+09:00"
const EQUIVALENT_UTC = "2026-12-13T05:00:00.000Z"

function snapshot(): AutomationSnapshot {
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
    schedules: [{
      id: "sched-local-1",
      intervalMs: 3_600_000,
      enabled: true,
      nextDueAt: EQUIVALENT_UTC,
      lease: null,
    }],
    runs: [],
    reviewDue: [{
      approvalId: "approval-local-1",
      contentId: "draft-local-01",
      registry: "public-approvals",
      reviewAt: "2026-12-01",
      expiresAt: "2026-12-01",
      observedOn: "2026-12-13",
      reason: "expired",
      writable: false,
    }],
  })
}

function harness() {
  const calls: AutomationAction[] = []
  render(
    <SchedulePanel
      busy={false}
      snapshot={snapshot()}
      onAction={(action) => {
        calls.push(action)
        return Promise.resolve({ ok: true })
      }}
    />,
  )
  return calls
}

function fillDue(value: string) {
  fireEvent.change(screen.getByRole("textbox", { name: "일정 식별자" }), { target: { value: "sched-local-2" } })
  fireEvent.change(screen.getByRole("textbox", { name: "다음 시각" }), { target: { value } })
  fireEvent.click(screen.getByRole("button", { name: "일정 저장" }))
}

describe("parseScheduleDue", () => {
  it("treats the +09:00 example and Z as the same UTC instant", () => {
    expect(parseScheduleDue(OFFSET_EXAMPLE)).toEqual({ ok: true, utc: EQUIVALENT_UTC })
    expect(parseScheduleDue("2026-12-13T05:00:00Z")).toEqual({ ok: true, utc: EQUIVALENT_UTC })
    expect(parseScheduleDue(EQUIVALENT_UTC)).toEqual({ ok: true, utc: EQUIVALENT_UTC })
  })

  it("rejects a date-only value, an unzoned time, and a day that does not exist", () => {
    expect(parseScheduleDue("2026-12-13")).toEqual({ ok: false, reason: "date-only" })
    expect(parseScheduleDue("2026-12-13T14:00:00")).toEqual({ ok: false, reason: "unzoned" })
    expect(parseScheduleDue("2026-02-31T14:00:00+09:00")).toEqual({ ok: false, reason: "impossible" })
    expect(parseScheduleDue("2026-02-31T05:00:00Z")).toEqual({ ok: false, reason: "impossible" })
  })
})

describe("SchedulePanel", () => {
  it("submits offset and Z inputs as the same persisted UTC instant", () => {
    const calls = harness()
    fillDue(OFFSET_EXAMPLE)
    fillDue("2026-12-13T05:00:00Z")
    expect(calls.map((action) => action.type === "schedule.configure" ? action.nextDueAt : null)).toEqual([
      EQUIVALENT_UTC,
      EQUIVALENT_UTC,
    ])
  })

  it("does not submit a date-only value or an unzoned time", () => {
    const calls = harness()
    fillDue("2026-12-13")
    expect(screen.getByRole("alert")).toBeVisible()
    fillDue("2026-12-13T14:00:00")
    expect(screen.getByRole("alert")).toBeVisible()
    fillDue("2026-02-31T14:00:00+09:00")
    expect(screen.getByRole("alert")).toBeVisible()
    expect(calls).toEqual([])
  })

  it("names the time field with Korean guidance and shows the stored due in KST", () => {
    harness()
    const field = screen.getByRole("textbox", { name: "다음 시각" })
    const guidanceId = field.getAttribute("aria-describedby")
    expect(guidanceId).toBeTruthy()
    const guidance = document.getElementById(guidanceId ?? "")
    expect(guidance?.textContent).toContain(OFFSET_EXAMPLE)
    expect(guidance?.textContent).toContain("Z")
    expect(screen.getByRole("row", { name: /sched-local-1/u })).toHaveTextContent("2026-12-13T14:00:00+09:00")
    expect(screen.queryByRole("table", { name: "검토 기한" })).not.toBeInTheDocument()
  })
})
