import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { api, qs } from '../../api/client'
import type { Customer, OrderSummary, Paginated } from '../../api/types'
import { EmptyState, ErrorState, Modal, Pagination, PageLoader, Spinner, StatusBadge, useSeo } from '../../components/ui'
import { date, dateTime, rupees } from '../../lib/format'
import { PageHead } from './components'

export default function Customers() {
  useSeo('Customers')
  const [search, setSearch] = useState('')
  const [q, setQ] = useState('')
  const [page, setPage] = useState(1)
  const [open, setOpen] = useState<Customer | null>(null)
  const list = useQuery({
    queryKey: ['admin', 'customers', q, page],
    queryFn: () => api<Paginated<Customer>>('/admin/customers' + qs({ q, page })),
    placeholderData: keepPreviousData,
  })

  useEffect(() => {
    const t = setTimeout(() => { if (search.trim() !== q) { setQ(search.trim()); setPage(1) } }, 350)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search])

  return (
    <>
      <PageHead title="Customers" />
      <p className="small muted" style={{ marginBottom: 'var(--s-3)' }}>
        Registered customer accounts. Guest orders appear under Orders. Customer details are private — do not share them.
      </p>
      <div className="filter-bar">
        <form className="filter-search" role="search" onSubmit={(e) => { e.preventDefault(); setQ(search.trim()); setPage(1) }}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          <input type="search" placeholder="Search by name, email or phone…" value={search}
            onChange={(e) => setSearch(e.target.value)} aria-label="Search customers" />
        </form>
      </div>
      {list.isLoading ? <PageLoader /> : list.error ? <ErrorState error={list.error} onRetry={() => list.refetch()} /> :
        !list.data?.items.length ? (
          <EmptyState title={q ? 'No matching customers' : 'No customers yet'}>
            {q ? 'Try a different search.' : 'Customers who create an account will appear here.'}
          </EmptyState>
        ) : (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Name</th><th>Email</th><th>Phone</th><th className="num">Orders</th><th className="num">Total spent</th><th>Joined</th></tr></thead>
                <tbody>
                  {list.data.items.map((c) => (
                    <tr key={c.id}>
                      <td><button className="link" onClick={() => setOpen(c)}>{c.full_name}</button></td>
                      <td className="small">{c.email}</td>
                      <td className="small">{c.phone ?? '—'}</td>
                      <td className="num">{c.order_count}</td>
                      <td className="num">{rupees(c.total_spent)}</td>
                      <td className="small">{date(c.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={page} pages={list.data.pages} onPage={setPage} />
          </>
        )}
      {open && <CustomerModal customer={open} onClose={() => setOpen(null)} />}
    </>
  )
}

function CustomerModal({ customer, onClose }: { customer: Customer; onClose: () => void }) {
  const detail = useQuery({
    queryKey: ['admin', 'customer', customer.id],
    queryFn: () => api<{ customer: Customer; orders: OrderSummary[] }>(`/admin/customers/${customer.id}`),
  })
  return (
    <Modal title={customer.full_name} onClose={onClose}>
      <div className="stack">
        <dl className="kv">
          <dt>Email</dt><dd><a className="link" href={`mailto:${customer.email}`}>{customer.email}</a></dd>
          <dt>Phone</dt><dd>{customer.phone ? <a className="link" href={`tel:${customer.phone}`}>{customer.phone}</a> : '—'}</dd>
          <dt>Joined</dt><dd>{date(customer.created_at)}</dd>
          <dt>Total spent</dt><dd>{rupees(customer.total_spent)}</dd>
        </dl>
        <h3 style={{ fontSize: 'var(--fs-md)' }}>Orders</h3>
        {detail.isLoading ? <Spinner /> : detail.error ? <ErrorState error={detail.error} /> :
          !detail.data?.orders.length ? <p className="small muted">No orders yet.</p> : (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Order</th><th>Date</th><th>Status</th><th className="num">Total</th></tr></thead>
                <tbody>
                  {detail.data.orders.map((o) => (
                    <tr key={o.id}>
                      <td><Link className="link" to={`/admin/orders/${o.id}`} onClick={onClose}>{o.order_number}</Link></td>
                      <td className="small">{dateTime(o.created_at)}</td>
                      <td><StatusBadge status={o.status} /></td>
                      <td className="num">{rupees(o.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        <div className="form-actions"><button className="btn btn-outline" onClick={onClose}>Close</button></div>
      </div>
    </Modal>
  )
}
