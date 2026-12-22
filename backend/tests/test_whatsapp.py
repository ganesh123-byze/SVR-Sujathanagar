"""WhatsApp order updates: payload, failure handling and the admin message log."""

import httpx
import pytest

from app.models import NotificationLog, Order
from app.services import notifications, whatsapp
from tests.test_flows import _checkout


class FakeResponse:
    def __init__(self, status_code=200, payload=None):
        self.status_code = status_code
        self._payload = payload if payload is not None else {"messages": [{"id": "wamid.1"}]}
        self.text = str(self._payload)

    def json(self):
        return self._payload


@pytest.fixture
def wa_on(monkeypatch):
    """Turn WhatsApp on and capture the outgoing requests."""
    cfg = whatsapp.get_settings().model_copy(update={
        "whatsapp_enabled": True, "whatsapp_token": "secret-token", "whatsapp_phone_number_id": "12345",
    })
    for mod in (whatsapp, notifications):
        monkeypatch.setattr(mod, "get_settings", lambda: cfg)
    sent: list[dict] = []
    reply = {"value": FakeResponse()}

    def fake_post(url, json=None, headers=None, timeout=None):
        sent.append({"url": url, "json": json, "headers": headers})
        r = reply["value"]
        if isinstance(r, Exception):
            raise r
        return r

    monkeypatch.setattr(whatsapp.httpx, "post", fake_post)
    return sent, reply


def _placed_order(client, db, catalog):
    client.post("/api/cart/items", json={"variant_id": catalog["jhumka"], "quantity": 1})
    data = _checkout(client).json()
    client.post("/api/payments/fake", json={"order_number": data["order_number"],
                                            "access_token": data["access_token"], "outcome": "success"})
    return db.query(Order).one()


def test_skipped_and_logged_when_whatsapp_is_not_configured(client, db, catalog, monkeypatch):
    called = []
    monkeypatch.setattr(whatsapp.httpx, "post", lambda *a, **k: called.append(1))
    order = _placed_order(client, db, catalog)
    db.expire_all()
    log = db.query(NotificationLog).filter_by(order_id=order.id).one()
    assert (log.status, log.event) == ("skipped", "placed") and "not configured" in log.detail
    assert not called


def test_order_placed_sends_template_to_the_customers_number(client, db, catalog, wa_on):
    sent, _ = wa_on
    order = _placed_order(client, db, catalog)
    assert len(sent) == 1
    req = sent[0]
    assert req["url"] == "https://graph.facebook.com/v21.0/12345/messages"
    assert req["headers"]["Authorization"] == "Bearer secret-token"
    body = req["json"]
    assert body["to"] == "919876543210" and body["template"]["name"] == "svr_order_placed"
    params = [p["text"] for p in body["template"]["components"][0]["parameters"]]
    assert params[0] == "Priya" and params[1] == order.order_number and params[2].startswith("₹")
    assert f"/order/{order.order_number}?t=" in params[3]
    db.expire_all()
    assert db.query(NotificationLog).filter_by(order_id=order.id, status="sent").count() == 1


def test_shipping_update_includes_courier_and_tracking_and_failures_are_logged(admin_client, client, db, catalog, wa_on):
    sent, reply = wa_on
    order = _placed_order(client, db, catalog)
    sent.clear()
    order.courier_name, order.tracking_number = "Delhivery", "DL123456789"
    db.commit()
    for status in ("confirmed", "processing", "packed", "shipped"):
        assert admin_client.post(f"/api/admin/orders/{order.id}/status", json={"status": status}).status_code == 200
    templates = [s["json"]["template"]["name"] for s in sent]
    # "processing" is internal, so the customer hears about confirmed, packed and shipped only.
    assert templates == ["svr_order_update", "svr_order_update", "svr_order_shipped"]
    shipped = [p["text"] for p in sent[-1]["json"]["template"]["components"][0]["parameters"]]
    assert shipped[2:4] == ["Delhivery", "DL123456789"]

    reply["value"] = FakeResponse(400, {"error": {"message": "Template does not exist", "code": 132001}})
    assert admin_client.post(f"/api/admin/orders/{order.id}/status", json={"status": "out_for_delivery"}).status_code == 200
    msgs = admin_client.get(f"/api/admin/orders/{order.id}/messages").json()
    assert msgs[0]["status"] == "failed" and "Template does not exist" in msgs[0]["detail"]
    assert "secret-token" not in str(msgs)


def test_network_error_and_bad_number_do_not_raise(client, db, catalog, wa_on):
    sent, reply = wa_on
    reply["value"] = httpx.ConnectTimeout("slow")
    order = _placed_order(client, db, catalog)  # must not raise
    db.expire_all()
    assert db.query(NotificationLog).filter_by(order_id=order.id).one().status == "failed"
    order.phone = "12345"
    db.commit()
    assert whatsapp.send_template(order, "confirmed", "svr_order_update", ["a", "b", "c", "d"]) is False
    db.expire_all()
    assert "not a valid" in db.query(NotificationLog).order_by(NotificationLog.id.desc()).first().detail


def test_messages_endpoint_requires_admin(client):
    assert client.get("/api/admin/orders/1/messages").status_code == 401
