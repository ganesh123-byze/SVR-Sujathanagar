"""Customer-facing order views."""

import hmac

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query
from sqlalchemy.orm import Session, selectinload

from app.db import get_db
from app.models import Order, User
from app.schemas import CancelRequestIn, OrderOut, OrderSummaryOut, ReturnRequestIn
from app.security import get_current_user, get_optional_user, verify_csrf
from app.services import notifications, orders

router = APIRouter(prefix="/orders", tags=["orders"], dependencies=[Depends(verify_csrf)])


def _authorised_order(db: Session, number: str, token: str | None, user: User | None) -> Order:
    order = (
        db.query(Order).options(selectinload(Order.items), selectinload(Order.history))
        .filter(Order.order_number == number).one_or_none()
    )
    if order is None:
        raise HTTPException(404, "Order not found")
    owner = user is not None and order.user_id == user.id
    token_ok = token is not None and hmac.compare_digest(order.access_token, token)
    if not (owner or token_ok):
        raise HTTPException(404, "Order not found")
    return order


@router.get("", response_model=list[OrderSummaryOut])
def my_orders(user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> list[OrderSummaryOut]:
    rows = (
        db.query(Order).options(selectinload(Order.items)).filter(Order.user_id == user.id)
        .order_by(Order.created_at.desc()).limit(200).all()
    )
    out = []
    for o in rows:
        s = OrderSummaryOut.model_validate(o)
        s.item_count = sum(i.quantity for i in o.items)
        out.append(s)
    return out


@router.get("/{number}", response_model=OrderOut)
def get_order(number: str, t: str | None = Query(None, max_length=100), db: Session = Depends(get_db),
              user: User | None = Depends(get_optional_user)) -> Order:
    return _authorised_order(db, number, t, user)


@router.post("/{number}/cancel-request", response_model=OrderOut)
def request_cancel(number: str, data: CancelRequestIn, background: BackgroundTasks,
                   t: str | None = Query(None, max_length=100), db: Session = Depends(get_db),
                   user: User | None = Depends(get_optional_user)) -> Order:
    order = _authorised_order(db, number, t, user)
    try:
        orders.request_cancellation(db, order, data.reason)
    except orders.OrderError as exc:
        raise HTTPException(409, str(exc)) from exc
    db.commit()
    background.add_task(notifications.cancellation_requested, order)
    return order


@router.post("/{number}/return-request", response_model=OrderOut)
def request_return(number: str, data: ReturnRequestIn, background: BackgroundTasks,
                   t: str | None = Query(None, max_length=100), db: Session = Depends(get_db),
                   user: User | None = Depends(get_optional_user)) -> Order:
    order = _authorised_order(db, number, t, user)
    try:
        orders.request_return(db, order, data.reason, data.details)
    except orders.OrderError as exc:
        raise HTTPException(409, str(exc)) from exc
    db.commit()
    background.add_task(notifications.return_requested, order)
    return order
