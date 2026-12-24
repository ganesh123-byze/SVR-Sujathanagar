import { useEffect, useState, type FormEvent } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { api } from '../api/client'
import type { Category } from '../api/types'
import { useAuth, useCart, useStoreSettings } from '../context/app'
import { ThemeToggle } from '../context/theme'
import { useWishlist } from '../lib/localList'
import { NewsletterForm, WhatsAppButton } from './engage'
import Logo from './Logo'
import '../styles/store.css'
import '../styles/ux.css'

function Icon({ name }: { name: 'search' | 'bag' | 'user' | 'menu' | 'close' | 'heart' }) {
  const paths: Record<string, string> = {
    search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14Zm9 16-4.3-4.3',
    bag: 'M6 8h12l-1 12H7L6 8Zm3 0V6a3 3 0 0 1 6 0v2',
    user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8a7 7 0 0 1 14 0',
    menu: 'M4 7h16M4 12h16M4 17h16',
    close: 'M6 6l12 12M18 6 6 18',
    heart: 'M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z',
  }
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={paths[name]} />
    </svg>
  )
}

export function useCategories() {
  return useQuery({ queryKey: ['categories'], queryFn: () => api<Category[]>('/categories'), staleTime: 300_000 })
}

function Header() {
  const { cart } = useCart()
  const { user } = useAuth()
  const { items: saved } = useWishlist()
  const { data: settings } = useStoreSettings()
  const { data: categories } = useCategories()
  const [menuOpen, setMenuOpen] = useState(false)
  const [openCat, setOpenCat] = useState<number | null>(null)
  const [searchOpen, setSearchOpen] = useState(false)
  const [q, setQ] = useState('')
  const navigate = useNavigate()
  const location = useLocation()
  const topLevel = (categories ?? []).filter((c) => c.parent_id === null)

  useEffect(() => {
    setMenuOpen(false)
    setSearchOpen(false)
  }, [location.pathname, location.search])

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const term = q.trim()
    if (term) navigate(`/shop?q=${encodeURIComponent(term)}`)
  }

  const count = cart?.item_count ?? 0
  return (
    <>
      {settings?.announcement && <div className="announce">{settings.announcement}</div>}
      <header className="site-header">
        <div className="container header-inner">
          <button className="icon-btn only-mobile" aria-label="Open menu" onClick={() => setMenuOpen(true)}>
            <Icon name="menu" />
          </button>
          <Link to="/" className="header-logo"><Logo /></Link>
          <form className="header-search only-desktop" role="search" onSubmit={submit}>
            <input className="input" type="search" placeholder="Search sarees, jewellery, gifts…" value={q}
              onChange={(e) => setQ(e.target.value)} aria-label="Search products" />
            <button className="icon-btn" aria-label="Search"><Icon name="search" /></button>
          </form>
          <div className="header-actions">
            <button className="icon-btn only-mobile" aria-label="Search" onClick={() => setSearchOpen((s) => !s)}>
              <Icon name="search" />
            </button>
            <ThemeToggle />
            <Link to={user ? '/account' : '/login'} className="icon-btn account-link" aria-label="Account">
              <Icon name="user" />
              <span className="only-desktop small">{user ? user.full_name.split(' ')[0] : 'Sign in'}</span>
            </Link>
            <Link to="/wishlist" className="icon-btn cart-btn" aria-label={`Wishlist, ${saved.length} saved`}>
              <Icon name="heart" />
              {saved.length > 0 && <span className="cart-count">{saved.length > 99 ? '99+' : saved.length}</span>}
            </Link>
            <Link to="/cart" className="icon-btn cart-btn" aria-label={`Cart, ${count} items`}>
              <Icon name="bag" />
              {count > 0 && <span className="cart-count">{count > 99 ? '99+' : count}</span>}
            </Link>
          </div>
        </div>
        {searchOpen && (
          <form className="container mobile-search only-mobile" role="search" onSubmit={submit}>
            <input className="input" type="search" placeholder="Search products" value={q} autoFocus
              onChange={(e) => setQ(e.target.value)} aria-label="Search products" />
          </form>
        )}
        <nav className="main-nav only-desktop" aria-label="Categories">
          <div className="container nav-inner">
            <NavLink to="/shop" end>All</NavLink>
            {topLevel.map((c) => (
              <NavLink key={c.id} to={`/category/${c.slug}`}>{c.name}</NavLink>
            ))}
          </div>
        </nav>
      </header>

      {menuOpen && (
        <div className="drawer-backdrop" onClick={() => setMenuOpen(false)}>
          <aside className="drawer" onClick={(e) => e.stopPropagation()} aria-label="Menu">
            <div className="row-between drawer-head">
              <Logo compact />
              <button className="icon-btn" aria-label="Close menu" onClick={() => setMenuOpen(false)}>
                <Icon name="close" />
              </button>
            </div>
            <nav className="drawer-nav">
              <Link to="/shop">Shop all</Link>
              {topLevel.map((c) => {
                const subs = (categories ?? []).filter((s) => s.parent_id === c.id)
                const open = openCat === c.id
                return (
                  <div key={c.id} className="drawer-group">
                    <div className="drawer-row">
                      <Link to={`/category/${c.slug}`}>{c.name}</Link>
                      {subs.length > 0 && (
                        <button className="drawer-expand" aria-expanded={open} aria-label={`${open ? 'Hide' : 'Show'} ${c.name} sub-categories`}
                          onClick={() => setOpenCat(open ? null : c.id)}>
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
                            strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m6 9 6 6 6-6" /></svg>
                        </button>
                      )}
                    </div>
                    {open && subs.map((s) => (
                      <Link key={s.id} className="drawer-sub" to={`/category/${s.slug}`}>{s.name}</Link>
                    ))}
                  </div>
                )
              })}
              <hr />
              <Link to="/wishlist">My wishlist{saved.length > 0 ? ` (${saved.length})` : ''}</Link>
              <Link to={user ? '/account' : '/login'}>{user ? 'My account' : 'Sign in / Register'}</Link>
              <Link to="/pages/contact">Contact us</Link>
              <ThemeToggle className="drawer-theme" withLabel />
            </nav>
          </aside>
        </div>
      )}
    </>
  )
}

