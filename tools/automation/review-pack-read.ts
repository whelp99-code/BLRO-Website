import { createHash } from "node:crypto"
import { existsSync, readFileSync, readdirSync } from "node:fs"
import { isAbsolute, join, relative, resolve } from "node:path"

import matter from "gray-matter"
import type { z } from "zod"

import { contentMetaSchema } from "../../lib/content/schema.ts"
import { AutomationError } from "./errors.ts"
import { readCaseRecords } from "./review-pack-cases.ts"
import {
  approvalRegistrySchema,
  type CaseRecord,
  type EvidenceCheck,
  type ExternalApproval,
  externalApprovalSchema,
  type PublicApproval,
  publicApprovalSchema,
} from "./review-pack-types.ts"

const TYPE_DIRECTORIES = {
  insights: "insight",
  projects: "project",
  services: "service",
} as const

const LOCALES = ["ko", "en"] as const

export type IndexedContent = {
  readonly type: string
  readonly status: string
  readonly claimIds: readonly string[]
  readonly approvalRefs: readonly string[]
  readonly evidenceRefs: readonly string[]
  readonly relativePath: string
  readonly digest: string
}

function readJson(filePath: string): unknown {
  try {
    return JSON.parse(readFileSync(filePath, "utf8"))
  } catch (error) {
    const message = error instanceof Error ? error.message : "unreadable"
    throw new AutomationError("review-registry-unreadable", message.slice(0, 200))
  }
}

export function loadApprovals<T>(filePath: string, rowSchema: z.ZodType<T>): readonly T[] {
  const parsed = approvalRegistrySchema.safeParse(readJson(filePath))
  if (!parsed.success) {
    throw new AutomationError("review-registry-unreadable", "approval registry failed schema")
  }
  return parsed.data.approvals.map((row) => {
    const loaded = rowSchema.safeParse(row)
    if (!loaded.success) {
      throw new AutomationError("review-registry-unreadable", "approval row failed schema")
    }
    return loaded.data
  })
}

export function externalDigest(record: CaseRecord): string {
  const payload = {
    evidenceId: record.evidenceId,
    customer: record.customer,
    productTag: record.productTag,
    category: record.category,
    featured: record.featured,
    fact: record.fact,
    sourceTitle: record.sourceTitle,
    sourceUrl: record.sourceUrl,
    verifiedAt: record.verifiedAt,
  }
  return createHash("sha256").update(JSON.stringify(payload)).digest("hex")
}

function contentDigest(type: string, body: string, meta: z.infer<typeof contentMetaSchema>): string {
  const approvedMeta = Object.fromEntries(Object.entries(meta).filter(([key]) => key !== "approvalRefs"))
  return createHash("sha256").update(JSON.stringify({ type, body, meta: approvedMeta })).digest("hex")
}

function reindex(repoRoot: string): ReadonlyMap<string, IndexedContent> {
  const indexed = new Map<string, IndexedContent>()
  for (const [directory, type] of Object.entries(TYPE_DIRECTORIES)) {
    for (const locale of LOCALES) {
      const folder = join(repoRoot, "content", directory, locale)
      if (!existsSync(folder)) {
        continue
      }
      for (const name of readdirSync(folder).filter((entry) => entry.endsWith(".mdx")).sort()) {
        const loaded = readContent(repoRoot, join(folder, name), type)
        indexed.set(loaded.contentId, loaded.item)
      }
    }
  }
  return indexed
}

function readContent(repoRoot: string, filePath: string, type: string): { readonly contentId: string; readonly item: IndexedContent } {
  let source: string
  try {
    source = readFileSync(filePath, "utf8")
  } catch (error) {
    const message = error instanceof Error ? error.message : "unreadable"
    throw new AutomationError("content-unreadable", message.slice(0, 200))
  }
  let parsed: ReturnType<typeof matter>
  try {
    parsed = matter(source)
  } catch (error) {
    const message = error instanceof Error ? error.message : "unreadable"
    throw new AutomationError("content-unreadable", message.slice(0, 200))
  }
  const meta = contentMetaSchema.safeParse(parsed.data)
  if (!meta.success) {
    throw new AutomationError("content-unreadable", `${filePath} frontmatter failed schema`)
  }
  const body = parsed.content.trim()
  const relativePath = relative(repoRoot, filePath)
  return {
    contentId: meta.data.contentId,
    item: {
      type,
      status: meta.data.status,
      claimIds: meta.data.claimIds,
      approvalRefs: meta.data.approvalRefs,
      evidenceRefs: meta.data.evidenceRefs,
      relativePath,
      digest: contentDigest(type, body, meta.data),
    },
  }
}

function confinedPath(repoRoot: string, refPath: string): string | undefined {
  if (refPath.length === 0 || refPath.includes("\0") || refPath.startsWith("/") || refPath.split("/").includes("..")) {
    return undefined
  }
  const resolved = resolve(repoRoot, refPath)
  const rel = relative(repoRoot, resolved)
  if (rel.startsWith("..") || isAbsolute(rel)) {
    return undefined
  }
  return resolved
}

export function checkRef(repoRoot: string, ref: string): EvidenceCheck {
  const range = /^([^:]+):(\d+)-(\d+)$/u.exec(ref)
  if (range !== null) {
    const relativePath = range[1] ?? ""
    const start = Number(range[2])
    const end = Number(range[3])
    const filePath = confinedPath(repoRoot, relativePath)
    if (filePath === undefined) {
      return { ref, kind: "file-range", verified: false, detail: "path-escapes-repo" }
    }
    const lines = existsSync(filePath) ? readFileSync(filePath, "utf8").split("\n") : []
    const verified = existsSync(filePath) && start >= 1 && end >= start && end <= lines.length
    return { ref, kind: "file-range", verified, detail: verified ? "range-present" : "range-missing" }
  }
  if (ref.startsWith("https://")) {
    return { ref, kind: "url", verified: false, detail: "remote-not-fetched" }
  }
  if (ref.includes(":")) {
    return { ref, kind: "token", verified: false, detail: "not-a-file" }
  }
  const filePath = confinedPath(repoRoot, ref)
  if (filePath === undefined) {
    return { ref, kind: "file", verified: false, detail: "path-escapes-repo" }
  }
  const present = existsSync(filePath)
  return { ref, kind: "file", verified: present, detail: present ? "file-present" : "file-missing" }
}

export function readRegistries(repoRoot: string): {
  readonly publicApprovals: readonly PublicApproval[]
  readonly externalApprovals: readonly ExternalApproval[]
  readonly content: ReadonlyMap<string, IndexedContent>
  readonly cases: readonly CaseRecord[]
} {
  const publicApprovals = loadApprovals(join(repoRoot, "content/_registry/public-approvals.json"), publicApprovalSchema)
  const externalApprovals = loadApprovals(join(repoRoot, "content/_registry/external-evidence-approvals.json"), externalApprovalSchema)
  const casePath = join(repoRoot, "lib/external-evidence.ts")
  const cases = existsSync(casePath) ? readCaseRecords(readFileSync(casePath, "utf8"), casePath) : []
  return { publicApprovals, externalApprovals, content: reindex(repoRoot), cases }
}
