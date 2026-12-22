import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ErrorState, PageLoader, useSeo } from '../../components/ui'
import { dateTime, rupees } from '../../lib/format'
import { InteractiveBars, Segmented } from './charts'
import { PageHead } from './components'
import { Insights } from './Insights'
import { useAnalytics } from './hooks'

const RANGES = [7, 30, 60, 90]

function Change({ value }: { value: number | null }) {
  if (value === null) return <span className="small muted">no earlier data</span>
  const up = value >= 0
  return (
    <span className="small" style={{ color: up ? '#1a7f37' : 'var(--accent-ink)' }}>
      {up ? '▲' : '▼'} {Math.abs(value)}% vs previous period
    </span>
  )
}

function Kpi({ label, value, extra }: { label: string; value: string | number; extra?: ReactNode }) {
  return (
    <div className="stat">
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      {extra && <div style={{ marginTop: 2 }}>{extra}</div>}
    </div>
  )
}

/** Horizontal bars: each row's width is its share of the largest value. */
function Bars({ rows }: { rows: { label: string; value: number; note?: string }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value))
  if (!rows.length) return <p className="muted small">No data yet.</p>
  return (
    <div style={{ display: 'grid', gap: 10 }}>
      {rows.map((r) => (
        <div key={r.label}>
          <div className="row-between small">
            <span>{r.label}</span>
            <span className="muted">{r.note ?? rupees(r.value)}</span>
          </div>
          <div style={{ background: 'var(--bg-muted)', borderRadius: 4, height: 8, marginTop: 3 }}>
            <div style={{ width: `${(r.value / max) * 100}%`, height: '100%', borderRadius: 4, background: 'var(--gold-500)' }} />
          </div>
        </div>
      ))}
    </div>
  )
}

