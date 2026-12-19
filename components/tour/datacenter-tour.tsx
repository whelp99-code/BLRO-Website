"use client"

import { useEffect, useRef, useState } from "react"
import { ExplainSteps } from "@/components/redesign/explain-steps"
import { ZONES } from "@/lib/zones"
import { mountTour, type TourHandle } from "./tour-scene"

const STEPS = ZONES.map((zone) => ({
  name: zone.name,
  summary: zone.summary,
  points: zone.settings.map((setting) => `${setting.label}: ${setting.detail}`),
}))

export function DatacenterTour() {
  const sectionRef = useRef<HTMLElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const hotspotRefs = useRef<(HTMLButtonElement | null)[]>([])
  const handleRef = useRef<TourHandle | null>(null)
  const [mode, setMode] = useState<"2d" | "3d">("2d")
  const [zone, setZone] = useState(0)
  const [setting, setSetting] = useState(0)

  useEffect(() => {
    const canvas = canvasRef.current
    const section = sectionRef.current
    if (canvas === null || section === null) return
    if (typeof window.matchMedia !== "function" || typeof IntersectionObserver === "undefined") return
    if (!window.matchMedia("(min-width: 900px)").matches || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
    let cancelled = false
    let timeoutId = 0
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return
        observer.disconnect()
        timeoutId = window.setTimeout(() => {
          const hotspotEls = hotspotRefs.current.filter((el): el is HTMLButtonElement => el !== null)
          void mountTour({ canvas, hotspotEls, labelHost: canvas.parentElement ?? document.body }).then((handle) => {
            if (handle === null) return
            if (cancelled) {
              handle.dispose()
              return
            }
            handleRef.current = handle
            setMode("3d")
          })
        }, 250)
      },
      { threshold: 0.15 },
    )
    observer.observe(section)
    return () => {
      cancelled = true
      observer.disconnect()
      window.clearTimeout(timeoutId)
      handleRef.current?.dispose()
      handleRef.current = null
    }
  }, [])

  function showZone(index: number) {
    setZone(index)
    setSetting(0)
    handleRef.current?.setFocus(0)
    handleRef.current?.setProgress(index / (ZONES.length - 1))
  }

  function choose(index: number) {
    setSetting(index)
    handleRef.current?.setFocus(index)
  }

  const current = ZONES[zone] ?? ZONES[0]
  const currentSetting = current?.settings[setting] ?? current?.settings[0]

  return (
    <section aria-labelledby="tour-heading" className="tour" data-mode={mode} ref={sectionRef}>
      <div className="rd-wrap tour__intro">
        <h2 id="tour-heading">데이터센터에서 함께 정하는 것들</h2>
        <p>구역을 고르면 그곳에서 무엇을 정하는지 보여 드립니다.</p>
      </div>
      <div className="tour__track">
        <div className="tour__stage">
          <canvas aria-hidden="true" className="tour__canvas" ref={canvasRef} />
          {[0, 1, 2].map((i) => (
            <button
              aria-label={`설정 항목 ${i + 1} 보기`}
              className="tour__hotspot"
              data-active={i === setting}
              key={i}
              onClick={() => choose(i)}
              ref={(el) => {
                hotspotRefs.current[i] = el
              }}
              type="button"
            >
              {i + 1}
            </button>
          ))}
          <div aria-label="구역 이동" className="tour__chips" role="group">
            {ZONES.map((item, index) => (
              <button aria-pressed={index === zone} key={item.key} onClick={() => showZone(index)} type="button">
                {item.name}
              </button>
            ))}
          </div>
          {current ? (
            <div aria-live="polite" className="tour__panel">
              <p className="tour__kicker">{String(zone + 1).padStart(2, "0")} / {String(ZONES.length).padStart(2, "0")} 구역</p>
              <h3>{current.name}</h3>
              <p>{current.summary}</p>
              <ul className="tour__settings">
                {current.settings.map((item, index) => (
                  <li key={item.label}>
                    <button aria-pressed={index === setting} onClick={() => choose(index)} type="button">
                      <span>{index + 1}</span>
                      {item.label}
                    </button>
                  </li>
                ))}
              </ul>
              {currentSetting ? <p className="tour__detail">{currentSetting.detail}</p> : null}
            </div>
          ) : null}
        </div>
      </div>
      <div className="rd-wrap tour__list">
        <ExplainSteps group="tour-zones" steps={STEPS} />
      </div>
    </section>
  )
}
