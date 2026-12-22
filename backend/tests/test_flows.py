"""Integration tests through the HTTP API against a real PostgreSQL database."""

import hashlib
import hmac
import io
import json
import threading
from datetime import UTC, datetime, timedelta

from PIL import Image

from app.config import get_settings
from app.models import Coupon, Order, Payment, ProductVariant
from app.services import orders as order_service
from tests.conftest import CHECKOUT, make_client


def _checkout(client, **overrides):
    cart = client.get("/api/cart").json()
    body = {**CHECKOUT, "expected_total": cart["total"], **overrides}
    return client.post("/api/checkout", json=body)


def _stock(db, variant_id):
    db.expire_all()
    return db.get(ProductVariant, variant_id).stock


# ---------------------------------------------------------------- serviceability
def test_serviceability_endpoint(client, catalog):
    ok = client.get("/api/serviceability/500072").json()
    assert ok["serviceable"] and ok["min_days"] == 2 and "2-4 days" in ok["message"]
    assert client.get("/api/serviceability/110001").json()["serviceable"] is False  # disabled
    unknown = client.get("/api/serviceability/999999").json()
    assert unknown["valid_format"] and not unknown["serviceable"]  # unknown is NOT serviceable
    assert client.get("/api/serviceability/12ab").json()["valid_format"] is False


# ---------------------------------------------------------------- cart
def test_cart_totals_and_free_delivery(client, catalog):
    r = client.post("/api/cart/items", json={"variant_id": catalog["jhumka"], "quantity": 1})
    cart = r.json()
    assert cart["subtotal"] == 60000 and cart["delivery_fee"] == 5000 and cart["total"] == 65000
    assert cart["amount_to_free_delivery"] == 40000

    cart = client.patch(f"/api/cart/items/{catalog['jhumka']}", json={"quantity": 2}).json()
    assert cart["subtotal"] == 120000 and cart["delivery_fee"] == 0 and cart["free_delivery"]
    assert cart["total"] == 120000

    cart = client.delete(f"/api/cart/items/{catalog['jhumka']}").json()
    assert cart["lines"] == [] and cart["total"] == 0


def test_coupon_can_drop_below_free_delivery_threshold(client, db, catalog):
    db.add(Coupon(code="SAVE300", discount_type="fixed", value=30000))
    db.commit()
    client.post("/api/cart/items", json={"variant_id": catalog["jhumka"], "quantity": 2})  # ₹1,200
    cart = client.post("/api/cart/coupon", json={"code": "save300"}).json()
    # eligible subtotal = 1200 - 300 = 900 < 1000 -> delivery fee applies
    assert cart["discount"] == 30000 and cart["delivery_fee"] == 5000 and cart["total"] == 95000


def test_cannot_add_more_than_stock(client, catalog):
    r = client.post("/api/cart/items", json={"variant_id": catalog["studs"], "quantity": 2})
    assert r.status_code == 409 and "Only 1" in r.json()["detail"]


def test_client_cannot_set_price(client, catalog):
    r = client.post("/api/cart/items", json={"variant_id": catalog["jhumka"], "quantity": 1, "price": 1,
                                              "unit_price": 1})
    assert r.json()["lines"][0]["unit_price"] == 60000


def test_csrf_required(client, catalog):
    r = client.post("/api/cart/items", json={"variant_id": catalog["jhumka"]}, headers={"X-CSRF-Token": "forged"})
    assert r.status_code == 403
    r = client.post("/api/cart/items", json={"variant_id": catalog["jhumka"]}, headers={"X-CSRF-Token": ""})
    assert r.status_code == 403


# ---------------------------------------------------------------- checkout & payments
def test_checkout_blocked_for_unserviceable_pin(client, db, catalog):
    client.post("/api/cart/items", json={"variant_id": catalog["jhumka"], "quantity": 1})
    for pin in ("110001", "999999"):
        r = _checkout(client, pincode=pin)
        assert r.status_code == 409 and "do not deliver" in r.json()["detail"]
    assert _stock(db, catalog["jhumka"]) == 5  # nothing reserved


