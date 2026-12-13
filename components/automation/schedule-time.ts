import { assertNever } from "./errors.ts"

const KST_OFFSET_MS = 9 * 60 * 60 * 1000
const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/u
const UNZONED = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,9})?)?$/u
const ZONED = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(\.\d{1,3})?(Z|[+-]\d{2}:\d{2})$/u
const UTC_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u

export const scheduleDueGuidance = "한국 시간(+09:00) 또는 UTC(Z)로 입력하세요. 예: 2026-12-13T14:00:00+09:00. 날짜만 적거나 시간대를 빼면 저장하지 않으며, 없는 날짜는 넘기지 않습니다. 저장값은 UTC입니다."

export type ScheduleDueReason = "date-only" | "unzoned" | "impossible" | "unparsed"

export type ScheduleDueParse =
  | { readonly ok: true; readonly utc: string }
  | { readonly ok: false; readonly reason: ScheduleDueReason }

export function scheduleDueIssue(reason: ScheduleDueReason): string {
  switch (reason) {
    case "date-only":
      return "날짜만으로는 저장할 수 없습니다. 시각과 시간대(+09:00 또는 Z)를 함께 입력하세요."
    case "unzoned":
      return "시간대가 없습니다. 한국 시간이면 +09:00을, UTC이면 Z를 붙이세요."
    case "impossible":
      return "없는 날짜이거나 시각이 범위를 벗어났습니다. 2월 31일처럼 없는 날은 다음 달로 넘기지 않습니다."
    case "unparsed":
      return "형식을 확인하세요. 예: 2026-12-13T14:00:00+09:00 또는 2026-12-13T05:00:00Z"
    default:
      return assertNever(reason)
  }
}

export function parseScheduleDue(input: string): ScheduleDueParse {
  const value = input.trim()
  if (DATE_ONLY.test(value)) return { ok: false, reason: "date-only" }
  if (UNZONED.test(value)) return { ok: false, reason: "unzoned" }
  const match = ZONED.exec(value)
  if (match === null) return { ok: false, reason: "unparsed" }
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const hour = Number(match[4])
  const minute = Number(match[5])
  const second = Number(match[6])
  const zone = match[8] ?? ""
  if (!calendarDate(year, month, day) || hour > 23 || minute > 59 || second > 59 || !validZone(zone)) {
    return { ok: false, reason: "impossible" }
  }
  const utc = new Date(Date.UTC(year, month - 1, day, hour, minute, second, millis(match[7])) - offsetMs(zone)).toISOString()
  if (!UTC_INSTANT.test(utc)) return { ok: false, reason: "impossible" }
  return { ok: true, utc }
}

export function formatScheduleDueKst(utc: string): string {
  const parsed = Date.parse(utc)
  if (!Number.isFinite(parsed)) return utc
  const shifted = new Date(parsed + KST_OFFSET_MS)
  const pad = (part: number) => String(part).padStart(2, "0")
  return `${shifted.getUTCFullYear()}-${pad(shifted.getUTCMonth() + 1)}-${pad(shifted.getUTCDate())}T${pad(shifted.getUTCHours())}:${pad(shifted.getUTCMinutes())}:${pad(shifted.getUTCSeconds())}+09:00`
}

function calendarDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1 || day > 31) return false
  const probe = new Date(Date.UTC(year, month - 1, day))
  return probe.getUTCFullYear() === year && probe.getUTCMonth() === month - 1 && probe.getUTCDate() === day
}

function validZone(zone: string): boolean {
  if (zone === "Z") return true
  const hours = Number(zone.slice(1, 3))
  const minutes = Number(zone.slice(4, 6))
  return hours <= 23 && minutes <= 59
}

function offsetMs(zone: string): number {
  if (zone === "Z") return 0
  const sign = zone.startsWith("-") ? -1 : 1
  return sign * ((Number(zone.slice(1, 3)) * 60 + Number(zone.slice(4, 6))) * 60 * 1000)
}

function millis(fraction: string | undefined): number {
  if (fraction === undefined) return 0
  return Number(fraction.slice(1).padEnd(3, "0").slice(0, 3))
}
