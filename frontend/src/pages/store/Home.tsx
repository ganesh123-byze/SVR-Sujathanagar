import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { api } from '../../api/client'
import type { Banner, FeaturedReview, ProductCard as Card } from '../../api/types'
import { NewsletterForm, Stars } from '../../components/engage'
import { ProductCard, ProductGrid } from '../../components/product'
import { useCategories } from '../../components/StoreLayout'
import { useSeo } from '../../components/ui'
import { useStoreSettings } from '../../context/app'
import { rupees } from '../../lib/format'
import { useRecentlyViewed } from '../../lib/localList'

/* ---------------------------------------------------------------- icons (inline, decorative) */
const Icon = {
  truck: <path d="M3 6h11v9H3zM14 9h4l3 3v3h-7M7.5 18.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3ZM17.5 18.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z" />,
  lock: <path d="M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3" />,
  pin: <path d="M12 21s-6-5.3-6-10a6 6 0 0 1 12 0c0 4.7-6 10-6 10ZM12 13a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z" />,
  gem: <path d="M6 4h12l3 5-9 11L3 9zM3 9h18M9 4l3 16M15 4l-3 16" />,
  bag: <path d="M5 8h14l-1 12H6zM9 8V6a3 3 0 0 1 6 0v2" />,
  chat: <path d="M4 5h16v11H9l-5 4z" />,
  arrowL: <path d="M15 5l-7 7 7 7" />,
  arrowR: <path d="M9 5l7 7-7 7" />,
}

function Svg({ children, size = 22 }: { children: ReactNode; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {children}
    </svg>
  )
}


/* ---------------------------------------------------------------- testimonials + recently viewed */
function Testimonials() {
  const { data } = useQuery({ queryKey: ['reviews', 'featured'], queryFn: () => api<FeaturedReview[]>('/reviews/featured'), staleTime: 300_000 })
  if (!data || data.length < 3) return null
  return (
    <section className="section section-warm">
      <div className="container">
        <SectionHead eyebrow="Happy customers" title="What our customers say" center />
        <div className="testimonials">
          {data.slice(0, 3).map((r) => (
            <figure className="testimonial" key={r.id} style={{ margin: 0 }}>
              <Stars value={r.rating} size={16} />
              <blockquote>“{r.body.length > 180 ? `${r.body.slice(0, 177)}…` : r.body}”</blockquote>
              <figcaption className="small">
                <b>{r.author_name}</b>{r.verified_purchase && <span className="verified"> · ✔ Verified purchase</span>}
                <div className="muted"><Link className="link" to={`/product/${r.product_slug}`}>{r.product_name}</Link></div>
              </figcaption>
            </figure>
          ))}
        </div>
      </div>
    </section>
  )
}

function RecentlyViewed() {
  const { items } = useRecentlyViewed()
  if (items.length < 2) return null
  return (
    <section className="section">
      <div className="container">
        <SectionHead eyebrow="Pick up where you left off" title="Recently viewed" />
        <div className="rail">
          {items.slice(0, 8).map((p) => <div className="rail-item" key={p.id}><ProductCard p={p} /></div>)}
        </div>
      </div>
    </section>
  )
}

