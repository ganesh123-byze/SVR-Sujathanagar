"""Coupon validation and discount calculation."""

from dataclasses import dataclass
from datetime import UTC, datetime

from sqlalchemy.orm import Session

from app.models import Coupon, DiscountType


class CouponError(ValueError):
    pass


@dataclass(frozen=True)
class AppliedCoupon:
    code: str
    discount: int  # paise
    description: str


def normalise_code(code: str) -> str:
    return code.strip().upper()


def compute_discount(coupon: Coupon, subtotal: int) -> int:
    if coupon.discount_type == DiscountType.percent.value:
        discount = subtotal * coupon.value // 100
        if coupon.max_discount is not None:
            discount = min(discount, coupon.max_discount)
    else:
        discount = coupon.value
    return max(0, min(discount, subtotal))


def validate(db: Session, code: str, subtotal: int, *, now: datetime | None = None, lock: bool = False) -> AppliedCoupon:
    """Validate a coupon against the current merchandise subtotal (paise).

    ``lock=True`` takes a row lock, used at order placement so concurrent orders cannot
    exceed the usage limit.
    """
    now = now or datetime.now(UTC)
    q = db.query(Coupon).filter(Coupon.code == normalise_code(code))
    if lock:
        q = q.with_for_update()
    coupon = q.one_or_none()
    if coupon is None or not coupon.is_active:
        raise CouponError("This coupon code is not valid.")
    if coupon.starts_at and now < coupon.starts_at:
        raise CouponError("This coupon is not active yet.")
    if coupon.expires_at and now > coupon.expires_at:
        raise CouponError("This coupon has expired.")
    if coupon.usage_limit is not None and coupon.used_count >= coupon.usage_limit:
        raise CouponError("This coupon has reached its usage limit.")
    if subtotal < coupon.min_order:
        raise CouponError(f"Add items worth ₹{(coupon.min_order - subtotal) / 100:,.0f} more to use this coupon.")
    return AppliedCoupon(code=coupon.code, discount=compute_discount(coupon, subtotal), description=coupon.description)
