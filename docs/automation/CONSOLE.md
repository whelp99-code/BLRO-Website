# Automation console

Date: 2026-12-09. Issue: https://github.com/whelp99-code/BLRO-Website/issues/45.

The operations screen is `/automation`. It is a static-export page inside the existing Next shell. It is `noindex` and is not in `app/sitemap.ts` or the navigation registry. Do not add it there.

The page does not call the API during build or first paint. The operator types a loopback origin and a bearer key. The key stays in memory. It is not written to the URL, `localStorage`, markup, or a public env var.

API base follows `docs/automation/IMPLEMENTATION.md`: `GET /api/automation/state` and `POST /api/automation/actions` on `http://127.0.0.1:4390` by default. Preview and artifact reads use `GET /automation/preview/:articleId` and `GET /api/automation/artifacts/:deliveryId` with the same bearer header. A selected locally published draft can download `GET /automation/preview/:articleId?format=mdx` through that header and a blob save. The query does not carry the key. The readable preview stays the default HTML response and does not show raw front matter. Actions are the shared `automationActionSchema`. This screen does not send `subscription.confirm` or `subscription.unsubscribe`.

The one primary control is `자동화 실행` (`pipeline.run`). Other controls are secondary. Review-due rows are read-only.

## 운영자 작업 순서

1. [로컬 API](OPERATIONS.md)를 실행하고 다른 터미널에서 `pnpm dev --hostname 127.0.0.1 --port 4397`을 시작한다. `http://127.0.0.1:4397/automation`에서 루프백 API와 전용 키로 연결한다. 키는 공유하거나 보고서에 넣지 않는다.
2. `출처`에서 수집 결과와 개정 차이를 구분한다. 비교 기준이 없으면 새 소식으로 간주하지 않는다. `초안`에서 원문 주소와 관측일을 확인한다. 제목에 적힌 연월은 게시일이나 관측일을 대신할 수 없다.
3. `일정`의 다음 시각은 `2026-12-13T14:00:00+09:00` 또는 `2026-12-13T05:00:00Z`와 같이 시간대를 명시한다. 저장 전 한국 시각 미리보기를 확인한다. 저장은 UTC다. `기한 도래 실행`은 아직 기한이 오지 않은 일정을 당겨 실행하지 않는다.
4. 같은 탭의 `검토 대기`에서 역할·구분·검색으로 항목을 좁힌 뒤 `자세히`를 열어 근거와 다음 단계를 확인한다. `검토 자료 복사`와 `검토 자료 내려받기`는 필터에 남은 행만 담는다. 클립보드를 쓸 수 없으면 파일로 받는다. 전체 근거 대조는 [검토 자료 생성](REVIEW-PACK.md)을 따른다.

목록 내보내기는 승인이나 발행이 아니다. 검토 기한 경과와 승인 만료를 구분하고, [공개 승인 기준](../publishing-approval.md)에 따라 담당자 검토를 받은 뒤 공개 검사를 다시 실행한다. 검토 중인 항목을 통과시키기 위해 날짜나 검증기를 수정하지 않는다.

A request is not aborted on a timer. A browser failure is an error. A later response for an older request id is discarded. A second write while a write is in flight is ignored.

## Screenshot route list

Lead visual QA owns captures. This lane does not claim them.

| Route | Widths | States to capture |
| --- | --- | --- |
| `/automation` | 390, 768, 1440 | unconfigured, reading, read failed, empty sources, loaded source failure, saving, held lease, partial run, review-due read-only |

Light theme only. Keyboard focus must stay visible on the connection fields, tabs, primary button, and row actions.
