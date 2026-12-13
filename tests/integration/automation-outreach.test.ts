// @vitest-environment node
import { mkdtempSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs"
import { DatabaseSync } from "node:sqlite"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { afterEach, describe, expect, it } from "vitest"

import { articleSchema, campaignSchema, consentRecordSchema, type Campaign, type DeliverySummary } from "@/lib/automation/contracts"
import { publishedRoutes } from "@/lib/navigation"
import { AutomationError } from "@/tools/automation/errors"
import { applyOutreachAction, exportDeliveryArtifact, previewOutreachToken } from "@/tools/automation/outreach"
import type { OutreachDeps } from "@/tools/automation/outreach"
import { openAutomationStore, type AutomationStore } from "@/tools/automation/store"

const EMAIL = "owner@example.com"
const ORIGIN = "http://127.0.0.1:4390"
const DAY = "2026-12-09T11:59:59.000Z"
const NIGHT = "2026-12-09T12:00:00.000Z"
const MORNING = "2026-12-08T23:00:00.000Z"
const roots: string[] = []

afterEach(() => {
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true })
  }
})

describe("automation outreach", () => {
  it("confirms from the local action link and leaves preview unchanged", () => {
    const harness = openHarness(DAY)
    const delivery = asDelivery(request(harness.deps, true, false))
    const token = linkToken(harness.deps.outboxDir, delivery.artifactPath, "confirm")
    const beforeAudit = auditCount(harness.store.path)
    const before = readConsent(harness.store.path).updatedAt
    const preview = previewOutreachToken(harness.deps, token)
    expect(preview.purpose).toBe("confirm")
    expect(preview.changed).toBe(false)
    expect(preview.status).toBe("pending")
    expect(preview.advertising).toBe(true)
    expect(preview.night).toBe(false)
    expect(preview.policyVersion).toBe("local-mailing-2026-12-09")
    expect("email" in preview).toBe(false)
    expect("token" in preview).toBe(false)
    expect(auditCount(harness.store.path)).toBe(beforeAudit)
    expect(readConsent(harness.store.path).updatedAt).toBe(before)
    expect(containsSecret(JSON.stringify(harness.store.snapshot([])), EMAIL)).toBe(false)
    expect(containsSecret(JSON.stringify(harness.store.snapshot([])), token)).toBe(false)
    expect(fileMode(harness.deps.outboxDir, delivery.artifactPath)).toBe(0o600)
    expect(headerValue(harness.deps.outboxDir, delivery.artifactPath, "Subject").includes("=?UTF-8?B?")).toBe(true)
    expect(hasText(harness.deps.outboxDir, delivery.artifactPath, `${ORIGIN}/automation/confirm?token=`)).toBe(true)
    expect(hasText(harness.deps.outboxDir, delivery.artifactPath, "https://blro.co.kr/automation")).toBe(false)
    applyOutreachAction(harness.deps, { type: "subscription.confirm", token })
    expect(harness.store.snapshot([]).subscribers[0]?.status).toBe("confirmed")
    harness.store.close()
  })

  it("renews an expired confirmation token and keeps the unsubscribe token distinct", () => {
    const harness = openHarness(DAY)
    const first = asDelivery(request(harness.deps, true, false))
    const oldConfirm = linkToken(harness.deps.outboxDir, first.artifactPath, "confirm")
    const unsubscribe = linkToken(harness.deps.outboxDir, first.artifactPath, "unsubscribe")
    expect(() => applyOutreachAction(harness.deps, { type: "subscription.confirm", token: unsubscribe })).toThrow(AutomationError)
    expect(() => applyOutreachAction(harness.deps, { type: "subscription.unsubscribe", token: oldConfirm })).toThrow(AutomationError)
    harness.clock.current = new Date(Date.parse(DAY) + 49 * 60 * 60 * 1000)
    const second = asDelivery(request(harness.deps, true, false))
    const renewed = linkToken(harness.deps.outboxDir, second.artifactPath, "confirm")
    expect(renewed === oldConfirm).toBe(false)
    expect(() => applyOutreachAction(harness.deps, { type: "subscription.confirm", token: oldConfirm })).toThrow(AutomationError)
    applyOutreachAction(harness.deps, { type: "subscription.confirm", token: renewed })
    expect(harness.store.snapshot([]).subscribers[0]?.status).toBe("confirmed")
    expect(linkToken(harness.deps.outboxDir, second.artifactPath, "unsubscribe") === unsubscribe).toBe(true)
    applyOutreachAction(harness.deps, { type: "subscription.unsubscribe", token: unsubscribe })
    expect(harness.store.snapshot([]).subscribers[0]?.status).toBe("withdrawn")
    harness.store.close()
  })

  it("requires a new confirmation before an upgraded grant and suppresses withdrawn mail", () => {
    const harness = openHarness(DAY)
    seedArticle(harness.store)
    const first = asDelivery(request(harness.deps, true, false))
    const confirm = linkToken(harness.deps.outboxDir, first.artifactPath, "confirm")
    const unsubscribe = linkToken(harness.deps.outboxDir, first.artifactPath, "unsubscribe")
    const consentedAt = readConsent(harness.store.path).consentedAt
    applyOutreachAction(harness.deps, { type: "subscription.confirm", token: confirm })
    const campaign = asCampaign(applyOutreachAction(harness.deps, { type: "campaign.create", name: "revision mail", channel: "newsletter" }))
    applyOutreachAction(harness.deps, { type: "campaign.materialize", campaignId: campaign.id })
    expect(eligible(harness.store, "newsletter")).toHaveLength(1)
    const upgraded = asDelivery(applyOutreachAction(harness.deps, {
      type: "subscription.request",
      email: EMAIL,
      consent: { advertising: true, privacy: true, night: true },
    }))
    expect(harness.store.snapshot([]).subscribers[0]?.status).toBe("pending")
    expect(readConsent(harness.store.path).consentedAt).toBe(consentedAt)
    expect(readConsent(harness.store.path).policyVersion).toBe("local-mailing-2026-12-09")
    expect(() => applyOutreachAction(harness.deps, { type: "subscription.confirm", token: confirm })).toThrow(AutomationError)
    expect(() => applyOutreachAction(harness.deps, { type: "subscription.confirm", token: unsubscribe })).toThrow(AutomationError)
    applyOutreachAction(harness.deps, { type: "subscription.confirm", token: linkToken(harness.deps.outboxDir, upgraded.artifactPath, "confirm") })
    expect(harness.store.snapshot([]).subscribers[0]?.status).toBe("confirmed")
    applyOutreachAction(harness.deps, { type: "subscription.unsubscribe", token: unsubscribe })
    expect(harness.store.snapshot([]).outbox.filter((item) => item.subscriberId !== undefined && item.subscriberId !== null && item.kind !== "artifact").every((item) => item.status === "suppressed")).toBe(true)
    expect(statSync(join(harness.deps.outboxDir, first.artifactPath)).isFile()).toBe(true)
    const mailed = harness.store.snapshot([]).outbox.find((item) => item.kind === "newsletter")
    if (mailed === undefined) {
      throw new Error("newsletter missing")
    }
    expect(() => exportDeliveryArtifact(harness.deps, mailed.id)).toThrow(AutomationError)
    harness.store.close()
  })

  it("skips unconfirmed and night deliveries, then writes a morning newsletter once", () => {
    const day = openHarness(DAY)
    seedArticle(day.store)
    request(day.deps, true, false)
    const pendingCampaign = asCampaign(applyOutreachAction(day.deps, { type: "campaign.create", name: "pending mail", channel: "newsletter" }))
    applyOutreachAction(day.deps, { type: "campaign.materialize", campaignId: pendingCampaign.id })
    expect(eligible(day.store, "newsletter")).toHaveLength(0)
    expect(asCampaign(applyOutreachAction(day.deps, { type: "campaign.materialize", campaignId: pendingCampaign.id })).status).toBe("materialized")
    day.store.close()

    const night = openHarness(NIGHT)
    seedArticle(night.store)
    const nightDelivery = asDelivery(request(night.deps, true, false))
    applyOutreachAction(night.deps, { type: "subscription.confirm", token: linkToken(night.deps.outboxDir, nightDelivery.artifactPath, "confirm") })
    const nightCampaign = asCampaign(applyOutreachAction(night.deps, { type: "campaign.create", name: "night mail", channel: "newsletter" }))
    applyOutreachAction(night.deps, { type: "campaign.materialize", campaignId: nightCampaign.id })
    expect(eligible(night.store, "newsletter")).toHaveLength(0)
    night.store.close()

    const morning = openHarness(MORNING)
    seedArticle(morning.store)
    const morningDelivery = asDelivery(request(morning.deps, true, false))
    applyOutreachAction(morning.deps, { type: "subscription.confirm", token: linkToken(morning.deps.outboxDir, morningDelivery.artifactPath, "confirm") })
    const morningCampaign = asCampaign(applyOutreachAction(morning.deps, { type: "campaign.create", name: "morning mail", channel: "newsletter" }))
    applyOutreachAction(morning.deps, { type: "campaign.materialize", campaignId: morningCampaign.id })
    const mailed = eligible(morning.store, "newsletter")
    expect(mailed).toHaveLength(1)
    const mail = mailed[0]
    if (mail === undefined) {
      throw new Error("newsletter missing")
    }
    expect(hasHeader(morning.deps.outboxDir, mail.artifactPath, "List-Unsubscribe-Post: List-Unsubscribe=One-Click")).toBe(true)
    expect(hasText(morning.deps.outboxDir, mail.artifactPath, `${ORIGIN}/automation/unsubscribe?token=`)).toBe(true)
    morning.store.close()
  })

  it("materializes a due promotion after the clock and rolls back a failed write", () => {
    const harness = openHarness(DAY)
    seedArticle(harness.store)
    const campaign = asCampaign(applyOutreachAction(harness.deps, { type: "campaign.create", name: "local promotion", channel: "promotion" }))
    harness.store.transact("campaign.schedule", (tx) => {
      const current = tx.get("campaigns", campaign.id)
      if (current === undefined) {
        throw new Error("campaign missing")
      }
      tx.put("campaigns", campaignSchema.parse({ ...current, materializeAt: "2026-12-09T18:00:00.000Z" }))
    })
    expect(() => applyOutreachAction(harness.deps, { type: "campaign.materialize", campaignId: campaign.id })).toThrow(AutomationError)
    expect(harness.store.snapshot([]).campaigns[0]?.status).toBe("draft")
    const blocked = join(harness.root, "blocked-outbox")
    writeFileSync(blocked, "not a directory")
    expect(() => applyOutreachAction({ ...harness.deps, outboxDir: blocked }, { type: "campaign.materialize", campaignId: campaign.id })).toThrow(AutomationError)
    expect(harness.store.snapshot([]).campaigns[0]?.status).toBe("draft")
    expect(harness.store.snapshot([]).outbox).toHaveLength(0)
    harness.clock.current = new Date("2026-12-09T18:00:00.000Z")
    applyOutreachAction(harness.deps, { type: "campaign.materialize", campaignId: campaign.id })
    const delivery = eligible(harness.store, "promotion")[0]
    if (delivery === undefined) {
      throw new Error("promotion missing")
    }
    const hrefs = hrefsIn(harness.deps.outboxDir, delivery.artifactPath.replace(/\.md$/u, ".html"))
    expect(hrefs.length).toBeGreaterThan(0)
    for (const href of hrefs) {
      const url = new URL(href.replaceAll("&amp;", "&"))
      expect(publishedRoutes.has(url.pathname)).toBe(true)
      expect(url.searchParams.get("utm_medium")).toBe("promotion")
      expect(url.origin).toBe("https://blro.co.kr")
    }
    const before = statSync(join(harness.deps.outboxDir, delivery.artifactPath)).size
    harness.store.close()
    const reopened = openAutomationStore({ path: join(harness.root, "state.sqlite"), now: () => harness.clock.current })
    const again = asCampaign(applyOutreachAction({ store: reopened, now: () => harness.clock.current, outboxDir: harness.deps.outboxDir, actionOrigin: ORIGIN }, {
      type: "campaign.materialize",
      campaignId: campaign.id,
    }))
    expect(again.id).toBe(campaign.id)
    expect(reopened.snapshot([]).outbox.filter((item) => item.kind === "promotion" && item.status === "materialized")).toHaveLength(1)
    expect(statSync(join(harness.deps.outboxDir, delivery.artifactPath)).size).toBe(before)
    const exported = exportDeliveryArtifact({ store: reopened, now: () => harness.clock.current, outboxDir: harness.deps.outboxDir, actionOrigin: ORIGIN }, delivery.id)
    const envelope: unknown = JSON.parse(readFileSync(join(harness.deps.outboxDir, exported.artifactPath), "utf8"))
    if (typeof envelope !== "object" || envelope === null || !("externalSendingEnabled" in envelope)) {
      throw new Error("export envelope missing")
    }
    expect(envelope.externalSendingEnabled).toBe(false)
    reopened.close()
  })
})

