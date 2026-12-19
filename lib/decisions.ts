// 홈의 세 화면(전과 후, 사고 대응, 환경 고르기)이 함께 쓰는 내용.
// 서비스 안내에 이미 공개된 확인 항목만 쓰고 수치나 보장 문구를 넣지 않는다.
export type Decision = { readonly zone: string; readonly text: string }

const D = {
  networkSplit: { zone: "네트워크", text: "업무망과 관리망을 나눌지" },
  accessPath: { zone: "네트워크", text: "지점·재택·클라우드 접속 경로" },
  linkRoles: { zone: "네트워크", text: "VPN·전용선·SD-WAN의 역할" },
  workloads: { zone: "서버", text: "올릴 업무 시스템" },
  downtime: { zone: "서버", text: "멈출 수 있는 시간과 되돌릴 조건" },
  facility: { zone: "서버", text: "랙·전력·냉각 같은 설치 환경" },
  capacity: { zone: "스토리지", text: "필요한 용량과 응답 속도" },
  placement: { zone: "스토리지", text: "HCI 안에 둘지, 따로 둘지" },
  retention: { zone: "스토리지", text: "백업 주기와 보관 위치" },
  recoveryOrder: { zone: "백업·재해복구", text: "업무별 복구 순서와 목표 시간" },
  protection: { zone: "백업·재해복구", text: "백업·복제·격리 보관의 역할" },
  rehearsal: { zone: "백업·재해복구", text: "실제로 되살려 보는 연습" },
  accessRule: { zone: "보안", text: "사용자·기기별 접근 기준" },
  logs: { zone: "보안", text: "방화벽·원격접속·PC 보안 기록 연결" },
  responders: { zone: "보안", text: "탐지부터 차단·복구까지 담당자" },
} as const satisfies Record<string, Decision>

export type Comparison = { readonly zone: string; readonly before: string; readonly after: string; readonly decisions: readonly Decision[] }

export const COMPARISONS: readonly [Comparison, ...Comparison[]] = [
  { zone: "네트워크", before: "느려져도 어느 길인지 모릅니다.", after: "접속 경로와 장비의 역할이 나뉩니다.", decisions: [D.networkSplit, D.accessPath, D.linkRoles] },
  { zone: "서버", before: "무엇부터 옮길지 매번 다시 묻습니다.", after: "옮길 순서와 되돌릴 조건이 있습니다.", decisions: [D.workloads, D.downtime, D.facility] },
  { zone: "스토리지", before: "공간이 차고 나서야 알게 됩니다.", after: "늘어날 용량과 둘 곳을 미리 정합니다.", decisions: [D.capacity, D.placement, D.retention] },
  { zone: "백업·재해복구", before: "백업은 있는데 되살려 본 적이 없습니다.", after: "복구 순서를 정하고 실제로 연습합니다.", decisions: [D.recoveryOrder, D.protection, D.rehearsal] },
  { zone: "보안", before: "누구나 들어오고 담당자가 없습니다.", after: "접근 기준과 막을 담당자가 있습니다.", decisions: [D.accessRule, D.logs, D.responders] },
]

export type Incident = { readonly key: string; readonly label: string; readonly steps: readonly Decision[]; readonly stuck: string }

export const INCIDENTS: readonly [Incident, ...Incident[]] = [
  {
    key: "ransomware",
    label: "랜섬웨어에 걸렸을 때",
    steps: [
      { zone: "보안", text: "감염된 PC와 계정을 끊습니다." },
      { zone: "백업·재해복구", text: "떼어 둔 백업이 멀쩡한지 봅니다." },
      { zone: "서버", text: "정해 둔 순서로 업무를 살립니다." },
    ],
    stuck: "누가 끊어도 되는지 묻고 다닙니다.",
  },
  {
    key: "server",
    label: "서버가 멈췄을 때",
    steps: [
      { zone: "서버", text: "어떤 업무가 멈췄는지 확인합니다." },
      { zone: "백업·재해복구", text: "먼저 살릴 업무부터 되살립니다." },
      { zone: "네트워크", text: "직원 접속을 차례로 다시 엽니다." },
    ],
    stuck: "무엇부터 살릴지 회의를 엽니다.",
  },
  {
    key: "line",
    label: "본사 회선이 끊겼을 때",
    steps: [
      { zone: "네트워크", text: "정해 둔 다른 길로 돌립니다." },
      { zone: "보안", text: "밖에서 들어오는 기준을 적용합니다." },
      { zone: "서버", text: "급한 업무부터 열어 줍니다." },
    ],
    stuck: "다른 길이 있는지 아무도 모릅니다.",
  },
  {
    key: "storage",
    label: "저장 공간이 꽉 찼을 때",
    steps: [
      { zone: "스토리지", text: "무엇이 늘었는지 확인합니다." },
      { zone: "백업·재해복구", text: "보관 주기에 맞춰 정리합니다." },
      { zone: "스토리지", text: "정해 둔 방법으로 늘립니다." },
    ],
    stuck: "지워도 되는 자료인지 아무도 모릅니다.",
  },
]

// 이름은 public/art의 파일 이름과 같고, 뒤에 있는 조각부터 적는다(scripts/build-decision-art.mjs).
export const ENVIRONMENT_LAYERS = ["cloud", "site", "servers", "servers-hci", "storage", "core", "local-backup", "old-server", "branch", "remote", "recovery-site"] as const
export type EnvironmentLayer = (typeof ENVIRONMENT_LAYERS)[number]
export const FIXED_LAYERS: readonly EnvironmentLayer[] = ["site", "core"]

export type EnvironmentOption = { readonly key: string; readonly label: string; readonly layers: readonly EnvironmentLayer[]; readonly decisions: readonly Decision[] }
export type EnvironmentQuestion = { readonly key: string; readonly label: string; readonly initial: string; readonly options: readonly EnvironmentOption[] }

export const ENVIRONMENT_QUESTIONS: readonly EnvironmentQuestion[] = [
  {
    key: "place",
    label: "접속하는 곳",
    initial: "branch",
    options: [
      { key: "hq", label: "본사만", layers: [], decisions: [D.networkSplit] },
      { key: "branch", label: "지점도 있음", layers: ["cloud", "branch"], decisions: [D.accessPath, D.linkRoles] },
    ],
  },
  {
    key: "server",
    label: "서버",
    initial: "move",
    options: [
      { key: "new", label: "새로 구성", layers: [], decisions: [D.workloads, D.facility] },
      { key: "move", label: "기존 서버를 옮김", layers: ["old-server"], decisions: [D.workloads, D.downtime] },
    ],
  },
  {
    key: "data",
    label: "데이터 위치",
    initial: "separate",
    options: [
      { key: "hci", label: "서버 안에 함께(HCI)", layers: ["servers-hci"], decisions: [D.placement] },
      { key: "separate", label: "스토리지를 따로", layers: ["servers", "storage"], decisions: [D.capacity, D.placement] },
    ],
  },
  {
    key: "recovery",
    label: "멈췄을 때",
    initial: "site",
    options: [
      { key: "day", label: "하루 안에 복구", layers: ["local-backup"], decisions: [D.recoveryOrder, D.rehearsal] },
      { key: "site", label: "다른 곳에서 바로 이어감", layers: ["recovery-site"], decisions: [D.recoveryOrder, D.protection, D.rehearsal] },
    ],
  },
  {
    key: "remote",
    label: "회사 밖 접속",
    initial: "none",
    options: [
      { key: "none", label: "없음", layers: [], decisions: [D.logs] },
      { key: "yes", label: "있음", layers: ["remote"], decisions: [D.accessRule, D.responders] },
    ],
  },
]
