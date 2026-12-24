import { useState, type FormEvent } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { api, qs } from '../../api/client'
import type { Category, Paginated, ProductCard } from '../../api/types'
import { ProductGrid } from '../../components/product'
import { useCategories } from '../../components/StoreLayout'
import { EmptyState, ErrorState, Pagination, useSeo } from '../../components/ui'

/** Quick price ranges (rupees). Empty string = no bound. */
const PRICE_PRESETS: { label: string; min: string; max: string }[] = [
  { label: 'Under ₹499', min: '', max: '499' },
  { label: '₹500 – ₹999', min: '500', max: '999' },
  { label: '₹1,000 – ₹1,999', min: '1000', max: '1999' },
  { label: '₹2,000+', min: '2000', max: '' },
]

const SORTS: [string, string][] = [
  ['newest', 'Newest first'],
  ['popular', 'Most popular'],
  ['price_asc', 'Price: low to high'],
  ['price_desc', 'Price: high to low'],
]

const inr = (n: string) => '₹' + Number(n).toLocaleString('en-IN')

function priceLabel(min: string | null, max: string | null) {
  if (min && max) return `${inr(min)} – ${inr(max)}`
  if (min) return `${inr(min)}+`
  if (max) return `Under ${inr(max)}`
  return ''
}

/** Row of category pills: children of the current category, else its siblings, else top-level. */
function CategoryPills({ categories, current }: { categories: Category[]; current?: Category }) {
  const children = current ? categories.filter((c) => c.parent_id === current.id) : []
  const parent = current?.parent_id ? categories.find((c) => c.id === current.parent_id) : undefined
  let items: Category[]
  let allLink: { to: string; label: string; active: boolean }
  if (!current) {
    items = categories.filter((c) => c.parent_id === null)
    allLink = { to: '/shop', label: 'All products', active: true }
  } else if (children.length) {
    items = children
    allLink = { to: `/category/${current.slug}`, label: `All ${current.name.toLowerCase()}`, active: true }
  } else if (parent) {
    items = categories.filter((c) => c.parent_id === parent.id)
    allLink = { to: `/category/${parent.slug}`, label: `All ${parent.name.toLowerCase()}`, active: false }
  } else {
    items = categories.filter((c) => c.parent_id === null)
    allLink = { to: '/shop', label: 'All products', active: false }
  }
  if (!items.length) return null
  return (
    <nav className="cat-pills" aria-label="Categories">
      <Link to={allLink.to} className={`cat-pill${allLink.active ? ' is-active' : ''}`}>
        <span className="cat-pill-img cat-pill-all" aria-hidden>✦</span>{allLink.label}
      </Link>
      {items.map((c) => (
        <Link key={c.id} to={`/category/${c.slug}`} className={`cat-pill${current?.id === c.id ? ' is-active' : ''}`}>
          <span className="cat-pill-img">{c.image_url ? <img src={c.image_url} alt="" loading="lazy" /> : null}</span>
          {c.name}
        </Link>
      ))}
    </nav>
  )
}

function CustomPrice({ params, onApply }: { params: URLSearchParams; onApply: (min: string, max: string) => void }) {
  const [open, setOpen] = useState(false)
  const [min, setMin] = useState(params.get('min') ?? '')
  const [max, setMax] = useState(params.get('max') ?? '')
  const submit = (e: FormEvent) => {
    e.preventDefault()
    onApply(min, max)
    setOpen(false)
  }
  return (
    <div className="custom-price">
      <button type="button" className="fchip" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        Custom price
        <svg width="10" height="6" viewBox="0 0 10 6" aria-hidden><path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg>
      </button>
      {open && (
        <form className="custom-price-pop" onSubmit={submit}>
          <div className="price-inputs">
            <label><span>Min ₹</span>
              <input className="input" inputMode="numeric" placeholder="0" value={min} autoFocus
                onChange={(e) => setMin(e.target.value.replace(/\D/g, ''))} />
            </label>
            <label><span>Max ₹</span>
              <input className="input" inputMode="numeric" placeholder="Any" value={max}
                onChange={(e) => setMax(e.target.value.replace(/\D/g, ''))} />
            </label>
          </div>
          <button className="btn btn-primary btn-sm btn-block">Apply</button>
        </form>
      )}
    </div>
  )
}

