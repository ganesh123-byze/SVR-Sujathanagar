# Architecture decisions

| # | Decision | Why |
|---|----------|-----|
| 1 | Stack: React + FastAPI + PostgreSQL (replaces the WordPress/WooCommerce proposal) | Chosen by the project owner on 2026-12-21. |
| 2 | Money stored as integer paise | No floating-point rounding errors; matches Razorpay's amount unit. |
| 3 | Price, SKU and stock live on `ProductVariant`; every product has ≥ 1 variant | One model for simple products and products with colour/size options. |
| 4 | Server-side cart; browser sends only variant id + quantity | Prices can't be tampered with from the browser. `pricing.build_quote` is used by the cart, checkout and order creation alike. |
| 5 | Checkout sends `expected_total`; the server refuses if its total differs | A customer is never charged an amount they didn't see (e.g. a price changed mid-checkout). |
| 6 | Free-delivery rule lives only in `services/delivery.py`, based on subtotal **after** coupon discount, **excluding** the delivery fee | SRS §5.3. The fee and threshold are admin-configurable. ₹50 is provisional. |
| 7 | Unknown PIN codes are never serviceable; enforced again at order creation | SRS §5.2. The browser check is only for convenience. |
| 8 | Stock is reserved when the order is created (`SELECT … FOR UPDATE`, rows locked in id order) | Prevents overselling under concurrency. An unpaid online order releases its stock after `SVR_PAYMENT_HOLD_MINUTES` (default 30). Release is idempotent (`stock_released` flag). |
| 9 | Payment truth comes from the server: HMAC signature check + payment re-fetched from Razorpay + webhooks | The browser's payment status is never trusted. Webhooks catch payments where the customer closed the tab. A unique `provider_payment_id` and the webhook event-id table make duplicate callbacks harmless. |
| 10 | Sessions use a httpOnly cookie (JWT) plus a double-submit CSRF token | Protects against XSS token theft and CSRF. Cookies are SameSite=Lax. |
| 11 | Uploaded images are re-encoded to WebP by Pillow with random file names | Strips EXIF and embedded payloads, and rejects non-images whatever their extension. |
| 12 | Product and category descriptions are plain text, rendered with a safe formatter (no HTML) | Avoids stored XSS on the storefront if an admin account were compromised. |
| 13 | Order items store a snapshot (name, SKU, price, image) | Later product edits or deletions never change past orders. |
| 14 | A fake payment provider exists for development only | Lets the full flow run without Razorpay keys. Config validation blocks it in production. |
| 15 | The admin panel is a lazy-loaded bundle in the same SPA | One codebase, and customers never download admin code. |
| 16 | Light and dark themes via CSS custom properties. `[data-theme]` on `<html>` swaps the token values; components never hard-code colours | One stylesheet serves both themes. The first visit follows the device setting; the customer's choice is remembered (localStorage) and applied by an inline script before first paint, so there is no flash. Dark mode uses warm near-black surfaces. Red **text** uses `--accent-ink` (5.6:1 contrast on dark) while red **buttons** keep `--red-700` (white text 5.3:1). Chrome (announce bar, toasts, admin sidebar) stays dark in both themes. |
