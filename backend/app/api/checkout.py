"""Checkout and payment endpoints."""

import hmac
import json
import logging

from fastapi import APIRouter, BackgroundTasks, Depends, Header, HTTPException, Request, Response
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.cart import find_cart
from app.config import get_settings
from app.db import get_db
from app.models import Order, OrderStatus, Payment, ProductVariant, User, WebhookEvent
from app.schemas import (
    CheckoutIn,
    CheckoutOut,
    FakePaymentIn,
    PaymentFailIn,
    PaymentInit,
    RazorpayVerifyIn,
)
from app.security import get_optional_user, verify_csrf
from app.services import notifications, orders, payments, store_settings

log = logging.getLogger("svr.checkout")

router = APIRouter(tags=["checkout"], dependencies=[Depends(verify_csrf)])
# Webhooks come from Razorpay's servers: no cookies/CSRF, authenticated by HMAC signature instead.
webhook_router = APIRouter(tags=["webhooks"])


def find_order_by_token(db: Session, order_number: str, access_token: str) -> Order:
    order = db.query(Order).filter(Order.order_number == order_number).one_or_none()
    if order is None or not hmac.compare_digest(order.access_token, access_token):
        raise HTTPException(404, "Order not found")
    return order


def _payment_init(db: Session, order: Order) -> PaymentInit:
    """Create (or reuse) the gateway order for an unpaid order."""
    s = get_settings()
    prefill = {"name": order.customer_name, "email": order.email, "contact": order.phone}
    if s.payment_provider == "fake":
        return PaymentInit(provider="fake", amount=order.total, prefill=prefill)

    existing = next(
        (p for p in order.payments if p.status == "created" and p.amount == order.total and p.provider_order_id), None
    )
    if existing is None:
        rp = payments.razorpay_client().create_order(
            order.total, receipt=order.order_number, notes={"order_number": order.order_number}
        )
        existing = Payment(order_id=order.id, provider="razorpay", provider_order_id=rp["id"],
                           amount=order.total, status="created", raw=rp)
        db.add(existing)
        db.commit()
    return PaymentInit(provider="razorpay", key_id=s.razorpay_key_id, provider_order_id=existing.provider_order_id,
                       amount=order.total, name=store_settings.get(db, "store_name"), prefill=prefill)


@router.post("/checkout", response_model=CheckoutOut, status_code=201)
def checkout(data: CheckoutIn, request: Request, background: BackgroundTasks, db: Session = Depends(get_db),
             user: User | None = Depends(get_optional_user)) -> CheckoutOut:
    if user is None and not store_settings.get(db, "guest_checkout"):
        raise HTTPException(401, "Please sign in to place an order.")
    cart = find_cart(db, request, user)
    if cart is None:
        raise HTTPException(400, "Your cart is empty.")

    details = orders.CustomerDetails(
        customer_name=data.customer_name.strip(), email=data.email.lower(), phone=data.phone,
        address_line1=data.address_line1.strip(), address_line2=data.address_line2.strip(),
        city=data.city.strip(), state=data.state.strip(), pincode=data.pincode,
        landmark=data.landmark.strip(), customer_note=data.customer_note.strip(),
    )
    try:
        order = orders.create_order(db, cart, details, data.payment_method, user.id if user else None)
        if order.total != data.expected_total:
            raise orders.OrderError("Prices or delivery charges have changed. Please review your order and try again.")
    except orders.OrderError as exc:
        db.rollback()
        raise HTTPException(409, str(exc)) from exc

    db.commit()

    # Low-stock alert for variants that just dropped to/below their threshold.
    alerts = []
    for item in order.items:
        v = db.get(ProductVariant, item.variant_id) if item.variant_id else None
        if v and v.stock <= v.low_stock_threshold < v.stock + item.quantity:
            alerts.append((item.product_name + (f" ({v.label})" if v.label else ""), v.sku, v.stock))
    if alerts:
        background.add_task(notifications.low_stock, alerts)

    payment = None
    if data.payment_method == "cod":
        background.add_task(notifications.order_placed, orders.get_order_full(db, order.id))
    else:
        try:
            payment = _payment_init(db, order)
        except payments.PaymentError as exc:
            log.error("Could not create gateway order for %s: %s", order.order_number, exc)
            # The order exists and stock is held; the customer can retry payment from the order page.
            payment = None
    return CheckoutOut(order_number=order.order_number, access_token=order.access_token,
                       status=order.status, payment=payment)


@router.post("/payments/retry", response_model=PaymentInit)
def retry_payment(data: PaymentFailIn, db: Session = Depends(get_db)) -> PaymentInit:
    order = find_order_by_token(db, data.order_number, data.access_token)
    if order.status != OrderStatus.pending_payment.value:
        raise HTTPException(409, "This order is not awaiting payment.")
    try:
        return _payment_init(db, order)
    except payments.PaymentError as exc:
        raise HTTPException(502, "Payment service is temporarily unavailable. Please try again shortly.") from exc


def _confirm_gateway_payment(db: Session, order: Order, payment_id: str, expected_rp_order: str | None,
                             background: BackgroundTasks) -> bool:
    """Fetch the payment from Razorpay (never trust the browser), capture if needed, apply it."""
    client = payments.razorpay_client()
    gp = client.fetch_payment(payment_id)
    if expected_rp_order and gp.order_id != expected_rp_order:
        raise HTTPException(400, "Payment does not belong to this order.")
    if gp.amount != order.total:
        raise HTTPException(400, "Payment amount mismatch.")
    if gp.status == "authorized":
        gp = client.capture(payment_id, gp.amount)
    if gp.status != "captured":
        raise HTTPException(409, f"Payment is not complete (status: {gp.status}).")
    applied = orders.mark_paid(db, order, provider="razorpay", provider_order_id=gp.order_id,
                               provider_payment_id=gp.id, amount=gp.amount, raw=gp.raw)
    db.commit()
    if applied:
        background.add_task(notifications.order_placed, orders.get_order_full(db, order.id))
    return applied


