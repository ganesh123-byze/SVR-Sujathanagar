import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import type { Cart } from '../../api/types'
import { CheckoutSteps } from '../../components/progress'
import { FreeDeliveryBar, PincodeChecker, QtyStepper } from '../../components/product'
import { EmptyState, ErrorState, PageLoader, errorMessage, useSeo } from '../../components/ui'
import { useCart } from '../../context/app'
import { rupees } from '../../lib/format'

export function SummaryRows({ cart }: { cart: Cart }) {
  return (
    <div className="summary-rows">
      <div><span>Subtotal ({cart.item_count} item{cart.item_count === 1 ? '' : 's'})</span><span>{rupees(cart.subtotal)}</span></div>
      {cart.discount > 0 && (
        <div><span>Coupon ({cart.coupon_code})</span><span className="text-success">−{rupees(cart.discount)}</span></div>
      )}
      <div>
        <span>Delivery</span>
        {cart.delivery_fee === 0 && cart.subtotal > 0 ? <span className="text-success">Free</span> : <span>{rupees(cart.delivery_fee)}</span>}
      </div>
      <div className="summary-total"><span>Total</span><span>{rupees(cart.total)}</span></div>
      <p className="small muted">Prices include all applicable taxes.</p>
    </div>
  )
}

export function CouponBox({ cart }: { cart: Cart }) {
  const { applyCoupon, removeCoupon } = useCart()
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    if (!code.trim()) return
    try {
      await applyCoupon.mutateAsync(code.trim())
      setCode('')
    } catch (err) {
      setError(errorMessage(err))
    }
  }
  if (cart.coupon_code) {
    return (
      <div className="row-between small">
        <span>Coupon <strong>{cart.coupon_code}</strong> applied</span>
        <button className="link" onClick={() => removeCoupon.mutate()}>Remove</button>
      </div>
    )
  }
  return (
    <form onSubmit={submit} className="stack" style={{ gap: 6 }}>
      <label className="label" htmlFor="coupon">Have a coupon?</label>
      <div className="coupon-row">
        <input id="coupon" className="input" value={code} onChange={(e) => setCode(e.target.value)} placeholder="Enter code"
          aria-invalid={!!error} autoComplete="off" />
        <button className="btn btn-outline" disabled={applyCoupon.isPending}>Apply</button>
      </div>
      {(error || cart.coupon_error) && <p className="field-error">{error || cart.coupon_error}</p>}
    </form>
  )
}

export default function CartPage() {
  useSeo('Your bag')
  const navigate = useNavigate()
  const { cart, query, update, remove } = useCart()

  if (query.isLoading) return <PageLoader />
  if (query.isError) return <div className="container"><ErrorState error={query.error} onRetry={() => query.refetch()} /></div>
  if (!cart || cart.lines.length === 0) {
    return (
      <div className="container">
        <EmptyState icon="◇" title="Your bag is empty" action={<Link to="/shop" className="btn btn-primary">Start shopping</Link>}>
          Browse our collections and add something you love.
        </EmptyState>
      </div>
    )
  }

  return (
    <div className="container">
      <CheckoutSteps current={0} />
      <div className="page-head"><h1>Your bag</h1></div>
      <div className="cart-layout">
        <section aria-label="Items in your bag">
          <FreeDeliveryBar amountToFree={cart.amount_to_free_delivery} threshold={cart.free_delivery_threshold} free={cart.free_delivery} />
          {cart.lines.map((l) => (
            <article key={l.variant_id} className="cart-line">
              <Link to={`/product/${l.product_slug}`} className="cart-line-img">
                {l.image_url && <img src={l.image_url} alt={l.product_name} loading="lazy" />}
              </Link>
              <div className="cart-line-info">
                <h3><Link to={`/product/${l.product_slug}`}>{l.product_name}</Link></h3>
                {l.variant_label && <span className="small muted">{l.variant_label}</span>}
                <span className="small">
                  {rupees(l.unit_price)}
                  {l.regular_price > l.unit_price && <s className="muted" style={{ marginLeft: 6 }}>{rupees(l.regular_price)}</s>}
                </span>
                {l.issue && <span className="field-error">{l.issue}</span>}
                <div className="row" style={{ marginTop: 4 }}>
                  <QtyStepper value={l.quantity} max={Math.max(l.max_quantity, 1)} disabled={update.isPending}
                    onChange={(n) => update.mutate({ variant_id: l.variant_id, quantity: n })} />
                  <button className="link small" onClick={() => remove.mutate(l.variant_id)}>Remove</button>
                </div>
              </div>
              <div className="cart-line-total">{rupees(l.line_total)}</div>
            </article>
          ))}
          <Link to="/shop" className="link small" style={{ display: 'inline-block', marginTop: 'var(--s-4)' }}>← Continue shopping</Link>
        </section>

        <aside className="summary" aria-label="Order summary">
          <h2>Order summary</h2>
          <CouponBox cart={cart} />
          <SummaryRows cart={cart} />
          {cart.issues.length > 0 && (
            <div className="alert alert-error">Please fix the items marked above before checkout.</div>
          )}
          <button className="btn btn-primary btn-block" disabled={!cart.can_checkout} onClick={() => navigate('/checkout')}>
            Proceed to checkout
          </button>
          <PincodeChecker initial={cart.pincode} />
        </aside>
      </div>
    </div>
  )
}