def test_checkout_refuses_changed_total(client, catalog):
    client.post("/api/cart/items", json={"variant_id": catalog["jhumka"], "quantity": 1})
    r = client.post("/api/checkout", json={**CHECKOUT, "expected_total": 100})
    assert r.status_code == 409 and "changed" in r.json()["detail"]


def test_online_order_happy_path_and_duplicate_callback(client, db, catalog):
    client.post("/api/cart/items", json={"variant_id": catalog["jhumka"], "quantity": 2})
    r = _checkout(client)
    assert r.status_code == 201, r.text
    data = r.json()
    assert data["status"] == "pending_payment" and data["payment"]["amount"] == 120000
    assert _stock(db, catalog["jhumka"]) == 3  # reserved
    assert client.get("/api/cart").json()["lines"] == []  # cart emptied

    body = {"order_number": data["order_number"], "access_token": data["access_token"], "outcome": "success"}
    assert client.post("/api/payments/fake", json=body).json()["status"] == "placed"
    # Duplicate success callback must not double-process
    assert client.post("/api/payments/fake", json=body).json()["status"] == "placed"
    db.expire_all()
    order = db.query(Order).one()
    assert order.payment_status == "paid"
    assert len([p for p in order.payments if p.status == "paid"]) == 1
    assert _stock(db, catalog["jhumka"]) == 3  # not decremented twice

    view = client.get(f"/api/orders/{data['order_number']}?t={data['access_token']}")
    assert view.status_code == 200 and view.json()["total"] == 120000
    # Another visitor without the token cannot see it
    assert make_client().get(f"/api/orders/{data['order_number']}").status_code == 404
    assert make_client().get(f"/api/orders/{data['order_number']}?t=wrong").status_code == 404


def test_failed_payment_keeps_order_payable_then_expires_and_releases_stock(client, db, catalog):
    client.post("/api/cart/items", json={"variant_id": catalog["jhumka"], "quantity": 1})
    data = _checkout(client).json()
    r = client.post("/api/payments/fake", json={"order_number": data["order_number"],
                                                "access_token": data["access_token"], "outcome": "failure"})
    assert r.json()["status"] == "pending_payment"
    assert _stock(db, catalog["jhumka"]) == 4

    expired = order_service.expire_unpaid(db, now=datetime.now(UTC) + timedelta(hours=2))
    db.commit()
    assert [o.order_number for o in expired] == [data["order_number"]]
    assert _stock(db, catalog["jhumka"]) == 5  # released
    # Running expiry again is a no-op (idempotent)
    assert order_service.expire_unpaid(db, now=datetime.now(UTC) + timedelta(hours=3)) == []
    assert _stock(db, catalog["jhumka"]) == 5


def test_concurrent_purchase_of_last_unit(db, catalog):
    """Two shoppers check out the last unit at the same time: exactly one succeeds."""
    clients = [make_client(), make_client()]
    for c in clients:
        assert c.post("/api/cart/items", json={"variant_id": catalog["studs"], "quantity": 1}).status_code == 200
    totals = [c.get("/api/cart").json()["total"] for c in clients]
    results = [None, None]
    barrier = threading.Barrier(2)

    def run(i):
        barrier.wait()
        results[i] = clients[i].post("/api/checkout", json={**CHECKOUT, "expected_total": totals[i]}).status_code

    threads = [threading.Thread(target=run, args=(i,)) for i in range(2)]
    [t.start() for t in threads]
    [t.join() for t in threads]
    assert sorted(results) == [201, 409]
    assert _stock(db, catalog["studs"]) == 0


def test_coupon_usage_limit_enforced_at_order_time(client, db, catalog):
    db.add(Coupon(code="ONCE", discount_type="fixed", value=1000, usage_limit=1))
    db.commit()
    client.post("/api/cart/items", json={"variant_id": catalog["jhumka"], "quantity": 1})
    client.post("/api/cart/coupon", json={"code": "ONCE"})
    assert _checkout(client).status_code == 201

    other = make_client()
    other.post("/api/cart/items", json={"variant_id": catalog["jhumka"], "quantity": 1})
    assert other.post("/api/cart/coupon", json={"code": "ONCE"}).status_code == 400


def test_cod_disabled_by_default(client, catalog):
    client.post("/api/cart/items", json={"variant_id": catalog["jhumka"], "quantity": 1})
    r = _checkout(client, payment_method="cod")
    assert r.status_code == 409 and "Cash on Delivery" in r.json()["detail"]


