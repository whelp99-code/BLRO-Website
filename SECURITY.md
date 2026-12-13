# Security policy

## Dependency gates

`pnpm audit:high` is a blocking release gate for high and critical advisories across production and development dependencies. `pnpm audit:prod` applies the same threshold to the production graph. Active pnpm age and trust exceptions are registered in `security/supply-chain-exceptions.json` and checked one-to-one by `pnpm test:policy`.

## Accepted moderate production advisory

As of 2026-07-13, `pnpm audit --prod` reports one moderate advisory: [GHSA-qx2v-qp2m-jg93](https://github.com/advisories/GHSA-qx2v-qp2m-jg93), affecting `postcss@8.4.31` through pinned `next@16.2.10`.

- Exposure: Next.js uses this dependency during framework CSS processing; the BLRO site does not accept or stringify untrusted CSS at runtime.
- Decision: retain the official Next.js dependency graph instead of forcing an unverified transitive override.
- Owner: BLRO Website Maintainer.
- Review date: 2026-08-12, or immediately when Next.js publishes a compatible patched dependency graph.
- Removal condition: upgrade Next.js to a reviewed version whose production audit no longer contains the advisory.

This moderate advisory does not weaken the blocking high/critical release threshold.

## Retired braces advisory exception

On 2026-12-10, the official GitHub record for [GHSA-vfj7-8cjw-p6xm](https://github.com/advisories/GHSA-vfj7-8cjw-p6xm) showed withdrawal on 2026-10-23. The complete current `pnpm audit --json` report no longer contains this advisory. Its `auditIgnoreGhsa` entry has been removed, as required by the stale-exception check in `scripts/audit-high.mjs`.

`braces@3.0.3` remains installed; npm still has no `3.0.4` release. No dependency version, review date, trust policy, or high/critical threshold was changed. The fresh audit still exits 1 with 11 high and 3 critical findings, so this cleanup is not release acceptance.

The earlier exception state and audit findings are documented in [the December 10 dependency review](docs/automation/qa/dependency-review-2026-12-10.md). All registered supply-chain exceptions have subsequently been retired through the technical evidence below.

## Retired semver trust exception

On 2026-12-10, a fresh frozen installation of the generated dependency graph passed all 1,219 supply-chain checks with `trustPolicy: no-downgrade`, `minimumReleaseAge: 1440`, and no semver exclusion. The graph selects `semver@6.3.2`, whose published provenance and declared parent ranges were checked. The semver exception was removed without renewing a review date.

The whole generated lockfile also refreshes three transitive development-tool patches: `legacy-javascript@0.0.4`, `react-doctor@0.9.23` and `oxlint-plugin-react-doctor@0.9.23`. Direct dependency declarations and semver 7 remain unchanged. Source assessment and candidate-generation evidence are in [the supported dependency path](docs/automation/qa/upstream-trust-path-2026-12-10.md). Installation acceptance does not establish passing content approvals, policy, tests or public build.

## Retired TypeScript resolver trust exception

The scoped resolver override selects `eslint-import-resolver-typescript@4.4.6`. This deliberately exceeds Next's declared resolver 3 range and is covered by a real integration test using the shipped ESLint configuration. Valid project aliases resolve, missing modules are rejected, and a broken fixture alias makes the positive case fail. Restoring the copied tsconfig byte for byte makes both cases pass again.

Fresh and canonical frozen installations passed all 1,215 supply-chain checks with no trust exclusions. The exception register is empty. `trustPolicy: no-downgrade`, `minimumReleaseAge: 1440`, the allowed-build list and lint rules remain intact; no review date was renewed. The generated graph updates only the resolver dependency family and peer contexts while preserving direct dependency versions.

Exact graph scope, mutation proof, installation logs, helper limitations and acceptance results are recorded in [the resolver remediation evidence](docs/automation/qa/resolver-remediation-2026-12-10.md). Removing trust exceptions does not establish passing public-content approval or a clean high/critical audit.

## Scoped zod override for lighthouse BiDi

On 2026-12-13, the only remaining high advisory was [GHSA-mrhx-c7xc-m3w5](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5) on `zod@3.25.76` through `lighthouse@13.4.0 > puppeteer-core@25.8.0 > chromium-bidi@17.0.2`. npm has no zod 3 release after 3.25.76. The first patched release is `zod@4.6.6`.

`lighthouse@13.6.0` and `13.8.0` officially pull `chromium-bidi@157.0.8090-0`, which depends on `zod@^4.6.5`. That BiDi release and every later chromium-bidi release checked (157 through 161) have no trusted-publisher attestations, while `chromium-bidi@17.0.2` does. `pnpm install` rejects them with `ERR_PNPM_TRUST_DOWNGRADE`. The trust policy was not lowered, and no audit exception was added.

A later check of `@lhci/cli@0.17.0` plus `lighthouse@13.8.0`, including a narrow override to `chromium-bidi@160.0.8195-40`, failed the same way: none of the 306 releases from 157 through 161 have trusted-publisher attestations. The lock keeps `chromium-bidi@17.0.2` and selects `zod@4.6.7` only on the `chromium-bidi>zod` edge. `zod@4.6.7` is already the direct dependency and still provides the default and named `z` export that BiDi 17 imports. A load of the installed BiDi protocol parser parsed an empty result and a `session.status` command. Zod 4 names parse failures `issues`, while chromium-bidi 17.0.2 reads `errors`. That mismatch turned an invalid navigate payload into `TypeError` instead of `InvalidArgumentException`. `patchedDependencies` applies `patches/chromium-bidi@17.0.2.patch`, which changes that one property read. The package version and trust evidence stay `chromium-bidi@17.0.2`. This is not a lighthouse or puppeteer major bump, and it does not by itself accept a release.
