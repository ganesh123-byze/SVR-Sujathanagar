import { useState } from 'react'
import { Link } from 'react-router-dom'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, qs } from '../../api/client'
import type { AdminReview, PageOf } from '../../api/types'
import { Stars } from '../../components/engage'
import { EmptyState, ErrorState, PageLoader, Pagination, useSeo } from '../../components/ui'
import { useToast } from '../../context/app'
import { dateTime } from '../../lib/format'
import { ConfirmModal, PageHead } from './components'
import { Segmented } from './charts'

type Status = 'all' | 'visible' | 'hidden'

export default function Reviews() {
  useSeo('Reviews')
  const [status, setStatus] = useState<Status>('all')
  const [page, setPage] = useState(1)
  const [del, setDel] = useState<AdminReview | null>(null)
  const qc = useQueryClient()
  const toast = useToast()
  const list = useQuery({
    queryKey: ['admin', 'reviews', status, page],
    queryFn: () => api<PageOf<AdminReview>>('/admin/reviews' + qs({ status, page, page_size: 20 })),
    placeholderData: keepPreviousData,
  })
  const done = () => qc.invalidateQueries({ queryKey: ['admin', 'reviews'] })
  const toggle = useMutation({
    mutationFn: (r: AdminReview) => api(`/admin/reviews/${r.id}/visibility`, { method: 'POST', body: { is_visible: !r.is_visible } }),
    onSuccess: () => { done(); toast('Review updated') },
    onError: (e: Error) => toast(e.message, 'error'),
  })
  const remove = useMutation({
    mutationFn: (r: AdminReview) => api(`/admin/reviews/${r.id}`, { method: 'DELETE' }),
    onSuccess: () => { done(); setDel(null); toast('Review deleted') },
    onError: (e: Error) => toast(e.message, 'error'),
  })

  return (
    <>
      <PageHead title="Customer reviews">
        <Segmented<Status> value={status} onChange={(s) => { setStatus(s); setPage(1) }}
          options={[{ value: 'all', label: 'All' }, { value: 'visible', label: 'Showing' }, { value: 'hidden', label: 'Hidden' }]} />
      </PageHead>
      {list.isLoading ? <PageLoader /> : list.error || !list.data ? <ErrorState error={list.error} onRetry={() => list.refetch()} /> :
        list.data.items.length === 0 ? <EmptyState title="No reviews here">Customer reviews will appear when shoppers rate products.</EmptyState> : (
          <>
            <p className="small muted">Hide a review to remove it from the store without deleting it. Hidden reviews don't count towards ratings.</p>
            <div className="card" style={{ padding: 0 }}>
              {list.data.items.map((r) => (
                <div key={r.id} style={{ padding: 'var(--s-4)', borderBottom: '1px solid var(--line)', opacity: r.is_visible ? 1 : 0.6 }}>
                  <div className="row-between" style={{ gap: 12, flexWrap: 'wrap' }}>
                    <div className="row" style={{ gap: 10 }}>
                      <Stars value={r.rating} size={16} />
                      <Link className="link" to={`/admin/products/${r.product_id}`}>{r.product_name}</Link>
                      {!r.is_visible && <span className="pill bad">Hidden</span>}
                      {r.verified_purchase && <span className="pill good">Verified purchase</span>}
                    </div>
                    <div className="row" style={{ gap: 8 }}>
                      <button className="btn btn-outline btn-sm" disabled={toggle.isPending} onClick={() => toggle.mutate(r)}>
                        {r.is_visible ? 'Hide' : 'Show'}
                      </button>
                      <button className="btn btn-outline btn-sm" onClick={() => setDel(r)}>Delete</button>
                    </div>
                  </div>
                  {r.title && <p style={{ margin: '8px 0 0', fontWeight: 600 }}>{r.title}</p>}
                  {r.body && <p style={{ margin: '4px 0 0' }}>{r.body}</p>}
                  <p className="small muted" style={{ margin: '6px 0 0' }}>
                    {r.author_name}{r.user_email ? ` · ${r.user_email}` : ''} · {dateTime(r.created_at)}
                  </p>
                </div>
              ))}
            </div>
            <Pagination page={page} pages={list.data.pages} onPage={setPage} />
          </>
        )}
      {del && (
        <ConfirmModal title="Delete review?" confirmLabel="Delete" busy={remove.isPending} onClose={() => setDel(null)}
          onConfirm={() => remove.mutate(del)}
          message={<>This permanently deletes {del.author_name}'s review of <b>{del.product_name}</b>. To keep it but remove it from the store, use Hide instead.</>} />
      )}
    </>
  )
}