type Harness = {
  readonly root: string
  readonly clock: { current: Date }
  readonly store: AutomationStore
  readonly deps: OutreachDeps
}

function openHarness(at: string): Harness {
  const root = mkdtempSync(join(tmpdir(), "blro-outreach-"))
  roots.push(root)
  const clock = { current: new Date(at) }
  const outboxDir = join(root, "outbox")
  mkdirSync(outboxDir, { mode: 0o700 })
  const store = openAutomationStore({ path: join(root, "state.sqlite"), now: () => clock.current })
  return { root, clock, store, deps: { store, now: () => clock.current, outboxDir, actionOrigin: ORIGIN } }
}

function request(deps: OutreachDeps, advertising: boolean, night: boolean) {
  return applyOutreachAction(deps, {
    type: "subscription.request",
    email: EMAIL,
    consent: { advertising, privacy: true, night },
  })
}

function seedArticle(store: AutomationStore): void {
  store.transact("article.seed", (tx) => {
    tx.put("articles", articleSchema.parse({
      id: "draft-local-review-01",
      sourceItemId: "item-local-review-01",
      title: "Fortinet 공지, 적용 범위는 미확인",
      summary: "공식 글의 제목만 확인했다. BLRO 적용 여부는 확인되지 않았다.",
      checklist: ["원문에서 대상 모델을 확인한다."],
      limits: ["BLRO 적용 여부는 확인되지 않았다."],
      excerpt: "Port density matters",
      attribution: {
        sourceUrl: "https://www.fortinet.com/blog/example",
        sourceTitle: "Example",
        fetchedAt: "2026-12-09T03:00:00.000Z",
        observedAt: "2026-11-30",
        contentHash: "ab".repeat(32),
        sourceRevision: 1,
      },
      status: "review",
      revision: 1,
      manualFields: [],
      previewPath: null,
      updatedAt: "2026-12-09T03:00:00.000Z",
    }))
  })
}

