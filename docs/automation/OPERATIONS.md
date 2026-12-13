# Local automation operations

The runtime is a loopback process. It does not install systemd, does not post to blro.co.kr, and does not send mail. `publishingEnabled` and `externalSendingEnabled` stay false.

## Token

Create a private token file. Do not pass the token on the command line and do not commit it.

```sh
mkdir -m 0700 .automation-runtime
umask 077
printf '%s' "$(openssl rand -hex 32)" > .automation-runtime/operator.token
chmod 0600 .automation-runtime/operator.token
```

Alternatively set `BLRO_AUTOMATION_TOKEN` in the process environment. The value is not written to logs by these commands. The console keeps the same bearer value in memory only.

## Commands

From the repository root, on Node 22.23. The scripts pass `--experimental-transform-types` because the store uses a TypeScript parameter property that strip-only mode cannot load.

```sh
pnpm automation:serve
pnpm automation:run
pnpm automation:tick
```

`serve` binds `127.0.0.1:4390` and starts the interval only for that process. `run` and `tick` share the same pipeline functions and do not leave a timer behind. `run` exits 1 when the new run is `partial` or `failed`. `tick` exits 1 when a run it changed is `partial` or `failed`. A tick with nothing due exits 0. Consent changes do not wait behind collection. Override the directory with `BLRO_AUTOMATION_RUNTIME`. Override the port with `BLRO_AUTOMATION_PORT`. Override the serve interval with `BLRO_AUTOMATION_INTERVAL_MS` (1 through 86400000). A fixed clock for one command is `BLRO_AUTOMATION_NOW` as an ISO instant.

Runtime directories and the sqlite file are created at mode 0700 and 0600. The directory is gitignored. It is not an inquiry database.

## HTTP

Authenticated routes require `Authorization: Bearer` and `Host: 127.0.0.1:<port>`. Writes also require an exact trusted local `Origin`: port 3000, port 4397, or the bound API origin.

- `GET /api/automation/state`
- `POST /api/automation/actions`
- `GET /automation/preview/:articleId`
- `GET /api/automation/artifacts/:deliveryId`

Trusted console origins include `http://127.0.0.1:4397` and `http://localhost:4397`, plus port 3000 and the bound API origin. The dev console is `http://127.0.0.1:4397`. The API stays on 4390 unless `BLRO_AUTOMATION_PORT` is set.

Email action links are local API pages, not `blro.co.kr` paths:

- `GET /automation/confirm?token=` shows status, the local mailing terms, and one confirm button. It does not change consent.
- `POST /automation/confirm` accepts a URL-encoded form or JSON. The capability token is not the operator token.
- `GET /automation/unsubscribe?token=` is the withdrawal preview.
- `POST /automation/unsubscribe` accepts the form, JSON, or `List-Unsubscribe=One-Click` with the token in the query. An unsubscribe token cannot confirm. An expired confirmation token does not disable the unsubscribe token.

Do not log those query strings. The pages do not print the token. A suppressed delivery is not exported. DKIM is not claimed.

Create your own private operator token using the setup above, then run
`pnpm automation:serve`. In another terminal, `pnpm dev` opens the existing
Next dev server; its default console URL is
`http://localhost:3000/automation`. Point the console at `http://127.0.0.1:4390`
and supply the token privately. The test run also verified a dev console on
port 4397. QA services, their temporary key and browser profile were removed
after verification; those old QA addresses are not running installations.

Run `pnpm content:validate` before building the public site. The
[December owner decision](review-20261213/owner-decision.md) covers only
the reviewed versions. Do not renew dates merely to make the build pass.

## QA

1. Confirm the listener address is `127.0.0.1` and an unauthenticated `GET /api/automation/state` returns 401.
2. Run `pnpm automation:run` once. Inspect `.automation-runtime/preview` and `.automation-runtime/outbox`. A failed source stays visible on the snapshot; an empty outbox is not an external send.
3. Configure a schedule from the console or `schedule.configure`, then `pnpm automation:tick`. A due schedule records one run. A live lease does not start a second overlapping run.
4. Confirm a subscriber only through the public POST. Unconfirmed and withdrawn addresses get no newsletter file.
