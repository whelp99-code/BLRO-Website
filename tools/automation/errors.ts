export class AutomationError extends Error {
  readonly code: string

  constructor(code: string, message: string) {
    super(message)
    this.name = "AutomationError"
    this.code = code
  }
}

export function errorBody(error: AutomationError): { readonly code: string; readonly message: string } {
  return { code: error.code, message: error.message.slice(0, 400) }
}

export function asAutomationError(error: unknown, code: string): AutomationError {
  if (error instanceof AutomationError) {
    return error
  }
  const message = error instanceof Error ? error.message : "unknown failure"
  return new AutomationError(code, message.slice(0, 400))
}
