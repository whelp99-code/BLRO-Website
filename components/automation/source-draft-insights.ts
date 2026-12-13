import type { Article, SourceItem } from "@/lib/automation/contracts.ts"
import { assertNever } from "./errors.ts"

export type CollectionInsight = {
  readonly collected: number
  readonly unchanged: number
  readonly failed: number
  readonly changedSinceBaseline: number
  readonly noBaseline: number
}

export type ItemReading = "failed" | "unchanged" | "changed" | "no-baseline"

export type DraftFlag = "undated" | "title-not-date" | "stale-revision" | "manual-kept"

const titleDate = /(?:19|20)\d{2}-\d{2}/u

export function collectionInsight(items: readonly SourceItem[]): CollectionInsight {
  const counts = { collected: 0, unchanged: 0, failed: 0, changedSinceBaseline: 0, noBaseline: 0 }
  for (const item of items) {
    switch (item.status) {
      case "collected":
        counts.collected += 1
        if (hasBaseline(item)) counts.changedSinceBaseline += 1
        else counts.noBaseline += 1
        break
      case "unchanged":
        counts.unchanged += 1
        break
      case "failed":
        counts.failed += 1
        break
      default:
        return assertNever(item.status)
    }
  }
  return counts
}

export function itemReading(item: SourceItem): ItemReading {
  switch (item.status) {
    case "failed":
      return "failed"
    case "unchanged":
      return "unchanged"
    case "collected":
      return hasBaseline(item) ? "changed" : "no-baseline"
    default:
      return assertNever(item.status)
  }
}

export function draftFlags(article: Article, item: SourceItem | undefined): readonly DraftFlag[] {
  const flags: DraftFlag[] = []
  if (article.attribution.observedAt === null) {
    flags.push("undated")
    if (titleDate.test(article.title)) flags.push("title-not-date")
  }
  if (item !== undefined && item.revision > article.attribution.sourceRevision) flags.push("stale-revision")
  if (article.manualFields.length > 0) flags.push("manual-kept")
  return flags
}

export function draftFlagValue(flags: readonly DraftFlag[]): string {
  return flags.join(",")
}

export function readingLabel(reading: ItemReading): string {
  switch (reading) {
    case "failed":
      return "실패"
    case "unchanged":
      return "변화 없음"
    case "changed":
      return "이전 개정과 다름"
    case "no-baseline":
      return "기준 없음"
    default:
      return assertNever(reading)
  }
}

export function draftFlagLabel(flag: DraftFlag, article: Article, item: SourceItem | undefined): string {
  switch (flag) {
    case "undated":
      return "관측일이 없습니다."
    case "title-not-date":
      return "제목의 날짜는 관측일이 아닙니다."
    case "stale-revision":
      return `출처 개정 ${item?.revision ?? article.attribution.sourceRevision}이 초안 근거 ${article.attribution.sourceRevision}보다 앞섭니다.`
    case "manual-kept":
      return "수동 편집은 유지됩니다."
    default:
      return assertNever(flag)
  }
}

function hasBaseline(item: SourceItem): boolean {
  return item.revisions.length >= 2
}
