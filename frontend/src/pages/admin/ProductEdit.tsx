import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../../api/client'
import type { AdminProduct, ProductImage } from '../../api/types'
import { Alert, ErrorState, PageLoader, Spinner, errorMessage, fieldError, useSeo } from '../../components/ui'
import { useToast } from '../../context/app'
import { paiseToInput, toPaise } from '../../lib/format'
import { ConfirmModal, Field, PageHead } from './components'
import { intOrNull, useConfirm } from './helpers'
import { categoryTree, indentLabel, useAdminCategories } from './categoryTree'

type VariantForm = {
  id?: number
  sku: string
  label: string
  optName: string
  optValue: string
  regular: string
  sale: string
  stock: string
  threshold: string
  is_active: boolean
}

const emptyVariant = (): VariantForm => ({
  sku: '', label: '', optName: '', optValue: '', regular: '', sale: '', stock: '0', threshold: '5', is_active: true,
})

function fromProduct(p: AdminProduct) {
  return {
    name: p.name,
    slug: p.slug,
    description: p.description,
    category_id: p.category_id ? String(p.category_id) : '',
    is_active: p.is_active,
    is_featured: p.is_featured,
    meta_title: p.meta_title ?? '',
    meta_description: p.meta_description ?? '',
    variants: p.variants.map<VariantForm>((v) => {
      const [optName, optValue] = Object.entries(v.options ?? {})[0] ?? ['', '']
      return {
        id: v.id, sku: v.sku, label: v.label, optName, optValue,
        regular: paiseToInput(v.regular_price), sale: paiseToInput(v.sale_price),
        stock: String(v.stock), threshold: String(v.low_stock_threshold), is_active: v.is_active,
      }
    }),
  }
}

type FormState = ReturnType<typeof fromProduct>

const blank: FormState = {
  name: '', slug: '', description: '', category_id: '', is_active: true, is_featured: false,
  meta_title: '', meta_description: '', variants: [emptyVariant()],
}