/* ---------------------------------------------------------------- hero carousel */
function Hero() {
  const { data: banners, isLoading } = useQuery({ queryKey: ['banners'], queryFn: () => api<Banner[]>('/banners') })
  const list = banners ?? []
  const [i, setI] = useState(0)
  const [paused, setPaused] = useState(false)
  const n = list.length
  const go = useCallback((d: number) => setI((x) => (x + d + n) % n), [n])

  useEffect(() => {
    if (n < 2 || paused) return
    const t = setInterval(() => go(1), 6500)
    return () => clearInterval(t)
  }, [n, paused, go])

  if (isLoading) return <div className="hero hero-loading skeleton" />

  if (!n) {
    return (
      <section className="hero">
        <div className="container hero-grid">
          <div className="hero-copy">
            <span className="eyebrow">SVR Collections</span>
            <h1>Sarees, jewellery &amp; women’s wear for every occasion</h1>
            <div className="hero-actions"><Link to="/shop" className="btn btn-dark">Shop now</Link></div>
          </div>
        </div>
      </section>
    )
  }

  const next = list[(i + 1) % n]
  return (
    <section className="hero" aria-roledescription="carousel" aria-label="Highlights"
      onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}>
      <div className="container hero-grid">
        <div className="hero-media">
          <div className="hero-arch">
            {list.map((b, k) => b.image_url && (
              <img key={b.id} className={`hero-img${k === i ? ' is-active' : ''}`} src={b.image_url} alt=""
                fetchPriority={k === 0 ? 'high' : 'low'} loading={k === 0 ? 'eager' : 'lazy'} />
            ))}
          </div>
          {n > 1 && next.image_url && (
            <button className="hero-next" onClick={() => go(1)} aria-label="Next slide">
              <img src={next.image_url} alt="" loading="lazy" />
              <span>Next <Svg size={14}>{Icon.arrowR}</Svg></span>
            </button>
          )}
          <span className="hero-seal" aria-hidden>Sujatha Nagar · Visakhapatnam</span>
        </div>

        <div className="hero-copy">
          <div className="hero-texts">
            {list.map((b, k) => (
              <div key={b.id} className={`hero-text${k === i ? ' is-active' : ''}`} aria-hidden={k !== i}
                aria-roledescription="slide" aria-label={`${k + 1} of ${n}`}>
                <span className="eyebrow">{k === 0 ? 'New season edit' : 'SVR Collections'}</span>
                <h1>{b.title}</h1>
                {b.subtitle && <p>{b.subtitle}</p>}
                <div className="hero-actions">
                  <Link to={b.link_url} className="btn btn-dark" tabIndex={k === i ? 0 : -1}>{b.button_text}</Link>
                  <Link to="/shop" className="hero-link" tabIndex={k === i ? 0 : -1}>Browse all</Link>
                </div>
              </div>
            ))}
          </div>
          {n > 1 && (
            <div className={`hero-nav${paused ? ' is-paused' : ''}`}>
              <span className="hero-count">{String(i + 1).padStart(2, '0')}</span>
              <div className="hero-bars">
                {list.map((x, k) => (
                  <button key={x.id} aria-label={`Show slide ${k + 1}`} aria-current={k === i} onClick={() => setI(k)}
                    className={k < i ? 'done' : ''}>
                    {k === i && <i key={i} />}
                  </button>
                ))}
              </div>
              <span className="hero-count muted">{String(n).padStart(2, '0')}</span>
              <button className="hero-arrow" onClick={() => go(-1)} aria-label="Previous slide"><Svg size={16}>{Icon.arrowL}</Svg></button>
              <button className="hero-arrow" onClick={() => go(1)} aria-label="Next slide"><Svg size={16}>{Icon.arrowR}</Svg></button>
            </div>
          )}
        </div>
      </div>
    </section>
  )
}

/* ---------------------------------------------------------------- shared bits */
function SectionHead({ eyebrow, title, link, linkLabel = 'View all', center }: {
  eyebrow: string; title: string; link?: string; linkLabel?: string; center?: boolean
}) {
  return (
    <div className={`section-head${center ? ' section-head-center' : ''}`}>
      <div>
        <span className="eyebrow">{eyebrow}</span>
        <h2 className="section-title">{title}</h2>
      </div>
      {link && <Link to={link} className="view-all">{linkLabel} <Svg size={16}>{Icon.arrowR}</Svg></Link>}
    </div>
  )
}

function useCollection(path: string) {
  return useQuery({ queryKey: ['collection', path], queryFn: () => api<Card[]>(path) })
}

function Collection({ title, eyebrow, path, link, count = 8 }: { title: string; eyebrow: string; path: string; link: string; count?: number }) {
  const { data, isLoading } = useCollection(path)
  if (!isLoading && !data?.length) return null
  return (
    <section className="section">
      <div className="container">
        <SectionHead eyebrow={eyebrow} title={title} link={link} />
        <ProductGrid items={data?.slice(0, count)} loading={isLoading} count={4} />
      </div>
    </section>
  )
}

