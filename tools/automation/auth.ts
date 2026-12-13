import { createHash, timingSafeEqual } from "node:crypto"
import { readFileSync } from "node:fs"

import { AutomationError } from "./errors.ts"
import { tightenFile } from "./paths.ts"

const TOKEN_PATTERN = /^[^\s]{8,200}$/u

export function loadOperatorToken(envValue: string | undefined, tokenPath: string): string {
  const fromEnv = envValue?.trim() ?? ""
  if (fromEnv.length > 0) {
    return parseToken(fromEnv)
  }
  let fileText = ""
  try {
    fileText = readFileSync(tokenPath, "utf8")
    tightenFile(tokenPath)
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      throw new AutomationError("token-missing", "operator token is not configured")
    }
    throw new AutomationError("token-missing", "operator token file is unreadable")
  }
  return parseToken(fileText.trim())
}

export function tokenMatches(expected: string, presented: string): boolean {
  const left = createHash("sha256").update(expected).digest()
  const right = createHash("sha256").update(presented).digest()
  return timingSafeEqual(left, right)
}

export function bearerToken(header: string | undefined): string {
  if (header === undefined || !header.startsWith("Bearer ")) {
    throw new AutomationError("unauthorized", "bearer authentication is required")
  }
  const token = header.slice("Bearer ".length)
  if (!TOKEN_PATTERN.test(token)) {
    throw new AutomationError("unauthorized", "bearer authentication is required")
  }
  return token
}

export function assertAuthorized(expected: string, header: string | undefined): void {
  let presented = ""
  try {
    presented = bearerToken(header)
  } catch (error) {
    if (error instanceof AutomationError) {
      throw error
    }
    throw new AutomationError("unauthorized", "bearer authentication is required")
  }
  if (!tokenMatches(expected, presented)) {
    throw new AutomationError("unauthorized", "bearer authentication is required")
  }
}

export function trustedPageOrigins(boundPort: number): readonly string[] {
  return [
    "http://127.0.0.1:3000",
    "http://localhost:3000",
    "http://127.0.0.1:4397",
    "http://localhost:4397",
    `http://127.0.0.1:${boundPort}`,
  ]
}

export function assertHost(host: string | undefined, boundPort: number): void {
  if (host !== `127.0.0.1:${boundPort}`) {
    throw new AutomationError("forbidden", "host is not the local automation listener")
  }
}

export function assertWriteOrigin(origin: string | undefined, boundPort: number): void {
  if (origin === undefined || !trustedPageOrigins(boundPort).includes(origin)) {
    throw new AutomationError("forbidden", "origin is not a trusted local console")
  }
}

function parseToken(value: string): string {
  if (!TOKEN_PATTERN.test(value)) {
    throw new AutomationError("token-missing", "operator token is not configured")
  }
  return value
}
