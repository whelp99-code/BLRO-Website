import { sourceInputSchema, type DomainAction } from "../../lib/automation/contracts.ts"
import { OFFICIAL_SOURCE_INPUTS } from "./defaults.ts"
import { AutomationError } from "./errors.ts"
import { editArticle, generateDraft, publishLocal } from "./editorial.ts"
import { applyImprovement, suggestImprovements } from "./improvements.ts"
import { readReviewDue } from "./review-due.ts"
import { addSource, collectSource, type SourceTransport } from "./sources.ts"
import type { AutomationStore } from "./store.ts"

export type DomainDeps = {
  readonly store: AutomationStore
  readonly transport: SourceTransport
  readonly now: () => Date
  readonly previewDir: string
  readonly registryPath: string
}

export type PipelineResult = {
  readonly drafted: number
  readonly applied: number
  readonly previews: number
  readonly failedSources: number
}

export async function applyDomainAction(deps: DomainDeps, action: DomainAction): Promise<void> {
  if (action.type === "source.add") {
    deps.store.transact("source.add", (tx) => addSource(tx, action.source))
    return
  }
  if (action.type === "source.collect") {
    const ids = deps.store.transact("source.list", (tx) => tx.list("sources").map((source) => source.id))
    if (action.sourceId !== undefined && !ids.includes(action.sourceId)) {
      throw new AutomationError("source-missing", "source was not registered")
    }
    const selected = action.sourceId === undefined ? ids : [action.sourceId]
    for (const sourceId of selected) {
      await collectSource(deps.store, sourceId, deps.transport, deps.now())
    }
    return
  }
  if (action.type === "article.generate") {
    deps.store.transact("article.generate", (tx) => {
      const item = tx.get("items", action.sourceItemId)
      if (item === undefined) {
        throw new AutomationError("item-missing", "source item was not found")
      }
      generateDraft(tx, item, deps.now())
    })
    return
  }
  if (action.type === "article.edit") {
    deps.store.transact("article.edit", (tx) => editArticle(tx, action.edit, deps.now()))
    return
  }
  if (action.type === "article.publishLocal") {
    deps.store.transact("article.publishLocal", (tx) => publishLocal(tx, action.articleId, deps.previewDir, deps.now()))
    return
  }
  if (action.type === "improvement.apply") {
    deps.store.transact("improvement.apply", (tx) => applyImprovement(tx, action.improvementId, deps.now()))
    return
  }
  await runLocalPipeline(deps)
}

export async function runLocalPipeline(deps: DomainDeps): Promise<PipelineResult> {
  const ids = deps.store.transact("pipeline.sources", (tx) => tx.list("sources").filter((source) => source.enabled).map((source) => source.id))
  let failedSources = 0
  for (const sourceId of ids) {
    const result = await collectSource(deps.store, sourceId, deps.transport, deps.now())
    if (result.status === "failed") {
      failedSources += 1
    }
  }
  return deps.store.transact("pipeline.draft", (tx) => {
    let drafted = 0
    let applied = 0
    let previews = 0
    for (const item of tx.list("items")) {
      const article = generateDraft(tx, item, deps.now())
      if (article === undefined) {
        continue
      }
      drafted += 1
      const suggestions = suggestImprovements(tx, article, item)
      for (const suggestion of suggestions) {
        const outcome = applyImprovement(tx, suggestion.id, deps.now())
        if (outcome.status === "applied") {
          applied += 1
        }
      }
      const current = tx.get("articles", article.id)
      if (current !== undefined) {
        publishLocal(tx, current.id, deps.previewDir, deps.now())
        previews += 1
      }
    }
    return { drafted, applied, previews, failedSources }
  })
}

export function seedOfficialSources(store: AutomationStore): void {
  store.transact("source.seed", (tx) => {
    for (const input of OFFICIAL_SOURCE_INPUTS) {
      if (tx.get("sources", input.id) === undefined) {
        addSource(tx, sourceInputSchema.parse(input))
      }
    }
  })
}

export function snapshotWithReviews(deps: DomainDeps) {
  const reviewDue = readReviewDue(deps.registryPath, deps.now())
  return deps.store.snapshot(reviewDue)
}
