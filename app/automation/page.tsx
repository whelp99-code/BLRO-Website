import type { Metadata } from "next"
import { AutomationConsole } from "@/components/automation/console.tsx"
import "./automation.css"

export const metadata: Metadata = {
  title: "자동화 운영",
  description: "로컬 루프백에서만 여는 운영 화면입니다.",
  robots: { index: false, follow: false },
}

export default function AutomationPage() {
  return <AutomationConsole />
}
