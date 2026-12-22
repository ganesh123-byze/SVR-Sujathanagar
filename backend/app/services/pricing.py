"""Server-side cart pricing. The browser never sends prices; it only sends variant ids and
quantities, and every total shown to the customer is computed here.

The same ``build_quote`` function is used for the cart page, the checkout page and order
creation, so the amounts can never disagree.
"""

from dataclasses import dataclass, field

from sqlalchemy.orm import Session

from app.models import ProductVariant
from app.services import coupons, delivery, store_settings


@dataclass
class QuoteLine:
    variant: ProductVariant
    quantity: int
    unit_price: int
    line_total: int
    available: bool
    issue: str | None = None


@dataclass
class Quote:
    lines: list[QuoteLine]
    subtotal: int
    discount: int
    delivery_fee: int
    free_delivery: bool
    free_delivery_threshold: int
    amount_to_free_delivery: int
    total: int
    coupon_code: str | None
    coupon_error: str | None
    issues: list[str] = field(default_factory=list)

    @property
    def can_checkout(self) -> bool:
        return bool(self.lines) and not self.issues


def variant_purchasable(variant: ProductVariant) -> bool:
    product = variant.product
    if not (variant.is_active and product.is_active):
        return False
    if product.category is not None and not product.category.is_active:
        return False
    return True


def build_quote(
    db: Session,
    items: list[tuple[ProductVariant, int]],
    coupon_code: str | None = None,
    *,
    lock_coupon: bool = False,
) -> Quote:
    lines: list[QuoteLine] = []
    issues: list[str] = []
    for variant, qty in items:
        name = variant.product.name + (f" ({variant.label})" if variant.label else "")
        available = True
        issue = None
        if not variant_purchasable(variant):
            available, issue = False, "This item is no longer available."
        elif variant.stock <= 0:
            available, issue = False, "Out of stock."
        elif qty > variant.stock:
            available, issue = False, f"Only {variant.stock} left in stock."
        if issue:
            issues.append(f"{name}: {issue}")
        unit = variant.price
        lines.append(QuoteLine(variant, qty, unit, unit * qty, available, issue))

    subtotal = sum(line.line_total for line in lines)

    discount = 0
    coupon_error = None
    applied_code = None
    if coupon_code:
        try:
            applied = coupons.validate(db, coupon_code, subtotal, lock=lock_coupon)
            discount, applied_code = applied.discount, applied.code
        except coupons.CouponError as exc:
            coupon_error = str(exc)

    settings = store_settings.get_all(db)
    eligible = subtotal - discount
    charge = delivery.calculate_delivery(
        eligible, fee=int(settings["delivery_fee"]), threshold=int(settings["free_delivery_threshold"])
    )
    return Quote(
        lines=lines,
        subtotal=subtotal,
        discount=discount,
        delivery_fee=charge.fee,
        free_delivery=charge.is_free,
        free_delivery_threshold=charge.threshold,
        amount_to_free_delivery=charge.amount_to_free,
        total=eligible + charge.fee,
        coupon_code=applied_code,
        coupon_error=coupon_error,
        issues=issues,
    )
