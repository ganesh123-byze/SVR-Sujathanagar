"""Transactional emails. Sent in the background after the DB transaction commits, so an
email failure never breaks an order. Failures are logged, not raised.

Local development delivers to Mailpit (http://localhost:8025).
"""

import html
import logging
import smtplib
from email.message import EmailMessage

from app.config import get_settings
from app.models import Order
from app.services import whatsapp

log = logging.getLogger("svr.email")

STATUS_LABELS = {
    "pending_payment": "Pending payment",
    "payment_failed": "Payment failed",
    "placed": "Order placed",
    "confirmed": "Confirmed",
    "processing": "Processing",
    "packed": "Packed",
    "shipped": "Shipped",
    "out_for_delivery": "Out for delivery",
    "delivered": "Delivered",
    "cancelled": "Cancelled",
    "return_requested": "Return requested",
    "returned": "Returned",
    "refunded": "Refunded",
}

# Statuses that trigger a customer email when an admin moves an order into them.
CUSTOMER_NOTIFY_STATUSES = {
    "confirmed", "packed", "shipped", "out_for_delivery", "delivered", "cancelled", "returned", "refunded",
}


def rupees(paise: int) -> str:
    return f"₹{paise / 100:,.2f}".replace(".00", "")


def send_email(to: str, subject: str, html_body: str) -> None:
    s = get_settings()
    if not s.send_emails:
        return
    msg = EmailMessage()
    msg["From"] = s.mail_from
    msg["To"] = to
    msg["Subject"] = subject
    msg.set_content("Please view this email in an HTML-capable email client.")
    msg.add_alternative(html_body, subtype="html")
    try:
        with smtplib.SMTP(s.smtp_host, s.smtp_port, timeout=15) as smtp:
            if s.smtp_starttls:
                smtp.starttls()
            if s.smtp_user:
                smtp.login(s.smtp_user, s.smtp_password)
            smtp.send_message(msg)
    except (OSError, smtplib.SMTPException):
        log.exception("Failed to send email '%s' to %s", subject, to)


def _layout(title: str, body: str) -> str:
    return f"""<!doctype html><html><body style="margin:0;background:#f6f3ee;font-family:Arial,Helvetica,sans-serif;color:#1a1a1a">
<table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px">
<table width="600" cellpadding="0" cellspacing="0" style="background:#fff;border-top:4px solid #9e1b22">
<tr><td style="padding:24px 32px;border-bottom:1px solid #eee">
<div style="font-family:Georgia,serif;font-size:24px;color:#9e1b22;letter-spacing:1px">SVR Collections</div></td></tr>
<tr><td style="padding:28px 32px"><h1 style="font-family:Georgia,serif;font-weight:normal;font-size:22px;margin:0 0 16px">{html.escape(title)}</h1>
{body}</td></tr>
<tr><td style="padding:16px 32px;background:#141414;color:#c9a54e;font-size:12px">SVR Collections · This is an automated message.</td></tr>
</table></td></tr></table></body></html>"""


def _order_table(order: Order) -> str:
    rows = "".join(
        f"<tr><td style='padding:6px 0'>{html.escape(i.product_name)}"
        f"{' — ' + html.escape(i.variant_label) if i.variant_label else ''} × {i.quantity}</td>"
        f"<td align='right'>{rupees(i.line_total)}</td></tr>"
        for i in order.items
    )
    totals = [("Subtotal", order.subtotal)]
    if order.discount:
        totals.append((f"Discount ({html.escape(order.coupon_code or '')})", -order.discount))
    totals.append(("Delivery", order.delivery_fee))
    tot = "".join(
        f"<tr><td style='color:#666'>{label}</td><td align='right'>"
        f"{'Free' if label == 'Delivery' and amount == 0 else ('-' if amount < 0 else '') + rupees(abs(amount))}</td></tr>"
        for label, amount in totals
    )
    return (
        f"<table width='100%' style='font-size:14px;border-collapse:collapse'>{rows}"
        f"<tr><td colspan='2'><hr style='border:0;border-top:1px solid #eee'></td></tr>{tot}"
        f"<tr><td style='font-weight:bold;padding-top:8px'>Total</td>"
        f"<td align='right' style='font-weight:bold;padding-top:8px'>{rupees(order.total)}</td></tr></table>"
        f"<p style='font-size:13px;color:#666;margin-top:20px'>Delivering to: {html.escape(order.customer_name)}, "
        f"{html.escape(order.address_line1)}, {html.escape(order.city)}, {html.escape(order.state)} - {order.pincode}</p>"
    )


def order_url(order: Order) -> str:
    return f"{get_settings().site_url}/order/{order.order_number}?t={order.access_token}"


def _first_name(order: Order) -> str:
    return (order.customer_name or "there").split()[0]


