# Open questions (need client confirmation)

Current defaults are already implemented and can be changed in the admin panel or with small code changes.

| # | Question | Current default |
|---|----------|-----------------|
| Q1 | Delivery fee below the free-delivery threshold | ₹50 (**provisional**; Admin → Delivery) |
| Q2 | Free-delivery basis: subtotal after coupons, excluding the delivery fee? | Yes, as in SRS §5.3 |
| Q3 | Final list of serviceable PIN codes, plus delivery estimates per PIN | Sample Hyderabad PINs 500001–500099 are seeded for development **only** |
| Q4 | Courier: own delivery or a courier company? | Manual courier name and tracking number on each order |
| Q5 | Cash on Delivery: enable? Which PINs, what order limit? | Off. Built and tested behind a setting (limit ₹3,000; per-PIN flag) |
| Q6 | Guest checkout | On |
| Q7 | Login method: email/password or mobile OTP | Email/password (OTP needs a paid SMS provider) |
| Q8 | Final categories, subcategories and variant types | Sample categories seeded |
| Q9 | Order statuses | Full SRS §8.1 list is implemented |
| Q10 | Cancellation, return and refund policy text and time windows | Draft text, clearly marked "Draft". Customers can request cancellation until "Packed" |
| Q11 | GST invoices / GSTIN | Not implemented. Prices are displayed tax-inclusive |
| Q12 | Product reviews, wishlist | Not in this release |
| Q13 | Store contact details, address, hours, social links | Empty (Admin → Settings) |
| Q14 | Official logo file (SVG preferred) and exact brand colours | Placeholder logo in `frontend/src/components/Logo.tsx` |
| Q15 | Hosting: the existing Hostinger plan must support Python (FastAPI) + PostgreSQL, i.e. a VPS. Shared/WordPress plans can't run this stack | To verify before deployment |
| Q16 | Razorpay merchant onboarding (KYC + website review needs live policy pages) | Not started; client action |
