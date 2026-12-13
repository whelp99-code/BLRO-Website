import { chmodSync, existsSync, mkdirSync } from "node:fs"
import { join } from "node:path"

import { DIR_MODE, FILE_MODE } from "./outreach-facts.ts"

export type RuntimePaths = {
  readonly root: string
  readonly dbPath: string
  readonly previewDir: string
  readonly outboxDir: string
  readonly tokenPath: string
  readonly registryPath: string
}

export function runtimePaths(root: string, registryPath: string): RuntimePaths {
  return {
    root,
    dbPath: join(root, "state.sqlite"),
    previewDir: join(root, "preview"),
    outboxDir: join(root, "outbox"),
    tokenPath: join(root, "operator.token"),
    registryPath,
  }
}

export function prepareRuntimeDirs(paths: RuntimePaths): void {
  mkdirSync(paths.root, { recursive: true, mode: DIR_MODE })
  mkdirSync(paths.previewDir, { recursive: true, mode: DIR_MODE })
  mkdirSync(paths.outboxDir, { recursive: true, mode: DIR_MODE })
  chmodSync(paths.root, DIR_MODE)
  chmodSync(paths.previewDir, DIR_MODE)
  chmodSync(paths.outboxDir, DIR_MODE)
}

export function tightenFile(path: string): void {
  chmodSync(path, FILE_MODE)
}

const SQLITE_SUFFIXES = ["", "-wal", "-shm"] as const

export function missingSqliteFiles(path: string): readonly string[] {
  return SQLITE_SUFFIXES.map((suffix) => `${path}${suffix}`).filter((file) => !existsSync(file))
}

export function tightenCreatedSqlite(missing: readonly string[]): void {
  for (const file of missing) {
    if (existsSync(file)) {
      chmodSync(file, FILE_MODE)
    }
  }
}
