export type Topic = {
  readonly label: string
  readonly why: string
  readonly questions: readonly string[]
}

export const SWITCHING: Topic = {
  label: "스위칭",
  why: "스위치 교체를 보는 엔지니어는 지원 모델과 기존 장비 범위를 원문에서 대조해야 한다.",
  questions: ["교체 대상 모델과 포트 구성이 공지에 있는지 확인한다.", "기존 망 장비와의 호환 범위를 원문에서 확인한다."],
}

export const STORAGE: Topic = {
  label: "스토리지",
  why: "인프라 담당자는 용량과 기존 클러스터 호환을 원문에서 확인해야 한다.",
  questions: ["용량 가정이 우리 클러스터와 같은지 확인한다.", "기존 HCI 또는 스토리지와 병행 가능한지 확인한다."],
}

export const SOC: Topic = {
  label: "보안운영",
  why: "보안운영을 보는 고객과 엔지니어는 로그와 외부 전송 범위를 원문에서 확인해야 한다.",
  questions: ["어떤 로그와 데이터 반출을 전제하는지 확인한다.", "적용 계정과 예외 조직이 적혀 있는지 확인한다."],
}

export const ACCESS: Topic = {
  label: "접근통제",
  why: "접근 통제를 보는 운영자는 계정 범위와 예외를 원문에서 확인해야 한다.",
  questions: ["계정과 접근 경로의 적용 범위를 확인한다.", "예외 사용자와 긴급 경로가 적혀 있는지 확인한다."],
}

export const ADVISORY: Topic = {
  label: "보안권고",
  why: "보안 담당자는 영향 버전과 예외 제품을 원문에서 확인해야 한다.",
  questions: ["영향 받는 버전과 예외 제품을 원문에서 확인한다.", "조치 기한과 우회 방법이 적혀 있는지 확인한다."],
}

export const GENERAL: Topic = {
  label: "공식공지",
  why: "고객, 파트너, 엔지니어는 자기 환경에 해당하는지 원문에서 확인해야 한다.",
  questions: ["공지 대상 제품이 우리 운영 목록에 있는지 확인한다."],
}
