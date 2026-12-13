import type { AutomationAction, AutomationSnapshot } from "@/lib/automation/contracts.ts"
import { Button } from "@/components/ui/button.tsx"
import type { ActionResult } from "./client.ts"
import { EmptyRow, RecordList } from "./record-list.tsx"

export function ImprovementsPanel({
  snapshot,
  busy,
  onAction,
}: {
  readonly snapshot: AutomationSnapshot
  readonly busy: boolean
  readonly onAction: (action: AutomationAction) => Promise<ActionResult>
}) {
  return (
    <RecordList caption="개선">
      <thead>
        <tr>
          <th>초안</th>
          <th>종류</th>
          <th>상태</th>
          <th>이유</th>
          <th>동작</th>
        </tr>
      </thead>
      <tbody>
        {snapshot.improvements.length === 0 ? <EmptyRow cols={5}>제안된 개선이 없습니다.</EmptyRow> : null}
        {snapshot.improvements.map((item) => (
          <tr key={item.id}>
            <th scope="row">{item.articleId}</th>
            <td data-label="종류">출처 개정 반영</td>
            <td data-label="상태">{item.status === "blocked" ? "막힘" : item.status === "applied" ? "적용됨" : "제안"}</td>
            <td data-label="이유">{item.reason}</td>
            <td data-label="동작">
              {item.status === "suggested" ? (
                <Button aria-label="이 개선 적용" disabled={busy} size="compact" type="button" variant="secondary" onClick={() => void onAction({ type: "improvement.apply", improvementId: item.id })}>
                  적용
                </Button>
              ) : "없음"}
            </td>
          </tr>
        ))}
      </tbody>
    </RecordList>
  )
}
