import type { Metadata } from "next"
import { Suspense } from "react"
import { Eyebrow, Heading, Text } from "@/components/content/typography"
import { ContactPathGuide, ContactPathGuideView, DEFAULT_CONTACT_CONTEXT } from "@/components/contact/contact-path-guide"
import { DiagnosticSummarySample } from "@/components/contact/diagnostic-summary-sample"
import { InquiryForm } from "@/components/contact/inquiry-form"
import { DEFAULT_CONTACT_ROLE, RoleChecklist, RoleChecklistView, RoleSwitch, RoleSwitchView } from "@/components/redesign/role-checklist"
import { Container } from "@/components/layout/container"
import { Section } from "@/components/layout/section"
import { company } from "@/lib/company"
import { canonicalMetadata } from "@/lib/site"

export const metadata: Metadata = {
  title: "상담 문의",
  description: "기업 고객, 국내 파트너, 기술 엔지니어가 상담 전에 준비할 내용과 문의 경로를 안내합니다.",
  ...canonicalMetadata("/contact"),
}

const preparationItems = [
  "현재 사용 중인 인프라·보안 환경과 바꾸려는 이유",
  "업무 중단, 데이터 보호, 규정 준수처럼 반드시 지켜야 할 조건",
  "검토 중인 기술·벤더와 내부 의사결정 시점",
] as const

export default function ContactPage() {
  return (
    <article className="contact-page rd">
      <Section aria-labelledby="contact-heading" className="contact-page__hero" spacing="compact">
        <Container className="contact-page__layout">
          <div className="contact-page__main">
            <Heading id="contact-heading" level={1}>무엇을 도와드릴까요?</Heading>
            <Text>회사명, 담당자명, 이메일만 적으셔도 됩니다. {company.replyWithin} 회신드립니다.</Text>
            <Suspense fallback={<RoleSwitchView {...DEFAULT_CONTACT_ROLE} />}><RoleSwitch /></Suspense>
            <div id="inquiry-form">
              <InquiryForm />
            </div>
          </div>
          <div className="contact-page__side">
            <Suspense fallback={<ContactPathGuideView {...DEFAULT_CONTACT_CONTEXT} />}>
              <ContactPathGuide />
            </Suspense>
            <Suspense fallback={<RoleChecklistView {...DEFAULT_CONTACT_ROLE} />}>
              <RoleChecklist />
            </Suspense>
            <p className="contact-page__direct">
              전화 상담 <a className="blro-link" href={`tel:${company.phone}`}>{company.phone}</a>
            </p>
          </div>
        </Container>
      </Section>

      <Section aria-labelledby="contact-preparation-heading" spacing="default" tone="surface">
        <Container className="contact-page__preparation">
          <div>
            <Eyebrow>첫 논의를 준비합니다</Eyebrow>
            <Heading id="contact-preparation-heading" level={2}>첫 논의에서 확인할 내용</Heading>
          </div>
          <ol>
            {preparationItems.map((item, index) => (
              <li key={item}>
                <span>{String(index + 1).padStart(2, "0")}</span>
                <p>{item}</p>
              </li>
            ))}
          </ol>
        </Container>
      </Section>

      <Section aria-label="전환 진단 산출물 예시" spacing="generous">
        <Container>
          <DiagnosticSummarySample />
        </Container>
      </Section>
    </article>
  )
}
