import type { Metadata } from "next"
import Link from "next/link"
import { TrackRecordList } from "@/components/marketing/track-record-list"
import { canonicalMetadata } from "@/lib/site"
import { TRACK_ACTIVE_COUNT, TRACK_CUSTOMERS, TRACK_DONE_COUNT, TRACK_YEAR } from "@/lib/track-records"

export const metadata: Metadata = {
  title: "수행 실적",
  description: "베를로가 2026년에 수행한 서버 가상화·HCI, VDI, 네트워크 보안, 재해복구 프로젝트를 고객과 시기별로 안내합니다.",
  ...canonicalMetadata("/projects"),
}

const STEPS = [
  ["현재 환경 확인", "옮길 업무 시스템과 의존 관계, 용량, 지켜야 할 업무 시간을 확인합니다."],
  ["통과 기준 합의", "시험 항목과 성공 조건, 문제가 생겼을 때 되돌리는 조건을 문서로 정합니다."],
  ["구축과 이전", "합의한 순서대로 설치하고 옮기며, 단계마다 동작을 확인합니다."],
  ["검수와 인수", "구성, 계정 담당, 백업 담당, 남은 과제를 정리해 운영 담당자에게 넘깁니다."],
] as const

export default function ProjectsPage() {
  return (
    <article className="rd">
      <section className="rd-hero">
        <div className="rd-wrap">
          <p className="rd-kicker">수행 실적</p>
          <h1 className="blro-heading blro-heading--h1">{TRACK_YEAR}년에 수행한 프로젝트입니다.</h1>
          <p className="rd-lead">고객 {TRACK_CUSTOMERS.length}곳에서 {TRACK_DONE_COUNT}건을 마쳤고, {TRACK_ACTIVE_COUNT}건을 진행하고 있습니다.</p>
          <p>협력사와 함께 수행한 프로젝트를 포함합니다.</p>
        </div>
      </section>
      <section aria-labelledby="records-heading" className="rd-chapter">
        <div className="rd-wrap">
          <h2 id="records-heading">분야별로 살펴보기</h2>
          <TrackRecordList />
        </div>
      </section>
      <section aria-labelledby="steps-heading" className="rd-band">
        <div className="rd-wrap">
          <h2 id="steps-heading">프로젝트는 이렇게 진행합니다.</h2>
          <ol className="track-steps">
            {STEPS.map(([title, detail], index) => (
              <li key={title}>
                <span className="rd-idx">{String(index + 1).padStart(2, "0")}</span>
                <h3>{title}</h3>
                <p>{detail}</p>
              </li>
            ))}
          </ol>
          <p className="rd-actions">
            <Link className="rd-btn rd-btn-primary" href="/contact?type=customer-project&role=customer">비슷한 프로젝트 상담하기</Link>
            <Link className="rd-btn rd-btn-ghost" href="/solutions#sangfor-cases">제조사 공개 국내 사례</Link>
          </p>
        </div>
      </section>
    </article>
  )
}
