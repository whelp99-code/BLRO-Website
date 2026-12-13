import { describe, expect, it } from "vitest"
import {
  createExternalEvidenceDigest,
  EXTERNAL_EVIDENCE_APPROVAL_REGISTRY,
  isOfficialSangforStoryUrl,
  SANGFOR_KOREA_CASES,
  SANGFOR_KOREA_FEATURED_CASES,
  SANGFOR_KOREA_INDEX_CASES,
  validateExternalEvidence,
} from "@/lib/external-evidence"

const approvalDate = new Date("2026-12-13T00:00:00.000Z")

describe("external evidence publication boundary", () => {
  it("publishes featured Korea cases plus the remaining official index", () => {
    expect(SANGFOR_KOREA_FEATURED_CASES.map((item) => item.customer)).toEqual(["시큐아이", "롯데건설", "LG생활건강"])
    expect(SANGFOR_KOREA_CASES).toHaveLength(20)
    expect(SANGFOR_KOREA_INDEX_CASES).toHaveLength(17)
    expect(SANGFOR_KOREA_CASES.every((item) => isOfficialSangforStoryUrl(item.sourceUrl))).toBe(true)
    expect(SANGFOR_KOREA_CASES.some((item) => item.customer.includes("삼성전자"))).toBe(false)
    expect(SANGFOR_KOREA_CASES.filter((item) => item.customer === "한신대")).toHaveLength(1)
    expect(SANGFOR_KOREA_CASES.filter((item) => item.customer === "시큐아이")).toHaveLength(1)
  })

  it("keeps all three customer cases without publishing percentage claims outside the approved scope", () => {
    const customers = SANGFOR_KOREA_CASES.map((item) => item.customer)
    expect(customers).toEqual(expect.arrayContaining(["조선일보", "대상", "LS산전"]))
    expect(SANGFOR_KOREA_CASES.filter((item) => /[%％]|퍼센트/u.test(item.fact))).toEqual([])
  })

  it("accepts the approved records on the review day but not the following day", () => {
    const registry = EXTERNAL_EVIDENCE_APPROVAL_REGISTRY
    expect(validateExternalEvidence(SANGFOR_KOREA_CASES, registry, new Date("2027-03-13T23:59:59Z"))).toHaveLength(20)
    expect(() => validateExternalEvidence(SANGFOR_KOREA_CASES, registry, new Date("2027-03-14T00:00:00Z")))
      .toThrow("no active approval")
  })

  it("rejects a public claim changed after its approval digest", () => {
    const changed = SANGFOR_KOREA_CASES.map((item, index) =>
      index === 0 ? { ...item, fact: "승인 뒤 바뀐 공개 문구" } : item,
    )

    expect(() => validateExternalEvidence(changed, EXTERNAL_EVIDENCE_APPROVAL_REGISTRY, approvalDate)).toThrow("no active approval")
  })

  it("rejects an overdue review while the approval expiry remains active", () => {
    const overdueRegistry = {
      approvals: EXTERNAL_EVIDENCE_APPROVAL_REGISTRY.approvals.map((approval) => ({
        ...approval,
        reviewAt: "2026-12-14",
      })),
    }

    expect(() => validateExternalEvidence(SANGFOR_KOREA_CASES, overdueRegistry, new Date("2026-12-15T00:00:00Z"))).toThrow("no active approval")
  })

  it("rejects an expired approval independently of its review date", () => {
    const expiredRegistry = {
      approvals: EXTERNAL_EVIDENCE_APPROVAL_REGISTRY.approvals.map((approval) => ({
        ...approval,
        expiresAt: "2026-12-12",
      })),
    }

    expect(() => validateExternalEvidence(SANGFOR_KOREA_CASES, expiredRegistry, approvalDate)).toThrow("no active approval")
  })

  it("rejects approval metadata that no longer records the site-owner direction", () => {
    const untrustedRegistry = {
      approvals: EXTERNAL_EVIDENCE_APPROVAL_REGISTRY.approvals.map((approval) => ({
        ...approval,
        approverRole: "unknown",
        source: "unreviewed-import",
      })),
    }

    expect(() => validateExternalEvidence(SANGFOR_KOREA_CASES, untrustedRegistry, approvalDate)).toThrow("no active approval")
  })

  it.each(["approvedAt", "reviewAt", "expiresAt"] as const)("rejects a malformed %s value", (field) => {
    const malformedRegistry = {
      approvals: EXTERNAL_EVIDENCE_APPROVAL_REGISTRY.approvals.map((approval) => ({
        ...approval,
        [field]: "not-a-date",
      })),
    }

    expect(() => validateExternalEvidence(SANGFOR_KOREA_CASES, malformedRegistry, approvalDate)).toThrow("no active approval")
  })

  it("rejects a digest-matched verification date that is not a real calendar date", () => {
    const [firstEvidence, ...remainingEvidence] = SANGFOR_KOREA_CASES
    if (!firstEvidence) throw new Error("expected a Sangfor evidence record")
    const malformedFirstEvidence = { ...firstEvidence, verifiedAt: "2026-02-30" }
    const malformedEvidence = [malformedFirstEvidence, ...remainingEvidence]
    const malformedRegistry = {
      approvals: EXTERNAL_EVIDENCE_APPROVAL_REGISTRY.approvals.map((approval) =>
        approval.evidenceId === malformedFirstEvidence.evidenceId
          ? { ...approval, contentSha256: createExternalEvidenceDigest(malformedFirstEvidence) }
          : approval,
      ),
    }

    expect(() => validateExternalEvidence(malformedEvidence, malformedRegistry, approvalDate)).toThrow("no active approval")
  })
})
