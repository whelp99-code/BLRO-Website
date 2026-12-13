import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import {
  articleEditSchema,
  articleSchema,
  type Article,
  type ArticleEdit,
  type SourceItem,
} from "../../lib/automation/contracts.ts"
import { ACCESS, ADVISORY, GENERAL, SOC, STORAGE, SWITCHING, type Topic } from "./editorial-brief.ts"
import { AutomationError } from "./errors.ts"
import type { StoreTx } from "./store.ts"

export function generateDraft(tx: StoreTx, item: SourceItem, now: Date): Article | undefined {
  if (item.kind !== "article" || item.status === "failed" || item.contentHash === null || item.revision < 1) {
    return undefined
  }
  const id = `draft-${item.id.replace(/^item-/u, "")}`
  const existing = tx.get("articles", id)
  if (existing !== undefined && (existing.manualFields.length > 0 || existing.attribution.sourceRevision === item.revision)) {
    return existing
  }
  const article = articleSchema.parse({
    id,
    sourceItemId: item.id,
    title: draftTitle(item),
    summary: draftSummary(item),
    checklist: checklistFor(item),
    limits: limitsFor(item),
    excerpt: item.excerpt ?? clip(item.title ?? "본문 발췌를 확인하지 못했다", 180),
    attribution: {
      sourceUrl: item.url,
      sourceTitle: item.title,
      fetchedAt: item.fetchedAt,
      observedAt: item.observedAt,
      contentHash: item.contentHash,
      sourceRevision: item.revision,
    },
    status: existing?.status === "review" ? "review" : "draft",
    revision: (existing?.revision ?? 0) + 1,
    manualFields: existing?.manualFields ?? [],
    previewPath: existing?.previewPath ?? null,
    updatedAt: now.toISOString(),
  })
  tx.put("articles", article)
  return article
}

export function editArticle(tx: StoreTx, edit: ArticleEdit, now: Date): Article {
  const parsed = articleEditSchema.parse(edit)
  const current = tx.get("articles", parsed.articleId)
  if (current === undefined) {
    throw new AutomationError("article-missing", "article was not found")
  }
  const manual = new Set(current.manualFields)
  const next = { ...current, revision: current.revision + 1, updatedAt: now.toISOString() }
  if (parsed.title !== undefined) {
    next.title = parsed.title
    manual.add("title")
  }
  if (parsed.summary !== undefined) {
    next.summary = parsed.summary
    manual.add("summary")
  }
  if (parsed.checklist !== undefined) {
    next.checklist = parsed.checklist
    manual.add("checklist")
  }
  if (parsed.limits !== undefined) {
    next.limits = parsed.limits
    manual.add("limits")
  }
  next.manualFields = [...manual]
  const article = articleSchema.parse(next)
  tx.put("articles", article)
  return article
}

export function publishLocal(tx: StoreTx, articleId: string, previewDir: string, now: Date): Article {
  const current = tx.get("articles", articleId)
  if (current === undefined) {
    throw new AutomationError("article-missing", "article was not found")
  }
  assertPlain(current)
  const previewPath = join(previewDir, `${current.id}.mdx`)
  const document = previewDocument({ ...current, status: "review", previewPath })
  const existing = readPreview(previewPath)
  if (current.status === "review" && current.previewPath === previewPath && existing === document) {
    return current
  }
  mkdirSync(previewDir, { recursive: true })
  writeFileSync(previewPath, document, "utf8")
  const article = articleSchema.parse({
    ...current,
    status: "review",
    previewPath,
    updatedAt: now.toISOString(),
  })
  tx.put("articles", article)
  return article
}

export function previewDocument(article: Article): string {
  const updatedAt = article.updatedAt.slice(0, 10)
  return [
    "---",
    `contentId: ${article.id}`,
    `title: ${yamlString(article.title)}`,
    `summary: ${yamlString(article.summary)}`,
    `slug: ${article.id}`,
    "locale: ko",
    "status: review",
    `updatedAt: ${updatedAt}`,
    "audience:",
    "  - customer",
    "  - partner",
    "tags:",
    "  - official-notice",
    "evidenceRefs:",
    `  - ${yamlString(article.attribution.sourceUrl)}`,
    "claimIds: []",
    "approvalRefs: []",
    "---",
    "",
    `# ${article.title}`,
    "",
    article.summary,
    "",
    "## 발췌",
    article.excerpt,
    "",
    "## 확인 항목",
    ...article.checklist.map((item) => `- ${item}`),
    "",
    "## 한계",
    ...article.limits.map((item) => `- ${item}`),
    "",
    "## 출처",
    `원문: ${article.attribution.sourceUrl}`,
    `페이지에 적힌 날짜: ${article.attribution.observedAt ?? "없음"}`,
    `수집 시각: ${article.attribution.fetchedAt}`,
    `내용 지문: ${article.attribution.contentHash}`,
    "",
    "이 초안은 실행 파일이 아니다.",
    "",
  ].join("\n")
}

