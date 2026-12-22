import type { ReactNode } from 'react'
import { Modal, Spinner } from '../../components/ui'

export function PageHead({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="admin-page-head">
      <h1>{title}</h1>
      {children && <div className="row wrap">{children}</div>}
    </div>
  )
}

export function ConfirmModal({
  title,
  message,
  confirmLabel = 'Confirm',
  danger = true,
  busy,
  onConfirm,
  onClose,
}: {
  title: string
  message: ReactNode
  confirmLabel?: string
  danger?: boolean
  busy?: boolean
  onConfirm: () => void
  onClose: () => void
}) {
  return (
    <Modal title={title} onClose={onClose}>
      <div className="stack">
        <div>{message}</div>
        <div className="form-actions">
          <button className="btn btn-outline" onClick={onClose} disabled={busy}>Cancel</button>
          <button className={danger ? 'btn btn-danger' : 'btn btn-primary'} onClick={onConfirm} disabled={busy}>
            {busy && <Spinner small />} {confirmLabel}
          </button>
        </div>
      </div>
    </Modal>
  )
}

export function Field({
  label,
  hint,
  error,
  children,
  htmlFor,
}: {
  label: string
  hint?: ReactNode
  error?: string
  children: ReactNode
  htmlFor?: string
}) {
  return (
    <div className="field">
      <label htmlFor={htmlFor}>{label}</label>
      {children}
      {hint && !error && <span className="field-hint">{hint}</span>}
      {error && <span className="field-error">{error}</span>}
    </div>
  )
}

export function SaveButton({ busy, children = 'Save' }: { busy?: boolean; children?: ReactNode }) {
  return (
    <button type="submit" className="btn btn-primary" disabled={busy}>
      {busy && <Spinner small />} {children}
    </button>
  )
}
