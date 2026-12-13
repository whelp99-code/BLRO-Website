import { expect, test } from "@playwright/test"

test("keeps long technical references inside the mobile reading column", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 })
  await page.goto("/insights/bedrock-web-search-external-access")
  const body = page.locator(".insight-detail__body")
  await expect(body).toBeVisible()
  await page.evaluate(() => document.fonts.ready)

  // The page clips overflow, so the viewport alone cannot detect lost text.
  const bounds = await body.evaluate((column) => ({
    content: column.scrollWidth,
    available: column.clientWidth,
  }))
  expect(bounds.content).toBeLessThanOrEqual(bounds.available)
})
