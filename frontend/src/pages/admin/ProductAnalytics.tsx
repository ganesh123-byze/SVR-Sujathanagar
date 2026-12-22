import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ErrorState, PageLoader, useSeo } from '../../components/ui'
import { rupees } from '../../lib/format'
import type { ProductStat } from '../../api/types'
import { InteractiveBars, Segmented } from './charts'
import { PageHead } from './components'
import { useProductAnalytics } from './hooks'

type Sort = 'units' | 'revenue' | 'trend' | 'stock'

const SORTS: Record<Sort, (a: ProductStat, b: ProductStat) => number> = {
  units: (a, b) => b.units - a.units || b.revenue - a.revenue,
  revenue: (a, b) => b.revenue - a.revenue,
  trend: (a, b) => (b.units_change ?? -1e9) - (a.units_change ?? -1e9),
  stock: (a, b) => (a.days_left ?? 1e9) - (b.days_left ?? 1e9),
}

function Trend({ p }: { p: ProductStat }) {
  if (p.units === 0) return <span className="muted">—</span>
  if (p.units_change === null) return <span className="pill good">New</span>
  const up = p.units_change >= 0
  return <span style={{ color: up ? '#1a7f37' : 'var(--accent-ink)' }}>{up ? '▲' : '▼'} {Math.abs(p.units_change)}%</span>
}

function StockCell({ p }: { p: ProductStat }) {
  if (p.stock === 0) return <span className="pill bad">Out of stock</span>
  if (p.days_left !== null && p.days_left <= 7) return <span className="pill bad">{p.stock} left · ~{p.days_left}d</span>
  return <span>{p.stock}{p.days_left !== null && <span className="small muted"> · ~{p.days_left}d</span>}</span>
}

function download(rows: ProductStat[], days: number) {
  const head = ['Product', 'Category', 'Units sold', 'Revenue (INR)', 'Orders', 'Avg price (INR)', 'Change %', 'Stock']
  const body = rows.map((p) => [p.name, p.category, p.units, p.revenue / 100, p.orders, p.avg_price / 100, p.units_change ?? '', p.stock])
  const csv = [head, ...body].map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
  a.download = `product-performance-${days}d.csv`
  a.click()
  URL.revokeObjectURL(a.href)
}

