import { Link } from 'react-router-dom'
import { EmptyState, ErrorState, StatusBadge, useSeo } from '../../components/ui'
import { dateTime, rupees } from '../../lib/format'
import { Avatar } from './charts'
import { PALETTE } from './chartUtils'
import { PageHead } from './components'
import { useDashboard } from './hooks'
import { ActionCard, Kpi, PageSkeleton } from './panels'

const pct = (now: number, before: number): number | null => (before === 0 ? null : Math.round(((now - before) * 1000) / before) / 10)

/** "What needs doing today". Trends and rankings live on the Analytics page. */
export default function Dashboard() {
  useSeo('Admin dashboard')
  const { data, isLoading, error, refetch } = useDashboard(30)
  if (isLoading) return <PageSkeleton />
  if (error || !data) return <ErrorState error={error} onRetry={() => refetch()} />

  const c = data.counts
  const d = data.daily
  const today = d[d.length - 1]
  const yesterday = d[d.length - 2]

  return (
    <>
      <PageHead title="Dashboard">
        <Link className="btn btn-sm" to="/admin/analytics">Analytics →</Link>
        <Link className="btn btn-primary btn-sm" to="/admin/products/new">Add product</Link>
      </PageHead>

      <h2 className="section-label">Needs attention</h2>
      <div className="action-grid">
        <ActionCard label="Orders to ship" count={c.pending} to="/admin/orders?status=placed" />
        <ActionCard label="Return requests" count={c.return_requests} to="/admin/orders?status=return_requested" />
        <ActionCard label="Cancellation requests" count={c.cancellation_requests} to="/admin/orders?cancellation_requested=1" />
        <ActionCard label="Low-stock items" count={c.low_stock} to="/admin/products?status=low_stock" />
      </div>

      <h2 className="section-label">Sales</h2>
      <div className="dash-grid kpis">
        <Kpi label="Today's sales" value={rupees(data.today.sales)} delta={yesterday ? pct(today.sales, yesterday.sales) : undefined}
          spark={d.map((x) => x.sales)} color={PALETTE[0]} foot="vs yesterday" />
        <Kpi label="Orders today" value={data.today.orders} delta={yesterday ? pct(today.orders, yesterday.orders) : undefined}
          spark={d.map((x) => x.orders)} step color={PALETTE[2]} foot="vs yesterday" />
        <Kpi label={`Sales, last ${data.period.days} days`} value={rupees(data.period.sales)} spark={d.map((x) => x.sales)}
          color={PALETTE[1]} foot={`${data.period.orders} orders`} />
        <Kpi label="All-time sales" value={rupees(data.total.sales)} spark={d.map((x) => x.sales)} color={PALETTE[3]}
          foot={`${data.total.orders} orders`} />
      </div>

      <div className="dash-grid split" style={{ marginTop: 'var(--s-4)' }}>
        <section className="panel">
          <div className="panel-head"><h2>Recent orders</h2><Link className="link small" to="/admin/orders">View all</Link></div>
          {data.recent_orders.length === 0 ? <EmptyState title="No orders yet">New orders will appear here.</EmptyState> : (
            <div className="mini-list">
              {data.recent_orders.map((o) => (
                <Link key={o.id} to={`/admin/orders/${o.id}`} className="mini-item link">
                  <Avatar name={o.item_name ?? o.customer_name} src={o.image_url} size={46} />
                  <div className="meta">
                    <b>{o.item_name ?? o.order_number}{o.item_count > 1 ? ` +${o.item_count - 1} more` : ''}</b>
                    <span>{o.order_number} · {o.customer_name} · {dateTime(o.created_at)}</span>
                  </div>
                  <StatusBadge status={o.status} />
                  <div className="end">{rupees(o.total)}</div>
                </Link>
              ))}
            </div>
          )}
        </section>

        <section className="panel">
          <div className="panel-head"><h2>Low stock</h2><Link className="link small" to="/admin/products?status=low_stock">View all</Link></div>
          {data.low_stock.length === 0 ? <p className="muted small">All products are above their low-stock level.</p> : (
            <div className="mini-list">
              {data.low_stock.slice(0, 8).map((v) => (
                <Link key={v.variant_id} to={`/admin/products/${v.product_id}`} className="mini-item link">
                  <Avatar name={v.product_name} size={38} />
                  <div className="meta"><b>{v.product_name}</b><span>{v.label ? `${v.label} · ` : ''}{v.sku}</span></div>
                  <span className={`pill ${v.stock === 0 ? 'bad' : ''}`}>{v.stock === 0 ? 'Out of stock' : `${v.stock} left`}</span>
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>
    </>
  )
}
