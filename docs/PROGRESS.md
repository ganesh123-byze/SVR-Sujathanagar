# Progress log

## 2026-12-21 — Milestone 1: customer website + admin panel (local development)

**Stack change:** React + FastAPI + PostgreSQL, replacing the WordPress proposal (owner decision).

### Built
- **Backend (FastAPI):**
  - Catalogue with categories/subcategories and an active flag, products, variants and images.
  - Server-side cart, coupons, PIN-code serviceability with CSV import, and configurable delivery fee and free-delivery threshold.
  - Checkout with stock reservation under row locks, and a Razorpay integration (signature verification, payment re-fetch, auto-capture, webhooks, refunds).
  - Order lifecycle with every SRS status and valid transitions, cancellation requests, and expiry of unpaid orders.
  - Emails, the admin dashboard and CSV exports.
- **Storefront (React):**
  - Home (banners, categories, featured, new arrivals, best sellers, offer), shop/category listing with search, filters, sort and pagination.
  - Product page with variants, PIN checker and related products.
  - Cart with a free-delivery progress bar and coupons; checkout with live PIN validation.
  - Order/payment page with retry and cancellation request; account (orders, profile, password); draft policy pages.
- **Admin panel:** dashboard, orders (filter, status, shipping, refund, cancellations, export), products (variants, images), categories, delivery & PIN codes (bulk, CSV), coupons, customers, banners, settings.

### Tests executed (all passing)
- **Backend pytest: 44 passed**, against a real PostgreSQL test database. Covers:
  - Delivery boundaries (₹999 / ₹1,000 / ₹1,500, coupon dropping the subtotal below the threshold).
  - PIN format, unknown and disabled PINs.
  - Coupon rules and usage limit.
  - Price tampering, CSRF, two concurrent buyers for the last unit, and duplicate payment callbacks.
  - Webhook signature, replay and amount mismatch.
  - Unpaid-order expiry releasing stock, and cancellation restoring stock with a refund.
  - Admin role enforcement, image upload validation, inactive category hiding products, CSV import, configurable fee, login rate limit.
- **Playwright E2E: 10 passed** (desktop Chrome + Pixel 7 mobile). Covers:
  - A full guest purchase including PIN checks, free-delivery threshold and payment.
  - Non-serviceable PIN blocking checkout, search and empty state.
  - Admin sign-in and key pages, and customers blocked from admin.
- **Frontend:** `tsc -b` clean; production build OK.

### Bugs found and fixed during testing
- Login rejected `.local` admin emails (strict email validation on login) → login now accepts any string.
- A ScrollToTop effect returned the `scrollTo()` Promise in current Chromium, crashing the app → fixed, and an error boundary added.
- `main.tsx` loaded global CSS after component CSS → import order fixed (footer and container padding).

### Not yet verified
- Real Razorpay test-mode payments (no keys yet; the flow is coded to Razorpay's documented API and tested with locally signed payloads).
- Safari/WebKit and Firefox E2E runs; real devices.
- Production deployment (see `OPEN_QUESTIONS.md` Q15: hosting must support Python + PostgreSQL).
