export const SANGFOR_CASE_FILTERS = [
  { category: "all", label: "전체" },
  { category: "hci", label: "HCI" },
  { category: "vdi", label: "VDI" },
  { category: "security-network", label: "보안·네트워크" },
] as const

export type SangforCaseFilter = (typeof SANGFOR_CASE_FILTERS)[number]["category"]
