import { useState } from "react"
import { articleEditSchema, type Article, type AutomationAction, type AutomationSnapshot, type SourceItem } from "@/lib/automation/contracts.ts"
import { Button } from "@/components/ui/button.tsx"
import type { ActionResult } from "./client.ts"
import { asClientError } from "./errors.ts"
import { DocumentPreview, downloadDocument, useOwnedPreview } from "./preview.tsx"
import { EmptyRow, RecordList } from "./record-list.tsx"
import { draftFlagLabel, draftFlags } from "./source-draft-insights.ts"

export function ArticlesPanel({
  snapshot,
  busy,
  onAction,
  onPreview,
  onExportMdx,
}: {
  readonly snapshot: AutomationSnapshot
  readonly busy: boolean
  readonly onAction: (action: AutomationAction) => Promise<ActionResult>
  readonly onPreview: (articleId: string) => Promise<string>
  readonly onExportMdx: (articleId: string) => Promise<string>
}) {
  const [selected, setSelected] = useState<string | null>(null)
  const article = snapshot.articles.find((item) => item.id === selected) ?? null
  const linked = article === null ? undefined : snapshot.items.find((item) => item.id === article.sourceItemId)
  return (
    <div className="ops-stack">
      <RecordList caption="초안">
        <thead>
          <tr>
            <th>제목</th>
            <th>상태</th>
            <th>근거</th>
            <th>개정</th>
            <th>동작</th>
          </tr>
        </thead>
        <tbody>
          {snapshot.articles.length === 0 ? <EmptyRow cols={5}>초안이 없습니다.</EmptyRow> : null}
          {snapshot.articles.map((item) => (
            <tr key={item.id}>
              <th scope="row">{item.title}</th>
              <td data-label="상태">{item.status === "review" ? "로컬 검토" : "초안"}</td>
              <td data-label="근거"><DraftProvenance article={item} item={snapshot.items.find((sourceItem) => sourceItem.id === item.sourceItemId)} /></td>
              <td data-label="개정">{item.revision}</td>
              <td data-label="동작">
                <Button aria-label={`${item.title} 편집`} disabled={busy} size="compact" type="button" variant="secondary" onClick={() => setSelected(item.id)}>
                  편집
                </Button>
              </td>
            </tr>
          ))}
        </tbody>
      </RecordList>
      {article ? <ArticleEditor key={article.id} article={article} busy={busy} linked={linked} onAction={onAction} onExportMdx={onExportMdx} onPreview={onPreview} /> : null}
    </div>
  )
}

function ArticleEditor({
  article,
  linked,
  busy,
  onAction,
  onPreview,
  onExportMdx,
}: {
  readonly article: Article
  readonly linked: SourceItem | undefined
  readonly busy: boolean
  readonly onAction: (action: AutomationAction) => Promise<ActionResult>
  readonly onPreview: (articleId: string) => Promise<string>
  readonly onExportMdx: (articleId: string) => Promise<string>
}) {
  const [title, setTitle] = useState(article.title)
  const [summary, setSummary] = useState(article.summary)
  const [checklist, setChecklist] = useState(article.checklist.join("\n"))
  const [limits, setLimits] = useState(article.limits.join("\n"))
  const [issue, setIssue] = useState<string | null>(null)
  const preview = useOwnedPreview()

  async function save() {
    const parsed = articleEditSchema.safeParse({
      articleId: article.id,
      title,
      summary,
      checklist: checklist.split("\n").map((line) => line.trim()).filter((line) => line.length > 0),
      limits: limits.split("\n").map((line) => line.trim()).filter((line) => line.length > 0),
    })
    if (!parsed.success) {
      setIssue("초안 입력을 확인하세요.")
      return
    }
    setIssue(null)
    const result = await onAction({ type: "article.edit", edit: parsed.data })
    if (!result.ok) setIssue(result.message)
  }

  async function publish() {
    setIssue(null)
    const result = await onAction({ type: "article.publishLocal", articleId: article.id })
    if (!result.ok) setIssue(result.message)
  }

  async function exportMdx() {
    setIssue(null)
    try {
      const body = await onExportMdx(article.id)
      downloadDocument(`${article.id}.mdx`, body, "text/markdown")
    } catch (error) {
      setIssue(asClientError(error).message)
    }
  }

  return (
    <form className="ops-form ops-editor" key={article.id} onSubmit={(event) => { event.preventDefault(); void save() }}>
      <label className="ops-field">제목<input value={title} onChange={(event) => setTitle(event.target.value)} /></label>
      <label className="ops-field">요약<textarea value={summary} onChange={(event) => setSummary(event.target.value)} /></label>
      <label className="ops-field">확인 항목<textarea value={checklist} onChange={(event) => setChecklist(event.target.value)} /></label>
      <label className="ops-field">한계<textarea value={limits} onChange={(event) => setLimits(event.target.value)} /></label>
      <div className="ops-actions">
        <Button disabled={busy} size="compact" type="submit" variant="secondary">초안 저장</Button>
        <Button disabled={busy} size="compact" type="button" variant="secondary" onClick={() => void publish()}>
          로컬 미리보기 갱신
        </Button>
        <Button disabled={busy} size="compact" type="button" variant="secondary" onClick={() => void preview.load(article.id, () => onPreview(article.id))}>미리보기 불러오기</Button>
        {article.status === "review" ? <Button disabled={busy} size="compact" type="button" variant="secondary" onClick={() => void exportMdx()}>MDX 내보내기</Button> : null}
      </div>
      <DraftProvenance article={article} item={linked} />
      <p className="ops-meta">식별자 {article.id}</p>
      {issue ? <p role="alert">{issue}</p> : null}
      {preview.state?.phase === "loading" ? <p role="status">미리보기를 불러오는 중입니다.</p> : null}
      {preview.state?.phase === "failed" ? <p role="alert">{preview.state.message}</p> : null}
      {preview.state?.phase === "ready" ? <DocumentPreview body={preview.state.body} title={article.title} /> : null}
    </form>
  )
}

function DraftProvenance({ article, item }: { readonly article: Article; readonly item: SourceItem | undefined }) {
  const flags = draftFlags(article, item)
  return (
    <div className="ops-stack">
      <div aria-label={`${article.id} 근거`} role="group">
        <ul>
          {flags.length === 0 ? <li>관측일이 있습니다.</li> : flags.map((flag) => <li data-flag={flag} key={flag}>{draftFlagLabel(flag, article, item)}</li>)}
        </ul>
        <data value={article.attribution.observedAt ?? "none"}>{article.attribution.observedAt ?? "없음"}</data>
      </div>
      <span className="ops-meta">{article.attribution.sourceUrl}</span>
    </div>
  )
}