def _order_link(order: Order) -> str:
    url = f"{get_settings().site_url}/order/{order.order_number}?t={order.access_token}"
    return (f"<p><a href='{html.escape(url)}' style='display:inline-block;background:#9e1b22;color:#fff;"
            f"padding:10px 20px;text-decoration:none'>View your order</a></p>")


def order_placed(order: Order) -> None:
    pay = "Cash on Delivery" if order.payment_method == "cod" else "Paid online"
    body = (f"<p>Hi {html.escape(order.customer_name)}, thank you for shopping with us! "
            f"Your order <b>{order.order_number}</b> has been placed ({pay}).</p>"
            + _order_table(order) + _order_link(order))
    send_email(order.email, f"Order {order.order_number} confirmed — SVR Collections", _layout("Thank you for your order", body))
    send_email(get_settings().admin_notify_email, f"New order {order.order_number} — {rupees(order.total)}",
               _layout(f"New order {order.order_number}", _order_table(order)))
    whatsapp.send_template(order, "placed", get_settings().whatsapp_tpl_placed,
                           [_first_name(order), order.order_number, rupees(order.total), order_url(order)])


def payment_failed(order: Order) -> None:
    body = (f"<p>Hi {html.escape(order.customer_name)}, we could not confirm the payment for order "
            f"<b>{order.order_number}</b> in time, so it has not been placed and no items are reserved. "
            "If any amount was debited, it will be refunded automatically by your bank/payment provider.</p>")
    send_email(order.email, f"Payment not completed for {order.order_number}", _layout("Payment not completed", body))
    whatsapp.send_template(order, "payment_failed", get_settings().whatsapp_tpl_payment_failed,
                           [_first_name(order), order.order_number])


def status_changed(order: Order) -> None:
    if order.status not in CUSTOMER_NOTIFY_STATUSES:
        return
    label = STATUS_LABELS.get(order.status, order.status)
    extra = ""
    if order.status == "shipped" and order.tracking_number:
        extra = (f"<p>Courier: {html.escape(order.courier_name or '')}<br>Tracking number: "
                 f"{html.escape(order.tracking_number)}</p>")
    body = (f"<p>Hi {html.escape(order.customer_name)}, your order <b>{order.order_number}</b> is now "
            f"<b>{html.escape(label)}</b>.</p>{extra}{_order_link(order)}")
    send_email(order.email, f"Order {order.order_number}: {label}", _layout(f"Order update: {label}", body))
    cfg = get_settings()
    if order.status == "shipped":
        whatsapp.send_template(order, order.status, cfg.whatsapp_tpl_shipped, [
            _first_name(order), order.order_number, order.courier_name or "our courier partner",
            order.tracking_number or "will be shared soon", order_url(order)])
    else:
        whatsapp.send_template(order, order.status, cfg.whatsapp_tpl_update,
                               [_first_name(order), order.order_number, label, order_url(order)])


def cancellation_requested(order: Order) -> None:
    send_email(get_settings().admin_notify_email, f"Cancellation requested: {order.order_number}",
               _layout("Cancellation request", f"<p>Reason: {html.escape(order.cancellation_reason or '')}</p>"))


def return_requested(order: Order) -> None:
    send_email(get_settings().admin_notify_email, f"Return requested: {order.order_number}",
               _layout("Return request", f"<p>{html.escape(order.history[-1].note)}</p>"))


def refund_issued(order: Order, amount: int) -> None:
    body = (f"<p>Hi {html.escape(order.customer_name)}, a refund of <b>{rupees(amount)}</b> has been issued "
            f"for order <b>{order.order_number}</b>. It usually reaches your account in 5–7 working days.</p>")
    send_email(order.email, f"Refund issued for {order.order_number}", _layout("Refund issued", body))
    whatsapp.send_template(order, "refunded", get_settings().whatsapp_tpl_refund,
                           [_first_name(order), order.order_number, rupees(amount)])


def low_stock(items: list[tuple[str, str, int]]) -> None:
    if not items:
        return
    rows = "".join(f"<li>{html.escape(name)} ({html.escape(sku)}): <b>{stock}</b> left</li>" for name, sku, stock in items)
    send_email(get_settings().admin_notify_email, "Low stock alert — SVR Collections",
               _layout("Low stock alert", f"<ul>{rows}</ul>"))


def password_reset(email: str, link: str) -> None:
    body = (f"<p>We received a request to reset your SVR Collections password.</p>"
            f"<p><a href='{html.escape(link)}' style='background:#9e1b22;color:#fff;padding:12px 22px;"
            f"text-decoration:none;display:inline-block'>Choose a new password</a></p>"
            f"<p style='font-size:13px;color:#666'>This link works once and expires in 1 hour. "
            f"If you did not ask for this, you can ignore this email; your password will not change.</p>")
    send_email(email, "Reset your SVR Collections password", _layout("Reset your password", body))
