import { useState } from 'react'

/** Small hook for "confirm then run" flows. */
export function useConfirm<T>() {
  const [target, setTarget] = useState<T | null>(null)
  return { target, ask: (t: T) => setTarget(t), close: () => setTarget(null) }
}

/** Convert ISO datetime to a value for <input type="datetime-local"> (local time). */
export function toLocalInput(iso: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function fromLocalInput(v: string): string | null {
  return v ? new Date(v).toISOString() : null
}

export function intOrNull(v: string): number | null {
  if (v.trim() === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? Math.trunc(n) : null
}