def test_guest_cart_merges_into_account_on_register(client, db, catalog):
    client.post("/api/cart/items", json={"variant_id": catalog["jhumka"], "quantity": 1})
    r = client.post("/api/auth/register", json={"full_name": "Asha", "email": "asha@example.com",
                                                 "phone": "+91 98765 43210", "password": "longpassword1"})
    assert r.status_code == 201 and r.json()["phone"] == "9876543210"
    assert client.get("/api/cart").json()["item_count"] == 1
    _checkout(client)
    assert len(client.get("/api/orders").json()) == 1


# ---------------------------------------------------------------- razorpay webhook (offline; signed locally)
def test_razorpay_webhook_marks_paid_and_ignores_replay(client, db, catalog, monkeypatch):
    s = get_settings()
    monkeypatch.setattr(s, "razorpay_webhook_secret", "whsec_test")
    client.post("/api/cart/items", json={"variant_id": catalog["jhumka"], "quantity": 1})
    data = _checkout(client).json()
    order = db.query(Order).filter_by(order_number=data["order_number"]).one()
    db.add(Payment(order_id=order.id, provider="razorpay", provider_order_id="order_T1", amount=order.total,
                   status="created"))
    db.commit()

    event = {"event": "payment.captured", "created_at": 1, "payload": {"payment": {"entity": {
        "id": "pay_T1", "order_id": "order_T1", "amount": order.total, "status": "captured"}}}}
    raw = json.dumps(event).encode()
    sig = hmac.new(b"whsec_test", raw, hashlib.sha256).hexdigest()
    headers = {"X-Razorpay-Signature": sig, "X-Razorpay-Event-Id": "evt_1", "Content-Type": "application/json"}

    bad = client.post("/api/payments/razorpay/webhook", content=raw,
                      headers={**headers, "X-Razorpay-Signature": "0" * 64})
    assert bad.status_code == 400
    assert client.post("/api/payments/razorpay/webhook", content=raw, headers=headers).status_code == 200
    assert client.post("/api/payments/razorpay/webhook", content=raw, headers=headers).status_code == 200
    db.expire_all()
    order = db.get(Order, order.id)
    assert order.status == "placed" and order.payment_status == "paid"
    assert db.query(Payment).filter_by(provider_payment_id="pay_T1").count() == 1


def test_webhook_amount_mismatch_not_applied(client, db, catalog, monkeypatch):
    monkeypatch.setattr(get_settings(), "razorpay_webhook_secret", "whsec_test")
    client.post("/api/cart/items", json={"variant_id": catalog["jhumka"], "quantity": 1})
    data = _checkout(client).json()
    order = db.query(Order).filter_by(order_number=data["order_number"]).one()
    db.add(Payment(order_id=order.id, provider="razorpay", provider_order_id="order_T2", amount=order.total,
                   status="created"))
    db.commit()
    raw = json.dumps({"event": "payment.captured", "payload": {"payment": {"entity": {
        "id": "pay_T2", "order_id": "order_T2", "amount": 100, "status": "captured"}}}}).encode()
    sig = hmac.new(b"whsec_test", raw, hashlib.sha256).hexdigest()
    client.post("/api/payments/razorpay/webhook", content=raw,
                headers={"X-Razorpay-Signature": sig, "X-Razorpay-Event-Id": "evt_2"})
    db.expire_all()
    assert db.get(Order, order.id).status == "pending_payment"


# ---------------------------------------------------------------- admin
def test_admin_requires_admin_role(client, catalog):
    assert client.get("/api/admin/dashboard").status_code == 401
    client.post("/api/auth/register", json={"full_name": "Cust", "email": "c@example.com",
                                             "phone": "9876543210", "password": "longpassword1"})
    assert client.get("/api/admin/dashboard").status_code == 403


