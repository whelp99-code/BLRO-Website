"use client"

import { usePathname } from "next/navigation"
import { Container } from "@/components/layout/container"
import { LocaleSwitch } from "@/components/layout/locale-switch"
import { company } from "@/lib/company"
import {
  footerBusinessRoutes,
  footerInquiries,
  footerPolicyLinks,
  publishedRoutes,
} from "@/lib/navigation"

export type SiteFooterProps = {
  readonly pathname: string
}

export function SiteFooter({ pathname }: SiteFooterProps) {
  return (
    <footer className="blro-site-footer">
      <Container className="blro-site-footer__grid">
        <div className="blro-site-footer__identity">
          <strong>BLRO</strong>
          <p>
            서버 가상화와 VDI, <span className="blro-nowrap">네트워크 보안</span>을 구축하고 <span className="blro-nowrap">운영까지 지원</span>합니다.
          </p>
          <p>
            {company.name} · 대표 {company.representative} · 사업자등록번호{" "}
            <span className="blro-nowrap">{company.registrationNumber}</span>
            {" · "}
            <a href={`tel:${company.phone}`}>{company.phone}</a>
            {" · "}
            <a href={`mailto:${company.email}`}>{company.email}</a>
          </p>
          <p>{company.address}</p>
          <p>{company.partnership} · 문의 회신 {company.replyWithin}</p>
        </div>
        <nav aria-label="사업">
          <h2>사업</h2>
          <ul>
            {footerBusinessRoutes.map((item) => (
              <li key={item.href}>
                <a href={item.href}>
                  {item.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <nav aria-label="상담">
          <h2>상담 시작</h2>
          <ul>
            {footerInquiries.map((item) => (
              <li key={item.href}>
                <a href={item.href}>
                  {item.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </Container>
      <Container className="blro-site-footer__legal">
        <span>© BLRO</span>
        <nav aria-label="정책">
          {footerPolicyLinks.map((item) => (
            <a href={item.href} key={item.href}>
              {item.label}
            </a>
          ))}
        </nav>
        <LocaleSwitch pathname={pathname} publishedRoutes={publishedRoutes} />
      </Container>
    </footer>
  )
}

export function SiteFooterShell() {
  return <SiteFooter pathname={usePathname() ?? "/"} />
}
