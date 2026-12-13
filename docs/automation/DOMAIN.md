# Automation domain contract

Date: 2026-12-09. Owner: domain lane. Binding HTTP field names are in IMPLEMENTATION.md. This file is the stable schema and store surface for outreach, runtime, and HTTP lanes. Do not rewrite the store.

Flags on every snapshot are literals: `mode: "local"`, `publishingEnabled: false`, `externalSendingEnabled: false`. Local preview status `review` is not public publication.

## Snapshot

`automationSnapshotSchema` in `lib/automation/contracts.ts`.

```ts
{
  mode: "local"
  publishingEnabled: false
  externalSendingEnabled: false
  sources: Source[]
  items: SourceItem[]
  articles: Article[]
  improvements: Improvement[]
  campaigns: Campaign[]
  subscribers: SubscriberSummary[]
  outbox: DeliverySummary[]
  schedules: Schedule[]
  runs: Run[]
  reviewDue: ReviewDue[]
}
```

Empty array means no rows. It is not a hidden failure. A source that has not been collected has `collectionStatus: "unknown"`. A collect that saved no article has `"empty"`. A collect whose index request failed has `"failed"` and `lastError`. A failed item keeps `status: "failed"`, `failure`, and null `observedAt` when no date was observed. Corrupt rows throw `AutomationError` code `store-corrupt`. An unreadable approval registry throws `review-registry-unreadable` instead of returning an empty review list.

## DTO examples

Source:

```json
{
  "id": "fortinet-blog",
  "name": "Fortinet blog",
  "kind": "article-index",
  "url": "https://www.fortinet.com/blog",
  "audiences": ["security", "engineer"],
  "enabled": true,
  "collectionStatus": "unknown",
  "lastCollectedAt": null,
  "lastError": null
}
```

Source item:

```json
{
  "id": "item-0123456789abcdef0123",
  "sourceId": "fortinet-blog",
  "url": "https://www.fortinet.com/blog/example",
  "kind": "article",
  "title": null,
  "observedAt": null,
  "fetchedAt": "2026-12-09T03:00:00.000Z",
  "contentHash": null,
  "revision": 0,
  "status": "failed",
  "failure": { "code": "redirect", "message": "redirects are not followed" },
  "truncated": false,
  "revisions": []
}
```

`observedAt` is set only from `article:published_time`, JSON-LD `datePublished`, `<time datetime>`, or a sitemap `lastmod`. The local preview is an `.mdx` file outside the content corpus. Its front matter is the existing `contentMetaSchema`: `contentId` and `slug` match the filename, `locale` is `ko`, `status` is `review`, `updatedAt` is a calendar date, `audience` is `customer` and `partner`, `tags` is `official-notice`, and `evidenceRefs` is the source URL. `claimIds` and `approvalRefs` are empty. `approvedBy` is absent. The body has no import, export, raw HTML, or MDX expression. It is not a public content file.

A draft title is the observed source title, bounded to 100 characters. The summary keeps the observed description and a labeled Korean note that scope is unverified. It is not a repeated vendor and topic template. Numeric character references in retained text are decoded.

A complete draft has limits, a checklist, and attribution, so it gets no improvement. The only improvement kind is `stale-source`. Its id is `imp-{item}-r{sourceRevision}`, so an applied revision 2 does not block revision 3. Applying the same id again does not create another article revision. The repair records the newer fetch in attribution. A manual title or summary is left as written and is not treated as checked against that newer source. A title or summary that is not manual is rewritten from the newer source.

Fetch time is never copied into `observedAt`. Item `contentHash` is a sha256 of bounded article evidence: title, description, observed date, and main text after scripts, styles, and navigation are removed. It is not a hash of the raw retrieval body. A hidden nonce does not create a revision. A change to that evidence does.

Article (local only, `draft` or `review`):

```json
{
  "id": "draft-0123456789abcdef0123",
  "sourceItemId": "item-0123456789abcdef0123",
  "title": "Fortinet FortiSwitch 공지, 적용 범위는 미확인",
  "summary": "Fortinet 공식 글은 FortiSwitch 스위칭에 관한 것이다. 스위치 교체를 보는 엔지니어는 지원 모델과 기존 장비 범위를 원문에서 대조해야 한다. 페이지에 적힌 날짜는 2026-11-30이다. BLRO 적용과 지원 버전은 확인되지 않았다.",
  "checklist": ["교체 대상 모델과 포트 구성이 공지에 있는지 확인한다.", "BLRO 적용 대상과 지원 버전이 공지에 적혀 있는지 확인한다."],
  "limits": ["BLRO 환경 적용 여부와 지원 버전은 확인되지 않았다.", "제품 성능이나 도입 효과는 이 초안에서 단정하지 않는다."],
  "excerpt": "Port density matters",
  "attribution": {
    "sourceUrl": "https://www.fortinet.com/blog/example",
    "sourceTitle": "Example",
    "fetchedAt": "2026-12-09T03:00:00.000Z",
    "observedAt": "2026-11-30",
    "contentHash": "<sha256>",
    "sourceRevision": 1
  },
  "status": "review",
  "revision": 2,
  "manualFields": [],
  "previewPath": "/tmp/preview/draft-0123456789abcdef0123.md",
  "updatedAt": "2026-12-09T03:00:00.000Z"
}
```

