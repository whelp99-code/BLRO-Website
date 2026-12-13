import { createRequire } from "node:module"
import { describe, expect, it } from "vitest"

const require = createRequire(import.meta.url)

function shippedParserPath(): string {
  const lighthousePackage = require.resolve("lighthouse/package.json")
  const puppeteerPackage = createRequire(lighthousePackage).resolve("puppeteer-core/package.json")
  const bidiPackage = createRequire(puppeteerPackage).resolve("chromium-bidi/package.json")
  return createRequire(bidiPackage).resolve("./out/Default/gen/src/protocol-parser/protocol-parser.js")
}

type NavigateParams = {
  context: string
  url: string
}

type ParserModule = {
  BrowsingContext: {
    parseNavigateParams: (params: { context: unknown; url: unknown }) => NavigateParams
  }
}

function isParser(value: unknown): value is ParserModule {
  if (typeof value !== "object" || value === null || !("BrowsingContext" in value)) {
    return false
  }
  const browsing = value.BrowsingContext
  if (typeof browsing !== "object" || browsing === null || !("parseNavigateParams" in browsing)) {
    return false
  }
  return typeof browsing.parseNavigateParams === "function"
}

function protocolFailure(error: unknown): { name: string; code: string; message: string } {
  if (typeof error !== "object" || error === null || !("constructor" in error)) {
    throw new Error("parser did not throw an exception object")
  }
  const name = error.constructor.name
  if (name !== "InvalidArgumentException") {
    throw new Error(`unexpected exception ${name}`)
  }
  if (!("error" in error) || !("message" in error)) {
    throw new Error("parser exception missing protocol fields")
  }
  if (typeof error.error !== "string" || typeof error.message !== "string") {
    throw new Error("protocol fields are not strings")
  }
  return { name, code: error.error, message: error.message }
}

describe("chromium-bidi zod 4 parser", () => {
  it("returns navigate params and reports invalid context and url", async () => {
    const loaded: unknown = await import(shippedParserPath())
    if (!isParser(loaded)) {
      throw new Error("shipped parser does not export parseNavigateParams")
    }

    const parsed = loaded.BrowsingContext.parseNavigateParams({
      context: "ctx-1",
      url: "https://example.test/",
    })
    expect(parsed.context).toBe("ctx-1")
    expect(parsed.url).toBe("https://example.test/")

    let caught: unknown
    try {
      loaded.BrowsingContext.parseNavigateParams({ url: 0, context: false })
    } catch (error) {
      caught = error
    }
    const failure = protocolFailure(caught)
    expect(failure.name).toBe("InvalidArgumentException")
    expect(failure.code).toBe("invalid argument")
    expect(failure.message).toContain('"context"')
    expect(failure.message).toContain('"url"')
  })
})
