import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../api/client'
import type { Review, ReviewList } from '../api/types'
import { useAuth, useToast } from '../context/app'
import { date } from '../lib/format'
import { Stars } from './engage'
import { Alert, errorMessage } from './ui'

function ReviewForm({ slug, onDone }: { slug: string; onDone: () => void }) {
  const [rating, setRating] = useState(0)
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [error, setError] = useState('')
  const toast = useToast()
  const save = useMutation({
    mutationFn: () => api<Review>(`/products/${slug}/reviews`, { method: 'POST', body: { rating, title, body } }),
    onSuccess: () => { toast('Thank you for your review!'); onDone() },
    onError: (e) => setError(errorMessage(e)),
  })
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!rating) return setError('Please choose a star rating.')
    setError('')
    save.mutate()
  }
  return (
    <form className="stack" onSubmit={submit} style={{ marginTop: 'var(--s-4)' }}>
      <h3 style={{ margin: 0 }}>Write a review</h3>
      {error && <Alert>{error}</Alert>}
      <div className="star-input" role="radiogroup" aria-label="Your rating">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={`${n} star${n > 1 ? 's' : ''}`}
            className={n <= rating ? 'on' : ''} onClick={() => setRating(n)}>★</button>
        ))}
      </div>
      <div className="field">
        <label htmlFor="rv-title">Headline (optional)</label>
        <input id="rv-title" className="input" maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="rv-body">Your review (optional)</label>
        <textarea id="rv-body" className="input" rows={4} maxLength={2000} value={body} onChange={(e) => setBody(e.target.value)}
          placeholder="How was the quality, fit and delivery?" />
      </div>
      <button className="btn btn-primary" disabled={save.isPending}>{save.isPending ? 'Posting…' : 'Post review'}</button>
    </form>
  )
}

export default function Reviews({ slug }: { slug: string }) {
  const { user } = useAuth()
  const qc = useQueryClient()
  const [page, setPage] = useState(1)
  const { data } = useQuery({
    queryKey: ['reviews', slug, page, user?.id ?? 0],
    queryFn: () => api<ReviewList>(`/products/${slug}/reviews?page=${page}&page_size=6`),
  })
  if (!data) return null
  const { summary } = data
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['reviews', slug] })
    qc.invalidateQueries({ queryKey: ['product', slug] })
  }

  return (
    <section className="section" id="reviews">
      <div className="section-head"><h2 className="section-title">Customer reviews</h2></div>
      <div className="reviews">
        <div className="review-summary">
          {summary.count > 0 && summary.avg ? (
            <>
              <div className="big">{summary.avg.toFixed(1)}</div>
              <Stars value={summary.avg} size={20} />
              <p className="small muted">Based on {summary.count} review{summary.count > 1 ? 's' : ''}</p>
              {[5, 4, 3, 2, 1].map((n) => {
                const c = summary.distribution[String(n)] ?? 0
                return (
                  <div className="dist-row" key={n}>
                    <span>{n}★</span>
                    <div className="dist-bar"><span style={{ width: `${(c / summary.count) * 100}%` }} /></div>
                    <span className="muted">{c}</span>
                  </div>
                )
              })}
            </>
          ) : <p className="muted">No reviews yet. Be the first to share your thoughts.</p>}

          {data.can_review ? <ReviewForm slug={slug} onDone={refresh} />
            : user ? (data.my_review && <p className="small muted" style={{ marginTop: 'var(--s-4)' }}>You've reviewed this product. Thank you!</p>)
              : <p className="small" style={{ marginTop: 'var(--s-4)' }}><Link className="link" to={`/login?next=${encodeURIComponent(`/product/${slug}`)}`}>Sign in</Link> to write a review.</p>}
        </div>

        <div>
          {data.items.map((r) => (
            <article className="review" key={r.id}>
              <div className="row-between">
                <Stars value={r.rating} size={15} />
                <span className="small muted">{date(r.created_at)}</span>
              </div>
              {r.title && <h4>{r.title}</h4>}
              {r.body && <p style={{ margin: '4px 0' }}>{r.body}</p>}
              <span className="small muted">{r.author_name}</span>
              {r.verified_purchase && <span className="verified"> · ✔ Verified purchase</span>}
            </article>
          ))}
          {data.pages > 1 && (
            <div className="row" style={{ gap: 8, marginTop: 'var(--s-4)' }}>
              <button className="btn btn-outline btn-sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
              <span className="small muted">Page {page} of {data.pages}</span>
              <button className="btn btn-outline btn-sm" disabled={page >= data.pages} onClick={() => setPage(page + 1)}>Next</button>
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
