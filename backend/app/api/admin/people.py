"""Admin: customers (read-only view of contact details and order history)."""

import math

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import Order, Role, User
from app.schemas import CustomerOut, OrderSummaryOut, Paginated
from app.services.orders import SALE_STATUSES

router = APIRouter(tags=["admin-customers"])
SALE = [s.value for s in SALE_STATUSES]


@router.get("/customers", response_model=Paginated)
def list_customers(
    db: Session = Depends(get_db),
    q: str | None = Query(None, max_length=100),
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=100),
) -> Paginated:
    stats = (
        select(Order.user_id, func.count(Order.id).label("n"),
               func.coalesce(func.sum(Order.total).filter(Order.status.in_(SALE)), 0).label("spent"))
        .group_by(Order.user_id).subquery()
    )
    stmt = (
        select(User, func.coalesce(stats.c.n, 0), func.coalesce(stats.c.spent, 0))
        .outerjoin(stats, stats.c.user_id == User.id)
        .where(User.role == Role.customer.value)
    )
    if q:
        like = f"%{q.strip()}%"
        stmt = stmt.where(or_(User.full_name.ilike(like), User.email.ilike(like), User.phone.ilike(like)))
    total = db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    rows = db.execute(stmt.order_by(User.created_at.desc()).offset((page - 1) * page_size).limit(page_size)).all()
    items = []
    for user, n, spent in rows:
        c = CustomerOut.model_validate(user)
        c.order_count, c.total_spent = n, int(spent)
        items.append(c)
    return Paginated(items=items, total=total, page=page, page_size=page_size,
                     pages=math.ceil(total / page_size) if total else 0)


@router.get("/customers/{user_id}")
def customer_detail(user_id: int, db: Session = Depends(get_db)) -> dict:
    user = db.get(User, user_id)
    if user is None or user.role != Role.customer.value:
        raise HTTPException(404, "Customer not found")
    orders = db.query(Order).filter(Order.user_id == user_id).order_by(Order.created_at.desc()).all()
    return {
        "customer": CustomerOut.model_validate(user),
        "orders": [OrderSummaryOut.model_validate(o) for o in orders],
    }