def test_admin_order_lifecycle_cancel_restores_stock_and_refund(admin_client, client, db, catalog):
    client.post("/api/cart/items", json={"variant_id": catalog["jhumka"], "quantity": 2})
    data = _checkout(client).json()
    client.post("/api/payments/fake", json={"order_number": data["order_number"],
                                            "access_token": data["access_token"], "outcome": "success"})
    order_id = db.query(Order).one().id
    assert _stock(db, catalog["jhumka"]) == 3

    r = client.post(f"/api/orders/{data['order_number']}/cancel-request?t={data['access_token']}",
                    json={"reason": "Ordered by mistake"})
    assert r.status_code == 200 and r.json()["cancellation_requested"]

    # Invalid transition is refused
    bad = admin_client.post(f"/api/admin/orders/{order_id}/status", json={"status": "delivered"})
    assert bad.status_code == 409

    r = admin_client.post(f"/api/admin/orders/{order_id}/status", json={"status": "cancelled", "note": "Approved"})
    assert r.status_code == 200 and r.json()["status"] == "cancelled"
    assert _stock(db, catalog["jhumka"]) == 5  # restored

    r = admin_client.post(f"/api/admin/orders/{order_id}/refund", json={})
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "refunded" and body["payment_status"] == "refunded"
    # Second refund is refused
    assert admin_client.post(f"/api/admin/orders/{order_id}/refund", json={}).status_code == 409

    dash = admin_client.get("/api/admin/dashboard").json()
    assert dash["counts"]["cancelled"] == 0 and dash["total"]["orders"] == 0  # refunded is not a sale


def test_admin_product_crud_and_image_validation(admin_client, catalog):
    payload = {"name": "Pearl Necklace", "category_id": catalog["cat"].id, "description": "Nice",
               "variants": [{"sku": "pn-1", "regular_price": 99900, "sale_price": 79900, "stock": 4}]}
    r = admin_client.post("/api/admin/products", json=payload)
    assert r.status_code == 201, r.text
    prod = r.json()
    assert prod["slug"] == "pearl-necklace" and prod["variants"][0]["sku"] == "PN-1"

    dup = admin_client.post("/api/admin/products", json={**payload, "name": "Other"})
    assert dup.status_code == 409  # duplicate SKU

    bad_sale = {**payload, "variants": [{"sku": "x", "regular_price": 100, "sale_price": 200, "stock": 1}]}
    assert admin_client.post("/api/admin/products", json=bad_sale).status_code == 422

    fake = ("evil.jpg", b"<?php echo 'x'; ?>", "image/jpeg")
    assert admin_client.post(f"/api/admin/products/{prod['id']}/images", files=[("files", fake)]).status_code == 400

    buf = io.BytesIO()
    Image.new("RGB", (40, 40), "red").save(buf, "PNG")
    r = admin_client.post(f"/api/admin/products/{prod['id']}/images",
                          files=[("files", ("ok.png", buf.getvalue(), "image/png"))])
    assert r.status_code == 200 and r.json()["images"][0]["url"].endswith(".webp")

    # A batch with one bad file is rejected whole: nothing recorded, no stray files on disk
    media_dir = get_settings().media_dir / "products"
    before = set(media_dir.iterdir())
    r = admin_client.post(f"/api/admin/products/{prod['id']}/images",
                          files=[("files", ("a.png", buf.getvalue(), "image/png")), ("files", fake)])
    assert r.status_code == 400
    assert len(admin_client.get(f"/api/admin/products/{prod['id']}").json()["images"]) == 1
    assert set(media_dir.iterdir()) == before

    # Deactivate -> hidden from storefront
    admin_client.patch(f"/api/admin/products/{prod['id']}/active?active=false")
    assert admin_client.get("/api/products/pearl-necklace").status_code == 404
    assert admin_client.delete(f"/api/admin/products/{prod['id']}").status_code == 204


def test_inactive_category_hides_products(admin_client, client, catalog):
    assert client.get("/api/products").json()["total"] == 2
    cat = catalog["cat"]
    admin_client.put(f"/api/admin/categories/{cat.id}", json={"name": cat.name, "slug": cat.slug, "is_active": False})
    assert client.get("/api/products").json()["total"] == 0
    r = client.post("/api/cart/items", json={"variant_id": catalog["jhumka"], "quantity": 1})
    assert r.status_code == 404


