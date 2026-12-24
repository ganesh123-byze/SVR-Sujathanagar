import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useCart } from '../context/app'
import { rupees } from '../lib/format'
import { FreeDeliveryBar } from './product'

export const showMiniCart = () => window.dispatchEvent(new Event('svr:added'))

/** Slide-in summary shown after "Add to bag", so the customer can keep browsing or check out. */
export default function MiniCart() {
  const [open, setOpen] = useState(false)
  const { cart } = useCart()
  const { pathname } = useLocation()

  useEffect(() => {
    const show = () => setOpen(true)
    window.addEventListener('svr:added', show)
    return () => window.removeEventListener('svr:added', show)
  }, [])
  useEffect(() => setOpen(false), [pathname])
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open])

  if (!open || !cart) return null
  return (
    <div className="drawer-backdrop minicart-backdrop" onClick={() => setOpen(false)}>
      <aside className="minicart" role="dialog" aria-label="Added to your bag" onClick={(e) => e.stopPropagation()}>
        <div className="row-between">
          <h2>Added to your bag</h2>
          <button className="icon-btn" aria-label="Close" onClick={() => setOpen(false)}>✕</button>
        </div>
        <FreeDeliveryBar amountToFree={cart.amount_to_free_delivery} threshold={cart.free_delivery_threshold} free={cart.free_delivery} />
        <div className="minicart-lines">
          {cart.lines.map((l) => (
            <div key={l.variant_id} className="mini-line">
              {l.image_url ? <img src={l.image_url} alt="" /> : <div className="ph" />}
              <span>{l.product_name}<br /><span className="muted">{l.variant_label ? `${l.variant_label} · ` : ''}Qty {l.quantity}</span></span>
              <span>{rupees(l.line_total)}</span>
            </div>
          ))}
        </div>
        <div className="row-between"><span>Subtotal</span><strong>{rupees(cart.subtotal)}</strong></div>
        <Link className="btn btn-primary btn-block" to="/cart">View bag &amp; checkout</Link>
        <button className="btn btn-outline btn-block" onClick={() => setOpen(false)}>Continue shopping</button>
      </aside>
    </div>
  )
}
