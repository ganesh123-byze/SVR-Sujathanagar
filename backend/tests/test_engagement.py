"""Reviews, password reset, newsletter and their admin endpoints."""

from datetime import UTC, datetime, timedelta

from app.models import (
    NewsletterSubscriber, Order, OrderItem, PasswordResetToken, Product, Review, User,
)
from app.services import notifications
from tests.conftest import make_client

REG = {"full_name": "Priya Sharma", "email": "priya@example.com", "phone": "9876543210",
       "password": "longpassword1"}


def _register(**over) -> "object":
    c = make_client()
    r = c.post("/api/auth/register", json={**REG, **over})
    assert r.status_code == 201, r.text
    return c


def _bought(db, email: str, product_slug: str, status: str = "delivered") -> None:
    user = db.query(User).filter(User.email == email).one()
    prod = db.query(Product).filter(Product.slug == product_slug).one()
    v = prod.variants[0]
    o = Order(order_number=f"T{user.id}{prod.id}", access_token=f"tok{user.id}{prod.id}", user_id=user.id,
              status=status, payment_status="paid", payment_method="online", customer_name=user.full_name,
              email=user.email, phone="9876543210", address_line1="x", city="H", state="T", pincode="500072",
              subtotal=v.price, total=v.price)
    o.items.append(OrderItem(variant_id=v.id, product_id=prod.id, product_name=prod.name, sku=v.sku,
                             unit_price=v.price, quantity=1, line_total=v.price))
    db.add(o)
    db.commit()


# ------------------------------------------------------------------ reviews
def test_review_requires_login_and_validates_rating(client, catalog):
    assert client.post("/api/products/jhumka/reviews", json={"rating": 5}).status_code == 401
    c = _register()
    assert c.post("/api/products/jhumka/reviews", json={"rating": 6}).status_code == 422
    assert c.post("/api/products/jhumka/reviews", json={"rating": 0}).status_code == 422
    assert c.post("/api/products/nope/reviews", json={"rating": 5}).status_code == 404


def test_review_verified_flag_duplicate_and_summary(client, db, catalog):
    buyer = _register()
    _bought(db, "priya@example.com", "jhumka")
    r = buyer.post("/api/products/jhumka/reviews",
                   json={"rating": 5, "title": "  Lovely  ", "body": "Great   quality\n\n\n\nfast delivery"})
    assert r.status_code == 201, r.text
    body = r.json()
    assert body["verified_purchase"] is True and body["author_name"] == "Priya S."
    assert body["title"] == "Lovely" and body["body"] == "Great quality\n\nfast delivery"
    assert buyer.post("/api/products/jhumka/reviews", json={"rating": 1}).status_code == 409

    other = _register(email="asha@example.com", full_name="Asha")
    r2 = other.post("/api/products/jhumka/reviews", json={"rating": 3})
    assert r2.status_code == 201 and r2.json()["verified_purchase"] is False
    assert r2.json()["author_name"] == "Asha"
    # an order that is not a completed sale does not make a review "verified"
    third = _register(email="meera@example.com", full_name="Meera Rao")
    _bought(db, "meera@example.com", "jhumka", status="cancelled")
    assert third.post("/api/products/jhumka/reviews", json={"rating": 4}).json()["verified_purchase"] is False

    page = client.get("/api/products/jhumka/reviews").json()
    assert page["summary"] == {"avg": 4.0, "count": 3, "distribution": {"1": 0, "2": 0, "3": 1, "4": 1, "5": 1}}
    assert page["total"] == 3 and page["pages"] == 1 and page["can_review"] is False
    assert [i["rating"] for i in page["items"]] == [4, 3, 5]  # newest first
    assert set(page["items"][0]) == {"id", "author_name", "rating", "title", "body", "created_at", "verified_purchase"}
    assert page["my_review"] is None  # anonymous visitor

    mine = buyer.get("/api/products/jhumka/reviews").json()
    assert mine["can_review"] is False and mine["my_review"]["rating"] == 5
    fresh = _register(email="new@example.com", full_name="New Person")
    assert fresh.get("/api/products/jhumka/reviews").json()["can_review"] is True
    assert client.get("/api/products/jhumka/reviews?page_size=2&page=2").json()["items"].__len__() == 1


