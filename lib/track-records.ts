export const TRACK_AREAS = ["서버 가상화 · HCI", "VDI", "네트워크 보안", "통합 인프라", "백업 · 재해복구"] as const
export type TrackArea = (typeof TRACK_AREAS)[number]

export type TrackRecord = {
  readonly id: string
  readonly period: string
  readonly customer: string
  readonly area: TrackArea
  readonly work: string
  readonly kind: "구축" | "공급" | "솔루션 관리" | "유지보수" | "기술 지원"
  readonly status: "done" | "active"
}

// 발주·검수·세금계산서·완료보고 중 하나로 확인한 건만 등록한다. 등록 기준은 docs/track-records.md.
export const TRACK_RECORDS: readonly TrackRecord[] = [
  { id: "energy-hci", period: "2026.12", customer: "에너지 서비스 기업", area: "서버 가상화 · HCI", work: "사옥 이전에 맞춘 HCI 가상화 환경 구축과 통합시험", kind: "구축", status: "done" },
  { id: "incar-support", period: "2026.12", customer: "인카금융서비스", area: "서버 가상화 · HCI", work: "가상화 환경 성능 점검과 조치 방안 제시", kind: "기술 지원", status: "done" },
  { id: "kdx-network", period: "2026.12", customer: "KDX", area: "네트워크 보안", work: "방화벽과 스위치를 포함한 내부 회선 인프라 구축", kind: "구축", status: "active" },
  { id: "iljitech-plant2", period: "2026.11", customer: "일지테크 제2공장", area: "통합 인프라", work: "HCI와 보안 장비를 포함한 공장 인프라 구축", kind: "구축", status: "active" },
  { id: "isens-virtualization", period: "2026.11", customer: "아이센스", area: "서버 가상화 · HCI", work: "3개 공장 서버 가상화 구축", kind: "구축", status: "active" },
  { id: "ktis-support", period: "2026.11", customer: "KTIS", area: "서버 가상화 · HCI", work: "서비스 운영체제 업그레이드에 따른 가상머신 작업", kind: "기술 지원", status: "done" },
  { id: "kv-maintenance", period: "2026.10", customer: "KV머티리얼즈", area: "통합 인프라", work: "방화벽, 인터넷 접근 관리, HCI 정기점검과 유지보수", kind: "유지보수", status: "done" },
  { id: "lotte-ulsan-firewall", period: "2026.10", customer: "롯데건설 울산 현장", area: "네트워크 보안", work: "현장 Sangfor 방화벽 관리와 적용 지원", kind: "솔루션 관리", status: "done" },
  { id: "hanshin-hci", period: "2026.10", customer: "한신대학교", area: "서버 가상화 · HCI", work: "Sangfor HCI 서버 가상화 솔루션 관리", kind: "솔루션 관리", status: "done" },
  { id: "gs-dt-vdi", period: "2026.10", customer: "GS건설 디지털트윈팀", area: "VDI", work: "그래픽 가속(vGPU) VDI 솔루션 관리", kind: "솔루션 관리", status: "done" },
  { id: "tvchosun-hci", period: "2026.10", customer: "TV조선", area: "서버 가상화 · HCI", work: "Sangfor HCI 서버 가상화 솔루션 관리", kind: "솔루션 관리", status: "done" },
  { id: "dongguk-hospital-vdi", period: "2026.09", customer: "동국대학교병원", area: "VDI", work: "병원 업무용 VDI 구축", kind: "구축", status: "done" },
  { id: "lotte-firewall", period: "2026.09", customer: "롯데건설", area: "네트워크 보안", work: "현장 Sangfor 방화벽 관리와 활성화 지원", kind: "솔루션 관리", status: "done" },
  { id: "gs-saudi-security", period: "2026.09", customer: "GS건설 사우디 법인", area: "네트워크 보안", work: "방화벽과 인터넷 접근 관리 라이선스 공급", kind: "공급", status: "done" },
  { id: "gs-vietnam-security", period: "2026.09", customer: "GS건설 베트남 법인", area: "네트워크 보안", work: "네트워크 보안 장비 라이선스 공급", kind: "공급", status: "done" },
  { id: "gs-vpn", period: "2026.09", customer: "GS건설", area: "네트워크 보안", work: "VPN 장비 임대", kind: "공급", status: "done" },
  { id: "xisnd-vdi", period: "2026.09", customer: "자이S&D", area: "VDI", work: "VDI와 인터넷 접근 관리 유지보수", kind: "유지보수", status: "done" },
  { id: "ktis-datacenter-move", period: "2026.09", customer: "KTIS", area: "서버 가상화 · HCI", work: "전산센터 이전에 따른 스토리지 기술 지원", kind: "기술 지원", status: "done" },
  { id: "iljitech-us", period: "2026.08", customer: "일지테크 미국 법인", area: "통합 인프라", work: "공장 통합 인프라와 보안 환경 구축", kind: "구축", status: "done" },
  { id: "dongguk-ilsan-vdi", period: "2026.08", customer: "동국대학교일산병원", area: "VDI", work: "병원 업무용 VDI 구축", kind: "구축", status: "done" },
  { id: "duksan-virtualization", period: "2026.08", customer: "덕산홀딩스", area: "서버 가상화 · HCI", work: "서버 가상화 설치와 운영 상태 점검", kind: "구축", status: "done" },
  { id: "gamechosun-hci", period: "2026.08", customer: "게임조선", area: "서버 가상화 · HCI", work: "Sangfor HCI 서버 가상화 솔루션 관리", kind: "솔루션 관리", status: "done" },
  { id: "secui-hci", period: "2026.08", customer: "시큐아이", area: "서버 가상화 · HCI", work: "Sangfor HCI 서버 가상화 솔루션 관리", kind: "솔루션 관리", status: "done" },
  { id: "gs-dt-hci", period: "2026.07", customer: "GS건설 디지털트윈팀", area: "서버 가상화 · HCI", work: "HCI 라이선스 공급", kind: "공급", status: "done" },
  { id: "kukje-hci", period: "2026.07", customer: "국제약품", area: "서버 가상화 · HCI", work: "HCI 납품과 설치, 검수", kind: "구축", status: "done" },
  { id: "grand-leisure-install", period: "2026.07", customer: "그랜드레져 코리아", area: "서버 가상화 · HCI", work: "현장 설치 기술 지원", kind: "기술 지원", status: "done" },
  { id: "incar-summer-support", period: "2026.07", customer: "인카금융서비스", area: "서버 가상화 · HCI", work: "가상화 환경 기술 지원", kind: "기술 지원", status: "done" },
  { id: "sunjin-hci", period: "2026.07", customer: "선진엔지니어링", area: "서버 가상화 · HCI", work: "Sangfor HCI 서버 가상화 솔루션 공급", kind: "공급", status: "done" },
  { id: "lotte-vdi-support", period: "2026.07", customer: "롯데건설", area: "VDI", work: "VDI 환경 초기화와 재구성 지원", kind: "기술 지원", status: "done" },
  { id: "estec-hci", period: "2026.05", customer: "ESTEC", area: "서버 가상화 · HCI", work: "Sangfor HCI 서버 가상화 솔루션 관리", kind: "솔루션 관리", status: "done" },
  { id: "drb-dongil-hci", period: "2026.05", customer: "DRB동일", area: "서버 가상화 · HCI", work: "Sangfor HCI 서버 가상화 솔루션 관리", kind: "솔루션 관리", status: "done" },
  { id: "yonwoo-hci", period: "2026.05", customer: "연우", area: "서버 가상화 · HCI", work: "Sangfor HCI 서버 가상화 솔루션 관리", kind: "솔루션 관리", status: "done" },
  { id: "digital-chosun-hci", period: "2026.04", customer: "디지틀조선일보", area: "서버 가상화 · HCI", work: "Sangfor HCI 서버 가상화 솔루션 관리", kind: "솔루션 관리", status: "done" },
  { id: "gs-vdi", period: "2026.04", customer: "GS건설", area: "VDI", work: "VDI 라이선스 공급", kind: "공급", status: "done" },
  { id: "kiwoong-hci", period: "2026.03", customer: "기웅정보통신", area: "서버 가상화 · HCI", work: "HCI 설치와 설정", kind: "기술 지원", status: "done" },
  { id: "incar-build", period: "2026.03", customer: "인카금융서비스", area: "서버 가상화 · HCI", work: "서버 가상화 환경 신규 구축", kind: "구축", status: "done" },
  { id: "kb-virtualization", period: "2026.02", customer: "KB손해사정", area: "서버 가상화 · HCI", work: "서버 가상화 설치와 이전 지원", kind: "기술 지원", status: "done" },
  { id: "lotte-february-firewall", period: "2026.02", customer: "롯데건설", area: "네트워크 보안", work: "Sangfor 방화벽 관리", kind: "솔루션 관리", status: "done" },
  { id: "chosun-jns-hci", period: "2026.01", customer: "조선일보JNS", area: "서버 가상화 · HCI", work: "Sangfor HCI 서버 가상화 솔루션 관리", kind: "솔루션 관리", status: "done" },
  { id: "busan-citygas-dr", period: "2026.01", customer: "부산도시가스", area: "백업 · 재해복구", work: "재해복구용 가상화 환경 구축", kind: "구축", status: "done" },
  { id: "unid-security", period: "2026.01", customer: "유니드그룹", area: "네트워크 보안", work: "인터넷 접근 관리 장비 유지보수", kind: "유지보수", status: "done" },
]