export default function ProductEdit() {
  const { id } = useParams()
  const isNew = !id
  const navigate = useNavigate()
  const qc = useQueryClient()
  const toast = useToast()
  const cats = useAdminCategories()
  const product = useQuery({
    queryKey: ['admin', 'product', id],
    queryFn: () => api<AdminProduct>(`/admin/products/${id}`),
    enabled: !isNew,
  })
  const [form, setForm] = useState<FormState>(blank)
  const [localError, setLocalError] = useState('')
  const [pending, setPending] = useState<PendingPhoto[]>([])
  useSeo(isNew ? 'Add product' : product.data ? `Edit ${product.data.name}` : 'Edit product')

  useEffect(() => {
    if (product.data) setForm(fromProduct(product.data))
    else if (isNew) setForm(blank)
  }, [product.data, isNew])

  const save = useMutation({
    mutationFn: (body: unknown) =>
      isNew
        ? api<AdminProduct>('/admin/products', { method: 'POST', body })
        : api<AdminProduct>(`/admin/products/${id}`, { method: 'PUT', body }),
    onSuccess: async (p) => {
      qc.invalidateQueries({ queryKey: ['admin', 'products'] })
      qc.invalidateQueries({ queryKey: ['admin', 'dashboard'] })
      if (!isNew) {
        qc.setQueryData(['admin', 'product', String(p.id)], p)
        toast('Product saved')
        return setForm(fromProduct(p))
      }
      // New product: upload the photos chosen on this page, then open the saved product.
      let saved = p
      if (pending.length) {
        try {
          const fd = new FormData()
          pending.forEach((x) => fd.append('files', x.file))
          saved = await api<AdminProduct>(`/admin/products/${p.id}/images`, { method: 'POST', form: fd })
          toast(`Product created with ${pending.length} photo${pending.length > 1 ? 's' : ''}`)
        } catch (e) {
          toast(`Product created, but the photos could not be uploaded: ${errorMessage(e)}`, 'error')
        }
        pending.forEach((x) => URL.revokeObjectURL(x.url))
        setPending([])
      } else {
        toast('Product created')
      }
      qc.setQueryData(['admin', 'product', String(saved.id)], saved)
      navigate(`/admin/products/${saved.id}`, { replace: true })
    },
  })

  const setVariant = (i: number, patch: Partial<VariantForm>) =>
    setForm((f) => ({ ...f, variants: f.variants.map((v, idx) => (idx === i ? { ...v, ...patch } : v)) }))

  const submit = (e: FormEvent) => {
    e.preventDefault()
    setLocalError('')
    if (!form.name.trim()) return setLocalError('Product name is required.')
    const variants = []
    for (const [i, v] of form.variants.entries()) {
      const regular = toPaise(v.regular)
      const sale = v.sale.trim() ? toPaise(v.sale) : null
      const stock = intOrNull(v.stock)
      if (!v.sku.trim()) return setLocalError(`Variant ${i + 1}: SKU is required.`)
      if (!regular) return setLocalError(`Variant ${i + 1}: enter a valid regular price (MRP).`)
      if (v.sale.trim() && !sale) return setLocalError(`Variant ${i + 1}: sale price is not a valid amount.`)
      if (sale !== null && sale >= regular) return setLocalError(`Variant ${i + 1}: sale price must be lower than the regular price.`)
      if (stock === null || stock < 0) return setLocalError(`Variant ${i + 1}: stock must be 0 or more.`)
      variants.push({
        id: v.id, sku: v.sku.trim(), label: v.label.trim(),
        options: v.optName.trim() && v.optValue.trim() ? { [v.optName.trim()]: v.optValue.trim() } : {},
        regular_price: regular, sale_price: sale, stock,
        low_stock_threshold: intOrNull(v.threshold) ?? 5, is_active: v.is_active,
      })
    }
    save.mutate({
      name: form.name.trim(), slug: form.slug.trim() || null, description: form.description,
      category_id: form.category_id ? Number(form.category_id) : null,
      is_active: form.is_active, is_featured: form.is_featured,
      meta_title: form.meta_title.trim() || null, meta_description: form.meta_description.trim() || null,
      variants,
    })
  }

  if (!isNew && product.isLoading) return <PageLoader />
  if (!isNew && (product.error || !product.data)) return <ErrorState error={product.error} onRetry={() => product.refetch()} />

  return (
    <>
      <PageHead title={isNew ? 'Add product' : `Edit: ${product.data?.name}`}>
        {!isNew && product.data?.is_active && (
          <a className="btn btn-ghost btn-sm" href={`/product/${product.data.slug}`} target="_blank" rel="noreferrer">View in store ↗</a>
        )}
        <Link className="btn btn-ghost btn-sm" to="/admin/products">← All products</Link>
      </PageHead>

      <div className="edit-layout">
        <div className="edit-main">
          <form id="product-form" onSubmit={submit} noValidate className="edit-form">
          <section className="card stack">
            <h2>Basic details</h2>
            <Field label="Product name *" htmlFor="p-name" error={fieldError(save.error, 'name')}>
              <input id="p-name" className="input" required maxLength={200} value={form.name} placeholder="e.g. Kundan Pearl Jhumka Earrings"
                onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </Field>
            <Field label="Description" htmlFor="p-desc"
              hint="Leave a blank line between paragraphs. Start a line with '- ' to make a bullet point.">
              <textarea id="p-desc" className="textarea" rows={6} maxLength={20000} value={form.description}
                placeholder={'Gold-tone jhumkas with a kundan dome and pearl fringe.\n\n- Material: brass, gold plated\n- Weight: 18 g per earring'}
                onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </Field>
          </section>

          <section className="card stack">
            <div className="row-between wrap">
              <div>
                <h2 style={{ margin: 0 }}>Price &amp; stock</h2>
                <p className="small muted" style={{ marginTop: 4 }}>
                  {form.variants.length === 1
                    ? 'Selling in more than one colour or size? Add an option for each one.'
                    : `${form.variants.length} options. Each has its own price and stock.`}
                </p>
              </div>
              <button type="button" className="btn btn-outline btn-sm"
                onClick={() => setForm((f) => ({ ...f, variants: [...f.variants, emptyVariant()] }))}>+ Add colour / size</button>
            </div>
            {form.variants.map((v, i) => {
              const mrp = Number(v.regular), sale = Number(v.sale)
              const off = mrp > 0 && sale > 0 && sale < mrp ? Math.round(((mrp - sale) * 100) / mrp) : 0
              const multi = form.variants.length > 1
              return (
                <div className="variant-card" key={v.id ?? `new-${i}`}>
                  {multi && (
                    <div className="variant-card-head">
                      <span className="variant-num">{i + 1}</span>
                      <input className="input variant-title" aria-label={`Option ${i + 1} name shown to customers`} maxLength={120}
                        placeholder="Option name shown to customers, e.g. Red or 2.6" value={v.label}
                        onChange={(e) => setVariant(i, { label: e.target.value, optValue: e.target.value, optName: v.optName || 'Option' })} />
                      <label className="switch small">
                        <input type="checkbox" role="switch" checked={v.is_active} onChange={(e) => setVariant(i, { is_active: e.target.checked })} />
                        <span className="switch-track" aria-hidden /> {v.is_active ? 'On sale' : 'Off'}
                      </label>
                      <button type="button" className="btn btn-ghost btn-sm"
                        onClick={() => setForm((f) => ({ ...f, variants: f.variants.filter((_, idx) => idx !== i) }))}>Remove</button>
                    </div>
                  )}
                  <div className="variant-grid">
                    <Field label="MRP (₹) *" htmlFor={`v-reg-${i}`}>
                      <input id={`v-reg-${i}`} className="input" inputMode="decimal" placeholder="899" value={v.regular} onChange={(e) => setVariant(i, { regular: e.target.value })} />
                    </Field>
                    <Field label="Sale price (₹)" htmlFor={`v-sale-${i}`} hint={off ? `${off}% off shown to customers` : 'Optional'}>
                      <input id={`v-sale-${i}`} className="input" inputMode="decimal" placeholder="649" value={v.sale} onChange={(e) => setVariant(i, { sale: e.target.value })} />
                    </Field>
                    <Field label="Stock *" htmlFor={`v-stock-${i}`}>
                      <input id={`v-stock-${i}`} className="input" inputMode="numeric" value={v.stock} onChange={(e) => setVariant(i, { stock: e.target.value })} />
                    </Field>
                    <Field label="Low-stock alert at" htmlFor={`v-th-${i}`}>
                      <input id={`v-th-${i}`} className="input" inputMode="numeric" value={v.threshold} onChange={(e) => setVariant(i, { threshold: e.target.value })} />
                    </Field>
                    <Field label="SKU *" htmlFor={`v-sku-${i}`} hint="Your own stock code">
                      <input id={`v-sku-${i}`} className="input" maxLength={64} placeholder="SVR-JHUMKA-01" value={v.sku} onChange={(e) => setVariant(i, { sku: e.target.value.toUpperCase() })} />
                    </Field>
                    {multi && (
                      <Field label="Option type" htmlFor={`v-on-${i}`} hint="e.g. Colour or Size">
                        <input id={`v-on-${i}`} className="input" maxLength={40} placeholder="Colour" value={v.optName}
                          onChange={(e) => setVariant(i, { optName: e.target.value })} />
                      </Field>
                    )}
                  </div>
                </div>
              )
            })}
          </section>
          </form>

          {isNew
            ? <PendingPhotosCard photos={pending} onChange={setPending} />
            : product.data && <ImagesCard productId={product.data.id} images={product.data.images} />}
        </div>

        <aside className="edit-side">
          <section className="card stack">
            <h2>Visibility</h2>
            <label className="switch">
              <input type="checkbox" role="switch" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} />
              <span className="switch-track" aria-hidden />
              <span><b>{form.is_active ? 'Live' : 'Hidden'}</b><span className="small muted d-block">{form.is_active ? 'Customers can see and buy it' : 'Not shown in the store'}</span></span>
            </label>
            <label className="switch">
              <input type="checkbox" role="switch" checked={form.is_featured} onChange={(e) => setForm({ ...form, is_featured: e.target.checked })} />
              <span className="switch-track" aria-hidden />
              <span><b>Featured</b><span className="small muted d-block">Show in “Featured picks” on the homepage</span></span>
            </label>
          </section>

          <section className="card stack">
            <h2>Organise</h2>
            <Field label="Category" htmlFor="p-cat">
              <select id="p-cat" className="select" value={form.category_id} onChange={(e) => setForm({ ...form, category_id: e.target.value })}>
                <option value="">— Choose a category —</option>
                {categoryTree(cats.data ?? []).map(({ cat, depth }) => (
                  <option key={cat.id} value={cat.id}>{indentLabel(cat.name, depth)}{cat.is_active ? '' : ' (inactive)'}</option>
                ))}
              </select>
            </Field>
            <Field label="Web address" htmlFor="p-slug" hint={`Optional. /product/${form.slug || 'auto-from-name'}`}
              error={fieldError(save.error, 'slug')}>
              <input id="p-slug" className="input" maxLength={220} value={form.slug} placeholder="auto"
                onChange={(e) => setForm({ ...form, slug: e.target.value.toLowerCase() })} />
            </Field>
          </section>

          <div className="edit-actions card stack">
            {localError && <Alert>{localError}</Alert>}
            {save.error && <Alert>{errorMessage(save.error)}</Alert>}
            <button type="submit" form="product-form" className="btn btn-primary btn-block" disabled={save.isPending}>
              {save.isPending ? <><Spinner small /> {isNew && pending.length ? 'Saving & uploading photos…' : 'Saving…'}</> : isNew ? 'Create product' : 'Save changes'}
            </button>
            <Link className="btn btn-ghost btn-sm" to="/admin/products">Cancel</Link>
          </div>
        </aside>
      </div>
    </>
  )
}

