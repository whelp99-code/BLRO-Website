import { lookup } from "node:dns/promises"
import { request as httpsRequest } from "node:https"
import { BlockList, isIP } from "node:net"

import { BODY_CAP_BYTES, FETCH_TIMEOUT_MS, allowlistedHost, sourceUserAgent } from "./defaults.ts"
import { AutomationError } from "./errors.ts"

export type SourceRequest = {
  readonly url: string
  readonly pinnedAddress: string
  readonly headers: Readonly<Record<string, string>>
  readonly signal: AbortSignal
}

export type SourceResponse = {
  readonly status: number
  readonly headers: Readonly<Record<string, string>>
  readonly body: Uint8Array
  readonly truncated: boolean
}

export type SourceTransport = {
  lookup(hostname: string): Promise<readonly string[]>
  request(input: SourceRequest): Promise<SourceResponse>
}

export type NodeTransportOptions = {
  readonly ca?: string | Buffer
}

const blocked = new BlockList()
blocked.addSubnet("0.0.0.0", 8, "ipv4")
blocked.addSubnet("10.0.0.0", 8, "ipv4")
blocked.addSubnet("100.64.0.0", 10, "ipv4")
blocked.addSubnet("127.0.0.0", 8, "ipv4")
blocked.addSubnet("169.254.0.0", 16, "ipv4")
blocked.addSubnet("172.16.0.0", 12, "ipv4")
blocked.addSubnet("192.0.0.0", 24, "ipv4")
blocked.addSubnet("192.168.0.0", 16, "ipv4")
blocked.addSubnet("198.18.0.0", 15, "ipv4")
blocked.addSubnet("224.0.0.0", 4, "ipv4")
blocked.addSubnet("::", 128, "ipv6")
blocked.addSubnet("::1", 128, "ipv6")
blocked.addSubnet("fc00::", 7, "ipv6")
blocked.addSubnet("fe80::", 10, "ipv6")
blocked.addSubnet("ff00::", 8, "ipv6")
blocked.addSubnet("2001:db8::", 32, "ipv6")

const globalUnicast = new BlockList()
globalUnicast.addSubnet("2000::", 3, "ipv6")

const translation = new BlockList()
translation.addSubnet("::", 96, "ipv6")
translation.addSubnet("::ffff:0:0", 96, "ipv6")
translation.addSubnet("64:ff9b::", 96, "ipv6")
translation.addSubnet("64:ff9b:1::", 48, "ipv6")
translation.addSubnet("2002::", 16, "ipv6")
translation.addSubnet("2001::", 32, "ipv6")

export function publicAddress(address: string): boolean {
  if (embeddedV4(address) !== null || translationForm(address)) {
    return false
  }
  const family = isIP(address)
  if (family === 0) {
    return false
  }
  if (family === 4) {
    return !blocked.check(address, "ipv4")
  }
  return globalUnicast.check(address, "ipv6") && !blocked.check(address, "ipv6")
}

export function safeUrl(value: string): boolean {
  let url: URL
  try {
    url = new URL(value)
  } catch (error) {
    if (error instanceof TypeError) {
      return false
    }
    throw error
  }
  if (url.protocol !== "https:" || url.username !== "" || url.password !== "") {
    return false
  }
  if (url.port !== "" && url.port !== "443") {
    return false
  }
  return !netLiteral(url.hostname) && allowlistedHost(url.hostname)
}

export function lookupBounded(hostname: string, signal: AbortSignal): Promise<readonly string[]> {
  if (signal.aborted) {
    return Promise.reject(new AutomationError("timeout", "DNS lookup timed out"))
  }
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new AutomationError("timeout", "DNS lookup timed out"))
    }, FETCH_TIMEOUT_MS)
    const onAbort = (): void => {
      clearTimeout(timer)
      reject(new AutomationError("timeout", "DNS lookup timed out"))
    }
    signal.addEventListener("abort", onAbort, { once: true })
    lookup(hostname, { all: true, verbatim: true }).then((records) => {
      clearTimeout(timer)
      signal.removeEventListener("abort", onAbort)
      resolve(records.map((record) => record.address))
    }, (error: unknown) => {
      clearTimeout(timer)
      signal.removeEventListener("abort", onAbort)
      reject(error instanceof Error ? error : new AutomationError("dns", "DNS lookup failed"))
    })
  })
}

export function nodeTransport(options: NodeTransportOptions = {}): SourceTransport {
  return {
    lookup(hostname) {
      return lookupBounded(hostname, AbortSignal.timeout(FETCH_TIMEOUT_MS))
    },
    request(input) {
      return new Promise((resolve, reject) => {
        const req = httpsRequest(input.url, {
          method: "GET",
          headers: input.headers,
          ca: options.ca,
          lookup: (_hostname, lookupOptions, callback) => {
            const family = input.pinnedAddress.includes(":") ? 6 : 4
            if (lookupOptions.all === true) {
              callback(null, [{ address: input.pinnedAddress, family }])
              return
            }
            callback(null, input.pinnedAddress, family)
          },
        }, (response) => {
          const chunks: Buffer[] = []
          let size = 0
          let truncated = false
          let settled = false
          const finish = (): void => {
            if (settled) {
              return
            }
            settled = true
            const headers: Record<string, string> = {}
            for (const [key, value] of Object.entries(response.headers)) {
              if (typeof value === "string") {
                headers[key] = value
              }
            }
            resolve({
              status: response.statusCode ?? 0,
              headers,
              body: Buffer.concat(chunks),
              truncated,
            })
          }
          response.on("data", (chunk: Buffer) => {
            if (settled) {
              return
            }
            const room = BODY_CAP_BYTES - size
            if (chunk.byteLength <= room) {
              chunks.push(chunk)
              size += chunk.byteLength
              return
            }
            if (room > 0) {
              chunks.push(chunk.subarray(0, room))
            }
            size = BODY_CAP_BYTES
            truncated = true
            response.destroy()
            finish()
          })
          response.on("end", finish)
          response.on("error", (error) => {
            if (truncated) {
              finish()
              return
            }
            reject(error instanceof AutomationError ? error : new AutomationError("fetch-failed", "source request failed"))
          })
        })
        input.signal.addEventListener("abort", () => {
          req.destroy(new AutomationError("timeout", "source request timed out"))
        })
        req.on("error", (error) => {
          if (error instanceof AutomationError) {
            reject(error)
            return
          }
          const message = error instanceof Error ? error.message : "source request failed"
          reject(new AutomationError("fetch-failed", message.slice(0, 200)))
        })
        req.end()
      })
    },
  }
}

export const REQUEST_HEADERS = {
  accept: "text/html,application/xml,text/xml;q=0.9",
  "user-agent": sourceUserAgent(),
} as const

function embeddedV4(address: string): string | null {
  const dotted = /^(?:::|::ffff:|64:ff9b::)(\d{1,3}(?:\.\d{1,3}){3})$/iu.exec(address)
  if (dotted?.[1] !== undefined) {
    return dotted[1]
  }
  const hex = /^(?:::|::ffff:|64:ff9b::)([0-9a-f]{1,4}):([0-9a-f]{1,4})$/iu.exec(address)
  const hiText = hex?.[1]
  const loText = hex?.[2]
  if (hiText === undefined || loText === undefined) {
    return null
  }
  const hi = Number.parseInt(hiText, 16)
  const lo = Number.parseInt(loText, 16)
  return `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`
}

function translationForm(address: string): boolean {
  return isIP(address) === 6 && translation.check(address, "ipv6")
}

function netLiteral(hostname: string): boolean {
  return isIP(hostname) !== 0
}
