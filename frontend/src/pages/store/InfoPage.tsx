import { Link, NavLink, useParams } from 'react-router-dom'
import { useSeo } from '../../components/ui'
import RichText from '../../components/RichText'
import { useStoreSettings } from '../../context/app'
import { ABOUT, POLICIES } from '../../content/policies'
import NotFound from './NotFound'

/* Policy and about text comes from the client's existing site (see content/policies.ts). */

const POLICY_NAV: { slug: string; label: string }[] = [
  { slug: 'shipping', label: 'Shipping' },
  { slug: 'returns', label: 'Refund & returns' },
  { slug: 'cancellation', label: 'Cancellation' },
  { slug: 'privacy', label: 'Privacy' },
  { slug: 'terms', label: 'Terms' },
]

const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')

export default function InfoPage() {
  const { page = '' } = useParams()
  const policy = POLICIES[page]
  const title = page === 'about' ? 'About us' : page === 'contact' ? 'Contact us' : policy?.title
  useSeo(title)
  if (!title) return <NotFound />
  if (page === 'about') return <AboutPage />
  if (page === 'contact') return <ContactPage />
  return <PolicyPage slug={page} />
}

function PageHero({ eyebrow, title, sub }: { eyebrow: string; title: string; sub?: string }) {
  return (
    <header className="info-hero">
      <div className="container">
        <p className="eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        {sub && <p className="info-hero-sub">{sub}</p>}
      </div>
    </header>
  )
}

function PolicyPage({ slug }: { slug: string }) {
  const p = POLICIES[slug]
  return (
    <div className="info-page">
      <PageHero eyebrow="Customer care" title={p.title} sub={p.updated} />
      <div className="container">
        <nav className="policy-tabs" aria-label="Store policies">
          {POLICY_NAV.map((n) => (
            <NavLink key={n.slug} to={`/pages/${n.slug}`} className={({ isActive }) => (isActive ? 'on' : '')}>{n.label}</NavLink>
          ))}
        </nav>
        <div className="policy-layout">
          <aside className="policy-toc" aria-label="On this page">
            <p className="policy-toc-title">On this page</p>
            <ol>
              {p.sections.map((s) => <li key={s.heading}><a href={`#${slugify(s.heading)}`}>{s.heading}</a></li>)}
            </ol>
          </aside>
          <article className="policy-body">
            {p.intro && <div className="policy-intro"><RichText text={p.intro} /></div>}
            {p.sections.map((s, i) => (
              <section key={s.heading} id={slugify(s.heading)} className="policy-sec">
                <h2><span className="policy-num">{String(i + 1).padStart(2, '0')}</span>{s.heading}</h2>
                <RichText text={s.body} />
              </section>
            ))}
            {p.outro && <p className="policy-outro">{p.outro}</p>}
            <HelpCard />
          </article>
        </div>
      </div>
    </div>
  )
}

function HelpCard() {
  const { data: s } = useStoreSettings()
  return (
    <div className="policy-help">
      <div>
        <h3>Still have a question?</h3>
        <p>Our team is happy to help, {s?.store_hours || '10:00 AM – 8:00 PM'}.</p>
      </div>
      <div className="policy-help-actions">
        {s?.store_whatsapp && <a className="btn btn-primary" href={`https://wa.me/${s.store_whatsapp.replace(/\D/g, '')}`} target="_blank" rel="noopener noreferrer">Chat on WhatsApp</a>}
        <Link className="btn btn-outline" to="/pages/contact">Contact us</Link>
      </div>
    </div>
  )
}

