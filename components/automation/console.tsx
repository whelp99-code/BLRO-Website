"use client"

import { useRef, useState, type KeyboardEvent } from "react"
import type { AutomationAction, AutomationSnapshot } from "@/lib/automation/contracts.ts"
import { Button } from "@/components/ui/button.tsx"
import { ArticlesPanel } from "./articles-panel.tsx"
import { fetchTransport, readAutomationDocument, readAutomationState, submitAutomationAction, type ActionResult, type AutomationTransport } from "./client.ts"
import { parseBearer, parseLoopbackOrigin, type AutomationSession } from "./connection.ts"
import { actionLabel, modeLine, outcomeNotice } from "./copy.ts"
import { asClientError, assertNever } from "./errors.ts"
import { DeliveryPanel } from "./delivery-panel.tsx"
import { ImprovementsPanel } from "./improvements-panel.tsx"
import { initialConsoleModel, reduceConsole, type ConsoleEvent, type ConsoleModel } from "./model.ts"
import { ReviewQueue } from "./review-queue.tsx"
import { SchedulePanel } from "./schedule-panel.tsx"
import { SourcesPanel } from "./sources-panel.tsx"
import { SubscribePanel } from "./subscribe-panel.tsx"

const sections = [
  ["sources", "출처"],
  ["articles", "초안"],
  ["improvements", "개선"],
  ["delivery", "캠페인"],
  ["schedule", "일정"],
  ["subscribe", "구독"],
] as const

type SectionId = (typeof sections)[number][0]

