// @vitest-environment node
import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { afterEach, describe, expect, it } from "vitest"

const NODE = process.execPath
const REPO = process.cwd()
const OBSERVED_ON = "2026-12-13"
const dirs: string[] = []
const links: string[] = []

function hash(filePath: string): string {
  return createHash("sha256").update(readFileSync(filePath)).digest("hex")
}

function trackDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  dirs.push(dir)
  return dir
}

function run(args: readonly string[]): { readonly status: number; readonly stdout: string; readonly stderr: string } {
  try {
    const stdout = execFileSync(NODE, ["--experimental-transform-types", "tools/automation/review-pack.ts", ...args], {
      cwd: REPO,
      encoding: "utf8",
      env: { ...process.env, GIT_MASTER: "1" },
    })
    return { status: 0, stdout, stderr: "" }
  } catch (error) {
    if (!(error instanceof Error)) {
      return { status: 1, stdout: "", stderr: "unknown failure" }
    }
    const status = "status" in error && typeof error.status === "number" ? error.status : 1
    const stdout = "stdout" in error && typeof error.stdout === "string" ? error.stdout : ""
    const stderr = "stderr" in error && typeof error.stderr === "string" ? error.stderr : ""
    return { status, stdout, stderr }
  }
}

function writeFixture(name: string): { readonly root: string; readonly out: string } {
  const root = trackDir(`review-pack-repo-${name}-`)
  const out = trackDir(`review-pack-out-${name}-`)
  mkdirSync(join(root, "content/_registry"), { recursive: true })
  mkdirSync(join(root, "content/insights/ko"), { recursive: true })
  writeFileSync(join(root, "content/_registry/external-evidence-approvals.json"), JSON.stringify({ approvals: [] }))
  return { root, out }
}

function mdx(evidenceRef: string, approvalRef = "approval-sample"): string {
  return `---
contentId: insight-sample
title: "Sample insight title"
summary: "A sample summary long enough for the schema."
slug: sample
locale: ko
status: approved
publishedAt: 2026-08-01
updatedAt: 2026-08-01
audience: [customer]
tags: [sample]
evidenceRefs:
  - ${evidenceRef}
claimIds: [claim-sample]
approvalRefs: [${approvalRef}]
relatedContent: []
---
Original body.
`
}

function registry(input: {
  readonly contentSha256: string
  readonly evidenceRefs: readonly string[]
  readonly reviewAt?: string
  readonly publicScopes?: readonly string[]
}): string {
  return JSON.stringify({
    approvals: [{
      approvalId: "approval-sample",
      contentId: "insight-sample",
      claimId: "claim-sample",
      approverRole: "publication-approver",
      locale: "ko",
      publicScopes: input.publicScopes ?? ["website:public:ko"],
      evidenceRefs: input.evidenceRefs,
      contentSha256: input.contentSha256,
      reviewAt: input.reviewAt ?? "2026-11-01",
      expiresAt: "2027-07-14",
    }],
  })
}

function readPack(out: string): { readonly records: readonly { readonly action: string; readonly digest: { readonly drift: string; readonly current: string }; readonly evidence: readonly { readonly verified: boolean; readonly detail: string }[]; readonly eligibleForAutomaticApproval: boolean; readonly links: readonly string[]; readonly scopeDrift: boolean; readonly evidenceRefsDrift: boolean }[]; readonly eligibility: { readonly eligibleForAutomaticApproval: boolean }; readonly counts: { readonly duePublic: number; readonly dueExternal: number; readonly excludedNotDue: number } } {
  const parsed: unknown = JSON.parse(readFileSync(join(out, "review-pack.json"), "utf8"))
  if (!isPack(parsed)) {
    throw new Error("pack shape")
  }
  return parsed
}

function isPack(value: unknown): value is ReturnType<typeof readPack> {
  return typeof value === "object" && value !== null && "records" in value && "eligibility" in value && "counts" in value
}

afterEach(() => {
  for (const link of links.splice(0, links.length)) {
    unlinkSync(link)
  }
  for (const dir of dirs.splice(0, dirs.length)) {
    rmSync(dir, { recursive: true, force: true })
  }
})

