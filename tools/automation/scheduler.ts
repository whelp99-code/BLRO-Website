import type { AutomationRuntime } from "./engine.ts"

export type Scheduler = {
  stop(): void
}

export function startScheduler(runtime: AutomationRuntime, intervalMs: number): Scheduler {
  const timer = setInterval(() => {
    void runtime.tickDue().catch((error: unknown) => {
      runtime.noteSchedulerError(error)
    })
  }, intervalMs)
  timer.unref()
  return {
    stop() {
      clearInterval(timer)
    },
  }
}
