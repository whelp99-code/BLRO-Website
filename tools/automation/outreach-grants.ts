import { LOCAL_MAILING_POLICY_VERSION, type ConsentRecord } from "../../lib/automation/contracts.ts"
import { TOKEN_TTL_MS, digest, newToken } from "./outreach-facts.ts"

export type GrantInput = {
  readonly advertising: boolean
  readonly privacy: true
  readonly night: boolean
}

export type GrantDecision = {
  readonly record: ConsentRecord
  readonly confirmToken: string | null
  readonly renewConfirmation: boolean
  readonly suppressNewsletters: boolean
  readonly suppressConfirmations: boolean
}

export function decideGrant(
  current: ConsentRecord | undefined,
  input: GrantInput,
  id: ConsentRecord["id"],
  contactHash: string,
  email: string,
  now: Date,
): GrantDecision {
  const at = now.toISOString()
  if (current === undefined || current.status === "withdrawn") {
    const confirmToken = newToken()
    const unsubscribeToken = current?.unsubscribeToken ?? newToken()
    return {
      record: pendingRecord(id, contactHash, email, input, at, confirmToken, unsubscribeToken, current?.unsubscribeTokenHash),
      confirmToken,
      renewConfirmation: true,
      suppressNewsletters: true,
      suppressConfirmations: true,
    }
  }
  const upgrade = (input.advertising && !current.purpose.advertising) || (input.night && !current.purpose.night)
  const expired = current.status === "pending" && (current.confirmationExpiresAt === null || Date.parse(current.confirmationExpiresAt) <= now.getTime())
  if (current.status === "confirmed" && upgrade) {
    const confirmToken = newToken()
    return {
      record: {
        ...current,
        purpose: { advertising: input.advertising, privacy: true, night: input.night },
        status: "pending",
        confirmationToken: confirmToken,
        confirmationTokenHash: digest(confirmToken),
        confirmationExpiresAt: expiry(now),
        updatedAt: at,
      },
      confirmToken,
      renewConfirmation: true,
      suppressNewsletters: true,
      suppressConfirmations: true,
    }
  }
  if (expired) {
    const confirmToken = newToken()
    return {
      record: {
        ...current,
        purpose: { advertising: input.advertising, privacy: true, night: input.night },
        confirmationToken: confirmToken,
        confirmationTokenHash: digest(confirmToken),
        confirmationExpiresAt: expiry(now),
        updatedAt: at,
      },
      confirmToken,
      renewConfirmation: true,
      suppressNewsletters: false,
      suppressConfirmations: true,
    }
  }
  const downgraded = (current.purpose.advertising && !input.advertising) || (current.purpose.night && !input.night)
  return {
    record: {
      ...current,
      purpose: { advertising: input.advertising, privacy: true, night: input.night },
      updatedAt: at,
    },
    confirmToken: current.confirmationToken,
    renewConfirmation: false,
    suppressNewsletters: downgraded,
    suppressConfirmations: false,
  }
}

export function canReceive(record: ConsentRecord, now: Date, night: boolean): boolean {
  return record.status === "confirmed" && record.purpose.advertising && record.purpose.privacy && (record.purpose.night || !night)
}

function pendingRecord(
  id: ConsentRecord["id"],
  contactHash: string,
  email: string,
  input: GrantInput,
  at: string,
  confirmToken: string,
  unsubscribeToken: string,
  previousHash: string | undefined,
): ConsentRecord {
  return {
    id,
    contactHash,
    email,
    status: "pending",
    purpose: { advertising: input.advertising, privacy: true, night: input.night },
    policyVersion: LOCAL_MAILING_POLICY_VERSION,
    consentedAt: at,
    confirmedAt: null,
    withdrawnAt: null,
    updatedAt: at,
    confirmationToken: confirmToken,
    confirmationTokenHash: digest(confirmToken),
    confirmationExpiresAt: expiry(new Date(at)),
    unsubscribeToken,
    unsubscribeTokenHash: previousHash ?? digest(unsubscribeToken),
  }
}

function expiry(now: Date): string {
  return new Date(now.getTime() + TOKEN_TTL_MS).toISOString()
}
