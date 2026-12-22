import { useEffect, useState, type FormEvent } from 'react'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, qs } from '../../api/client'
import type { Paginated, Pincode, StoreSettings } from '../../api/types'
import { Alert, EmptyState, ErrorState, Modal, Pagination, PageLoader, Spinner, errorMessage, fieldError, useSeo } from '../../components/ui'
import { useToast } from '../../context/app'
import { paiseToInput, rupees, toPaise } from '../../lib/format'
import { ConfirmModal, Field, PageHead, SaveButton } from './components'
import { intOrNull } from './helpers'

export default function Delivery() {
  useSeo('Delivery & PIN codes')
  return (
    <>
      <PageHead title="Delivery & PIN codes" />
      <DeliverySettings />
      <PincodeManager />
    </>
  )
}

function DeliverySettings() {
  const qc = useQueryClient()
  const toast = useToast()
  const settings = useQuery({ queryKey: ['admin', 'settings'], queryFn: () => api<StoreSettings>('/admin/settings') })
  const [f, setF] = useState({ fee: '', threshold: '', min: '', max: '' })
  useEffect(() => {
    if (settings.data) {
      setF({
        fee: paiseToInput(settings.data.delivery_fee), threshold: paiseToInput(settings.data.free_delivery_threshold),
        min: String(settings.data.default_min_days), max: String(settings.data.default_max_days),
      })
    }
  }, [settings.data])
  const [err, setErr] = useState('')
  const save = useMutation({
    mutationFn: (body: object) => api<StoreSettings>('/admin/settings', { method: 'PUT', body }),
    onSuccess: (s) => {
      qc.setQueryData(['admin', 'settings'], s)
      qc.invalidateQueries({ queryKey: ['settings'] })
      qc.invalidateQueries({ queryKey: ['cart'] })
      toast('Delivery settings saved')
    },
  })

  if (settings.isLoading) return <div className="card"><Spinner /></div>
  if (settings.error) return <ErrorState error={settings.error} onRetry={() => settings.refetch()} />

  const fee = toPaise(f.fee)
  const threshold = toPaise(f.threshold)
  const example = fee !== null && threshold !== null && threshold > 0
    ? `Order of ${rupees(Math.max(threshold - 100, 0))} → ${fee ? rupees(fee) + ' delivery' : 'free delivery'}; order of ${rupees(threshold)} or more → Free delivery.`
    : ''

  const submit = (e: FormEvent) => {
    e.preventDefault()
    setErr('')
    const min = intOrNull(f.min)
    const max = intOrNull(f.max)
    if (fee === null) return setErr('Enter a valid delivery fee (0 for always free).')
    if (threshold === null) return setErr('Enter a valid free-delivery threshold.')
    if (min === null || max === null || min < 0 || max < 0) return setErr('Enter delivery days as whole numbers.')
    if (min > max) return setErr('Minimum days cannot be more than maximum days.')
    save.mutate({ delivery_fee: fee, free_delivery_threshold: threshold, default_min_days: min, default_max_days: max })
  }

  return (
    <form className="card stack" onSubmit={submit}>
      <h2>Delivery charges</h2>
      <Alert kind="warning">The delivery fee (₹50) is a provisional value — confirm the final amount with the business before launch.</Alert>
      <div className="grid-2">
        <Field label="Delivery fee (₹)" htmlFor="d-fee" hint="Charged when the order is below the free-delivery amount.">
          <input id="d-fee" className="input" inputMode="decimal" value={f.fee} onChange={(e) => setF({ ...f, fee: e.target.value })} />
        </Field>
        <Field label="Free delivery from (₹)" htmlFor="d-th" hint="Order value after coupon discounts, excluding the delivery fee.">
          <input id="d-th" className="input" inputMode="decimal" value={f.threshold} onChange={(e) => setF({ ...f, threshold: e.target.value })} />
        </Field>
        <Field label="Default delivery time — minimum days" htmlFor="d-min" hint="Used when a PIN code has no days set.">
          <input id="d-min" className="input" inputMode="numeric" value={f.min} onChange={(e) => setF({ ...f, min: e.target.value })} />
        </Field>
        <Field label="Default delivery time — maximum days" htmlFor="d-max">
          <input id="d-max" className="input" inputMode="numeric" value={f.max} onChange={(e) => setF({ ...f, max: e.target.value })} />
        </Field>
      </div>
      {example && <p className="small"><strong>Example:</strong> {example}</p>}
      {(err || save.error) && <Alert>{err || errorMessage(save.error)}</Alert>}
      <div><SaveButton busy={save.isPending}>Save delivery settings</SaveButton></div>
    </form>
  )
}

