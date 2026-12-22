"""Payment gateway integration (Razorpay) and a development-only fake gateway.

Razorpay flow (per Razorpay "Standard Checkout" documentation):
1. Server creates a Razorpay order for the exact order total (POST /v1/orders, amount in paise).
2. Browser opens Razorpay Checkout with that razorpay_order_id and the PUBLIC key id only.
3. On success Checkout returns razorpay_payment_id, razorpay_order_id, razorpay_signature.
4. Server verifies signature = HMAC_SHA256(order_id + "|" + payment_id, key_secret), then
   fetches the payment from Razorpay to confirm status and amount. Frontend status is never trusted.
5. Webhooks (payment.captured / order.paid / payment.failed / refund.processed) are verified
   with HMAC_SHA256(raw_body, webhook_secret). This catches payments where the customer closed
   the browser before step 4.

The secret key and webhook secret exist only on the server (environment variables).
"""

import hashlib
import hmac
from dataclasses import dataclass

import httpx

from app.config import get_settings

RAZORPAY_API = "https://api.razorpay.com/v1"


class PaymentError(RuntimeError):
    pass


def _hmac_hex(secret: str, message: bytes) -> str:
    return hmac.new(secret.encode(), message, hashlib.sha256).hexdigest()


def verify_checkout_signature(razorpay_order_id: str, razorpay_payment_id: str, signature: str,
                              key_secret: str | None = None) -> bool:
    secret = key_secret if key_secret is not None else get_settings().razorpay_key_secret
    if not secret or not signature:
        return False
    expected = _hmac_hex(secret, f"{razorpay_order_id}|{razorpay_payment_id}".encode())
    return hmac.compare_digest(expected, signature)


def verify_webhook_signature(raw_body: bytes, signature: str, webhook_secret: str | None = None) -> bool:
    secret = webhook_secret if webhook_secret is not None else get_settings().razorpay_webhook_secret
    if not secret or not signature:
        return False
    return hmac.compare_digest(_hmac_hex(secret, raw_body), signature)


@dataclass
class GatewayPayment:
    id: str
    order_id: str | None
    amount: int
    status: str  # created | authorized | captured | refunded | failed
    raw: dict


class RazorpayClient:
    def __init__(self, key_id: str, key_secret: str, timeout: float = 15.0):
        self._auth = (key_id, key_secret)
        self._timeout = timeout

    def _request(self, method: str, path: str, json: dict | None = None) -> dict:
        try:
            resp = httpx.request(method, f"{RAZORPAY_API}{path}", auth=self._auth, json=json, timeout=self._timeout)
        except httpx.HTTPError as exc:
            raise PaymentError(f"Could not reach Razorpay: {exc}") from exc
        if resp.status_code >= 400:
            try:
                detail = resp.json().get("error", {}).get("description", resp.text)
            except ValueError:
                detail = resp.text
            raise PaymentError(f"Razorpay error ({resp.status_code}): {detail}")
        return resp.json()

    def create_order(self, amount: int, receipt: str, notes: dict | None = None) -> dict:
        return self._request(
            "POST", "/orders",
            {"amount": amount, "currency": "INR", "receipt": receipt, "notes": notes or {}},
        )

    def fetch_payment(self, payment_id: str) -> GatewayPayment:
        data = self._request("GET", f"/payments/{payment_id}")
        return GatewayPayment(data["id"], data.get("order_id"), int(data["amount"]), data["status"], data)

    def capture(self, payment_id: str, amount: int) -> GatewayPayment:
        data = self._request("POST", f"/payments/{payment_id}/capture", {"amount": amount, "currency": "INR"})
        return GatewayPayment(data["id"], data.get("order_id"), int(data["amount"]), data["status"], data)

    def refund(self, payment_id: str, amount: int, notes: dict | None = None) -> dict:
        return self._request("POST", f"/payments/{payment_id}/refund", {"amount": amount, "notes": notes or {}})


def razorpay_client() -> RazorpayClient:
    s = get_settings()
    if not (s.razorpay_key_id and s.razorpay_key_secret):
        raise PaymentError("Razorpay is not configured")
    return RazorpayClient(s.razorpay_key_id, s.razorpay_key_secret)