export const TRACK_YEAR = "2026"

const CUSTOMER_SITES = [" 디지털트윈팀", " 사우디 법인", " 베트남 법인", " 미국 법인", " 울산 현장", " 제2공장"] as const

function customerGroup(customer: string): string {
  const site = CUSTOMER_SITES.find((suffix) => customer.endsWith(suffix))
  return site === undefined ? customer : customer.slice(0, -site.length)
}

// 계약상 이름을 밝힐 수 없는 고객은 업종으로 적고 목록 끝에 둔다.
const UNNAMED_CUSTOMER = "에너지 서비스 기업"

function customerOrder(customer: string): number {
  if (customer === UNNAMED_CUSTOMER) return 1
  return -TRACK_RECORDS.filter((record) => customerGroup(record.customer) === customer).length
}

export const TRACK_CUSTOMERS: readonly string[] = [...new Set(TRACK_RECORDS.map((record) => customerGroup(record.customer)))]
  .toSorted((left, right) => customerOrder(left) - customerOrder(right))
export const TRACK_DONE_COUNT = TRACK_RECORDS.filter((record) => record.status === "done").length
export const TRACK_ACTIVE_COUNT = TRACK_RECORDS.length - TRACK_DONE_COUNT

export function countByArea(area: TrackArea): number {
  return TRACK_RECORDS.filter((record) => record.area === area).length
}
