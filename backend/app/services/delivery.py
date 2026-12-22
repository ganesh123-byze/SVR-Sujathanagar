"""Delivery charge rule — the ONLY place the free-delivery calculation lives.

Business rule (SRS §5.3):
    eligible subtotal  = merchandise subtotal AFTER coupon discounts, EXCLUDING delivery fee
    eligible >= threshold  -> free delivery
    eligible <  threshold  -> configured delivery fee

Examples with defaults (fee ₹50, threshold ₹1,000):
    ₹999   -> ₹50
    ₹1,000 -> free
    ₹1,500 -> free
"""

from dataclasses import dataclass


@dataclass(frozen=True)
class DeliveryCharge:
    fee: int  # paise
    is_free: bool
    threshold: int  # paise
    amount_to_free: int  # paise still needed for free delivery (0 if already free)


def calculate_delivery(eligible_subtotal: int, fee: int, threshold: int) -> DeliveryCharge:
    if eligible_subtotal < 0 or fee < 0 or threshold < 0:
        raise ValueError("Amounts must not be negative")
    if eligible_subtotal == 0:
        # Empty cart: nothing to deliver.
        return DeliveryCharge(fee=0, is_free=False, threshold=threshold, amount_to_free=threshold)
    if eligible_subtotal >= threshold:
        return DeliveryCharge(fee=0, is_free=True, threshold=threshold, amount_to_free=0)
    return DeliveryCharge(
        fee=fee, is_free=False, threshold=threshold, amount_to_free=threshold - eligible_subtotal
    )
