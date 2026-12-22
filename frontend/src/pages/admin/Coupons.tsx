import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../../api/client'
import type { Coupon } from '../../api/types'
import { Alert, EmptyState, ErrorState, Modal, PageLoader, errorMessage, fieldError, useSeo } from '../../components/ui'
import { useToast } from '../../context/app'
import { dateTime, paiseToInput, rupees, toPaise } from '../../lib/format'
import { ConfirmModal, Field, PageHead, SaveButton } from './components'
import { fromLocalInput, intOrNull, toLocalInput, useConfirm } from './helpers'

const isExpired = (c: Coupon) => !!c.expires_at && new Date(c.expires_at) < new Date()
const isUsedUp = (c: Coupon) => c.usage_limit !== null && c.used_count >= c.usage_limit

export default function Coupons() {
  useSeo('Coupons')
  const qc = useQueryClient()
  const toast = useToast()
  const list = useQuery({ queryKey: ['admin', 'coupons'], queryFn: () => api<Coupon[]>('/admin/coupons') })
  const [editing, setEditing] = useState<Coupon | 'new' | null>(null)
  const del = useConfirm<Coupon>()
  const remove = useMutation({
    mutationFn: (c: Coupon) => api(`/admin/coupons/${c.id}`, { method: 'DELETE' }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin', 'coupons'] }); del.close(); toast('Coupon deleted') },
    onError: (e) => toast(errorMessage(e), 'error'),
  })

  return (
    <>
      <PageHead title="Coupons">
        <button className="btn btn-primary btn-sm" onClick={() => setEditing('new')}>+ Add coupon</button>
      </PageHead>
      {list.isLoading ? <PageLoader /> : list.error ? <ErrorState error={list.error} onRetry={() => list.refetch()} /> :
        !list.data?.length ? (
          <EmptyState title="No coupons yet" action={<button className="btn btn-primary" onClick={() => setEditing('new')}>Create a coupon</button>}>
            Offer percentage or fixed-amount discounts with minimum order values and expiry dates.
          </EmptyState>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Code</th><th>Discount</th><th>Min order</th><th>Valid</th><th>Used</th><th>Status</th><th></th></tr></thead>
              <tbody>
                {list.data.map((c) => (
                  <tr key={c.id}>
                    <td><strong>{c.code}</strong>{c.description && <div className="small muted">{c.description}</div>}</td>
                    <td>
                      {c.discount_type === 'percent' ? `${c.value}% off` : `${rupees(c.value)} off`}
                      {c.max_discount !== null && c.discount_type === 'percent' && <div className="small muted">up to {rupees(c.max_discount)}</div>}
                    </td>
                    <td>{c.min_order ? rupees(c.min_order) : '—'}</td>
                    <td className="small">
                      {c.starts_at ? `From ${dateTime(c.starts_at)}` : 'Now'}
                      <div className="muted">{c.expires_at ? `Until ${dateTime(c.expires_at)}` : 'No expiry'}</div>
                    </td>
                    <td>{c.used_count}{c.usage_limit !== null && ` / ${c.usage_limit}`}</td>
                    <td>
                      {isExpired(c) ? <span className="badge badge-danger">Expired</span>
                        : isUsedUp(c) ? <span className="badge badge-warning">Used up</span>
                          : c.is_active ? <span className="badge badge-success">Active</span> : <span className="badge">Paused</span>}
                    </td>
                    <td>
                      <div className="row" style={{ gap: 4, justifyContent: 'flex-end' }}>
                        <button className="btn btn-outline btn-sm" onClick={() => setEditing(c)}>Edit</button>
                        <button className="btn btn-ghost btn-sm" onClick={() => del.ask(c)}>Delete</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      {editing && <CouponModal coupon={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)}
        onSaved={() => { qc.invalidateQueries({ queryKey: ['admin', 'coupons'] }); setEditing(null) }} />}
      {del.target && (
        <ConfirmModal title="Delete coupon?" message={<>Delete coupon <strong>{del.target.code}</strong>? To stop it temporarily, edit it and untick Active.</>}
          confirmLabel="Delete" busy={remove.isPending} onClose={del.close} onConfirm={() => remove.mutate(del.target!)} />
      )}
    </>
  )
}

function CouponModal({ coupon, onClose, onSaved }: { coupon?: Coupon; onClose: () => void; onSaved: () => void }) {
  const toast = useToast()
  const [f, setF] = useState({
    code: coupon?.code ?? '', description: coupon?.description ?? '', discount_type: coupon?.discount_type ?? 'percent',
    value: coupon ? (coupon.discount_type === 'percent' ? String(coupon.value) : paiseToInput(coupon.value)) : '',
    min_order: paiseToInput(coupon?.min_order ?? 0), max_discount: paiseToInput(coupon?.max_discount),
    starts_at: toLocalInput(coupon?.starts_at ?? null), expires_at: toLocalInput(coupon?.expires_at ?? null),
    usage_limit: coupon?.usage_limit?.toString() ?? '', is_active: coupon?.is_active ?? true,
  })
  const [err, setErr] = useState('')
  const save = useMutation({
    mutationFn: (body: object) => coupon
      ? api(`/admin/coupons/${coupon.id}`, { method: 'PUT', body })
      : api('/admin/coupons', { method: 'POST', body }),
    onSuccess: () => { toast(coupon ? 'Coupon saved' : 'Coupon created'); onSaved() },
  })
  const percent = f.discount_type === 'percent'

  const submit = (e: FormEvent) => {
    e.preventDefault()
    setErr('')
    const value = percent ? intOrNull(f.value) : toPaise(f.value)
    if (!value || value <= 0) return setErr('Enter a discount value.')
    if (percent && value > 100) return setErr('Percentage cannot be more than 100.')
    const minOrder = toPaise(f.min_order || '0')
    if (minOrder === null) return setErr('Minimum order is not a valid amount.')
    const maxDiscount = percent && f.max_discount.trim() ? toPaise(f.max_discount) : null
    if (percent && f.max_discount.trim() && !maxDiscount) return setErr('Maximum discount is not a valid amount.')
    save.mutate({
      code: f.code.trim().toUpperCase(), description: f.description.trim(), discount_type: f.discount_type, value,
      min_order: minOrder, max_discount: maxDiscount, starts_at: fromLocalInput(f.starts_at), expires_at: fromLocalInput(f.expires_at),
      usage_limit: intOrNull(f.usage_limit), is_active: f.is_active,
    })
  }

  return (
    <Modal title={coupon ? `Edit ${coupon.code}` : 'Add coupon'} onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <div className="grid-2">
          <Field label="Code *" htmlFor="cp-code" hint="Letters, numbers, - or _" error={fieldError(save.error, 'code')}>
            <input id="cp-code" className="input" required minLength={3} maxLength={40} value={f.code}
              onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '') })} />
          </Field>
          <Field label="Discount type" htmlFor="cp-type">
            <select id="cp-type" className="select" value={f.discount_type} onChange={(e) => setF({ ...f, discount_type: e.target.value as Coupon['discount_type'] })}>
              <option value="percent">Percentage (%)</option>
              <option value="fixed">Fixed amount (₹)</option>
            </select>
          </Field>
        </div>
        <Field label="Description" htmlFor="cp-desc" hint="Shown to customers when the coupon is applied.">
          <input id="cp-desc" className="input" maxLength={200} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
        </Field>
        <div className="grid-2">
          <Field label={percent ? 'Discount (%) *' : 'Discount (₹) *'} htmlFor="cp-val">
            <input id="cp-val" className="input" inputMode="decimal" required value={f.value} onChange={(e) => setF({ ...f, value: e.target.value })} />
          </Field>
          <Field label="Minimum order (₹)" htmlFor="cp-min" hint="0 for no minimum.">
            <input id="cp-min" className="input" inputMode="decimal" value={f.min_order} onChange={(e) => setF({ ...f, min_order: e.target.value })} />
          </Field>
          {percent && (
            <Field label="Maximum discount (₹)" htmlFor="cp-max" hint="Optional cap, e.g. 10% up to ₹200.">
              <input id="cp-max" className="input" inputMode="decimal" value={f.max_discount} onChange={(e) => setF({ ...f, max_discount: e.target.value })} />
            </Field>
          )}
          <Field label="Usage limit" htmlFor="cp-limit" hint="Total uses allowed. Empty = unlimited.">
            <input id="cp-limit" className="input" inputMode="numeric" value={f.usage_limit} onChange={(e) => setF({ ...f, usage_limit: e.target.value })} />
          </Field>
          <Field label="Starts" htmlFor="cp-start" hint="Optional.">
            <input id="cp-start" className="input" type="datetime-local" value={f.starts_at} onChange={(e) => setF({ ...f, starts_at: e.target.value })} />
          </Field>
          <Field label="Expires" htmlFor="cp-end" hint="Optional.">
            <input id="cp-end" className="input" type="datetime-local" value={f.expires_at} onChange={(e) => setF({ ...f, expires_at: e.target.value })} />
          </Field>
        </div>
        <label className="checkbox"><input type="checkbox" checked={f.is_active} onChange={(e) => setF({ ...f, is_active: e.target.checked })} /> Active</label>
        {(err || save.error) && <Alert>{err || errorMessage(save.error)}</Alert>}
        <div className="form-actions">
          <button type="button" className="btn btn-outline" onClick={onClose}>Cancel</button>
          <SaveButton busy={save.isPending}>{coupon ? 'Save' : 'Create coupon'}</SaveButton>
        </div>
      </form>
    </Modal>
  )
}