Review due is read-only. `writable` is always false. This lane never writes `content/_registry`.

```json
{
  "approvalId": "approval-insight-hci-checklist",
  "contentId": "insight-hci-readiness-checklist",
  "reviewAt": "2026-11-01",
  "expiresAt": "2027-07-12",
  "observedOn": "2026-12-09",
  "reason": "review-date-passed",
  "writable": false
}
```

Downstream rows the store will accept, and this lane does not create:

```json
{ "id": "camp-local-1", "name": "local", "channel": "promotion", "status": "draft", "updatedAt": "2026-12-09T03:00:00.000Z" }
{ "id": "sub-local-01", "status": "pending", "contactHash": "<sha256>", "updatedAt": "2026-12-09T03:00:00.000Z" }
{ "id": "del-local-01", "campaignId": "camp-local-1", "kind": "promotion", "status": "materialized", "artifactPath": "outbox/del-local-01.md", "externalSent": false, "createdAt": "2026-12-09T03:00:00.000Z" }
```

`externalSent: true` fails schema parse. Subscriber summaries store a contact hash, not an address.

## Actions

Parse every POST body with `automationActionSchema`. The discriminator is `type`. Ids match `^[a-z0-9][a-z0-9-]{1,78}[a-z0-9]$`. This lane executes only `domainActionSchema`. The other actions parse here; outreach and runtime persist them with `tx.put` and `claimDueSchedule`.

```json
{ "type": "source.add", "source": { "id": "fortinet-blog", "name": "Fortinet blog", "kind": "article-index", "url": "https://www.fortinet.com/blog", "audiences": ["security"], "enabled": true } }
{ "type": "source.collect", "sourceId": "fortinet-blog" }
{ "type": "source.collect" }
{ "type": "article.generate", "sourceItemId": "item-0123456789abcdef0123" }
{ "type": "article.edit", "edit": { "articleId": "draft-0123456789abcdef0123", "title": "운영자가 고친 제목입니다" } }
{ "type": "article.publishLocal", "articleId": "draft-0123456789abcdef0123" }
{ "type": "improvement.apply", "improvementId": "imp-0123456789abcdef0123-stale-source" }
{ "type": "pipeline.run" }
{ "type": "campaign.create", "name": "local promotion", "channel": "promotion" }
{ "type": "campaign.materialize", "campaignId": "camp-local-1" }
{ "type": "subscription.request", "email": "owner@example.com", "consent": { "advertising": false, "privacy": true, "night": false } }
{ "type": "subscription.confirm", "token": "0123456789abcdef" }
{ "type": "subscription.unsubscribe", "token": "0123456789abcdef" }
{ "type": "schedule.configure", "id": "sched-local-1", "intervalMs": 3600000, "enabled": true, "nextDueAt": "2026-12-09T04:00:00.000Z" }
{ "type": "tick.due" }
```

`article.edit.edit` may also set `summary`, `checklist`, or `limits`. `channel` is `promotion` or `newsletter`. `intervalMs` is 1 through 86400000. Tokens are 16 to 200 characters and stay out of the snapshot.

Private collection `consents` is in the same SQLite transaction as the public rows and is not a snapshot field. `ConsentRecord` is exported from `lib/automation/outreach-contracts.ts`. `id` is the subscriber id. Fields: `contactHash`, `email`, `status` (`pending|confirmed|withdrawn`), `purpose.advertising`, `purpose.privacy`, `purpose.night`, `policyVersion` (`LOCAL_MAILING_POLICY_VERSION` = `local-mailing-2026-12-09`, text `LOCAL_MAILING_POLICY_TEXT`), `consentedAt`, `confirmedAt`, `withdrawnAt`, `updatedAt`, `confirmationToken`, `confirmationTokenHash`, `confirmationExpiresAt`, `unsubscribeToken`, `unsubscribeTokenHash`. Confirmation token fields may be null after confirm. The unsubscribe token and hash stay on the row across confirmation renewal. Email and raw tokens never appear in `AutomationSnapshot`.

