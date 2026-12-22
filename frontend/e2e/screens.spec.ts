import { test } from '@playwright/test'

// Visual review aid: saves full-page screenshots when SCREENSHOT_DIR is set. Skipped otherwise.
const dir = process.env.SCREENSHOT_DIR
const pages = ['/', '/shop', '/category/jewellery', '/product/sample-quilted-sling-bag', '/cart', '/checkout', '/pages/shipping']

test.describe('screenshots', () => {
  test.skip(!dir, 'SCREENSHOT_DIR not set')
  test('storefront pages', async ({ page }, info) => {
    await page.goto('/product/sample-pearl-hair-clips-set-of-4')
    await page.getByRole('button', { name: 'Add to bag' }).click()
    await page.getByText('Added to your bag').waitFor()
    for (const p of pages) {
      await page.goto(p)
      await page.waitForLoadState('networkidle')
      const name = (p === '/' ? 'home' : p.replace(/\//g, '_').replace(/^_/, '')) + `-${info.project.name}.png`
      await page.screenshot({ path: `${dir}/${name}`, fullPage: true })
    }
  })
})
