"use client"

import Image from "next/image"
import { useState } from "react"
import { COMPARISONS } from "@/lib/decisions"

export function BeforeAfter() {
  const [split, setSplit] = useState(50)
  const [current, setCurrent] = useState(COMPARISONS[0])

  return (
    <>
      <div className="dc-compare">
        <Image alt="정한 뒤: 접속 경로가 한 줄로 정리되고 출입 기준과 복구 거점이 있는 회사 인프라" height="512" src="/art/after.svg" width="832" />
        <div aria-hidden="true" className="dc-labels">
          <span style={{ left: "31.3%", top: "51.4%" }}>출입 기준</span>
          <span style={{ left: "75%", top: "92.4%" }}>복구 거점</span>
        </div>
        <div className="dc-compare__before" style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }}>
          <Image alt="정하기 전: 선이 뒤엉키고 복구할 곳이 비어 있는 같은 회사 인프라" height="512" src="/art/before.svg" width="832" />
          <div aria-hidden="true" className="dc-labels">
            <span style={{ left: "83.8%", top: "78.3%" }}>비어 있음</span>
          </div>
        </div>
        <input aria-label="정하기 전과 후 비교 위치" max="96" min="4" onChange={(event) => setSplit(Number(event.target.value))} type="range" value={split} />
        <i aria-hidden="true" className="dc-compare__line" style={{ left: `${split}%` }} />
        <span className="dc-compare__tag dc-compare__tag--before">정하기 전</span>
        <span className="dc-compare__tag dc-compare__tag--after">정한 뒤</span>
      </div>
      <div aria-label="구역별 차이" className="dc-tabs" role="group">
        {COMPARISONS.map((item) => (
          <button aria-pressed={item === current} key={item.zone} onClick={() => setCurrent(item)} type="button">{item.zone}</button>
        ))}
      </div>
      <div aria-live="polite" className="dc-diff">
        <div>
          <h3>정하기 전</h3>
          <p>{current.before}</p>
        </div>
        <div>
          <h3>정한 뒤</h3>
          <p>{current.after}</p>
          <p className="dc-note">함께 정할 것: {current.decisions.map((decision) => decision.text).join(", ")}</p>
        </div>
      </div>
    </>
  )
}
