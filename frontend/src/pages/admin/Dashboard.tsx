import { Link } from 'react-router-dom'
import { EmptyState, ErrorState, PageLoader, StatusBadge, useSeo } from '../../components/ui'
import { dateTime, rupees } from '../../lib/format'
import { PageHead } from './components'
import { useState } from 'react'
import { InteractiveBars } from './charts'
import { Insights } from './Insights'
import { useAnalytics, useDashboard } from './hooks'

function Stat({ label, value, red, to }: { label: string; value: string | number; red?: boolean; to?: string }) {
  const body = (
    <div className={`stat ${red ? 'red' : ''}`}>
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
    </div>
  )
  return to ? <Link to={to}>{body}</Link> : body
}

export default function Dashboard() {
  useSeo('Admin dashboard')
  const { data, isLoading, error, refetch } = useDashboard(30)
  const insights = useAnalytics(30)
  const [day, setDay] = useState<string | null>(null)
  if (isLoading) return <PageLoader />
  if (error || !data) return <ErrorState error={error} onRetry={() => refetch()} />

  const picked = data.daily.find((d) => d.date === day)
  const c = data.counts
  return (
    <>
      <PageHead title="Dashboard">
        <Link className="btn btn-primary btn-sm" to="/admin/products/new">Add product</Link>
      </PageHead>

      <Insights items={insights.data?.insights ?? []} />

      <div className="stat-grid">
        <Stat label="Today's sales" value={rupees(data.today.sales)} red />
        <Stat label="Today's orders" value={data.today.orders} red />
        <Stat label="Total sales" value={rupees(data.total.sales)} />
        <Stat label="Total orders" value={data.total.orders} />
        <Stat label="Pending (to ship)" value={c.pending} to="/admin/orders?status=placed" />
        <Stat label="Awaiting payment" value={c.awaiting_payment} to="/admin/orders?status=pending_payment" />
        <Stat label="Completed" value={c.completed} to="/admin/orders?status=delivered" />
        <Stat label="Cancelled" value={c.cancelled} to="/admin/orders?status=cancelled" />
        <Stat label="Cancellation requests" value={c.cancellation_requests} red={c.cancellation_requests > 0}
          to="/admin/orders?cancellation_requested=1" />
        <Stat label={`Sales, last ${data.period.days} days`} value={rupees(data.period.sales)} />
      </div>

      <div className="card" style={{ marginTop: 'var(--s-4)' }}>
        <h2>Daily sales — last {data.period.days} days</h2>
        <InteractiveBars selected={day} onSelect={setDay} title={(i) => i.label}
          items={data.daily.map((d) => ({ key: d.date, label: d.date, value: d.sales, detail: `${rupees(d.sales)} · ${d.orders} orders` }))} />
        <p className="small muted" style={{ marginTop: 8 }}>
          {picked ? `${picked.date}: ${rupees(picked.sales)} from ${picked.orders} orders.` : 'Hover a bar for details, click to pin a day.'}
        </p>
      </div>

      <div className="two-col" style={{ marginTop: 'var(--s-4)' }}>
        <div className="card">
          <div className="row-between" style={{ marginBottom: 'var(--s-3)' }}>
            <h2 style={{ margin: 0 }}>Recent orders</h2>
            <Link className="link small" to="/admin/orders">View all</Link>
          </div>
          {data.recent_orders.length === 0 ? (
            <EmptyState title="No orders yet">New orders will appear here.</EmptyState>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Order</th><th>Customer</th><th>Status</th><th className="num">Total</th><th>Date</th></tr></thead>
                <tbody>
                  {data.recent_orders.map((o) => (
                    <tr key={o.id}>
                      <td><Link className="link" to={`/admin/orders/${o.id}`}>{o.order_number}</Link></td>
                      <td>{o.customer_name}</td>
                      <td><StatusBadge status={o.status} /></td>
                      <td className="num">{rupees(o.total)}</td>
                      <td className="small muted">{dateTime(o.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        <div className="card">
          <div className="row-between" style={{ marginBottom: 'var(--s-3)' }}>
            <h2 style={{ margin: 0 }}>Low stock</h2>
            <Link className="link small" to="/admin/products?status=low_stock">View all</Link>
          </div>
          {data.low_stock.length === 0 ? (
            <p className="muted small">All products are above their low-stock level.</p>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Product</th><th className="num">Stock</th></tr></thead>
                <tbody>
                  {data.low_stock.map((v) => (
                    <tr key={v.variant_id}>
                      <td>
                        <Link className="link" to={`/admin/products/${v.product_id}`}>{v.product_name}</Link>
                        <div className="small muted">{v.label ? `${v.label} · ` : ''}{v.sku}</div>
                      </td>
                      <td className={`num ${v.stock === 0 ? 'text-danger' : ''}`}>{v.stock === 0 ? 'Out' : v.stock}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </>
  )
}
