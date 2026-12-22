import os
import tempfile

os.environ.update(
    SVR_ENV="test",
    SVR_DATABASE_URL=os.environ.get(
        "SVR_TEST_DATABASE_URL", "postgresql+psycopg://svr:svr_dev_password@localhost:5433/svr_test"
    ),
    SVR_SEND_EMAILS="false",
    SVR_PAYMENT_PROVIDER="fake",
    SVR_MEDIA_DIR=tempfile.mkdtemp(prefix="svr-media-"),
    SVR_SECRET_KEY="test-secret-key-that-is-long-enough-1234567890",
)

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import text  # noqa: E402

from app.db import Base, SessionLocal, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.models import Category, Pincode, Product, ProductVariant, Role, User  # noqa: E402
from app.security import (
    CSRF_COOKIE, forgot_limiter, hash_password, login_limiter, newsletter_limiter, review_limiter,
)  # noqa: E402


@pytest.fixture(scope="session", autouse=True)
def _schema():
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    yield
    engine.dispose()


@pytest.fixture(autouse=True)
def _clean():
    yield
    tables = ", ".join(t.name for t in reversed(Base.metadata.sorted_tables))
    with engine.begin() as conn:
        conn.execute(text(f"TRUNCATE {tables} RESTART IDENTITY CASCADE"))
    for limiter in (login_limiter, forgot_limiter, newsletter_limiter, review_limiter):
        limiter._failures.clear()


@pytest.fixture
def db():
    s = SessionLocal()
    yield s
    s.close()


class Client(TestClient):
    """TestClient that behaves like the SPA: fetches the CSRF cookie and echoes it in a header."""

    def request(self, method, url, *args, **kwargs):
        if method.upper() not in ("GET", "HEAD", "OPTIONS"):
            if not self.cookies.get(CSRF_COOKIE):
                super().request("GET", "/api/auth/csrf")
            headers = dict(kwargs.pop("headers", None) or {})
            headers.setdefault("X-CSRF-Token", self.cookies.get(CSRF_COOKIE))
            kwargs["headers"] = headers
        return super().request(method, url, *args, **kwargs)


@pytest.fixture
def client():
    with Client(app) as c:
        yield c


def make_client():
    return Client(app)


@pytest.fixture
def catalog(db):
    """One category, a ₹600 product (stock 5) and a ₹450 product (stock 1), PIN 500072 serviceable."""
    cat = Category(name="Earrings", slug="earrings")
    db.add(cat)
    db.flush()
    p1 = Product(name="Jhumka", slug="jhumka", category_id=cat.id)
    p1.variants.append(ProductVariant(sku="J-1", regular_price=80000, sale_price=60000, stock=5))
    p2 = Product(name="Studs", slug="studs", category_id=cat.id)
    p2.variants.append(ProductVariant(sku="S-1", regular_price=45000, stock=1))
    db.add_all([p1, p2])
    db.add(Pincode(pincode="500072", area="Kukatpally", min_days=2, max_days=4, cod_allowed=True))
    db.add(Pincode(pincode="110001", area="Delhi", is_active=False))
    db.commit()
    return {"cat": cat, "jhumka": p1.variants[0].id, "studs": p2.variants[0].id}


@pytest.fixture
def admin_client(db):
    db.add(User(email="admin@test.local", full_name="Admin", password_hash=hash_password("AdminPass#123"),
                role=Role.admin.value))
    db.commit()
    c = make_client()
    r = c.post("/api/auth/login", json={"email": "admin@test.local", "password": "AdminPass#123"})
    assert r.status_code == 200, r.text
    return c


CHECKOUT = {
    "customer_name": "Priya Sharma",
    "email": "priya@example.com",
    "phone": "9876543210",
    "address_line1": "Flat 12, Sujathanagar",
    "city": "Hyderabad",
    "state": "Telangana",
    "pincode": "500072",
    "payment_method": "online",
}