describe("owner review pack", () => {
  it("rejects a malformed registry and writes no pack", () => {
    const { root, out } = writeFixture("malformed")
    writeFileSync(join(root, "content/_registry/public-approvals.json"), "{")
    const result = run(["--repo", root, "--out-dir", out, "--now", OBSERVED_ON])
    expect(result.status).toBe(1)
    expect(result.stderr).toContain("review-registry-unreadable")
    expect(() => readFileSync(join(out, "review-pack.json"))).toThrow()
  })

  it("rejects an impossible calendar date", () => {
    const { root, out } = writeFixture("date")
    writeFileSync(join(root, "content/insights/ko/sample.mdx"), mdx("notes.md:1-1"))
    writeFileSync(join(root, "content/_registry/public-approvals.json"), registry({ contentSha256: "a".repeat(64), evidenceRefs: ["notes.md:1-1"], reviewAt: "2026-02-31" }))
    const result = run(["--repo", root, "--out-dir", out, "--now", OBSERVED_ON])
    expect(result.status).toBe(1)
    expect(result.stderr).toContain("review-registry-unreadable")
    expect(() => readFileSync(join(out, "review-pack.json"))).toThrow()
  })

  it("marks missing local evidence unverified and ineligible", () => {
    const { root, out } = writeFixture("unverified")
    writeFileSync(join(root, "content/insights/ko/sample.mdx"), mdx("missing-evidence.md:1-2"))
    writeFileSync(join(root, "content/_registry/public-approvals.json"), registry({ contentSha256: "a".repeat(64), evidenceRefs: ["missing-evidence.md:1-2"] }))
    const result = run(["--repo", root, "--out-dir", out, "--now", OBSERVED_ON])
    expect(result.status).toBe(0)
    const first = readPack(out)
    const record = first.records[0]
    if (record === undefined) {
      throw new Error("missing record")
    }
    const alignedOut = trackDir("review-pack-aligned-")
    writeFileSync(join(root, "content/_registry/public-approvals.json"), registry({ contentSha256: record.digest.current, evidenceRefs: ["missing-evidence.md:1-2"] }))
    const aligned = run(["--repo", root, "--out-dir", alignedOut, "--now", OBSERVED_ON])
    expect(aligned.status).toBe(0)
    const pack = readPack(alignedOut)
    expect(pack.records[0]?.digest.drift).toBe("match")
    expect(pack.records[0]?.evidence[0]?.verified).toBe(false)
    expect(pack.records[0]?.action).toBe("evidence-unverified-do-not-renew")
    expect(pack.eligibility.eligibleForAutomaticApproval).toBe(false)
  })

  it("reports changed evidence as digest mismatch and does not rewrite the registry", () => {
    const { root, out } = writeFixture("changed")
    const registryPath = join(root, "content/_registry/public-approvals.json")
    writeFileSync(join(root, "content/insights/ko/sample.mdx"), mdx("missing-evidence.md:1-2"))
    writeFileSync(registryPath, registry({ contentSha256: "b".repeat(64), evidenceRefs: ["missing-evidence.md:1-2"] }))
    const before = hash(registryPath)
    const first = run(["--repo", root, "--out-dir", out, "--now", OBSERVED_ON])
    expect(first.status).toBe(0)
    const pack = readPack(out)
    expect(pack.records[0]?.digest.drift).toBe("mismatch")
    expect(pack.records[0]?.action).toBe("digest-changed-do-not-renew")
    expect(hash(registryPath)).toBe(before)
    const current = pack.records[0]?.digest.current
    if (current === undefined) {
      throw new Error("missing digest")
    }
    writeFileSync(registryPath, registry({ contentSha256: current, evidenceRefs: ["missing-evidence.md:1-2"] }))
    writeFileSync(join(root, "content/insights/ko/sample.mdx"), mdx("missing-evidence.md:1-2").replace("Original body.", "Changed body."))
    const secondOut = trackDir("review-pack-changed-out-")
    const second = run(["--repo", root, "--out-dir", secondOut, "--now", OBSERVED_ON])
    expect(second.status).toBe(0)
    const changed = readPack(secondOut)
    expect(changed.records[0]?.digest.drift).toBe("mismatch")
    expect(changed.records[0]?.digest.current).not.toBe(current)
    expect(changed.records[0]?.eligibleForAutomaticApproval).toBe(false)
  })

  it("does not renew when the approval ref, scope, or evidence refs changed", () => {
    const { root, out } = writeFixture("refs")
    writeFileSync(join(root, "notes.md"), "line\n")
    writeFileSync(join(root, "other.md"), "line\n")
    writeFileSync(join(root, "content/insights/ko/sample.mdx"), mdx("notes.md:1-1", "approval-other"))
    writeFileSync(join(root, "content/_registry/public-approvals.json"), registry({ contentSha256: "c".repeat(64), evidenceRefs: ["notes.md:1-1"] }))
    const first = run(["--repo", root, "--out-dir", out, "--now", OBSERVED_ON])
    expect(first.status).toBe(0)
    const current = readPack(out).records[0]?.digest.current
    if (current === undefined) {
      throw new Error("missing digest")
    }
    const missingApprovalOut = trackDir("review-pack-approval-")
    writeFileSync(join(root, "content/_registry/public-approvals.json"), registry({ contentSha256: current, evidenceRefs: ["notes.md:1-1"] }))
    expect(run(["--repo", root, "--out-dir", missingApprovalOut, "--now", OBSERVED_ON]).status).toBe(0)
    expect(readPack(missingApprovalOut).records[0]?.action).toBe("claim-drift-do-not-renew")
    writeFileSync(join(root, "content/insights/ko/sample.mdx"), mdx("notes.md:1-1"))
    const scopeOut = trackDir("review-pack-scope-")
    writeFileSync(join(root, "content/_registry/public-approvals.json"), registry({ contentSha256: current, evidenceRefs: ["notes.md:1-1"], publicScopes: ["website:private:ko"] }))
    expect(run(["--repo", root, "--out-dir", scopeOut, "--now", OBSERVED_ON]).status).toBe(0)
    const scoped = readPack(scopeOut).records[0]
    expect(scoped?.scopeDrift).toBe(true)
    expect(scoped?.action).toBe("scope-drift-do-not-renew")
    const evidenceOut = trackDir("review-pack-evidence-")
    writeFileSync(join(root, "content/_registry/public-approvals.json"), registry({ contentSha256: current, evidenceRefs: ["other.md:1-1"] }))
    expect(run(["--repo", root, "--out-dir", evidenceOut, "--now", OBSERVED_ON]).status).toBe(0)
    const drifted = readPack(evidenceOut).records[0]
    expect(drifted?.evidenceRefsDrift).toBe(true)
    expect(drifted?.action).toBe("evidence-changed-do-not-renew")
    expect(drifted?.eligibleForAutomaticApproval).toBe(false)
  })

  it("does not read a file ref that escapes the repo and does not execute case source", () => {
    const { root, out } = writeFixture("escape")
    const executed = join(root, "executed.txt")
    writeFileSync(join(root, "content/insights/ko/sample.mdx"), mdx("../outside.txt:1-1"))
    writeFileSync(join(root, "content/_registry/public-approvals.json"), registry({ contentSha256: "d".repeat(64), evidenceRefs: ["../outside.txt:1-1"] }))
    mkdirSync(join(root, "lib"), { recursive: true })
    writeFileSync(join(root, "lib/external-evidence.ts"), `import { writeFileSync } from "node:fs"\nwriteFileSync(${JSON.stringify(executed)}, "executed")\nconst SANGFOR_KOREA_CASE_RECORDS = [{ fact: notALiteral }]\n`)
    const result = run(["--repo", root, "--out-dir", out, "--now", OBSERVED_ON])
    expect(result.status).toBe(1)
    expect(result.stderr).toContain("external-records-unreadable")
    expect(() => readFileSync(executed)).toThrow()
    writeFileSync(join(root, "lib/external-evidence.ts"), "const SANGFOR_KOREA_CASE_RECORDS = [] as const satisfies readonly []\n")
    const escapedOut = trackDir("review-pack-escaped-")
    expect(run(["--repo", root, "--out-dir", escapedOut, "--now", OBSERVED_ON]).status).toBe(0)
    const pack = readPack(escapedOut)
    expect(pack.records[0]?.evidence[0]?.detail).toBe("path-escapes-repo")
    expect(pack.records[0]?.evidence[0]?.verified).toBe(false)
    expect(pack.records[0]?.links.every((link) => !link.startsWith("/"))).toBe(true)
  })

  it("refuses a symlink output and does not overwrite the link target", () => {
    const { root, out } = writeFixture("symlink")
    writeFileSync(join(root, "content/insights/ko/sample.mdx"), mdx("notes.md:1-1"))
    writeFileSync(join(root, "notes.md"), "line\n")
    writeFileSync(join(root, "content/_registry/public-approvals.json"), registry({ contentSha256: "e".repeat(64), evidenceRefs: ["notes.md:1-1"] }))
    const sink = trackDir("review-pack-sink-")
    const linkedOut = join(sink, "linked-out")
    symlinkSync(sink, linkedOut)
    links.push(linkedOut)
    const linked = run(["--repo", root, "--out-dir", linkedOut, "--now", OBSERVED_ON])
    expect(linked.status).toBe(2)
    expect(linked.stderr).toContain("review-pack-output-symlink")
    const sentinel = join(sink, "sentinel.txt")
    writeFileSync(sentinel, "keep")
    symlinkSync(sentinel, join(out, "review-pack.json"))
    links.push(join(out, "review-pack.json"))
    const overwritten = run(["--repo", root, "--out-dir", out, "--now", OBSERVED_ON])
    expect(overwritten.status).toBe(2)
    expect(readFileSync(sentinel, "utf8")).toBe("keep")
  })

  it("matches independently counted registry dates and leaves registries unchanged", () => {
    const out = trackDir("review-pack-live-")
    const publicPath = join(REPO, "content/_registry/public-approvals.json")
    const externalPath = join(REPO, "content/_registry/external-evidence-approvals.json")
    const before = [hash(publicPath), hash(externalPath)]
    const result = run(["--repo", REPO, "--out-dir", out, "--now", OBSERVED_ON])
    expect(result.status).toBe(0)
    expect([hash(publicPath), hash(externalPath)]).toEqual(before)
    const pack = readPack(out)
    const expected = countedDue(publicPath, externalPath, OBSERVED_ON)
    expect(pack.counts).toEqual(expected)
    expect(pack.eligibility.eligibleForAutomaticApproval).toBe(false)
    expect(pack.records.every((item) => item.eligibleForAutomaticApproval === false)).toBe(true)
  })
})

