import { DatabaseSync } from "node:sqlite"

import {
  AUTOMATION_MODE,
  EXTERNAL_SENDING_ENABLED,
  PUBLISHING_ENABLED,
  type AutomationSnapshot,
  type ReviewDue,
} from "../../lib/automation/contracts.ts"
import { BUSY_TIMEOUT_MS } from "./defaults.ts"
import { missingSqliteFiles, tightenCreatedSqlite } from "./paths.ts"
import { SqliteTx, type StoreTx } from "./store-tx.ts"

export type { StoreTx } from "./store-tx.ts"

export type AutomationStore = {
  readonly path: string
  close(): void
  snapshot(reviewDue: readonly ReviewDue[]): AutomationSnapshot
  transact<T>(action: string, work: (tx: StoreTx) => T): T
}

type StoreOptions = {
  readonly path: string
  readonly now: () => Date
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS records (
  collection TEXT NOT NULL,
  id TEXT NOT NULL,
  payload TEXT NOT NULL,
  PRIMARY KEY (collection, id)
);
CREATE TABLE IF NOT EXISTS audit (
  id INTEGER PRIMARY KEY,
  at TEXT NOT NULL,
  action TEXT NOT NULL
);
`

export function openAutomationStore(options: StoreOptions): AutomationStore {
  const missing = missingSqliteFiles(options.path)
  const db = new DatabaseSync(options.path)
  db.exec("PRAGMA foreign_keys = ON")
  db.exec(`PRAGMA busy_timeout = ${BUSY_TIMEOUT_MS}`)
  db.exec("PRAGMA journal_mode = WAL")
  tightenCreatedSqlite(missing)
  db.exec(SCHEMA)
  const tx = new SqliteTx({
    list: db.prepare("SELECT payload FROM records WHERE collection = ? ORDER BY id"),
    get: db.prepare("SELECT payload FROM records WHERE collection = ? AND id = ?"),
    put: db.prepare(
      "INSERT INTO records (collection, id, payload) VALUES (?, ?, ?) ON CONFLICT(collection, id) DO UPDATE SET payload = excluded.payload",
    ),
    remove: db.prepare("DELETE FROM records WHERE collection = ? AND id = ?"),
  })
  const auditStmt = db.prepare("INSERT INTO audit (at, action) VALUES (?, ?)")
  let depth = 0

  return {
    path: options.path,
    close() {
      db.close()
    },
    snapshot(reviewDue) {
      return {
        mode: AUTOMATION_MODE,
        publishingEnabled: PUBLISHING_ENABLED,
        externalSendingEnabled: EXTERNAL_SENDING_ENABLED,
        sources: tx.list("sources"),
        items: tx.list("items"),
        articles: tx.list("articles"),
        improvements: tx.list("improvements"),
        campaigns: tx.list("campaigns"),
        subscribers: tx.list("subscribers"),
        outbox: tx.list("outbox"),
        schedules: tx.list("schedules"),
        runs: tx.list("runs"),
        reviewDue: [...reviewDue],
      }
    },
    transact(action, work) {
      const nested = depth > 0
      if (!nested) {
        db.exec("BEGIN IMMEDIATE")
      }
      depth += 1
      try {
        const value = work(tx)
        if (!nested) {
          auditStmt.run(options.now().toISOString(), action.slice(0, 80))
          db.exec("COMMIT")
        }
        return value
      } catch (error) {
        if (!nested) {
          db.exec("ROLLBACK")
        }
        throw error
      } finally {
        depth -= 1
      }
    },
  }
}
