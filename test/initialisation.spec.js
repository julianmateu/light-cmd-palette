import { test, expect } from '@playwright/test'

test('The palette works when initialised after the page has loaded', async ({ page }) => {
  await page.goto('/late-init.html')
  await page.waitForFunction(() => window.paletteInitialised === true)
  expect(await page.evaluate(() => document.readyState)).toBe('complete')

  await page.keyboard.press('Control+Shift+H')

  await expect(page.locator('#command-palette')).toBeVisible()
  await expect(page.locator('#command-list li')).toHaveText(['Print', 'Alert'])
})
