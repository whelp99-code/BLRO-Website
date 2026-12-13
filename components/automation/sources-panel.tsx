import { useState, type FormEvent } from "react"
import { sourceInputSchema, type AutomationAction, type AutomationSnapshot, type SourceItem } from "@/lib/automation/contracts.ts"
import { Button } from "@/components/ui/button.tsx"
import type { ActionResult } from "./client.ts"
import { collectionStatusLabel, dash, sourceKindLabel } from "./copy.ts"
import { EmptyRow, RecordList } from "./record-list.tsx"
import { collectionInsight, itemReading, readingLabel } from "./source-draft-insights.ts"

const kinds = ["sitemap", "article-index", "article"] as const
const audiences = ["security", "infrastructure", "engineer", "customer", "partner"] as const

export function SourcesPanel({
  snapshot,
  busy,
  onAction,
}: {
  readonly snapshot: AutomationSnapshot
  readonly busy: boolean
  readonly onAction: (action: AutomationAction) => Promise<ActionResult>
}) {
  const [form, setForm] = useState({ id: "", name: "", kind: "article-index", url: "", enabled: true, audiences: Array.of("security") })
  const [issue, setIssue] = useState<string | null>(null)

  function toggleAudience(audience: string) {
    setForm((current) => {
      const next = current.audiences.includes(audience)
        ? current.audiences.filter((item) => item !== audience)
        : [...current.audiences, audience]
      return { ...current, audiences: next }
    })
  }

  async function addSource(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const parsed = sourceInputSchema.safeParse({
      id: form.id,
      name: form.name,
      kind: form.kind,
      url: form.url,
      enabled: form.enabled,
      audiences: form.audiences,
    })
    if (!parsed.success) {
      setIssue("출처 입력을 확인하세요.")
      return
    }
    setIssue(null)
    const result = await onAction({ type: "source.add", source: parsed.data })
    if (!result.ok) {
      setIssue(result.message)
      return
    }
    setForm({ id: "", name: "", kind: "article-index", url: "", enabled: true, audiences: ["security"] })
  }

  const counts = collectionInsight(snapshot.items)

  return (
    <div className="ops-stack">
      <section aria-label="수집 집계" className="ops-stack">
        <p>이번 저장 상태입니다. 기준이 없으면 신규로 세지 않습니다.</p>
        <dl className="ops-actions">
          <div><dt>수집됨</dt><dd>{counts.collected}</dd></div>
          <div><dt>변화 없음</dt><dd>{counts.unchanged}</dd></div>
          <div><dt>실패</dt><dd>{counts.failed}</dd></div>
          <div><dt>이전 개정과 다름</dt><dd>{counts.changedSinceBaseline}</dd></div>
          <div><dt>기준 없음</dt><dd>{counts.noBaseline}</dd></div>
        </dl>
      </section>
      <RecordList caption="출처">
        <thead>
          <tr>
            <th>이름</th>
            <th>상태</th>
            <th>마지막 수집</th>
            <th>오류</th>
            <th>동작</th>
          </tr>
        </thead>
        <tbody>
          {snapshot.sources.length === 0 ? <EmptyRow cols={5}>등록된 출처가 없습니다.</EmptyRow> : null}
          {snapshot.sources.map((source) => (
            <tr key={source.id}>
              <th scope="row">{source.name}</th>
              <td data-label="상태">{collectionStatusLabel(source.collectionStatus)}<span className="ops-meta">{sourceKindLabel(source.kind)}</span><SourceCount items={snapshot.items} sourceId={source.id} /></td>
              <td data-label="마지막 수집">{dash(source.lastCollectedAt)}</td>
              <td data-label="오류">{source.lastError ? `${source.lastError.code}: ${source.lastError.message}` : "없음"}</td>
              <td data-label="동작">
                <Button aria-label={`${source.name} 수집`} disabled={busy} size="compact" type="button" variant="secondary" onClick={() => void onAction({ type: "source.collect", sourceId: source.id })}>
                  수집
                </Button>
              </td>
            </tr>
          ))}
        </tbody>
      </RecordList>
      <Button disabled={busy} size="compact" type="button" variant="secondary" onClick={() => void onAction({ type: "source.collect" })}>
        전체 수집
      </Button>
      <RecordList caption="수집 항목">
        <thead>
          <tr>
            <th>주소</th>
            <th>상태</th>
            <th>관측일</th>
            <th>오류</th>
            <th>동작</th>
          </tr>
        </thead>
        <tbody>
          {snapshot.items.length === 0 ? <EmptyRow cols={5}>수집된 항목이 없습니다.</EmptyRow> : null}
          {snapshot.items.map((item) => {
            const reading = itemReading(item)
            const baseline = reading === "no-baseline" || reading === "changed" ? readingLabel(reading) : null
            return (
            <tr key={item.id}>
              <th scope="row">{item.title ?? item.url}</th>
              <td data-label="상태">{item.status === "failed" ? "실패" : item.status === "collected" ? "수집됨" : "변화 없음"}{baseline ? <span className="ops-meta">{baseline}</span> : null}</td>
              <td data-label="관측일">{dash(item.observedAt)}</td>
              <td data-label="오류">{item.failure ? `${item.failure.code}: ${item.failure.message}` : "없음"}</td>
              <td data-label="동작">
                {item.status === "collected" && item.kind === "article" ? (
                  <Button aria-label={`${item.title ?? "이 항목"} 초안 만들기`} disabled={busy} size="compact" type="button" variant="secondary" onClick={() => void onAction({ type: "article.generate", sourceItemId: item.id })}>
                    초안 만들기
                  </Button>
                ) : "없음"}
              </td>
            </tr>
            )
          })}
        </tbody>
      </RecordList>
      <form className="ops-form" onSubmit={(event) => void addSource(event)}>
        <label className="ops-field">식별자<input value={form.id} onChange={(event) => setForm({ ...form, id: event.target.value })} /></label>
        <label className="ops-field">이름<input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></label>
        <label className="ops-field">종류
          <select value={form.kind} onChange={(event) => setForm({ ...form, kind: event.target.value })}>
            {kinds.map((kind) => <option key={kind} value={kind}>{sourceKindLabel(kind)}</option>)}
          </select>
        </label>
        <label className="ops-field">주소<input value={form.url} onChange={(event) => setForm({ ...form, url: event.target.value })} /></label>
        <fieldset>
          <legend>독자</legend>
          {audiences.map((audience) => (
            <label key={audience}>
              <input checked={form.audiences.includes(audience)} type="checkbox" onChange={() => toggleAudience(audience)} />
              {audience === "security" ? "보안" : audience === "infrastructure" ? "인프라" : audience === "engineer" ? "엔지니어" : audience === "customer" ? "고객" : "파트너"}
            </label>
          ))}
        </fieldset>
        <Button disabled={busy} size="compact" type="submit" variant="secondary">출처 등록</Button>
        {issue ? <p role="alert">{issue}</p> : null}
      </form>
    </div>
  )
}

function SourceCount({ items, sourceId }: { readonly items: readonly SourceItem[]; readonly sourceId: string }) {
  const counts = collectionInsight(items.filter((item) => item.sourceId === sourceId))
  return <span className="ops-meta">이 출처 수집됨 {counts.collected}, 변화 없음 {counts.unchanged}, 기준 없음 {counts.noBaseline}</span>
}
