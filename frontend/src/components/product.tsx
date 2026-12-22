import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api/client'
import type { ProductCard as Card, Serviceability } from '../api/types'
import { useCart } from '../context/app'
import { rupees } from '../lib/format'
import { HeartButton, RatingLine } from './engage'

export function Price({ price, regular, size = 'md' }: { price: number; regular?: number; size?: 'md' | 'lg' }) {
  const discount = regular && regular > price ? Math.round(((regular - price) * 100) / regular) : 0
  return (
    <span className={`price price-${size}`}>
      <span className="price-now">{rupees(price)}</span>
      {discount > 0 && (
        <>
          <s className="price-was" aria-label={`Original price ${rupees(regular!)}`}>{rupees(regular!)}</s>
          <span className="price-off">{discount}% off</span>
        </>
      )}
    </span>
  )
}

export function ProductCard({ p }: { p: Card }) {
  return (
    <div className="pcard-wrap">
    <Link to={`/product/${p.slug}`} className="pcard">
      <div className="pcard-img">
        {p.image_url ? (
          <img src={p.image_url} alt={p.image_alt} loading="lazy" decoding="async" width="450" height="550" />
        ) : (
          <div className="pcard-noimg" aria-hidden>✦</div>
        )}
        {p.discount_percent > 0 && <span className="pcard-tag">{p.discount_percent}% off</span>}
        {!p.in_stock && <span className="pcard-soldout">Sold out</span>}
      </div>
      <div className="pcard-body">
        <h3 className="pcard-name">{p.name}</h3>
        <RatingLine avg={p.rating_avg} count={p.rating_count} />
        <Price price={p.price} regular={p.regular_price} />
        {p.has_variants && <span className="small muted">More options</span>}
      </div>
    </Link>
    <HeartButton product={p} />
    </div>
  )
}

export function ProductGrid({ items, loading, count = 8 }: { items?: Card[]; loading?: boolean; count?: number }) {
  if (loading) {
    return (
      <div className="pgrid" aria-busy="true">
        {Array.from({ length: count }).map((_, i) => (
          <div key={i}>
            <div className="skeleton" style={{ aspectRatio: '9 / 11' }} />
            <div className="skeleton" style={{ height: 14, marginTop: 12, width: '80%' }} />
            <div className="skeleton" style={{ height: 14, marginTop: 8, width: '40%' }} />
          </div>
        ))}
      </div>
    )
  }
  return (
    <div className="pgrid">
      {(items ?? []).map((p) => <ProductCard key={p.id} p={p} />)}
    </div>
  )
}

export function QtyStepper({ value, max, onChange, disabled }: { value: number; max: number; onChange: (n: number) => void; disabled?: boolean }) {
  return (
    <div className="qty" role="group" aria-label="Quantity">
      <button type="button" aria-label="Decrease quantity" disabled={disabled || value <= 1} onClick={() => onChange(value - 1)}>−</button>
      <span aria-live="polite">{value}</span>
      <button type="button" aria-label="Increase quantity" disabled={disabled || value >= max} onClick={() => onChange(value + 1)}>+</button>
    </div>
  )
}

/** PIN-code delivery checker. Validates format locally; the server decides serviceability. */
export function PincodeChecker({ initial, onResult }: { initial?: string | null; onResult?: (r: Serviceability) => void }) {
  const { setPincode } = useCart()
  const [pin, setPin] = useState(initial ?? '')
  const [result, setResult] = useState<Serviceability | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const check = async (e: FormEvent) => {
    e.preventDefault()
    setResult(null)
    if (!/^[1-9][0-9]{5}$/.test(pin)) {
      setError('Please enter a valid 6-digit PIN code.')
      return
    }
    setError('')
    setLoading(true)
    try {
      const r = await api<Serviceability>(`/serviceability/${pin}`)
      setResult(r)
      onResult?.(r)
      if (r.serviceable) setPincode.mutate(pin)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not check right now.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <form className="pincheck" onSubmit={check} noValidate>
      <label htmlFor="pincheck" className="label">Check delivery</label>
      <div className="pincheck-row">
        <input id="pincheck" className="input" inputMode="numeric" autoComplete="postal-code" maxLength={6}
          placeholder="Enter PIN code" value={pin} aria-invalid={!!error}
          onChange={(e) => { setPin(e.target.value.replace(/\D/g, '')); setResult(null); setError('') }} />
        <button className="btn btn-outline" disabled={loading}>{loading ? 'Checking…' : 'Check'}</button>
      </div>
      {error && <p className="field-error">{error}</p>}
      {result && (
        <p className={result.serviceable ? 'pincheck-ok' : 'pincheck-no'} role="status">
          {result.serviceable ? '✓ ' : '✕ '}{result.message}
          {result.serviceable && result.cod_available && ' Cash on Delivery available.'}
        </p>
      )}
    </form>
  )
}

export function FreeDeliveryBar({ amountToFree, threshold, free }: { amountToFree: number; threshold: number; free: boolean }) {
  const pct = free ? 100 : Math.max(4, Math.min(100, ((threshold - amountToFree) / threshold) * 100))
  return (
    <div className="freebar">
      <p className="small">
        {free ? <><strong>You've unlocked free delivery!</strong></> : <>Add <strong>{rupees(amountToFree)}</strong> more for <strong>free delivery</strong></>}
      </p>
      <div className="freebar-track"><div className="freebar-fill" style={{ width: `${pct}%` }} /></div>
    </div>
  )
}