def test_rating_appears_on_cards_and_detail_and_hidden_reviews_are_excluded(client, db, catalog, admin_client):
    c = _register()
    c.post("/api/products/jhumka/reviews", json={"rating": 4, "body": "Nice product, good finish."})
    other = _register(email="b@example.com", full_name="Bina Das")
    other.post("/api/products/jhumka/reviews", json={"rating": 5})

    cards = {p["slug"]: p for p in client.get("/api/products").json()["items"]}
    assert cards["jhumka"]["rating_avg"] == 4.5 and cards["jhumka"]["rating_count"] == 2
    assert cards["studs"]["rating_avg"] is None and cards["studs"]["rating_count"] == 0
    detail = client.get("/api/products/jhumka").json()
    assert detail["rating_avg"] == 4.5 and detail["rating_count"] == 2

    rid = db.query(Review).filter(Review.rating == 5).one().id
    assert admin_client.post(f"/api/admin/reviews/{rid}/visibility", json={"is_visible": False}).json()["is_visible"] is False
    assert client.get("/api/products/jhumka").json()["rating_avg"] == 4.0
    assert client.get("/api/products/jhumka/reviews").json()["summary"]["count"] == 1
    # the author no longer sees their hidden review, and cannot post a second one
    assert other.get("/api/products/jhumka/reviews").json()["my_review"] is None
    assert other.post("/api/products/jhumka/reviews", json={"rating": 1}).status_code == 409


def test_featured_reviews_filters_and_shape(client, db, catalog):
    for i, (rating, body) in enumerate([(5, "Lovely earrings, great quality!"), (5, "short"), (3, "An average product overall."),
                                        (4, "Good finish and quick delivery, happy.")]):
        c = _register(email=f"u{i}@example.com", full_name=f"User{i} Last")
        assert c.post("/api/products/jhumka/reviews", json={"rating": rating, "body": body}).status_code == 201
    feats = client.get("/api/reviews/featured").json()
    assert [f["rating"] for f in feats] == [5, 4]
    assert set(feats[0]) == {"id", "author_name", "rating", "title", "body", "created_at", "verified_purchase",
                             "product_name", "product_slug"}
    assert feats[0]["product_slug"] == "jhumka" and feats[0]["product_name"] == "Jhumka"
    db.query(Review).update({Review.is_visible: False})
    db.commit()
    assert client.get("/api/reviews/featured").json() == []


# ------------------------------------------------------------------ password reset
def _capture_links(monkeypatch):
    sent = []
    monkeypatch.setattr(notifications, "password_reset", lambda email, link: sent.append((email, link)))
    return sent


def test_forgot_and_reset_password_happy_path(client, db, monkeypatch):
    sent = _capture_links(monkeypatch)
    _register()
    r = client.post("/api/auth/forgot-password", json={"email": "Priya@Example.com"})
    assert r.status_code == 200 and r.json() == {"ok": True}
    assert len(sent) == 1 and sent[0][0] == "priya@example.com"
    link = sent[0][1]
    assert "/reset-password?token=" in link
    raw = link.split("token=")[1]
    stored = db.query(PasswordResetToken).one()
    assert stored.token_hash != raw and len(stored.token_hash) == 64  # only a hash is stored

    assert client.post("/api/auth/reset-password", json={"token": raw, "new_password": "short"}).status_code == 422
    ok = client.post("/api/auth/reset-password", json={"token": raw, "new_password": "brandnewpass9"})
    assert ok.status_code == 200 and ok.json() == {"ok": True}
    assert "svr_session" not in ok.headers.get("set-cookie", "")  # does not log the visitor in
    assert make_client().post("/api/auth/login", json={"email": "priya@example.com", "password": "longpassword1"}).status_code == 401
    assert make_client().post("/api/auth/login", json={"email": "priya@example.com", "password": "brandnewpass9"}).status_code == 200
    # the link works once only
    again = client.post("/api/auth/reset-password", json={"token": raw, "new_password": "anotherpass99"})
    assert again.status_code == 400 and again.json()["detail"] == "This reset link is invalid or has expired."


def test_reset_rejects_invalid_expired_and_superseded_tokens(client, db, monkeypatch):
    sent = _capture_links(monkeypatch)
    _register()
    msg = "This reset link is invalid or has expired."
    bad = client.post("/api/auth/reset-password", json={"token": "x" * 40, "new_password": "brandnewpass9"})
    assert bad.status_code == 400 and bad.json()["detail"] == msg

    client.post("/api/auth/forgot-password", json={"email": "priya@example.com"})
    first = sent[-1][1].split("token=")[1]
    client.post("/api/auth/forgot-password", json={"email": "priya@example.com"})
    second = sent[-1][1].split("token=")[1]
    assert client.post("/api/auth/reset-password", json={"token": first, "new_password": "brandnewpass9"}).status_code == 400

    db.query(PasswordResetToken).filter(PasswordResetToken.used_at.is_(None)).update(
        {PasswordResetToken.expires_at: datetime.now(UTC) - timedelta(minutes=1)})
    db.commit()
    expired = client.post("/api/auth/reset-password", json={"token": second, "new_password": "brandnewpass9"})
    assert expired.status_code == 400 and expired.json()["detail"] == msg


