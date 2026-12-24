"""Admin: order management, status updates, shipping info, refunds, export."""

import csv
import io
import math
from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, selectinload

from app.db import get_db
from app.models import NotificationLog, Order, OrderStatus, OrderStatusHistory, User
from app.schemas import AdminOrderOut, NoteIn, OrderSummaryOut, Paginated, RefundIn, ShippingInfoIn, StatusChangeIn
from app.security import require_admin
from app.services import notifications, orders, payments

router = APIRouter(tags=["admin-orders"])
IST = ZoneInfo("Asia/Kolkata")


def _filtered(q, status, payment_status, date_from, date_to, cancellation_requested):
    stmt = select(Order)
    if q:
        like = f"%{q.strip()}%"
        stmt = stmt.where(or_(Order.order_number.ilike(like), Order.email.ilike(like), Order.phone.ilike(like),
                              Order.customer_name.ilike(like)))
    if status:
        stmt = stmt.where(Order.status == status)
    if payment_status:
        stmt = stmt.where(Order.payment_status == payment_status)
    if date_from:
        stmt = stmt.where(Order.created_at >= datetime.combine(date_from, time.min, IST))
    if date_to:
        stmt = stmt.where(Order.created_at < datetime.combine(date_to + timedelta(days=1), time.min, IST))
    if cancellation_requested:
        stmt = stmt.where(Order.cancellation_requested.is_(True))
    return stmt


@router.get("/orders", response_model=Paginated)
def list_orders(
    db: Session = Depends(get_db),
    q: str | None = Query(None, max_length=100),
    status: str | None = None,
    payment_status: str | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    cancellation_requested: bool = False,
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=100),
) -> Paginated:
    stmt = _filtered(q, status, payment_status, date_from, date_to, cancellation_requested)
    total = db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    rows = db.execute(stmt.options(selectinload(Order.items)).order_by(Order.created_at.desc())
                      .offset((page - 1) * page_size).limit(page_size)).scalars().all()
    items = []
    for o in rows:
        s = OrderSummaryOut.model_validate(o)
        s.item_count = sum(i.quantity for i in o.items)
        items.append(s)
    return Paginated(items=items, total=total, page=page, page_size=page_size,
                     pages=math.ceil(total / page_size) if total else 0)


@router.get("/orders/export.csv")
def export_orders(
    db: Session = Depends(get_db),
    q: str | None = None, status: str | None = None, payment_status: str | None = None,
    date_from: date | None = None, date_to: date | None = None,
) -> StreamingResponse:
    stmt = _filtered(q, status, payment_status, date_from, date_to, False).order_by(Order.created_at.desc())
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["Order", "Date", "Customer", "Email", "Phone", "City", "PIN", "Status", "Payment", "Method",
                "Subtotal", "Discount", "Delivery", "Total", "Coupon", "Courier", "Tracking"])

    def safe(v):  # prevent CSV/spreadsheet formula injection
        s = "" if v is None else str(v)
        return "'" + s if s[:1] in ("=", "+", "-", "@") else s

    for o in db.execute(stmt.limit(20000)).scalars():
        w.writerow([safe(x) for x in [
            o.order_number, o.created_at.astimezone(IST).strftime("%Y-%m-%d %H:%M"), o.customer_name, o.email,
            o.phone, o.city, o.pincode, o.status, o.payment_status, o.payment_method, o.subtotal / 100,
            o.discount / 100, o.delivery_fee / 100, o.total / 100, o.coupon_code, o.courier_name, o.tracking_number]])
    return StreamingResponse(iter([buf.getvalue()]), media_type="text/csv",
                             headers={"Content-Disposition": "attachment; filename=orders.csv"})


def _detail(db: Session, order_id: int) -> AdminOrderOut:
    order = orders.get_order_full(db, order_id)
    if order is None:
        raise HTTPException(404, "Order not found")
    out = AdminOrderOut.model_validate(order)
    out.allowed_transitions = sorted(s.value for s in orders.ADMIN_TRANSITIONS[OrderStatus(order.status)])
    out.customer_url = notifications.order_url(order)
    return out


@router.get("/orders/{order_id}", response_model=AdminOrderOut)
def get_order(order_id: int, db: Session = Depends(get_db)) -> AdminOrderOut:
    return _detail(db, order_id)