def test_pincode_admin_and_csv_import(admin_client, client):
    csv_body = ("pincode,area,is_active,min_days,max_days,cod_allowed\n"
                "500001,Abids,yes,1,2,yes\n"
                "012345,Bad,yes,,,\n"
                "500002,Koti,no,,,no\n"
                "500003,X,yes,5,2,no\n")
    r = admin_client.post("/api/admin/pincodes/import", files={"file": ("pins.csv", csv_body, "text/csv")})
    rep = r.json()
    assert rep["created"] == 2 and rep["error_count"] == 2
    assert client.get("/api/serviceability/500001").json()["serviceable"]
    assert not client.get("/api/serviceability/500002").json()["serviceable"]  # imported as inactive

    admin_client.post("/api/admin/pincodes/bulk", json={"pincodes": ["500002"], "action": "enable"})
    assert client.get("/api/serviceability/500002").json()["serviceable"]
    assert admin_client.post("/api/admin/pincodes", json={"pincode": "500001"}).status_code == 409
    assert admin_client.delete("/api/admin/pincodes/500001").status_code == 204
    assert not client.get("/api/serviceability/500001").json()["serviceable"]


def test_admin_can_change_delivery_settings(admin_client, client, catalog):
    admin_client.put("/api/admin/settings", json={"delivery_fee": 7900, "free_delivery_threshold": 150000})
    cart = client.post("/api/cart/items", json={"variant_id": catalog["jhumka"], "quantity": 2}).json()
    assert cart["subtotal"] == 120000 and cart["delivery_fee"] == 7900  # 1200 < new 1500 threshold


def test_login_rate_limited(client, db):
    for _ in range(5):
        client.post("/api/auth/login", json={"email": "x@example.com", "password": "wrong"})
    assert client.post("/api/auth/login", json={"email": "x@example.com", "password": "wrong"}).status_code == 429


def test_admin_analytics_matches_dashboard_and_reports_abandoned_carts(admin_client, client, catalog):
    from app.seed_orders import seed_orders

    seed_orders(days=14, customers=5)
    a = admin_client.get("/api/admin/analytics?days=14").json()
    dash = admin_client.get("/api/admin/dashboard?days=14").json()
    assert a["kpis"]["sales"] == dash["period"]["sales"] and a["kpis"]["orders"] == dash["period"]["orders"]
    assert sum(d["sales"] for d in a["daily"]) == a["kpis"]["sales"]
    assert a["kpis"]["new_customers"] + a["kpis"]["returning_customers"] == a["kpis"]["customers"]
    assert sum(h["orders"] for h in a["hours"]) == a["kpis"]["orders"]
    assert a["top_products"] and a["categories"][0]["name"] == "Earrings"
    assert a["abandoned"]["count"] > 0 and a["abandoned"]["value"] > 0
    assert admin_client.get("/api/admin/analytics?days=3").status_code == 422
    assert client.get("/api/admin/analytics").status_code == 401


def test_admin_product_analytics_ranks_best_sellers_and_flags_stock(admin_client, catalog):
    from app.seed_orders import seed_orders

    seed_orders(days=14, customers=5)
    r = admin_client.get("/api/admin/analytics/products?days=14")
    assert r.status_code == 200
    body = r.json()
    rows = body["products"]
    assert [p["units"] for p in rows] == sorted((p["units"] for p in rows), reverse=True)
    assert body["totals"]["units"] == sum(p["units"] for p in rows)
    sold = [p for p in rows if p["units"]]
    assert sold and all(len(p["daily"]) == 14 and sum(p["daily"]) == p["units"] for p in sold)
    assert all(p["daily"] == [] for p in rows if not p["units"])
    insights = admin_client.get("/api/admin/analytics?days=14").json()["insights"]
    assert any("Best seller" in i["text"] for i in insights)


def test_seed_orders_reset_removes_demo_data_and_can_reseed(db, catalog):
    from app.models import Cart
    from app.seed_orders import reset_orders, seed_orders

    seed_orders(days=7, customers=4)
    assert db.query(Order).count() > 0 and db.query(Payment).count() > 0
    reset_orders()
    db.expire_all()
    assert db.query(Order).count() == 0 and db.query(Payment).count() == 0 and db.query(Cart).count() == 0
    seed_orders(days=7, customers=4)
    assert db.query(Order).count() > 0
