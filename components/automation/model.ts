import type { AutomationSnapshot } from "@/lib/automation/contracts.ts"
import { assertNever } from "./errors.ts"

export type ConsolePhase =
  | { readonly kind: "unconfigured" }
  | { readonly kind: "reading" }
  | { readonly kind: "ready" }
  | { readonly kind: "writing"; readonly label: string }
  | { readonly kind: "failed"; readonly code: string; readonly message: string }

export type ConsoleModel = {
  readonly snapshot: AutomationSnapshot | null
  readonly phase: ConsolePhase
  readonly notice: string | null
  readonly inflight: number | null
}

export type ConsoleEvent =
  | { readonly type: "read-began"; readonly requestId: number; readonly resetSnapshot: boolean }
  | { readonly type: "read-settled"; readonly requestId: number; readonly snapshot: AutomationSnapshot }
  | { readonly type: "read-failed"; readonly requestId: number; readonly code: string; readonly message: string }
  | { readonly type: "write-began"; readonly requestId: number; readonly label: string }
  | { readonly type: "write-settled"; readonly requestId: number; readonly snapshot: AutomationSnapshot; readonly notice: string }
  | { readonly type: "write-failed"; readonly requestId: number; readonly code: string; readonly message: string }
  | { readonly type: "local-failed"; readonly code: string; readonly message: string }

export const initialConsoleModel: ConsoleModel = {
  snapshot: null,
  phase: { kind: "unconfigured" },
  notice: null,
  inflight: null,
}

export function reduceConsole(state: ConsoleModel, event: ConsoleEvent): ConsoleModel {
  switch (event.type) {
    case "read-began":
      return { ...state, snapshot: event.resetSnapshot ? null : state.snapshot, phase: { kind: "reading" }, notice: null, inflight: event.requestId }
    case "write-began":
      return { ...state, phase: { kind: "writing", label: event.label }, notice: null, inflight: event.requestId }
    case "read-settled":
      if (event.requestId !== state.inflight) return state
      return { snapshot: event.snapshot, phase: { kind: "ready" }, notice: null, inflight: null }
    case "write-settled":
      if (event.requestId !== state.inflight) return state
      return { snapshot: event.snapshot, phase: { kind: "ready" }, notice: event.notice, inflight: null }
    case "read-failed":
    case "write-failed":
      if (event.requestId !== state.inflight) return state
      return { ...state, phase: { kind: "failed", code: event.code, message: event.message }, notice: null, inflight: null }
    case "local-failed":
      return { ...state, phase: { kind: "failed", code: event.code, message: event.message }, notice: null }
    default:
      return assertNever(event)
  }
}
