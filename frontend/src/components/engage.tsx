import { useState, type FormEvent } from 'react'
import { api } from '../api/client'
import type { ProductCard } from '../api/types'
import { useStoreSettings } from '../context/app'
import { useWishlist } from '../lib/localList'
import { errorMessage } from './ui'

/** Read-only star rating, e.g. 4.3 renders four and a bit stars. */
export function Stars({ value, size = 14 }: { value: number; size?: number }) {
  const pct = Math.max(0, Math.min(100, (value / 5) * 100))
  return (
    <span className="stars" style={{ fontSize: size }} role="img" aria-label={`${value.toFixed(1)} out of 5 stars`}>
      <span className="stars-bg">★★★★★</span>
      <span className="stars-fg" style={{ width: `${pct}%` }}>★★★★★</span>
    </span>
  )
}

export function RatingLine({ avg, count }: { avg?: number | null; count?: number }) {
  if (!avg || !count) return null
  return (
    <span className="rating-line">
      <Stars value={avg} size={13} />
      <span className="small muted">{avg.toFixed(1)} ({count})</span>
    </span>
  )
}

export function HeartButton({ product, className = '' }: { product: ProductCard; className?: string }) {
  const { has, toggle } = useWishlist()
  const on = has(product.id)
  return (
    <button type="button" className={`heart ${on ? 'on' : ''} ${className}`} aria-pressed={on}
      aria-label={on ? `Remove ${product.name} from wishlist` : `Save ${product.name} to wishlist`}
      onClick={(e) => { e.preventDefault(); e.stopPropagation(); toggle(product) }}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill={on ? 'currentColor' : 'none'} stroke="currentColor"
        strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z" />
      </svg>
    </button>
  )
}

export function NewsletterForm({ source, dark }: { source: string; dark?: boolean }) {
  const [email, setEmail] = useState('')
  const [state, setState] = useState<'idle' | 'busy' | 'done'>('idle')
  const [error, setError] = useState('')
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setState('busy')
    setError('')
    try {
      await api('/newsletter', { method: 'POST', body: { email, source } })
      setState('done')
    } catch (err) {
      setError(errorMessage(err))
      setState('idle')
    }
  }
  if (state === 'done') return <p className={`newsletter-ok ${dark ? 'dark' : ''}`}>Thank you! You're on the list for offers and new arrivals.</p>
  return (
    <form className="newsletter" onSubmit={submit}>
      <input className="input" type="email" required placeholder="Your email address" value={email}
        onChange={(e) => setEmail(e.target.value)} aria-label="Email address" autoComplete="email" />
      <button className="btn btn-primary" disabled={state === 'busy'}>{state === 'busy' ? 'Joining…' : 'Subscribe'}</button>
      {error && <p className="small" role="alert" style={{ color: 'var(--accent-ink)', width: '100%' }}>{error}</p>}
    </form>
  )
}

export function WhatsAppButton() {
  const { data: s } = useStoreSettings()
  const wa = s?.store_whatsapp?.replace(/\D/g, '')
  if (!wa) return null
  const text = encodeURIComponent('Hi SVR Collections, I need help with an order.')
  return (
    <a className="wa-float" href={`https://wa.me/${wa}?text=${text}`} target="_blank" rel="noopener noreferrer"
      aria-label="Chat with us on WhatsApp">
      <svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
        <path d="M12 2a10 10 0 0 0-8.6 15L2 22l5.1-1.3A10 10 0 1 0 12 2Zm5.2 14.2c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .2-3.3-.7a11 11 0 0 1-4.6-4 5 5 0 0 1-1-2.7 3 3 0 0 1 1-2.2.9.9 0 0 1 .7-.3h.5c.2 0 .4 0 .6.5l.8 2c.1.2 0 .4 0 .5l-.4.6c-.1.2-.3.3-.1.6a7 7 0 0 0 3.3 2.9c.3.1.4.1.6-.1l.8-1c.2-.2.4-.2.6-.1l2 1c.3.1.5.2.5.3.1.2.1.8-.1 1.3Z" />
      </svg>
    </a>
  )
}
