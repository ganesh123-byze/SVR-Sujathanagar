import type { Order } from '../api/types'
import { date } from '../lib/format'

/** Where the customer is in the purchase: 0 bag, 1 details, 2 payment. */
export function CheckoutSteps({ current }: { current: 0 | 1 | 2 }) {
  return (
    <ol className="checkout-steps" aria-label="Checkout progress">
      {['Bag', 'Details', 'Payment'].map((label, i) => (
        <li key={label} className={i < current ? 'done' : i === current ? 'now' : ''} aria-current={i === current ? 'step' : undefined}>
          <span className="dot">{i < current ? '✓' : i + 1}</span>{label}
        </li>
      ))}
    </ol>
  )
}

const STAGES: [string, string][] = [
  ['placed', 'Placed'], ['confirmed', 'Confirmed'], ['packed', 'Packed'],
  ['shipped', 'Shipped'], ['out_for_delivery', 'Out for delivery'], ['delivered', 'Delivered'],
]

/** Delivery progress for an order that is on its way (not cancelled, returned or unpaid). */
export function OrderTracker({ order }: { order: Order }) {
  // "processing" sits between confirmed and packed.
  const status = order.status === 'processing' ? 'confirmed' : order.status
  const current = STAGES.findIndex(([s]) => s === status)
  if (current < 0) return null
  return (
    <ol className="tracker" aria-label="Delivery progress">
      {STAGES.map(([stage, label], i) => {
        const when = order.history.find((h) => h.to_status === stage)?.created_at
        return (
          <li key={stage} className={i <= current ? 'done' : ''} aria-current={i === current ? 'step' : undefined}>
            <span className="dot" aria-hidden>{i <= current ? '✓' : ''}</span>
            <span className="label-text">{label}</span>
            <span className="small muted">{i <= current && when ? date(when) : ''}</span>
          </li>
        )
      })}
    </ol>
  )
}