function asDelivery(value: ReturnType<typeof applyOutreachAction>): DeliverySummary {
  if (!("artifactPath" in value)) {
    throw new Error("delivery missing")
  }
  return value
}

function asCampaign(value: ReturnType<typeof applyOutreachAction>): Campaign {
  if (!("channel" in value)) {
    throw new Error("campaign missing")
  }
  return value
}

function eligible(store: AutomationStore, kind: DeliverySummary["kind"]): DeliverySummary[] {
  return store.snapshot([]).outbox.filter((item) => item.kind === kind && item.status === "materialized")
}

function linkToken(outboxDir: string, relativePath: string, purpose: "confirm" | "unsubscribe"): string {
  const marker = `/automation/${purpose}?token=`
  const text = readFileSync(join(outboxDir, relativePath), "utf8")
  const start = text.indexOf(marker)
  if (start < 0) {
    throw new Error("action link missing")
  }
  const token = decodeURIComponent(text.slice(start + marker.length).split(/[\s<>]/u)[0] ?? "")
  if (token.length < 16) {
    throw new Error("action link missing")
  }
  return token
}

function readConsent(path: string) {
  const db = new DatabaseSync(path, { readOnly: true })
  try {
    const row = db.prepare("SELECT payload FROM records WHERE collection = ?").get("consents")
    if (row === undefined || typeof row !== "object" || row === null || !("payload" in row) || typeof row["payload"] !== "string") {
      throw new Error("consent missing")
    }
    return consentRecordSchema.parse(JSON.parse(row["payload"]))
  } finally {
    db.close()
  }
}

