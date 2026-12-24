from app.models import Order, OrderStatus

ADDRESS = {"customer_name": "Asha Rao", "phone": "9876543210", "address_line1": "12 Temple Street",
           "city": "Visakhapatnam", "state": "Andhra Pradesh", "pincode": "530051"}


def _register(client, email="asha@example.com"):
    r = client.post("/api/auth/register", json={"full_name": "Asha Rao", "email": email,
                                                "phone": "9876543210", "password": "a-long-password"})
    assert r.status_code == 201, r.text
    return r.json()


def test_saved_addresses_keep_one_default(client):
    _register(client)
    first = client.post("/api/addresses", json=ADDRESS).json()
    assert [a["is_default"] for a in first] == [True]
    both = client.post("/api/addresses", json={**ADDRESS, "city": "Vizag", "is_default": True}).json()
    assert [a["is_default"] for a in both] == [True, False]
    left = client.delete(f"/api/addresses/{both[0]['id']}").json()
    assert len(left) == 1 and left[0]["is_default"]


def test_addresses_are_private(client):
    _register(client)
    mine = client.post("/api/addresses", json=ADDRESS).json()[0]["id"]
    client.post("/api/auth/logout")
    assert client.get("/api/addresses").status_code == 401
    _register(client, "other@example.com")
    assert client.get("/api/addresses").json() == []
    assert client.put(f"/api/addresses/{mine}", json=ADDRESS).status_code == 404
    assert client.delete(f"/api/addresses/{mine}").status_code == 404


def test_return_request_only_after_delivery(client, db):
    order = Order(order_number="SVR1", access_token="tok", status=OrderStatus.shipped.value,
                  payment_status="paid", payment_method="online", email="a@example.com", subtotal=100,
                  total=100, **ADDRESS)
    db.add(order)
    db.commit()
    body = {"reason": "Damaged", "details": "The clasp is broken"}
    url = "/api/orders/SVR1/return-request?t=tok"
    assert client.post(url, json=body).status_code == 409
    order.status = OrderStatus.delivered.value
    db.commit()
    assert client.post("/api/orders/SVR1/return-request?t=nope", json=body).status_code == 404
    r = client.post(url, json=body)
    assert r.status_code == 200 and r.json()["status"] == "return_requested"
    assert client.post(url, json=body).status_code == 409


def test_sitemap_lists_shop_pages(client):
    r = client.get("/api/sitemap.xml")
    assert r.status_code == 200 and "/shop</loc>" in r.text