function countedDue(publicPath: string, externalPath: string, observedOn: string): { readonly duePublic: number; readonly dueExternal: number; readonly excludedNotDue: number } {
  const count = (filePath: string): { readonly due: number; readonly excluded: number } => {
    const parsed: unknown = JSON.parse(readFileSync(filePath, "utf8"))
    if (typeof parsed !== "object" || parsed === null || !("approvals" in parsed) || !Array.isArray(parsed.approvals)) {
      throw new Error("registry shape")
    }
    let due = 0
    let excluded = 0
    for (const row of parsed.approvals) {
      if (typeof row !== "object" || row === null || !("reviewAt" in row) || !("expiresAt" in row)) {
        throw new Error("approval shape")
      }
      const { reviewAt, expiresAt } = row
      if (typeof reviewAt !== "string" || typeof expiresAt !== "string") {
        throw new Error("approval date")
      }
      if (expiresAt < observedOn || reviewAt < observedOn) {
        due += 1
      } else {
        excluded += 1
      }
    }
    return { due, excluded }
  }
  const publicCounts = count(publicPath)
  const externalCounts = count(externalPath)
  return {
    duePublic: publicCounts.due,
    dueExternal: externalCounts.due,
    excludedNotDue: publicCounts.excluded + externalCounts.excluded,
  }
}
