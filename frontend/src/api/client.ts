/**
 * Thin fetch wrapper.
 * - Sends cookies (httpOnly session + cart token) with every request.
 * - Echoes the CSRF cookie in the X-CSRF-Token header for state-changing requests.
 * - Turns FastAPI error payloads into readable messages.
 */

export class ApiError extends Error {
  status: number
  fieldErrors: Record<string, string>

  constructor(status: number, message: string, fieldErrors: Record<string, string> = {}) {
    super(message)
    this.status = status
    this.fieldErrors = fieldErrors
  }
}

function readCookie(name: string): string | null {
  const match = document.cookie.split('; ').find((c) => c.startsWith(name + '='))
  return match ? decodeURIComponent(match.slice(name.length + 1)) : null
}

let csrfPromise: Promise<void> | null = null
async function ensureCsrf(): Promise<string> {
  let token = readCookie('svr_csrf')
  if (!token) {
    csrfPromise ??= fetch('/api/auth/csrf', { credentials: 'same-origin' }).then(() => undefined)
    await csrfPromise
    csrfPromise = null
    token = readCookie('svr_csrf')
  }
  return token ?? ''
}

function parseError(status: number, body: unknown): ApiError {
  const detail = (body as { detail?: unknown })?.detail
  if (typeof detail === 'string') return new ApiError(status, detail)
  if (Array.isArray(detail)) {
    const fieldErrors: Record<string, string> = {}
    for (const e of detail as { loc?: (string | number)[]; msg?: string }[]) {
      const field = String(e.loc?.[e.loc.length - 1] ?? 'form')
      fieldErrors[field] = (e.msg ?? 'Invalid value').replace(/^Value error, /, '')
    }
    const first = Object.values(fieldErrors)[0]
    return new ApiError(status, first ?? 'Please check the highlighted fields.', fieldErrors)
  }
  if (status >= 500) return new ApiError(status, 'Something went wrong on our side. Please try again.')
  return new ApiError(status, 'Request failed. Please try again.')
}

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'

export async function api<T>(path: string, options: { method?: Method; body?: unknown; form?: FormData } = {}): Promise<T> {
  const method = options.method ?? 'GET'
  const headers: Record<string, string> = { Accept: 'application/json' }
  let body: BodyInit | undefined
  if (method !== 'GET') headers['X-CSRF-Token'] = await ensureCsrf()
  if (options.form) body = options.form
  else if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json'
    body = JSON.stringify(options.body)
  }
  let res: Response
  try {
    res = await fetch('/api' + path, { method, headers, body, credentials: 'same-origin' })
  } catch {
    throw new ApiError(0, 'Network error. Please check your internet connection.')
  }
  if (res.status === 204) return undefined as T
  const data = await res.json().catch(() => null)
  if (!res.ok) throw parseError(res.status, data)
  return data as T
}

export function qs(params: Record<string, string | number | boolean | null | undefined>): string {
  const sp = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '' && v !== false) sp.set(k, String(v))
  }
  const s = sp.toString()
  return s ? '?' + s : ''
}
