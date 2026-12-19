import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import AiAutomationPage from "@/app/ai-automation/page"
import BlroPage from "@/app/blro/page"
import PartnerBusinessPage from "@/app/partner-business/page"
import ProjectsPage from "@/app/projects/page"
import { company } from "@/lib/company"
import { TRACK_RECORDS } from "@/lib/track-records"

describe("strategic public routes", () => {
  it.each([
    ["/ai-automation", AiAutomationPage, "통제 가능한 흐름에서"],
    ["/partner-business", PartnerBusinessPage, "제안과 수행 사이의"],
  ])("renders %s with a decision framework and a consultation route", (_route, Page, heading) => {
    const markup = renderToStaticMarkup(<Page />)

    expect(markup).toContain(heading)
    expect(markup).toContain("DECISION FRAMEWORK")
    expect(markup).toMatch(/href="\/contact\?type=(customer-project|partner-collaboration)"/u)
  })

  it("renders the company page with verifiable company facts", () => {
    const markup = renderToStaticMarkup(<BlroPage />)

    expect(markup).toContain(company.registrationNumber)
    expect(markup).toContain(company.address)
    expect(markup).toContain("customer-project")
  })

  it("renders every track record on the projects page", () => {
    const markup = renderToStaticMarkup(<ProjectsPage />)

    for (const record of TRACK_RECORDS) expect(markup).toContain(record.customer.replaceAll("&", "&amp;"))
    expect(markup.match(/track-list__period/gu)).toHaveLength(TRACK_RECORDS.length)
    expect(markup).toContain("customer-project")
  })
})
