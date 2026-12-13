import type { AutomationAction, AutomationSnapshot, Run, Schedule } from "@/lib/automation/contracts.ts"
import { assertNever } from "./errors.ts"

export function actionLabel(action: AutomationAction): string {
  switch (action.type) {
    case "source.add":
      return "출처 등록"
    case "source.collect":
      return "수집"
    case "article.generate":
      return "초안 만들기"
    case "article.edit":
      return "초안 저장"
    case "article.publishLocal":
      return "로컬 미리보기 갱신"
    case "improvement.apply":
      return "개선 적용"
    case "pipeline.run":
      return "자동화 실행"
    case "campaign.create":
      return "캠페인 만들기"
    case "campaign.materialize":
      return "자료 만들기"
    case "subscription.request":
      return "구독 요청"
    case "subscription.confirm":
      return "구독 확정"
    case "subscription.unsubscribe":
      return "구독 철회"
    case "schedule.configure":
      return "일정 저장"
    case "tick.due":
      return "기한 도래 실행"
    default:
      return assertNever(action)
  }
}

export function outcomeNotice(previous: AutomationSnapshot | null, next: AutomationSnapshot, action: AutomationAction): string {
  if (action.type !== "pipeline.run" && action.type !== "tick.due") return "반영했습니다."
  const before = new Map((previous?.runs ?? []).map((run) => [run.id, run.status]))
  const changed = next.runs.filter((run) => before.get(run.id) !== run.status)
  const partial = changed.find((run) => run.status === "partial")
  if (partial) return `일부만 반영되었습니다. ${partial.id}`
  const failed = changed.find((run) => run.status === "failed")
  if (failed) return `실행이 실패로 기록되었습니다. ${failed.id}`
  const completed = changed.find((run) => run.status === "completed")
  if (completed) return `로컬 실행을 마쳤습니다. ${completed.id}`
  return "응답을 반영했습니다. 새 실행 기록은 없습니다."
}

export function leaseLabel(schedule: Schedule): string {
  if (schedule.lease === null) return "비어 있음"
  return `점유 중 ${schedule.lease.owner}`
}

export function runLabel(run: Run): string {
  switch (run.status) {
    case "running":
      return "진행 중"
    case "partial":
      return "일부 반영"
    case "completed":
      return "마침"
    case "failed":
      return "실패"
    default:
      return assertNever(run.status)
  }
}

export function dash(value: string | null): string {
  return value ?? "없음"
}

export function modeLine(publishingEnabled: boolean, externalSendingEnabled: boolean): string {
  return `로컬 모드. 공개 발행 ${publishingEnabled ? "켜짐" : "꺼짐"}. 외부 발송 ${externalSendingEnabled ? "켜짐" : "꺼짐"}.`
}

export function collectionStatusLabel(status: "unknown" | "empty" | "collected" | "failed"): string {
  switch (status) {
    case "unknown":
      return "미수집"
    case "empty":
      return "항목 없음"
    case "collected":
      return "수집됨"
    case "failed":
      return "실패"
    default:
      return assertNever(status)
  }
}

export function sourceKindLabel(kind: "sitemap" | "article-index" | "article"): string {
  switch (kind) {
    case "sitemap":
      return "사이트맵"
    case "article-index":
      return "글 목록"
    case "article":
      return "글"
    default:
      return assertNever(kind)
  }
}

export function channelLabel(channel: "promotion" | "newsletter"): string {
  switch (channel) {
    case "promotion":
      return "홍보"
    case "newsletter":
      return "소식지"
    default:
      return assertNever(channel)
  }
}

export function deliveryKindLabel(kind: "promotion" | "newsletter" | "confirmation" | "artifact"): string {
  switch (kind) {
    case "promotion":
      return "홍보"
    case "newsletter":
      return "소식지"
    case "confirmation":
      return "확인"
    case "artifact":
      return "자료"
    default:
      return assertNever(kind)
  }
}

export function subscriberStatusLabel(status: "pending" | "confirmed" | "withdrawn"): string {
  switch (status) {
    case "pending":
      return "대기"
    case "confirmed":
      return "확인됨"
    case "withdrawn":
      return "철회"
    default:
      return assertNever(status)
  }
}