const TEMPLATE = 'pincode,area,is_active,min_days,max_days,cod_allowed\n500072,Kukatpally,yes,2,4,no\n500081,Madhapur,yes,1,3,yes\n'

function downloadTemplate() {
  const url = URL.createObjectURL(new Blob([TEMPLATE], { type: 'text/csv' }))
  const a = document.createElement('a')
  a.href = url
  a.download = 'pincodes-template.csv'
  a.click()
  URL.revokeObjectURL(url)
}

type ImportReport = { created: number; updated: number; error_count: number; errors: { row: number; pincode?: string; error: string }[] }

function PincodeManager() {
  const qc = useQueryClient()
  const toast = useToast()
  const [q, setQ] = useState('')
  const [search, setSearch] = useState('')
  useEffect(() => {
    const t = setTimeout(() => { if (search.trim() !== q) { setQ(search.trim()); setPage(1) } }, 350)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search])
  const [status, setStatus] = useState('')
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [editing, setEditing] = useState<Pincode | 'new' | null>(null)
  const [deleting, setDeleting] = useState<string[] | null>(null)
  const [report, setReport] = useState<ImportReport | null>(null)

  const list = useQuery({
    queryKey: ['admin', 'pincodes', q, status, page],
    queryFn: () => api<Paginated<Pincode>>('/admin/pincodes' + qs({ q, status, page, page_size: 50 })),
    placeholderData: keepPreviousData,
  })
  const refresh = () => { qc.invalidateQueries({ queryKey: ['admin', 'pincodes'] }); setSelected(new Set()) }

  const bulk = useMutation({
    mutationFn: (v: { pincodes: string[]; action: 'enable' | 'disable' | 'delete' }) =>
      api<{ affected: number }>('/admin/pincodes/bulk', { method: 'POST', body: v }),
    onSuccess: (r, v) => { refresh(); setDeleting(null); toast(`${r.affected} PIN code(s) ${v.action === 'delete' ? 'deleted' : v.action + 'd'}`) },
    onError: (e) => toast(errorMessage(e), 'error'),
  })
  const toggle = useMutation({
    mutationFn: (p: Pincode) => api(`/admin/pincodes/${p.pincode}`, { method: 'PUT', body: { ...p, is_active: !p.is_active } }),
    onSuccess: refresh,
    onError: (e) => toast(errorMessage(e), 'error'),
  })
  const importCsv = useMutation({
    mutationFn: (file: File) => {
      const form = new FormData()
      form.append('file', file)
      return api<ImportReport>('/admin/pincodes/import', { method: 'POST', form })
    },
    onSuccess: (r) => { setReport(r); refresh() },
    onError: (e) => toast(errorMessage(e), 'error'),
  })

  const rows = list.data?.items ?? []
  const allOnPage = rows.length > 0 && rows.every((r) => selected.has(r.pincode))
  const toggleSel = (pin: string) => setSelected((s) => {
    const n = new Set(s)
    if (n.has(pin)) n.delete(pin)
    else n.add(pin)
    return n
  })

  return (
    <div className="card stack">
      <div className="row-between wrap">
        <h2 style={{ margin: 0 }}>Serviceable PIN codes {list.data && <span className="muted small">({list.data.total})</span>}</h2>
        <div className="row wrap">
          <button className="btn btn-primary btn-sm" onClick={() => setEditing('new')}>+ Add PIN code</button>
          <label className="btn btn-outline btn-sm" style={{ cursor: 'pointer' }}>
            {importCsv.isPending ? <><Spinner /> Importing…</> : 'Import CSV'}
            <input type="file" accept=".csv,text/csv" hidden disabled={importCsv.isPending}
              onChange={(e) => { const f = e.target.files?.[0]; if (f) importCsv.mutate(f); e.target.value = '' }} />
          </label>
          <a className="btn btn-ghost btn-sm" href="/api/admin/pincodes/export.csv">Export CSV</a>
          <button className="btn btn-ghost btn-sm" onClick={downloadTemplate}>Download template</button>
        </div>
      </div>
      <p className="small muted">Customers can only order to PIN codes listed here and marked active. Any PIN code not in this list is treated as not serviceable.</p>

      <div className="filter-bar" style={{ marginBottom: 0 }}>
        <form className="filter-search" role="search" onSubmit={(e) => { e.preventDefault(); setQ(search.trim()); setPage(1) }}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          <input type="search" placeholder="Search PIN code or area…" value={search} onChange={(e) => setSearch(e.target.value)}
            aria-label="Search PIN codes" />
        </form>
        <div className="filter-chips" role="group" aria-label="Filter by status" style={{ margin: 0 }}>
          {([['', 'All'], ['active', 'Active'], ['inactive', 'Disabled']] as const).map(([v, l]) => (
            <button key={v} type="button" className="chip" aria-pressed={status === v} onClick={() => { setStatus(v); setPage(1) }}>{l}</button>
          ))}
        </div>
      </div>

      {selected.size > 0 && (
        <div className="row wrap alert alert-info">
          <strong>{selected.size} selected</strong>
          <button className="btn btn-outline btn-sm" disabled={bulk.isPending} onClick={() => bulk.mutate({ pincodes: [...selected], action: 'enable' })}>Enable</button>
          <button className="btn btn-outline btn-sm" disabled={bulk.isPending} onClick={() => bulk.mutate({ pincodes: [...selected], action: 'disable' })}>Disable</button>
          <button className="btn btn-danger btn-sm" disabled={bulk.isPending} onClick={() => setDeleting([...selected])}>Delete</button>
          <button className="btn btn-ghost btn-sm" onClick={() => setSelected(new Set())}>Clear selection</button>
        </div>
      )}

      {list.isLoading ? <PageLoader /> : list.error ? <ErrorState error={list.error} onRetry={() => list.refetch()} /> :
        rows.length === 0 ? (
          <EmptyState title={q || status ? 'No matching PIN codes' : 'No PIN codes yet'}>
            {q || status ? 'Try a different search.' : 'Add PIN codes one by one or import a CSV file.'}
          </EmptyState>
        ) : (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th><input type="checkbox" aria-label="Select all on this page" checked={allOnPage}
                      onChange={() => setSelected((s) => {
                        const n = new Set(s)
                        rows.forEach((r) => (allOnPage ? n.delete(r.pincode) : n.add(r.pincode)))
                        return n
                      })} /></th>
                    <th>PIN code</th><th>Area</th><th>Delivery time</th><th>COD</th><th>Status</th><th></th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((p) => (
                    <tr key={p.pincode}>
                      <td><input type="checkbox" aria-label={`Select ${p.pincode}`} checked={selected.has(p.pincode)} onChange={() => toggleSel(p.pincode)} /></td>
                      <td><strong>{p.pincode}</strong></td>
                      <td>{p.area || <span className="muted">—</span>}</td>
                      <td className="small">
                        {p.min_days !== null || p.max_days !== null
                          ? `${p.min_days ?? '?'}–${p.max_days ?? '?'} days` : <span className="muted">Default</span>}
                      </td>
                      <td>{p.cod_allowed ? 'Yes' : 'No'}</td>
                      <td>
                        <button className={`badge ${p.is_active ? 'badge-success' : ''}`} style={{ border: 0, cursor: 'pointer' }}
                          title="Click to toggle" onClick={() => toggle.mutate(p)}>{p.is_active ? 'Active' : 'Disabled'}</button>
                      </td>
                      <td>
                        <div className="row" style={{ gap: 4, justifyContent: 'flex-end' }}>
                          <button className="btn btn-outline btn-sm" onClick={() => setEditing(p)}>Edit</button>
                          <button className="btn btn-ghost btn-sm" onClick={() => setDeleting([p.pincode])}>Delete</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={page} pages={list.data?.pages ?? 0} onPage={setPage} />
          </>
        )}

      {editing && <PincodeModal pincode={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)}
        onSaved={() => { setEditing(null); refresh() }} />}
      {deleting && (
        <ConfirmModal title="Delete PIN code(s)?"
          message={<>Delete {deleting.length === 1 ? <strong>{deleting[0]}</strong> : `${deleting.length} PIN codes`}? Customers there will no longer be able to order. To pause delivery temporarily, disable instead.</>}
          confirmLabel="Delete" busy={bulk.isPending} onClose={() => setDeleting(null)}
          onConfirm={() => bulk.mutate({ pincodes: deleting, action: 'delete' })} />
      )}
      {report && (
        <Modal title="CSV import result" onClose={() => setReport(null)}>
          <div className="stack">
            <Alert kind={report.error_count ? 'warning' : 'success'}>
              {report.created} added, {report.updated} updated{report.error_count ? `, ${report.error_count} row(s) skipped` : ''}.
            </Alert>
            {report.errors.length > 0 && (
              <div className="table-wrap" style={{ maxHeight: 300, overflow: 'auto' }}>
                <table className="table">
                  <thead><tr><th>Row</th><th>PIN</th><th>Problem</th></tr></thead>
                  <tbody>{report.errors.map((e, i) => <tr key={i}><td>{e.row}</td><td>{e.pincode ?? ''}</td><td>{e.error}</td></tr>)}</tbody>
                </table>
              </div>
            )}
            <div className="form-actions"><button className="btn btn-primary" onClick={() => setReport(null)}>Done</button></div>
          </div>
        </Modal>
      )}
    </div>
  )
}

function PincodeModal({ pincode, onClose, onSaved }: { pincode?: Pincode; onClose: () => void; onSaved: () => void }) {
  const toast = useToast()
  const [f, setF] = useState({
    pincode: pincode?.pincode ?? '', area: pincode?.area ?? '', is_active: pincode?.is_active ?? true,
    min_days: pincode?.min_days?.toString() ?? '', max_days: pincode?.max_days?.toString() ?? '',
    cod_allowed: pincode?.cod_allowed ?? false,
  })
  const save = useMutation({
    mutationFn: () => {
      const body = { ...f, pincode: f.pincode.trim(), min_days: intOrNull(f.min_days), max_days: intOrNull(f.max_days) }
      return pincode
        ? api(`/admin/pincodes/${pincode.pincode}`, { method: 'PUT', body })
        : api('/admin/pincodes', { method: 'POST', body })
    },
    onSuccess: () => { toast(pincode ? 'PIN code updated' : 'PIN code added'); onSaved() },
  })
  return (
    <Modal title={pincode ? `Edit PIN code ${pincode.pincode}` : 'Add PIN code'} onClose={onClose}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); save.mutate() }}>
        <div className="grid-2">
          <Field label="PIN code *" htmlFor="pin" error={fieldError(save.error, 'pincode')} hint="6 digits">
            <input id="pin" className="input" inputMode="numeric" maxLength={6} pattern="[1-9][0-9]{5}" required disabled={!!pincode}
              value={f.pincode} onChange={(e) => setF({ ...f, pincode: e.target.value.replace(/\D/g, '') })} />
          </Field>
          <Field label="Area / locality" htmlFor="pin-area">
            <input id="pin-area" className="input" maxLength={120} value={f.area} onChange={(e) => setF({ ...f, area: e.target.value })} />
          </Field>
          <Field label="Delivery in — min days" htmlFor="pin-min" hint="Leave empty to use the store default.">
            <input id="pin-min" className="input" inputMode="numeric" value={f.min_days} onChange={(e) => setF({ ...f, min_days: e.target.value })} />
          </Field>
          <Field label="Delivery in — max days" htmlFor="pin-max" error={fieldError(save.error, 'max_days')}>
            <input id="pin-max" className="input" inputMode="numeric" value={f.max_days} onChange={(e) => setF({ ...f, max_days: e.target.value })} />
          </Field>
        </div>
        <label className="checkbox"><input type="checkbox" checked={f.is_active} onChange={(e) => setF({ ...f, is_active: e.target.checked })} /> Active (we deliver here)</label>
        <label className="checkbox"><input type="checkbox" checked={f.cod_allowed} onChange={(e) => setF({ ...f, cod_allowed: e.target.checked })} /> Cash on Delivery allowed (only if COD is enabled in Settings)</label>
        {save.error && <Alert>{errorMessage(save.error)}</Alert>}
        <div className="form-actions">
          <button type="button" className="btn btn-outline" onClick={onClose}>Cancel</button>
          <SaveButton busy={save.isPending}>{pincode ? 'Save' : 'Add'}</SaveButton>
        </div>
      </form>
    </Modal>
  )
}