@router.post("/payments/razorpay/verify")
def verify_razorpay(data: RazorpayVerifyIn, background: BackgroundTasks, db: Session = Depends(get_db)) -> dict:
    order = find_order_by_token(db, data.order_number, data.access_token)
    known = db.query(Payment).filter(Payment.order_id == order.id,
                                     Payment.provider_order_id == data.razorpay_order_id).first()
    if known is None:
        raise HTTPException(400, "Unknown payment reference for this order.")
    if not payments.verify_checkout_signature(data.razorpay_order_id, data.razorpay_payment_id,
                                              data.razorpay_signature):
        raise HTTPException(400, "Payment verification failed.")
    try:
        _confirm_gateway_payment(db, order, data.razorpay_payment_id, data.razorpay_order_id, background)
    except payments.PaymentError as exc:
        db.rollback()
        # Webhook will still confirm the payment later if it succeeded.
        raise HTTPException(502, "We could not confirm your payment yet. If money was debited, "
                                 "your order will be confirmed automatically within a few minutes.") from exc
    except IntegrityError:
        db.rollback()  # concurrent duplicate callback already applied this payment
    except orders.OrderError as exc:
        db.rollback()
        raise HTTPException(400, str(exc)) from exc
    db.refresh(order)
    return {"order_number": order.order_number, "status": order.status, "payment_status": order.payment_status}


@router.post("/payments/failed")
def payment_failed(data: PaymentFailIn, db: Session = Depends(get_db)) -> dict:
    """Customer closed the payment window or the attempt failed. The order stays payable until it expires."""
    order = find_order_by_token(db, data.order_number, data.access_token)
    if order.status == OrderStatus.pending_payment.value:
        orders.record_failed_attempt(db, order, provider=get_settings().payment_provider,
                                     provider_payment_id=data.razorpay_payment_id, provider_order_id=None,
                                     reason=data.reason)
        db.commit()
    return {"order_number": order.order_number, "status": order.status,
            "payment_expires_at": order.payment_expires_at}


@router.post("/payments/fake")
def fake_payment(data: FakePaymentIn, background: BackgroundTasks, db: Session = Depends(get_db)) -> dict:
    """DEVELOPMENT ONLY: simulates a gateway so the full flow can be exercised without Razorpay keys."""
    s = get_settings()
    if s.env == "production" or s.payment_provider != "fake":
        raise HTTPException(404, "Not found")
    order = find_order_by_token(db, data.order_number, data.access_token)
    if data.outcome == "success":
        applied = orders.mark_paid(db, order, provider="fake", provider_order_id=None,
                                   provider_payment_id=f"fake_{order.order_number}", amount=order.total)
        db.commit()
        if applied:
            background.add_task(notifications.order_placed, orders.get_order_full(db, order.id))
    else:
        orders.record_failed_attempt(db, order, provider="fake", provider_payment_id=None, provider_order_id=None,
                                     reason="simulated failure")
        db.commit()
    db.refresh(order)
    return {"order_number": order.order_number, "status": order.status, "payment_status": order.payment_status}


@webhook_router.post("/payments/razorpay/webhook")
async def razorpay_webhook(request: Request, background: BackgroundTasks, db: Session = Depends(get_db),
                           x_razorpay_signature: str = Header(default=""),
                           x_razorpay_event_id: str = Header(default="")) -> Response:
    raw = await request.body()
    if not payments.verify_webhook_signature(raw, x_razorpay_signature):
        raise HTTPException(400, "Invalid signature")
    event = json.loads(raw)
    event_type = event.get("event", "")
    event_id = x_razorpay_event_id or f"{event_type}:{event.get('created_at')}:{hash(raw)}"

    if db.get(WebhookEvent, event_id):
        return Response(status_code=200)  # already processed (replayed webhook)

    entity = (event.get("payload", {}).get("payment") or {}).get("entity") or {}
    rp_order_id = entity.get("order_id")
    payment_row = (
        db.query(Payment).filter(Payment.provider_order_id == rp_order_id).first() if rp_order_id else None
    )
    if payment_row is not None:
        order = db.get(Order, payment_row.order_id)
        if event_type in ("payment.captured", "order.paid") and entity.get("status") == "captured":
            if int(entity.get("amount", -1)) == order.total:
                applied = orders.mark_paid(db, order, provider="razorpay", provider_order_id=rp_order_id,
                                           provider_payment_id=entity["id"], amount=int(entity["amount"]),
                                           raw=entity)
                if applied:
                    background.add_task(notifications.order_placed, orders.get_order_full(db, order.id))
            else:
                log.error("Webhook amount mismatch for %s", order.order_number)
        elif event_type == "payment.failed":
            orders.record_failed_attempt(db, order, provider="razorpay", provider_payment_id=entity.get("id"),
                                         provider_order_id=rp_order_id,
                                         reason=entity.get("error_description") or "failed")
    db.add(WebhookEvent(event_id=event_id[:80], event_type=event_type[:60]))
    try:
        db.commit()
    except IntegrityError:
        db.rollback()  # the same event processed concurrently
    return Response(status_code=200)
