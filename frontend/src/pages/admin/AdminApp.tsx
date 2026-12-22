import { useState, type FormEvent } from 'react'
import { Route, Routes } from 'react-router-dom'
import '../../styles/admin.css'
import { api } from '../../api/client'
import { Alert, PageLoader, Spinner, errorMessage, useSeo } from '../../components/ui'
import { useAuth } from '../../context/app'
import Layout from './Layout'
import Dashboard from './Dashboard'
import Analytics from './Analytics'
import ProductAnalytics from './ProductAnalytics'
import Orders from './Orders'
import OrderDetail from './OrderDetail'
import Products from './Products'
import ProductEdit from './ProductEdit'
import Categories from './Categories'
import Delivery from './Delivery'
import Coupons from './Coupons'
import Customers from './Customers'
import Reviews from './Reviews'
import Subscribers from './Subscribers'
import Banners from './Banners'
import Settings from './Settings'

function AdminLogin({ onDone }: { onDone: () => Promise<void> }) {
  useSeo('Admin sign in')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await api('/auth/login', { method: 'POST', body: { email, password } })
      await onDone()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="admin-login">
      <form className="card stack" onSubmit={submit}>
        <div>
          <div className="display" style={{ fontSize: 'var(--fs-2xl)', color: 'var(--accent-ink)' }}>SVR Collections</div>
          <p className="muted small">Store administration — please sign in</p>
        </div>
        <Alert>{error}</Alert>
        <div className="field">
          <label htmlFor="a-email">Email</label>
          <input id="a-email" className="input" type="email" autoComplete="username" required value={email}
            onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="a-pass">Password</label>
          <input id="a-pass" className="input" type="password" autoComplete="current-password" required value={password}
            onChange={(e) => setPassword(e.target.value)} />
        </div>
        <button className="btn btn-primary btn-block" disabled={busy}>{busy && <Spinner small />} Sign in</button>
        <a href="/" className="small muted">← Back to the store</a>
      </form>
    </div>
  )
}

export default function AdminApp() {
  const { user, loading, refresh, logout } = useAuth()

  if (loading) return <PageLoader />
  if (!user) return <AdminLogin onDone={refresh} />
  if (user.role !== 'admin') {
    return (
      <div className="admin-login">
        <div className="card stack">
          <h1 className="display" style={{ fontSize: 'var(--fs-xl)' }}>Administrator access required</h1>
          <p className="muted">You are signed in as {user.email}, which is a customer account.</p>
          <div className="row">
            <button className="btn btn-dark" onClick={() => logout()}>Sign out</button>
            <a className="btn btn-outline" href="/">Go to store</a>
          </div>
        </div>
      </div>
    )
  }

  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="analytics" element={<Analytics />} />
        <Route path="analytics/products" element={<ProductAnalytics />} />
        <Route path="reviews" element={<Reviews />} />
        <Route path="subscribers" element={<Subscribers />} />
        <Route path="orders" element={<Orders />} />
        <Route path="orders/:id" element={<OrderDetail />} />
        <Route path="products" element={<Products />} />
        <Route path="products/new" element={<ProductEdit />} />
        <Route path="products/:id" element={<ProductEdit />} />
        <Route path="categories" element={<Categories />} />
        <Route path="delivery" element={<Delivery />} />
        <Route path="coupons" element={<Coupons />} />
        <Route path="customers" element={<Customers />} />
        <Route path="banners" element={<Banners />} />
        <Route path="settings" element={<Settings />} />
        <Route path="*" element={<div className="card">Page not found.</div>} />
      </Route>
    </Routes>
  )
}