export default function ProductAnalytics() {
  useSeo('Product analytics')
  const [days, setDays] = useState(30)
  const [sort, setSort] = useState<Sort>('units')
  const [q, setQ] = useState('')
  const [pick, setPick] = useState<number | null>(null)
  const [day, setDay] = useState<string | null>(null)
  const { data, isLoading, error, refetch } = useProductAnalytics(days)

  const rows = useMemo(() => {
    if (!data) return []
    const term = q.trim().toLowerCase()
    return data.products.filter((p) => !term || `${p.name} ${p.category}`.toLowerCase().includes(term)).sort(SORTS[sort])
  }, [data, q, sort])

  if (isLoading) return <PageLoader />
  if (error || !data) return <ErrorState error={error} onRetry={() => refetch()} />

  const sold = data.products.filter((p) => p.units > 0)
  const maxUnits = Math.max(1, ...data.products.map((p) => p.units))
  const selected = data.products.find((p) => p.product_id === pick) ?? null
  const restock = sold.filter((p) => p.days_left !== null && p.days_left <= 7)

  return (
    <>
      <PageHead title="Product analytics">
        <select className="input" style={{ width: 'auto' }} value={days} onChange={(e) => { setDays(Number(e.target.value)); setDay(null) }}
          aria-label="Time range">
          {[7, 30, 60, 90].map((d) => <option key={d} value={d}>Last {d} days</option>)}
        </select>
        <button className="btn btn-sm" onClick={() => download(rows, days)}>Export CSV</button>
      </PageHead>

      <div className="stat-grid">
        <div className="stat"><div className="stat-label">Units sold</div><div className="stat-value">{data.totals.units}</div></div>
        <div className="stat"><div className="stat-label">Product revenue</div><div className="stat-value">{rupees(data.totals.revenue)}</div></div>
        <div className="stat"><div className="stat-label">Products sold</div><div className="stat-value">{sold.length}</div></div>
        <div className="stat red"><div className="stat-label">Not selling</div><div className="stat-value">{data.totals.unsold}</div></div>
        <div className="stat red"><div className="stat-label">Restock soon</div><div className="stat-value">{restock.length}</div></div>
      </div>

      <h2 style={{ margin: 'var(--s-5) 0 var(--s-3)' }}>Most bought</h2>
      <div className="podium">
        {sold.slice(0, 3).map((p, i) => (
          <button key={p.product_id} className="card podium-card" style={{ textAlign: 'left', cursor: 'pointer' }}
            onClick={() => { setPick(p.product_id); setDay(null) }}>
            <span className="rank">{i + 1}</span>
            {p.image_url && <img src={p.image_url} alt="" />}
            <span>
              <strong>{p.name}</strong>
              <span className="small muted" style={{ display: 'block' }}>{p.units} sold · {rupees(p.revenue)}</span>
            </span>
          </button>
        ))}
        {sold.length === 0 && <p className="muted">No sales in this period.</p>}
      </div>

      {selected && (
        <div className="card" style={{ marginTop: 'var(--s-4)' }}>
          <div className="row-between" style={{ marginBottom: 'var(--s-3)' }}>
            <div className="row" style={{ gap: 12 }}>
              {selected.image_url && <img className="thumb" src={selected.image_url} alt="" />}
              <div>
                <h2 style={{ margin: 0 }}>{selected.name}</h2>
                <span className="small muted">{selected.category} · avg price {rupees(selected.avg_price)} · {selected.orders} orders · </span>
                <Link className="link small" to={`/admin/products/${selected.product_id}`}>Edit product</Link>
              </div>
            </div>
            <button className="btn btn-sm" onClick={() => { setPick(null); setDay(null) }}>Close</button>
          </div>
          {selected.units === 0 ? <p className="muted">No sales in this period.</p> : (
            <>
              <InteractiveBars
                items={selected.daily.map((u, i) => ({ key: data.dates[i], label: data.dates[i], value: u, detail: `${u} sold` }))}
                title={(i) => i.label} selected={day} onSelect={setDay} />
              <p className="small muted" style={{ marginTop: 8 }}>
                {day ? `${day}: ${selected.daily[data.dates.indexOf(day)]} sold. ` : 'Click a bar to pin a day. '}
                {selected.units} sold in total, {selected.units_change === null ? 'no earlier sales to compare' :
                  `${selected.units_change >= 0 ? 'up' : 'down'} ${Math.abs(selected.units_change)}% on the previous period`}.
                Stock left: {selected.stock}{selected.days_left !== null && ` (about ${selected.days_left} days)`}.
              </p>
            </>
          )}
        </div>
      )}

      <div className="card" style={{ marginTop: 'var(--s-4)' }}>
        <div className="row-between" style={{ gap: 12, flexWrap: 'wrap', marginBottom: 'var(--s-3)' }}>
          <h2 style={{ margin: 0 }}>All products</h2>
          <div className="row" style={{ gap: 12, flexWrap: 'wrap' }}>
            <input className="input" style={{ width: 200 }} placeholder="Search products" value={q}
              onChange={(e) => setQ(e.target.value)} aria-label="Search products" />
            <Segmented<Sort> value={sort} onChange={setSort} options={[
              { value: 'units', label: 'Units' }, { value: 'revenue', label: 'Revenue' },
              { value: 'trend', label: 'Trend' }, { value: 'stock', label: 'Stock cover' }]} />
          </div>
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Product</th><th>Units sold</th><th className="num">Revenue</th><th className="num">Trend</th><th>Stock</th></tr></thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.product_id} className={`pick ${p.product_id === pick ? 'active' : ''}`}
                  onClick={() => { setPick(p.product_id); setDay(null); window.scrollTo({ top: 0, behavior: 'smooth' }) }}>
                  <td>
                    <div className="row" style={{ gap: 10 }}>
                      {p.image_url && <img className="thumb sm" src={p.image_url} alt="" loading="lazy" />}
                      <span>{p.name}<div className="small muted">{p.category}</div></span>
                    </div>
                  </td>
                  <td style={{ minWidth: 140 }}>
                    <div className="small">{p.units}</div>
                    <div style={{ background: 'var(--bg-muted)', height: 6, borderRadius: 3 }}>
                      <div style={{ width: `${(p.units / maxUnits) * 100}%`, height: '100%', borderRadius: 3, background: 'var(--gold-500)' }} />
                    </div>
                  </td>
                  <td className="num">{rupees(p.revenue)}</td>
                  <td className="num"><Trend p={p} /></td>
                  <td><StockCell p={p} /></td>
                </tr>
              ))}
              {rows.length === 0 && <tr><td colSpan={5} className="muted">No products match.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </>
  )
}