const FIcon = {
  pin: 'M12 21s-6-5.3-6-10a6 6 0 0 1 12 0c0 4.7-6 10-6 10ZM12 13a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z',
  phone: 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2',
  mail: 'M4 6h16v12H4zM4 7l8 6 8-6',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 7v5l3 2',
  chat: 'M4 5h16v11H9l-5 4z',
  insta: 'M7 3h10a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4ZM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM17.5 6.5h.01',
  fb: 'M14 8h3V4h-3a4 4 0 0 0-4 4v3H7v4h3v6h4v-6h3l1-4h-4V8a0 0 0 0 1 0 0Z',
  yt: 'M3 8a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3zM10 9l5 3-5 3z',
}

function FI({ d }: { d: string }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d} /></svg>
  )
}

function Footer() {
  const { data: s } = useStoreSettings()
  const { data: categories } = useCategories()
  const wa = s?.store_whatsapp?.replace(/\D/g, '')
  const free = s?.free_delivery_threshold !== undefined ? `₹${(s.free_delivery_threshold / 100).toLocaleString('en-IN')}` : null
  return (
    <footer className="site-footer">
      <div className="container">
        <div className="footer-perks">
          <div><b>Free delivery</b><span>{free ? `On orders of ${free}+` : 'On eligible orders'}</span></div>
          <div><b>Secure checkout</b><span>UPI, cards & net banking</span></div>
          <div><b>Gift-ready</b><span>Packed with care</span></div>
          <div><b>Need help?</b><span>{wa ? <a href={`https://wa.me/${wa}`} target="_blank" rel="noopener noreferrer">Chat on WhatsApp</a> : <Link to="/pages/contact">Contact us</Link>}</span></div>
        </div>

        <div className="footer-grid">
          <div className="footer-brand">
            <Logo />
            <p>{s?.store_tagline || 'Fancy & fashion accessories for every occasion.'}</p>
            {(s?.instagram_url || s?.facebook_url || s?.youtube_url) && (
              <div className="footer-social">
                {s?.instagram_url && <a href={s.instagram_url} target="_blank" rel="noopener noreferrer" aria-label="Instagram"><FI d={FIcon.insta} /></a>}
                {s?.facebook_url && <a href={s.facebook_url} target="_blank" rel="noopener noreferrer" aria-label="Facebook"><FI d={FIcon.fb} /></a>}
                {s?.youtube_url && <a href={s.youtube_url} target="_blank" rel="noopener noreferrer" aria-label="YouTube"><FI d={FIcon.yt} /></a>}
              </div>
            )}
          </div>
          <nav aria-label="Shop">
            <h3 className="footer-title">Shop</h3>
            <ul>
              {(categories ?? []).filter((c) => c.parent_id === null).slice(0, 6).map((c) => (
                <li key={c.id}><Link to={`/category/${c.slug}`}>{c.name}</Link></li>
              ))}
              <li><Link to="/shop?sort=newest">New arrivals</Link></li>
            </ul>
          </nav>
          <nav aria-label="Help">
            <h3 className="footer-title">Help</h3>
            <ul>
              <li><Link to="/pages/about">About us</Link></li>
              <li><Link to="/account">Track your order</Link></li>
              <li><Link to="/pages/shipping">Shipping policy</Link></li>
              <li><Link to="/pages/returns">Refund & returns</Link></li>
              <li><Link to="/pages/cancellation">Cancellation policy</Link></li>
              <li><Link to="/pages/contact">Contact us</Link></li>
            </ul>
          </nav>
          <div>
            <h3 className="footer-title">Get offers &amp; new arrivals</h3>
            <p className="small muted" style={{ margin: '0 0 var(--s-3)' }}>Join our list for festive offers and new collections. No spam.</p>
            <NewsletterForm source="footer" />
            <h3 className="footer-title" style={{ marginTop: 'var(--s-5)' }}>Get in touch</h3>
            <ul className="footer-contact">
              {s?.store_address && <li><FI d={FIcon.pin} /><span>{s.store_address}</span></li>}
              {s?.store_phone && <li><FI d={FIcon.phone} /><a href={`tel:${s.store_phone}`}>{s.store_phone}</a></li>}
              {s?.store_email && <li><FI d={FIcon.mail} /><a href={`mailto:${s.store_email}`}>{s.store_email}</a></li>}
              {s?.store_hours && <li><FI d={FIcon.clock} /><span>{s.store_hours}</span></li>}
              {!s?.store_address && !s?.store_phone && !s?.store_email && (
                <li><FI d={FIcon.chat} /><Link to="/pages/contact">Send us a message</Link></li>
              )}
            </ul>
          </div>
        </div>
      </div>

      <div className="footer-bottom">
        <div className="container footer-bottom-inner">
          <span>© {new Date().getFullYear()} {s?.store_name ?? 'SVR Collections'}</span>
          <nav className="footer-legal" aria-label="Legal">
            <Link to="/pages/privacy">Privacy</Link>
            <Link to="/pages/terms">Terms</Link>
            <Link to="/pages/returns">Returns</Link>
          </nav>
          <div className="footer-pay" aria-label="Payment methods">
            <span>UPI</span><span>Visa</span><span>Mastercard</span><span>RuPay</span>
          </div>
        </div>
      </div>
    </footer>
  )
}

export default function StoreLayout() {
  return (
    <div className="site">
      <a href="#main" className="sr-only">Skip to content</a>
      <Header />
      <main id="main" className="site-main">
        <Outlet />
      </main>
      <Footer />
      <WhatsAppButton />
    </div>
  )
}
