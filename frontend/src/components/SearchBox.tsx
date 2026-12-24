import { useEffect, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { api, qs } from '../api/client'
import type { Paginated, ProductCard } from '../api/types'
import { rupees } from '../lib/format'

/** Product search with photo suggestions while typing. Arrow keys move, Enter opens, Escape closes. */
export default function SearchBox({ className, placeholder, autoFocus, children }: {
  className: string; placeholder: string; autoFocus?: boolean; children?: ReactNode
}) {
  const navigate = useNavigate()
  const location = useLocation()
  const [q, setQ] = useState('')
  const [term, setTerm] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)

  useEffect(() => {
    const t = window.setTimeout(() => setTerm(q.trim()), 250)
    return () => window.clearTimeout(t)
  }, [q])
  useEffect(() => setOpen(false), [location.pathname, location.search])

  const { data } = useQuery({
    queryKey: ['suggest', term],
    queryFn: () => api<Paginated<ProductCard>>('/products' + qs({ q: term, page_size: 5 })),
    enabled: term.length >= 2,
    staleTime: 60_000,
  })
  const items = term.length >= 2 ? (data?.items ?? []) : []
  const show = open && term.length >= 2 && !!data

  const go = (path: string) => { setOpen(false); setActive(-1); navigate(path) }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (show && items[active]) go(`/product/${items[active].slug}`)
    else if (q.trim()) go(`/shop?q=${encodeURIComponent(q.trim())}`)
  }
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') setOpen(false)
    if (!items.length || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return
    e.preventDefault()
    setOpen(true)
    setActive((i) => (i + (e.key === 'ArrowDown' ? 1 : items.length) + (i < 0 && e.key === 'ArrowUp' ? 1 : 0)) % items.length)
  }

  return (
    <form className={`searchbox ${className}`} role="search" onSubmit={submit}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOpen(false) }}>
      <input className="input" type="search" placeholder={placeholder} value={q} autoFocus={autoFocus}
        aria-label="Search products" autoComplete="off" onKeyDown={onKey} onFocus={() => setOpen(true)}
        onChange={(e) => { setQ(e.target.value); setOpen(true); setActive(-1) }} />
      {children}
      {show && (
        <div className="suggest">
          {items.length === 0 && <p className="small muted suggest-empty">No products match “{term}”.</p>}
          {items.map((p, i) => (
            <button type="button" key={p.id} className={`suggest-item ${i === active ? 'on' : ''}`}
              onMouseDown={(e) => e.preventDefault()} onClick={() => go(`/product/${p.slug}`)}>
              {p.image_url ? <img src={p.image_url} alt="" /> : <span className="ph" />}
              <span className="name">{p.name}</span>
              <b>{rupees(p.price)}</b>
            </button>
          ))}
          {items.length > 0 && (
            <button type="submit" className="suggest-all" onMouseDown={(e) => e.preventDefault()}>See all {data!.total} results</button>
          )}
        </div>
      )}
    </form>
  )
}
