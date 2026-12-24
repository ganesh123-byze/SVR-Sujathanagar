import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { api, ApiError } from '../../api/client'
import type { Address, CheckoutResult, Serviceability } from '../../api/types'
import { useAddresses } from '../../components/addresses'
import PhoneInput from '../../components/PhoneInput'
import { CheckoutSteps } from '../../components/progress'
import { EmptyState, PageLoader, useSeo } from '../../components/ui'
import { useAuth, useCart, useStoreSettings } from '../../context/app'
import { INDIAN_STATES } from '../../lib/format'
import { phoneError, sanitizePhoneInput } from '../../lib/phone'
import { CouponBox, SummaryRows } from './CartPage'

type Form = {
  customer_name: string
  email: string
  phone: string
  address_line1: string
  address_line2: string
  landmark: string
  city: string
  state: string
  pincode: string
  customer_note: string
}

const EMPTY: Form = { customer_name: '', email: '', phone: '', address_line1: '', address_line2: '', landmark: '', city: '', state: '', pincode: '', customer_note: '' }

function validate(f: Form): Partial<Record<keyof Form, string>> {
  const e: Partial<Record<keyof Form, string>> = {}
  if (f.customer_name.trim().length < 2) e.customer_name = 'Please enter your full name'
  if (!/^\S+@\S+\.\S+$/.test(f.email)) e.email = 'Please enter a valid email address'
  const phone = phoneError(f.phone)
  if (phone) e.phone = phone
  if (f.address_line1.trim().length < 3) e.address_line1 = 'Please enter your house / flat and street'
  if (f.city.trim().length < 2) e.city = 'Please enter your city'
  if (!f.state) e.state = 'Please select your state'
  if (!/^[1-9]\d{5}$/.test(f.pincode)) e.pincode = 'Enter a valid 6-digit PIN code'
  return e
}

