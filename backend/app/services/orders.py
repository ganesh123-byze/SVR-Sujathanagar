"""Order lifecycle: creation, stock reservation, payment outcome, status changes, cancellation.

Inventory rules
---------------
* Stock is **reserved (decremented) when the order is created**, inside a transaction that
  holds ``SELECT ... FOR UPDATE`` locks on the variant rows. Two customers buying the last
  unit at the same moment are serialised by PostgreSQL; the second one gets "only 0 left".
* If an online payment is not completed within ``payment_hold_minutes`` the order moves to
  ``payment_failed`` and the stock is released.
* Cancelling an order before dispatch releases stock. A return restores stock only when the
  admin confirms the item is resellable (``restock=True``).
* ``Order.stock_released`` makes release idempotent, so stock is never restored twice.
"""

import secrets
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.config import get_settings
from app.models import (
    Cart,
    Coupon,
    Order,
    OrderItem,
    OrderStatus,
    OrderStatusHistory,
    Payment,
    PaymentStatus,
    ProductVariant,
)
from app.services import pricing, serviceability, store_settings

S = OrderStatus

# Statuses an admin may move an order to, from each status.
ADMIN_TRANSITIONS: dict[str, set[str]] = {
    S.pending_payment: {S.cancelled},
    S.payment_failed: set(),
    S.placed: {S.confirmed, S.processing, S.packed, S.cancelled},
    S.confirmed: {S.processing, S.packed, S.cancelled},
    S.processing: {S.packed, S.cancelled},
    S.packed: {S.shipped, S.cancelled},
    S.shipped: {S.out_for_delivery, S.delivered, S.returned},
    S.out_for_delivery: {S.delivered, S.returned},
    S.delivered: {S.return_requested, S.returned},
    S.return_requested: {S.returned, S.delivered},
    S.returned: {S.refunded},
    S.cancelled: {S.refunded},
    S.refunded: set(),
}

# Before dispatch: customer may request cancellation, stock is released on cancel.
PRE_DISPATCH = {S.pending_payment, S.placed, S.confirmed, S.processing, S.packed}
CUSTOMER_CANCELLABLE = {S.placed, S.confirmed, S.processing}
# Counted as a real sale in reports.
SALE_STATUSES = {
    S.placed, S.confirmed, S.processing, S.packed, S.shipped, S.out_for_delivery, S.delivered, S.return_requested
}


class OrderError(ValueError):
    pass


@dataclass
class CustomerDetails:
    customer_name: str
    email: str
    phone: str
    address_line1: str
    address_line2: str
    city: str
    state: str
    pincode: str
    landmark: str = ""
    customer_note: str = ""


def _record(order: Order, to_status: str, note: str = "", actor: str = "system") -> None:
    order.history.append(
        OrderStatusHistory(from_status=order.status, to_status=to_status, note=note, actor=actor)
    )
    order.status = to_status


def create_order(
    db: Session,
    cart: Cart,
    details: CustomerDetails,
    payment_method: str,
    user_id: int | None,
) -> Order:
    """Create an order from a cart. Caller must commit. Raises OrderError on any problem."""
    if not cart.items:
        raise OrderError("Your cart is empty.")

    # 1. Delivery must be available to this PIN code (re-checked at order time, SRS §5.1).
    svc = serviceability.check(db, details.pincode)
    if not svc.serviceable:
        raise OrderError(svc.message)

    settings = store_settings.get_all(db)
    if payment_method == "cod":
        if not settings["cod_enabled"]:
            raise OrderError("Cash on Delivery is not available.")
        if not svc.cod_allowed:
            raise OrderError("Cash on Delivery is not available for this PIN code.")
    elif payment_method != "online":
        raise OrderError("Please choose a valid payment method.")

    # 2. Lock the variant rows in a consistent order (by id) to avoid deadlocks.
    qty_by_variant = {item.variant_id: item.quantity for item in cart.items}
    variants = (
        db.execute(
            select(ProductVariant)
            .where(ProductVariant.id.in_(qty_by_variant))
            .order_by(ProductVariant.id)
            .with_for_update()
        )
        .scalars()
        .all()
    )
    for v in variants:
        db.refresh(v)  # make sure we price/check against the locked, current row
    items = [(v, qty_by_variant[v.id]) for v in variants]

    # 3. Price everything on the server, with the coupon row locked for usage-limit safety.
    quote = pricing.build_quote(db, items, cart.coupon_code, lock_coupon=True)
    if quote.issues:
        raise OrderError(" ".join(quote.issues))
    if cart.coupon_code and quote.coupon_error:
        raise OrderError(quote.coupon_error)
    if payment_method == "cod" and quote.total > int(settings["cod_max_order"]):
        raise OrderError("Cash on Delivery is not available for this order value.")

    # 4. Reserve stock.
    for line in quote.lines:
        line.variant.stock -= line.quantity

    if quote.coupon_code:
        coupon = db.query(Coupon).filter(Coupon.code == quote.coupon_code).one()
        coupon.used_count += 1

    is_cod = payment_method == "cod"
    order = Order(
        order_number="PENDING",
        access_token=secrets.token_urlsafe(32),
        user_id=user_id,
        status=S.placed.value if is_cod else S.pending_payment.value,
        payment_status=PaymentStatus.cod_pending.value if is_cod else PaymentStatus.pending.value,
        payment_method=payment_method,
        subtotal=quote.subtotal,
        discount=quote.discount,
        delivery_fee=quote.delivery_fee,
        total=quote.total,
        coupon_code=quote.coupon_code,
        payment_expires_at=None
        if is_cod
        else datetime.now(UTC) + timedelta(minutes=get_settings().payment_hold_minutes),
        **details.__dict__,
    )
    for line in quote.lines:
        v = line.variant
        order.items.append(
            OrderItem(
                variant_id=v.id,
                product_id=v.product_id,
                product_name=v.product.name,
                variant_label=v.label,
                sku=v.sku,
                image_url=v.product.images[0].url if v.product.images else None,
                unit_price=line.unit_price,
                quantity=line.quantity,
                line_total=line.line_total,
            )
        )
    order.history.append(OrderStatusHistory(from_status=None, to_status=order.status, note="Order created"))
    db.add(order)
    db.flush()
    order.order_number = f"SVR{10000 + order.id}"

    # 5. Empty the cart (the order now owns the reservation).
    cart.items.clear()
    cart.coupon_code = None
    db.flush()
    return order