export function AutomationConsole({ transport = fetchTransport() }: { readonly transport?: AutomationTransport }) {
  const [origin, setOrigin] = useState("http://127.0.0.1:4390")
  const [token, setToken] = useState("")
  const [section, setSection] = useState<SectionId>("sources")
  const [model, setModel] = useState<ConsoleModel>(initialConsoleModel)
  const session = useRef<AutomationSession | null>(null)
  const requestId = useRef(0)
  const lane = useRef<"read" | "write" | null>(null)
  const modelRef = useRef(model)
  const [retryAction, setRetryAction] = useState<AutomationAction | null>(null)

  function apply(event: ConsoleEvent) {
    const next = reduceConsole(modelRef.current, event)
    modelRef.current = next
    setModel(next)
  }

  function start(nextLane: "read" | "write", label = "", resetSnapshot = false): number | null {
    if (lane.current === "write" || (nextLane === "write" && lane.current !== null)) return null
    const id = requestId.current + 1
    requestId.current = id
    lane.current = nextLane
    apply(nextLane === "read" ? { type: "read-began", requestId: id, resetSnapshot } : { type: "write-began", requestId: id, label })
    return id
  }

  function finish(id: number) {
    if (requestId.current === id) lane.current = null
  }

  async function connect() {
    let next: AutomationSession
    try {
      next = { origin: parseLoopbackOrigin(origin), token: parseBearer(token) }
    } catch (error) {
      const clientError = asClientError(error)
      apply({ type: "local-failed", code: clientError.code, message: clientError.message })
      return
    }
    const current = session.current
    const changed = current === null || current.origin !== next.origin || current.token !== next.token
    if (changed) session.current = null
    const id = start("read", "", changed)
    if (id === null) return
    try {
      const loaded = await readAutomationState(next, transport)
      if (requestId.current !== id) return
      session.current = next
      apply({ type: "read-settled", requestId: id, snapshot: loaded })
    } catch (error) {
      const clientError = asClientError(error)
      apply({ type: "read-failed", requestId: id, code: clientError.code, message: clientError.message })
    } finally {
      finish(id)
    }
  }

  async function submit(action: AutomationAction): Promise<ActionResult> {
    if (session.current === null) return { ok: false, message: "먼저 연결하세요." }
    const id = start("write", actionLabel(action))
    if (id === null) return { ok: false, message: "이미 실행 중입니다." }
    setRetryAction(action)
    const active = session.current
    try {
      const previous = modelRef.current.snapshot
      const loaded = await submitAutomationAction(active, transport, action)
      if (requestId.current !== id || session.current !== active) return { ok: false, message: "이전 연결의 응답은 반영하지 않았습니다." }
      apply({ type: "write-settled", requestId: id, snapshot: loaded, notice: outcomeNotice(previous, loaded, action) })
      return { ok: true }
    } catch (error) {
      const clientError = asClientError(error)
      apply({ type: "write-failed", requestId: id, code: clientError.code, message: clientError.message })
      return { ok: false, message: clientError.message }
    } finally {
      finish(id)
    }
  }

  async function readPath(path: string) {
    if (session.current === null) throw asClientError(new Error("missing session"))
    return readAutomationDocument(session.current, transport, path)
  }

  const tabRefs = useRef<Partial<Record<SectionId, HTMLButtonElement | null>>>({})

  function moveTab(event: KeyboardEvent<HTMLDivElement>) {
    const index = sections.findIndex(([id]) => id === section)
    const nextIndex = event.key === "ArrowRight" ? index + 1 : event.key === "ArrowLeft" ? index - 1 : event.key === "Home" ? 0 : event.key === "End" ? sections.length - 1 : null
    if (nextIndex === null || index < 0) return
    event.preventDefault()
    const next = sections[(nextIndex + sections.length) % sections.length]
    if (!next) return
    setSection(next[0])
    tabRefs.current[next[0]]?.focus()
  }

  const busy = model.phase.kind === "reading" || model.phase.kind === "writing"
  const failed = model.phase.kind === "failed" ? model.phase : null
  const held = failed?.code === "held"

  return (
    <section className="ops" aria-labelledby="automation-heading">
      <header className="ops-bar">
        <div>
          <h1 id="automation-heading">자동화 운영</h1>
          <p>{model.snapshot ? modeLine(model.snapshot.publishingEnabled, model.snapshot.externalSendingEnabled) : "연결 후에 자료를 확인합니다."}</p>
        </div>
        <Button disabled={model.snapshot === null || busy} loading={model.phase.kind === "writing" && model.phase.label === "자동화 실행"} loadingLabel="자동화 실행 중" type="button" onClick={() => void submit({ type: "pipeline.run" })}>
          자동화 실행
        </Button>
      </header>
      <form className="ops-form" onSubmit={(event) => { event.preventDefault(); void connect() }}>
        <label className="ops-field">루프백 주소<input name="origin" value={origin} onChange={(event) => setOrigin(event.target.value)} /></label>
        <label className="ops-field">인증 키<input autoComplete="off" name="bearer" type="password" value={token} onChange={(event) => setToken(event.target.value)} /></label>
        <Button disabled={model.phase.kind === "writing"} size="compact" type="submit" variant="secondary">{model.snapshot ? "다시 불러오기" : "연결"}</Button>
      </form>
      {model.phase.kind === "reading" ? <p role="status">불러오는 중입니다.</p> : null}
      {model.phase.kind === "writing" ? <p role="status">{model.phase.label}</p> : null}
      {model.notice ? <p role="status">{model.notice}</p> : null}
      {failed ? <p role="alert">{held ? `점유 중. ${failed.message}` : failed.message}</p> : null}
      {failed && retryAction && failed.code !== "origin" && failed.code !== "bearer" ? (
        <Button disabled={busy} size="compact" type="button" variant="secondary" onClick={() => void submit(retryAction)}>다시 시도</Button>
      ) : null}
      <div aria-label="운영 구역" className="ops-tabs" role="tablist" onKeyDown={moveTab}>
        {sections.map(([id, label]) => (
          <button aria-controls={`ops-panel-${id}`} aria-selected={section === id} className="ops-tab" id={`ops-tab-${id}`} key={id} ref={(node) => { tabRefs.current[id] = node }} role="tab" tabIndex={section === id ? 0 : -1} type="button" onClick={() => setSection(id)}>
            {label}
          </button>
        ))}
      </div>
      <div aria-labelledby={`ops-tab-${section}`} id={`ops-panel-${section}`} role="tabpanel">
        {model.snapshot === null ? <p>{failed ? "자료를 확인하지 못했습니다." : "자료를 아직 확인하지 못했습니다."}</p> : <ActivePanel busy={busy} section={section} snapshot={model.snapshot} onAction={submit} onArtifact={(id) => readPath(`/api/automation/artifacts/${encodeURIComponent(id)}`)} onExportMdx={(id) => readPath(`/automation/preview/${encodeURIComponent(id)}?format=mdx`)} onPreview={(id) => readPath(`/automation/preview/${encodeURIComponent(id)}`)} />}
      </div>
    </section>
  )
}

function ActivePanel({
  section,
  snapshot,
  busy,
  onAction,
  onPreview,
  onExportMdx,
  onArtifact,
}: {
  readonly section: SectionId
  readonly snapshot: AutomationSnapshot
  readonly busy: boolean
  readonly onAction: (action: AutomationAction) => Promise<ActionResult>
  readonly onPreview: (articleId: string) => Promise<string>
  readonly onExportMdx: (articleId: string) => Promise<string>
  readonly onArtifact: (deliveryId: string) => Promise<string>
}) {
  switch (section) {
    case "sources":
      return <SourcesPanel busy={busy} snapshot={snapshot} onAction={onAction} />
    case "articles":
      return <ArticlesPanel busy={busy} snapshot={snapshot} onAction={onAction} onExportMdx={onExportMdx} onPreview={onPreview} />
    case "improvements":
      return <ImprovementsPanel busy={busy} snapshot={snapshot} onAction={onAction} />
    case "delivery":
      return <DeliveryPanel busy={busy} snapshot={snapshot} onAction={onAction} onArtifact={onArtifact} />
    case "schedule":
      return (
        <div className="ops-stack">
          <SchedulePanel busy={busy} snapshot={snapshot} onAction={onAction} />
          <ReviewQueue items={snapshot.reviewDue} />
        </div>
      )
    case "subscribe":
      return <SubscribePanel busy={busy} snapshot={snapshot} onAction={onAction} />
    default:
      return assertNever(section)
  }
}
