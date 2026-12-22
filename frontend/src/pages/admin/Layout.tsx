import { useState } from 'react'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { useDashboard } from './hooks'
import { useAuth } from '../../context/app'
import { ThemeToggle } from '../../context/theme'

const NAV: { to: string; label: string; end?: boolean; badge?: 'orders' }[] = [
  { to: '/admin', label: 'Dashboard', end: true },
  { to: '/admin/analytics', label: 'Analytics', end: true },
  { to: '/admin/analytics/products', label: 'Product analytics' },
  { to: '/admin/orders', label: 'Orders', badge: 'orders' },
  { to: '/admin/products', label: 'Products' },
  { to: '/admin/categories', label: 'Categories' },
  { to: '/admin/delivery', label: 'Delivery & PIN codes' },
  { to: '/admin/coupons', label: 'Coupons' },
  { to: '/admin/customers', label: 'Customers' },
  { to: '/admin/reviews', label: 'Reviews' },
  { to: '/admin/subscribers', label: 'Subscribers' },
  { to: '/admin/banners', label: 'Banners' },
  { to: '/admin/settings', label: 'Settings' },
]

export default function Layout() {
  const { user, logout } = useAuth()
  const [open, setOpen] = useState(false)
  const navigate = useNavigate()
  const dash = useDashboard()
  const pending = (dash.data?.counts.pending ?? 0) + (dash.data?.counts.cancellation_requests ?? 0)

  return (
    <div className="admin">
      {open && <div className="admin-scrim" onClick={() => setOpen(false)} />}
      <aside className={`admin-sidebar ${open ? 'open' : ''}`} aria-label="Admin navigation">
        <div className="admin-brand">
          <div className="display">SVR Collections</div>
          <small>Admin</small>
        </div>
        <nav className="admin-nav">
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} onClick={() => setOpen(false)}>
              <span>{n.label}</span>
              {n.badge === 'orders' && pending > 0 && <span className="count" title="Orders needing action">{pending}</span>}
            </NavLink>
          ))}
        </nav>
      </aside>
      <div className="admin-main">
        <header className="admin-topbar">
          <div className="row">
            <button className="btn btn-ghost admin-menu-btn" aria-label="Open menu" onClick={() => setOpen(true)}>☰</button>
            <span className="small muted">Signed in as <strong>{user?.full_name}</strong></span>
          </div>
          <div className="row">
            <ThemeToggle className="btn btn-ghost" />
            <a className="btn btn-ghost" href="/" target="_blank" rel="noreferrer">View store ↗</a>
            <button className="btn btn-outline btn-sm" onClick={async () => { await logout(); navigate('/admin') }}>Sign out</button>
          </div>
        </header>
        <main className="admin-content">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
