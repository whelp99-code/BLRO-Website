// @vitest-environment node
import { ESLint } from "eslint"
import { describe, expect, it } from "vitest"

const cases = [
  {
    scenario: "resolves project aliases through the shipped ESLint configuration",
    moduleName: "@/lib/content",
    expectedRuleIds: [],
  },
  {
    scenario: "rejects missing modules through the shipped ESLint configuration",
    moduleName: "@/lib/__missing_resolver_contract__",
    expectedRuleIds: ["import/no-unresolved"],
  },
] as const

describe("TypeScript import resolution", () => {
  it.each(cases)("$scenario", async ({ moduleName, expectedRuleIds }) => {
    // Given
    const eslint = new ESLint({
      cwd: process.cwd(),
      overrideConfig: { rules: { "import/no-unresolved": "error" } },
    })
    const source = `import { createContentIndex } from ${JSON.stringify(moduleName)}\nvoid createContentIndex\n`

    // When
    const results = await eslint.lintText(source, { filePath: "app/resolver-contract.ts" })

    // Then
    expect(results.map((result) => result.messages.map((message) => message.ruleId)))
      .toEqual([expectedRuleIds])
  })
})
