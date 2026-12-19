import Link from "next/link"
import { countByArea, TRACK_ACTIVE_COUNT, TRACK_AREAS, TRACK_CUSTOMERS, TRACK_DONE_COUNT, TRACK_YEAR } from "@/lib/track-records"

export function TrackSummary() {
  return (
    <section aria-labelledby="track-heading" className="rd-band track-summary">
      <div className="rd-wrap">
        <h2 id="track-heading">{TRACK_YEAR}년, 고객 {TRACK_CUSTOMERS.length}곳과 함께했습니다.</h2>
        <p>올해 {TRACK_DONE_COUNT}건을 마쳤고 {TRACK_ACTIVE_COUNT}건을 진행하고 있습니다.</p>
        <dl className="track-summary__areas">
          {TRACK_AREAS.map((area) => (
            <div key={area}>
              <dt>{area}</dt>
              <dd>{countByArea(area)}건</dd>
            </div>
          ))}
        </dl>
        <ul aria-label="올해 함께한 고객" className="track-summary__customers">
          {TRACK_CUSTOMERS.map((customer) => <li key={customer}>{customer}</li>)}
        </ul>
        <p className="rd-actions">
          <Link className="rd-btn rd-btn-primary" href="/projects">수행 실적 모두 보기</Link>
          <Link className="rd-btn rd-btn-ghost" href="/solutions#sangfor-cases">제조사 공개 국내 사례</Link>
        </p>
      </div>
    </section>
  )
}
