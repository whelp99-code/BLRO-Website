import type { Metadata } from "next"
import Link from "next/link"
import { canonicalMetadata } from "@/lib/site"

export const metadata: Metadata = {
  title: "국내 파트너",
  description: "공동 영업부터 제안, PoC(개념 검증), 구축, 운영 인수까지 파트너와 베를로의 역할을 안내합니다.",
  ...canonicalMetadata("/partner"),
}

const ROWS = [
  ["공동 영업", "기존 관계 유지", "기술 범위 지원", "고객과의 관계는 파트너가 이어 가고, 베를로는 기술 상담과 구성을 지원합니다. 제조사와 누가 소통할지도 제안 전에 정합니다."],
  ["공동 제안·PoC(개념 검증)", "상업 조건", "검증 항목과 한계", "시험 항목과 성공 기준, 되돌리는 조건을 문서로 정합니다."],
  ["구축", "현장 창구 합의", "합의된 설치·전환", "현장 창구를 정하고 베를로 엔지니어가 설치와 이전을 진행합니다."],
  ["운영 인수", "운영 조직 연결", "인수 문서 범위", "구성, 계정 담당, 백업 담당, 남은 과제를 문서로 정리해 넘깁니다."],
  ["유지보수", "고객 요청 접수", "정기점검과 기술 지원", "점검 주기와 장애 연락 방법을 계약 전에 함께 정합니다."],
] as const

export default function PartnerPage() {
  return (
    <article className="rd">
      <section className="rd-hero">
        <div className="rd-wrap">
          <p className="rd-kicker" style={{ color: "var(--copper)" }}>국내 파트너</p>
          <h1 className="blro-heading blro-heading--h1">고객은 파트너가, 기술은 베를로가 맡습니다.</h1>
          <p className="rd-lead">서버 가상화, VDI, 보안 프로젝트에 기술 인력이 필요할 때 제안 단계부터 구축, 유지보수까지 함께합니다.</p>
          <p>2026년 수행 실적에는 협력사와 함께한 프로젝트가 여럿 있습니다. 고객 상황과 이미 정해진 범위를 알려 주시면 맡을 수 있는 역할을 정리해 드립니다.</p>
        </div>
      </section>
      <section className="rd-chapter">
        <div className="rd-wrap rd-split">
          <ol className="rd-steps">
            {ROWS.map(([title, partner, blro, detail], index) => (
              <li className="rd-step" data-reveal data-stagger={String(Math.min(index, 3))} key={title}>
                <span className="rd-idx">{String(index + 1).padStart(2, "0")}</span>
                <div>
                  <h2>{title}</h2>
                  <p>{detail}</p>
                  <p>파트너: {partner}</p>
                  <p>BLRO: {blro}</p>
                </div>
              </li>
            ))}
          </ol>
          <figure className="rd-panel">
            <figcaption className="rd-kicker">역할 분담 예시</figcaption>
            <table className="rd-table">
              <thead>
                <tr>
                  <th>일</th>
                  <th>파트너</th>
                  <th>BLRO</th>
                </tr>
              </thead>
              <tbody>
                {ROWS.map(([title, partner, blro]) => (
                  <tr key={title}>
                    <td>{title}</td>
                    <td>{partner}</td>
                    <td>{blro}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="rd-caption">실제 역할은 프로젝트마다 협의해 계약서에 정합니다.</p>
            <p className="rd-actions">
              <Link className="rd-btn rd-btn-primary" href="/contact?type=partner-collaboration&role=partner">협력 제안하기</Link>
              <Link className="rd-btn rd-btn-ghost" href="/projects">수행 실적 보기</Link>
            </p>
          </figure>
        </div>
      </section>
    </article>
  )
}