function ImagesCard({ productId, images }: { productId: number; images: ProductImage[] }) {
  const qc = useQueryClient()
  const toast = useToast()
  const fileRef = useRef<HTMLInputElement>(null)
  const set = (p: AdminProduct) => {
    qc.setQueryData(['admin', 'product', String(productId)], p)
    qc.invalidateQueries({ queryKey: ['admin', 'products'] })
  }
  const onError = (e: Error) => toast(errorMessage(e), 'error')

  const upload = useMutation({
    mutationFn: (files: File[]) => {
      const form = new FormData()
      files.forEach((f) => form.append('files', f))
      return api<AdminProduct>(`/admin/products/${productId}/images`, { method: 'POST', form })
    },
    onSuccess: (p) => { set(p); toast('Photos uploaded') },
    onError,
    onSettled: () => { if (fileRef.current) fileRef.current.value = '' },
  })
  const reorder = useMutation({
    mutationFn: (ids: number[]) => api<AdminProduct>(`/admin/products/${productId}/images/order`, { method: 'PUT', body: { image_ids: ids } }),
    onSuccess: set,
    onError,
  })
  const alt = useMutation({
    mutationFn: (v: { id: number; alt_text: string }) => api<AdminProduct>(`/admin/images/${v.id}`, { method: 'PATCH', body: { alt_text: v.alt_text } }),
    onSuccess: (p) => { set(p); toast('Description saved') },
    onError,
  })
  const del = useConfirm<ProductImage>()
  const remove = useMutation({
    mutationFn: (imgId: number) => api<AdminProduct>(`/admin/images/${imgId}`, { method: 'DELETE' }),
    onSuccess: (p) => { set(p); del.close(); toast('Photo deleted') },
    onError,
  })

  const move = (idx: number, dir: -1 | 1) => {
    const ids = images.map((i) => i.id)
    const j = idx + dir
    if (j < 0 || j >= ids.length) return
    const tmp = ids[idx]
    ids[idx] = ids[j]
    ids[j] = tmp
    reorder.mutate(ids)
  }

  return (
    <section className="card stack">
      <div className="row-between wrap">
        <h2 style={{ margin: 0 }}>Photos ({images.length}/12)</h2>
        <label className="btn btn-primary btn-sm" style={{ cursor: upload.isPending ? 'wait' : 'pointer' }}>
          {upload.isPending ? <><Spinner small /> Uploading…</> : '+ Upload photos'}
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden disabled={upload.isPending}
            onChange={(e) => e.target.files?.length && upload.mutate(Array.from(e.target.files))} />
        </label>
      </div>
      <p className="small muted">JPG, PNG or WebP up to 5 MB each. Photos are automatically resized and converted to WebP. The first photo is the main image.</p>
      {images.length === 0 ? (
        <div className="alert alert-warning">This product has no photos yet. Products with photos sell much better.</div>
      ) : (
        <div className="image-grid">
          {images.map((img, idx) => (
            <ImageTile key={img.id} img={img} idx={idx} total={images.length} onMove={move}
              onAlt={(text) => alt.mutate({ id: img.id, alt_text: text })} onDelete={() => del.ask(img)} />
          ))}
        </div>
      )}
      {del.target && (
        <ConfirmModal title="Delete photo?" message="This photo will be permanently removed." confirmLabel="Delete"
          busy={remove.isPending} onClose={del.close} onConfirm={() => remove.mutate(del.target!.id)} />
      )}
    </section>
  )
}

