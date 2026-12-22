# TODO

## Blocked on the client
- [ ] Official logo + brand colours, then swap `Logo.tsx` and `--red-700` / `--gold-500` in `styles/tokens.css`
- [ ] Real products, photos, prices and stock (replace "Sample" data)
- [ ] Serviceable PIN-code list (CSV import: Admin → Delivery & PIN codes)
- [ ] Confirm the delivery fee (₹50 provisional) and the open questions in `OPEN_QUESTIONS.md`
- [ ] Approved policy text: shipping, cancellation/returns, privacy, terms (currently drafts)
- [ ] Razorpay onboarding → test keys → live keys + webhook secret
- [ ] Hosting access to confirm a VPS (Python + PostgreSQL) is available

## Engineering — next
- [ ] Razorpay **test-mode** end-to-end run on staging (needs a public URL for webhooks)
- [ ] Production deployment setup: Nginx + Gunicorn/Uvicorn workers, systemd, HTTPS, Postgres backups, media backups
- [ ] Replace the in-process login rate limiter with a shared store if running more than one API worker
- [ ] Pre-rendering or SSR for SEO on product/category pages, plus `sitemap.xml` and `robots.txt` endpoints
- [ ] Saved addresses on customer accounts (SRS §2.2; the current account stores only name and phone)
- [ ] Password reset by email
- [ ] GA4 + Search Console (needs client access)
- [ ] Admin audit log (who changed prices/stock); order history already records the actor
- [ ] Self-serve return requests from the customer order page (admin can already mark returns)
