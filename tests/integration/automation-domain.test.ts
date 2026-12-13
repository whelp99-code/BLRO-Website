// @vitest-environment node
import { execFileSync } from "node:child_process"
import { createHash, generateKeyPairSync } from "node:crypto"
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs"
import { createServer } from "node:https"
import { tmpdir } from "node:os"
import { basename, dirname, join } from "node:path"

import { afterEach, describe, expect, it } from "vitest"

import { LOCAL_MAILING_POLICY_VERSION, articleSchema, automationActionSchema, consentRecordSchema, deliverySummarySchema, domainActionSchema, runSchema, scheduleSchema, sourceInputSchema, sourceItemSchema, sourceSchema } from "@/lib/automation/contracts"
import { compileContentBody, parseContentSource } from "@/lib/content"
import { allowlistedHost } from "@/tools/automation/defaults"
import { AutomationError } from "@/tools/automation/errors"
import { generateDraft } from "@/tools/automation/editorial"
import { applyImprovement, suggestImprovements } from "@/tools/automation/improvements"
import { applyDomainAction, runLocalPipeline, snapshotWithReviews } from "@/tools/automation/pipeline"
import { addSource, type SourceRequest, type SourceResponse, type SourceTransport } from "@/tools/automation/sources"
import { parseDocument } from "@/tools/automation/parse"
import { claimDueSchedule, finishScheduledRun } from "@/tools/automation/schedule"
import { lookupBounded, nodeTransport, publicAddress } from "@/tools/automation/transport"
import { acquireRuntimeLock } from "@/tools/automation/runtime-lock"
import { openAutomationStore, type AutomationStore } from "@/tools/automation/store"

const NOW = new Date("2026-12-09T03:00:00.000Z")
const REGISTRY = join(process.cwd(), "content/_registry/public-approvals.json")
const ARTICLE = "https://www.fortinet.com/blog/secure-networking/observed-one"
const OTHER = "https://www.fortinet.com/blog/psirt-blogs/observed-cert"
const INDEX = "https://www.fortinet.com/blog"
const KAYTUS = "https://www.kaytus.com/about/news/"

const roots: string[] = []

afterEach(() => {
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true })
  }
})

