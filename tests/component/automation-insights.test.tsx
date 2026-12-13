import { render, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"
import { articleSchema, automationSnapshotSchema, sourceItemSchema, type Article, type AutomationSnapshot, type SourceItem } from "@/lib/automation/contracts.ts"
import { ArticlesPanel } from "@/components/automation/articles-panel.tsx"
import { SourcesPanel } from "@/components/automation/sources-panel.tsx"
import { collectionInsight, draftFlagValue, draftFlags } from "@/components/automation/source-draft-insights.ts"

function flagList(group: HTMLElement): string[] {
  return [...group.querySelectorAll("[data-flag]")].flatMap((node) => {
    const flag = node.getAttribute("data-flag")
    return flag === null ? [] : [flag]
  })
}

const hash = "a".repeat(64)
const fetchedAt = "2026-12-12T09:00:00.000Z"

function snapshot(patch: Record<string, unknown> = {}): AutomationSnapshot {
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
    reviewDue: [],
    ...patch,
  })
}

function item(patch: {
  readonly id: string
  readonly status: SourceItem["status"]
  readonly sourceId?: string
  readonly url?: string
  readonly title?: string
  readonly observedAt?: string | null
  readonly contentHash?: string | null
  readonly revision?: number
  readonly failure?: SourceItem["failure"]
  readonly revisions?: SourceItem["revisions"]
}): SourceItem {
  const observedAt = patch.observedAt === undefined ? null : patch.observedAt
  return sourceItemSchema.parse({
    id: patch.id,
    sourceId: patch.sourceId ?? "netand-media",
    url: patch.url ?? "https://www.netand.co.kr/news/2016-12",
    kind: "article",
    title: patch.title ?? "listing",
    observedAt,
    fetchedAt,
    contentHash: patch.contentHash === undefined ? hash : patch.contentHash,
    revision: patch.revision ?? 1,
    status: patch.status,
    failure: patch.failure ?? null,
    truncated: false,
    description: null,
    excerpt: null,
    revisions: patch.revisions ?? [{ revision: 1, contentHash: hash, fetchedAt, observedAt }],
  })
}

function article(patch: {
  readonly id: string
  readonly title: string
  readonly sourceItemId: string
  readonly summary?: string
  readonly checklist?: readonly string[]
  readonly limits?: readonly string[]
  readonly attribution?: Article["attribution"]
  readonly status?: Article["status"]
  readonly revision?: number
  readonly manualFields?: Article["manualFields"]
}): Article {
  return articleSchema.parse({
    id: patch.id,
    sourceItemId: patch.sourceItemId,
    title: patch.title,
    summary: patch.summary ?? "관측일이 없는 목록이라 적용 범위는 확인되지 않았다.",
    checklist: patch.checklist ?? ["원문에서 적용 대상을 확인한다."],
    limits: patch.limits ?? ["BLRO 적용 여부는 확인되지 않았다."],
    excerpt: "undated listing",
    attribution: patch.attribution ?? {
      sourceUrl: "https://www.netand.co.kr/news/2016-12",
      sourceTitle: patch.title,
      fetchedAt,
      observedAt: null,
      contentHash: hash,
      sourceRevision: 1,
    },
    status: patch.status ?? "draft",
    revision: patch.revision ?? 1,
    manualFields: patch.manualFields ?? [],
    previewPath: null,
    updatedAt: fetchedAt,
  })
}

const netandTitle = "2016-12 > 뉴스레터 | NETAND | 통합 접근 및 계정관리 보안 솔루션 HIWARE 전문 기업"

describe("collectionInsight", () => {
  it("counts a first collect as no baseline instead of a change", () => {
    const counts = collectionInsight([
      item({ id: "item-first", status: "collected", revision: 1 }),
      item({ id: "item-same", status: "unchanged", revision: 2, revisions: [
        { revision: 1, contentHash: hash, fetchedAt, observedAt: null },
        { revision: 2, contentHash: hash, fetchedAt, observedAt: null },
      ] }),
      item({ id: "item-fail", status: "failed", revision: 0, contentHash: null, revisions: [], failure: { code: "fetch-failed", message: "index request failed" } }),
    ])
    expect(counts).toEqual({ collected: 1, unchanged: 1, failed: 1, changedSinceBaseline: 0, noBaseline: 1 })
  })

  it("counts a later collected revision only when a prior revision exists", () => {
    const counts = collectionInsight([
      item({
        id: "item-changed",
        status: "collected",
        revision: 2,
        revisions: [
          { revision: 1, contentHash: hash, fetchedAt, observedAt: "2026-11-01" },
          { revision: 2, contentHash: "b".repeat(64), fetchedAt, observedAt: "2026-12-01" },
        ],
      }),
    ])
    expect(counts.changedSinceBaseline).toBe(1)
    expect(counts.noBaseline).toBe(0)
  })
})

