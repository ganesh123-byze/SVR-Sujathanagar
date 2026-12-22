import { useState } from 'react'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, qs } from '../../api/client'
import type { PageOf, Subscriber } from '../../api/types'
import { EmptyState, ErrorState, PageLoader, Pagination, useSeo } from '../../components/ui'
import { useToast } from '../../context/app'
import { date } from '../../lib/format'
import { ConfirmModal, PageHead } from './components'

export default function Subscribers() {
  useSeo('Subscribers')
  const [page, setPage] = useState(1)
  const [del, setDel] = useState<Subscriber | null>(null)
  const qc = useQueryClient()
  const toast = useToast()
  const list = useQuery({
    queryKey: ['admin', 'subscribers', page],
    queryFn: () => api<PageOf<Subscriber>>('/admin/subscribers' + qs({ page, page_size: 50 })),
    placeholderData: keepPreviousData,
  })
  const remove = useMutation({
    mutationFn: (s: Subscriber) => api(`/admin/subscribers/${s.id}`, { method: 'DELETE' }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin', 'subscribers'] }); setDel(null); toast('Subscriber removed') },
    onError: (e: Error) => toast(e.message, 'error'),
  })

  const exportAll = async () => {
    const rows: Subscriber[] = []
    for (let p = 1; p <= 40; p++) {
      const r = await api<PageOf<Subscriber>>('/admin/subscribers' + qs({ page: p, page_size: 50 }))
      rows.push(...r.items)
      if (p >= r.pages) break
    }
    const csv = ['Email,Source,Joined', ...rows.map((s) => `"${s.email}","${s.source}","${s.created_at}"`)].join('\n')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
    a.download = 'subscribers.csv'
    a.click()
    URL.revokeObjectURL(a.href)
  }

  return (
    <>
      <PageHead title="Newsletter subscribers">
        {list.data && <span className="muted small">{list.data.total} subscribers</span>}
        <button className="btn btn-outline btn-sm" onClick={exportAll} disabled={!list.data?.total}>Export CSV</button>
      </PageHead>
      {list.isLoading ? <PageLoader /> : list.error || !list.data ? <ErrorState error={list.error} onRetry={() => list.refetch()} /> :
        list.data.items.length === 0 ? <EmptyState title="No subscribers yet">People who sign up for offers on the store will appear here.</EmptyState> : (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Email</th><th>From</th><th>Joined</th><th /></tr></thead>
                <tbody>
                  {list.data.items.map((s) => (
                    <tr key={s.id}>
                      <td>{s.email}</td>
                      <td className="muted">{s.source || '—'}</td>
                      <td className="small muted">{date(s.created_at)}</td>
                      <td className="num"><button className="btn btn-outline btn-sm" onClick={() => setDel(s)}>Remove</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={page} pages={list.data.pages} onPage={setPage} />
          </>
        )}
      {del && (
        <ConfirmModal title="Remove subscriber?" confirmLabel="Remove" busy={remove.isPending} onClose={() => setDel(null)}
          onConfirm={() => remove.mutate(del)} message={<>Remove <b>{del.email}</b> from the list?</>} />
      )}
    </>
  )
}
