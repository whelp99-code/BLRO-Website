import type { Metadata } from "next"
import Link from "next/link"
import { TrackSummary } from "@/components/marketing/track-summary"
import { company } from "@/lib/company"
import { canonicalMetadata } from "@/lib/site"

export const metadata: Metadata = {
  title: "회사 소개",
  description: "주식회사 베를로는 서버 가상화(HCI), VDI, 네트워크 보안을 구축하고 유지보수하는 정보통신 기업입니다.",
  ...canonicalMetadata("/blro"),
}

const DOES = [
  ["01", "설계와 공급", "지금 쓰는 서버와 업무 시스템을 확인하고, 필요한 구성과 라이선스를 정해 공급합니다."],
  ["02", "구축과 이전", "현장에 설치하고 업무 시스템을 옮긴 뒤, 시험과 검수까지 마칩니다."],
  ["03", "유지보수와 기술 지원", "정기점검, 라이선스 갱신, 장애 원인 확인을 이어서 맡습니다."],
] as const

const WAYS = [
  "성공 조건과 되돌리는 조건을 작업 전에 문서로 정합니다.",
  "맡은 범위와 제외한 범위를 견적서에 나누어 적습니다.",
  "마친 뒤에는 구성, 계정 담당, 백업 담당, 남은 과제를 정리해 넘깁니다.",
  "계정 비밀번호는 홈페이지 문의로 받지 않습니다.",
] as const

const FACTS = [
  ["회사명", `${company.name} (BLRO)`],
  ["대표", company.representative],
  ["설립", company.since],
  ["사업자등록번호", company.registrationNumber],
  ["주소", company.address],
  ["파트너 자격", company.partnership],
  ["사업 분야", "컴퓨터 시스템 통합 자문과 구축, 소프트웨어·하드웨어 유통, 전산장비 유지보수"],
] as const

export default function BlroPage() {
  return (
    <article className="rd">
      <section className="rd-hero">
        <div className="rd-wrap">
          <p className="rd-kicker">회사 소개</p>
          <h1 className="blro-heading blro-heading--h1">기업의 서버와 업무 환경, 보안을 맡는 회사입니다.</h1>
          <p className="rd-lead">베를로는 서버 가상화(HCI), VDI, 네트워크 보안을 구축하고 운영까지 지원합니다. {company.partnership}로서 HCI, VDI, 방화벽을 공급하고 직접 설치합니다.</p>
        </div>
      </section>
      <section className="rd-chapter">
        <div className="rd-wrap">
          <h2>하는 일</h2>
          <div className="rd-steps">
            {DOES.map(([number, heading, summary]) => (
              <article className="rd-step" data-reveal key={number}>
                <div className="rd-idx">{number}</div>
                <div>
                  <h3>{heading}</h3>
                  <p>{summary}</p>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>
      <TrackSummary />
      <section className="rd-chapter">
        <div className="rd-wrap rd-split">
          <div>
            <h2>일하는 방식</h2>
            <ul className="rd-checklist">
              {WAYS.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
            <p className="rd-actions">
              <Link className="rd-btn rd-btn-primary" href="/contact?type=customer-project&role=customer">도입·운영 상담하기</Link>
            </p>
          </div>
          <div>
            <h2>회사 정보</h2>
            <dl className="company-facts">
              {FACTS.map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
              <div>
                <dt>연락처</dt>
                <dd><a href={`tel:${company.phone}`}>{company.phone}</a> · <a href={`mailto:${company.email}`}>{company.email}</a></dd>
              </div>
            </dl>
          </div>
        </div>
      </section>
    </article>
  )
}
