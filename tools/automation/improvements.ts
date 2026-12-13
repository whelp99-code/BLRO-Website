import {
  articleSchema,
  improvementSchema,
  type Article,
  type Improvement,
  type SourceItem,
} from "../../lib/automation/contracts.ts"
import { draftSummary, draftTitle } from "./editorial.ts"
import { AutomationError } from "./errors.ts"
import type { StoreTx } from "./store.ts"

export function suggestImprovements(tx: StoreTx, article: Article, item: SourceItem | undefined): readonly Improvement[] {
  if (item === undefined || item.revision <= article.attribution.sourceRevision) {
    return []
  }
  const itemSuggestion = suggestion(article, item.revision)
  const existing = tx.get("improvements", itemSuggestion.id)
  if (existing !== undefined && existing.status !== "suggested") {
    return []
  }
  tx.put("improvements", itemSuggestion)
  return [itemSuggestion]
}

export function applyImprovement(tx: StoreTx, improvementId: string, now: Date): Improvement {
  const current = tx.get("improvements", improvementId)
  if (current === undefined) {
    throw new AutomationError("improvement-missing", "improvement was not found")
  }
  if (current.status === "applied") {
    return current
  }
  const article = tx.get("articles", current.articleId)
  if (article === undefined) {
    throw new AutomationError("article-missing", "article was not found")
  }
  if (article.manualFields.includes("attribution") || article.revision !== current.baseRevision) {
    const blocked = improvementSchema.parse({ ...current, status: "blocked" })
    tx.put("improvements", blocked)
    return blocked
  }
  const item = tx.get("items", article.sourceItemId)
  const next = applyStale(article, item, now)
  tx.put("articles", next)
  const applied = improvementSchema.parse({ ...current, status: "applied", baseRevision: next.revision })
  tx.put("improvements", applied)
  return applied
}

function applyStale(article: Article, item: SourceItem | undefined, now: Date): Article {
  if (item === undefined || item.contentHash === null || item.revision <= article.attribution.sourceRevision) {
    throw new AutomationError("stale-source", "newer source item is missing")
  }
  const titleKept = article.manualFields.includes("title")
  const summaryKept = article.manualFields.includes("summary")
  return articleSchema.parse({
    ...article,
    title: titleKept ? article.title : draftTitle(item),
    summary: summaryKept ? article.summary : draftSummary(item),
    attribution: {
      ...article.attribution,
      fetchedAt: item.fetchedAt,
      observedAt: item.observedAt,
      contentHash: item.contentHash,
      sourceRevision: item.revision,
      sourceTitle: item.title,
    },
    revision: article.revision + 1,
    updatedAt: now.toISOString(),
  })
}

function suggestion(article: Article, sourceRevision: number): Improvement {
  return improvementSchema.parse({
    id: `imp-${article.id.replace(/^draft-/u, "")}-r${sourceRevision}`,
    articleId: article.id,
    kind: "stale-source",
    status: "suggested",
    reason: article.manualFields.includes("title") || article.manualFields.includes("summary")
      ? `출처 개정 ${sourceRevision}을 기록했다. 수동 제목 또는 요약은 이 개정과 대조하지 않았다.`
      : `출처 개정 ${sourceRevision}의 제목과 요약을 다시 적었다.`,
    baseRevision: article.revision,
  })
}
