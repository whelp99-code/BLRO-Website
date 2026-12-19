import type { Metadata } from "next"
import Link from "next/link"
import { ExplainSteps } from "@/components/redesign/explain-steps"
import { TrackSummary } from "@/components/marketing/track-summary"
import { company } from "@/lib/company"
import { canonicalMetadata } from "@/lib/site"

export const metadata: Metadata = {
  title: "기업 고객",
  description: "서버 가상화, 스토리지, VDI, 네트워크 보안의 도입과 구축, 유지보수를 안내합니다.",
  ...canonicalMetadata("/customer"),
}

const JOURNEY = [
  { name: "상황", summary: "서버, 스토리지, VDI, 보안", points: ["서버 교체, 스토리지 증설, 업무용 PC 환경, 보안 가운데 지금 필요한 일을 알려 주세요.", "제품이 정해지지 않아도 됩니다."] },
  { name: "검토 대상", summary: "관련 제품 또는 제품 미정", points: ["서버 상황에서는 Sangfor HCI, aSV, GIGABYTE 서버, KAYTUS 서버를 함께 검토합니다.", "정해 둔 제품이 없으면 맞는 후보를 제안합니다."] },
  { name: "전환 제약", summary: "데이터 보호, 중단 가능 시간", points: ["현재 환경, 옮길 데이터, 멈출 수 있는 시간을 확인합니다.", "제품 공급만 필요하시면 이 단계는 건너뜁니다."] },
  { name: "구축과 인수", summary: "설치, 이전, 시험, 검수", points: ["현장에 설치하고 업무 시스템을 옮깁니다.", "시험 결과를 확인한 뒤 운영 담당자에게 넘깁니다."] },
  { name: "운영 지원", summary: "담당, 연락, 기술 지원 경로", points: ["정기점검, 라이선스 갱신, 장애 원인 확인을 이어서 맡습니다.", "점검 주기와 연락 방법은 계약할 때 함께 정합니다."] },
] as const

const SITUATION_IDS = ["situation-server", "situation-storage", "situation-workspace"] as const

const SITUATIONS = [
  ["01", "서버를 새로 구성하거나 교체합니다", "옮길 업무 시스템, 지금 쓰는 가상화, 랙과 전력 조건부터 확인합니다. 검토 대상은 Sangfor HCI, aSV, GIGABYTE 서버, KAYTUS 서버입니다. HCI를 검토하더라도 서버 제품군은 함께 비교해 볼 수 있습니다."],
  ["02", "스토리지를 늘리거나 바꿉니다", "필요한 응답 속도와 용량, 기존 장비와의 연결, 백업 요구를 확인합니다. aStor는 All-Flash와 Hybrid Flash 중 업무에 맞는 쪽을 고릅니다. HCI에 스토리지가 포함되는 구성이어도 별도 스토리지 검토가 필요한지 함께 확인합니다."],
  ["03", "VDI와 보안을 준비합니다", "VDI는 사용자 수와 쓰는 프로그램, 단말, 동시 접속 시간을 확인합니다. 방화벽과 원격 접속, 위협 대응, 서버 접근 제어는 지금 구성과 겹치는 부분부터 살펴봅니다."],
] as const

export default function CustomerPage() {
  return (
    <article className="rd">
      <section className="rd-hero">
        <div className="rd-wrap rd-hero-grid">
          <div>
            <p className="rd-kicker" style={{ color: "var(--customer)" }}>기업 고객</p>
            <h1 className="blro-heading blro-heading--h1">서버, 업무 환경, 보안을 한 곳에 맡기세요.</h1>
            <p className="rd-lead">제품 선정부터 설치, 업무 시스템 이전, 유지보수까지 이어서 맡습니다. 제품을 정하지 않으셨어도 괜찮습니다.</p>
            <p className="rd-actions">
              <Link className="rd-btn rd-btn-primary" href="/contact?type=customer-project&role=customer">도입·운영 상담하기</Link>
              <Link className="rd-btn rd-btn-ghost" href="/projects">수행 실적 보기</Link>
            </p>
          </div>
          <figure className="rd-panel" data-reveal>
            <figcaption className="rd-kicker">진행 순서</figcaption>
            <ExplainSteps group="customer-journey" steps={JOURNEY} />
            <p className="rd-caption">필요한 단계만 골라 맡기실 수 있습니다.</p>
          </figure>
        </div>
      </section>

      <TrackSummary />

      <section className="rd-chapter" id="situations">
        <div className="rd-wrap">
          <h2>상황별 과제</h2>
          <p>제품을 정해 두지 않아도 상황에 맞는 검토 범위를 함께 잡습니다.</p>
          <div className="rd-steps">
            {SITUATIONS.map(([index, title, body]) => (
              <article className="rd-step" data-reveal data-stagger={String(Math.min(Number(index) - 1, 3))} id={SITUATION_IDS[Number(index) - 1]} key={index}>
                <div className="rd-idx">{index}</div>
                <div>
                  <h3>{title}</h3>
                  <p>{body}</p>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="rd-band" id="migration">
        <div className="rd-wrap rd-split">
          <div data-reveal>
            <h2>솔루션과 서비스</h2>
            <p>HCI 구성과 도입 조건을 상세 안내에서 확인하세요. 다른 검토 영역은 <Link href="/solutions">솔루션 목록</Link>에서 살펴볼 수 있습니다.</p>
            <p>백업·DR, 업무 자동화 등 제품 외 서비스가 필요하면 함께 상담할 수 있습니다.</p>
            <Link className="rd-btn rd-btn-primary" href="/solutions/hci">Sangfor HCI 상세</Link>
          </div>
          <div data-reveal>
            <h2>상담 전에 준비하면 좋은 것</h2>
            <p>서버 대수, 쓰고 있는 가상화 제품, 주요 업무 시스템, 멈출 수 있는 시간을 알려 주시면 견적이 빨라집니다.</p>
            <p>아직 모르는 항목은 비워 두셔도 됩니다. 함께 확인하겠습니다.</p>
          </div>
        </div>
      </section>

      <section className="rd-chapter" id="ops">
        <div className="rd-wrap rd-split">
          <div data-reveal>
            <h2>운영 지원</h2>
            <p>정기점검과 라이선스 갱신, 장애 원인 확인을 이어서 맡습니다. 점검 주기와 장애 연락 방법은 계약할 때 정합니다.</p>
            <p>구축을 마치면 구성, 계정 담당, 백업과 복구 담당, 남은 과제를 문서로 드립니다.</p>
          </div>
          <div className="rd-slot" data-reveal id="consult">
            <strong>상담·견적</strong>
            <p>문의를 주시면 {company.replyWithin} 회신하고, 필요한 범위를 확인해 견적을 드립니다.</p>
            <p>{company.representative} · <a href={`tel:${company.phone}`}>{company.phone}</a> · <a href={`mailto:${company.email}`}>{company.email}</a></p>
            <Link className="rd-btn rd-btn-primary" href="/contact?type=customer-project&role=customer">도입·운영 상담하기</Link>
            <p className="rd-caption">문의 접수 시 개인정보 처리 안내를 확인하고 동의해 주세요.</p>
          </div>
        </div>
      </section>
    </article>
  )
}
