import { useRef, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../../api/client'
import type { Banner } from '../../api/types'
import { Alert, EmptyState, ErrorState, Modal, PageLoader, errorMessage, fieldError, useSeo } from '../../components/ui'
import { useToast } from '../../context/app'
import { ConfirmModal, Field, PageHead, SaveButton } from './components'
import { useConfirm } from './helpers'

export default function Banners() {
  useSeo('Banners')
  const qc = useQueryClient()
  const toast = useToast()
  const list = useQuery({ queryKey: ['admin', 'banners'], queryFn: () => api<Banner[]>('/admin/banners') })
  const [editing, setEditing] = useState<Banner | 'new' | null>(null)
  const del = useConfirm<Banner>()
  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['admin', 'banners'] })
    qc.invalidateQueries({ queryKey: ['banners'] })
  }
  const remove = useMutation({
    mutationFn: (b: Banner) => api(`/admin/banners/${b.id}`, { method: 'DELETE' }),
    onSuccess: () => { invalidate(); del.close(); toast('Banner deleted') },
    onError: (e) => toast(errorMessage(e), 'error'),
  })

  return (
    <>
      <PageHead title="Homepage banners">
        <button className="btn btn-primary btn-sm" onClick={() => setEditing('new')}>+ Add banner</button>
      </PageHead>
      <p className="small muted" style={{ marginBottom: 'var(--s-4)' }}>
        Banners rotate at the top of the homepage. Use wide images (about 1600 × 700 pixels).
      </p>
      {list.isLoading ? <PageLoader /> : list.error ? <ErrorState error={list.error} onRetry={() => list.refetch()} /> :
        !list.data?.length ? (
          <EmptyState title="No banners yet" action={<button className="btn btn-primary" onClick={() => setEditing('new')}>Add banner</button>}>
            Add a promotional banner to highlight offers and collections.
          </EmptyState>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Image</th><th>Title</th><th>Link</th><th className="num">Order</th><th>Status</th><th></th></tr></thead>
              <tbody>
                {list.data.map((b) => (
                  <tr key={b.id}>
                    <td>{b.image_url ? <img className="banner-preview" src={b.image_url} alt="" /> : <div className="banner-preview" />}</td>
                    <td><strong>{b.title}</strong>{b.subtitle && <div className="small muted">{b.subtitle}</div>}</td>
                    <td className="small">{b.button_text} → {b.link_url}</td>
                    <td className="num">{b.sort_order}</td>
                    <td>{b.is_active ? <span className="badge badge-success">Showing</span> : <span className="badge">Hidden</span>}</td>
                    <td>
                      <div className="row" style={{ gap: 4, justifyContent: 'flex-end' }}>
                        <button className="btn btn-outline btn-sm" onClick={() => setEditing(b)}>Edit</button>
                        <button className="btn btn-ghost btn-sm" onClick={() => del.ask(b)}>Delete</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      {editing && <BannerModal banner={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)}
        onSaved={() => { invalidate(); setEditing(null) }} />}
      {del.target && (
        <ConfirmModal title="Delete banner?" message={<>Delete "<strong>{del.target.title}</strong>"?</>} confirmLabel="Delete"
          busy={remove.isPending} onClose={del.close} onConfirm={() => remove.mutate(del.target!)} />
      )}
    </>
  )
}

function BannerModal({ banner, onClose, onSaved }: { banner?: Banner; onClose: () => void; onSaved: () => void }) {
  const toast = useToast()
  const fileRef = useRef<HTMLInputElement>(null)
  const [f, setF] = useState({
    title: banner?.title ?? '', subtitle: banner?.subtitle ?? '', link_url: banner?.link_url ?? '/shop',
    button_text: banner?.button_text ?? 'Shop now', sort_order: String(banner?.sort_order ?? 0), is_active: banner?.is_active ?? true,
  })
  const [err, setErr] = useState('')
  const save = useMutation({
    mutationFn: async () => {
      const body = { ...f, sort_order: Number(f.sort_order) || 0 }
      const saved = banner
        ? await api<Banner>(`/admin/banners/${banner.id}`, { method: 'PUT', body })
        : await api<Banner>('/admin/banners', { method: 'POST', body })
      const file = fileRef.current?.files?.[0]
      if (file) {
        const form = new FormData()
        form.append('file', file)
        await api(`/admin/banners/${saved.id}/image`, { method: 'POST', form })
      }
    },
    onSuccess: () => { toast(banner ? 'Banner saved' : 'Banner created'); onSaved() },
  })
  const submit = (e: FormEvent) => {
    e.preventDefault()
    setErr('')
    if (!f.link_url.startsWith('/') || /\s/.test(f.link_url)) return setErr('Link must be a page on this site starting with "/", e.g. /shop or /category/jewellery.')
    save.mutate()
  }
  return (
    <Modal title={banner ? 'Edit banner' : 'Add banner'} onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        {banner?.image_url && <img src={banner.image_url} alt="" style={{ borderRadius: 'var(--radius)', aspectRatio: '16/7', objectFit: 'cover' }} />}
        <Field label="Title *" htmlFor="b-title" error={fieldError(save.error, 'title')}>
          <input id="b-title" className="input" required maxLength={160} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
        </Field>
        <Field label="Subtitle" htmlFor="b-sub">
          <input id="b-sub" className="input" maxLength={300} value={f.subtitle} onChange={(e) => setF({ ...f, subtitle: e.target.value })} />
        </Field>
        <div className="grid-2">
          <Field label="Button text" htmlFor="b-btn">
            <input id="b-btn" className="input" maxLength={40} value={f.button_text} onChange={(e) => setF({ ...f, button_text: e.target.value })} />
          </Field>
          <Field label="Button link" htmlFor="b-link" hint="e.g. /shop or /category/jewellery" error={fieldError(save.error, 'link_url')}>
            <input id="b-link" className="input" maxLength={300} value={f.link_url} onChange={(e) => setF({ ...f, link_url: e.target.value })} />
          </Field>
          <Field label="Display order" htmlFor="b-sort" hint="Lower numbers show first.">
            <input id="b-sort" className="input" inputMode="numeric" value={f.sort_order} onChange={(e) => setF({ ...f, sort_order: e.target.value })} />
          </Field>
          <Field label={banner?.image_url ? 'Replace image' : 'Image'} htmlFor="b-img" hint="JPG/PNG/WebP up to 5 MB, about 1600 × 700.">
            <input id="b-img" ref={fileRef} className="input" type="file" accept="image/jpeg,image/png,image/webp" />
          </Field>
        </div>
        <label className="checkbox"><input type="checkbox" checked={f.is_active} onChange={(e) => setF({ ...f, is_active: e.target.checked })} /> Show on homepage</label>
        {(err || save.error) && <Alert>{err || errorMessage(save.error)}</Alert>}
        <div className="form-actions">
          <button type="button" className="btn btn-outline" onClick={onClose}>Cancel</button>
          <SaveButton busy={save.isPending}>{banner ? 'Save' : 'Create banner'}</SaveButton>
        </div>
      </form>
    </Modal>
  )
}
