"use client"

import { useState } from "react"
import { TRACK_AREAS, TRACK_RECORDS, type TrackArea } from "@/lib/track-records"

const FILTERS: readonly ("전체" | TrackArea)[] = ["전체", ...TRACK_AREAS]

export function TrackRecordList() {
  const [filter, setFilter] = useState<"전체" | TrackArea>("전체")
  const records = filter === "전체" ? TRACK_RECORDS : TRACK_RECORDS.filter((record) => record.area === filter)

  return (
    <div className="track-list">
      <div aria-label="분야별 실적" className="track-list__filters" role="group">
        {FILTERS.map((item) => (
          <button aria-pressed={filter === item} key={item} onClick={() => setFilter(item)} type="button">
            {item}
          </button>
        ))}
      </div>
      <p aria-live="polite" className="track-list__count">{records.length}건</p>
      <ul className="track-list__items">
        {records.map((record) => (
          <li key={record.id}>
            <span className="track-list__period">{record.period}</span>
            <div>
              <h3>{record.customer}</h3>
              <p>{record.work}</p>
            </div>
            <span className="track-list__tags">
              <span>{record.area}</span>
              <span>{record.kind}</span>
              {record.status === "active" ? <span data-status="active">진행 중</span> : null}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}
