import { api } from '../api/client'
import type { PaymentInit } from '../api/types'

/* Razorpay Standard Checkout. Only the PUBLIC key id reaches the browser; the server
 * verifies the signature and re-fetches the payment from Razorpay before marking an order paid. */

type RazorpayResponse = { razorpay_payment_id: string; razorpay_order_id: string; razorpay_signature: string }
type RazorpayInstance = { open: () => void; on: (event: string, cb: (r: { error?: { description?: string; metadata?: { payment_id?: string } } }) => void) => void }
declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayInstance
  }
}

let scriptPromise: Promise<void> | null = null
function loadRazorpay(): Promise<void> {
  if (window.Razorpay) return Promise.resolve()
  scriptPromise ??= new Promise((resolve, reject) => {
    const s = document.createElement('script')
    s.src = 'https://checkout.razorpay.com/v1/checkout.js'
    s.async = true
    s.onload = () => resolve()
    s.onerror = () => {
      scriptPromise = null
      reject(new Error('Could not load the payment window. Please check your connection and try again.'))
    }
    document.body.appendChild(s)
  })
  return scriptPromise
}

export type PaymentOutcome = 'paid' | 'dismissed' | 'failed'

/** Opens Razorpay and resolves once the server has verified (or the customer closed the window). */
export async function payWithRazorpay(init: PaymentInit, orderNumber: string, accessToken: string): Promise<PaymentOutcome> {
  await loadRazorpay()
  return new Promise((resolve) => {
    let settled = false
    const done = (o: PaymentOutcome) => {
      if (!settled) {
        settled = true
        resolve(o)
      }
    }
    const rzp = new window.Razorpay!({
      key: init.key_id,
      amount: init.amount,
      currency: init.currency,
      name: init.name,
      description: `Order ${orderNumber}`,
      order_id: init.provider_order_id,
      prefill: init.prefill,
      theme: { color: '#9e1b22' },
      handler: async (r: RazorpayResponse) => {
        try {
          await api('/payments/razorpay/verify', {
            method: 'POST',
            body: { order_number: orderNumber, access_token: accessToken, ...r },
          })
          done('paid')
        } catch {
          // Server could not verify yet — the webhook will still confirm a genuine payment.
          done('failed')
        }
      },
      modal: {
        ondismiss: () => {
          api('/payments/failed', { method: 'POST', body: { order_number: orderNumber, access_token: accessToken, reason: 'dismissed' } }).catch(() => {})
          done('dismissed')
        },
      },
    })
    rzp.on('payment.failed', (resp) => {
      api('/payments/failed', {
        method: 'POST',
        body: {
          order_number: orderNumber,
          access_token: accessToken,
          reason: resp.error?.description ?? 'failed',
          razorpay_payment_id: resp.error?.metadata?.payment_id ?? null,
        },
      }).catch(() => {})
      // Razorpay keeps its window open so the customer can retry with another method.
    })
    rzp.open()
  })
}
