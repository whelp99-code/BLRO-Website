import { createHash } from "node:crypto"

import {
  sourceInputSchema,
  sourceItemSchema,
  sourceSchema,
  type Source,
  type SourceInput,
  type SourceItem,
} from "../../lib/automation/contracts.ts"
import { CHILD_FETCH_CAP, FETCH_TIMEOUT_MS } from "./defaults.ts"
import { AutomationError, errorBody } from "./errors.ts"
import { articleUrl, parseDocument, sitemapDates } from "./parse.ts"
import type { AutomationStore, StoreTx } from "./store.ts"
import {
  REQUEST_HEADERS,
  publicAddress,
  safeUrl,
  type SourceResponse,
  type SourceTransport,
} from "./transport.ts"

export type { SourceRequest, SourceResponse, SourceTransport } from "./transport.ts"
export { nodeTransport, publicAddress, safeUrl } from "./transport.ts"

export type CollectResult = {
  readonly sourceId: string
  readonly status: Source["collectionStatus"]
  readonly itemCount: number
}

export function addSource(tx: StoreTx, input: SourceInput): Source {
  const parsed = sourceInputSchema.parse(input)
  if (!safeUrl(parsed.url)) {
    throw new AutomationError("unsafe-url", "source URL is not an allowlisted HTTPS URL")
  }
  const source = sourceSchema.parse({
    ...parsed,
    collectionStatus: "unknown",
    lastCollectedAt: null,
    lastError: null,
  })
  tx.put("sources", source)
  return source
}

export async function collectSource(
  store: AutomationStore,
  sourceId: string,
  transport: SourceTransport,
  now: Date,
): Promise<CollectResult> {
  const source = store.transact("source.read", (tx) => tx.get("sources", sourceId))
  if (source === undefined) {
    throw new AutomationError("source-missing", "source was not registered")
  }
  const index = await readPage(source.url, transport)
  const children: FetchedPage[] = []
  if (index.ok && source.kind !== "article") {
    const text = new TextDecoder().decode(index.page.body)
    const parsed = parseDocument(source.url, text, index.page.headers["content-type"] ?? "")
    const links = parsed.links.filter((link) => sameHost(link, source.url) && articleUrl(link)).slice(0, CHILD_FETCH_CAP)
    for (const link of links) {
      children.push(await readPage(link, transport))
    }
  }
  return store.transact("source.collect", (tx) => persistCollection(tx, source, index, children, now))
}

type FetchedPage =
  | { readonly ok: true; readonly url: string; readonly page: SourceResponse }
  | { readonly ok: false; readonly url: string; readonly error: AutomationError }

async function readPage(url: string, transport: SourceTransport): Promise<FetchedPage> {
  try {
    return { ok: true, url, page: await fetchChecked(url, transport) }
  } catch (error) {
    const failure = error instanceof AutomationError ? error : new AutomationError("fetch-failed", "source request failed")
    return { ok: false, url, error: failure }
  }
}

async function fetchChecked(url: string, transport: SourceTransport): Promise<SourceResponse> {
  if (!safeUrl(url)) {
    throw new AutomationError("unsafe-url", "refusing non-allowlisted or credentialed URL")
  }
  const addresses = await transport.lookup(new URL(url).hostname)
  if (addresses.length === 0 || addresses.some((address) => !publicAddress(address))) {
    throw new AutomationError("private-address", "DNS did not pin a public address")
  }
  const pinned = addresses[0]
  if (pinned === undefined) {
    throw new AutomationError("private-address", "DNS did not pin a public address")
  }
  const signal = AbortSignal.timeout(FETCH_TIMEOUT_MS)
  let response: SourceResponse
  try {
    response = await transport.request({ url, pinnedAddress: pinned, headers: REQUEST_HEADERS, signal })
  } catch (error) {
    if (error instanceof AutomationError) {
      throw error
    }
    throw new AutomationError("fetch-failed", "source request failed")
  }
  if (response.status >= 300 && response.status < 400) {
    throw new AutomationError("redirect", "redirects are not followed")
  }
  if (response.status < 200 || response.status >= 300) {
    throw new AutomationError("http-status", `source returned ${response.status}`)
  }
  return response
}

