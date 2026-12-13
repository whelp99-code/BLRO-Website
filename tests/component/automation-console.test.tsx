import { fireEvent, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, describe, expect, it } from "vitest"
import { automationSnapshotSchema, type AutomationSnapshot } from "@/lib/automation/contracts.ts"
import { AutomationConsole } from "@/components/automation/console.tsx"
import { fetchTransport, readAutomationState, type AutomationExchange, type AutomationTransport } from "@/components/automation/client.ts"

const hash = "a".repeat(64)
const token = "local-test-key"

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

function json(status: number, body: unknown) {
  return { status, body: JSON.stringify(body) }
}

function transport(handler: (request: AutomationExchange, index: number) => Promise<{ status: number; body: string }>): { readonly calls: AutomationExchange[]; readonly client: AutomationTransport } {
  const calls: AutomationExchange[] = []
  return {
    calls,
    client: {
      async exchange(request) {
        calls.push(request)
        return handler(request, calls.length)
      },
    },
  }
}

function fillConnection() {
  fireEvent.change(screen.getByRole("textbox", { name: "루프백 주소" }), { target: { value: "http://127.0.0.1:4390" } })
  fireEvent.change(screen.getByLabelText("인증 키"), { target: { value: token } })
}

describe("AutomationConsole", () => {
  beforeEach(() => {
    window.history.replaceState({}, "", "/automation")
  })

  it("keeps the first read unknown instead of an empty list", () => {
    render(<AutomationConsole transport={{ exchange: () => Promise.reject(new Error("unused")) }} />)
    expect(screen.getByRole("button", { name: "자동화 실행" })).toBeDisabled()
    expect(screen.getByText("연결 후에 자료를 확인합니다.")).toBeVisible()
    expect(screen.queryByText("등록된 출처가 없습니다.")).not.toBeInTheDocument()
  })

  it("keeps the typed address when the read fails", async () => {
    const user = userEvent.setup()
    const gate = transport(async () => json(503, { error: { code: "unavailable", message: "저장소를 열지 못했습니다." } }))
    render(<AutomationConsole transport={gate.client} />)
    const origin = screen.getByRole("textbox", { name: "루프백 주소" })
    fireEvent.change(origin, { target: { value: "http://127.0.0.1:4390" } })
    fireEvent.change(screen.getByLabelText("인증 키"), { target: { value: token } })
    await user.click(screen.getByRole("button", { name: "연결" }))
    expect(await screen.findByRole("alert")).toHaveTextContent("저장소를 열지 못했습니다.")
    expect(screen.getByText("자료를 확인하지 못했습니다.")).toBeVisible()
    expect(origin).toHaveValue("http://127.0.0.1:4390")
    expect(screen.queryByText("등록된 출처가 없습니다.")).not.toBeInTheDocument()
    expect(gate.calls[0]?.url).toBe("http://127.0.0.1:4390/api/automation/state")
    expect(gate.calls[0]?.url).not.toContain(token)
  })

  it("shows a failed collection from the returned rows", async () => {
    const failed = snapshot({
      sources: [{
        id: "fortinet-blog",
        name: "Fortinet blog",
        kind: "article-index",
        url: "https://www.fortinet.com/blog",
        audiences: ["security"],
        enabled: true,
        collectionStatus: "failed",
        lastCollectedAt: null,
        lastError: { code: "fetch-failed", message: "index request failed" },
      }],
    })
    const gate = transport(async (request) => json(200, request.url.endsWith("/state") ? snapshot() : failed))
    render(<AutomationConsole transport={gate.client} />)
    fillConnection()
    fireEvent.click(screen.getByRole("button", { name: "연결" }))
    expect(await screen.findByText("등록된 출처가 없습니다.")).toBeVisible()
    fireEvent.click(screen.getByRole("button", { name: "전체 수집" }))
    expect(await screen.findByText("fetch-failed: index request failed")).toBeVisible()
    expect(screen.getByRole("status")).toHaveTextContent("반영했습니다.")
  })

  it("shows a held lease and a held refusal without a second tick", async () => {
    const held = snapshot({
      schedules: [{
        id: "sched-local-1",
        intervalMs: 3_600_000,
        enabled: true,
        nextDueAt: "2026-12-09T04:00:00.000Z",
        lease: { leaseId: "lease-local-1", owner: "worker-a", claimedAt: "2026-12-09T03:00:00.000Z", expiresAt: "2026-12-09T03:10:00.000Z", missedIntervals: 1 },
      }],
    })
    let posts = 0
    const gate = transport(async (request) => {
      if (request.method === "POST") {
        posts += 1
        return json(409, { error: { code: "held", message: "schedule lease is held" } })
      }
      return json(200, held)
    })
    render(<AutomationConsole transport={gate.client} />)
    fillConnection()
    fireEvent.click(screen.getByRole("button", { name: "연결" }))
    expect(await screen.findByText("등록된 출처가 없습니다.")).toBeVisible()
    fireEvent.click(screen.getByRole("tab", { name: "일정" }))
    expect(screen.getByText("점유 중 worker-a")).toBeVisible()
    const tick = screen.getByRole("button", { name: "기한 도래 실행" })
    fireEvent.click(tick)
    fireEvent.click(tick)
    expect(await screen.findByRole("alert")).toHaveTextContent("점유 중")
    expect(posts).toBe(1)
    expect(screen.queryByRole("button", { name: /승인|갱신 검토/u })).not.toBeInTheDocument()
  })

  it("drops the older read after a newer read settles", async () => {
    let releaseFirst: (value: { status: number; body: string }) => void = () => undefined
    const first = new Promise<{ status: number; body: string }>((resolve) => { releaseFirst = resolve })
    const older = snapshot({ sources: [{ id: "older-source", name: "Older source", kind: "article", url: "https://www.fortinet.com/older", audiences: ["security"], enabled: true, collectionStatus: "collected", lastCollectedAt: "2026-12-09T03:00:00.000Z", lastError: null }] })
    const newer = snapshot({ sources: [{ id: "newer-source", name: "Newer source", kind: "article", url: "https://www.fortinet.com/newer", audiences: ["security"], enabled: true, collectionStatus: "empty", lastCollectedAt: null, lastError: null }] })
    let reads = 0
    const gate = transport(async (request) => {
      if (!request.url.endsWith("/state")) return json(200, newer)
      reads += 1
      if (reads === 1) return first
      return json(200, newer)
    })
    render(<AutomationConsole transport={gate.client} />)
    fireEvent.change(screen.getByRole("textbox", { name: "루프백 주소" }), { target: { value: "http://127.0.0.1:4390" } })
    fireEvent.change(screen.getByLabelText("인증 키"), { target: { value: token } })
    fireEvent.click(screen.getByRole("button", { name: "연결" }))
    expect(screen.getByRole("status")).toHaveTextContent("불러오는 중입니다.")
    fireEvent.click(screen.getByRole("button", { name: "연결" }))
    expect(await screen.findByText("Newer source")).toBeVisible()
    releaseFirst(json(200, older))
    await screen.findByText("Newer source")
    expect(screen.queryByText("Older source")).not.toBeInTheDocument()
  })

  it("reports a partial pipeline without calling it complete", async () => {
    const partial = snapshot({
      runs: [{ id: "run-local-01", kind: "pipeline", status: "partial", startedAt: "2026-12-09T03:00:00.000Z", finishedAt: null, scheduleId: null, leaseId: null, error: { code: "fetch-failed", message: "one source failed" } }],
    })
    const gate = transport(async (request) => json(200, request.method === "POST" ? partial : snapshot()))
    render(<AutomationConsole transport={gate.client} />)
    fireEvent.change(screen.getByRole("textbox", { name: "루프백 주소" }), { target: { value: "http://127.0.0.1:4390" } })
    fireEvent.change(screen.getByLabelText("인증 키"), { target: { value: token } })
    fireEvent.click(screen.getByRole("button", { name: "연결" }))
    expect(await screen.findByText("등록된 출처가 없습니다.")).toBeVisible()
    fireEvent.click(screen.getByRole("button", { name: "자동화 실행" }))
    expect(await screen.findByText("일부만 반영되었습니다. run-local-01")).toBeVisible()
    expect(screen.queryByText(/로컬 실행을 마쳤습니다/u)).not.toBeInTheDocument()
  })

  it("keeps an edited title when the save is refused", async () => {
    const article = snapshot({
      articles: [{
        id: "draft-local-01",
        sourceItemId: "item-local-01",
        title: "원문 제목을 확인한다",
        summary: "공식 글의 범위를 확인하지 않았다. BLRO 적용은 확인되지 않았다.",
        checklist: ["지원 범위를 원문에서 확인한다"],
        limits: ["BLRO 적용 여부는 확인되지 않았다"],
        excerpt: "observed excerpt",
        attribution: { sourceUrl: "https://www.fortinet.com/blog/example", sourceTitle: "Example", fetchedAt: "2026-12-09T03:00:00.000Z", observedAt: "2026-11-30", contentHash: hash, sourceRevision: 1 },
        status: "draft",
        revision: 1,
        manualFields: [],
        previewPath: null,
        updatedAt: "2026-12-09T03:00:00.000Z",
      }],
    })
    const gate = transport(async (request) => request.method === "POST" ? json(400, { error: { code: "article-missing", message: "초안을 찾지 못했습니다." } }) : json(200, article))
    const user = userEvent.setup()
    render(<AutomationConsole transport={gate.client} />)
    fireEvent.change(screen.getByRole("textbox", { name: "루프백 주소" }), { target: { value: "http://127.0.0.1:4390" } })
    fireEvent.change(screen.getByLabelText("인증 키"), { target: { value: token } })
    await user.click(screen.getByRole("button", { name: "연결" }))
    await user.click(await screen.findByRole("tab", { name: "초안" }))
    await user.click(screen.getByRole("button", { name: "원문 제목을 확인한다 편집" }))
    const title = screen.getByRole("textbox", { name: "제목" })
    await user.clear(title)
    await user.type(title, "운영자가 고친 제목입니다")
    await user.click(screen.getByRole("button", { name: "초안 저장" }))
    expect(await screen.findAllByText("초안을 찾지 못했습니다.")).not.toHaveLength(0)
    expect(title).toHaveValue("운영자가 고친 제목입니다")
  })

  it("requests a subscription and does not confirm it", async () => {
    const gate = transport(async () => json(200, snapshot()))
    const user = userEvent.setup()
    render(<AutomationConsole transport={gate.client} />)
    fireEvent.change(screen.getByRole("textbox", { name: "루프백 주소" }), { target: { value: "http://127.0.0.1:4390" } })
    fireEvent.change(screen.getByLabelText("인증 키"), { target: { value: token } })
    await user.click(screen.getByRole("button", { name: "연결" }))
    await user.click(await screen.findByRole("tab", { name: "구독" }))
    expect(screen.queryByRole("button", { name: /확정/u })).not.toBeInTheDocument()
    await user.type(screen.getByRole("textbox", { name: "이메일" }), "owner@example.com")
    await user.click(screen.getByRole("checkbox", { name: "개인정보" }))
    await user.click(screen.getByRole("button", { name: "구독 요청" }))
    expect(await screen.findByRole("status")).toHaveTextContent("반영했습니다.")
    const post = gate.calls.find((call) => call.method === "POST")
    expect(post?.body).toContain("\"type\":\"subscription.request\"")
    expect(post?.body).not.toContain("subscription.confirm")
  })

  it("keeps campaign and subscription fields when the write is refused", async () => {
    const gate = transport(async (request) => request.method === "POST"
      ? json(400, { error: { code: "rejected", message: "반영하지 못했습니다." } })
      : json(200, snapshot()))
    const user = userEvent.setup()
    render(<AutomationConsole transport={gate.client} />)
    fillConnection()
    await user.click(screen.getByRole("button", { name: "연결" }))
    await user.click(await screen.findByRole("tab", { name: "캠페인" }))
    const campaign = screen.getByRole("textbox", { name: "캠페인 이름" })
    await user.type(campaign, "로컬 홍보")
    await user.click(screen.getByRole("button", { name: "캠페인 만들기" }))
    expect(await screen.findAllByText("반영하지 못했습니다.")).not.toHaveLength(0)
    expect(campaign).toHaveValue("로컬 홍보")
    await user.click(screen.getByRole("tab", { name: "구독" }))
    const email = screen.getByRole("textbox", { name: "이메일" })
    await user.type(email, "owner@example.com")
    await user.click(screen.getByRole("checkbox", { name: "개인정보" }))
    await user.click(screen.getByRole("button", { name: "구독 요청" }))
    expect(await screen.findAllByText("반영하지 못했습니다.")).not.toHaveLength(0)
    expect(email).toHaveValue("owner@example.com")
    expect(screen.getByRole("checkbox", { name: "개인정보" })).toBeChecked()
  })

  it("clears the previous rows when a new origin fails", async () => {
    const alpha = snapshot({
      sources: [{ id: "alpha-source", name: "Alpha source", kind: "article", url: "https://www.fortinet.com/alpha", audiences: ["security"], enabled: true, collectionStatus: "collected", lastCollectedAt: "2026-12-09T03:00:00.000Z", lastError: null }],
    })
    const gate = transport(async (request) => request.url.startsWith("http://127.0.0.1:4391")
      ? json(503, { error: { code: "unavailable", message: "다른 포트에 연결하지 못했습니다." } })
      : json(200, alpha))
    render(<AutomationConsole transport={gate.client} />)
    fillConnection()
    fireEvent.click(screen.getByRole("button", { name: "연결" }))
    expect(await screen.findByText("Alpha source")).toBeVisible()
    fireEvent.change(screen.getByRole("textbox", { name: "루프백 주소" }), { target: { value: "http://127.0.0.1:4391" } })
    fireEvent.click(screen.getByRole("button", { name: "다시 불러오기" }))
    expect(await screen.findByRole("alert")).toHaveTextContent("다른 포트에 연결하지 못했습니다.")
    expect(screen.queryByText("Alpha source")).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Alpha source 수집" })).not.toBeInTheDocument()
  })

  it("exports a local review draft to MDX without putting the key in the URL", async () => {
    const listed = snapshot({
      articles: [{
        id: "draft-local-01",
        sourceItemId: "item-local-01",
        title: "원문 제목을 확인한다",
        summary: "공식 글의 범위를 확인하지 않았다. BLRO 적용은 확인되지 않았다.",
        checklist: ["지원 범위를 원문에서 확인한다"],
        limits: ["BLRO 적용 여부는 확인되지 않았다"],
        excerpt: "observed excerpt",
        attribution: { sourceUrl: "https://www.fortinet.com/blog/example", sourceTitle: "Example", fetchedAt: "2026-12-09T03:00:00.000Z", observedAt: "2026-11-30", contentHash: hash, sourceRevision: 1 },
        status: "review",
        revision: 1,
        manualFields: [],
        previewPath: "/tmp/preview/draft-local-01.md",
        updatedAt: "2026-12-09T03:00:00.000Z",
      }],
    })
    const gate = transport(async (request) => {
      if (request.url.includes("format=mdx")) return { status: 200, body: "---\ntitle: 로컬 초안\n---\n\n본문" }
      if (request.url.includes("/preview/")) return { status: 200, body: "---\ntitle: 로컬 초안\n---" }
      return json(200, listed)
    })
    const blobs: Blob[] = []
    const original = URL.createObjectURL
    URL.createObjectURL = (value) => {
      if (value instanceof Blob) blobs.push(value)
      return original.call(URL, value)
    }
    try {
      const user = userEvent.setup()
      render(<AutomationConsole transport={gate.client} />)
      fillConnection()
      await user.click(screen.getByRole("button", { name: "연결" }))
      await user.click(await screen.findByRole("tab", { name: "초안" }))
      await user.click(screen.getByRole("button", { name: "원문 제목을 확인한다 편집" }))
      await user.click(screen.getByRole("button", { name: "미리보기 불러오기" }))
      expect(await screen.findByText("읽기용 HTML이 아닙니다. 초안 파일은 MDX 내보내기로 받습니다.")).toBeVisible()
      expect(screen.queryByText("title: 로컬 초안")).not.toBeInTheDocument()
      await user.click(screen.getByRole("button", { name: "MDX 내보내기" }))
      const exported = gate.calls.find((call) => call.url.includes("format=mdx"))
      expect(exported?.url).toBe("http://127.0.0.1:4390/automation/preview/draft-local-01?format=mdx")
      expect(exported?.url).not.toContain(token)
      expect(exported?.headers["authorization"]).toBe(`Bearer ${token}`)
      expect(blobs.length).toBeGreaterThan(0)
      expect(gate.calls.some((call) => call.body?.includes("public"))).toBe(false)
    } finally {
      URL.createObjectURL = original
    }
  })

  it("reads a snapshot larger than 48KB without slicing it", async () => {
    const articles = Array.from({ length: 80 }, (_, index) => ({
      id: `draft-size-${String(index).padStart(2, "0")}`,
      sourceItemId: `item-size-${String(index).padStart(2, "0")}`,
      title: `크기 확인용 초안 ${index}번입니다`,
      summary: "공식 글의 범위를 확인하지 않았다. BLRO 적용은 확인되지 않았다. 이 문장은 응답이 잘리지 않는지 보기 위한 본문이다.",
      checklist: ["지원 범위를 원문에서 확인한다"],
      limits: ["BLRO 적용 여부는 확인되지 않았다"],
      excerpt: "observed excerpt for size",
      attribution: { sourceUrl: "https://www.fortinet.com/blog/example", sourceTitle: "Example", fetchedAt: "2026-12-09T03:00:00.000Z", observedAt: "2026-11-30", contentHash: hash, sourceRevision: 1 },
      status: "draft",
      revision: 1,
      manualFields: [],
      previewPath: null,
      updatedAt: "2026-12-09T03:00:00.000Z",
    }))
    const body = JSON.stringify(snapshot({ articles }))
    expect(body.length).toBeGreaterThan(48_000)
    const loaded = await readAutomationState({ origin: "http://127.0.0.1:4390", token }, { exchange: async () => ({ status: 200, body }) })
    expect(loaded.articles).toHaveLength(80)
    const originalFetch = globalThis.fetch
    globalThis.fetch = () => Promise.resolve(new Response(body, { status: 200 }))
    try {
      const exchanged = await fetchTransport().exchange({ method: "GET", url: "http://127.0.0.1:4390/api/automation/state", headers: {} })
      expect(exchanged.body).toBe(body)
    } finally {
      globalThis.fetch = originalFetch
    }
  })

  it("keeps withdrawn newsletter artifacts unavailable while promotion remains readable", async () => {
    const listed = snapshot({
      outbox: [
        { id: "del-suppressed-01", campaignId: "camp-local-1", subscriberId: "sub-local-01", kind: "newsletter", status: "suppressed", artifactPath: "mail/withdrawn.eml", externalSent: false, createdAt: "2026-12-09T03:00:00.000Z", sourceArticleId: null, sourceRevision: null, idempotencyKey: "idem-withdrawn-01" },
        { id: "del-promotion-01", campaignId: "camp-local-1", subscriberId: null, kind: "promotion", status: "materialized", artifactPath: "promotion/current.md", externalSent: false, createdAt: "2026-12-09T03:00:00.000Z", sourceArticleId: null, sourceRevision: null, idempotencyKey: "idem-promotion-01" },
      ],
    })
    const gate = transport(async (request) => request.url.includes("/artifacts/")
      ? { status: 200, body: "공식 출처를 확인하는 홍보 자료" }
      : json(200, listed))
    const user = userEvent.setup()
    render(<AutomationConsole transport={gate.client} />)
    fillConnection()
    await user.click(screen.getByRole("button", { name: "연결" }))
    await user.click(await screen.findByRole("tab", { name: "캠페인" }))
    const suppressed = screen.getByRole("button", { name: "소식지 미리보기 mail/withdrawn.eml" })
    expect(suppressed).toBeDisabled()
    expect(screen.getByText("수신거부로 보류")).toBeVisible()
    await user.click(suppressed)
    expect(gate.calls.filter((request) => request.url.includes("/artifacts/"))).toHaveLength(0)
    await user.click(screen.getByRole("button", { name: "홍보 미리보기 promotion/current.md" }))
    const previews = await screen.findAllByText("공식 출처를 확인하는 홍보 자료")
    expect(previews.find((node) => node.closest("details") === null)).toBeVisible()
    expect(gate.calls.filter((request) => request.url.includes("/artifacts/"))).toHaveLength(1)
  })

  it("keeps the newer artifact when an older preview arrives later", async () => {
    let releaseFirst: (value: { status: number; body: string }) => void = () => undefined
    const first = new Promise<{ status: number; body: string }>((resolve) => { releaseFirst = resolve })
    const listed = snapshot({
      outbox: [
        { id: "del-local-01", campaignId: "camp-local-1", kind: "promotion", status: "materialized", artifactPath: "outbox/first.html", externalSent: false, createdAt: "2026-12-09T03:00:00.000Z", sourceArticleId: null, sourceRevision: null, idempotencyKey: "idem-first-01" },
        { id: "del-local-02", campaignId: "camp-local-1", kind: "newsletter", status: "materialized", artifactPath: "outbox/second.html", externalSent: false, createdAt: "2026-12-09T03:01:00.000Z", sourceArticleId: null, sourceRevision: null, idempotencyKey: "idem-second1" },
      ],
    })
    const gate = transport(async (request) => {
      if (request.url.includes("del-local-01")) return first
      if (request.url.includes("del-local-02")) return { status: 200, body: "<p>둘째 자료</p>" }
      return json(200, listed)
    })
    const user = userEvent.setup()
    render(<AutomationConsole transport={gate.client} />)
    fillConnection()
    await user.click(screen.getByRole("button", { name: "연결" }))
    await user.click(await screen.findByRole("tab", { name: "캠페인" }))
    await user.click(screen.getByRole("button", { name: "홍보 미리보기 outbox/first.html" }))
    expect(screen.getByRole("status")).toHaveTextContent("자료를 불러오는 중입니다.")
    await user.click(screen.getByRole("button", { name: "소식지 미리보기 outbox/second.html" }))
    expect(await screen.findByTitle("자료 미리보기")).toHaveAttribute("srcdoc", expect.stringContaining("둘째 자료"))
    releaseFirst({ status: 200, body: "<p>첫째 자료</p>" })
    await screen.findByTitle("자료 미리보기")
    expect(screen.getByTitle("자료 미리보기")).toHaveAttribute("sandbox", "")
    expect(screen.getByTitle("자료 미리보기").getAttribute("srcdoc")).not.toContain("첫째 자료")
  })
})
