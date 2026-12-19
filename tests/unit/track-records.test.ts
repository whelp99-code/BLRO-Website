import { describe, expect, it } from "vitest"
import { countByArea, TRACK_ACTIVE_COUNT, TRACK_AREAS, TRACK_CUSTOMERS, TRACK_DONE_COUNT, TRACK_RECORDS, TRACK_YEAR } from "@/lib/track-records"

describe("track records", () => {
  it("keeps ids unique, periods inside the published year and newest first", () => {
    const periods = TRACK_RECORDS.map((record) => record.period)

    expect(new Set(TRACK_RECORDS.map((record) => record.id)).size).toBe(TRACK_RECORDS.length)
    expect(periods.every((period) => new RegExp(`^${TRACK_YEAR}\\.(0[1-9]|1[0-2])$`, "u").test(period))).toBe(true)
    expect(periods).toEqual([...periods].sort().reverse())
  })

  it("counts sites of one customer once and accounts for every record", () => {
    expect(TRACK_CUSTOMERS.filter((customer) => customer.startsWith("GS건설"))).toEqual(["GS건설"])
    expect(TRACK_CUSTOMERS.filter((customer) => customer.startsWith("일지테크"))).toEqual(["일지테크"])
    expect(TRACK_CUSTOMERS.at(-1)).toBe("에너지 서비스 기업")
    expect(TRACK_DONE_COUNT + TRACK_ACTIVE_COUNT).toBe(TRACK_RECORDS.length)
    expect(TRACK_AREAS.reduce((sum, area) => sum + countByArea(area), 0)).toBe(TRACK_RECORDS.length)
  })

  it("never publishes amounts, addresses of systems or contract numbers", () => {
    for (const record of TRACK_RECORDS) expect(`${record.customer} ${record.work}`).not.toMatch(/\d{4,}|원\b|\d+\.\d+\.\d+/u)
  })
})