export default function Analytics() {
  useSeo('Admin analytics')
  const [days, setDays] = useState(30)
  const [metric, setMetric] = useState<'sales' | 'orders'>('sales')
  const [day, setDay] = useState<string | null>(null)
  const { data, isLoading, error, refetch } = useAnalytics(days)
  if (isLoading) return <PageLoader />
  if (error || !data) return <ErrorState error={error} onRetry={() => refetch()} />

  const k = data.kpis
  const peakDay = [...data.weekday].sort((a, b) => b.sales - a.sales)[0]
  const peakHour = [...data.hours].sort((a, b) => b.sales - a.sales)[0]
  const hh = (h: number) => `${h % 12 || 12}${h < 12 ? 'am' : 'pm'}`
  const ab = data.abandoned

  return (
    <>
      <PageHead title="Analytics">
        <Link className="btn btn-sm" to="/admin/analytics/products">Product analytics →</Link>
        <select className="input" style={{ width: 'auto' }} value={days} onChange={(e) => setDays(Number(e.target.value))}
          aria-label="Time range">
          {RANGES.map((d) => <option key={d} value={d}>Last {d} days</option>)}
        </select>
      </PageHead>

      <Insights items={data.insights} />

      <div className="stat-grid">
        <Kpi label="Revenue" value={rupees(k.sales)} extra={<Change value={k.sales_change} />} />
        <Kpi label="Orders" value={k.orders} extra={<Change value={k.orders_change} />} />
        <Kpi label="Average order value" value={rupees(k.aov)} extra={<Change value={k.aov_change} />} />
        <Kpi label="Customers" value={k.customers}
          extra={<span className="small muted">{k.new_customers} new · {k.returning_customers} returning</span>} />
        <Kpi label="Cancelled / returned" value={`${k.cancel_return_rate}%`}
          extra={<span className="small muted">Discounts given: {rupees(k.discount_given)}</span>} />
      </div>

      <div className="card" style={{ marginTop: 'var(--s-4)' }}>
        <div className="row-between" style={{ marginBottom: 'var(--s-3)' }}>
          <h2 style={{ margin: 0 }}>{metric === 'sales' ? 'Revenue' : 'Orders'} per day</h2>
          <Segmented value={metric} onChange={setMetric} options={[{ value: 'sales', label: 'Revenue' }, { value: 'orders', label: 'Orders' }]} />
        </div>
        <InteractiveBars selected={day} onSelect={setDay} title={(i) => i.label}
          items={data.daily.map((d) => ({ key: d.date, label: d.date, value: d[metric], detail: `${rupees(d.sales)} · ${d.orders} orders` }))} />
        <p className="small muted" style={{ marginTop: 8 }}>
          {(() => { const d = data.daily.find((x) => x.date === day); return d ? `${d.date}: ${rupees(d.sales)} from ${d.orders} orders (average ${d.orders ? rupees(Math.round(d.sales / d.orders)) : '—'}).` : 'Hover a bar for details, click to pin a day.' })()}
        </p>
      </div>

      <div className="two-col" style={{ marginTop: 'var(--s-4)', alignItems: 'start' }}>
        <div className="card">
          <h2>Best-selling products</h2>
          <Bars rows={data.top_products.map((p) => ({ label: p.name, value: p.revenue, note: `${rupees(p.revenue)} · ${p.units} sold` }))} />
        </div>
        <div className="card">
          <h2>Revenue by category</h2>
          <Bars rows={data.categories.map((c) => ({ label: c.name, value: c.sales }))} />
        </div>
      </div>

      <div className="two-col" style={{ marginTop: 'var(--s-4)', alignItems: 'start' }}>
        <div className="card">
          <h2>When customers buy</h2>
          <p className="small muted">
            {peakDay && peakDay.sales > 0 ? `Best day: ${peakDay.label}. ` : ''}
            {peakHour && peakHour.sales > 0 ? `Busiest hour: ${hh(peakHour.hour)}.` : ''}
          </p>
          <Bars rows={data.weekday.map((d) => ({ label: d.label, value: d.sales, note: `${rupees(d.sales)} · ${d.orders} orders` }))} />
          <div style={{ marginTop: 'var(--s-3)' }}>
            <InteractiveBars height={120} title={(i) => i.label}
              items={data.hours.map((h) => ({ key: String(h.hour), label: hh(h.hour), value: h.orders, detail: `${h.orders} orders · ${rupees(h.sales)}` }))} />
          </div>
        </div>
        <div className="card">
          <h2>Payment method</h2>
          <Bars rows={data.payment.map((p) => ({ label: p.label, value: p.sales, note: `${rupees(p.sales)} · ${p.orders} orders` }))} />
          <h2 style={{ marginTop: 'var(--s-4)' }}>Top cities</h2>
          <Bars rows={data.cities.map((c) => ({ label: c.label, value: c.sales, note: `${rupees(c.sales)} · ${c.orders} orders` }))} />
        </div>
      </div>

      <div>
        <div className="card" style={{ marginTop: 'var(--s-4)' }}>
          <h2>Top customers</h2>
          {data.top_customers.length === 0 ? <p className="muted small">No customers in this period.</p> : (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Customer</th><th className="num">Orders</th><th className="num">Spent</th></tr></thead>
                <tbody>
                  {data.top_customers.map((c) => (
                    <tr key={c.email}>
                      <td>{c.name}<div className="small muted">{c.email}</div></td>
                      <td className="num">{c.orders}</td>
                      <td className="num">{rupees(c.spent)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      <div className="card" style={{ marginTop: 'var(--s-4)' }}>
        <h2>Abandoned carts</h2>
        <p className="small muted">
          {ab.count} carts with {rupees(ab.value)} of items, left for over an hour. Guest carts have no contact
          details, so only signed-in customers can be followed up.
        </p>
        {ab.carts.length > 0 && (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Customer</th><th className="num">Items</th><th className="num">Value</th><th>Last active</th></tr></thead>
              <tbody>
                {ab.carts.map((c, i) => (
                  <tr key={i}>
                    <td>{c.customer}{c.email && <div className="small muted">{c.email}</div>}</td>
                    <td className="num">{c.items}</td>
                    <td className="num">{rupees(c.value)}</td>
                    <td className="small muted">{dateTime(c.last_active)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  )
}
