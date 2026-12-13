import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import { readReviewDue } from "../../tools/automation/review-due.ts"

describe("readReviewDue metadata", () => {
  it("keeps optional claim, role, and evidence refs from a fixture registry", () => {
    const dir = mkdtempSync(join(tmpdir(), "review-due-"))
    const registry = join(dir, "public-approvals.json")
    writeFileSync(registry, JSON.stringify({
      approvals: [
        {
          approvalId: "approval-fixture-due",
          contentId: "content-fixture-due",
          claimId: "claim-fixture-due",
          approverRole: "planning-source-owner",
          evidenceRefs: ["docs/fixture-evidence.md"],
          reviewAt: "2026-11-01",
          expiresAt: "2026-12-01",
        },
        {
          approvalId: "approval-fixture-later",
          contentId: "content-fixture-later",
          reviewAt: "2027-01-20",
          expiresAt: "2027-07-01",
        },
      ],
    }))
    try {
      const due = readReviewDue(registry, new Date("2026-12-13T00:00:00.000Z"))
      expect(due.map((item) => item.approvalId)).toEqual(["approval-fixture-due"])
      expect(due[0]?.writable).toBe(false)
      expect(due[0]?.claimId).toBe("claim-fixture-due")
      expect(due[0]?.approverRole).toBe("planning-source-owner")
      expect(due[0]?.evidenceRefs).toEqual(["docs/fixture-evidence.md"])
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
