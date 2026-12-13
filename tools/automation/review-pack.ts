import { closeSync, constants, lstatSync, mkdirSync, openSync, realpathSync, unlinkSync, writeSync } from "node:fs"
import { isAbsolute, relative, resolve } from "node:path"

import { AutomationError } from "./errors.ts"
import { buildReviewPack, renderReviewPack } from "./review-pack-core.ts"

function flag(argv: readonly string[], name: string): string | undefined {
  const index = argv.indexOf(name)
  if (index < 0) {
    return undefined
  }
  return argv[index + 1]
}

function insideRepo(repoRoot: string, outDir: string): boolean {
  const rel = relative(repoRoot, outDir)
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel))
}

function fail(code: string, message: string, status: number): never {
  process.stderr.write(`review-pack: ${code}: ${message}\n`)
  process.exit(status)
}

function symlinkAt(path: string): boolean {
  try {
    return lstatSync(path).isSymbolicLink()
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return false
    }
    throw error
  }
}

function writePrivate(dir: string, name: string, body: string): string {
  const target = resolve(dir, name)
  if (symlinkAt(target)) {
    fail("review-pack-output-symlink", target, 2)
  }
  try {
    const stat = lstatSync(target)
    if (!stat.isFile()) {
      fail("review-pack-output-unsafe", target, 2)
    }
    unlinkSync(target)
  } catch (error) {
    if (!(error instanceof Error) || !("code" in error) || error.code !== "ENOENT") {
      throw error
    }
  }
  const noFollow = "O_NOFOLLOW" in constants ? constants.O_NOFOLLOW : 0
  const fd = openSync(target, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | noFollow, 0o600)
  try {
    writeSync(fd, body)
  } finally {
    closeSync(fd)
  }
  return target
}

const argv = process.argv.slice(2)
const known = new Set(["--repo", "--out-dir", "--now"])
for (const arg of argv) {
  if (arg.startsWith("--") && !known.has(arg)) {
    fail("review-pack-usage", `unknown flag ${arg}`, 2)
  }
}
const repoRoot = resolve(flag(argv, "--repo") ?? process.cwd())
const outDir = flag(argv, "--out-dir")
const observedOn = flag(argv, "--now") ?? new Date().toISOString().slice(0, 10)
if (outDir === undefined || outDir.length === 0) {
  fail("review-pack-usage", "--out-dir is required and must be outside the repo", 2)
}
const resolvedOut = resolve(outDir)
if (symlinkAt(resolvedOut) || insideRepo(repoRoot, resolvedOut)) {
  fail(symlinkAt(resolvedOut) ? "review-pack-output-symlink" : "review-pack-output-inside-repo", resolvedOut, 2)
}
mkdirSync(resolvedOut, { recursive: true, mode: 0o700 })
const realOut = realpathSync(resolvedOut)
if (symlinkAt(resolvedOut) || insideRepo(repoRoot, realOut)) {
  fail("review-pack-output-symlink", realOut, 2)
}

let pack: ReturnType<typeof buildReviewPack>
try {
  pack = buildReviewPack(repoRoot, observedOn)
} catch (error) {
  if (error instanceof AutomationError) {
    fail(error.code, error.message, 1)
  }
  throw error
}

const jsonPath = writePrivate(realOut, "review-pack.json", `${JSON.stringify(pack, null, 2)}\n`)
const markdownPath = writePrivate(realOut, "review-pack.md", renderReviewPack(pack))
process.stdout.write(`review-pack: wrote ${jsonPath} ${markdownPath} due=${pack.records.length} public=${pack.counts.duePublic} external=${pack.counts.dueExternal}\n`)
