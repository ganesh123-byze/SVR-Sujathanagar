from fastapi import APIRouter, Depends

from app.security import require_admin, verify_csrf

from . import catalog, dashboard, delivery, marketing, orders, people

# Every admin endpoint requires an authenticated administrator and CSRF validation.
router = APIRouter(prefix="/admin", dependencies=[Depends(require_admin), Depends(verify_csrf)])
for module in (dashboard, catalog, orders, delivery, marketing, people):
    router.include_router(module.router)
