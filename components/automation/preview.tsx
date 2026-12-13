import { useRef, useState } from "react"
import { Button } from "@/components/ui/button.tsx"
import { asClientError } from "./errors.ts"

type PreviewState =
  | { readonly key: string; readonly phase: "loading" }
  | { readonly key: string; readonly phase: "failed"; readonly message: string }
  | { readonly key: string; readonly phase: "ready"; readonly body: string }

export function useOwnedPreview() {
  const requestId = useRef(0)
  const [state, setState] = useState<PreviewState | null>(null)

  async function load(key: string, read: () => Promise<string>) {
    const id = requestId.current + 1
    requestId.current = id
    setState({ key, phase: "loading" })
    try {
      const body = await read()
      if (requestId.current !== id) return
      setState({ key, phase: "ready", body })
    } catch (error) {
      if (requestId.current !== id) return
      setState({ key, phase: "failed", message: asClientError(error).message })
    }
  }

  return { state, load }
}

export function DocumentPreview({ title, body }: { readonly title: string; readonly body: string }) {
  if (hasFrontMatter(body)) {
    return <p role="status">읽기용 HTML이 아닙니다. 초안 파일은 MDX 내보내기로 받습니다.</p>
  }
  const kind = documentKind(body)
  return (
    <div className="ops-stack">
      {kind === "html" ? <iframe className="ops-frame" sandbox="" srcDoc={sandboxedHtml(body, title)} title={title} /> : <pre className="ops-preview">{readableText(body)}</pre>}
      <div className="ops-actions">
        <Button size="compact" type="button" variant="secondary" onClick={() => downloadDocument(`${title}.txt`, body, "text/plain;charset=utf-8")}>원문 저장</Button>
      </div>
      <details>
        <summary>원문 보기</summary>
        <pre className="ops-preview">{body}</pre>
      </details>
    </div>
  )
}

function documentKind(body: string): "html" | "mail" | "text" {
  const trimmed = body.trimStart()
  if (trimmed.startsWith("<")) return "html"
  if (/^(from|subject|mime-version|content-type)\s*:/imu.test(trimmed.slice(0, 800))) return "mail"
  return "text"
}

function readableText(body: string): string {
  return body.replaceAll("\r\n", "\n")
}

function sandboxedHtml(body: string, title: string): string {
  const csp = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:;">`
  if (/<head[\s>]/iu.test(body)) return body.replace(/<head([^>]*)>/iu, `<head$1>${csp}`)
  return `<!doctype html><html><head><meta charset="utf-8">${csp}<title>${escapeHtml(title)}</title></head><body>${body}</body></html>`
}

function escapeHtml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;")
}

export function downloadDocument(filename: string, body: string, type: string) {
  const url = URL.createObjectURL(new Blob([body], { type }))
  const link = document.createElement("a")
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

function hasFrontMatter(body: string): boolean {
  return body.trimStart().startsWith("---")
}
