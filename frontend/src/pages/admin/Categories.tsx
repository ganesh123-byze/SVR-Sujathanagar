import { useRef, useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../../api/client'
import type { AdminCategory, Category } from '../../api/types'
import { Alert, EmptyState, ErrorState, Modal, PageLoader, Spinner, errorMessage, fieldError, useSeo } from '../../components/ui'
import { useToast } from '../../context/app'
import { ConfirmModal, Field, PageHead, SaveButton } from './components'
import { useConfirm } from './helpers'
import { categoryTree, indentLabel, useAdminCategories } from './categoryTree'

type Form = {
  name: string; slug: string; parent_id: string; description: string; sort_order: string; is_active: boolean
  meta_title: string; meta_description: string
}

const toForm = (c?: AdminCategory): Form => ({
  name: c?.name ?? '', slug: c?.slug ?? '', parent_id: c?.parent_id ? String(c.parent_id) : '',
  description: c?.description ?? '', sort_order: String(c?.sort_order ?? 0), is_active: c?.is_active ?? true,
  meta_title: c?.meta_title ?? '', meta_description: c?.meta_description ?? '',
})

export default function Categories() {
  useSeo('Categories')
  const qc = useQueryClient()
  const toast = useToast()
  const cats = useAdminCategories()
  const [editing, setEditing] = useState<AdminCategory | 'new' | null>(null)
  const del = useConfirm<AdminCategory>()
  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['admin', 'categories'] })
    qc.invalidateQueries({ queryKey: ['categories'] })
  }

  const remove = useMutation({
    mutationFn: (c: AdminCategory) => api(`/admin/categories/${c.id}`, { method: 'DELETE' }),
    onSuccess: () => { invalidate(); del.close(); toast('Category deleted') },
    onError: (e) => { del.close(); toast(errorMessage(e), 'error') },
  })

  const upload = useMutation({
    mutationFn: (v: { id: number; file: File }) => {
      const form = new FormData()
      form.append('file', v.file)
      return api<Category>(`/admin/categories/${v.id}/image`, { method: 'POST', form })
    },
    onSuccess: () => { invalidate(); toast('Image updated') },
    onError: (e) => toast(errorMessage(e), 'error'),
  })

  return (
    <>
      <PageHead title="Categories">
        <button className="btn btn-primary btn-sm" onClick={() => setEditing('new')}>+ Add category</button>
      </PageHead>
      <p className="small muted" style={{ marginBottom: 'var(--s-4)' }}>
        Deactivating a category hides it, its subcategories and their products from the store without deleting anything.
      </p>

      {cats.isLoading ? <PageLoader /> : cats.error ? <ErrorState error={cats.error} onRetry={() => cats.refetch()} /> :
        !cats.data?.length ? (
          <EmptyState title="No categories yet" action={<button className="btn btn-primary" onClick={() => setEditing('new')}>Add category</button>}>
            Create categories like Sarees, Jewellery or Hair Accessories.
          </EmptyState>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Image</th><th>Name</th><th>URL</th><th className="num">Products</th><th>Status</th><th className="num">Order</th><th></th></tr></thead>
              <tbody>
                {categoryTree(cats.data).map(({ cat, depth }) => (
                  <tr key={cat.id}>
                    <td>
                      <label title="Upload image" style={{ cursor: 'pointer' }}>
                        {cat.image_url ? <img className="thumb" src={cat.image_url} alt="" /> : <div className="thumb" style={{ display: 'grid', placeItems: 'center', fontSize: 11 }}>+ img</div>}
                        <input type="file" accept="image/jpeg,image/png,image/webp" hidden
                          onChange={(e) => { const f = e.target.files?.[0]; if (f) upload.mutate({ id: cat.id, file: f }); e.target.value = '' }} />
                      </label>
                    </td>
                    <td style={{ fontWeight: depth ? 400 : 600 }}>
                      <span className="tree-indent">{indentLabel('', depth)}</span>{cat.name}
                    </td>
                    <td className="small muted">/category/{cat.slug}</td>
                    <td className="num">{cat.product_count}</td>
                    <td>{cat.is_active ? <span className="badge badge-success">Active</span> : <span className="badge">Inactive</span>}</td>
                    <td className="num">{cat.sort_order}</td>
                    <td>
                      <div className="row" style={{ gap: 4, justifyContent: 'flex-end' }}>
                        <button className="btn btn-outline btn-sm" onClick={() => setEditing(cat)}>Edit</button>
                        <button className="btn btn-ghost btn-sm" onClick={() => del.ask(cat)}>Delete</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      {upload.isPending && <p className="small muted row" style={{ marginTop: 8 }}><Spinner /> Uploading image…</p>}

      {editing && (
        <CategoryModal category={editing === 'new' ? undefined : editing} all={cats.data ?? []}
          onClose={() => setEditing(null)} onSaved={() => { invalidate(); setEditing(null) }} />
      )}
      {del.target && (
        <ConfirmModal title="Delete category?"
          message={<>Delete "<strong>{del.target.name}</strong>"? This only works when it has no products or subcategories. To hide it instead, edit it and untick Active.</>}
          confirmLabel="Delete" busy={remove.isPending} onClose={del.close} onConfirm={() => remove.mutate(del.target!)} />
      )}
    </>
  )
}

function CategoryModal({ category, all, onClose, onSaved }: {
  category?: AdminCategory; all: AdminCategory[]; onClose: () => void; onSaved: () => void
}) {
  const toast = useToast()
  const [f, setF] = useState<Form>(toForm(category))
  const fileRef = useRef<HTMLInputElement>(null)
  const save = useMutation({
    mutationFn: async () => {
      const body = {
        name: f.name.trim(), slug: f.slug.trim() || null, parent_id: f.parent_id ? Number(f.parent_id) : null,
        description: f.description, sort_order: Number(f.sort_order) || 0, is_active: f.is_active,
        meta_title: f.meta_title.trim() || null, meta_description: f.meta_description.trim() || null,
      }
      const saved = category
        ? await api<Category>(`/admin/categories/${category.id}`, { method: 'PUT', body })
        : await api<Category>('/admin/categories', { method: 'POST', body })
      const file = fileRef.current?.files?.[0]
      if (file) {
        const form = new FormData()
        form.append('file', file)
        await api(`/admin/categories/${saved.id}/image`, { method: 'POST', form })
      }
      return saved
    },
    onSuccess: () => { toast(category ? 'Category saved' : 'Category created'); onSaved() },
  })
  // A category cannot be its own parent; the server also rejects descendants.
  const parents = categoryTree(all).filter(({ cat }) => cat.id !== category?.id)

  return (
    <Modal title={category ? 'Edit category' : 'Add category'} onClose={onClose}>
      <form className="stack" onSubmit={(e: FormEvent) => { e.preventDefault(); save.mutate() }}>
        <Field label="Name *" htmlFor="c-name" error={fieldError(save.error, 'name')}>
          <input id="c-name" className="input" required maxLength={120} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        </Field>
        <div className="grid-2">
          <Field label="Parent category" htmlFor="c-parent" hint="Leave empty for a main category.">
            <select id="c-parent" className="select" value={f.parent_id} onChange={(e) => setF({ ...f, parent_id: e.target.value })}>
              <option value="">— Main category —</option>
              {parents.map(({ cat, depth }) => <option key={cat.id} value={cat.id}>{indentLabel(cat.name, depth)}</option>)}
            </select>
          </Field>
          <Field label="URL slug" htmlFor="c-slug" hint="Optional; auto-created from the name." error={fieldError(save.error, 'slug')}>
            <input id="c-slug" className="input" maxLength={140} value={f.slug} placeholder="auto"
              onChange={(e) => setF({ ...f, slug: e.target.value.toLowerCase() })} />
          </Field>
        </div>
        <Field label="Description" htmlFor="c-desc" hint="Plain text, shown at the top of the category page.">
          <textarea id="c-desc" className="textarea" rows={3} maxLength={5000} value={f.description}
            onChange={(e) => setF({ ...f, description: e.target.value })} />
        </Field>
        <div className="grid-2">
          <Field label="Display order" htmlFor="c-sort" hint="Lower numbers appear first.">
            <input id="c-sort" className="input" inputMode="numeric" value={f.sort_order} onChange={(e) => setF({ ...f, sort_order: e.target.value })} />
          </Field>
          <Field label="Image" htmlFor="c-img" hint="Optional. JPG/PNG/WebP up to 5 MB.">
            <input id="c-img" ref={fileRef} className="input" type="file" accept="image/jpeg,image/png,image/webp" />
          </Field>
        </div>
        <label className="checkbox">
          <input type="checkbox" checked={f.is_active} onChange={(e) => setF({ ...f, is_active: e.target.checked })} /> Active (visible in the store)
        </label>
        {save.error && <Alert>{errorMessage(save.error)}</Alert>}
        <div className="form-actions">
          <button type="button" className="btn btn-outline" onClick={onClose}>Cancel</button>
          <SaveButton busy={save.isPending}>{category ? 'Save' : 'Create'}</SaveButton>
        </div>
      </form>
    </Modal>
  )
}
