import { useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api } from '../../api/client'
import { Alert, errorMessage, useSeo } from '../../components/ui'

export function ForgotPasswordPage() {
  useSeo('Forgot password')
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState('')

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await api('/auth/forgot-password', { method: 'POST', body: { email } })
      setSent(true)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="container">
      <div className="auth-card stack">
        <h1>Forgot your password?</h1>
        {sent ? (
          <>
            <Alert kind="success">If an account exists for {email}, we've emailed a link to reset your password. It is valid for 1 hour.</Alert>
            <p className="small muted">Can't find it? Check your spam folder, or <Link className="link" to="/pages/contact">contact us</Link>.</p>
          </>
        ) : (
          <form className="stack" onSubmit={submit}>
            <p className="muted small">Enter your email and we'll send you a link to choose a new password.</p>
            {error && <Alert>{error}</Alert>}
            <div className="field">
              <label htmlFor="fp-email">Email</label>
              <input id="fp-email" className="input" type="email" autoComplete="email" required value={email}
                onChange={(e) => setEmail(e.target.value)} />
            </div>
            <button className="btn btn-primary btn-block" disabled={busy}>{busy ? 'Sending…' : 'Send reset link'}</button>
          </form>
        )}
        <p className="small muted" style={{ textAlign: 'center' }}><Link className="link" to="/login">Back to sign in</Link></p>
      </div>
    </div>
  )
}

export function ResetPasswordPage() {
  useSeo('Reset password')
  const [sp] = useSearchParams()
  const token = sp.get('token') ?? ''
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState('')

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (password !== confirm) return setError('The two passwords do not match.')
    setBusy(true)
    setError('')
    try {
      await api('/auth/reset-password', { method: 'POST', body: { token, new_password: password } })
      setDone(true)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="container">
      <div className="auth-card stack">
        <h1>Choose a new password</h1>
        {done ? (
          <>
            <Alert kind="success">Your password has been changed. You can sign in now.</Alert>
            <Link className="btn btn-primary btn-block" to="/login">Sign in</Link>
          </>
        ) : !token ? (
          <Alert>This reset link is incomplete. <Link className="link" to="/forgot-password">Request a new one.</Link></Alert>
        ) : (
          <form className="stack" onSubmit={submit}>
            {error && <Alert>{error} {error.includes('expired') && <Link className="link" to="/forgot-password">Request a new link.</Link>}</Alert>}
            <div className="field">
              <label htmlFor="rp-new">New password</label>
              <input id="rp-new" className="input" type="password" autoComplete="new-password" required minLength={12}
                value={password} onChange={(e) => setPassword(e.target.value)} />
              <span className="small muted">At least 12 characters.</span>
            </div>
            <div className="field">
              <label htmlFor="rp-confirm">Confirm password</label>
              <input id="rp-confirm" className="input" type="password" autoComplete="new-password" required
                value={confirm} onChange={(e) => setConfirm(e.target.value)} />
            </div>
            <button className="btn btn-primary btn-block" disabled={busy}>{busy ? 'Saving…' : 'Change password'}</button>
          </form>
        )}
      </div>
    </div>
  )
}
