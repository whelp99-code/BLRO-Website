import { realpathSync, readFileSync } from "node:fs"
import { isAbsolute, join, relative, sep } from "node:path"

import { AutomationError } from "./errors.ts"

const PREVIEW_CAP = 48_000

export function articlePreviewHtml(markdown: string): string {
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(titleOf(markdown))}</title><style>${previewCss()}</style></head><body><main>${renderPublished(markdown)}</main></body></html>`
}

export function readUnderRoot(root: string, target: string): string {
  const rootReal = realpathSync(root)
  const candidate = isAbsolute(target) ? target : join(rootReal, target)
  const fileReal = realpathSync(candidate)
  const rel = relative(rootReal, fileReal)
  if (rel.startsWith("..") || rel.split(sep).includes("private") || isAbsolute(rel)) {
    throw new AutomationError("artifact-forbidden", "artifact path is outside the runtime directory")
  }
  return readFileSync(fileReal, "utf8").slice(0, PREVIEW_CAP)
}

export function contentTypeFor(path: string): string {
  if (path.endsWith(".html")) {
    return "text/html; charset=utf-8"
  }
  if (path.endsWith(".json")) {
    return "application/json; charset=utf-8"
  }
  if (path.endsWith(".eml")) {
    return "message/rfc822"
  }
  return "text/plain; charset=utf-8"
}

function renderPublished(markdown: string): string {
  const lines = markdown.replace(/^---[\s\S]*?---\n?/u, "").split("\n")
  const parts: string[] = []
  let list: string[] = []
  const flush = () => {
    if (list.length === 0) {
      return
    }
    parts.push(`<ul>${list.join("")}</ul>`)
    list = []
  }
  for (const line of lines) {
    if (line.startsWith("- ")) {
      list.push(`<li>${escapeHtml(line.slice(2))}</li>`)
      continue
    }
    flush()
    if (line.startsWith("# ")) {
      parts.push(`<h1>${escapeHtml(line.slice(2))}</h1>`)
    } else if (line.startsWith("## ")) {
      parts.push(`<h2>${escapeHtml(line.slice(3))}</h2>`)
    } else if (line.startsWith("원문: ")) {
      const url = verifiedHttps(line.slice("원문: ".length).trim())
      parts.push(url === null ? `<p>${escapeHtml(line)}</p>` : `<p>원문: <a href="${escapeHtml(url)}">${escapeHtml(url)}</a></p>`)
    } else if (line.startsWith("내용 지문: ")) {
      parts.push(`<p>내용 지문: <span class="long">${escapeHtml(line.slice("내용 지문: ".length))}</span></p>`)
    } else if (line.trim().length > 0) {
      parts.push(`<p>${escapeHtml(line)}</p>`)
    }
  }
  flush()
  return parts.join("")
}

function verifiedHttps(value: string): string | null {
  try {
    const url = new URL(value)
    if (url.protocol !== "https:" || url.username !== "" || url.password !== "") {
      return null
    }
    return url.toString()
  } catch (error) {
    if (error instanceof TypeError) {
      return null
    }
    throw error
  }
}

function titleOf(markdown: string): string {
  const found = /^# (.+)$/mu.exec(markdown)
  return found?.[1] ?? "로컬 초안"
}

function previewCss(): string {
  return "body{margin:0;background:#fffcf7;color:#102033;font:400 1rem/1.75 system-ui,sans-serif;word-break:keep-all}main{max-width:760px;padding:1.25rem}h1{font-size:1.5rem;line-height:1.3}p{overflow-wrap:normal}a,.long{overflow-wrap:anywhere}a{color:#102033}"
}

function escapeHtml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll("\"", "&quot;")
}
