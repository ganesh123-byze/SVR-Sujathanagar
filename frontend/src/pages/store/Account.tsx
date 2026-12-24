import { useState, type FormEvent } from 'react'
import { Link, NavLink, Navigate, Route, Routes, useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { api } from '../../api/client'
import type { OrderSummary, User } from '../../api/types'
import { Alert, EmptyState, ErrorState, PageLoader, StatusBadge, errorMessage, fieldError, useSeo } from '../../components/ui'
import { useAuth, useToast } from '../../context/app'
import { AddressBook } from '../../components/addresses'
import PhoneInput from '../../components/PhoneInput'
import { date, rupees } from '../../lib/format'
import { phoneError, sanitizePhoneInput } from '../../lib/phone'

function safeNext(next: string | null): string {
  // Only allow same-site relative paths (prevents open-redirects).
  return next && next.startsWith('/') && !next.startsWith('//') ? next : '/account'
}

export function LoginPage() {
  useSeo('Sign in')
  const { user, refresh } = useAuth()
  const [sp] = useSearchParams()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const next = safeNext(sp.get('next'))
  if (user) return <Navigate to={next} replace />

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      await api<User>('/auth/login', { method: 'POST', body: { email, password } })
      await refresh()
      navigate(next, { replace: true })
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="container">
      <form className="auth-card stack" onSubmit={submit}>
        <h1>Welcome back</h1>
        {error && <Alert>{error}</Alert>}
        <div className="field">
          <label htmlFor="email">Email</label>
          <input id="email" className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="password">Password</label>
          <input id="password" className="input" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        <p className="small" style={{ textAlign: 'right', margin: 0 }}><Link className="link" to="/forgot-password">Forgot password?</Link></p>
        <button className="btn btn-primary btn-block" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        <p className="small muted" style={{ textAlign: 'center' }}>
          New here? <Link className="link" to={`/register${sp.get('next') ? `?next=${encodeURIComponent(next)}` : ''}`}>Create an account</Link>
        </p>
      </form>
    </div>
  )
}

export function RegisterPage() {
  useSeo('Create account')
  const { user, refresh } = useAuth()
  const [sp] = useSearchParams()
  const navigate = useNavigate()
  const [f, setF] = useState({ full_name: '', email: '', phone: '', password: '' })
  const [phoneTouched, setPhoneTouched] = useState(false)
  const [err, setErr] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)
  const next = safeNext(sp.get('next'))
  if (user) return <Navigate to={next} replace />

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setErr(null)
    if (phoneError(f.phone)) { setPhoneTouched(true); document.getElementById('r-phone')?.focus(); return }
    setBusy(true)
    try {
      await api<User>('/auth/register', { method: 'POST', body: f })
      await refresh()
      navigate(next, { replace: true })
    } catch (e2) {
      setErr(e2)
    } finally {
      setBusy(false)
    }
  }
  const field = (k: keyof typeof f, label: string, props: React.InputHTMLAttributes<HTMLInputElement>) => (
    <div className="field">
      <label htmlFor={`r-${k}`}>{label}</label>
      <input id={`r-${k}`} className="input" required value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })}
        aria-invalid={!!fieldError(err, k)} {...props} />
      {fieldError(err, k) && <span className="field-error">{fieldError(err, k)}</span>}
    </div>
  )
  return (
    <div className="container">
      <form className="auth-card stack" onSubmit={submit}>
        <h1>Create account</h1>
        {!!err && !Object.keys((err as { fieldErrors?: object }).fieldErrors ?? {}).length && <Alert>{errorMessage(err)}</Alert>}
        {field('full_name', 'Full name', { autoComplete: 'name' })}
        {field('email', 'Email', { type: 'email', autoComplete: 'email' })}
        <PhoneInput id="r-phone" value={f.phone} showError={phoneTouched} error={fieldError(err, 'phone') || undefined}
          onChange={(v) => setF({ ...f, phone: v })} />
        {field('password', 'Password', { type: 'password', autoComplete: 'new-password', minLength: 8 })}
        <span className="field-hint">At least 8 characters.</span>
        <button className="btn btn-primary btn-block" disabled={busy}>{busy ? 'Creating account…' : 'Create account'}</button>
        <p className="small muted" style={{ textAlign: 'center' }}>Already registered? <Link className="link" to="/login">Sign in</Link></p>
      </form>
    </div>
  )
}

