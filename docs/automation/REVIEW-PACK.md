# 오너 검토 팩

이 명령은 승인 레지스트리를 읽어 비공개 로컬 검토 팩을 만든다. 승인, 검토일 갱신, 만료일 연장, 레지스트리 수정, 콘텐츠 수정, 전송, 공개 배포를 하지 않는다.

기준은 `docs/publishing-approval.md`다. 공개 갱신은 기존 레지스트리 절차와 해당 `approverRole`의 실제 검토가 있어야 한다. 이 팩의 `eligibleForAutomaticApproval`는 항상 `false`다.

## 실행

출력 디렉터리는 저장소 밖이어야 한다. 저장소 안 경로는 거부한다.

```bash
node --experimental-transform-types tools/automation/review-pack.ts \
  --repo . \
  --out-dir /path/outside/review-pack \
  --now 2026-12-13
```

`--now`를 생략하면 UTC 날짜를 관측일로 쓴다. 관측일은 `reviewAt`, `expiresAt`과 같은 `YYYY-MM-DD` 비교다.

생성 파일:

- `review-pack.json`: 기계가 읽는 팩. 역할, 클레임, 근거 참조, 링크, digest 드리프트, 상태 드리프트, 검토일과 만료일, 권장 조치 코드.
- `review-pack.md`: 같은 내용의 사람용 문서.

둘 다 모드 `0600`이다. 레지스트리와 콘텐츠는 읽기만 한다.

## 포함 범위

`content/_registry/public-approvals.json`과 `content/_registry/external-evidence-approvals.json`에서 `expiresAt`이 관측일보다 앞이면 `expired`, 그렇지 않고 `reviewAt`이 관측일보다 앞이면 `review-date-passed`다. 둘 다 지나지 않은 행은 `excluded`에만 남고 검토 대상이 아니다.

공식 URL은 다시 가져오지 않는다. 리다이렉트나 다른 호스트로 우회하지 않는다. URL 근거는 `remote-not-fetched`로 남고, 담당자가 같은 주소를 직접 읽기 전에는 갱신 근거가 아니다.

로컬 파일과 `file:start-end` 줄 범위만 이 명령이 확인한다. `..` 이나 절대 경로로 저장소 밖을 가리키는 참조는 열지 않고 미확인으로 남긴다. 출력 디렉터리나 출력 파일이 심볼릭 링크면 쓰지 않는다. 없는 달력 날짜는 레지스트리 오류다.

외부 사례는 `lib/external-evidence.ts`를 실행하지 않고 TypeScript 구문의 리터럴만 읽는다. 그 모듈의 검증 함수는 기한 경과 시 예외를 던지므로 호출하지 않는다. 링크는 저장소 상대 경로다.
