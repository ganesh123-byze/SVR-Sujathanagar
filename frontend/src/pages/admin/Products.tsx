import { useEffect, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, qs } from '../../api/client'
import type { AdminProductRow, Paginated } from '../../api/types'
import { EmptyState, ErrorState, Pagination, PageLoader, errorMessage, useSeo } from '../../components/ui'
import { useToast } from '../../context/app'
import { rupees } from '../../lib/format'
import { ConfirmModal, PageHead } from './components'
import { useConfirm } from './helpers'
import { categoryTree, indentLabel, useAdminCategories } from './categoryTree'

const STATUS_CHIPS: [string, string][] = [
  ['', 'All'],
  ['active', 'Live'],
  ['inactive', 'Hidden'],
  ['low_stock', 'Low stock'],
  ['out_of_stock', 'Out of stock'],
]

export default function Products() {
  useSeo('Products')
  const qc = useQueryClient()
  const toast = useToast()
  const [sp, setSp] = useSearchParams()
  const filters = { q: sp.get('q') ?? '', category_id: sp.get('category_id') ?? '', status: sp.get('status') ?? '' }
  const page = Number(sp.get('page') ?? 1)
  const [search, setSearch] = useState(filters.q)
  const cats = useAdminCategories()

  const query = useQuery({
    queryKey: ['admin', 'products', filters, page],
    queryFn: () => api<Paginated<AdminProductRow>>('/admin/products' + qs({ ...filters, page })),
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

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['admin', 'products'] })
    qc.invalidateQueries({ queryKey: ['admin', 'dashboard'] })
  }

  const toggle = useMutation({
    mutationFn: (p: AdminProductRow) => api(`/admin/products/${p.id}/active?active=${!p.is_active}`, { method: 'PATCH' }),
    onSuccess: (_d, p) => { invalidate(); toast(p.is_active ? `"${p.name}" hidden from the store` : `"${p.name}" is now live`) },
    onError: (e) => toast(errorMessage(e), 'error'),
  })

  const del = useConfirm<AdminProductRow>()
  const remove = useMutation({
    mutationFn: (p: AdminProductRow) => api(`/admin/products/${p.id}`, { method: 'DELETE' }),
    onSuccess: (_d, p) => { invalidate(); del.close(); toast(`"${p.name}" deleted`) },
    onError: (e) => toast(errorMessage(e), 'error'),
  })

  const hasFilters = Object.values(filters).some(Boolean)

  // Search as you type (after a short pause), so there is no separate Search button to find.
  useEffect(() => {
    const t = setTimeout(() => { if (search.trim() !== filters.q) set({ q: search.trim() }) }, 350)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search])

  return (
    <>
      <PageHead title="Products">
        <Link className="btn btn-primary btn-sm" to="/admin/products/new">+ Add product</Link>
      </PageHead>

      <div className="filter-bar">
        <form className="filter-search" role="search" onSubmit={(e: FormEvent) => { e.preventDefault(); set({ q: search.trim() }) }}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
            <circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" />
          </svg>
          <input type="search" placeholder="Search products by name or SKU…" value={search}
            onChange={(e) => setSearch(e.target.value)} aria-label="Search products" />
        </form>
        <label className="filter-select">
          <span>Category</span>
          <select value={filters.category_id} onChange={(e) => set({ category_id: e.target.value })}>
            <option value="">All categories</option>
            {categoryTree(cats.data ?? []).map(({ cat, depth }) => (
              <option key={cat.id} value={cat.id}>{indentLabel(cat.name, depth)}</option>
            ))}
          </select>
        </label>
      </div>

      <div className="filter-chips" role="group" aria-label="Filter by status">
        {STATUS_CHIPS.map(([value, label]) => (
          <button key={value} type="button" className="chip" aria-pressed={filters.status === value}
            onClick={() => set({ status: value })}>{label}</button>
        ))}
        {hasFilters && (
          <button type="button" className="chip-clear" onClick={() => { setSearch(''); setSp(new URLSearchParams()) }}>
            Clear all filters
          </button>
        )}
      </div>

      {query.isLoading ? <PageLoader /> : query.error ? (
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      ) : !query.data?.items.length ? (
        <EmptyState title={hasFilters ? 'No matching products' : 'No products yet'}
          action={!hasFilters && <Link className="btn btn-primary" to="/admin/products/new">Add your first product</Link>}>
          {hasFilters ? 'Try different filters.' : 'Add products so customers can start shopping.'}
        </EmptyState>
      ) : (
        <>
          <p className="result-count">
            Showing <b>{query.data.items.length}</b> of <b>{query.data.total}</b> {query.data.total === 1 ? 'product' : 'products'}
            {query.isFetching && <span className="muted"> · updating…</span>}
          </p>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><th></th><th>Product</th><th>Category</th><th className="num">Price</th><th className="num">Stock</th><th>Visible</th><th></th></tr>
              </thead>
              <tbody>
                {query.data.items.map((p) => (
                  <tr key={p.id}>
                    <td>{p.image_url ? <img className="thumb" src={p.image_url} alt="" loading="lazy" /> : <div className="thumb" />}</td>
                    <td>
                      <Link className="link" to={`/admin/products/${p.id}`}>{p.name}</Link>
                      <div className="small muted">
                        {p.variant_count > 1 ? `${p.variant_count} variants` : 'Single item'}
                        {p.is_featured && <> · <span className="badge badge-gold">Featured</span></>}
                      </div>
                    </td>
                    <td className="small">{p.category ?? <span className="muted">—</span>}</td>
                    <td className="num">{p.price_min === p.price_max ? rupees(p.price_min) : `${rupees(p.price_min)} – ${rupees(p.price_max)}`}</td>
                    <td className="num">
                      {p.stock === 0 ? <span className="badge badge-danger">Out of stock</span>
                        : p.low_stock ? (
                          <span title="At least one option is at or below its low-stock level">
                            {p.stock} <span className="badge badge-warning">{p.variant_count > 1 ? 'Some low' : 'Low'}</span>
                          </span>
                        ) : p.stock}
                    </td>
                    <td>
                      <label className="switch" title={p.is_active ? 'Visible in store. Click to hide' : 'Hidden from store. Click to show'}>
                        <input type="checkbox" role="switch" checked={p.is_active} disabled={toggle.isPending} onChange={() => toggle.mutate(p)}
                          aria-label={`Show ${p.name} in store`} />
                        <span className="switch-track" aria-hidden />
                        <span className="small">{p.is_active ? 'Live' : 'Hidden'}</span>
                      </label>
                    </td>
                    <td>
                      <div className="row" style={{ gap: 4, justifyContent: 'flex-end' }}>
                        <Link className="btn btn-outline btn-sm" to={`/admin/products/${p.id}`}>Edit</Link>
                        <button className="btn btn-ghost btn-sm" onClick={() => del.ask(p)} aria-label={`Delete ${p.name}`}>Delete</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={page} pages={query.data.pages} onPage={(p) => set({ page: String(p) })} />
        </>
      )}

      {del.target && (
        <ConfirmModal
          title="Delete product?"
          message={<>
            <p>"<strong>{del.target.name}</strong>" and its images will be permanently deleted. Past orders keep their details.</p>
            <p className="small muted" style={{ marginTop: 8 }}>Tip: to stop selling temporarily, switch “Live” off instead.</p>
          </>}
          confirmLabel="Delete permanently"
          busy={remove.isPending}
          onClose={del.close}
          onConfirm={() => remove.mutate(del.target!)}
        />
      )}
    </>
  )
}
