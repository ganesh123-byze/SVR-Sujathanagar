import { useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../api/client'
import type { Address } from '../api/types'
import { useToast } from '../context/app'
import { INDIAN_STATES } from '../lib/format'
import { phoneError, sanitizePhoneInput } from '../lib/phone'
import PhoneInput from './PhoneInput'
import { Alert, EmptyState, ErrorState, PageLoader, errorMessage, fieldError } from './ui'

export const useAddresses = (enabled = true) =>
  useQuery({ queryKey: ['addresses'], queryFn: () => api<Address[]>('/addresses'), enabled })

const BLANK: Omit<Address, 'id'> = {
  customer_name: '', phone: '', address_line1: '', address_line2: '', landmark: '', city: '', state: '', pincode: '', is_default: false,
}

function AddressForm({ initial, onDone, onCancel }: { initial?: Address; onDone: (list: Address[]) => void; onCancel: () => void }) {
  const [f, setF] = useState<Omit<Address, 'id'>>(initial ? { ...initial, phone: sanitizePhoneInput(initial.phone) } : BLANK)
  const [touched, setTouched] = useState(false)
  const [err, setErr] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setErr(null)
    if (phoneError(f.phone)) { setTouched(true); document.getElementById('a-phone')?.focus(); return }
    setBusy(true)
    try {
      const { id: _id, ...body } = f as Address
      onDone(await api<Address[]>(initial ? `/addresses/${initial.id}` : '/addresses', { method: initial ? 'PUT' : 'POST', body }))
    } catch (e2) {
      setErr(e2)
    } finally {
      setBusy(false)
    }
  }
  const input = (k: 'customer_name' | 'address_line1' | 'address_line2' | 'landmark' | 'city' | 'pincode', label: string,
    props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div className="field">
      <label htmlFor={`a-${k}`}>{label}</label>
      <input id={`a-${k}`} className="input" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })}
        aria-invalid={!!fieldError(err, k)} {...props} />
      {fieldError(err, k) && <span className="field-error">{fieldError(err, k)}</span>}
    </div>
  )
  return (
    <form className="card stack" onSubmit={submit}>
      <h2>{initial ? 'Edit address' : 'New address'}</h2>
      {!!err && <Alert>{errorMessage(err)}</Alert>}
      <div className="grid-2">
        {input('customer_name', 'Full name', { required: true, autoComplete: 'name' })}
        <PhoneInput id="a-phone" value={f.phone} showError={touched} error={fieldError(err, 'phone') || undefined}
          onChange={(v) => setF({ ...f, phone: v })} />
      </div>
      {input('address_line1', 'House / flat no., building, street', { required: true })}
      {input('address_line2', 'Area, colony (optional)')}
      {input('landmark', 'Landmark (optional)')}
      <div className="grid-2">
        {input('city', 'City / town', { required: true })}
        {input('pincode', 'PIN code', { required: true, inputMode: 'numeric', maxLength: 6, pattern: '[1-9][0-9]{5}' })}
      </div>
      <div className="field">
        <label htmlFor="a-state">State</label>
        <select id="a-state" className="select" required value={f.state} onChange={(e) => setF({ ...f, state: e.target.value })}>
          <option value="">Select state</option>
          {INDIAN_STATES.map((s) => <option key={s}>{s}</option>)}
        </select>
      </div>
      <label className="checkbox">
        <input type="checkbox" checked={f.is_default} onChange={(e) => setF({ ...f, is_default: e.target.checked })} />
        Use as my default address
      </label>
      <div className="row">
        <button className="btn btn-dark" disabled={busy}>{busy ? 'Saving…' : 'Save address'}</button>
        <button type="button" className="btn btn-ghost" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  )
}

/** Account → Addresses. */
export function AddressBook() {
  const qc = useQueryClient()
  const toast = useToast()
  const { data, isLoading, isError, error, refetch } = useAddresses()
  const [editing, setEditing] = useState<Address | 'new' | null>(null)
  if (isLoading) return <PageLoader />
  if (isError || !data) return <ErrorState error={error} onRetry={() => refetch()} />

  const done = (list: Address[], message: string) => {
    qc.setQueryData(['addresses'], list)
    setEditing(null)
    toast(message)
  }
  if (editing) {
    return <AddressForm initial={editing === 'new' ? undefined : editing} onCancel={() => setEditing(null)}
      onDone={(list) => done(list, 'Address saved')} />
  }
  const remove = async (a: Address) => {
    if (!window.confirm(`Delete the address for ${a.customer_name}?`)) return
    try {
      done(await api<Address[]>(`/addresses/${a.id}`, { method: 'DELETE' }), 'Address deleted')
    } catch (e) {
      toast(errorMessage(e), 'error')
    }
  }
  return (
    <div className="stack" style={{ gap: 'var(--s-4)' }}>
      {data.length === 0 && <EmptyState title="No saved addresses">Save one to check out faster next time.</EmptyState>}
      {data.map((a) => (
        <div key={a.id} className="card">
          <div className="row-between">
            <strong>{a.customer_name}</strong>
            {a.is_default && <span className="badge">Default</span>}
          </div>
          <p className="small">{a.address_line1}{a.address_line2 && `, ${a.address_line2}`}<br />{a.city}, {a.state} – {a.pincode}<br />📞 {a.phone}</p>
          <div className="row">
            <button className="link small" onClick={() => setEditing(a)}>Edit</button>
            <button className="link small" onClick={() => remove(a)}>Delete</button>
          </div>
        </div>
      ))}
      <button className="btn btn-primary" style={{ alignSelf: 'flex-start' }} onClick={() => setEditing('new')}>Add address</button>
    </div>
  )
}