`DeliverySummary.subscriberId` is nullable. `status` is `materialized` or `suppressed`. Withdrawal updates the consent row and sets queued newsletter or confirmation rows to `suppressed` in one `transact`. Do not delete the artifact.

Campaign rows include `sourceArticleId`, `sourceRevision`, and `materializeAt` (all nullable). Delivery rows include those article fields plus `idempotencyKey`. Reuse the same delivery id and key for the same article revision; a genuine new revision gets a new key. `kind` `promotion` and `newsletter` require `campaignId`. `confirmation` and `artifact` may use null.

Schedule rows include `lease: null` or `{ leaseId, owner, claimedAt, expiresAt, missedIntervals }`. `claimDueSchedule(tx, claim)` inside `store.transact` is the only claim path. It refuses a live lease (`held`), records catch-up `missedIntervals` without a second overlapping run, and leaves `nextDueAt` unchanged until `finishScheduledRun` advances it. An expired lease can be claimed again. The clock is the `now` argument. A claim inserts a `running` run with `finishedAt: null`, `scheduleId`, and `leaseId`. `completed` and `failed` require `finishedAt`. `partial` may still be open (`finishedAt: null`) or closed.

`source.collect` with an unknown `sourceId` throws `source-missing`. It does not report success for an empty selection.

`subscription.request` carries `email` plus explicit `consent.advertising`, `consent.privacy`, and `consent.night`. The snapshot subscriber row stays a contact hash. Tokens and the address stay outside the snapshot.

`DeliverySummary.kind` is `promotion`, `newsletter`, `confirmation`, or `artifact`. `campaignId` is required for promotion and newsletter and null for a confirmation or artifact that has no campaign. `externalSent` remains `false`.

Article title, summary, checklist, and excerpt are built from the observed title, description, and a short paragraph excerpt. Korean text frames those observations and says the source was not translated. It does not invent a translation. Registered `sitemap` and `article-index` pages stay indexes even if the HTML has a footer `time`. Only article-shaped same-host URLs are fetched as articles.

`article.publishLocal` writes the preview and sets status `review` without incrementing `revision`. A second publish of the same content revision does not write a new revision or change `updatedAt`.

Runtime modules under `tools/automation` import relative `.ts` paths so Node 22 can load them. `tsconfig.json` sets `allowImportingTsExtensions`. Next may still import `lib/automation/contracts` through the existing alias.

`nodeTransport()` keeps the first 48000 bytes, sets `truncated`, and stops the stream once. It does not fail the page as `body-limit`. DNS lookup uses an abort timeout. Addresses must be global: mapped IPv4, `::`, multicast, and malformed values are rejected.

## Store methods

```ts
openAutomationStore({ path, now }): AutomationStore

store.close()
store.snapshot(reviewDue): AutomationSnapshot
store.transact(action, (tx) => value)

tx.list(collection)
tx.get(collection, id)
tx.put(collection, row)
tx.remove(collection, id)
```

Collections: `sources`, `items`, `articles`, `improvements`, `campaigns`, `subscribers`, `outbox`, `schedules`, `runs`.

`transact` uses `BEGIN IMMEDIATE` and commits only after the synchronous work returns. Do not await network inside `transact`. Collection fetches happen before the write transaction. Busy wait is `PRAGMA busy_timeout = 5000` (Node 22; the v24 `timeout` constructor option is not used). WAL is on. Rows are Zod-parsed on write and read.

`seedOfficialSources(store)` inserts the verified Fortinet, FortiGuard, Cisco, KAYTUS, and NETAND URLs from the 2026-12-09 research. Sangfor, GIGABYTE, and Juniper are not seeded.

Fetch rules: HTTPS only, port 443 or default, no credentials, host must be one of the seeded hostnames, no IP literals, every DNS answer must be a public address, the request is pinned to the first resolved address, redirects are recorded as failures and not followed, no `Authorization` header, body cap 48000 bytes, timeout 15000 ms. Pass a `SourceTransport` in tests. `nodeTransport()` is the production lookup and `https.request` path.

Manual edits are listed on `article.manualFields`. A later source revision may refresh attribution only when `attribution` is not manual. Title, summary, checklist, and limits are left as edited. Improvement status becomes `blocked` instead of a silent overwrite when the manual field or article revision does not match.

Preview files are markdown under the caller-supplied preview directory, not under `content/` or `out`.