function persistCollection(
  tx: StoreTx,
  source: Source,
  index: FetchedPage,
  children: readonly FetchedPage[],
  now: Date,
): CollectResult {
  if (!index.ok) {
    recordFailure(tx, source, index.url, index.error, now)
    tx.put("sources", sourceSchema.parse({
      ...source,
      collectionStatus: "failed",
      lastCollectedAt: now.toISOString(),
      lastError: errorBody(index.error),
    }))
    return { sourceId: source.id, status: "failed", itemCount: 1 }
  }
  const text = new TextDecoder().decode(index.page.body)
  const parsed = parseDocument(source.url, text, index.page.headers["content-type"] ?? "")
  const dates = sitemapDates(text)
  const indexKind = source.kind === "article" ? "article" : "index"
  rememberItem(tx, source, source.url, indexKind, parsed, parsed.observedAt, now, index.page.truncated)
  for (const child of children) {
    if (!child.ok) {
      recordFailure(tx, source, child.url, child.error, now)
      continue
    }
    const childText = new TextDecoder().decode(child.page.body)
    const childParsed = parseDocument(child.url, childText, child.page.headers["content-type"] ?? "")
    rememberItem(tx, source, child.url, "article", childParsed, childParsed.observedAt ?? dates.get(child.url) ?? null, now, child.page.truncated)
  }
  const items = tx.list("items").filter((item) => item.sourceId === source.id)
  const status = items.some((item) => item.kind === "article" && item.status !== "failed") ? "collected" : "empty"
  tx.put("sources", sourceSchema.parse({
    ...source,
    collectionStatus: status,
    lastCollectedAt: now.toISOString(),
    lastError: null,
  }))
  return { sourceId: source.id, status, itemCount: items.length }
}

function rememberItem(
  tx: StoreTx,
  source: Source,
  url: string,
  kind: SourceItem["kind"],
  parsed: ReturnType<typeof parseDocument>,
  observedAt: string | null,
  now: Date,
  truncated: boolean,
): void {
  const id = itemId(url)
  const existing = tx.get("items", id)
  if (existing !== undefined && existing.contentHash === parsed.contentHash && existing.status !== "failed") {
    tx.put("items", sourceItemSchema.parse({ ...existing, status: "unchanged", failure: null, fetchedAt: now.toISOString() }))
    return
  }
  const revision = (existing?.revision ?? 0) + 1
  tx.put("items", sourceItemSchema.parse({
    id,
    sourceId: source.id,
    url,
    kind,
    title: parsed.title,
    observedAt,
    fetchedAt: now.toISOString(),
    contentHash: parsed.contentHash,
    revision,
    status: "collected",
    failure: null,
    truncated,
    description: parsed.description,
    excerpt: parsed.excerpt,
    revisions: [...(existing?.revisions ?? []), { revision, contentHash: parsed.contentHash, fetchedAt: now.toISOString(), observedAt }],
  }))
}

function recordFailure(tx: StoreTx, source: Source, url: string, error: AutomationError, now: Date): void {
  const id = itemId(url)
  const existing = tx.get("items", id)
  tx.put("items", sourceItemSchema.parse({
    id,
    sourceId: source.id,
    url,
    kind: existing?.kind ?? "article",
    title: existing?.title ?? null,
    observedAt: existing?.observedAt ?? null,
    fetchedAt: now.toISOString(),
    contentHash: existing?.contentHash ?? null,
    revision: existing?.revision ?? 0,
    status: "failed",
    failure: errorBody(error),
    truncated: existing?.truncated ?? false,
    description: existing?.description ?? null,
    excerpt: existing?.excerpt ?? null,
    revisions: existing?.revisions ?? [],
  }))
}

function sameHost(value: string, pageUrl: string): boolean {
  return safeUrl(value) && new URL(value).hostname === new URL(pageUrl).hostname
}

function itemId(url: string): string {
  return `item-${createHash("sha256").update(url).digest("hex").slice(0, 20)}`
}