describe("SourcesPanel", () => {
  it("shows current and unchanged counts without a new-item total", () => {
    const first = item({ id: "item-first", title: "first listing", status: "collected" })
    const same = item({ id: "item-same", title: "same listing", status: "unchanged", revision: 2 })
    render(<SourcesPanel busy={false} snapshot={snapshot({
      sources: [{
        id: "netand-media",
        name: "NETAND media index",
        kind: "article-index",
        url: "https://www.netand.co.kr/",
        audiences: ["security"],
        enabled: true,
        collectionStatus: "collected",
        lastCollectedAt: fetchedAt,
        lastError: null,
      }],
      items: [first, same],
    })} onAction={() => Promise.resolve({ ok: true })} />)
    const counts = within(screen.getByRole("region", { name: "수집 집계" }))
    expect(counts.getByText("수집됨").nextElementSibling).toHaveTextContent("1")
    expect(counts.getByText("변화 없음").nextElementSibling).toHaveTextContent("1")
    expect(counts.getByText("기준 없음").nextElementSibling).toHaveTextContent("1")
    expect(counts.getByText("이전 개정과 다름").nextElementSibling).toHaveTextContent("0")
    expect(counts.queryByText("신규")).not.toBeInTheDocument()
    expect(screen.getByRole("rowheader", { name: "first listing" })).toBeVisible()
    expect(screen.getByRole("rowheader", { name: "same listing" })).toBeVisible()
  })
})

describe("draft provenance", () => {
  it("marks the undated 2016-12 listing without treating the title as an observed date", () => {
    const listing = item({ id: "item-netand", title: netandTitle, status: "collected", observedAt: null })
    const draft = article({ id: "draft-netand", title: netandTitle, sourceItemId: listing.id })
    const flags = draftFlags(draft, listing)
    expect(draftFlagValue(flags)).toBe("undated,title-not-date")
    expect(flags).not.toContain("stale-revision")
    expect(draft.attribution.observedAt).toBeNull()
  })

  it("keeps every draft and a manual title while showing the undated warning", async () => {
    const user = userEvent.setup()
    const listing = item({ id: "item-netand", title: netandTitle, status: "collected", observedAt: null })
    const dated = item({
      id: "item-dated",
      title: "Fortinet notice",
      url: "https://www.fortinet.com/blog/example",
      status: "collected",
      observedAt: "2026-11-30",
      revision: 3,
      revisions: [
        { revision: 1, contentHash: hash, fetchedAt, observedAt: "2026-11-01" },
        { revision: 2, contentHash: hash, fetchedAt, observedAt: "2026-11-30" },
        { revision: 3, contentHash: "b".repeat(64), fetchedAt, observedAt: "2026-12-01" },
      ],
    })
    const undated = article({
      id: "draft-netand",
      title: netandTitle,
      sourceItemId: listing.id,
      manualFields: ["title"],
    })
    const current = article({
      id: "draft-dated",
      title: "Fortinet notice, 적용 범위는 미확인",
      sourceItemId: dated.id,
      attribution: {
        sourceUrl: dated.url,
        sourceTitle: dated.title,
        fetchedAt,
        observedAt: "2026-11-30",
        contentHash: hash,
        sourceRevision: 2,
      },
    })
    const calls: unknown[] = []
    render(<ArticlesPanel
      busy={false}
      snapshot={snapshot({ items: [listing, dated], articles: [undated, current] })}
      onAction={(action) => {
        calls.push(action)
        return Promise.resolve({ ok: true })
      }}
      onPreview={() => Promise.resolve("preview")}
      onExportMdx={() => Promise.resolve("mdx")}
    />)
    expect(screen.getByRole("rowheader", { name: netandTitle })).toBeVisible()
    expect(screen.getByRole("rowheader", { name: current.title })).toBeVisible()
    const undatedGroup = screen.getByRole("group", { name: "draft-netand 근거" })
    expect(flagList(undatedGroup)).toEqual(["undated", "title-not-date", "manual-kept"])
    const observed = undatedGroup.querySelector("data")
    if (!(observed instanceof HTMLElement)) throw new Error("missing observed day")
    expect(observed.getAttribute("value")).toBe("none")
    expect(flagList(screen.getByRole("group", { name: "draft-dated 근거" }))).toEqual(["stale-revision"])
    await user.click(screen.getByRole("button", { name: `${netandTitle} 편집` }))
    const title = screen.getByRole("textbox", { name: "제목" })
    expect(title).toHaveValue(netandTitle)
    await user.clear(title)
    await user.type(title, "수동으로 고친 제목")
    expect(title).toHaveValue("수동으로 고친 제목")
    await user.click(screen.getByRole("button", { name: "초안 저장" }))
    expect(calls).toEqual([{
      type: "article.edit",
      edit: {
        articleId: "draft-netand",
        title: "수동으로 고친 제목",
        summary: undated.summary,
        checklist: undated.checklist,
        limits: undated.limits,
      },
    }])
    expect(screen.getByRole("rowheader", { name: current.title })).toBeVisible()
  })
})
