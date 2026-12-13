export class AutomationClientError extends Error {
  readonly code: string

  constructor(code: string, message: string) {
    super(message)
    this.name = "AutomationClientError"
    this.code = code
  }
}

export function asClientError(error: unknown): AutomationClientError {
  if (error instanceof AutomationClientError) return error
  return new AutomationClientError("unavailable", "요청을 마치지 못했습니다.")
}

export function assertNever(value: never): never {
  throw new AutomationClientError("unreachable", `처리하지 않은 값: ${JSON.stringify(value)}`)
}