function yamlString(value: string): string {
  return `"${value.replaceAll("\\", "\\\\").replaceAll("\"", "\\\"")}"`
}

export function draftTitle(item: SourceItem): string {
  const observed = item.title?.replace(/\s+/gu, " ").trim() ?? ""
  if (observed.length >= 3) {
    return observed.slice(0, 100)
  }
  return `${vendorOf(item.url)} 공식 공지, 제목은 원문에 없다`.slice(0, 100)
}

export function draftSummary(item: SourceItem): string {
  const observed = (item.description ?? item.excerpt ?? "").replace(/\s+/gu, " ").trim()
  const fact = observed.length > 0 ? `원문에 적힌 설명: ${observed}` : `원문 제목: ${item.title ?? "없음"}`
  const dated = item.observedAt === null ? "작성일은 원문에 없다." : `페이지에 적힌 날짜는 ${item.observedAt}이다.`
  return `${fact} ${dated} 한국어 정리: 적용 범위와 지원 버전은 확인되지 않았다.`.slice(0, 240)
}

function checklistFor(item: SourceItem): readonly string[] {
  const checks = [...topicOf(item).questions, "BLRO 적용 대상과 지원 버전이 공지에 적혀 있는지 확인한다."]
  if (item.observedAt === null) {
    checks.push("날짜가 없으므로 최신 공지로 단정하지 않는다.")
  }
  return checks.slice(0, 8)
}

function limitsFor(item: SourceItem): readonly string[] {
  return [
    "BLRO 환경 적용 여부와 지원 버전은 확인되지 않았다.",
    "제품 성능이나 도입 효과는 이 초안에서 단정하지 않는다.",
    item.observedAt === null ? "작성일을 페이지에서 찾지 못했다." : `적힌 날짜 ${item.observedAt}은 우리 검증일이 아니다.`,
  ]
}

function vendorOf(url: string): string {
  const host = new URL(url).hostname
  if (host.endsWith("fortinet.com") || host.endsWith("fortiguard.com")) {
    return "Fortinet"
  }
  if (host.endsWith("cisco.com")) {
    return "Cisco"
  }
  if (host.endsWith("kaytus.com")) {
    return "KAYTUS"
  }
  if (host.endsWith("netand.co.kr")) {
    return "넷앤드"
  }
  return "공식 출처"
}

function topicOf(item: SourceItem): Topic {
  const blob = `${item.title ?? ""} ${item.description ?? ""} ${item.excerpt ?? ""}`
  if (/switch|campus|fortiswitch/iu.test(blob)) {
    return SWITCHING
  }
  if (/hci|storage|nutanix|petabyte/iu.test(blob)) {
    return STORAGE
  }
  if (/soc|agentic|security operations|\bai\b/iu.test(blob)) {
    return SOC
  }
  if (/access|identity|account|sase|hiware/iu.test(blob)) {
    return ACCESS
  }
  if (/cert|iec|psirt|advisory|cve/iu.test(blob)) {
    return ADVISORY
  }
  return GENERAL
}



function clip(value: string, max: number): string {
  const text = value.replace(/\s+/gu, " ").trim()
  return text.length > 0 ? text.slice(0, max) : "확인되지 않은 자료"
}

function readPreview(path: string): string | undefined {
  try {
    return readFileSync(path, "utf8")
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return undefined
    }
    throw error
  }
}

function assertPlain(article: Article): void {
  const blob = [article.title, article.summary, article.excerpt, ...article.checklist, ...article.limits].join("\n")
  if (/<script|<\/?[a-z]|\{[^}]+\}/iu.test(blob)) {
    throw new AutomationError("executable-content", "article text contains markup or an expression")
  }
}