def test_forgot_password_does_not_reveal_accounts_and_is_rate_limited(client, db, monkeypatch):
    sent = _capture_links(monkeypatch)
    r = client.post("/api/auth/forgot-password", json={"email": "nobody@example.com"})
    assert r.status_code == 200 and r.json() == {"ok": True} and sent == []
    assert db.query(PasswordResetToken).count() == 0
    for _ in range(4):
        assert client.post("/api/auth/forgot-password", json={"email": "nobody@example.com"}).status_code == 200
    assert client.post("/api/auth/forgot-password", json={"email": "nobody@example.com"}).status_code == 429


def test_reset_link_uses_site_url(client, db, monkeypatch):
    captured = []
    monkeypatch.setattr(notifications, "send_email", lambda to, subject, body: captured.append((to, subject, body)))
    _register()
    client.post("/api/auth/forgot-password", json={"email": "priya@example.com"})
    assert captured and captured[0][0] == "priya@example.com" and "reset-password?token=" in captured[0][2]


# ------------------------------------------------------------------ newsletter
def test_newsletter_signup_is_idempotent_and_validated(client, db):
    assert client.post("/api/newsletter", json={"email": "Fan@Example.com", "source": "footer"}).json() == {"ok": True}
    assert client.post("/api/newsletter", json={"email": "fan@example.com"}).json() == {"ok": True}
    subs = db.query(NewsletterSubscriber).all()
    assert len(subs) == 1 and subs[0].email == "fan@example.com" and subs[0].source == "footer"
    assert client.post("/api/newsletter", json={"email": "not-an-email"}).status_code == 422
    assert client.post("/api/newsletter", json={"email": "a@example.com", "source": "x" * 41}).status_code == 422


# ------------------------------------------------------------------ admin
def test_admin_review_moderation_and_subscribers(admin_client, client, db, catalog):
    a = _register()
    a.post("/api/products/jhumka/reviews", json={"rating": 2, "title": "Meh", "body": "Not great at all."})
    b = _register(email="b@example.com", full_name="Bina Das")
    b.post("/api/products/studs/reviews", json={"rating": 5})

    lst = admin_client.get("/api/admin/reviews").json()
    assert lst["total"] == 2 and lst["pages"] == 1
    row = next(i for i in lst["items"] if i["product_name"] == "Jhumka")
    assert set(row) == {"id", "product_id", "product_name", "author_name", "user_email", "rating", "title", "body",
                        "verified_purchase", "is_visible", "created_at"}
    assert row["user_email"] == "priya@example.com"

    hidden = admin_client.post(f"/api/admin/reviews/{row['id']}/visibility", json={"is_visible": False}).json()
    assert hidden["is_visible"] is False and hidden["id"] == row["id"]
    assert admin_client.get("/api/admin/reviews?status=hidden").json()["total"] == 1
    assert admin_client.get("/api/admin/reviews?status=visible").json()["total"] == 1
    assert admin_client.get("/api/admin/reviews?status=bogus").status_code == 422
    assert admin_client.delete(f"/api/admin/reviews/{row['id']}").status_code == 204
    assert admin_client.delete(f"/api/admin/reviews/{row['id']}").status_code == 404
    assert admin_client.post("/api/admin/reviews/9999/visibility", json={"is_visible": True}).status_code == 404

    client.post("/api/newsletter", json={"email": "one@example.com"})
    client.post("/api/newsletter", json={"email": "two@example.com", "source": "home"})
    subs = admin_client.get("/api/admin/subscribers").json()
    assert subs["total"] == 2 and subs["items"][0]["email"] == "two@example.com"
    assert set(subs["items"][0]) == {"id", "email", "source", "created_at"}
    assert admin_client.delete(f"/api/admin/subscribers/{subs['items'][0]['id']}").status_code == 204
    assert admin_client.get("/api/admin/subscribers").json()["total"] == 1
    assert admin_client.delete("/api/admin/subscribers/9999").status_code == 404


def test_admin_engagement_endpoints_require_admin(client, catalog):
    for path in ("/api/admin/reviews", "/api/admin/subscribers"):
        assert client.get(path).status_code == 401
    cust = _register()
    for path in ("/api/admin/reviews", "/api/admin/subscribers"):
        assert cust.get(path).status_code == 403
    assert cust.post("/api/admin/reviews/1/visibility", json={"is_visible": False}).status_code == 403
    assert cust.delete("/api/admin/reviews/1").status_code == 403


# ------------------------------------------------------------------ demo data
def test_seed_orders_creates_and_resets_reviews_and_subscribers(db, catalog):
    from app.seed_orders import reset_orders, seed_orders

    seed_orders(days=30, customers=10)
    assert db.query(Review).count() > 0 and db.query(NewsletterSubscriber).count() == 40
    assert all(1 <= r.rating <= 5 and r.verified_purchase for r in db.query(Review))
    pairs = [(r.user_id, r.product_id) for r in db.query(Review)]
    assert len(pairs) == len(set(pairs))
    reset_orders()
    db.expire_all()
    assert db.query(Review).count() == 0 and db.query(NewsletterSubscriber).count() == 0