def load_order_for_update(db: Session, order_id: int) -> Order:
    order = db.execute(
        select(Order).where(Order.id == order_id).with_for_update()
    ).scalar_one()
    db.refresh(order)
    return order


def release_stock(db: Session, order: Order) -> bool:
    """Return reserved units to stock. Idempotent."""
    if order.stock_released:
        return False
    variant_ids = sorted(i.variant_id for i in order.items if i.variant_id)
    locked = {
        v.id: v
        for v in db.execute(
            select(ProductVariant).where(ProductVariant.id.in_(variant_ids)).order_by(ProductVariant.id).with_for_update()
        ).scalars()
    }
    for item in order.items:
        if item.variant_id in locked:
            locked[item.variant_id].stock += item.quantity
    order.stock_released = True
    return True


def _release_coupon(db: Session, order: Order) -> None:
    if order.coupon_code:
        coupon = db.query(Coupon).filter(Coupon.code == order.coupon_code).with_for_update().one_or_none()
        if coupon and coupon.used_count > 0:
            coupon.used_count -= 1


def mark_paid(
    db: Session, order: Order, *, provider: str, provider_order_id: str | None, provider_payment_id: str,
    amount: int, raw: dict | None = None,
) -> bool:
    """Apply a verified successful payment. Returns False if already applied (duplicate callback)."""
    order = load_order_for_update(db, order.id)
    existing = db.query(Payment).filter(Payment.provider_payment_id == provider_payment_id).one_or_none()
    if existing is not None and existing.status == "paid":
        return False
    if amount != order.total:
        raise OrderError(f"Paid amount {amount} does not match order total {order.total}")

    payment = existing or Payment(order_id=order.id, provider=provider, provider_payment_id=provider_payment_id)
    payment.provider_order_id = provider_order_id
    payment.amount = amount
    payment.status = "paid"
    payment.raw = raw
    if existing is None:
        db.add(payment)

    if order.payment_status == PaymentStatus.paid.value:
        # A second, different successful payment for an already-paid order. Record it so the
        # owner can refund it; never double-process the order.
        payment.status = "paid_duplicate"
        _record(order, order.status, note=f"Duplicate payment {provider_payment_id} received — refund required")
        db.flush()
        return False

    order.payment_status = PaymentStatus.paid.value
    order.payment_expires_at = None
    if order.status == S.pending_payment.value:
        _record(order, S.placed.value, note=f"Payment {provider_payment_id} confirmed")
    elif order.status == S.payment_failed.value:
        # Payment arrived after the hold expired. Try to re-reserve stock; otherwise flag for refund.
        try:
            _rereserve(db, order)
            _record(order, S.placed.value, note=f"Late payment {provider_payment_id} confirmed; stock re-reserved")
        except OrderError as exc:
            _record(order, S.cancelled.value, note=f"Late payment received but {exc} — refund required")
    db.flush()
    return True


