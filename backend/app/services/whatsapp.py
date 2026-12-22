"""WhatsApp order updates through Meta's WhatsApp Cloud API.

Business-initiated WhatsApp messages must use pre-approved templates, so every message here is a
template with numbered variables ({{1}}, {{2}}...). The template texts to submit for approval are in
docs/whatsapp-setup.md. Like email, sending runs in the background and never breaks an order: a failure
is logged and recorded in ``notification_logs`` (visible to the admin on the order page).
"""

import logging

import httpx

from app.config import get_settings
from app.db import SessionLocal
from app.models import NotificationLog, Order

log = logging.getLogger("svr.whatsapp")


def _to_wa_number(phone: str) -> str | None:
    """Orders store 10-digit Indian mobiles; WhatsApp wants the country code with no plus sign."""
    digits = "".join(ch for ch in (phone or "") if ch.isdigit())
    if len(digits) == 10:
        return "91" + digits
    if len(digits) == 12 and digits.startswith("91"):
        return digits
    return None


def _record(order_id: int | None, event: str, to: str, status: str, detail: str = "") -> None:
    try:
        with SessionLocal() as db:
            db.add(NotificationLog(order_id=order_id, channel="whatsapp", event=event, recipient=to,
                                   status=status, detail=detail[:500]))
            db.commit()
    except Exception:  # logging must never break the caller
        log.exception("Could not write notification log")


def send_template(order: Order, event: str, template: str, params: list[str]) -> bool:
    """Send one template message for an order. Returns True if WhatsApp accepted it."""
    s = get_settings()
    to = _to_wa_number(order.phone)
    if not s.whatsapp_enabled:
        _record(order.id, event, order.phone, "skipped", "WhatsApp is not configured on the server")
        return False
    if to is None:
        _record(order.id, event, order.phone, "failed", "The order's phone number is not a valid Indian mobile")
        return False
    body = {
        "messaging_product": "whatsapp", "to": to, "type": "template",
        "template": {
            "name": template, "language": {"code": s.whatsapp_language},
            "components": [{"type": "body", "parameters": [{"type": "text", "text": str(p)[:1000]} for p in params]}],
        },
    }
    url = f"https://graph.facebook.com/{s.whatsapp_api_version}/{s.whatsapp_phone_number_id}/messages"
    try:
        r = httpx.post(url, json=body, headers={"Authorization": f"Bearer {s.whatsapp_token}"}, timeout=10)
    except httpx.HTTPError as exc:
        log.warning("WhatsApp request failed for order %s: %s", order.order_number, type(exc).__name__)
        _record(order.id, event, to, "failed", f"Network error: {type(exc).__name__}")
        return False
    if r.status_code // 100 == 2:
        _record(order.id, event, to, "sent")
        return True
    try:
        err = r.json().get("error", {})
        detail = f"{err.get('message', r.text)} (code {err.get('code', r.status_code)})"
    except ValueError:
        detail = f"HTTP {r.status_code}"
    log.warning("WhatsApp rejected message for order %s: %s", order.order_number, detail)
    _record(order.id, event, to, "failed", detail)
    return False