describe("automation domain", () => {
  it("creates a new sqlite runtime file owner-only and keeps that mode across a rerun", () => {
    const root = mkdtempSync(join(tmpdir(), "blro-sqlite-mode-"))
    roots.push(root)
    const path = join(root, "state.sqlite")
    const store = openAutomationStore({ path, now: () => NOW })
    store.transact("qa.edit", (tx) => {
      tx.put("sources", sourceSchema.parse({
        id: "src-mode-local",
        name: "Disposable mode source",
        kind: "article",
        url: "https://example.invalid/mode",
        audiences: ["security"],
        enabled: false,
        collectionStatus: "collected",
        lastCollectedAt: NOW.toISOString(),
        lastError: null,
      }))
    })
    store.close()
    expect(modeOf(path)).toBe(0o600)
    for (const suffix of ["-wal", "-shm"]) {
      const sidecar = `${path}${suffix}`
      if (existsSync(sidecar)) {
        expect(modeOf(sidecar)).toBe(0o600)
      }
    }
    const reopened = openAutomationStore({ path, now: () => NOW })
    expect(reopened.snapshot([]).sources.find((source) => source.id === "src-mode-local")?.name).toBe("Disposable mode source")
    reopened.close()
    expect(modeOf(path)).toBe(0o600)
  })

  it("does not change the mode of a sqlite file that already existed", () => {
    const root = mkdtempSync(join(tmpdir(), "blro-sqlite-existing-"))
    roots.push(root)
    const path = join(root, "user.sqlite")
    writeFileSync(path, "")
    chmodSync(path, 0o644)
    const store = openAutomationStore({ path, now: () => NOW })
    store.close()
    expect(modeOf(path)).toBe(0o644)
  })

  it("creates an owner-only sqlite file when the runtime lock opens a new path", () => {
    const root = mkdtempSync(join(tmpdir(), "blro-sqlite-lock-"))
    roots.push(root)
    const path = join(root, "state.sqlite")
    const release = acquireRuntimeLock(path)
    release()
    expect(modeOf(path)).toBe(0o600)
  })

  it("collects an allowlisted article, reopens storage, and does not duplicate", async () => {
    const ctx = harness({
      [INDEX]: { status: 200, type: "text/html", body: indexHtml() },
      [ARTICLE]: { status: 200, type: "text/html", body: articleHtml("FortiSwitch campus", "High-density campus switch", "2026-11-30", "Port density matters for the campus core and should stay in the source page only.") },
      [OTHER]: { status: 200, type: "text/html", body: articleHtml("IEC 62443 certificate", "Product family certification", "2026-11-02", "Certification scope is limited to named product families in the advisory.") },
    })
    register(ctx.store, "fortinet-blog", "article-index", INDEX)
    const first = await runLocalPipeline(ctx.deps)
    expect(first.failedSources).toBe(0)
    expect(ctx.requests).toContain(ARTICLE)
    expect(ctx.requests.some((url) => url.endsWith("/blog") && url !== INDEX)).toBe(false)
    expect(ctx.requests.includes("https://www.fortinet.com/")).toBe(false)
    expect(ctx.headers.every((headers) => headers["authorization"] === undefined)).toBe(true)
    const opened = snapshotWithReviews(ctx.deps)
    expect(opened.mode).toBe("local")
    expect(opened.publishingEnabled).toBe(false)
    const articles = opened.articles.filter((article) => article.attribution.sourceUrl === ARTICLE)
    expect(articles).toHaveLength(1)
    const article = articles[0]
    expect(article?.status).toBe("review")
    expect(article?.attribution.observedAt).toBe("2026-11-30")
    const cert = opened.articles.find((item) => item.attribution.sourceUrl === OTHER)
    expect(cert?.title.includes("IEC 62443")).toBe(true)
    expect(article?.title.includes("FortiSwitch")).toBe(true)
    expect(article?.title).not.toBe(cert?.title)
    expect(article?.summary).not.toBe(cert?.summary)
    expect(article?.checklist.join("|")).not.toBe(cert?.checklist.join("|"))
    expect(article?.summary.includes("제목 일부")).toBe(false)
    expect(article?.summary.includes("적용 범위와 지원 버전은 확인되지 않았다")).toBe(true)
    expect(article?.limits.some((line) => line.includes("지원 버전은 확인되지 않았다"))).toBe(true)
    expect(article?.checklist.some((line) => line.includes("포트"))).toBe(true)
    expect(cert?.checklist.some((line) => line.includes("버전"))).toBe(true)
    const indexItem = opened.items.find((item) => item.url === INDEX)
    expect(indexItem?.kind).toBe("index")
    expect(indexItem?.observedAt).toBeNull()
    const firstRevision = article?.revision
    await runLocalPipeline(ctx.deps)
    expect(ctx.store.snapshot([]).articles.find((item) => item.id === article?.id)?.revision).toBe(firstRevision)
    const preview = readFileSync(article?.previewPath ?? "", "utf8")
    expect(article?.previewPath?.endsWith(".mdx")).toBe(true)
    const record = parseContentSource({ filePath: article?.previewPath ?? "", source: preview, type: "insight" })
    expect(record.meta.slug).toBe(basename(article?.previewPath ?? "", ".mdx"))
    expect(record.meta.contentId).toBe(record.meta.slug)
    expect(record.meta.evidenceRefs).toEqual([ARTICLE])
    expect(record.meta.claimIds).toEqual([])
    expect(record.meta.approvalRefs).toEqual([])
    expect(record.meta.approvedBy).toBeUndefined()
    expect(record.meta.status).toBe("review")
    expect(preview.includes("executable:")).toBe(false)
    await compileContentBody(record)
    expect(preview.includes("<script>")).toBe(false)
    expect(preview.includes("Vendor launch copy")).toBe(false)
    ctx.store.close()
    const reopened = openAutomationStore({ path: ctx.dbPath, now: () => NOW })
    await runLocalPipeline({ ...ctx.deps, store: reopened })
    const second = reopened.snapshot([])
    expect(second.articles.filter((item) => item.attribution.sourceUrl === ARTICLE)).toHaveLength(1)
    const item = second.items.find((candidate) => candidate.url === ARTICLE)
    expect(item?.status).toBe("unchanged")
    expect(item?.revisions).toHaveLength(1)
    reopened.close()
  })

  it("keeps private-address and redirect failures visible", async () => {
    const ctx = harness({
      [INDEX]: { status: 200, type: "text/html", body: indexHtml() },
      [KAYTUS]: { status: 302, type: "text/html", body: "go" },
    }, { "www.fortinet.com": ["10.1.2.3"] })
    register(ctx.store, "fortinet-blog", "article-index", INDEX)
    register(ctx.store, "kaytus-news", "article-index", KAYTUS)
    await applyDomainAction(ctx.deps, domainActionSchema.parse({ type: "source.collect", sourceId: "fortinet-blog" }))
    const source = ctx.store.snapshot([]).sources.find((item) => item.id === "fortinet-blog")
    expect(source?.collectionStatus).toBe("failed")
    expect(source?.lastError?.code).toBe("private-address")
    expect(ctx.requests).toHaveLength(0)
    await applyDomainAction(ctx.deps, domainActionSchema.parse({ type: "source.collect", sourceId: "kaytus-news" }))
    const redirect = ctx.store.snapshot([]).sources.find((item) => item.id === "kaytus-news")
    expect(redirect?.lastError?.code).toBe("redirect")
    expect(ctx.requests).toEqual([KAYTUS])
    const failedItem = ctx.store.snapshot([]).items.find((item) => item.url === KAYTUS)
    expect(failedItem?.status).toBe("failed")
    expect(failedItem?.observedAt).toBeNull()
  })

  it("does not overwrite a manual title when a newer source revision arrives", async () => {
    const pages: Record<string, Page> = {
      [ARTICLE]: { status: 200, type: "text/html", body: articleHtml("First vendor text", "first note", "2026-11-30", "First paragraph stays on the source page and is not the whole draft.") },
    }
    const ctx = harness(pages)
    register(ctx.store, "fortinet-one", "article", ARTICLE)
    await runLocalPipeline(ctx.deps)
    const before = ctx.store.snapshot([]).articles[0]
    await applyDomainAction(ctx.deps, domainActionSchema.parse({
      type: "article.edit",
      edit: { articleId: before?.id, title: "운영자가 고친 제목입니다" },
    }))
    pages[ARTICLE] = { status: 200, type: "text/html", body: articleHtml("Second vendor text", "second note", "2026-12-01", "Second paragraph stays on the source page and is not the whole draft.") }
    await runLocalPipeline(ctx.deps)
    const after = ctx.store.snapshot([]).articles
    expect(after).toHaveLength(1)
    expect(after[0]?.title).toBe("운영자가 고친 제목입니다")
    expect(after[0]?.attribution.observedAt).toBe("2026-12-01")
    expect(after[0]?.manualFields).toContain("title")
  })

  it("rejects executable draft text and reads overdue approvals without writing them", () => {
    const ctx = harness({})
    const registryPath = join(dirname(ctx.dbPath), "public-approvals.json")
    const externalPath = join(dirname(ctx.dbPath), "external-evidence-approvals.json")
    writeFileSync(registryPath, JSON.stringify({ approvals: [
      { approvalId: "public-due", contentId: "service-due", reviewAt: "2026-11-01", expiresAt: "2027-07-14" },
      { approvalId: "public-later", contentId: "service-later", reviewAt: "2027-01-20", expiresAt: "2027-07-18" },
    ] }))
    writeFileSync(externalPath, JSON.stringify({ approvals: [
      { approvalId: "external-due", evidenceId: "case-due", reviewAt: "2026-11-18", expiresAt: "2027-08-18" },
    ] }))
    const hashes = () => [registryPath, externalPath, REGISTRY].map((path) => createHash("sha256").update(readFileSync(path)).digest("hex"))
    const before = hashes()
    const due = snapshotWithReviews({ ...ctx.deps, registryPath })
    expect(due.reviewDue.map((item) => item.approvalId)).toEqual(["public-due", "external-due"])
    expect(due.reviewDue.some((item) => item.reviewAt === "2026-11-01" && item.registry === "public-approvals" && item.writable === false)).toBe(true)
    expect(due.reviewDue.some((item) => item.registry === "external-evidence" && item.writable === false)).toBe(true)
    expect(due.reviewDue.some((item) => item.reviewAt === "2027-01-20")).toBe(false)
    expect(hashes()).toEqual(before)
    expect(publicAddress("127.0.0.1")).toBe(false)
    expect(publicAddress("93.184.216.34")).toBe(true)
    expect(allowlistedHost("www.sangfor.com")).toBe(false)
    expect(() => ctx.store.transact("reject", (tx) => {
      addSource(tx, sourceInputSchema.parse({
        id: "not-allowed",
        name: "Other",
        kind: "article",
        url: "https://example.com/post",
        audiences: ["customer"],
        enabled: true,
      }))
    })).toThrow(AutomationError)
    ctx.store.transact("draft", (tx) => {
      tx.put("articles", articleSchema.parse({
        id: "draft-manualcheck00000001",
        sourceItemId: "item-manualcheck000000001",
        title: "확인용 초안 제목",
        summary: "운영 확인이 필요한 로컬 초안입니다.",
        checklist: ["적용 범위를 확인한다."],
        limits: ["제조사 문장을 본문에 복제하지 않았다."],
        excerpt: "확인용 발췌",
        attribution: {
          sourceUrl: ARTICLE,
          sourceTitle: null,
          fetchedAt: NOW.toISOString(),
          observedAt: null,
          contentHash: "a".repeat(64),
          sourceRevision: 1,
        },
        status: "draft",
        revision: 1,
        manualFields: [],
        previewPath: null,
        updatedAt: NOW.toISOString(),
      }))
    })
    const articleId = ctx.store.snapshot([]).articles[0]?.id
    return applyDomainAction(ctx.deps, domainActionSchema.parse({
      type: "article.edit",
      edit: { articleId, title: "스크립트 <script>alert(1)</script> 제목" },
    })).then(() => expect(applyDomainAction(ctx.deps, domainActionSchema.parse({
      type: "article.publishLocal",
      articleId,
    }))).rejects.toMatchObject({ code: "executable-content" }))
  })

  it("rejects a missing source, unsafe addresses, and a repeated publish", async () => {
    const ctx = harness({})
    await expect(applyDomainAction(ctx.deps, domainActionSchema.parse({ type: "source.collect", sourceId: "missing-source" }))).rejects.toMatchObject({ code: "source-missing" })
    expect(() => ctx.store.transact("boom", () => {
      throw new AutomationError("boom", "boom")
    })).toThrow(AutomationError)
    expect(ctx.store.transact("after-rollback", (tx) => tx.list("sources"))).toEqual([])
    expect(publicAddress("::ffff:127.0.0.1")).toBe(false)
    expect(publicAddress("::ffff:7f00:1")).toBe(false)
    expect(publicAddress("::127.0.0.1")).toBe(false)
    expect(publicAddress("::7f00:1")).toBe(false)
    expect(publicAddress("64:ff9b::7f00:1")).toBe(false)
    expect(publicAddress("::")).toBe(false)
    expect(publicAddress("ff00::1")).toBe(false)
    expect(publicAddress("not-an-ip")).toBe(false)
    expect(publicAddress("2001:4860:4860::8888")).toBe(true)
    expect(publicAddress("2606:4700:4700::1111")).toBe(true)
    await expect(lookupBounded("example.com", AbortSignal.abort())).rejects.toThrow()
    expect(automationActionSchema.parse({
      type: "subscription.request",
      email: "owner@example.com",
      consent: { advertising: false, privacy: true, night: false },
    }).type).toBe("subscription.request")
    expect(deliverySummarySchema.safeParse({
      id: "del-confirm-01",
      campaignId: null,
      kind: "confirmation",
      subscriberId: "sub-local-0001",
      status: "materialized",
      artifactPath: "outbox/confirm.md",
      externalSent: false,
      createdAt: NOW.toISOString(),
      sourceArticleId: null,
      sourceRevision: null,
      idempotencyKey: "confirm-owner-01",
    }).success).toBe(true)
    expect(deliverySummarySchema.safeParse({
      id: "del-promo-01",
      campaignId: null,
      kind: "promotion",
      subscriberId: null,
      status: "materialized",
      artifactPath: "outbox/promo.md",
      externalSent: false,
      createdAt: NOW.toISOString(),
      sourceArticleId: "draft-0123456789abcdef0123",
      sourceRevision: 2,
      idempotencyKey: "promo-draft-0123456789abcdef0123-2",
    }).success).toBe(false)
    expect(runSchema.safeParse({
      id: "run-open-0001",
      kind: "tick",
      status: "running",
      startedAt: NOW.toISOString(),
      finishedAt: null,
      scheduleId: "sched-local-1",
      leaseId: "lease-local-01",
      error: null,
    }).success).toBe(true)
    expect(runSchema.safeParse({
      id: "run-closed-01",
      kind: "tick",
      status: "completed",
      startedAt: NOW.toISOString(),
      finishedAt: null,
      scheduleId: null,
      leaseId: null,
      error: null,
    }).success).toBe(false)
    const dueAt = "2026-12-09T01:00:00.000Z"
    ctx.store.transact("schedule", (tx) => {
      tx.put("schedules", scheduleSchema.parse({
        id: "sched-local-1",
        intervalMs: 3_600_000,
        enabled: true,
        nextDueAt: dueAt,
        lease: null,
      }))
    })
    const first = ctx.store.transact("claim", (tx) => claimDueSchedule(tx, {
      scheduleId: "sched-local-1",
      leaseId: "lease-local-01",
      runId: "run-local-0001",
      owner: "runtime",
      leaseMs: 60_000,
      now: NOW,
      kind: "tick",
    }))
    const overlap = ctx.store.transact("claim-again", (tx) => claimDueSchedule(tx, {
      scheduleId: "sched-local-1",
      leaseId: "lease-local-02",
      runId: "run-local-0002",
      owner: "other",
      leaseMs: 60_000,
      now: NOW,
      kind: "tick",
    }))
    expect(first.claimed).toBe(true)
    if (first.claimed) {
      expect(first.missedIntervals).toBe(3)
      expect(first.run.status).toBe("running")
      expect(first.run.finishedAt).toBeNull()
    }
    expect(overlap).toEqual({ claimed: false, reason: "held" })
    const recovered = ctx.store.transact("recover", (tx) => claimDueSchedule(tx, {
      scheduleId: "sched-local-1",
      leaseId: "lease-local-03",
      runId: "run-local-0003",
      owner: "runtime",
      leaseMs: 60_000,
      now: new Date("2026-12-09T03:02:00.000Z"),
      kind: "tick",
    }))
    expect(recovered.claimed).toBe(true)
    if (recovered.claimed) {
      ctx.store.transact("finish", (tx) => finishScheduledRun(tx, {
        scheduleId: "sched-local-1",
        leaseId: "lease-local-03",
        runId: "run-local-0003",
        now: new Date("2026-12-09T03:02:00.000Z"),
        status: "completed",
        error: null,
      }))
    }
    const afterFinish = ctx.store.snapshot([]).schedules[0]
    expect(afterFinish?.lease).toBeNull()
    expect(afterFinish !== undefined && afterFinish.nextDueAt > "2026-12-09T03:02:00.000Z").toBe(true)
    ctx.store.transact("seed", (tx) => {
      tx.put("articles", articleSchema.parse({
        id: "draft-idempotent000000001",
        sourceItemId: "item-idempotent000000001",
        title: "같은 내용의 초안 제목",
        summary: "발행을 반복해도 개정 번호가 늘면 안 된다.",
        checklist: ["같은 초안을 다시 발행한다."],
        limits: ["내용이 같으면 개정을 올리지 않는다."],
        excerpt: "같은 발췌",
        attribution: {
          sourceUrl: ARTICLE,
          sourceTitle: "same",
          fetchedAt: NOW.toISOString(),
          observedAt: "2026-11-30",
          contentHash: "b".repeat(64),
          sourceRevision: 1,
        },
        status: "draft",
        revision: 3,
        manualFields: [],
        previewPath: null,
        updatedAt: NOW.toISOString(),
      }))
    })
    await applyDomainAction(ctx.deps, domainActionSchema.parse({ type: "article.publishLocal", articleId: "draft-idempotent000000001" }))
    const once = ctx.store.snapshot([]).articles[0]
    await applyDomainAction(ctx.deps, domainActionSchema.parse({ type: "article.publishLocal", articleId: "draft-idempotent000000001" }))
    const twice = ctx.store.snapshot([]).articles[0]
    expect(once?.revision).toBe(3)
    expect(twice?.revision).toBe(once?.revision)
    expect(twice?.updatedAt).toBe(once?.updatedAt)
    const bounded = await readCapped("A".repeat(60_000))
    expect(bounded.truncated).toBe(true)
    expect(bounded.body.byteLength).toBe(48_000)
    const consent = consentRecordSchema.parse({
      id: "sub-local-0001",
      contactHash: "c".repeat(64),
      email: "owner@example.com",
      status: "withdrawn",
      purpose: { advertising: false, privacy: true, night: false },
      policyVersion: LOCAL_MAILING_POLICY_VERSION,
      consentedAt: NOW.toISOString(),
      confirmedAt: NOW.toISOString(),
      withdrawnAt: NOW.toISOString(),
      updatedAt: NOW.toISOString(),
      confirmationToken: null,
      confirmationTokenHash: "d".repeat(64),
      confirmationExpiresAt: null,
      unsubscribeToken: "withdrawtoken0001",
      unsubscribeTokenHash: "e".repeat(64),
    })
    const queued = deliverySummarySchema.parse({
      id: "del-news-0001",
      campaignId: "camp-local-01",
      subscriberId: "sub-local-0001",
      kind: "newsletter",
      status: "materialized",
      artifactPath: "outbox/news.md",
      externalSent: false,
      createdAt: NOW.toISOString(),
      sourceArticleId: "draft-0123456789abcdef0123",
      sourceRevision: 2,
      idempotencyKey: "news-sub-local-0001-2",
    })
    ctx.store.transact("withdraw", (tx) => {
      tx.put("consents", consent)
      tx.put("outbox", { ...queued, status: "suppressed" })
    })
    const saved = ctx.store.transact("read-consent", (tx) => tx.get("consents", "sub-local-0001"))
    expect(saved?.status).toBe("withdrawn")
    expect(ctx.store.transact("read-mail", (tx) => tx.get("outbox", "del-news-0001"))?.status).toBe("suppressed")
    const publicState = JSON.stringify(ctx.store.snapshot([]))
    expect(publicState.includes("owner@example.com")).toBe(false)
    expect(publicState.includes("withdrawtoken0001")).toBe(false)
    const stable = parseDocument(ARTICLE, articleHtml("FortiSwitch campus", "High-density campus switch", "2026-11-30", "Port density matters for the campus core."), "text/html")
    const nonce = parseDocument(ARTICLE, articleHtml("FortiSwitch campus", "High-density campus switch", "2026-11-30", "Port density matters for the campus core.").replace("<script>alert(1)</script>", "<script nonce=\"abc\">requestId=111</script>"), "text/html")
    const changed = parseDocument(ARTICLE, articleHtml("FortiSwitch campus", "High-density campus switch", "2026-12-02", "Port density changed for the campus core."), "text/html")
    expect(nonce.contentHash).toBe(stable.contentHash)
    expect(changed.contentHash).not.toBe(stable.contentHash)
    const bodies: Record<string, Page> = {
      [ARTICLE]: { status: 200, type: "text/html", body: articleHtml("FortiSwitch campus", "High-density campus switch", "2026-11-30", "Port density matters for the campus core.") },
    }
    const dedup = harness(bodies)
    register(dedup.store, "fortinet-one", "article", ARTICLE)
    await runLocalPipeline(dedup.deps)
    bodies[ARTICLE] = { status: 200, type: "text/html", body: articleHtml("FortiSwitch campus", "High-density campus switch", "2026-11-30", "Port density matters for the campus core.").replace("<script>alert(1)</script>", "<script nonce=\"req-222\">requestId=222</script>") }
    await runLocalPipeline(dedup.deps)
    dedup.store.close()
    const reopenedDedup = openAutomationStore({ path: dedup.dbPath, now: () => NOW })
    expect(reopenedDedup.snapshot([]).items.find((item) => item.url === ARTICLE)?.revisions).toHaveLength(1)
    bodies[ARTICLE] = { status: 200, type: "text/html", body: articleHtml("FortiSwitch campus", "High-density campus switch", "2026-12-02", "The campus port plan changed.") }
    await runLocalPipeline({ ...dedup.deps, store: reopenedDedup })
    expect(reopenedDedup.snapshot([]).items.find((item) => item.url === ARTICLE)?.revisions).toHaveLength(2)
    reopenedDedup.close()
    expect(() => ctx.store.transact("rollback-consent", (tx) => {
      tx.put("consents", { ...consent, status: "confirmed", withdrawnAt: null })
      throw new AutomationError("boom", "boom")
    })).toThrow(AutomationError)
    expect(ctx.store.transact("read-consent", (tx) => tx.get("consents", "sub-local-0001"))?.status).toBe("withdrawn")
  })

  it("keeps two Fortinet stories distinct and repairs only a newer source", () => {
    const decoded = parseDocument("https://www.netand.co.kr/news/quote", "<html><head><title>HIWARE &#034;access&#034; notice</title></head><body><p>Account scope.</p></body></html>", "text/html")
    expect(decoded.title).toBe('HIWARE "access" notice')
    const ctx = harness({})
    const gate = storyItem("item-storygate0000000001", "FortiGate branch refresh for 90G offices", "The 90G branch refresh lists office firewalls.")
    const stack = storyItem("item-storystack000000001", "FortiSwitch core stacking for the campus", "The campus core stacking lists FortiSwitch 600.")
    const drafted = ctx.store.transact("stories", (tx) => {
      tx.put("items", gate)
      tx.put("items", stack)
      const left = generateDraft(tx, gate, NOW)
      const right = generateDraft(tx, stack, NOW)
      return { left, right, repairs: left === undefined ? [] : suggestImprovements(tx, left, gate) }
    })
    expect(drafted.left?.title).toContain("90G")
    expect(drafted.right?.title).toContain("FortiSwitch")
    expect(drafted.left?.title).not.toBe(drafted.right?.title)
    expect(drafted.left?.summary).toContain("90G")
    expect(drafted.right?.summary).toContain("600")
    expect(drafted.left?.summary).not.toBe(drafted.right?.summary)
    expect(drafted.repairs).toEqual([])
    const newer = sourceItemSchema.parse({ ...gate, revision: 2, contentHash: "c".repeat(64), title: "FortiGate branch refresh revised", description: "Revised 90G notes." })
    const third = sourceItemSchema.parse({ ...gate, revision: 3, contentHash: "d".repeat(64), title: "FortiGate branch refresh third", description: "Third 90G notes." })
    const repaired = ctx.store.transact("repair", (tx) => {
      const current = tx.get("articles", drafted.left?.id ?? "")
      if (current === undefined) {
        throw new Error("missing draft")
      }
      const manual = articleSchema.parse({ ...current, manualFields: ["title", "summary"] })
      tx.put("articles", manual)
      tx.put("items", newer)
      const suggested = suggestImprovements(tx, manual, newer)
      const applied = applyImprovement(tx, suggested[0]?.id ?? "", NOW)
      const again = applyImprovement(tx, applied.id, NOW)
      const afterRepeat = tx.get("articles", manual.id)
      tx.put("items", third)
      const next = suggestImprovements(tx, afterRepeat ?? manual, third)
      const appliedThird = applyImprovement(tx, next[0]?.id ?? "", NOW)
      return {
        suggestedId: suggested[0]?.id,
        applied,
        again,
        afterRepeat,
        thirdId: next[0]?.id,
        appliedThird,
        article: tx.get("articles", manual.id),
        prior: tx.get("improvements", suggested[0]?.id ?? ""),
      }
    })
    expect(repaired.suggestedId).toBe("imp-storygate0000000001-r2")
    expect(repaired.applied.status).toBe("applied")
    expect(repaired.again).toEqual(repaired.applied)
    expect(repaired.afterRepeat?.revision).toBe((drafted.left?.revision ?? 0) + 1)
    expect(repaired.afterRepeat?.title).toBe(drafted.left?.title)
    expect(repaired.afterRepeat?.summary).toBe(drafted.left?.summary)
    expect(repaired.afterRepeat?.attribution.sourceTitle).toBe("FortiGate branch refresh revised")
    expect(repaired.thirdId).toBe("imp-storygate0000000001-r3")
    expect(repaired.appliedThird.status).toBe("applied")
    expect(repaired.article?.attribution.sourceRevision).toBe(3)
    expect(repaired.article?.attribution.sourceTitle).toBe("FortiGate branch refresh third")
    expect(repaired.article?.title).toBe(drafted.left?.title)
    expect(repaired.article?.summary).toBe(drafted.left?.summary)
    expect(repaired.article?.revision).toBe((drafted.left?.revision ?? 0) + 2)
    expect(repaired.prior?.status).toBe("applied")
    ctx.store.close()
  })
})