def _rereserve(db: Session, order: Order) -> None:
    ids = sorted(i.variant_id for i in order.items if i.variant_id)
    locked = {
        v.id: v
        for v in db.execute(
            select(ProductVariant).where(ProductVariant.id.in_(ids)).order_by(ProductVariant.id).with_for_update()
        ).scalars()
    }
    for item in order.items:
        v = locked.get(item.variant_id)
        if v is None or v.stock < item.quantity:
            raise OrderError("stock is no longer available")
    for item in order.items:
        locked[item.variant_id].stock -= item.quantity
    order.stock_released = False


def record_failed_attempt(db: Session, order: Order, *, provider: str, provider_payment_id: str | None,
                          provider_order_id: str | None, reason: str, raw: dict | None = None) -> None:
    """A failed/cancelled payment attempt. The order stays payable until its hold expires."""
    if provider_payment_id:
        if db.query(Payment).filter(Payment.provider_payment_id == provider_payment_id).one_or_none():
            return
    db.add(
        Payment(
            order_id=order.id, provider=provider, provider_order_id=provider_order_id,
            provider_payment_id=provider_payment_id, amount=order.total, status="failed",
            raw={"reason": reason, **(raw or {})},
        )
    )
    db.flush()


def expire_unpaid(db: Session, now: datetime | None = None) -> list[Order]:
    """Move online orders whose payment window passed to payment_failed and release stock."""
    now = now or datetime.now(UTC)
    ids = db.scalars(
        select(Order.id).where(Order.status == S.pending_payment.value, Order.payment_expires_at < now)
    ).all()
    expired = []
    for order_id in ids:
        order = load_order_for_update(db, order_id)
        if order.status != S.pending_payment.value:
            continue
        release_stock(db, order)
        _release_coupon(db, order)
        order.payment_status = PaymentStatus.failed.value
        _record(order, S.payment_failed.value, note="Payment not completed in time; stock released")
        expired.append(order)
    db.flush()
    return expired


def change_status(db: Session, order: Order, new_status: str, *, actor: str, note: str = "",
                  restock: bool = False) -> None:
    order = load_order_for_update(db, order.id)
    try:
        target = S(new_status)
    except ValueError as exc:
        raise OrderError("Unknown status") from exc
    current = S(order.status)
    if target not in ADMIN_TRANSITIONS[current]:
        raise OrderError(f"Cannot change status from '{current.value}' to '{target.value}'.")
    if (
        target == S.refunded
        and order.payment_method == "online"
        and order.payment_status != PaymentStatus.refunded.value
    ):
        raise OrderError("Issue the refund first; the order becomes 'refunded' automatically.")

    if target == S.cancelled:
        if current in PRE_DISPATCH:
            release_stock(db, order)
        _release_coupon(db, order)
        order.cancellation_requested = False
    if target == S.returned and restock:
        release_stock(db, order)
    if target == S.delivered and order.payment_method == "cod":
        order.payment_status = PaymentStatus.paid.value
    _record(order, target.value, note=note, actor=actor)
    db.flush()


def request_cancellation(db: Session, order: Order, reason: str) -> None:
    if S(order.status) not in CUSTOMER_CANCELLABLE:
        raise OrderError("This order can no longer be cancelled online. Please contact us.")
    if order.cancellation_requested:
        raise OrderError("A cancellation request is already pending for this order.")
    order.cancellation_requested = True
    order.cancellation_reason = reason[:300]
    order.history.append(
        OrderStatusHistory(from_status=order.status, to_status=order.status,
                           note=f"Customer requested cancellation: {reason[:200]}", actor="customer")
    )
    db.flush()


def request_return(db: Session, order: Order, reason: str, details: str) -> None:
    """Customer asks to return a delivered order; the admin then accepts or declines it."""
    if order.status != S.delivered:
        raise OrderError("A return can only be requested for a delivered order.")
    _record(order, S.return_requested, f"{reason}: {details}".strip(), "customer")


def apply_refund(db: Session, order: Order, payment: Payment, amount: int, *, actor: str,
                 provider_refund_id: str | None) -> None:
    payment.refunded_amount += amount
    full = payment.refunded_amount >= payment.amount
    payment.status = "refunded" if full else "partially_refunded"
    order.payment_status = PaymentStatus.refunded.value if full else PaymentStatus.partially_refunded.value
    note = f"Refunded ₹{amount / 100:,.2f}" + (f" (ref {provider_refund_id})" if provider_refund_id else "")
    if full and order.status in (S.cancelled.value, S.returned.value):
        _record(order, S.refunded.value, note=note, actor=actor)
    else:
        order.history.append(
            OrderStatusHistory(from_status=order.status, to_status=order.status, note=note, actor=actor)
        )
    db.flush()


def get_order_full(db: Session, order_id: int) -> Order | None:
    return db.execute(
        select(Order)
        .where(Order.id == order_id)
        .options(selectinload(Order.items), selectinload(Order.payments), selectinload(Order.history))
    ).scalar_one_or_none()
