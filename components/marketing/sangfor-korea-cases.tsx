import { Heading, Text } from "@/components/content/typography"
import { SangforKoreaCaseIndex } from "@/components/marketing/sangfor-korea-case-index"
import { SANGFOR_KOREA_CASES, SANGFOR_KOREA_FEATURED_CASES, SANGFOR_KOREA_INDEX_CASES } from "@/lib/external-evidence"

const sourceVerificationDates = [...new Set(SANGFOR_KOREA_CASES.map((item) => item.verifiedAt))]
  .sort()
  .map((value) => {
    const [year, month, day] = value.split("-")
    return `${year}년 ${Number(month)}월 ${Number(day)}일`
  })
  .join(", ")

export function SangforKoreaCases() {
  return (
    <section aria-labelledby="sangfor-cases-heading" className="external-cases" id="sangfor-cases">
      <div className="external-cases__heading">
        <div>
          <p className="external-cases__label">제조사 공개 자료</p>
          <Heading id="sangfor-cases-heading" level={2}>Sangfor가 공개한 국내 사례</Heading>
        </div>
        <Text>
          Sangfor 공식 자료에서 국내 고객의 도입 사례를 정리했습니다. 각 사례의 구성과 도입 범위는 연결된 원문에서 확인할 수 있습니다.
        </Text>
      </div>
      <ol className="external-cases__featured">
        {SANGFOR_KOREA_FEATURED_CASES.map((item) => (
          <li key={item.evidenceId}>
            <article className="external-cases__card">
              <span className="external-cases__chip">{item.productTag}</span>
              <Heading level={3}>{item.customer}</Heading>
              <p>{item.fact}</p>
              <a aria-label={`${item.customer} 공식 원문 (새 창)`} href={item.sourceUrl} rel="noreferrer" target="_blank">
                공식 원문 <span aria-hidden="true">↗</span>
              </a>
            </article>
          </li>
        ))}
      </ol>
      <SangforKoreaCaseIndex cases={SANGFOR_KOREA_INDEX_CASES} />
      <Text className="external-cases__source-note" variant="small">
        출처 확인일: {sourceVerificationDates} · 사실관계·제품 설명은 Sangfor 공식 원문
      </Text>
    </section>
  )
}
