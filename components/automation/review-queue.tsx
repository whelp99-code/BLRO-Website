"use client"

import { useMemo, useState } from "react"
import type { ReviewDue } from "@/lib/automation/contracts.ts"
import { Button } from "@/components/ui/button.tsx"
import { EmptyRow, RecordList } from "./record-list.tsx"
import {
  claimOrContent,
  downloadReviewHandoff,
  emptyReviewFilter,
  filterReviewDue,
  formatReviewHandoff,
  nextStep,
  lookupListed,
  reasonLabel,
  registryLabel,
  reviewReasons,
  reviewRegistries,
  roleKey,
  roleLabel,
  type ReviewQueueFilter,
} from "./review-queue-format.ts"

export function ReviewQueue({ items }: { readonly items: readonly ReviewDue[] }) {
  const [filter, setFilter] = useState<ReviewQueueFilter>(emptyReviewFilter)
  const [openId, setOpenId] = useState<string | null>(null)
  const [copyState, setCopyState] = useState<{ readonly kind: "idle" | "copied" | "failed"; readonly text: string }>({ kind: "idle", text: "" })
  const filtered = useMemo(() => filterReviewDue(items, filter), [items, filter])
  const handoff = useMemo(() => formatReviewHandoff(filtered, filter), [filtered, filter])
  const roles = useMemo(() => roleOptions(items), [items])
  const copyNotice = copyState.text === handoff ? copyState.kind : "idle"

  function chooseRegistry(value: string) {
    if (value === "all") {
      setFilter({ ...filter, registry: "all" })
      return
    }
    const registry = lookupListed(value, reviewRegistries)
    if (registry === undefined) return
    setFilter({ ...filter, registry })
  }

  function chooseKind(value: string) {
    if (value === "all") {
      setFilter({ ...filter, kind: "all" })
      return
    }
    const kind = lookupListed(value, reviewReasons)
    if (kind === undefined) return
    setFilter({ ...filter, kind })
  }

  async function copyHandoff() {
    const clipboard = navigator.clipboard
    if (clipboard === undefined) {
      setCopyState({ kind: "failed", text: handoff })
      return
    }
    try {
      await clipboard.writeText(handoff)
      setCopyState({ kind: "copied", text: handoff })
    } catch {
      setCopyState({ kind: "failed", text: handoff })
    }
  }

  return (
    <section className="ops-review" aria-labelledby="review-queue-heading">
      <div>
        <h2 id="review-queue-heading">검토 대기</h2>
        <p>연결된 스냅샷만 보여 줍니다. 승인 버튼은 없으며 레지스트리를 바꾸지 않습니다.</p>
      </div>
      <form className="ops-form" onSubmit={(event) => event.preventDefault()}>
        <label className="ops-field">레지스트리
          <select value={filter.registry} onChange={(event) => chooseRegistry(event.target.value)}>
            <option value="all">전체</option>
            {reviewRegistries.map((registry) => <option key={registry} value={registry}>{registryLabel(registry)}</option>)}
          </select>
        </label>
        <label className="ops-field">역할
          <select value={filter.role} onChange={(event) => setFilter({ ...filter, role: event.target.value })}>
            <option value="all">전체</option>
            {roles.map((role) => <option key={role} value={role}>{roleLabel(role === "none" ? undefined : role)}</option>)}
          </select>
        </label>
        <label className="ops-field">구분
          <select value={filter.kind} onChange={(event) => chooseKind(event.target.value)}>
            <option value="all">전체</option>
            {reviewReasons.map((reason) => <option key={reason} value={reason}>{reasonLabel(reason)}</option>)}
          </select>
        </label>
        <label className="ops-field">검색
          <input value={filter.keyword} onChange={(event) => setFilter({ ...filter, keyword: event.target.value })} />
        </label>
      </form>
      <p role="status">{`필터 결과 ${filtered.length}건. 읽기 전용.`}</p>
      <div className="ops-actions">
        <Button disabled={filtered.length === 0} size="compact" type="button" variant="secondary" onClick={() => void copyHandoff()}>검토 자료 복사</Button>
        <Button disabled={filtered.length === 0} size="compact" type="button" variant="secondary" onClick={() => downloadReviewHandoff("review-material.txt", handoff)}>검토 자료 내려받기</Button>
        {copyNotice === "copied" ? <p role="status">검토 자료를 복사했습니다.</p> : null}
        {copyNotice === "failed" ? <p role="alert">복사에 실패했습니다. 검토 자료 내려받기를 사용하세요.</p> : null}
      </div>
      <RecordList caption="검토 기한">
        <thead>
          <tr><th>콘텐츠</th><th>이유</th><th>검토일</th><th>만료일</th><th>역할</th><th>쓰기</th><th>상세</th></tr>
        </thead>
        <tbody>
          {items.length === 0 ? <EmptyRow cols={7}>넘긴 검토가 없습니다.</EmptyRow> : null}
          {items.length > 0 && filtered.length === 0 ? <EmptyRow cols={7}>조건에 맞는 검토가 없습니다.</EmptyRow> : null}
          {filtered.map((item) => (
            <ReviewRow key={item.approvalId} item={item} open={openId === item.approvalId} onToggle={() => setOpenId(openId === item.approvalId ? null : item.approvalId)} />
          ))}
        </tbody>
      </RecordList>
      <pre className="ops-preview" aria-label="필터된 검토 자료">{handoff}</pre>
    </section>
  )
}

function ReviewRow({
  item,
  open,
  onToggle,
}: {
  readonly item: ReviewDue
  readonly open: boolean
  readonly onToggle: () => void
}) {
  const refs = item.evidenceRefs ?? []
  return (
    <>
      <tr>
        <th scope="row">{item.contentId}</th>
        <td data-label="이유">{reasonLabel(item.reason)}</td>
        <td data-label="검토일">{item.reviewAt}</td>
        <td data-label="만료일">{item.expiresAt}</td>
        <td data-label="역할">{roleLabel(item.approverRole)}</td>
        <td data-label="쓰기">읽기 전용</td>
        <td data-label="상세">
          <Button aria-expanded={open} size="compact" type="button" variant="text" onClick={onToggle}>{open ? "접기" : "자세히"}</Button>
        </td>
      </tr>
      {open ? (
        <tr>
          <td colSpan={7}>
            <dl className="ops-review-detail">
              <div><dt>승인 식별자</dt><dd>{item.approvalId}</dd></div>
              <div><dt>주장 또는 콘텐츠</dt><dd>{claimOrContent(item)}</dd></div>
              <div><dt>근거</dt><dd>{refs.length === 0 ? "없음" : refs.join(", ")}</dd></div>
              <div><dt>다음 단계</dt><dd>{nextStep(item)}</dd></div>
            </dl>
          </td>
        </tr>
      ) : null}
    </>
  )
}

function roleOptions(items: readonly ReviewDue[]): readonly string[] {
  return [...new Set(items.map(roleKey))].sort()
}
