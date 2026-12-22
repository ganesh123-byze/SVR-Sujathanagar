import { useEffect, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { api, qs } from '../../api/client'
import type { OrderSummary, Paginated } from '../../api/types'
import { EmptyState, ErrorState, Pagination, PageLoader, StatusBadge, useSeo } from '../../components/ui'
import { PAYMENT_LABELS, STATUS_LABELS, dateTime, rupees } from '../../lib/format'
import { PageHead } from './components'

const ORDER_CHIPS: [string, string][] = [
  ['', 'All'],
  ['placed', 'New'],
  ['confirmed', 'Confirmed'],
  ['packed', 'Packed'],
  ['shipped', 'Shipped'],
  ['delivered', 'Delivered'],
  ['pending_payment', 'Awaiting payment'],
  ['cancelled', 'Cancelled'],
]

export default function Orders() {
  useSeo('Orders')
  const [sp, setSp] = useSearchParams()
  const filters = {
    q: sp.get('q') ?? '',
    status: sp.get('status') ?? '',
    payment_status: sp.get('payment_status') ?? '',
    date_from: sp.get('date_from') ?? '',
    date_to: sp.get('date_to') ?? '',
    cancellation_requested: sp.get('cancellation_requested') === '1',
  }
  const page = Number(sp.get('page') ?? 1)
  const [search, setSearch] = useState(filters.q)

  const query = useQuery({
    queryKey: ['admin', 'orders', filters, page],
    queryFn: () => api<Paginated<OrderSummary>>('/admin/orders' + qs({ ...filters, page })),
    placeholderData: keepPreviousData,
  })

  const set = (patch: Record<string, string>) => {
    const next = new URLSearchParams(sp)
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v)
      else next.delete(k)
    }
    if (!('page' in patch)) next.delete('page')
    setSp(next)
  }

  const exportHref = '/api/admin/orders/export.csv' + qs({
    q: filters.q, status: filters.status, payment_status: filters.payment_status,
    date_from: filters.date_from, date_to: filters.date_to,
  })

  const hasFilters = Object.values(filters).some(Boolean)

  // Search as you type, after a short pause.
  useEffect(() => {
    const t = setTimeout(() => { if (search.trim() !== filters.q) set({ q: search.trim() }) }, 350)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search])

  return (
    <>
      <PageHead title="Orders">
        <a className="btn btn-outline btn-sm" href={exportHref}>Export CSV</a>
      </PageHead>

      <div className="filter-bar">
        <form className="filter-search" role="search" onSubmit={(e: FormEvent) => { e.preventDefault(); set({ q: search.trim() }) }}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
            <circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" />
          </svg>
          <input type="search" placeholder="Order no., customer name, email or phone…" value={search}
            onChange={(e) => setSearch(e.target.value)} aria-label="Search orders" />
        </form>
        <label className="filter-select">
          <span>Payment</span>
          <select value={filters.payment_status} onChange={(e) => set({ payment_status: e.target.value })}>
            <option value="">All</option>
            {Object.entries(PAYMENT_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <div className="filter-select filter-dates">
          <span>Date</span>
          <input type="date" aria-label="From date" value={filters.date_from} max={filters.date_to || undefined}
            onChange={(e) => set({ date_from: e.target.value })} />
          <i aria-hidden>→</i>
          <input type="date" aria-label="To date" value={filters.date_to} min={filters.date_from || undefined}
            onChange={(e) => set({ date_to: e.target.value })} />
        </div>
      </div>

      <div className="filter-chips" role="group" aria-label="Filter by order status">
        {ORDER_CHIPS.map(([value, label]) => (
          <button key={value} type="button" className="chip" aria-pressed={filters.status === value}
            onClick={() => set({ status: value })}>{label}</button>
        ))}
        <select className="chip chip-select" aria-label="More statuses"
          value={ORDER_CHIPS.some(([v]) => v === filters.status) ? '' : filters.status}
          onChange={(e) => set({ status: e.target.value })}>
          <option value="">More statuses…</option>
          {Object.entries(STATUS_LABELS).filter(([k]) => !ORDER_CHIPS.some(([v]) => v === k)).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <button type="button" className="chip chip-warn" aria-pressed={filters.cancellation_requested}
          onClick={() => set({ cancellation_requested: filters.cancellation_requested ? '' : '1' })}>
          Cancellation requests
        </button>
        {hasFilters && (
          <button type="button" className="chip-clear" onClick={() => { setSearch(''); setSp(new URLSearchParams()) }}>
            Clear all filters
          </button>
        )}
      </div>

      {query.isLoading ? <PageLoader /> : query.error ? (
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      ) : !query.data?.items.length ? (
        <EmptyState title={hasFilters ? 'No matching orders' : 'No orders yet'}>
          {hasFilters ? 'Try changing or clearing the filters.' : 'Orders placed on the store will appear here.'}
        </EmptyState>
      ) : (
        <>
          <p className="result-count">
            <b>{query.data.total}</b> {query.data.total === 1 ? 'order' : 'orders'}
            {query.isFetching && <span className="muted"> · updating…</span>}
          </p>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><th>Order</th><th>Date</th><th>Customer</th><th>Items</th><th>Status</th><th>Payment</th><th className="num">Total</th></tr>
              </thead>
              <tbody>
                {query.data.items.map((o) => (
                  <tr key={o.id}>
                    <td>
                      <Link className="link" to={`/admin/orders/${o.id}`}>{o.order_number}</Link>
                      {o.cancellation_requested && <div><span className="badge badge-danger">Cancel requested</span></div>}
                    </td>
                    <td className="small">{dateTime(o.created_at)}</td>
                    <td>{o.customer_name}<div className="small muted">{o.phone}</div></td>
                    <td>{o.item_count}</td>
                    <td><StatusBadge status={o.status} /></td>
                    <td>
                      <StatusBadge status={o.payment_status} kind="payment" />
                      <div className="small muted">{o.payment_method === 'cod' ? 'COD' : 'Online'}</div>
                    </td>
                    <td className="num">{rupees(o.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={page} pages={query.data.pages} onPage={(p) => set({ page: String(p) })} />
        </>
      )}
    </>
  )
}