function AboutPage() {
  return (
    <div className="info-page about">
      <PageHero eyebrow="Our story" title="About SVR Collections" sub={ABOUT.motto} />

      <section className="container about-intro">
        <div className="about-img"><img src="/images/story.webp" alt="Sarees and jewellery at SVR Collections" /></div>
        <div className="about-copy">
          <p className="eyebrow">Welcome</p>
          <h2>Fashion for every occasion, in the heart of Sujatha Nagar</h2>
          {ABOUT.intro.map((t) => <p key={t}>{t}</p>)}
          <Link to="/shop" className="btn btn-primary">Explore the collection</Link>
        </div>
      </section>

      <section className="about-band">
        <div className="container">
          <div className="section-head-center"><p className="eyebrow">What we offer</p><h2>Everything she loves, under one roof</h2></div>
          <div className="about-offer">
            {ABOUT.offer.map((o, i) => (
              <div key={o.title} className="about-offer-item">
                <span className="about-offer-num">{String(i + 1).padStart(2, '0')}</span>
                <h3>{o.title}</h3>
                <p>{o.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="container about-mission">
        <p className="eyebrow">Our mission</p>
        <blockquote>{ABOUT.mission[0]}</blockquote>
        <p>{ABOUT.mission[1]}</p>
      </section>

      <section className="container">
        <div className="section-head-center"><p className="eyebrow">Why choose us</p><h2>The SVR promise</h2></div>
        <div className="about-why">
          {ABOUT.why.map((w) => <div key={w.title} className="about-why-item"><h3>{w.title}</h3><p>{w.text}</p></div>)}
        </div>
      </section>

      <section className="about-band">
        <div className="container">
          <div className="section-head-center"><p className="eyebrow">In store</p><h2>Our services</h2></div>
          <div className="about-services">
            {ABOUT.serviceHighlights.map((s) => <div key={s.title} className="about-service"><h3>{s.title}</h3><p>{s.text}</p></div>)}
          </div>
          <ul className="about-service-list">{ABOUT.services.map((s) => <li key={s}>{s}</li>)}</ul>
        </div>
      </section>

      <section className="container about-visit">
        <div>
          <p className="eyebrow">Shop online</p>
          <h2>Can’t visit the store?</h2>
          <p>{ABOUT.online}</p>
        </div>
        <Link to="/pages/contact" className="btn btn-outline">Get in touch</Link>
      </section>
    </div>
  )
}

function ContactPage() {
  const { data: s } = useStoreSettings()
  const wa = s?.store_whatsapp?.replace(/\D/g, '')
  const map = s?.store_address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent('SVR Collections ' + s.store_address)}` : null
  const cards = [
    s?.store_phone && { label: 'Call us', value: s.store_phone, href: `tel:${s.store_phone.replace(/\s/g, '')}`, note: 'Tap to call' },
    wa && { label: 'WhatsApp', value: 'Chat with us', href: `https://wa.me/${wa}`, note: 'Orders & product enquiries', ext: true },
    s?.store_email && { label: 'Email', value: s.store_email, href: `mailto:${s.store_email}`, note: 'Write to us anytime' },
  ].filter(Boolean) as { label: string; value: string; href: string; note: string; ext?: boolean }[]

  return (
    <div className="info-page">
      <PageHero eyebrow="We’re here to help" title="Contact us" sub="Questions about a product, an order or a gift? Reach out — we’d love to help." />
      <div className="container">
        <div className="contact-cards">
          {cards.map((c) => (
            <a key={c.label} className="contact-card" href={c.href} {...(c.ext ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
              <span className="contact-card-label">{c.label}</span>
              <strong>{c.value}</strong>
              <span className="muted">{c.note}</span>
            </a>
          ))}
        </div>
        {s?.store_address && (
          <div className="contact-visit">
            <div>
              <p className="eyebrow">Visit the store</p>
              <h2>SVR Collections</h2>
              <p>{s.store_address}</p>
              {s.store_hours && <p className="muted">Business hours · {s.store_hours}</p>}
            </div>
            {map && <a className="btn btn-primary" href={map} target="_blank" rel="noopener noreferrer">Get directions</a>}
          </div>
        )}
        {!s?.store_phone && !s?.store_email && <p className="muted">Contact details will be added by the store soon.</p>}
      </div>
    </div>
  )
}
