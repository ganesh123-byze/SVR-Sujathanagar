import { useEffect, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../../api/client'
import type { AdminOrder } from '../../api/types'
import { Alert, ErrorState, Modal, PageLoader, Spinner, StatusBadge, errorMessage, useSeo } from '../../components/ui'
import { useToast } from '../../context/app'
import { STATUS_LABELS, dateTime, rupees, toPaise } from '../../lib/format'
import { ConfirmModal, Field, PageHead, SaveButton } from './components'
import { whatsappLink } from './whatsapp'

interface Msg { id: number; channel: string; event: string; recipient: string; status: 'sent' | 'failed' | 'skipped'; detail: string; created_at: string }

/** WhatsApp messages sent to the customer for this order, and why any did not go through. */
function MessagesCard({ orderId, order }: { orderId: string | undefined; order: AdminOrder }) {
  const { data } = useQuery({
    queryKey: ['admin', 'order', orderId, 'messages'],
    queryFn: () => api<Msg[]>(`/admin/orders/${orderId}/messages`),
    refetchInterval: 6000,
  })
  const link = whatsappLink(order)
  return (
    <div className="card">
      <h2>Customer messages</h2>
      {link ? (
        <div style={{ marginBottom: 'var(--s-4)' }}>
          <a className="btn btn-outline btn-sm" href={link} target="_blank" rel="noreferrer">Send on WhatsApp</a>
          <p className="small muted" style={{ marginTop: 6 }}>Opens WhatsApp with an update for the current status. Press Send there.</p>
        </div>
      ) : <p className="small muted">This phone number cannot be opened in WhatsApp.</p>}
      {!data?.length ? <p className="muted small">No automatic messages recorded. Messages sent with the button above are not tracked here.</p> : (
        <ol className="timeline">
          {data.map((m) => (
            <li key={m.id}>
              <div className="row wrap">
                <span className={`pill ${m.status === 'sent' ? 'good' : m.status === 'failed' ? 'bad' : ''}`}>
                  {m.status === 'sent' ? 'Sent' : m.status === 'failed' ? 'Failed' : 'Not sent'}
                </span>
                <b className="small">{(STATUS_LABELS[m.event] ?? m.event.replace(/_/g, ' '))}</b>
                <span className="small muted">{dateTime(m.created_at)} · {m.recipient}</span>
              </div>
              {m.detail && <div className="small" style={{ marginTop: 4 }}>{m.detail}</div>}
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}

export default function OrderDetail() {
  const { id } = useParams()
  const qc = useQueryClient()
  const toast = useToast()
  const key = ['admin', 'order', id]
  const { data: order, isLoading, error, refetch } = useQuery({
    queryKey: key,
    queryFn: () => api<AdminOrder>(`/admin/orders/${id}`),
  })
  useSeo(order ? `Order ${order.order_number}` : 'Order')

  const onSaved = (o: AdminOrder, msg: string) => {
    qc.setQueryData(key, o)
    qc.invalidateQueries({ queryKey: ['admin', 'orders'] })
    qc.invalidateQueries({ queryKey: ['admin', 'dashboard'] })
    toast(msg)
  }

  // ------------------------------------------------ status
  const [newStatus, setNewStatus] = useState('')
  const [note, setNote] = useState('')
  const [restock, setRestock] = useState(false)
  const [confirmCancel, setConfirmCancel] = useState<null | { note: string }>(null)
  const status = useMutation({
    mutationFn: (body: { status: string; note: string; restock: boolean }) =>
      api<AdminOrder>(`/admin/orders/${id}/status`, { method: 'POST', body }),
    onSuccess: (o) => {
      onSaved(o, `Status updated to ${STATUS_LABELS[o.status] ?? o.status}`)
      setNewStatus('')
      setNote('')
      setRestock(false)
      setConfirmCancel(null)
    },
    onError: (e) => toast(errorMessage(e), 'error'),
  })
  const reject = useMutation({
    mutationFn: () => api<AdminOrder>(`/admin/orders/${id}/reject-cancellation`, { method: 'POST', body: { note: '' } }),
    onSuccess: (o) => onSaved(o, 'Cancellation request declined'),
    onError: (e) => toast(errorMessage(e), 'error'),
  })

  // ------------------------------------------------ shipping
  const [ship, setShip] = useState({ courier_name: '', tracking_number: '', tracking_url: '' })
  useEffect(() => {
    if (order) setShip({ courier_name: order.courier_name ?? '', tracking_number: order.tracking_number ?? '', tracking_url: order.tracking_url ?? '' })
  }, [order])
  const shipping = useMutation({
    mutationFn: () => api<AdminOrder>(`/admin/orders/${id}/shipping`, { method: 'PUT', body: ship }),
    onSuccess: (o) => onSaved(o, 'Shipping details saved'),
  })

  // ------------------------------------------------ refund
  const [refundOpen, setRefundOpen] = useState(false)
  const [refundAmt, setRefundAmt] = useState('')
  const refund = useMutation({
    mutationFn: (amount: number | null) => api<AdminOrder>(`/admin/orders/${id}/refund`, { method: 'POST', body: { amount } }),
    onSuccess: (o) => { onSaved(o, 'Refund issued'); setRefundOpen(false); setRefundAmt('') },
  })

  if (isLoading) return <PageLoader />
  if (error || !order) return <ErrorState error={error} onRetry={() => refetch()} />

  const refundable = order.payments.filter((p) => ['paid', 'partially_refunded', 'paid_duplicate'].includes(p.status))
  const maxRefund = refundable[0] ? refundable[0].amount - refundable[0].refunded_amount : 0

  const submitStatus = (e: FormEvent) => {
    e.preventDefault()
    if (!newStatus) return
    if (newStatus === 'cancelled') setConfirmCancel({ note })
    else status.mutate({ status: newStatus, note, restock })
  }

  return (
    <>
      <PageHead title={`Order ${order.order_number}`}>
        <Link className="btn btn-ghost btn-sm" to="/admin/orders">← All orders</Link>
      </PageHead>
      <div className="row wrap" style={{ marginBottom: 'var(--s-4)' }}>
        <StatusBadge status={order.status} />
        <StatusBadge status={order.payment_status} kind="payment" />
        <span className="badge">{order.payment_method === 'cod' ? 'Cash on Delivery' : 'Online payment'}</span>
        <span className="small muted">Placed {dateTime(order.created_at)}</span>
      </div>

      {order.cancellation_requested && (
        <div className="card" style={{ borderColor: 'var(--danger)', marginBottom: 'var(--s-4)' }}>
          <h2>Customer requested cancellation</h2>
          <p className="small" style={{ marginBottom: 'var(--s-3)' }}>Reason: {order.cancellation_reason || '—'}</p>
          <div className="row wrap">
            {order.allowed_transitions.includes('cancelled') && (
              <button className="btn btn-danger btn-sm" onClick={() => setConfirmCancel({ note: 'Cancellation request approved' })}>
                Approve &amp; cancel order
              </button>
            )}
            <button className="btn btn-outline btn-sm" disabled={reject.isPending} onClick={() => reject.mutate()}>Decline request</button>
          </div>
        </div>
      )}

      <div className="two-col">
        <div>
          <div className="card">
            <h2>Items</h2>
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Product</th><th>SKU</th><th className="num">Price</th><th className="num">Qty</th><th className="num">Total</th></tr></thead>
                <tbody>
                  {order.items.map((i, idx) => (
                    <tr key={idx}>
                      <td>
                        <div className="row">
                          {i.image_url && <img className="thumb" src={i.image_url} alt="" />}
                          <div>
                            {i.product_id ? <Link className="link" to={`/admin/products/${i.product_id}`}>{i.product_name}</Link> : i.product_name}
                            {i.variant_label && <div className="small muted">{i.variant_label}</div>}
                          </div>
                        </div>
                      </td>
                      <td className="small">{i.sku}</td>
                      <td className="num">{rupees(i.unit_price)}</td>
                      <td className="num">{i.quantity}</td>
                      <td className="num">{rupees(i.line_total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <dl className="kv" style={{ marginTop: 'var(--s-4)', maxWidth: 340, marginLeft: 'auto' }}>
              <dt>Subtotal</dt><dd className="num">{rupees(order.subtotal)}</dd>
              {order.discount > 0 && (<><dt>Discount {order.coupon_code && `(${order.coupon_code})`}</dt><dd className="num">−{rupees(order.discount)}</dd></>)}
              <dt>Delivery</dt><dd className="num">{order.delivery_fee ? rupees(order.delivery_fee) : 'Free'}</dd>
              <dt><strong>Total</strong></dt><dd className="num"><strong>{rupees(order.total)}</strong></dd>
            </dl>
          </div>

          <div className="card">
            <h2>Update status</h2>
            {order.allowed_transitions.length === 0 ? (
              <p className="muted small">This order is in a final state; no further status changes are possible.</p>
            ) : (
              <form className="stack" onSubmit={submitStatus}>
                <div className="grid-2">
                  <Field label="New status" htmlFor="new-status">
                    <select id="new-status" className="select" value={newStatus} onChange={(e) => setNewStatus(e.target.value)} required>
                      <option value="">Choose…</option>
                      {order.allowed_transitions.map((s) => <option key={s} value={s}>{STATUS_LABELS[s] ?? s}</option>)}
                    </select>
                  </Field>
                  <Field label="Note (optional)" htmlFor="status-note" hint="Saved in the order history.">
                    <input id="status-note" className="input" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
                  </Field>
                </div>
                {newStatus === 'returned' && (
                  <label className="checkbox">
                    <input type="checkbox" checked={restock} onChange={(e) => setRestock(e.target.checked)} />
                    Item is undamaged — add it back to stock
                  </label>
                )}
                {newStatus === 'shipped' && !order.tracking_number && (
                  <Alert kind="info">Tip: add the courier and tracking number below so the customer receives them in the email.</Alert>
                )}
                <div><SaveButton busy={status.isPending}>Update status</SaveButton></div>
              </form>
            )}
          </div>

          <div className="card">
            <h2>Shipping details</h2>
            <form className="stack" onSubmit={(e) => { e.preventDefault(); shipping.mutate() }}>
              <div className="grid-2">
                <Field label="Courier" htmlFor="courier">
                  <input id="courier" className="input" maxLength={80} value={ship.courier_name}
                    onChange={(e) => setShip({ ...ship, courier_name: e.target.value })} placeholder="e.g. Delhivery" />
                </Field>
                <Field label="Tracking number" htmlFor="tracking">
                  <input id="tracking" className="input" maxLength={80} value={ship.tracking_number}
                    onChange={(e) => setShip({ ...ship, tracking_number: e.target.value })} />
                </Field>
              </div>
              <Field label="Tracking link (optional)" htmlFor="tracking-url" hint="Must start with https://">
                <input id="tracking-url" className="input" type="url" maxLength={300} value={ship.tracking_url}
                  onChange={(e) => setShip({ ...ship, tracking_url: e.target.value })} />
              </Field>
              {shipping.error && <Alert>{errorMessage(shipping.error)}</Alert>}
              <div><SaveButton busy={shipping.isPending}>Save shipping details</SaveButton></div>
            </form>
          </div>

          <MessagesCard orderId={id} order={order} />

          <div className="card">
            <h2>History</h2>
            <ol className="timeline">
              {[...order.history].reverse().map((h, idx) => (
                <li key={idx}>
                  <div className="row wrap"><StatusBadge status={h.to_status} /><span className="small muted">{dateTime(h.created_at)} · {h.actor}</span></div>
                  {h.note && <div className="small" style={{ marginTop: 4 }}>{h.note}</div>}
                </li>
              ))}
            </ol>
          </div>
        </div>

        <div>
          <div className="card">
            <h2>Customer</h2>
            <dl className="kv">
              <dt>Name</dt><dd>{order.customer_name}</dd>
              <dt>Phone</dt><dd><a className="link" href={`tel:${order.phone}`}>{order.phone}</a></dd>
              <dt>Email</dt><dd style={{ wordBreak: 'break-all' }}><a className="link" href={`mailto:${order.email}`}>{order.email}</a></dd>
              <dt>Account</dt><dd>{order.user_id ? 'Registered customer' : 'Guest checkout'}</dd>
            </dl>
          </div>
          <div className="card">
            <h2>Delivery address</h2>
            <p className="small">
              {order.customer_name}<br />
              {order.address_line1}<br />
              {order.address_line2 && <>{order.address_line2}<br /></>}
              {order.landmark && <>Landmark: {order.landmark}<br /></>}
              {order.city}, {order.state} – <strong>{order.pincode}</strong>
            </p>
            {order.customer_note && <p className="small" style={{ marginTop: 'var(--s-3)' }}><strong>Note:</strong> {order.customer_note}</p>}
          </div>
          <div className="card">
            <h2>Payments</h2>
            {order.payments.length === 0 ? <p className="small muted">No payment records.</p> : (
              <ul className="stack" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
                {order.payments.map((p) => (
                  <li key={p.id} className="small">
                    <div className="row-between">
                      <strong>{rupees(p.amount)}</strong>
                      <span className={`badge ${p.status === 'paid' ? 'badge-success' : p.status === 'failed' ? 'badge-danger' : p.status.includes('refund') ? 'badge-warning' : ''}`}>
                        {p.status.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <div className="muted">{p.provider} · {p.provider_payment_id ?? p.provider_order_id ?? '—'}</div>
                    {p.refunded_amount > 0 && <div className="muted">Refunded {rupees(p.refunded_amount)}</div>}
                    <div className="muted">{dateTime(p.created_at)}</div>
                  </li>
                ))}
              </ul>
            )}
            {refundable.length > 0 && maxRefund > 0 && (
              <button className="btn btn-outline btn-sm btn-block" style={{ marginTop: 'var(--s-4)' }} onClick={() => setRefundOpen(true)}>
                Issue refund
              </button>
            )}
          </div>
        </div>
      </div>

      {confirmCancel && (
        <ConfirmModal
          title="Cancel this order?"
          message={<>Order <strong>{order.order_number}</strong> will be cancelled and its items returned to stock (if not yet shipped). The customer will be emailed.
            {order.payment_status === 'paid' && <p className="small" style={{ marginTop: 8 }}>This order was paid online — issue a refund afterwards.</p>}</>}
          confirmLabel="Cancel order"
          busy={status.isPending}
          onClose={() => setConfirmCancel(null)}
          onConfirm={() => status.mutate({ status: 'cancelled', note: confirmCancel.note, restock: false })}
        />
      )}

      {refundOpen && (
        <Modal title="Issue refund" onClose={() => setRefundOpen(false)}>
          <form className="stack" onSubmit={(e) => {
            e.preventDefault()
            const amt = refundAmt.trim() ? toPaise(refundAmt) : null
            if (refundAmt.trim() && (!amt || amt <= 0)) return
            refund.mutate(amt)
          }}>
            <p className="small">Refundable: <strong>{rupees(maxRefund)}</strong>. The money is returned to the customer's original payment method by the gateway.</p>
            <Field label="Amount (₹)" htmlFor="refund-amt" hint="Leave empty to refund the full remaining amount.">
              <input id="refund-amt" className="input" inputMode="decimal" value={refundAmt} onChange={(e) => setRefundAmt(e.target.value)}
                placeholder={(maxRefund / 100).toString()} />
            </Field>
            {refund.error && <Alert>{errorMessage(refund.error)}</Alert>}
            <div className="form-actions">
              <button type="button" className="btn btn-outline" onClick={() => setRefundOpen(false)}>Cancel</button>
              <button className="btn btn-danger" disabled={refund.isPending}>{refund.isPending && <Spinner small />} Refund</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  )
}