function MyOrders() {
  const { data, isLoading, isError, error, refetch } = useQuery({ queryKey: ['my-orders'], queryFn: () => api<OrderSummary[]>('/orders') })
  if (isLoading) return <PageLoader />
  if (isError) return <ErrorState error={error} onRetry={() => refetch()} />
  if (!data?.length) return <EmptyState title="No orders yet" action={<Link className="btn btn-primary" to="/shop">Start shopping</Link>} />
  return (
    <div className="stack" style={{ gap: 'var(--s-3)' }}>
      {data.map((o) => (
        <Link key={o.order_number} to={`/order/${o.order_number}`} className="order-row">
          <span><strong>{o.order_number}</strong><br /><span className="small muted">{date(o.created_at)} · {o.item_count} item{o.item_count === 1 ? '' : 's'}</span></span>
          <span style={{ textAlign: 'right' }}><strong>{rupees(o.total)}</strong><br /><StatusBadge status={o.status} /></span>
        </Link>
      ))}
    </div>
  )
}

function Profile({ user }: { user: User }) {
  const toast = useToast()
  const { refresh } = useAuth()
  const [p, setP] = useState({ full_name: user.full_name, phone: sanitizePhoneInput(user.phone ?? '') })
  const [pTouched, setPTouched] = useState(false)
  const [pw, setPw] = useState({ current_password: '', new_password: '' })
  const [err, setErr] = useState<unknown>(null)
  const [pwErr, setPwErr] = useState('')

  const save = async (e: FormEvent) => {
    e.preventDefault()
    setErr(null)
    if (phoneError(p.phone)) { setPTouched(true); document.getElementById('pf-phone')?.focus(); return }
    try {
      await api('/auth/me', { method: 'PUT', body: p })
      await refresh()
      toast('Profile updated')
    } catch (e2) {
      setErr(e2)
    }
  }
  const changePw = async (e: FormEvent) => {
    e.preventDefault()
    setPwErr('')
    try {
      await api('/auth/change-password', { method: 'POST', body: pw })
      setPw({ current_password: '', new_password: '' })
      toast('Password changed')
    } catch (e2) {
      setPwErr(errorMessage(e2))
    }
  }
  return (
    <div className="stack" style={{ gap: 'var(--s-6)' }}>
      <form className="card stack" onSubmit={save}>
        <h2>Profile</h2>
        <p className="small muted">{user.email}</p>
        <div className="field"><label htmlFor="pf-name">Full name</label>
          <input id="pf-name" className="input" value={p.full_name} onChange={(e) => setP({ ...p, full_name: e.target.value })} /></div>
        <PhoneInput id="pf-phone" label="Mobile" value={p.phone} showError={pTouched} error={fieldError(err, 'phone') || undefined}
          onChange={(v) => setP({ ...p, phone: v })} />
        <button className="btn btn-dark" style={{ alignSelf: 'flex-start' }}>Save</button>
      </form>
      <form className="card stack" onSubmit={changePw}>
        <h2>Change password</h2>
        {pwErr && <Alert>{pwErr}</Alert>}
        <div className="field"><label htmlFor="pw-cur">Current password</label>
          <input id="pw-cur" type="password" className="input" autoComplete="current-password" value={pw.current_password} onChange={(e) => setPw({ ...pw, current_password: e.target.value })} /></div>
        <div className="field"><label htmlFor="pw-new">New password</label>
          <input id="pw-new" type="password" className="input" autoComplete="new-password" minLength={8} value={pw.new_password} onChange={(e) => setPw({ ...pw, new_password: e.target.value })} /></div>
        <button className="btn btn-outline" style={{ alignSelf: 'flex-start' }}>Update password</button>
      </form>
    </div>
  )
}

export function AccountPage() {
  useSeo('My account')
  const { user, loading, logout } = useAuth()
  const navigate = useNavigate()
  if (loading) return <PageLoader />
  if (!user) return <Navigate to="/login?next=/account" replace />
  return (
    <div className="container">
      <div className="page-head"><h1>Hello, {user.full_name.split(' ')[0]}</h1></div>
      <div className="account-layout">
        <nav className="account-nav" aria-label="Account">
          <NavLink to="/account" end>My orders</NavLink>
          <NavLink to="/account/addresses">Addresses</NavLink>
          <NavLink to="/account/profile">Profile</NavLink>
          {user.role === 'admin' && <Link to="/admin">Admin dashboard</Link>}
          <button onClick={async () => { await logout(); navigate('/') }}>Sign out</button>
        </nav>
        <Routes>
          <Route index element={<MyOrders />} />
          <Route path="addresses" element={<AddressBook />} />
          <Route path="profile" element={<Profile user={user} />} />
        </Routes>
      </div>
    </div>
  )
}
