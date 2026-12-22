import { expect, request, test } from '@playwright/test'

const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:5173'
const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL ?? 'admin@svrcollections.local'
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD ?? 'DevAdmin#2026!'

/** Creates a fresh in-stock product (₹600, MRP ₹800) via the admin API so runs never depend on leftover stock. */
async function createTestProduct(): Promise<string> {
  const ctx = await request.newContext({ baseURL: BASE })
  await ctx.get('/api/auth/csrf')
  const csrf = async () => (await ctx.storageState()).cookies.find((c) => c.name === 'svr_csrf')!.value
  const login = await ctx.post('/api/auth/login', {
    data: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD }, headers: { 'X-CSRF-Token': await csrf() } })
  expect(login.ok()).toBeTruthy()
  const headers = { 'X-CSRF-Token': await csrf() } // login rotates the CSRF token
  const id = `${Date.now()}${Math.floor(Math.random() * 1000)}`
  const res = await ctx.post('/api/admin/products', {
    headers,
    data: { name: `E2E Earrings ${id}`, slug: `e2e-earrings-${id}`, description: 'E2E test product',
      variants: [{ sku: `E2E-${id}`, regular_price: 80000, sale_price: 60000, stock: 50 }] },
  })
  expect(res.status()).toBe(201)
  await ctx.dispose()
  return `e2e-earrings-${id}`
}

// End-to-end customer journey against the seeded demo catalogue (dev fake payment gateway).

test('guest can browse, check PIN, buy and pay', async ({ page, isMobile }) => {
  const slug = await createTestProduct()
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Shop by category' })).toBeVisible()

  await page.goto(`/product/${slug}`)
  await expect(page.getByRole('heading', { level: 1 })).toContainText('E2E Earrings')

  // PIN checker: invalid format, unknown, serviceable
  const pin = page.getByPlaceholder('Enter PIN code')
  await pin.fill('12345')
  await page.getByRole('button', { name: 'Check', exact: true }).click()
  await expect(page.getByText('Please enter a valid 6-digit PIN code.')).toBeVisible()
  await pin.fill('400001')
  await page.getByRole('button', { name: 'Check', exact: true }).click()
  await expect(page.getByText(/do not deliver to this PIN code/)).toBeVisible()
  await pin.fill('500072')
  await page.getByRole('button', { name: 'Check', exact: true }).click()
  await expect(page.getByText(/Delivery available/)).toBeVisible()

  // Add to bag -> cart shows delivery fee below threshold
  await page.getByRole('button', { name: 'Add to bag' }).click()
  await expect(page.getByText('Added to your bag')).toBeVisible()
  await page.goto('/cart')
  await expect(page.getByText(/more for/)).toBeVisible()
  await expect(page.locator('.summary-rows')).toContainText('₹50')

  // Increase quantity -> crosses ₹1,000 -> free delivery
  await page.getByRole('button', { name: 'Increase quantity' }).first().click()
  await expect(page.getByText("You've unlocked free delivery!")).toBeVisible()
  await expect(page.locator('.summary-rows')).toContainText('Free')

  await page.getByRole('button', { name: 'Proceed to checkout' }).click()
  await expect(page.getByRole('heading', { name: 'Checkout' })).toBeVisible()

  // Validation errors on empty submit
  await page.getByRole('button', { name: 'Continue to payment' }).click()
  await expect(page.getByText('Please enter your full name')).toBeVisible()

  await page.getByLabel('Full name').fill('E2E Shopper')
  await page.getByLabel('Mobile number').fill('9876543210')
  await page.getByLabel('Email (for order updates)').fill('e2e@example.com')
  await page.getByRole('textbox', { name: 'PIN code' }).fill('500072')
  await expect(page.getByText(/Delivery available/)).toBeVisible()
  await page.getByLabel('House / flat no., building, street').fill('Flat 4, Sujathanagar')
  await page.getByLabel('City / town').fill('Hyderabad')
  await page.getByLabel('State').selectOption('Telangana')
  await page.getByRole('button', { name: 'Continue to payment' }).click()

  await expect(page.getByRole('heading', { name: 'Complete your payment' })).toBeVisible()
  await page.getByRole('button', { name: /Simulate success/ }).click()
  await expect(page.getByRole('heading', { name: 'Thank you for your order!' })).toBeVisible()
  await expect(page.locator('.summary-total')).toContainText('₹1,200')
  if (isMobile) await expect(page.locator('.sticky-buy')).toHaveCount(0)
})

test('checkout blocks a non-serviceable PIN code', async ({ page }) => {
  await page.goto(`/product/${await createTestProduct()}`)
  await page.getByRole('button', { name: 'Add to bag' }).click()
  await expect(page.getByText('Added to your bag')).toBeVisible()
  await page.goto('/checkout')
  await page.getByRole('textbox', { name: 'PIN code' }).fill('110001') // exists but disabled
  await expect(page.getByText(/do not deliver/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Continue to payment' })).toBeDisabled()
})

test('search and empty state', async ({ page }) => {
  await page.goto('/shop?q=zzzznotfound')
  await expect(page.getByRole('heading', { name: 'No products found' })).toBeVisible()
  // Search also matches category names: "bangles" finds the 4 demo items in "Bangles & Bracelets"
  // (including ones without "bangles" in their own name), the "Fancy Bangles" set and the combo.
  await page.goto('/shop?q=bangles')
  await expect(page.locator('.pcard')).toHaveCount(6)
  await expect(page.getByText('Jhumka & Glass Bangles Combo')).toBeVisible()
  await expect(page.getByText('Glass Bangles Festive Set')).toBeVisible()
  await expect(page.getByText('Delicate Charm Bracelet Stack')).toBeVisible()
})
