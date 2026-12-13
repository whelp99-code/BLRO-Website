# BLRO automation implementation contract

Date: 2026-12-09. Issue: https://github.com/whelp99-code/BLRO-Website/issues/45.
Target: this checkout, baseline 9afaea5. The public site matches app/page.tsx.
Research: ../blro-website-workspace/docs/automation-2026-12 (site-audit,
sources, automation-research, target-resolution and baseline-failures reports).

## Outcome and boundaries

An authenticated local operations console runs collection, editorial updates,
local article publication, promotion packages, consent-based mailing outbox,
scheduled pipelines and history. Local publication is a real readable artifact,
not approval for blro.co.kr. Existing public approval registries remain unchanged.
Existing Next static export, audiences, content and lead gateway are preserved.

The collector uses verified official sources, saves bounded provenance and
records failures. Repeated input produces no duplicate article or delivery.
Generated Korean editorial content distinguishes observed source facts from
BLRO recommendations. Untrusted source text is never executable MDX or HTML.
Automatic improvements repair local draft metadata/source attribution and
surface stale public approvals for owner review; they do not rewrite public
claims or approve their own work.

Default delivery writes promotion and email artifacts to a local outbox.
It must not be a no-op and must not report those artifacts as external sends.
Any external provider path requires explicit configuration and approval;
no provider credentials, production posting or external email is used in QA.
No commit, push, PR, merge, deploy, DNS or permission changes.

## Architecture

- `lib/automation/contracts.ts`: shared Zod boundary schemas and DTOs.
- `tools/automation/`: Node 22-compatible local service, durable SQLite state,
  collection, editorial, improvements, outreach, scheduler and CLI.
- `app/automation/page.tsx`, `components/automation/`: existing Next shell and
  tokens; noindex; client operations console. No Next server-only API routes.
- The local API binds only 127.0.0.1 on a new port, never existing 4180.
  Authentication is required; exact Origin/Host checking protects writes.
  Credentials are not put in URLs, logs, public build assets or localStorage.
- Drafts, local previews and delivery artifacts live under ignored runtime data,
  not inside the public approval registry or generated public export.
- A real local runtime entry point can run without a successful public export.
  Existing full build is currently blocked by overdue owner reviews. Do not
  forge renewal, change the clock, skip tests or relax that gate to make it pass.

## Shared HTTP contract

API base is a configurable local origin (default http://127.0.0.1:4390).
Authorization is Bearer authentication. Secrets stay only in memory in the UI.
All error responses contain `{ error: { code, message } }`.

- `GET /api/automation/state`: returns the snapshot below.
- `POST /api/automation/actions`: parses a discriminated action, performs it,
  then returns the fresh snapshot. Writes are serialized and audited.
- `GET /automation/preview/:articleId`: authenticated local article HTML.
- `GET /api/automation/artifacts/:deliveryId`: authenticated local export.
- Public subscription confirmation/unsubscribe endpoints use opaque expiring
  tokens, not administrator credentials. GET previews confirmation/withdrawal;
  POST makes the state change. Consent confirmation is never admin-forged.

Snapshot fields:

```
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
```

The domain worker defines exact item schemas in the shared contracts file and
documents them in `docs/automation/DOMAIN.md` before dependent lanes start.
Lists distinguish unknown/failed/empty from loaded state.

Actions cover source registration and collection; draft generation and editing;
local publish; improvement application; campaign creation and materialization;
subscription request, confirmation and unsubscribe; schedule configuration;
one due-work tick and one complete local pipeline. Every scheduled tick uses the
same domain operations as manual execution, an injected clock and durable leases.
The complete local pipeline automatically collects, drafts new source revisions,
applies safe draft improvements, publishes local previews, prepares promotion
packages and materializes newsletters only for confirmed opted-in subscribers.
Overdue public approvals are read-only review tasks, never renewal writes.

## Acceptance

1. Current changed files pass lint and typecheck; focused behavior tests pass.
2. A fresh real official-source collection retains timestamps and provenance;
   replay is duplicate-free and source failures remain visible.
3. Real HTTP/browser actions produce an article preview and local promotion and
   email artifacts; a later schedule tick records an actual run.
4. Unauthenticated and cross-origin actions, private/redirected fetch targets,
   malformed input, duplicate execution and withdrawn/unconfirmed recipients
   are rejected with no unauthorized write or delivery.
5. Screens show loading/failure/retry, saved state after reload, keyboard focus
   and readable Korean at mobile/tablet/desktop widths with no overflow.
6. Run the full existing checks and public build once on the final candidate;
   report existing owner-review failures separately, never as a clean release.
7. Existing public approval files and live services remain unchanged. Preserve
   all research failures and explicitly separate local operation from deployment.
