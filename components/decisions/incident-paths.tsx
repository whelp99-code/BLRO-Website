"use client"

import { useState } from "react"
import { INCIDENTS } from "@/lib/decisions"

const NOTICED = "이상을 알아차립니다."

export function IncidentPaths() {
  const [incident, setIncident] = useState(INCIDENTS[0])

  return (
    <>
      <div aria-label="상황 고르기" className="dc-incidents" role="group">
        {INCIDENTS.map((item) => (
          <button aria-pressed={item === incident} key={item.key} onClick={() => setIncident(item)} type="button">{item.label}</button>
        ))}
      </div>
      <div aria-live="polite">
        <div className="dc-path dc-path--ready">
          <h3>정해 둔 회사 <span>끝까지 갑니다</span></h3>
          <ol key={incident.key}>
            <li><b>1. 발견</b>{NOTICED}</li>
            {incident.steps.map((step, index) => (
              <li key={step.text}><b>{index + 2}. {step.zone}</b>{step.text}</li>
            ))}
          </ol>
        </div>
        <div className="dc-path dc-path--stuck">
          <h3>정하지 않은 회사 <span>두 번째에서 멈춥니다</span></h3>
          <ol key={incident.key}>
            <li><b>1. 발견</b>{NOTICED}</li>
            <li className="dc-path__stop"><b>2. 멈춤</b>{incident.stuck}</li>
            <li className="dc-path__empty">시작하지 못함</li>
            <li className="dc-path__empty">시작하지 못함</li>
          </ol>
        </div>
      </div>
    </>
  )
}