/** Horizontally scrolling row of products, with arrow buttons on desktop. */
function Rail({ title, eyebrow, path, link }: { title: string; eyebrow: string; path: string; link: string }) {
  const { data, isLoading } = useCollection(path)
  const ref = useRef<HTMLDivElement>(null)
  if (!isLoading && !data?.length) return null
  const scroll = (d: number) => ref.current?.scrollBy({ left: d * ref.current.clientWidth * 0.8, behavior: 'smooth' })
  return (
    <section className="section section-warm">
      <div className="container">
        <div className="rail-head">
          <SectionHead eyebrow={eyebrow} title={title} link={link} />
          <div className="rail-arrows">
            <button onClick={() => scroll(-1)} aria-label="Scroll left"><Svg size={18}>{Icon.arrowL}</Svg></button>
            <button onClick={() => scroll(1)} aria-label="Scroll right"><Svg size={18}>{Icon.arrowR}</Svg></button>
          </div>
        </div>
        {isLoading ? <ProductGrid loading count={4} /> : (
          <div className="rail" ref={ref}>
            {data!.map((p) => <div className="rail-item" key={p.id}><ProductCard p={p} /></div>)}
          </div>
        )}
      </div>
    </section>
  )
}

/* ---------------------------------------------------------------- page */
export default function Home() {
  useSeo(null)
  const { data: categories = [] } = useCategories()
  const { data: settings } = useStoreSettings()
  const top = categories.filter((c) => c.parent_id === null)
  const subs = categories.filter((c) => c.parent_id !== null && c.image_url).slice(0, 5)
  const freeOver = settings ? rupees(settings.free_delivery_threshold) : '₹1,000'
  const whatsapp = settings?.store_whatsapp?.replace(/\D/g, '')

  const usps = [
    { icon: Icon.truck, title: 'Free delivery', text: `On orders over ${freeOver}` },
    { icon: Icon.lock, title: 'Secure payments', text: 'UPI, cards & net banking' },
    { icon: Icon.pin, title: 'Check delivery', text: 'Enter your PIN code' },
    { icon: Icon.gem, title: 'Latest fashion', text: 'New designs added regularly' },
  ]

  const prices = [
    { label: 'Under ₹499', sub: 'Everyday picks', to: '/shop?max=499' },
    { label: '₹500 – ₹999', sub: 'Gifting favourites', to: '/shop?min=500&max=999' },
    { label: '₹1,000 – ₹1,999', sub: 'Festive & party', to: '/shop?min=1000&max=1999' },
    { label: '₹2,000 & above', sub: 'Bridal & statement', to: '/shop?min=2000' },
  ]

  return (
    <div className="home">
      <Hero />

      <div className="container usp">
        <div className="usp-inner">
          {usps.map((u) => (
            <div className="usp-item" key={u.title}>
              <span className="usp-icon"><Svg>{u.icon}</Svg></span>
              <div><b>{u.title}</b><span>{u.text}</span></div>
            </div>
          ))}
        </div>
      </div>

      {top.length > 0 && (
        <section className="section">
          <div className="container">
            <SectionHead eyebrow="Explore" title="Shop by category" center />
            <div className="cat-grid">
              {top.map((c) => (
                <Link key={c.id} to={`/category/${c.slug}`} className="cat-tile">
                  <div className="cat-tile-img">
                    {c.image_url ? <img src={c.image_url} alt="" loading="lazy" width="240" height="240" /> : <div />}
                  </div>
                  <span>{c.name}</span>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      <Collection title="Featured picks" eyebrow="Curated for you" path="/collections/featured?limit=8" link="/shop?featured=1" />

      {subs.length >= 3 && (
        <section className="section" style={{ paddingTop: 0 }}>
          <div className="container">
            <SectionHead eyebrow="Trending now" title="Most-loved collections" link="/shop" linkLabel="Shop all" />
            <div className="edit-grid">
              {subs.map((c, k) => (
                <Link key={c.id} to={`/category/${c.slug}`} className={`edit-tile${k === 0 ? ' edit-tile-lg' : ''}`}>
                  <img src={c.image_url!} alt="" loading="lazy" />
                  <div className="edit-tile-copy">
                    <h3>{c.name}</h3>
                    <span>Shop now <Svg size={14}>{Icon.arrowR}</Svg></span>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      <Rail title="New arrivals" eyebrow="Just in" path="/collections/new-arrivals?limit=12" link="/shop?sort=newest" />

      <section className="section">
        <div className="container">
          <SectionHead eyebrow="Find your budget" title="Shop by price" center />
          <div className="price-grid">
            {prices.map((p) => (
              <Link key={p.label} to={p.to} className="price-tile">
                <span className="price-tile-label">{p.label}</span>
                <span className="price-tile-sub">{p.sub}</span>
                <span className="price-tile-go" aria-hidden><Svg size={16}>{Icon.arrowR}</Svg></span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container story">
          <div className="story-img">
            <img src="/images/story.webp" alt="" loading="lazy" />
            <div className="story-badge">
              <b>{'✦'} Saree pleating</b>
              <span>In-store, starting at just ₹299</span>
            </div>
          </div>
          <div className="story-copy">
            <span className="eyebrow">Why SVR Collections</span>
            <h2 className="section-title">Best price, best quality, latest fashion</h2>
            <p>Sarees, women’s wear, CZ jewellery, bangles and gifts, chosen for everyday wear, festivals, functions and special occasions, from our store in Sujatha Nagar.</p>
            <ul className="story-points">
              <li><b>Best price</b><span>Quality products at affordable prices</span></li>
              <li><b>Wide variety</b><span>Sarees, women’s wear, jewellery, bangles, gifts and more</span></li>
              <li><b>Customer first</b><span>Friendly service, in store and on WhatsApp</span></li>
            </ul>
            <div className="hero-actions" style={{ marginTop: 0 }}>
              <Link to="/shop" className="btn btn-primary">Explore the collection</Link>
              <Link to="/pages/about" className="hero-link">Our story</Link>
            </div>
          </div>
        </div>
      </section>

      <Collection title="Best sellers" eyebrow="Loved by customers" path="/collections/best-sellers?limit=8" link="/shop?sort=popular" count={4} />

      <Testimonials />
      <RecentlyViewed />

      <section className="offer-band">
        <img className="offer-bg" src="/images/offer-bg.webp" alt="" loading="lazy" />
        <div className="container offer-inner">
          <div className="offer-glass">
            <span className="eyebrow">Every day · No code needed</span>
            <h2>Free delivery on orders of {freeOver} or more</h2>
            <p>Add a little extra to your bag and we'll deliver it free, anywhere we serve.</p>
            <Link to="/shop" className="btn btn-light">Start shopping</Link>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <SectionHead eyebrow="Simple & safe" title="How ordering works" center />
          <ol className="steps">
            <li><span className="step-icon"><Svg>{Icon.bag}</Svg></span><b>Pick your favourites</b><p>Browse by category or price and add pieces to your bag.</p></li>
            <li><span className="step-icon"><Svg>{Icon.pin}</Svg></span><b>Check your PIN code</b><p>See delivery availability and timelines before you pay.</p></li>
            <li><span className="step-icon"><Svg>{Icon.lock}</Svg></span><b>Pay securely</b><p>UPI, cards or net banking. Track your order from your account.</p></li>
          </ol>
          {whatsapp && (
            <div className="help-strip">
              <span className="usp-icon"><Svg>{Icon.chat}</Svg></span>
              <div><b>Need help choosing?</b><span>Chat with us on WhatsApp{settings?.store_hours ? ` · ${settings.store_hours}` : ''}</span></div>
              <a className="btn btn-outline btn-sm" href={`https://wa.me/${whatsapp}`} target="_blank" rel="noopener noreferrer">Chat on WhatsApp</a>
            </div>
          )}
        </div>
      </section>

      <section className="news-band">
        <div className="container">
          <span className="eyebrow">Stay in the loop</span>
          <h2 className="section-title">Festive offers &amp; new arrivals, first</h2>
          <p className="muted">Join our list. We only write when we have something worth sharing.</p>
          <NewsletterForm source="home" />
        </div>
      </section>
    </div>
  )
}
