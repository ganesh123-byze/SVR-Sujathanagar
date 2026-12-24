import { useEffect, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../../api/client'
import type { StoreSettings } from '../../api/types'
import { Alert, ErrorState, PageLoader, errorMessage, fieldError, useSeo } from '../../components/ui'
import { useToast } from '../../context/app'
import { paiseToInput, toPaise } from '../../lib/format'
import { Field, PageHead, SaveButton } from './components'

const TEXT_FIELDS: { key: keyof StoreSettings; label: string; hint?: string; max: number; type?: string }[] = [
  { key: 'store_name', label: 'Store name', max: 80 },
  { key: 'store_tagline', label: 'Tagline', max: 160 },
  { key: 'store_phone', label: 'Phone', max: 20, type: 'tel' },
  { key: 'store_whatsapp', label: 'WhatsApp number', max: 20, type: 'tel', hint: 'With country code, e.g. 919876543210' },
  { key: 'store_email', label: 'Contact email', max: 120, type: 'email' },
  { key: 'store_hours', label: 'Business hours', max: 120, hint: 'e.g. Mon–Sat, 10 am – 8 pm' },
  { key: 'instagram_url', label: 'Instagram link', max: 200, type: 'url' },
  { key: 'facebook_url', label: 'Facebook link', max: 200, type: 'url' },
  { key: 'youtube_url', label: 'YouTube link', max: 200, type: 'url' },
  { key: 'ga_measurement_id', label: 'Google Analytics ID', max: 22, hint: 'Looks like G-XXXXXXXXXX. Leave empty to turn off.' },
]

type Form = Record<string, string | boolean>

export default function Settings() {
  useSeo('Settings')
  const qc = useQueryClient()
  const toast = useToast()
  const settings = useQuery({ queryKey: ['admin', 'settings'], queryFn: () => api<StoreSettings>('/admin/settings') })
  const [f, setF] = useState<Form | null>(null)
  const [err, setErr] = useState('')

  useEffect(() => {
    if (!settings.data) return
    const s = settings.data
    const next: Form = {}
    for (const { key } of TEXT_FIELDS) next[key] = String(s[key] ?? '')
    next.store_address = s.store_address ?? ''
    next.announcement = s.announcement ?? ''
    next.guest_checkout = s.guest_checkout
    next.cod_enabled = s.cod_enabled
    next.cod_max_order = paiseToInput(s.cod_max_order)
    setF(next)
  }, [settings.data])

  const save = useMutation({
    mutationFn: (body: object) => api<StoreSettings>('/admin/settings', { method: 'PUT', body }),
    onSuccess: (s) => {
      qc.setQueryData(['admin', 'settings'], s)
      qc.invalidateQueries({ queryKey: ['settings'] })
      toast('Settings saved')
    },
  })

  if (settings.isLoading || (!f && !settings.error)) return <PageLoader />
  if (settings.error || !f) return <ErrorState error={settings.error} onRetry={() => settings.refetch()} />

  const text = (k: string) => String(f[k] ?? '')
  const submit = (e: FormEvent) => {
    e.preventDefault()
    setErr('')
    const codMax = toPaise(text('cod_max_order') || '0')
    if (codMax === null) return setErr('COD maximum order is not a valid amount.')
    const body: Record<string, unknown> = { cod_max_order: codMax, guest_checkout: f.guest_checkout, cod_enabled: f.cod_enabled }
    for (const { key } of TEXT_FIELDS) body[key] = text(key).trim()
    body.store_address = text('store_address').trim()
    body.announcement = text('announcement').trim()
    save.mutate(body)
  }

  return (
    <>
      <PageHead title="Settings" />
      <form onSubmit={submit}>
        <div className="card stack">
          <h2>Store information</h2>
          <p className="small muted">Shown in the website header, footer and contact page.</p>
          <div className="grid-2">
            {TEXT_FIELDS.map(({ key, label, hint, max, type }) => (
              <Field key={key} label={label} htmlFor={`s-${key}`} hint={hint} error={fieldError(save.error, key)}>
                <input id={`s-${key}`} className="input" type={type ?? 'text'} maxLength={max} value={text(key)}
                  onChange={(e) => setF({ ...f, [key]: e.target.value })} />
              </Field>
            ))}
          </div>
          <Field label="Store address" htmlFor="s-addr">
            <textarea id="s-addr" className="textarea" rows={2} maxLength={300} value={text('store_address')}
              onChange={(e) => setF({ ...f, store_address: e.target.value })} />
          </Field>
          <Field label="Announcement bar" htmlFor="s-ann" hint="Short message shown at the very top of every page. Leave empty to hide.">
            <input id="s-ann" className="input" maxLength={160} value={text('announcement')} onChange={(e) => setF({ ...f, announcement: e.target.value })} />
          </Field>
        </div>

        <div className="card stack">
          <h2>Checkout</h2>
          <label className="checkbox">
            <input type="checkbox" checked={!!f.guest_checkout} onChange={(e) => setF({ ...f, guest_checkout: e.target.checked })} />
            Allow guest checkout (customers can order without creating an account)
          </label>
          <label className="checkbox">
            <input type="checkbox" checked={!!f.cod_enabled} onChange={(e) => setF({ ...f, cod_enabled: e.target.checked })} />
            Enable Cash on Delivery
          </label>
          {f.cod_enabled && (
            <>
              <Alert kind="warning">COD has not yet been approved by the business. Only enable it after confirming the COD rules. COD is offered only for PIN codes marked "COD allowed".</Alert>
              <Field label="Maximum order value for COD (₹)" htmlFor="s-codmax">
                <input id="s-codmax" className="input" inputMode="decimal" style={{ maxWidth: 220 }} value={text('cod_max_order')}
                  onChange={(e) => setF({ ...f, cod_max_order: e.target.value })} />
              </Field>
            </>
          )}
          <p className="small muted">Delivery charges and the free-delivery amount are set under Delivery &amp; PIN codes.</p>
        </div>

        <div className="sticky-actions">
          <div className="stack">
            {(err || save.error) && <Alert>{err || errorMessage(save.error)}</Alert>}
            <div className="row" style={{ justifyContent: 'flex-end' }}><SaveButton busy={save.isPending}>Save settings</SaveButton></div>
          </div>
        </div>
      </form>
    </>
  )
}
