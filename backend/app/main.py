import asyncio
import contextlib
import logging
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.staticfiles import StaticFiles

from app.api import addresses, admin, auth, cart, catalog, checkout, orders, reviews, seo
from app.config import get_settings
from app.db import SessionLocal
from app.services import notifications
from app.services import orders as order_service

log = logging.getLogger("svr")
settings = get_settings()


def _expire_once() -> list:
    with SessionLocal() as db:
        expired = order_service.expire_unpaid(db)
        db.commit()
        return expired


async def _expiry_loop() -> None:
    """Release stock held by online orders whose payment window has passed."""
    while True:
        try:
            for order in await run_in_threadpool(_expire_once):
                await run_in_threadpool(notifications.payment_failed, order)
        except Exception:  # keep the loop alive; errors are logged
            log.exception("Unpaid-order expiry job failed")
        await asyncio.sleep(60)


@contextlib.asynccontextmanager
async def lifespan(app: FastAPI):
    task = asyncio.create_task(_expiry_loop()) if settings.env != "test" else None
    yield
    if task:
        task.cancel()


app = FastAPI(
    title="SVR Collections API",
    lifespan=lifespan,
    docs_url="/api/docs" if settings.env != "production" else None,
    openapi_url="/api/openapi.json" if settings.env != "production" else None,
)


@app.middleware("http")
async def security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    response.headers.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
    if request.url.path.startswith("/api/") and "cache-control" not in response.headers:
        response.headers["Cache-Control"] = "no-store"
    return response


for r in (auth.router, catalog.router, cart.router, checkout.router, checkout.webhook_router, orders.router, reviews.router,
          addresses.router, seo.router, admin.router):
    app.include_router(r, prefix="/api")

settings.media_dir.mkdir(parents=True, exist_ok=True)
# Bundled demo photos ship with the code, so they survive redeploys on hosts with ephemeral disks.
app.mount("/media/demo", StaticFiles(directory=Path(__file__).parent / "demo_assets"), name="media-demo")
app.mount("/media", StaticFiles(directory=settings.media_dir), name="media")


@app.get("/api/health")
def health() -> dict:
    return {"status": "ok"}