@router.get("/orders/{order_id}/messages")
def order_messages(order_id: int, db: Session = Depends(get_db)) -> list[dict]:
    """Customer messages (WhatsApp) attempted for this order, newest first, with the reason for any failure."""
    rows = db.query(NotificationLog).filter(NotificationLog.order_id == order_id).order_by(NotificationLog.id.desc()).all()
    return [{"id": r.id, "channel": r.channel, "event": r.event, "recipient": r.recipient, "status": r.status,
             "detail": r.detail, "created_at": r.created_at} for r in rows]


@router.post("/orders/{order_id}/status", response_model=AdminOrderOut)
def change_status(order_id: int, data: StatusChangeIn, background: BackgroundTasks, db: Session = Depends(get_db),
                  admin: User = Depends(require_admin)) -> AdminOrderOut:
    order = db.get(Order, order_id)
    if order is None:
        raise HTTPException(404, "Order not found")
    try:
        orders.change_status(db, order, data.status, actor=admin.email, note=data.note, restock=data.restock)
    except orders.OrderError as exc:
        db.rollback()
        raise HTTPException(409, str(exc)) from exc
    db.commit()
    background.add_task(notifications.status_changed, orders.get_order_full(db, order_id))
    return _detail(db, order_id)


@router.post("/orders/{order_id}/reject-cancellation", response_model=AdminOrderOut)
def reject_cancellation(order_id: int, data: NoteIn, db: Session = Depends(get_db),
                        admin: User = Depends(require_admin)) -> AdminOrderOut:
    order = db.get(Order, order_id)
    if order is None or not order.cancellation_requested:
        raise HTTPException(409, "No pending cancellation request")
    order.cancellation_requested = False
    order.history.append(OrderStatusHistory(from_status=order.status, to_status=order.status,
                                            note=f"Cancellation request declined. {data.note}".strip(),
                                            actor=admin.email))
    db.commit()
    return _detail(db, order_id)


@router.put("/orders/{order_id}/shipping", response_model=AdminOrderOut)
def set_shipping(order_id: int, data: ShippingInfoIn, db: Session = Depends(get_db)) -> AdminOrderOut:
    order = db.get(Order, order_id)
    if order is None:
        raise HTTPException(404, "Order not found")
    order.courier_name = data.courier_name or None
    order.tracking_number = data.tracking_number or None
    order.tracking_url = data.tracking_url or None
    db.commit()
    return _detail(db, order_id)


@router.post("/orders/{order_id}/refund", response_model=AdminOrderOut)
def refund(order_id: int, data: RefundIn, background: BackgroundTasks, db: Session = Depends(get_db),
           admin: User = Depends(require_admin)) -> AdminOrderOut:
    order = orders.load_order_for_update(db, order_id)
    paid = [p for p in order.payments if p.status in ("paid", "partially_refunded", "paid_duplicate")]
    if not paid:
        raise HTTPException(409, "There is no captured online payment to refund.")
    payment = paid[0]
    remaining = payment.amount - payment.refunded_amount
    amount = data.amount or remaining
    if amount > remaining:
        raise HTTPException(400, f"Maximum refundable amount is ₹{remaining / 100:,.2f}")
    refund_id = None
    if payment.provider == "razorpay":
        try:
            result = payments.razorpay_client().refund(payment.provider_payment_id, amount,
                                                       notes={"order_number": order.order_number})
            refund_id = result.get("id")
        except payments.PaymentError as exc:
            db.rollback()
            raise HTTPException(502, str(exc)) from exc
    orders.apply_refund(db, order, payment, amount, actor=admin.email, provider_refund_id=refund_id)
    db.commit()
    background.add_task(notifications.refund_issued, orders.get_order_full(db, order_id), amount)
    return _detail(db, order_id)


@router.post("/orders/expire-unpaid")
def expire_unpaid(background: BackgroundTasks, db: Session = Depends(get_db)) -> dict:
    expired = orders.expire_unpaid(db)
    db.commit()
    for o in expired:
        background.add_task(notifications.payment_failed, o)
    return {"expired": [o.order_number for o in expired]}
