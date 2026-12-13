import { randomBytes } from "node:crypto"
import { DatabaseSync } from "node:sqlite"

import { AutomationError } from "./errors.ts"
import { missingSqliteFiles, tightenCreatedSqlite } from "./paths.ts"

const TABLE = `
CREATE TABLE IF NOT EXISTS runtime_lock (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  owner TEXT NOT NULL,
  pid INTEGER NOT NULL
)
`

export function acquireRuntimeLock(dbPath: string): () => void {
  const owner = randomBytes(16).toString("hex")
  const missing = missingSqliteFiles(dbPath)
  const db = new DatabaseSync(dbPath)
  tightenCreatedSqlite(missing)
  db.exec("PRAGMA busy_timeout = 5000")
  db.exec(TABLE)
  claim(db, owner, process.pid)
  return () => release(db, owner)
}

function claim(db: DatabaseSync, owner: string, pid: number): void {
  db.exec("BEGIN IMMEDIATE")
  try {
    const row = readOwner(db)
    if (row !== undefined && row.owner !== owner && pidAlive(row.pid)) {
      throw new AutomationError("held", "another runtime process holds the lease")
    }
    db.prepare(
      "INSERT INTO runtime_lock (id, owner, pid) VALUES (1, ?, ?) ON CONFLICT(id) DO UPDATE SET owner = excluded.owner, pid = excluded.pid",
    ).run(owner, pid)
    db.exec("COMMIT")
  } catch (error) {
    db.exec("ROLLBACK")
    db.close()
    throw error
  }
}

function release(db: DatabaseSync, owner: string): void {
  db.exec("BEGIN IMMEDIATE")
  try {
    db.prepare("DELETE FROM runtime_lock WHERE id = 1 AND owner = ?").run(owner)
    db.exec("COMMIT")
  } catch (error) {
    db.exec("ROLLBACK")
    throw error
  } finally {
    db.close()
  }
}

function readOwner(db: DatabaseSync): { readonly owner: string; readonly pid: number } | undefined {
  const row = db.prepare("SELECT owner, pid FROM runtime_lock WHERE id = 1").get()
  if (row === undefined) {
    return undefined
  }
  if (typeof row !== "object" || row === null || !("owner" in row) || !("pid" in row)) {
    throw new AutomationError("lock-corrupt", "runtime lock row was unreadable")
  }
  const owner = row["owner"]
  const pid = row["pid"]
  if (typeof owner !== "string" || owner.length === 0 || typeof pid !== "number") {
    throw new AutomationError("lock-corrupt", "runtime lock row was unreadable")
  }
  return { owner, pid }
}

function pidAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) {
    return false
  }
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return !(error instanceof Error && "code" in error && error.code === "ESRCH")
  }
}
