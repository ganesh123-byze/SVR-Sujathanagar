import { useState } from 'react'
import { Link } from 'react-router-dom'
import { EmptyState, ErrorState, PageLoader, StatusBadge, useSeo } from '../../components/ui'
import { dateTime, rupees } from '../../lib/format'
import { AreaChart, Avatar, Delta, Segmented, Sparkline } from './charts'
import { PALETTE, compactRupees } from './chartUtils'
import { PageHead } from './components'
import { useAnalytics, useDashboard } from './hooks'
import { Insights } from './Insights'

function Kpi({ label, value, delta, spark, step, color, foot }: {
  label: string; value: string | number; delta?: number | null; spark: number[]; step?: boolean; color: string; foot: string
}) {
  return (
    <div className="panel kpi-card">
      <div className="kpi-top"><span className="kpi-label">{label}</span>{delta !== undefined && <Delta value={delta} />}</div>
      <div className="kpi-value">{value}</div>
      <div className="kpi-foot"><span className="small muted">{foot}</span><Sparkline values={spark} step={step} color={color} /></div>
    </div>
  )
}

const pct = (now: number, before: number): number | null => (before === 0 ? null : Math.round(((now - before) * 1000) / before) / 10)

export default function Dashboard() {
  useSeo('Admin dashboard')
  const { data, isLoading, error, refetch } = useDashboard(30)
  const insights = useAnalytics(30)
  const [metric, setMetric] = useState<'sales' | 'orders'>('sales')
  const [day, setDay] = useState<string | null>(null)
  if (isLoading) return <PageLoader />
  if (error || !data) return <ErrorState error={error} onRetry={() => refetch()} />

  const c = data.counts
  const d = data.daily
  const today = d[d.length - 1]
  const yesterday = d[d.length - 2]
  const picked = d.find((x) => x.date === day)
  const attention = [
    { label: 'To ship', n: c.pending, to: '/admin/orders?status=placed', alert: c.pending > 0 },
    { label: 'Awaiting payment', n: c.awaiting_payment, to: '/admin/orders?status=pending_payment' },
    { label: 'Cancellation requests', n: c.cancellation_requests, to: '/admin/orders?cancellation_requested=1', alert: c.cancellation_requests > 0 },
    { label: 'On the way', n: c.shipped, to: '/admin/orders?status=shipped' },
    { label: 'Delivered', n: c.completed, to: '/admin/orders?status=delivered' },
    { label: 'Cancelled', n: c.cancelled, to: '/admin/orders?status=cancelled' },
  ]

  return (
    <>
      <PageHead title="Dashboard">
        <Link className="btn btn-primary btn-sm" to="/admin/products/new">Add product</Link>
      </PageHead>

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
          <div className="panel-head">
            <h2>Sales overview</h2>
            <Segmented value={metric} onChange={setMetric} options={[{ value: 'sales', label: 'Revenue' }, { value: 'orders', label: 'Orders' }]} />
          </div>
          <AreaChart height={450} integer={metric === 'orders'} selected={day} onSelect={setDay} color={metric === 'sales' ? PALETTE[0] : PALETTE[2]}
            format={metric === 'sales' ? compactRupees : (v) => String(Math.round(v))}
            points={d.map((x) => ({
              key: x.date, label: new Date(x.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }),
              value: metric === 'sales' ? x.sales : x.orders, detail: `${rupees(x.sales)} · ${x.orders} orders`,
            }))} />
          <p className="small muted" style={{ marginTop: 10 }}>
            {picked ? `${picked.date}: ${rupees(picked.sales)} from ${picked.orders} orders.` : 'Move over the chart for daily details. Click to pin a day.'}
          </p>
        </section>

        <div className="stack" style={{ gap: 'var(--s-4)' }}>
          <section className="panel">
            <div className="panel-head"><h2>Order status</h2><Link className="link small" to="/admin/orders">All orders</Link></div>
            <div className="chips">
              {attention.map((a) => (
                <Link key={a.label} to={a.to} className={`chip-link ${a.alert ? 'alert' : ''}`}>{a.label} <b>{a.n}</b></Link>
              ))}
            </div>
          </section>
          <Insights items={insights.data?.insights ?? []} />
        </div>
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
