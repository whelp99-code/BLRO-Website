"use client"

import Image from "next/image"
import Link from "next/link"
import { useState } from "react"
import { ENVIRONMENT_LAYERS, ENVIRONMENT_QUESTIONS, FIXED_LAYERS, type EnvironmentLayer } from "@/lib/decisions"

const LABELS: readonly { readonly layer: EnvironmentLayer; readonly text: string; readonly left: string; readonly top: string }[] = [
  { layer: "branch", text: "지점", left: "7.1%", top: "71.3%" },
  { layer: "remote", text: "밖에서 접속", left: "30.5%", top: "87.7%" },
  { layer: "old-server", text: "기존 서버", left: "54.6%", top: "75.2%" },
  { layer: "recovery-site", text: "복구 거점", left: "75%", top: "92.4%" },
]

export function EnvironmentPicker() {
  const [choices, setChoices] = useState<Readonly<Record<string, string>>>(() => Object.fromEntries(ENVIRONMENT_QUESTIONS.map((question) => [question.key, question.initial])))
  const selected = ENVIRONMENT_QUESTIONS.flatMap((question) => question.options.filter((option) => choices[question.key] === option.key))
  const visible = new Set([...FIXED_LAYERS, ...selected.flatMap((option) => option.layers)])
  const decisions = selected.flatMap((option) => option.decisions)

  return (
    <div className="dc-env">
      <div className="dc-env__choose">
        <div aria-label={`고른 환경: ${selected.map((option) => option.label).join(", ")}`} className="dc-env__stage" role="img">
          <div className="dc-env__art">
            {ENVIRONMENT_LAYERS.map((layer) => (
              <Image alt="" className={visible.has(layer) ? undefined : "is-off"} height="512" key={layer} src={`/art/${layer}.svg`} width="832" />
            ))}
            <div className="dc-labels">
              {LABELS.map((label) => (
                <span className={visible.has(label.layer) ? undefined : "is-off"} key={label.layer} style={{ left: label.left, top: label.top }}>{label.text}</span>
              ))}
            </div>
          </div>
        </div>
        <form className="dc-env__form">
          {ENVIRONMENT_QUESTIONS.map((question) => (
            <fieldset key={question.key}>
              <legend>{question.label}</legend>
              <div>
                {question.options.map((option) => (
                  <label key={option.key}>
                    <input checked={choices[question.key] === option.key} name={question.key} onChange={() => setChoices({ ...choices, [question.key]: option.key })} type="radio" value={option.key} />
                    <span>{option.label}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
        </form>
      </div>
      <div aria-live="polite" className="dc-env__result">
        <h3>함께 정할 것 {decisions.length}가지</h3>
        <ul>
          {decisions.map((decision) => (
            <li key={decision.text}><b>{decision.zone}</b>{decision.text}</li>
          ))}
        </ul>
        <Link className="rd-btn rd-btn-primary" href="/contact?type=customer-project&role=customer">이 목록으로 상담하기</Link>
      </div>
    </div>
  )
}