type Page = { readonly status: number; readonly type: string; readonly body: string }

function register(store: AutomationStore, id: string, kind: "article" | "article-index", url: string): void {
  store.transact("source.add", (tx) => {
    addSource(tx, sourceInputSchema.parse({
      id,
      name: id,
      kind,
      url,
      audiences: ["security"],
      enabled: true,
    }))
  })
}

function harness(pages: Record<string, Page>, lookups: Record<string, readonly string[]> = {}): {
  readonly store: AutomationStore
  readonly deps: {
    readonly store: AutomationStore
    readonly transport: SourceTransport
    readonly now: () => Date
    readonly previewDir: string
    readonly registryPath: string
  }
  readonly requests: string[]
  readonly headers: Array<Readonly<Record<string, string>>>
  readonly dbPath: string
} {
  const root = mkdtempSync(join(tmpdir(), "blro-domain-"))
  roots.push(root)
  const dbPath = join(root, "automation.sqlite")
  const store = openAutomationStore({ path: dbPath, now: () => NOW })
  const requests: string[] = []
  const headers: Array<Readonly<Record<string, string>>> = []
  const transport: SourceTransport = {
    lookup(hostname) {
      return Promise.resolve(lookups[hostname] ?? ["93.184.216.34"])
    },
    request(input: SourceRequest): Promise<SourceResponse> {
      requests.push(input.url)
      headers.push(input.headers)
      const page = pages[input.url]
      if (page === undefined) {
        return Promise.reject(new AutomationError("fetch-failed", "missing fixture"))
      }
      return Promise.resolve({
        status: page.status,
        headers: { "content-type": page.type },
        body: new TextEncoder().encode(page.body),
        truncated: false,
      })
    },
  }
  return {
    store,
    deps: { store, transport, now: () => NOW, previewDir: join(root, "preview"), registryPath: REGISTRY },
    requests,
    headers,
    dbPath,
  }
}

