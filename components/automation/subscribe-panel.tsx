import { useState, type FormEvent } from "react"
import { automationActionSchema, type AutomationAction, type AutomationSnapshot } from "@/lib/automation/contracts.ts"
import { Button } from "@/components/ui/button.tsx"
import type { ActionResult } from "./client.ts"
import { subscriberStatusLabel } from "./copy.ts"
import { EmptyRow, RecordList } from "./record-list.tsx"

export function SubscribePanel({
  snapshot,
  busy,
  onAction,
}: {
  readonly snapshot: AutomationSnapshot
  readonly busy: boolean
  readonly onAction: (action: AutomationAction) => Promise<ActionResult>
}) {
  const [email, setEmail] = useState("")
  const [advertising, setAdvertising] = useState(false)
  const [privacy, setPrivacy] = useState(false)
  const [night, setNight] = useState(false)
  const [issue, setIssue] = useState<string | null>(null)

  async function request(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const parsed = automationActionSchema.safeParse({
      type: "subscription.request",
      email,
      consent: { advertising, privacy, night },
    })
    if (!parsed.success) {
      setIssue("구독 요청 입력을 확인하세요.")
      return
    }
    setIssue(null)
    const result = await onAction(parsed.data)
    if (!result.ok) setIssue(result.message)
  }

  return (
    <div className="ops-stack">
      <p>확인은 받은 링크에서만 됩니다. 이 화면은 구독을 확정하지 않습니다.</p>
      <RecordList caption="구독 요약">
        <thead>
          <tr><th>식별자</th><th>상태</th><th>연락 해시</th></tr>
        </thead>
        <tbody>
          {snapshot.subscribers.length === 0 ? <EmptyRow cols={3}>구독 요청이 없습니다.</EmptyRow> : null}
          {snapshot.subscribers.map((subscriber) => (
            <tr key={subscriber.id}>
              <th scope="row">{subscriber.id}</th>
              <td data-label="상태">{subscriberStatusLabel(subscriber.status)}</td>
              <td data-label="연락 해시">{subscriber.contactHash}</td>
            </tr>
          ))}
        </tbody>
      </RecordList>
      <form className="ops-form" onSubmit={(event) => void request(event)}>
        <label className="ops-field">이메일<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} /></label>
        <label><input checked={advertising} type="checkbox" onChange={(event) => setAdvertising(event.target.checked)} />광고 수신</label>
        <label><input checked={privacy} type="checkbox" onChange={(event) => setPrivacy(event.target.checked)} />개인정보</label>
        <label><input checked={night} type="checkbox" onChange={(event) => setNight(event.target.checked)} />야간 수신</label>
        <Button disabled={busy} size="compact" type="submit" variant="secondary">구독 요청</Button>
        {issue ? <p role="alert">{issue}</p> : null}
      </form>
    </div>
  )
}