export default function CheckoutPage() {
  useSeo('Checkout')
  const navigate = useNavigate()
  const qc = useQueryClient()
  const { user, loading: authLoading } = useAuth()
  const { cart, query } = useCart()
  const { data: settings } = useStoreSettings()
  const [form, setForm] = useState<Form>(EMPTY)
  const [touched, setTouched] = useState(false)
  const [svc, setSvc] = useState<Serviceability | null>(null)
  const [svcLoading, setSvcLoading] = useState(false)
  const [method, setMethod] = useState<'online' | 'cod'>('online')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [serverFieldErrors, setServerFieldErrors] = useState<Record<string, string>>({})
  const { data: saved } = useAddresses(!!user)
  const [picked, setPicked] = useState<number | 'new' | null>(null)
  const [saveAddress, setSaveAddress] = useState(true)

  const applyAddress = (a: Address) => {
    setPicked(a.id)
    setForm((f) => ({
      ...f, customer_name: a.customer_name, phone: sanitizePhoneInput(a.phone), address_line1: a.address_line1,
      address_line2: a.address_line2, landmark: a.landmark, city: a.city, state: a.state, pincode: a.pincode,
    }))
  }
  // Start from the default saved address (the list is sorted default-first).
  useEffect(() => {
    if (picked === null && saved?.length && !form.address_line1) applyAddress(saved[0])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saved])

  // Pre-fill from account and the PIN code checked earlier.
  useEffect(() => {
    setForm((f) => ({
      ...f,
      customer_name: f.customer_name || user?.full_name || '',
      email: f.email || user?.email || '',
      phone: f.phone || sanitizePhoneInput(user?.phone ?? ''),
      pincode: f.pincode || cart?.pincode || '',
    }))
  }, [user, cart?.pincode])

  // Live serviceability check once 6 digits are entered.
  useEffect(() => {
    if (!/^[1-9]\d{5}$/.test(form.pincode)) {
      setSvc(null)
      return
    }
    let cancelled = false
    setSvcLoading(true)
    api<Serviceability>(`/serviceability/${form.pincode}`)
      .then((r) => !cancelled && setSvc(r))
      .catch(() => !cancelled && setSvc(null))
      .finally(() => !cancelled && setSvcLoading(false))
    return () => {
      cancelled = true
    }
  }, [form.pincode])

  useEffect(() => {
    if (method === 'cod' && !svc?.cod_available) setMethod('online')
  }, [svc, method])

  if (query.isLoading || authLoading) return <PageLoader />
  if (!cart || cart.lines.length === 0) {
    return <div className="container"><EmptyState title="Your bag is empty" action={<Link className="btn btn-primary" to="/shop">Shop now</Link>} /></div>
  }
  if (!user && settings && !settings.guest_checkout) {
    return (
      <div className="container">
        <EmptyState title="Please sign in to checkout" action={<Link className="btn btn-primary" to="/login?next=/checkout">Sign in</Link>} />
      </div>
    )
  }

  const errors = validate(form)
  const showErr = (k: keyof Form) => (touched && errors[k]) || serverFieldErrors[k]
  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: k === 'pincode' ? e.target.value.replace(/\D/g, '').slice(0, 6) : e.target.value }))
  const blocked = !cart.can_checkout || (svc !== null && !svc.serviceable)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setTouched(true)
    setError('')
    setServerFieldErrors({})
    if (Object.keys(errors).length) {
      document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
      return
    }
    if (!svc?.serviceable) {
      setError(svc?.message ?? 'Please enter a serviceable PIN code.')
      return
    }
    setSubmitting(true)
    try {
      const res = await api<CheckoutResult>('/checkout', {
        method: 'POST',
        body: { ...form, payment_method: method, expected_total: cart.total },
      })
      if (user && saveAddress && typeof picked !== 'number') {
        // Best effort: the order is already placed, so a failure here must not be shown as an order error.
        const { email: _email, customer_note: _note, ...address } = form
        await api('/addresses', { method: 'POST', body: address }).catch(() => {})
        qc.invalidateQueries({ queryKey: ['addresses'] })
      }
      qc.invalidateQueries({ queryKey: ['cart'] })
      navigate(`/order/${res.order_number}?t=${encodeURIComponent(res.access_token)}`, {
        replace: true,
        state: { payment: res.payment, justPlaced: true },
      })
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message)
        setServerFieldErrors(err.fieldErrors)
        if (err.status === 409) qc.invalidateQueries({ queryKey: ['cart'] })
      } else setError('Something went wrong. Please try again.')
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } finally {
      setSubmitting(false)
    }
  }

  const input = (k: keyof Form, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div className="field">
      <label htmlFor={`co-${k}`}>{label}</label>
      <input id={`co-${k}`} className="input" value={form[k]} onChange={set(k)} aria-invalid={!!showErr(k)} {...props} />
      {showErr(k) && <span className="field-error">{showErr(k)}</span>}
    </div>
  )

  return (
    <div className="container">
      <CheckoutSteps current={1} />
      <div className="page-head"><h1>Checkout</h1></div>
      {error && <div className="alert alert-error" role="alert" style={{ marginBottom: 'var(--s-5)' }}>{error}</div>}
      <form className="cart-layout" onSubmit={submit} noValidate>
        <div className="stack" style={{ gap: 'var(--s-5)' }}>
          {!user && (
            <p className="small muted">Checking out as a guest. <Link className="link" to="/login?next=/checkout">Sign in</Link> to track orders in your account.</p>
          )}
          <section className="checkout-section">
            <h2><span className="step-num">1</span> Contact</h2>
            <div className="grid-2">
              {input('customer_name', 'Full name', { autoComplete: 'name' })}
              <PhoneInput id="co-phone" value={form.phone} showError={touched}
                error={serverFieldErrors.phone}
                onChange={(v) => setForm((f) => ({ ...f, phone: v }))} />
            </div>
            {input('email', 'Email (for order updates)', { type: 'email', autoComplete: 'email' })}
          </section>

          <section className="checkout-section">
            <h2><span className="step-num">2</span> Delivery address</h2>
            {!!saved?.length && (
              <div className="address-picks" role="group" aria-label="Saved addresses">
                {saved.map((a) => (
                  <button type="button" key={a.id} className="address-pick" aria-pressed={picked === a.id} onClick={() => applyAddress(a)}>
                    <strong>{a.customer_name}</strong><br />{a.address_line1}, {a.city} – {a.pincode}
                  </button>
                ))}
                <button type="button" className="address-pick" aria-pressed={picked === 'new'} onClick={() => {
                  setPicked('new')
                  setForm((f) => ({ ...f, address_line1: '', address_line2: '', landmark: '', city: '', state: '', pincode: '' }))
                }}>+ A new address</button>
              </div>
            )}
            <div className="field">
              <label htmlFor="co-pincode">PIN code</label>
              <input id="co-pincode" className="input" inputMode="numeric" autoComplete="postal-code" maxLength={6}
                value={form.pincode} onChange={set('pincode')} aria-invalid={!!showErr('pincode') || (svc !== null && !svc.serviceable)}
                style={{ maxWidth: 200 }} />
              {showErr('pincode') && <span className="field-error">{showErr('pincode')}</span>}
              {svcLoading && <span className="small muted">Checking delivery…</span>}
              {svc && !svcLoading && (
                <span className={svc.serviceable ? 'pincheck-ok' : 'pincheck-no'} role="status">
                  {svc.serviceable ? '✓ ' : '✕ '}{svc.message}
                </span>
              )}
            </div>
            {input('address_line1', 'House / flat no., building, street', { autoComplete: 'address-line1' })}
            {input('address_line2', 'Area, colony (optional)', { autoComplete: 'address-line2' })}
            {input('landmark', 'Landmark (optional)')}
            <div className="grid-2">
              {input('city', 'City / town', { autoComplete: 'address-level2' })}
              <div className="field">
                <label htmlFor="co-state">State</label>
                <select id="co-state" className="select" value={form.state} onChange={set('state')} aria-invalid={!!showErr('state')} autoComplete="address-level1">
                  <option value="">Select state</option>
                  {INDIAN_STATES.map((s) => <option key={s}>{s}</option>)}
                </select>
                {showErr('state') && <span className="field-error">{showErr('state')}</span>}
              </div>
            </div>
            <div className="field">
              <label htmlFor="co-note">Order note (optional)</label>
              <textarea id="co-note" className="textarea" maxLength={500} value={form.customer_note} onChange={set('customer_note')}
                placeholder="E.g. gift wrapping request or delivery instructions" />
            </div>
            {user && typeof picked !== 'number' && (
              <label className="checkbox">
                <input type="checkbox" checked={saveAddress} onChange={(e) => setSaveAddress(e.target.checked)} />
                Save this address for next time
              </label>
            )}
          </section>

          <section className="checkout-section">
            <h2><span className="step-num">3</span> Payment</h2>
            <label className="pay-option">
              <input type="radio" name="pay" checked={method === 'online'} onChange={() => setMethod('online')} />
              <span><strong>Pay online</strong><br /><span className="small muted">UPI, cards, net banking and wallets via secure payment gateway</span></span>
            </label>
            {settings?.cod_enabled && (
              <label className={`pay-option ${svc?.cod_available ? '' : 'disabled'}`}>
                <input type="radio" name="pay" disabled={!svc?.cod_available} checked={method === 'cod'} onChange={() => setMethod('cod')} />
                <span><strong>Cash on Delivery</strong><br /><span className="small muted">
                  {svc?.cod_available ? 'Pay when your order arrives' : 'Not available for this PIN code'}
                </span></span>
              </label>
            )}
          </section>
        </div>

        <aside className="summary">
          <h2>Your order</h2>
          <div className="mini-lines">
            {cart.lines.map((l) => (
              <div key={l.variant_id} className="mini-line">
                {l.image_url ? <img src={l.image_url} alt="" /> : <div className="ph" />}
                <span>{l.product_name}{l.variant_label && <span className="muted"> · {l.variant_label}</span>}<br /><span className="muted">Qty {l.quantity}</span></span>
                <span>₹{(l.line_total / 100).toLocaleString('en-IN')}</span>
              </div>
            ))}
          </div>
          <CouponBox cart={cart} />
          <SummaryRows cart={cart} />
          <button className="btn btn-primary btn-block" disabled={submitting || blocked}>
            {submitting ? 'Placing order…' : method === 'cod' ? 'Place order' : 'Continue to payment'}
          </button>
          {svc && !svc.serviceable && <p className="field-error">We can't deliver to this PIN code yet.</p>}
          <p className="small muted">By placing this order you agree to our <Link className="link" to="/pages/terms">terms</Link> and <Link className="link" to="/pages/returns">returns policy</Link>.</p>
        </aside>
      </form>
    </div>
  )
}
