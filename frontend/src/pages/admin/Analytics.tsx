import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ErrorState, PageLoader, useSeo } from '../../components/ui'
import { dateTime, rupees } from '../../lib/format'
import { Avatar, AreaChart, Delta, Donut, InteractiveBars, Segmented, Sparkline } from './charts'
import { PALETTE, compactRupees } from './chartUtils'
import { PageHead } from './components'
import { Insights } from './Insights'
import { useAnalytics } from './hooks'

type Metric = 'sales' | 'orders' | 'aov'

function Kpi({ label, value, delta, spark, step, color }: {
  label: string; value: string | number; delta?: number | null; spark: number[]; step?: boolean; color: string
}) {
  return (
    <div className="panel kpi-card">
      <div className="kpi-top"><span className="kpi-label">{label}</span>{delta !== undefined && <Delta value={delta} />}</div>
      <div className="kpi-value">{value}</div>
      <div className="kpi-foot"><span className="small muted nowrap">vs prev. period</span><Sparkline values={spark} step={step} color={color} /></div>
    </div>
  )
}

function Panel({ title, children, right }: { title: string; children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <section className="panel">
      <div className="panel-head"><h2>{title}</h2>{right}</div>
      {children}
    </section>
  )
}

export default function Analytics() {
  useSeo('Admin analytics')
  const [days, setDays] = useState(30)
  const [metric, setMetric] = useState<Metric>('sales')
  const [day, setDay] = useState<string | null>(null)
  const { data, isLoading, error, refetch } = useAnalytics(days)
  if (isLoading) return <PageLoader />
  if (error || !data) return <ErrorState error={error} onRetry={() => refetch()} />

  const k = data.kpis
  const aov = (d: { sales: number; orders: number }) => (d.orders ? Math.round(d.sales / d.orders) : 0)
  const series = {
    sales: { name: 'Revenue', fmt: compactRupees, val: (d: Analytics0['daily'][number]) => d.sales, full: rupees },
    orders: { name: 'Orders', fmt: (v: number) => String(Math.round(v)), val: (d: Analytics0['daily'][number]) => d.orders, full: (v: number) => `${v} orders` },
    aov: { name: 'Average order', fmt: compactRupees, val: aov, full: rupees },
  }[metric]
  const hh = (h: number) => `${h % 12 || 12}${h < 12 ? 'am' : 'pm'}`
  const peakDay = [...data.weekday].sort((a, b) => b.sales - a.sales)[0]
  const peakHour = [...data.hours].sort((a, b) => b.sales - a.sales)[0]
  const topSales = Math.max(1, ...data.top_products.map((p) => p.revenue))
  const ab = data.abandoned
  const picked = data.daily.find((d) => d.date === day)

  return (
    <>
      <PageHead title="Analytics">
        <Link className="btn btn-sm" to="/admin/analytics/products">Product analytics →</Link>
        <select className="input" style={{ width: 'auto' }} value={days} onChange={(e) => { setDays(Number(e.target.value)); setDay(null) }} aria-label="Time range">
          {[7, 30, 60, 90].map((d) => <option key={d} value={d}>Last {d} days</option>)}
        </select>
      </PageHead>

      <div className="dash-grid kpis">
        <Kpi label="Total revenue" value={rupees(k.sales)} delta={k.sales_change} spark={data.daily.map((d) => d.sales)} color={PALETTE[0]} />
        <Kpi label="Orders" value={k.orders} delta={k.orders_change} spark={data.daily.map((d) => d.orders)} step color={PALETTE[2]} />
        <Kpi label="Average order value" value={rupees(k.aov)} delta={k.aov_change} spark={data.daily.map(aov)} color={PALETTE[1]} />
        <Kpi label="Customers" value={k.customers} spark={data.daily.map((d) => d.customers)} step color={PALETTE[3]} />
      </div>

      <div className="dash-grid split" style={{ marginTop: 'var(--s-4)' }}>
        <Panel title="Sales analytics" right={
          <Segmented<Metric> value={metric} onChange={setMetric}
            options={[{ value: 'sales', label: 'Revenue' }, { value: 'orders', label: 'Orders' }, { value: 'aov', label: 'Avg order' }]} />}>
          <AreaChart height={450} integer={metric === 'orders'} format={series.fmt} selected={day} onSelect={setDay}
            color={metric === 'orders' ? PALETTE[2] : metric === 'aov' ? PALETTE[1] : PALETTE[0]}
            points={data.daily.map((d) => ({
              key: d.date, label: new Date(d.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }), value: series.val(d),
              detail: `${series.name}: ${series.full(series.val(d))}\n`.replace(/\n$/, '') + ` · ${d.orders} orders`,
            }))} />
          <p className="small muted" style={{ marginTop: 10 }}>
            {picked ? `${picked.date}: ${rupees(picked.sales)} from ${picked.orders} orders, ${picked.customers} customers.`
              : 'Move over the chart for daily details. Click to pin a day, or use the arrow keys.'}
          </p>
        </Panel>

        <div className="stack" style={{ gap: 'var(--s-4)' }}>
          <Insights items={data.insights} />
          <div className="panel stat-chip">
            <span className="ico" style={{ background: '#fdecc8' }}>🛒</span>
            <div><b>{ab.count}</b><span>abandoned carts · {rupees(ab.value)} waiting</span></div>
          </div>
          <div className="panel stat-chip">
            <span className="ico" style={{ background: '#fde8e8' }}>↩</span>
            <div><b>{k.cancel_return_rate}%</b><span>cancelled or returned · {rupees(k.discount_given)} in discounts</span></div>
          </div>
        </div>
      </div>

      <div className="dash-grid even" style={{ marginTop: 'var(--s-4)' }}>
        <Panel title="Best-selling products" right={<Link className="link small" to="/admin/analytics/products">All products</Link>}>
          {data.top_products.length === 0 ? <p className="muted small">No sales in this period.</p> : (
            <div className="mini-list">
              {data.top_products.slice(0, 6).map((p, i) => (
                <Link key={p.name} className="mini-item link" to={p.product_id ? `/admin/products/${p.product_id}` : '#'}>
                  <span className="rank-badge">{i + 1}</span>
                  <Avatar name={p.name} src={p.image_url} />
                  <div className="meta">
                    <b>{p.name}</b>
                    <div className="mini-bar"><i style={{ width: `${(p.revenue / topSales) * 100}%` }} /></div>
                  </div>
                  <div className="end">{rupees(p.revenue)}<span>{p.units} sold</span></div>
                </Link>
              ))}
            </div>
          )}
        </Panel>
        <Panel title="Revenue by category">
          <Donut slices={data.categories.map((c) => ({ label: c.name, value: c.sales }))} format={compactRupees} centerLabel="Total revenue" />
        </Panel>
      </div>

      <div className="dash-grid third" style={{ marginTop: 'var(--s-4)' }}>
        <Panel title="Busiest days">
          <p className="small muted" style={{ marginTop: 0 }}>{peakDay && peakDay.sales > 0 ? `${peakDay.label} brings the most revenue.` : ''}</p>
          <InteractiveBars height={170} title={(i) => i.label}
            items={data.weekday.map((d) => ({ key: d.label, label: d.label, value: d.sales, detail: `${rupees(d.sales)} · ${d.orders} orders` }))} />
        </Panel>
        <Panel title="Busiest hours">
          <p className="small muted" style={{ marginTop: 0 }}>{peakHour && peakHour.sales > 0 ? `Most orders arrive around ${hh(peakHour.hour)}.` : ''}</p>
          <InteractiveBars height={170} title={(i) => i.label}
            items={data.hours.map((h) => ({ key: String(h.hour), label: hh(h.hour), value: h.orders, detail: `${h.orders} orders · ${rupees(h.sales)}` }))} />
        </Panel>
        <Panel title="Payment method">
          <Donut slices={data.payment.map((p) => ({ label: p.label, value: p.sales, detail: `${p.orders} orders` }))} format={compactRupees} centerLabel="Total revenue" />
          {data.cities.length > 0 && (
            <>
              <div className="panel-head" style={{ marginTop: 'var(--s-4)' }}><h2>Top cities</h2></div>
              <div className="chips">{data.cities.map((c) => <span key={c.label} className="chip-link">{c.label} <b>{c.orders}</b></span>)}</div>
            </>
          )}
        </Panel>
      </div>

      <div className="dash-grid even" style={{ marginTop: 'var(--s-4)' }}>
        <Panel title="Top customers" right={<Link className="link small" to="/admin/customers">All customers</Link>}>
          {data.top_customers.length === 0 ? <p className="muted small">No customers in this period.</p> : (
            <div className="mini-list">
              {data.top_customers.slice(0, 6).map((c) => (
                <div className="mini-item" key={c.email}>
                  <Avatar name={c.name} />
                  <div className="meta"><b>{c.name}</b><span>{c.email}</span></div>
                  <div className="end">{rupees(c.spent)}<span>{c.orders} orders</span></div>
                </div>
              ))}
            </div>
          )}
        </Panel>
        <Panel title="Abandoned carts" right={<span className="small muted">{rupees(ab.value)} left in carts</span>}>
          {ab.carts.length === 0 ? <p className="muted small">No abandoned carts. Nice.</p> : (
            <div className="mini-list">
              {ab.carts.slice(0, 6).map((c, i) => (
                <div className="mini-item" key={i}>
                  <Avatar name={c.customer} />
                  <div className="meta"><b>{c.customer}</b><span>{c.email ?? 'Guest: no contact details'} · {dateTime(c.last_active)}</span></div>
                  <div className="end">{rupees(c.value)}<span>{c.items} item{c.items > 1 ? 's' : ''}</span></div>
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>
    </>
  )
}

type Analytics0 = NonNullable<ReturnType<typeof useAnalytics>['data']>