function auditCount(path: string): number {
  const db = new DatabaseSync(path, { readOnly: true })
  try {
    const row = db.prepare("SELECT COUNT(*) AS n FROM audit").get()
    if (typeof row !== "object" || row === null || !("n" in row) || typeof row["n"] !== "number") {
      throw new Error("audit missing")
    }
    return row["n"]
  } finally {
    db.close()
  }
}

function containsSecret(snapshot: string, secret: string): boolean {
  return snapshot.includes(secret)
}

function fileMode(outboxDir: string, relativePath: string): number {
  return statSync(join(outboxDir, relativePath)).mode & 0o777
}

function hasText(outboxDir: string, relativePath: string, needle: string): boolean {
  return readFileSync(join(outboxDir, relativePath), "utf8").includes(needle)
}

function hasHeader(outboxDir: string, relativePath: string, header: string): boolean {
  return readFileSync(join(outboxDir, relativePath), "utf8").split("\r\n").some((line) => line.startsWith(header))
}

function headerValue(outboxDir: string, relativePath: string, name: string): string {
  return readFileSync(join(outboxDir, relativePath), "utf8").split("\r\n").find((line) => line.startsWith(`${name}: `)) ?? ""
}

function hrefsIn(outboxDir: string, relativePath: string): string[] {
  return [...readFileSync(join(outboxDir, relativePath), "utf8").matchAll(/href="([^"]+)"/gu)].map((match) => match[1] ?? "")
}