function ImageTile({ img, idx, total, onMove, onAlt, onDelete }: {
  img: ProductImage; idx: number; total: number; onMove: (i: number, d: -1 | 1) => void
  onAlt: (t: string) => void; onDelete: () => void
}) {
  const [text, setText] = useState(img.alt_text)
  useEffect(() => {
    setText(img.alt_text)
  }, [img.alt_text])
  return (
    <div className="image-tile">
      <img src={img.url} alt={img.alt_text} loading="lazy" />
      <div className="body">
        {idx === 0 && <span className="badge badge-gold">Main photo</span>}
        <input className="input" style={{ minHeight: 34, padding: '4px 8px', fontSize: 13 }} maxLength={200} value={text}
          aria-label="Photo description (alt text)" placeholder="Describe the photo"
          onChange={(e) => setText(e.target.value)} onBlur={() => text !== img.alt_text && onAlt(text)} />
        <div className="row-between">
          <div className="row" style={{ gap: 2 }}>
            <button type="button" className="btn btn-ghost btn-sm" disabled={idx === 0} onClick={() => onMove(idx, -1)} aria-label="Move left">←</button>
            <button type="button" className="btn btn-ghost btn-sm" disabled={idx === total - 1} onClick={() => onMove(idx, 1)} aria-label="Move right">→</button>
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onDelete}>Delete</button>
        </div>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ photos chosen before the product exists */
type PendingPhoto = { file: File; url: string }
const MAX_PHOTOS = 12
const MAX_MB = 5
const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp']

function PendingPhotosCard({ photos, onChange }: { photos: PendingPhoto[]; onChange: (p: PendingPhoto[]) => void }) {
  const toast = useToast()
  const fileRef = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)

  const add = (files: File[]) => {
    const ok: PendingPhoto[] = []
    for (const f of files) {
      if (!PHOTO_TYPES.includes(f.type)) { toast(`${f.name}: only JPG, PNG or WebP images are allowed.`, 'error'); continue }
      if (f.size > MAX_MB * 1024 * 1024) { toast(`${f.name}: image is larger than ${MAX_MB} MB.`, 'error'); continue }
      ok.push({ file: f, url: URL.createObjectURL(f) })
    }
    const room = MAX_PHOTOS - photos.length
    if (ok.length > room) {
      toast(`A product can have at most ${MAX_PHOTOS} photos.`, 'error')
      ok.splice(room).forEach((x) => URL.revokeObjectURL(x.url))
    }
    if (ok.length) onChange([...photos, ...ok])
    if (fileRef.current) fileRef.current.value = ''
  }
  const remove = (i: number) => {
    URL.revokeObjectURL(photos[i].url)
    onChange(photos.filter((_, k) => k !== i))
  }
  const move = (i: number, d: -1 | 1) => {
    const next = [...photos]
    ;[next[i], next[i + d]] = [next[i + d], next[i]]
    onChange(next)
  }

  return (
    <section className="card stack">
      <div className="row-between wrap">
        <h2 style={{ margin: 0 }}>Photos ({photos.length}/{MAX_PHOTOS})</h2>
        {photos.length > 0 && photos.length < MAX_PHOTOS && (
          <button type="button" className="btn btn-outline btn-sm" onClick={() => fileRef.current?.click()}>+ Add more</button>
        )}
      </div>
      <input ref={fileRef} type="file" accept={PHOTO_TYPES.join(',')} multiple hidden aria-label="Choose product photos"
        onChange={(e) => e.target.files?.length && add(Array.from(e.target.files))} />
      {photos.length === 0 ? (
        <button type="button" className={`dropzone${over ? ' is-over' : ''}`} onClick={() => fileRef.current?.click()}
          onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); add(Array.from(e.dataTransfer.files)) }}>
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3M12 4v12M7 9l5-5 5 5" />
          </svg>
          <b>Drag photos here or click to upload</b>
          <span className="small muted">JPG, PNG or WebP, up to {MAX_MB} MB each, max {MAX_PHOTOS}. The first photo is the main image.</span>
        </button>
      ) : (
        <div className="image-grid"
          onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); add(Array.from(e.dataTransfer.files)) }}>
          {photos.map((p, i) => (
            <div key={p.url} className="image-tile">
              <img src={p.url} alt="" />
              <div className="body">
                {i === 0 ? <span className="badge badge-gold">Main photo</span> : <span className="small muted" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.file.name}</span>}
                <div className="row-between">
                  <div className="row" style={{ gap: 2 }}>
                    <button type="button" className="btn btn-ghost btn-sm" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move left">←</button>
                    <button type="button" className="btn btn-ghost btn-sm" disabled={i === photos.length - 1} onClick={() => move(i, 1)} aria-label="Move right">→</button>
                  </div>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => remove(i)}>Remove</button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
      {photos.length > 0 && <p className="small muted">Photos upload when you click <b>Create product</b>. They are resized and converted to WebP automatically.</p>}
    </section>
  )
}
