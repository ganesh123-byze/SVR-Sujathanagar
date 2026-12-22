import { expect, test } from '@playwright/test'

test.describe('light / dark theme', () => {
  test('follows the device setting on first visit', async ({ browser }) => {
    for (const scheme of ['dark', 'light'] as const) {
      const ctx = await browser.newContext({ colorScheme: scheme })
      const page = await ctx.newPage()
      await page.goto('/')
      await expect(page.locator('html')).toHaveAttribute('data-theme', scheme)
      await ctx.close()
    }
  })

  test('toggle switches theme, recolours the page and is remembered', async ({ page, isMobile }) => {
    await page.goto('/')
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
    const bg = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor)
    const lightBg = await bg()

    if (isMobile) {
      await page.getByRole('button', { name: 'Open menu' }).click()
      await page.getByRole('button', { name: 'Switch to dark theme' }).last().click()
    } else {
      await page.getByRole('button', { name: 'Switch to dark theme' }).first().click()
    }
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
    await expect.poll(bg).not.toBe(lightBg)
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#121010')

    // Persisted across reloads, applied before React renders (no flash)
    await page.reload()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')

    // Admin pages share the same preference
    await page.goto('/admin')
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  })
})
