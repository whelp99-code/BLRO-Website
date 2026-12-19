import { fireEvent, render, screen, within } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { BeforeAfter } from "@/components/decisions/before-after"
import { EnvironmentPicker } from "@/components/decisions/environment-picker"
import { IncidentPaths } from "@/components/decisions/incident-paths"

describe("home decision scenes", () => {
  it("moves the comparison with the range control and switches the zone text", () => {
    const { container } = render(<BeforeAfter />)
    fireEvent.change(screen.getByRole("slider", { name: "정하기 전과 후 비교 위치" }), { target: { value: "20" } })
    expect(container.querySelector(".dc-compare__before")).toHaveStyle({ clipPath: "inset(0 80% 0 0)" })

    fireEvent.click(screen.getByRole("button", { name: "보안" }))
    expect(screen.getByRole("button", { name: "보안" })).toHaveAttribute("aria-pressed", "true")
    expect(screen.getByText("접근 기준과 막을 담당자가 있습니다.")).toBeVisible()
    expect(screen.queryByText("접속 경로와 장비의 역할이 나뉩니다.")).not.toBeInTheDocument()
  })

  it("shows the full path beside the stopped path for the chosen incident", () => {
    render(<IncidentPaths />)
    fireEvent.click(screen.getByRole("button", { name: "본사 회선이 끊겼을 때" }))

    const [ready, stuck] = screen.getAllByRole("list")
    expect(ready && within(ready).getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "1. 발견이상을 알아차립니다.",
      "2. 네트워크정해 둔 다른 길로 돌립니다.",
      "3. 보안밖에서 들어오는 기준을 적용합니다.",
      "4. 서버급한 업무부터 열어 줍니다.",
    ])
    expect(stuck).toHaveTextContent("다른 길이 있는지 아무도 모릅니다.")
  })

  it("rebuilds the picture and the decision list from the chosen environment", () => {
    const { container } = render(<EnvironmentPicker />)
    const layer = (name: string) => container.querySelector(`img[src="/art/${name}.svg"]`)
    expect(screen.getByRole("heading", { name: "함께 정할 것 10가지" })).toBeVisible()
    expect(layer("storage")).not.toHaveClass("is-off")

    fireEvent.click(screen.getByRole("radio", { name: "서버 안에 함께(HCI)" }))
    fireEvent.click(screen.getByRole("radio", { name: "본사만" }))
    expect(screen.getByRole("heading", { name: "함께 정할 것 8가지" })).toBeVisible()
    expect(layer("storage")).toHaveClass("is-off")
    expect(layer("branch")).toHaveClass("is-off")
    expect(layer("servers-hci")).not.toHaveClass("is-off")
    expect(screen.getByText("업무망과 관리망을 나눌지")).toBeVisible()
    expect(screen.queryByText("필요한 용량과 응답 속도")).not.toBeInTheDocument()
  })
})
