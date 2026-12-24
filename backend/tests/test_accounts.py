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
