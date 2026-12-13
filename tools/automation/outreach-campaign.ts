import { campaignSchema, type Article, type AutomationId, type Campaign } from "../../lib/automation/contracts.ts"
import { AutomationError } from "./errors.ts"
import { putDelivery } from "./outreach-delivery.ts"
import { audienceLinks, deliveryId, isNightSeoul } from "./outreach-facts.ts"
import { canReceive } from "./outreach-grants.ts"
import { actionUrl, newsletterEml, promotionHtml, promotionMarkdown, writeText } from "./outreach-render.ts"
import { newId } from "./outreach-facts.ts"
import type { StoreTx } from "./store.ts"
import type { OutreachDeps } from "./outreach-types.ts"

export function createCampaign(deps: OutreachDeps, name: string, channel: Campaign["channel"]): Campaign {
  const row = campaignSchema.parse({
    id: newId("camp"),
    name,
    channel,
    status: "draft",
    sourceArticleId: null,
    sourceRevision: null,
    materializeAt: null,
    updatedAt: deps.now().toISOString(),
  })
  deps.store.transact("campaign.create", (tx) => tx.put("campaigns", row))
  return row
}

export function materializeCampaign(deps: OutreachDeps, campaignId: AutomationId): Campaign {
  return deps.store.transact("campaign.materialize", (tx) => {
    const current = tx.get("campaigns", campaignId)
    if (current === undefined) {
      throw new AutomationError("campaign-missing", "campaign was not found")
    }
    if (current.materializeAt !== null && Date.parse(current.materializeAt) > deps.now().getTime()) {
      throw new AutomationError("campaign-not-due", "campaign is scheduled later")
    }
    const articles = tx.list("articles").filter((article) => article.status === "review")
    const primary = articles[0]
    if (primary === undefined) {
      throw new AutomationError("campaign-empty", "no local review article")
    }
    const night = isNightSeoul(deps.now())
    for (const article of articles) {
      materializeArticle(deps, tx, current, article, night)
    }
    const saved = {
      ...current,
      status: "materialized" as const,
      sourceArticleId: primary.id,
      sourceRevision: primary.revision,
      materializeAt: current.materializeAt ?? deps.now().toISOString(),
      updatedAt: deps.now().toISOString(),
    }
    tx.put("campaigns", saved)
    return saved
  })
}

function materializeArticle(
  deps: OutreachDeps,
  tx: StoreTx,
  campaign: Campaign,
  article: Article,
  night: boolean,
): void {
  const item = tx.get("items", article.sourceItemId)
  const source = item === undefined ? undefined : tx.get("sources", item.sourceId)
  const when = deps.now().toISOString()
  if (campaign.channel === "promotion") {
    const key = `promotion:${campaign.id}:${article.id}:${article.revision}`
    const id = deliveryId(key)
    const links = audienceLinks(source, campaign.id, "promotion")
    writeText(deps.outboxDir, `promotion/${id}.md`, promotionMarkdown(article, links, when))
    writeText(deps.outboxDir, `promotion/${id}.html`, promotionHtml(article, links, when))
    putDelivery(deps, tx, {
      id,
      campaignId: campaign.id,
      subscriberId: null,
      kind: "promotion",
      artifactPath: `promotion/${id}.md`,
      sourceArticleId: article.id,
      sourceRevision: article.revision,
      idempotencyKey: key,
    })
    return
  }
  for (const consent of tx.list("consents")) {
    if (!canReceive(consent, deps.now(), night) || consent.unsubscribeToken === undefined) {
      continue
    }
    const key = `newsletter:${campaign.id}:${consent.id}:${article.id}:${article.revision}`
    const id = deliveryId(key)
    const prior = tx.list("outbox").find((item) => item.idempotencyKey === key)
    if (prior?.status === "suppressed") {
      continue
    }
    writeText(deps.outboxDir, `mail/${id}.eml`, newsletterEml({
      email: consent.email,
      unsubscribeUrl: actionUrl(deps.actionOrigin, "unsubscribe", consent.unsubscribeToken),
      article,
      links: audienceLinks(source, campaign.id, "email"),
      when: deps.now(),
      key,
    }))
    putDelivery(deps, tx, {
      id,
      campaignId: campaign.id,
      subscriberId: consent.id,
      kind: "newsletter",
      artifactPath: `mail/${id}.eml`,
      sourceArticleId: article.id,
      sourceRevision: article.revision,
      idempotencyKey: key,
    })
  }
}
