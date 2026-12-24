import { expect, test } from '@playwright/test'
import path from 'node:path'

const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL ?? 'admin@svrcollections.local'
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD ?? 'DevAdmin#2026!'

test('admin can sign in, see dashboard, manage PIN codes and products', async ({ page }) => {
  await page.goto('/admin')
  await page.getByLabel('Email').fill(ADMIN_EMAIL)
  await page.getByLabel('Password').fill(ADMIN_PASSWORD)
  await page.getByRole('button', { name: /sign in/i }).click()
  await expect(page.getByText("Today's sales")).toBeVisible()

  // PIN codes page lists the seeded codes
  await page.goto('/admin/delivery')
  await expect(page.getByText('500001').first()).toBeVisible() // first page, sorted ascending

  // Products list shows seeded products; search filters as you type (no Search button)
  await page.goto('/admin/products')
  await expect(page.getByRole('button', { name: 'Low stock' })).toBeVisible()
  await page.getByLabel('Search products').fill('Kundan Pearl')
  await expect(page.getByText('Kundan Pearl Jhumka Earrings')).toBeVisible()
  await expect(page.getByText('Showing 1 of 1 product')).toBeVisible()

  // Orders page loads
  await page.goto('/admin/orders')
  await expect(page.getByRole('heading', { name: /orders/i }).first()).toBeVisible()
})

test('admin can add a product with photos in one step', async ({ page }) => {
  await page.goto('/admin')
  await page.getByLabel('Email').fill(ADMIN_EMAIL)
  await page.getByLabel('Password').fill(ADMIN_PASSWORD)
  await page.getByRole('button', { name: /sign in/i }).click()
  await expect(page.getByText("Today's sales")).toBeVisible()

  await page.goto('/admin/products/new')
  const stamp = Date.now()
  await page.getByLabel('Product name *').fill(`E2E Photo Product ${stamp}`)
  await page.getByLabel('MRP (₹) *').fill('499')
  await page.getByLabel('Stock *').fill('5')
  await page.getByLabel('SKU *').fill(`E2E-PH-${stamp}`)
  const assets = path.resolve(import.meta.dirname, '../../backend/app/demo_assets')
  await page.getByLabel('Choose product photos').setInputFiles([path.join(assets, 'jhumka-red.jpg'), path.join(assets, 'pearl-studs.jpg')])
  await expect(page.getByText('Photos (2/12)')).toBeVisible()
  await page.getByRole('button', { name: 'Create product' }).click()

  // Lands on the saved product with both photos stored
  await expect(page.getByRole('heading', { name: /Edit: E2E Photo Product/ })).toBeVisible()
  await expect(page.getByText('Photos (2/12)')).toBeVisible()
  await expect(page.locator('.image-tile img').first()).toHaveAttribute('src', /\/media\/products\/.+\.webp$/)
})

test('customer account cannot open admin', async ({ page }) => {
  const email = `cust${Date.now()}@example.com`
  await page.goto('/register')
  await page.getByLabel('Full name').fill('Test Customer')
  await page.getByLabel('Email', { exact: true }).fill(email)
  await page.getByLabel('Mobile number').fill('9876543210')
  await page.getByLabel('Password').fill('longpassword1')
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page.getByRole('heading', { name: /Hello, Test/ })).toBeVisible()
  await page.goto('/admin')
  await expect(page.getByText(/Administrator access required/i)).toBeVisible()
})
