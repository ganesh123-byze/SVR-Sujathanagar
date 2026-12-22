"""Unit tests for pure business rules: delivery charge, coupons, PIN format, signatures."""

import hashlib
import hmac
from datetime import UTC, datetime, timedelta

import pytest

from app.models import Coupon
from app.services import coupons, payments, serviceability
from app.services.delivery import calculate_delivery

FEE, THRESHOLD = 5000, 100000  # ₹50, ₹1,000


@pytest.mark.parametrize(
    ("subtotal", "fee", "free"),
    [
        (99900, 5000, False),   # ₹999   -> ₹50
        (100000, 0, True),      # ₹1,000 -> free (boundary is inclusive)
        (150000, 0, True),      # ₹1,500 -> free
        (1, 5000, False),
        (0, 0, False),          # empty cart -> no delivery fee
    ],
)
def test_delivery_rule(subtotal, fee, free):
    charge = calculate_delivery(subtotal, FEE, THRESHOLD)
    assert charge.fee == fee
    assert charge.is_free is free


def test_delivery_amount_to_free():
    assert calculate_delivery(99900, FEE, THRESHOLD).amount_to_free == 100
    assert calculate_delivery(120000, FEE, THRESHOLD).amount_to_free == 0


def test_delivery_configurable_values():
    assert calculate_delivery(149900, fee=7900, threshold=150000).fee == 7900
    assert calculate_delivery(150000, fee=7900, threshold=150000).fee == 0


def test_delivery_rejects_negative():
    with pytest.raises(ValueError):
        calculate_delivery(-1, FEE, THRESHOLD)


@pytest.mark.parametrize("pin,ok", [("500072", True), ("050072", False), ("50007", False), ("5000721", False),
                                    ("50a072", False), ("", False), (None, False), (" 500072", False)])
def test_pin_format(pin, ok):
    assert serviceability.is_valid_format(pin) is ok


def test_percent_coupon_capped():
    c = Coupon(code="X", discount_type="percent", value=10, max_discount=20000, min_order=0)
    assert coupons.compute_discount(c, 100000) == 10000  # 10% of ₹1,000
    assert coupons.compute_discount(c, 500000) == 20000  # capped at ₹200


def test_fixed_coupon_never_exceeds_subtotal():
    c = Coupon(code="X", discount_type="fixed", value=50000, min_order=0)
    assert coupons.compute_discount(c, 30000) == 30000


def test_coupon_validation(db):
    now = datetime.now(UTC)
    db.add_all([
        Coupon(code="MIN", discount_type="fixed", value=100, min_order=50000),
        Coupon(code="OLD", discount_type="fixed", value=100, expires_at=now - timedelta(days=1)),
        Coupon(code="SOON", discount_type="fixed", value=100, starts_at=now + timedelta(days=1)),
        Coupon(code="USED", discount_type="fixed", value=100, usage_limit=2, used_count=2),
        Coupon(code="OFF", discount_type="fixed", value=100, is_active=False),
        Coupon(code="OK", discount_type="percent", value=10),
    ])
    db.commit()
    for code, msg in [("MIN", "more"), ("OLD", "expired"), ("SOON", "not active"), ("USED", "limit"),
                      ("OFF", "not valid"), ("NOPE", "not valid")]:
        with pytest.raises(coupons.CouponError, match=msg):
            coupons.validate(db, code, 40000)
    assert coupons.validate(db, " ok ", 40000).discount == 4000  # case/space-insensitive


def test_razorpay_checkout_signature():
    secret = "test_secret"
    sig = hmac.new(secret.encode(), b"order_ABC|pay_XYZ", hashlib.sha256).hexdigest()
    assert payments.verify_checkout_signature("order_ABC", "pay_XYZ", sig, key_secret=secret)
    assert not payments.verify_checkout_signature("order_ABC", "pay_OTHER", sig, key_secret=secret)
    assert not payments.verify_checkout_signature("order_ABC", "pay_XYZ", sig, key_secret="wrong")
    assert not payments.verify_checkout_signature("order_ABC", "pay_XYZ", "", key_secret=secret)


def test_razorpay_webhook_signature():
    body = b'{"event":"payment.captured"}'
    sig = hmac.new(b"whsec", body, hashlib.sha256).hexdigest()
    assert payments.verify_webhook_signature(body, sig, webhook_secret="whsec")
    assert not payments.verify_webhook_signature(body + b" ", sig, webhook_secret="whsec")
    assert not payments.verify_webhook_signature(body, sig, webhook_secret="")
