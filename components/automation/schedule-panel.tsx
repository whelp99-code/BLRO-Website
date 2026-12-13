import { useState, type FormEvent } from "react"
import { automationActionSchema, type AutomationAction, type AutomationSnapshot } from "@/lib/automation/contracts.ts"
import { Button } from "@/components/ui/button.tsx"
import type { ActionResult } from "./client.ts"
import { dash, leaseLabel, runLabel } from "./copy.ts"
import { EmptyRow, RecordList } from "./record-list.tsx"
import { formatScheduleDueKst, parseScheduleDue, scheduleDueGuidance, scheduleDueIssue } from "./schedule-time.ts"

export function SchedulePanel({
  snapshot,
  busy,
  onAction,
}: {
  readonly snapshot: AutomationSnapshot
  readonly busy: boolean
  readonly onAction: (action: AutomationAction) => Promise<ActionResult>
}) {
  const [id, setId] = useState("")
  const [intervalMs, setIntervalMs] = useState("3600000")
  const [enabled, setEnabled] = useState(true)
  const [nextDueAt, setNextDueAt] = useState("")
  const [issue, setIssue] = useState<string | null>(null)
  const duePreview = parseScheduleDue(nextDueAt)

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const due = parseScheduleDue(nextDueAt)
    if (!due.ok) {
      setIssue(scheduleDueIssue(due.reason))
      return
    }
    const parsed = automationActionSchema.safeParse({
      type: "schedule.configure",
      id,
      intervalMs: Number(intervalMs),
      enabled,
      nextDueAt: due.utc,
    })
    if (!parsed.success) {
      setIssue("일정 입력을 확인하세요.")
      return
    }
    setIssue(null)
    const result = await onAction(parsed.data)
    if (!result.ok) setIssue(result.message)
  }

  return (
    <div className="ops-stack">
      <RecordList caption="일정">
        <thead>
          <tr><th>식별자</th><th>간격</th><th>다음 시각</th><th>점유</th></tr>
        </thead>
        <tbody>
          {snapshot.schedules.length === 0 ? <EmptyRow cols={4}>저장된 일정이 없습니다.</EmptyRow> : null}
          {snapshot.schedules.map((schedule) => (
            <tr key={schedule.id}>
              <th scope="row">{schedule.id}</th>
              <td data-label="간격">{schedule.intervalMs} ms</td>
              <td data-label="다음 시각">{formatScheduleDueKst(schedule.nextDueAt)}</td>
              <td data-label="점유">{leaseLabel(schedule)}</td>
            </tr>
          ))}
        </tbody>
      </RecordList>
      <form className="ops-form" onSubmit={(event) => void save(event)}>
        <label className="ops-field">일정 식별자<input value={id} onChange={(event) => setId(event.target.value)} /></label>
        <label className="ops-field">간격(ms)<input inputMode="numeric" value={intervalMs} onChange={(event) => setIntervalMs(event.target.value)} /></label>
        <label className="ops-field" htmlFor="schedule-next-due">다음 시각
          <input
            id="schedule-next-due"
            aria-describedby="schedule-due-guidance"
            aria-invalid={issue !== null}
            placeholder="YYYY-MM-DDTHH:mm:ss+09:00"
            value={nextDueAt}
            onChange={(event) => setNextDueAt(event.target.value)}
          />
        </label>
        <p id="schedule-due-guidance">{scheduleDueGuidance}</p>
        {duePreview.ok ? <p role="status">한국 시간 다음 실행 {formatScheduleDueKst(duePreview.utc)}</p> : null}
        <label><input checked={enabled} type="checkbox" onChange={(event) => setEnabled(event.target.checked)} />사용</label>
        <Button disabled={busy} size="compact" type="submit" variant="secondary">일정 저장</Button>
        {issue ? <p role="alert">{issue}</p> : null}
      </form>
      <Button disabled={busy} size="compact" type="button" variant="secondary" onClick={() => void onAction({ type: "tick.due" })}>
        기한 도래 실행
      </Button>
      <RecordList caption="실행 기록">
        <thead>
          <tr><th>식별자</th><th>종류</th><th>상태</th><th>시작</th><th>결과</th></tr>
        </thead>
        <tbody>
          {snapshot.runs.length === 0 ? <EmptyRow cols={5}>실행 기록이 없습니다.</EmptyRow> : null}
          {snapshot.runs.map((run) => (
            <tr key={run.id}>
              <th scope="row">{run.id}</th>
              <td data-label="종류">{run.kind === "tick" ? "예약 실행" : "직접 실행"}</td>
              <td data-label="상태">{runLabel(run)}</td>
              <td data-label="시작">{run.startedAt}</td>
              <td data-label="결과">{run.error ? `${run.error.code}: ${run.error.message}` : dash(run.finishedAt)}</td>
            </tr>
          ))}
        </tbody>
      </RecordList>
    </div>
  )
}