function modeOf(path: string): number {
  return statSync(path).mode & 0o777
}

function indexHtml(): string {
  return `<html><head><title>Blog index</title></head><body><time datetime="2026-12-01">footer</time><a href="https://www.fortinet.com/">home</a><a href="${INDEX}">blog</a><a href="${ARTICLE}">a</a><a href="${OTHER}">b</a><a href="https://evil.example/x">c</a></body></html>`
}

async function readCapped(body: string): Promise<{ readonly truncated: boolean; readonly body: Uint8Array }> {
  const dir = mkdtempSync(join(tmpdir(), "blro-tls-"))
  roots.push(dir)
  const keyPath = join(dir, "key.pem")
  const certPath = join(dir, "cert.pem")
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 })
  writeFileSync(keyPath, privateKey.export({ type: "pkcs8", format: "pem" }))
  execFileSync("openssl", ["req", "-new", "-x509", "-key", keyPath, "-out", certPath, "-days", "1", "-nodes", "-subj", "/CN=localhost", "-addext", "subjectAltName=DNS:localhost"])
  const cert = readFileSync(certPath)
  const key = readFileSync(keyPath)
  const server = createServer({ cert, key }, (_req, response) => {
    response.end(body)
  })
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve)
  })
  const address = server.address()
  if (address === null || typeof address === "string") {
    throw new Error("missing port")
  }
  try {
    return await nodeTransport({ ca: cert }).request({
      url: `https://localhost:${address.port}/large`,
      pinnedAddress: "127.0.0.1",
      headers: { accept: "text/html" },
      signal: AbortSignal.timeout(5_000),
    })
  } finally {
    server.close()
  }
}

function storyItem(id: string, title: string, description: string) {
  return sourceItemSchema.parse({
    id,
    sourceId: "fortinet-one",
    url: "https://www.fortinet.com/blog/story",
    kind: "article",
    title,
    observedAt: "2026-11-30",
    fetchedAt: NOW.toISOString(),
    contentHash: "b".repeat(64),
    revision: 1,
    status: "collected",
    failure: null,
    truncated: false,
    description,
    excerpt: description.slice(0, 180),
    revisions: [{ revision: 1, contentHash: "b".repeat(64), fetchedAt: NOW.toISOString(), observedAt: "2026-11-30" }],
  })
}

function articleHtml(title: string, description: string, day: string | null, paragraph: string): string {
  const meta = day === null ? "" : `<meta property="article:published_time" content="${day}T00:00:00Z">`
  return `<html><head><title>${title}</title><meta name="description" content="${description}">${meta}</head><body><script>alert(1)</script><p>${paragraph}</p></body></html>`
}
