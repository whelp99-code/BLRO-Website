import { useState, type FormEvent } from "react"
import { automationActionSchema, type AutomationAction, type AutomationSnapshot } from "@/lib/automation/contracts.ts"
import { Button } from "@/components/ui/button.tsx"
import type { ActionResult } from "./client.ts"
import { channelLabel, deliveryKindLabel } from "./copy.ts"
import { DocumentPreview, useOwnedPreview } from "./preview.tsx"
import { EmptyRow, RecordList } from "./record-list.tsx"

export function DeliveryPanel({
  snapshot,
  busy,
  onAction,
  onArtifact,
}: {
  readonly snapshot: AutomationSnapshot
  readonly busy: boolean
  readonly onAction: (action: AutomationAction) => Promise<ActionResult>
  readonly onArtifact: (deliveryId: string) => Promise<string>
}) {
  const [name, setName] = useState("")
  const [channel, setChannel] = useState<"promotion" | "newsletter">("promotion")
  const [issue, setIssue] = useState<string | null>(null)
  const preview = useOwnedPreview()

  async function createCampaign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const parsed = automationActionSchema.safeParse({ type: "campaign.create", name, channel })
    if (!parsed.success) {
      setIssue("캠페인 이름을 확인하세요.")
      return
    }
    setIssue(null)
    const result = await onAction(parsed.data)
    if (!result.ok) {
      setIssue(result.message)
      return
    }
    setName("")
  }

  function openArtifact(deliveryId: string) {
    setIssue(null)
    void preview.load(deliveryId, () => onArtifact(deliveryId))
  }

  return (
    <div className="ops-stack">
      <p>외부 발송이 아닙니다. 자료는 로컬 보관함에만 남습니다.</p>
      <RecordList caption="캠페인">
        <thead>
          <tr><th>이름</th><th>채널</th><th>상태</th><th>동작</th></tr>
        </thead>
        <tbody>
          {snapshot.campaigns.length === 0 ? <EmptyRow cols={4}>캠페인이 없습니다.</EmptyRow> : null}
          {snapshot.campaigns.map((campaign) => (
            <tr key={campaign.id}>
              <th scope="row">{campaign.name}</th>
              <td data-label="채널">{channelLabel(campaign.channel)}</td>
              <td data-label="상태">{campaign.status === "materialized" ? "자료 생성됨" : "초안"}</td>
              <td data-label="동작">
                <Button aria-label={`${campaign.name} 자료 만들기`} disabled={busy} size="compact" type="button" variant="secondary" onClick={() => void onAction({ type: "campaign.materialize", campaignId: campaign.id })}>
                  자료 만들기
                </Button>
              </td>
            </tr>
          ))}
        </tbody>
      </RecordList>
      <form className="ops-form" onSubmit={(event) => void createCampaign(event)}>
        <label className="ops-field">캠페인 이름<input value={name} onChange={(event) => setName(event.target.value)} /></label>
        <label className="ops-field">채널
          <select value={channel} onChange={(event) => setChannel(event.target.value === "newsletter" ? "newsletter" : "promotion")}>
            <option value="promotion">홍보</option>
            <option value="newsletter">소식지</option>
          </select>
        </label>
        <Button disabled={busy} size="compact" type="submit" variant="secondary">캠페인 만들기</Button>
      </form>
      <RecordList caption="보관함">
        <thead>
          <tr><th>종류</th><th>외부 발송</th><th>경로</th><th>동작</th></tr>
        </thead>
        <tbody>
          {snapshot.outbox.length === 0 ? <EmptyRow cols={4}>보관함 자료가 없습니다.</EmptyRow> : null}
          {snapshot.outbox.map((delivery) => (
            <tr key={delivery.id}>
              <th scope="row">{deliveryKindLabel(delivery.kind)}<span className="ops-meta">{delivery.id}</span></th>
              <td data-label="외부 발송">{delivery.status === "suppressed" ? "수신거부로 보류" : "발송 안 함"}</td>
              <td data-label="경로">{delivery.artifactPath}</td>
              <td data-label="동작">
                <Button aria-label={`${deliveryKindLabel(delivery.kind)} 미리보기 ${delivery.artifactPath}`} disabled={busy || delivery.status === "suppressed"} size="compact" type="button" variant="secondary" onClick={() => openArtifact(delivery.id)}>
                  미리보기
                </Button>
              </td>
            </tr>
          ))}
        </tbody>
      </RecordList>
      {issue ? <p role="alert">{issue}</p> : null}
      {preview.state?.phase === "loading" ? <p role="status">자료를 불러오는 중입니다.</p> : null}
      {preview.state?.phase === "failed" ? <p role="alert">{preview.state.message}</p> : null}
      {preview.state?.phase === "ready" ? <DocumentPreview body={preview.state.body} title="자료 미리보기" /> : null}
    </div>
  )
}
