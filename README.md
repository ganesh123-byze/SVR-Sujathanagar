# SVR Collections — E-commerce platform

Women's fancy-store and fashion-accessories shop for India (INR). Customer storefront and owner admin panel.

| Layer    | Technology |
|----------|------------|
| Frontend | React 19 + TypeScript + Vite, React Router, TanStack Query (`frontend/`) |
| Backend  | FastAPI (Python 3.11), SQLAlchemy 2, Alembic, Pydantic v2 (`backend/`) |
| Database | PostgreSQL 17 |
| Payments | Razorpay Standard Checkout (server-side verification + webhooks) |
| Email    | SMTP (Mailpit in development) |

Requirements source: `SVR_Collections_Ecommerce_SRS.docx`. Status, decisions and open questions: [`docs/`](docs/).

## Run locally

Prerequisites: Docker Desktop, [uv](https://docs.astral.sh/uv/), Node 20+.

```bash
# 1. Database (port 5433) + Mailpit (SMTP 1025, inbox UI http://localhost:8025)
docker compose up -d

# 2. Backend API on http://localhost:8000 (docs at /api/docs)
cd backend
cp .env.example .env          # then set SVR_SECRET_KEY to a long random string
uv sync
uv run alembic upgrade head
uv run python -m app.cli seed-demo                       # sample data, dev only
uv run python -m app.cli create-admin --email you@example.com   # prompts for password
uv run uvicorn app.main:app --reload --port 8000

# 3. Frontend on http://localhost:5173 (proxies /api and /media to :8000)
cd ../frontend
npm install
npm run dev
```

- Storefront: http://localhost:5173 · Admin: http://localhost:5173/admin
- With `SVR_PAYMENT_PROVIDER=fake` (default in dev) a clearly-marked simulator replaces Razorpay. The
  backend refuses to start with the fake provider when `SVR_ENV=production`.

## Tests

```bash
cd backend && uv run pytest -q                 # unit + integration tests (uses svr_test database)
cd frontend && npx tsc -b && npm run build      # type check + production build
cd frontend && npx playwright test              # E2E; needs API + dev server running with demo data
```

## Project layout

```
backend/app/
  models.py            database tables (money stored as integer paise)
  services/            business rules — delivery.py, serviceability.py, pricing.py, coupons.py,
                       orders.py (stock reservation & lifecycle), payments.py, notifications.py, media.py
  api/                 public routes (catalog, cart, checkout, orders, auth)
  api/admin/           admin routes (dashboard, catalog, orders, delivery, marketing, customers)
  security.py          sessions (httpOnly cookie), CSRF, password hashing, login rate limit
backend/migrations/    Alembic migrations
backend/tests/         pytest suite
frontend/src/pages/store   customer storefront
frontend/src/pages/admin   admin panel (lazy-loaded bundle)
frontend/e2e/              Playwright tests
```
