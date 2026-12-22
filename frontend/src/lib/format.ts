const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2, minimumFractionDigits: 0 })
const inrPaise = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** Format integer paise as rupees, e.g. 64900 -> "₹649". */
export function rupees(paise: number): string {
  // Whole rupees stay clean (₹649); anything with paise always shows two digits (₹454.10, not ₹454.1).
  return (paise % 100 === 0 ? inr : inrPaise).format(paise / 100)
}

/** Parse a rupee amount typed by an admin ("649.50") into paise. Returns null for empty/invalid. */
export function toPaise(value: string): number | null {
  const v = value.trim().replace(/[₹,\s]/g, '')
  if (!v) return null
  const n = Number(v)
  if (!Number.isFinite(n) || n < 0) return null
  return Math.round(n * 100)
}

export function paiseToInput(paise: number | null | undefined): string {
  if (paise === null || paise === undefined) return ''
  return (paise / 100).toString()
}

export function dateTime(iso: string): string {
  return new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })
}

export function date(iso: string): string {
  return new Date(iso).toLocaleDateString('en-IN', { dateStyle: 'medium' })
}

export const STATUS_LABELS: Record<string, string> = {
  pending_payment: 'Awaiting payment',
  payment_failed: 'Payment failed',
  placed: 'Order placed',
  confirmed: 'Confirmed',
  processing: 'Processing',
  packed: 'Packed',
  shipped: 'Shipped',
  out_for_delivery: 'Out for delivery',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
  return_requested: 'Return requested',
  returned: 'Returned',
  refunded: 'Refunded',
}

export const PAYMENT_LABELS: Record<string, string> = {
  pending: 'Pending',
  paid: 'Paid',
  failed: 'Failed',
  cod_pending: 'COD – to collect',
  refunded: 'Refunded',
  partially_refunded: 'Partly refunded',
}

export function statusTone(status: string): 'neutral' | 'success' | 'warning' | 'danger' | 'info' {
  if (['delivered', 'paid'].includes(status)) return 'success'
  if (['cancelled', 'payment_failed', 'failed', 'returned', 'refunded'].includes(status)) return 'danger'
  if (['pending_payment', 'pending', 'return_requested', 'cod_pending'].includes(status)) return 'warning'
  if (['shipped', 'out_for_delivery', 'packed'].includes(status)) return 'info'
  return 'neutral'
}

export const INDIAN_STATES = [
  'Andaman and Nicobar Islands', 'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chandigarh',
  'Chhattisgarh', 'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Goa', 'Gujarat', 'Haryana',
  'Himachal Pradesh', 'Jammu and Kashmir', 'Jharkhand', 'Karnataka', 'Kerala', 'Ladakh', 'Lakshadweep',
  'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Puducherry',
  'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand',
  'West Bengal',
]
