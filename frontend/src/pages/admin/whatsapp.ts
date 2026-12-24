import type { AdminOrder, OrderStatus } from '../../api/types'
import { rupees } from '../../lib/format'

/* Click-to-chat: no Meta API or approval needed. The admin presses Send inside WhatsApp. */

/** One message per order status. `ref` reads "your SVR Collections order SVR10001". */
const MESSAGES: Record<OrderStatus, (ref: string, total: string) => string> = {
  pending_payment: (ref, total) => `${ref} for ${total} is waiting for payment. You can complete it from the link below.`,
  payment_failed: (ref) => `we could not confirm the payment for ${ref}. If any amount was debited, please reply to this message.`,
  placed: (ref, total) => `thank you for shopping with us! We have received ${ref} for ${total}.`,
  confirmed: (ref) => `good news, ${ref} is confirmed. We will let you know when it is packed.`,
  processing: (ref) => `we are preparing ${ref}.`,
  packed: (ref) => `${ref} is packed and will be shipped soon.`,
  shipped: (ref) => `${ref} has been shipped.`,
  out_for_delivery: (ref) => `${ref} is out for delivery. Please keep your phone reachable.`,
  delivered: (ref) => `${ref} has been delivered. We hope you love it! Thank you for shopping with us.`,
  cancelled: (ref) => `${ref} has been cancelled. Please reply to this message if you have any questions.`,
  return_requested: (ref) => `we have received your return request for ${ref}. We will update you shortly.`,
  returned: (ref) => `we have received the return for ${ref}.`,
  refunded: (ref) => `the refund for ${ref} has been issued. It usually reaches your account in 5-7 working days.`,
}

/* The shop and the admin panel share one address, so take it from the browser. The server's
   SITE_URL setting is easy to leave at its localhost default. */
function orderPage(customerUrl: string): string {
  const { pathname, search } = new URL(customerUrl, window.location.origin)
  return window.location.origin + pathname + search
}

function message(order: AdminOrder): string {
  const name = order.customer_name.trim().split(/\s+/)[0] || 'there'
  const ref = `your SVR Collections order ${order.order_number}`
  let text = MESSAGES[order.status](ref, rupees(order.total))

  if (order.status === 'shipped' || order.status === 'out_for_delivery') {
    if (order.courier_name) text += `\nCourier: ${order.courier_name}`
    if (order.tracking_number) text += `\nTracking number: ${order.tracking_number}`
    if (order.tracking_url) text += `\nTrack: ${order.tracking_url}`
  }
  return `Hi ${name}, ${text}\n\nView your order: ${orderPage(order.customer_url)}`
}

/** wa.me link for the order's Indian mobile number, or null if the number is unusable. */
export function whatsappLink(order: AdminOrder): string | null {
  const digits = order.phone.replace(/\D/g, '')
  const number = digits.length === 10 ? `91${digits}` : digits.length === 12 && digits.startsWith('91') ? digits : null
  return number && `https://wa.me/${number}?text=${encodeURIComponent(message(order))}`
}
