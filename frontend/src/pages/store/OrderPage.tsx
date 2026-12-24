import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api, ApiError } from '../../api/client'
import { CheckoutSteps, OrderTracker } from '../../components/progress'
import type { Order, PaymentInit } from '../../api/types'
import { Alert, EmptyState, ErrorState, Modal, PageLoader, StatusBadge, errorMessage, useSeo } from '../../components/ui'
import { useToast } from '../../context/app'
import { dateTime, rupees } from '../../lib/format'
import { payWithRazorpay } from '../../lib/payment'

const CANCELLABLE = ['placed', 'confirmed', 'processing']

export default function OrderPage() {
  const { number = '' } = useParams()
  const [sp] = useSearchParams()
  const token = sp.get('t') ?? ''
  const location = useLocation()
  const toast = useToast()
  const qc = useQueryClient()
  const navState = (location.state ?? {}) as { payment?: PaymentInit | null; justPlaced?: boolean }
  const [paying, setPaying] = useState(false)
  const [payMsg, setPayMsg] = useState('')
  const [fakeInit, setFakeInit] = useState<PaymentInit | null>(null)
  const [cancelOpen, setCancelOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [returnOpen, setReturnOpen] = useState(false)
  const [returnReason, setReturnReason] = useState('Damaged')
  const [returnDetails, setReturnDetails] = useState('')
  const autoStarted = useRef(false)
  useSeo(`Order ${number}`)

  const path = `/orders/${number}${token ? `?t=${encodeURIComponent(token)}` : ''}`
  const { data: order, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['order', number, token],
    queryFn: () => api<Order>(path),
    // While awaiting payment, poll so a webhook-confirmed payment shows up automatically.
    refetchInterval: (q) => (q.state.data?.status === 'pending_payment' ? 5000 : false),
  })

  const startPayment = async (init?: PaymentInit | null) => {
    setPayMsg('')
    setPaying(true)
    try {
      const p = init ?? (await api<PaymentInit>('/payments/retry', { method: 'POST', body: { order_number: number, access_token: token } }))
      if (p.provider === 'fake') {
        setFakeInit(p)
        return
      }
      const outcome = await payWithRazorpay(p, number, token)
      if (outcome === 'dismissed') setPayMsg('Payment was not completed. Your items are held for a short time — you can try again.')
      if (outcome === 'failed') setPayMsg("We couldn't confirm the payment yet. If money was debited, this page will update automatically within a few minutes.")
      await refetch()
    } catch (e) {
      setPayMsg(errorMessage(e))
    } finally {
      setPaying(false)
    }
  }

  const fakePay = async (outcome: 'success' | 'failure') => {
    try {
      await api('/payments/fake', { method: 'POST', body: { order_number: number, access_token: token, outcome } })
      setFakeInit(null)
      if (outcome === 'failure') setPayMsg('Simulated payment failure. You can try again.')
      await refetch()
    } catch (e) {
      setPayMsg(errorMessage(e))
    }
  }

  useEffect(() => {
    if (order?.status === 'pending_payment' && navState.justPlaced && !autoStarted.current) {
      autoStarted.current = true
      window.history.replaceState({}, '') // don't auto-open again on refresh
      startPayment(navState.payment)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order?.status])

  const requestCancel = async () => {
    try {
      await api(`/orders/${number}/cancel-request${token ? `?t=${encodeURIComponent(token)}` : ''}`, { method: 'POST', body: { reason } })
      setCancelOpen(false)
      toast('Cancellation request sent. We will update you by email.')
      refetch()
      qc.invalidateQueries({ queryKey: ['my-orders'] })
    } catch (e) {
      toast(errorMessage(e), 'error')
    }
  }

  const requestReturn = async () => {
    try {
      await api(`/orders/${number}/return-request${token ? `?t=${encodeURIComponent(token)}` : ''}`,
        { method: 'POST', body: { reason: returnReason, details: returnDetails.trim() } })
      setReturnOpen(false)
      toast('Return request sent. We will get back to you.')
      refetch()
    } catch (e) {
      toast(errorMessage(e), 'error')
    }
  }

  if (isLoading) return <PageLoader />
  if (isError) {
    if (error instanceof ApiError && error.status === 404) {
      return <div className="container"><EmptyState title="Order not found" action={<Link className="btn btn-outline" to="/account">My orders</Link>}>Please use the link from your confirmation email, or sign in to see your orders.</EmptyState></div>
    }
    return <div className="container"><ErrorState error={error} onRetry={() => refetch()} /></div>
  }
  if (!order) return null

  const pending = order.status === 'pending_payment'
  const success = ['placed', 'confirmed', 'processing', 'packed', 'shipped', 'out_for_delivery', 'delivered'].includes(order.status)

  return (
    <div className="container" style={{ maxWidth: 880 }}>
      {pending && <CheckoutSteps current={2} />}
      <div className="order-hero">
        {pending ? (
          <>
            <div className="tick" style={{ background: 'var(--warning-bg)', color: 'var(--warning)' }}>₹</div>
            <h1>Complete your payment</h1>
            <p className="muted">Order <strong>{order.order_number}</strong> · {rupees(order.total)}</p>
            {order.payment_expires_at && <p className="small muted">Items are reserved until {dateTime(order.payment_expires_at)}.</p>}
            <button className="btn btn-primary" onClick={() => startPayment()} disabled={paying}>{paying ? 'Opening payment…' : `Pay ${rupees(order.total)}`}</button>
          </>
        ) : success ? (
          <>
            <div className="tick">✓</div>
            <h1>{navState.justPlaced || order.status === 'placed' ? 'Thank you for your order!' : 'Order details'}</h1>
            <p className="muted">Order <strong>{order.order_number}</strong> · placed {dateTime(order.created_at)}</p>
            <p className="small muted">A confirmation has been sent to {order.email}.</p>
          </>
        ) : (
          <>
            <h1>Order {order.order_number}</h1>
            <StatusBadge status={order.status} />
          </>
        )}
      </div>

      {payMsg && <div style={{ marginBottom: 'var(--s-5)' }}><Alert kind="warning">{payMsg}</Alert></div>}
      {order.status === 'payment_failed' && (
        <div style={{ marginBottom: 'var(--s-5)' }}>
          <Alert kind="error">Payment was not completed in time, so this order was not placed. If any amount was debited, it will be refunded automatically. <Link className="link" to="/shop">Shop again</Link></Alert>
        </div>
      )}

      {fakeInit && (
        <div className="dev-pay stack" style={{ marginBottom: 'var(--s-6)' }}>
          <strong>Development payment simulator</strong>
          <p className="small">Razorpay keys are not configured, so payments are simulated. This panel never appears in production.</p>
          <div className="row wrap">
            <button className="btn btn-primary" onClick={() => fakePay('success')}>Simulate success ({rupees(fakeInit.amount)})</button>
            <button className="btn btn-outline" onClick={() => fakePay('failure')}>Simulate failure</button>
          </div>
        </div>
      )}

      <div className="stack" style={{ gap: 'var(--s-5)' }}>
        {success && <div className="card"><OrderTracker order={order} /></div>}
        <div className="card">
          <div className="row-between wrap" style={{ marginBottom: 'var(--s-3)' }}>
            <h2 style={{ margin: 0 }}>Items</h2>
            <div className="row"><StatusBadge status={order.status} /><StatusBadge kind="payment" status={order.payment_status} /></div>
          </div>
          <div className="mini-lines" style={{ maxHeight: 'none' }}>
            {order.items.map((i, n) => (
              <div key={n} className="mini-line">
                {i.image_url ? <img src={i.image_url} alt="" /> : <div className="ph" />}
                <span>{i.product_name}{i.variant_label && <span className="muted"> · {i.variant_label}</span>}<br /><span className="muted">{rupees(i.unit_price)} × {i.quantity}</span></span>
                <span>{rupees(i.line_total)}</span>
              </div>
            ))}
          </div>
          <div className="summary-rows" style={{ marginTop: 'var(--s-4)' }}>
            <div><span>Subtotal</span><span>{rupees(order.subtotal)}</span></div>
            {order.discount > 0 && <div><span>Coupon ({order.coupon_code})</span><span className="text-success">−{rupees(order.discount)}</span></div>}
            <div><span>Delivery</span>{order.delivery_fee === 0 ? <span className="text-success">Free</span> : <span>{rupees(order.delivery_fee)}</span>}</div>
            <div className="summary-total"><span>Total</span><span>{rupees(order.total)}</span></div>
            <div><span className="muted">Payment</span><span>{order.payment_method === 'cod' ? 'Cash on Delivery' : 'Online'}</span></div>
          </div>
        </div>

        <div className="grid-2">
          <div className="card">
            <h2>Delivery address</h2>
            <p className="small">
              {order.customer_name}<br />{order.address_line1}<br />
              {order.address_line2 && <>{order.address_line2}<br /></>}
              {order.landmark && <>Near {order.landmark}<br /></>}
              {order.city}, {order.state} – {order.pincode}<br />📞 {order.phone}
            </p>
          </div>
          <div className="card">
            <h2>Tracking</h2>
            {order.tracking_number ? (
              <p className="small">
                {order.courier_name}<br />Tracking no. <strong>{order.tracking_number}</strong><br />
                {order.tracking_url && <a className="link" href={order.tracking_url} target="_blank" rel="noopener noreferrer">Track shipment</a>}
              </p>
            ) : <p className="small muted">Tracking details will appear here once your order is shipped.</p>}
          </div>
        </div>

        <div className="card">
          <h2>Order updates</h2>
          <ul className="order-timeline">
            {[...order.history].reverse().map((h, n) => (
              <li key={n}><span><strong>{h.to_status === h.from_status ? 'Update' : (h.to_status.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase()))}</strong>
                <span className="muted"> · {dateTime(h.created_at)}</span></span></li>
            ))}
          </ul>
        </div>

        {CANCELLABLE.includes(order.status) && (
          order.cancellation_requested
            ? <Alert kind="info">Your cancellation request has been received and is being reviewed.</Alert>
            : <button className="link" style={{ alignSelf: 'flex-start' }} onClick={() => setCancelOpen(true)}>Request cancellation</button>
        )}
        {order.status === 'delivered' && (
          <button className="link" style={{ alignSelf: 'flex-start' }} onClick={() => setReturnOpen(true)}>Request a return</button>
        )}
        {order.status === 'return_requested' && <Alert kind="info">Your return request has been received and is being reviewed.</Alert>}
        <Link to="/shop" className="btn btn-outline" style={{ alignSelf: 'center' }}>Continue shopping</Link>
      </div>

      {returnOpen && (
        <Modal title="Request a return" onClose={() => setReturnOpen(false)}>
          <div className="stack">
            <p className="small muted">Please read the <Link className="link" to="/pages/returns">refund &amp; return policy</Link>. Send photos of the product and package to us on WhatsApp.</p>
            <div className="field">
              <label htmlFor="return-reason">Reason</label>
              <select id="return-reason" className="select" value={returnReason} onChange={(e) => setReturnReason(e.target.value)}>
                {['Damaged', 'Defective', 'Wrong item', 'Item missing', 'Not as described'].map((r) => <option key={r}>{r}</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="return-details">What happened?</label>
              <textarea id="return-details" className="textarea" value={returnDetails} maxLength={300} onChange={(e) => setReturnDetails(e.target.value)} />
            </div>
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <button className="btn btn-ghost" onClick={() => setReturnOpen(false)}>Close</button>
              <button className="btn btn-primary" disabled={returnDetails.trim().length < 5} onClick={requestReturn}>Send request</button>
            </div>
          </div>
        </Modal>
      )}

      {cancelOpen && (
        <Modal title="Request cancellation" onClose={() => setCancelOpen(false)}>
          <div className="stack">
            <div className="field">
              <label htmlFor="reason">Reason</label>
              <textarea id="reason" className="textarea" value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} />
            </div>
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <button className="btn btn-ghost" onClick={() => setCancelOpen(false)}>Keep order</button>
              <button className="btn btn-primary" disabled={reason.trim().length < 3} onClick={requestCancel}>Send request</button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}