export default function Shop() {
  const { slug } = useParams()
  const [params, setParams] = useSearchParams()
  const { data: categories = [] } = useCategories()
  const category = categories.find((c) => c.slug === slug)
  const q = params.get('q') ?? ''
  const sort = params.get('sort') ?? 'newest'
  const page = Number(params.get('page') ?? 1) || 1
  const min = params.get('min')
  const max = params.get('max')
  const inStock = params.get('in_stock') === '1'
  const featured = params.get('featured') === '1'
  const [sheet, setSheet] = useState(false)

  const query = qs({
    q, category: slug, sort, page, page_size: 24,
    min_price: min ? Number(min) * 100 : undefined,
    max_price: max ? Number(max) * 100 : undefined,
    in_stock: inStock,
    featured,
  })
  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ['products', query],
    queryFn: () => api<Paginated<ProductCard>>('/products' + query),
    placeholderData: keepPreviousData,
  })

  const title = q ? `Results for “${q}”` : category?.name ?? (featured ? 'Featured' : 'All products')
  useSeo(category?.meta_title || title, category?.meta_description || category?.description)

  const crumbs: Category[] = []
  let node = category
  while (node) {
    crumbs.unshift(node)
    node = categories.find((c) => c.id === node!.parent_id)
  }

  const update = (patch: Record<string, string | null>) => {
    const p = new URLSearchParams(params)
    for (const [k, v] of Object.entries(patch)) {
      if (v) p.set(k, v)
      else p.delete(k)
    }
    if (!('page' in patch)) p.delete('page')
    setParams(p)
  }
  const setPrice = (lo: string, hi: string) => update({ min: lo || null, max: hi || null })

  const active: { label: string; clear: () => void }[] = []
  if (q) active.push({ label: `“${q}”`, clear: () => update({ q: null }) })
  if (min || max) active.push({ label: priceLabel(min, max), clear: () => setPrice('', '') })
  if (inStock) active.push({ label: 'In stock', clear: () => update({ in_stock: null }) })
  if (featured) active.push({ label: 'Featured', clear: () => update({ featured: null }) })

  if (slug && categories.length && !category) {
    return <div className="container"><EmptyState title="Category not found" action={<Link to="/shop" className="btn btn-outline">Shop all products</Link>} /></div>
  }

  return (
    <div className="container shop">
      <header className="shop-head">
        <nav className="crumbs" aria-label="Breadcrumb">
          <Link to="/">Home</Link><span>/</span><Link to="/shop">Shop</Link>
          {crumbs.map((c) => <span key={c.id} style={{ display: 'contents' }}><span>/</span><Link to={`/category/${c.slug}`}>{c.name}</Link></span>)}
        </nav>
        <div className="shop-title">
          <h1>{title}</h1>
          {data && <span className="shop-count">{data.total} {data.total === 1 ? 'item' : 'items'}</span>}
        </div>
        {category?.description && <p className="muted shop-desc">{category.description}</p>}
      </header>

      <CategoryPills categories={categories} current={category} />

      <div className="shop-toolbar">
        <button type="button" className="fchip filters-open-btn" aria-expanded={sheet} onClick={() => setSheet(true)}>
          Filters{active.length > 0 && ` (${active.length})`}
        </button>
        {sheet && <div className="sheet-backdrop" onClick={() => setSheet(false)} />}
        <div className={`shop-toolbar-filters ${sheet ? 'open' : ''}`} role="group" aria-label="Filters">
          <div className="sheet-head"><strong>Filters</strong><button type="button" className="link" onClick={() => setSheet(false)}>Close</button></div>
          {PRICE_PRESETS.map((pr) => {
            const on = (min ?? '') === pr.min && (max ?? '') === pr.max
            return (
              <button key={pr.label} type="button" className="fchip" aria-pressed={on}
                onClick={() => (on ? setPrice('', '') : setPrice(pr.min, pr.max))}>{pr.label}</button>
            )
          })}
          <CustomPrice key={`${min}-${max}`} params={params} onApply={setPrice} />
          <span className="shop-toolbar-sep" aria-hidden />
          <button type="button" className="fchip" aria-pressed={inStock} onClick={() => update({ in_stock: inStock ? null : '1' })}>
            {inStock && <span aria-hidden>✓ </span>}In stock
          </button>
          <button type="button" className="btn btn-primary sheet-done" onClick={() => setSheet(false)}>
            Show {data?.total ?? ''} products
          </button>
        </div>
        <label className="shop-sort">
          <span>Sort</span>
          <select value={sort} onChange={(e) => update({ sort: e.target.value })} aria-label="Sort by">
            {SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
      </div>

      {active.length > 0 && (
        <div className="active-filters" aria-label="Active filters">
          {active.map((a) => (
            <button key={a.label} type="button" className="active-pill" onClick={a.clear} aria-label={`Remove filter ${a.label}`}>
              {a.label} <span aria-hidden>×</span>
            </button>
          ))}
          <button type="button" className="chip-clear" onClick={() => setParams(new URLSearchParams())}>Clear all</button>
        </div>
      )}

      {isError ? (
        <ErrorState error={error} onRetry={() => refetch()} />
      ) : !isLoading && data && data.items.length === 0 ? (
        <EmptyState title="No products found" action={<Link to={slug ? `/category/${slug}` : '/shop'} className="btn btn-outline">Clear filters</Link>}>
          {q ? 'Try a different search term or browse our categories.' : 'Try removing some filters.'}
        </EmptyState>
      ) : (
        <div className="shop-grid" style={{ opacity: isFetching && !isLoading ? 0.6 : 1, transition: 'opacity .2s' }}>
          <ProductGrid items={data?.items} loading={isLoading} />
        </div>
      )}
      {data && <Pagination page={data.page} pages={data.pages} onPage={(p) => update({ page: String(p) })} />}
    </div>
  )
}
