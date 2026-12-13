import { AutomationClientError } from "./errors.ts"

export type AutomationSession = {
  readonly origin: string
  readonly token: string
}

export function parseLoopbackOrigin(value: string): string {
  let url: URL
  try {
    url = new URL(value.trim())
  } catch {
    throw new AutomationClientError("origin", "루프백 주소를 확인하세요.")
  }
  const host = url.hostname === "127.0.0.1" || url.hostname === "localhost"
  const barePath = url.pathname === "/" || url.pathname === ""
  if (url.protocol !== "http:" || !host || url.username !== "" || url.password !== "" || url.search !== "" || url.hash !== "" || !barePath || url.port === "") {
    throw new AutomationClientError("origin", "http 루프백 주소와 포트만 사용할 수 있습니다.")
  }
  return url.origin
}

export function parseBearer(value: string): string {
  const token = value.trim()
  if (token.length < 8 || token.length > 200 || /\s/u.test(token)) {
    throw new AutomationClientError("bearer", "인증 키를 확인하세요.")
  }
  return token
}

export function redactSecret(message: string, token: string): string {
  if (token.length === 0) return message
  return message.split(token).join("[redacted]")
}
