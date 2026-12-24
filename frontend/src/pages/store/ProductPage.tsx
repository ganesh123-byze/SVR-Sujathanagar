import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { api, ApiError } from '../../api/client'
import type { ProductDetail, PublicVariant } from '../../api/types'
import { PincodeChecker, Price, ProductGrid, QtyStepper } from '../../components/product'
import { HeartButton, RatingLine } from '../../components/engage'
import { showMiniCart } from '../../components/MiniCart'
import Reviews from '../../components/Reviews'
import RichText from '../../components/RichText'
import { EmptyState, ErrorState, PageLoader, useSeo } from '../../components/ui'
import { useCart, useToast } from '../../context/app'
import { useRecentlyViewed } from '../../lib/localList'

/** Option axes (e.g. Colour, Size) derived from the variants' option maps. */
function useOptionAxes(variants: PublicVariant[]) {
  return useMemo(() => {
    const axes = new Map<string, string[]>()
    for (const v of variants) {
      for (const [k, val] of Object.entries(v.options ?? {})) {
        const list = axes.get(k) ?? []
        if (!list.includes(val)) list.push(val)
        axes.set(k, list)
      }
    }
    return [...axes.entries()]
  }, [variants])
}

export default function ProductPage() {
  const { slug = '' } = useParams()
  const navigate = useNavigate()
  const toast = useToast()
  const { add, cart } = useCart()
  const { data: p, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['product', slug],
    queryFn: () => api<ProductDetail>(`/products/${slug}`),
  })
  const [imageIdx, setImageIdx] = useState(0)
  const [selected, setSelected] = useState<Record<string, string>>({})
  const [qty, setQty] = useState(1)
  const axes = useOptionAxes(p?.variants ?? [])
  const { record } = useRecentlyViewed()
  useEffect(() => {
    if (!p) return
    const v = p.variants.find((x) => x.in_stock) ?? p.variants[0]
    if (!v) return
    record({
      id: p.id, name: p.name, slug: p.slug, image_url: p.images[0]?.url ?? null, image_alt: p.images[0]?.alt_text || p.name,
      price: v.price, regular_price: v.regular_price,
      discount_percent: v.regular_price > v.price ? Math.round(((v.regular_price - v.price) * 100) / v.regular_price) : 0,
      in_stock: p.variants.some((x) => x.in_stock), has_variants: p.variants.length > 1,
      category_slug: p.category?.slug ?? null, rating_avg: p.rating_avg, rating_count: p.rating_count,
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p?.id])

  useSeo(p?.meta_title || p?.name, p?.meta_description || p?.description?.slice(0, 160))

  if (isLoading) return <PageLoader />
  if (isError) {
    if (error instanceof ApiError && error.status === 404) {
      return <div className="container"><EmptyState title="Product not found" action={<Link to="/shop" className="btn btn-outline">Continue shopping</Link>}>It may have been removed or is no longer available.</EmptyState></div>
    }
    return <div className="container"><ErrorState error={error} onRetry={() => refetch()} /></div>
  }
  if (!p) return null

  // Pick the variant matching all selected options; default to first in-stock variant.
  const single = p.variants.length === 1
  const fullySelected = axes.every(([k]) => selected[k])
  const variant = single
    ? p.variants[0]
    : fullySelected
      ? p.variants.find((v) => axes.every(([k]) => v.options[k] === selected[k]))
      : undefined
  const display = variant ?? p.variants.find((v) => v.in_stock) ?? p.variants[0]
  const inCart = cart?.lines.find((l) => l.variant_id === variant?.id)?.quantity ?? 0
  const maxQty = Math.max(1, Math.min(10, (variant?.stock_left ?? 10) - inCart))

  const isAvailable = (axis: string, value: string) =>
    p.variants.some((v) => v.options[axis] === value && v.in_stock &&
      axes.every(([k]) => k === axis || !selected[k] || v.options[k] === selected[k]))

  const addToCart = async (buyNow = false) => {
    if (!variant) {
      toast(`Please select ${axes.filter(([k]) => !selected[k]).map(([k]) => k.toLowerCase()).join(' and ')}`, 'error')
      return
    }
    try {
      await add.mutateAsync({ variant_id: variant.id, quantity: qty })
      if (buyNow) navigate('/cart')
      else showMiniCart()
    } catch {
      /* toast shown by mutation */
    }
  }

  const image = p.images[imageIdx] ?? p.images[0]
  const stockText = !display.in_stock ? 'Out of stock' : display.stock_left ? `Only ${display.stock_left} left` : 'In stock'
  const stockClass = !display.in_stock ? 'stock-out' : display.stock_left ? 'stock-low' : 'stock-in'

  return (
    <div className="container">
      <nav className="crumbs" aria-label="Breadcrumb" style={{ paddingTop: 'var(--s-4)' }}>
        <Link to="/">Home</Link><span>/</span>
        {p.breadcrumbs.map((c) => <span key={c.id} style={{ display: 'contents' }}><Link to={`/category/${c.slug}`}>{c.name}</Link><span>/</span></span>)}
        <span aria-current="page">{p.name}</span>
      </nav>

      <div className="pdp">
        <div>
          <div className="gallery-main">
            {image ? <img src={image.url} alt={image.alt_text || p.name} width="900" height="1100" /> : <div className="pcard-noimg">✦</div>}
          </div>
          {p.images.length > 1 && (
            <div className="gallery-thumbs">
              {p.images.map((img, n) => (
                <button key={img.id} aria-label={`Show image ${n + 1}`} aria-current={n === imageIdx} onClick={() => setImageIdx(n)}>
                  <img src={img.url} alt="" loading="lazy" />
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="pdp-info">
          <div>
            <div className="row-between" style={{ alignItems: 'flex-start', gap: 12 }}>
              <h1>{p.name}</h1>
              <HeartButton className="big" product={{
                id: p.id, name: p.name, slug: p.slug, image_url: p.images[0]?.url ?? null, image_alt: p.name,
                price: display.price, regular_price: display.regular_price, discount_percent: 0,
                in_stock: p.variants.some((x) => x.in_stock), has_variants: p.variants.length > 1,
                category_slug: p.category?.slug ?? null, rating_avg: p.rating_avg, rating_count: p.rating_count }} />
            </div>
            {!!p.rating_count && (
              <a href="#reviews" style={{ textDecoration: 'none' }}><RatingLine avg={p.rating_avg} count={p.rating_count} /></a>
            )}
            <p className="pdp-meta" style={{ marginTop: 6 }}>SKU: {display.sku}</p>
          </div>
          <div>
            <Price price={display.price} regular={display.regular_price} size="lg" />
            <p className="small muted">Inclusive of all taxes</p>
          </div>

          {axes.map(([axis, values]) => (
            <div key={axis}>
              <p className="label" style={{ marginBottom: 8 }}>{axis}{selected[axis] && <span className="muted">: {selected[axis]}</span>}</p>
              <div className="option-group">
                {values.map((val) => (
                  <button key={val} type="button" className={`option-btn ${isAvailable(axis, val) ? '' : 'unavailable'}`}
                    aria-pressed={selected[axis] === val}
                    onClick={() => { setSelected((s) => ({ ...s, [axis]: val })); setQty(1) }}>
                    {val}
                  </button>
                ))}
              </div>
            </div>
          ))}

          <p className={`stock-note ${variant || single ? stockClass : 'muted'}`}>{variant || single ? stockText : display.in_stock ? 'Select options to see availability' : 'Out of stock'}</p>

          {(variant ?? display).in_stock && (
            <div className="row">
              <span className="label">Quantity</span>
              <QtyStepper value={qty} max={maxQty} onChange={setQty} />
            </div>
          )}

          <div className="buy-row">
            <button className="btn btn-outline" disabled={add.isPending || (variant ? !variant.in_stock : !display.in_stock)} onClick={() => addToCart(false)}>
              Add to bag
            </button>
            <button className="btn btn-primary" disabled={add.isPending || (variant ? !variant.in_stock : !display.in_stock)} onClick={() => addToCart(true)}>
              Buy now
            </button>
          </div>

          <PincodeChecker initial={cart?.pincode} />

          {p.description && (
            <details className="details-block" open>
              <summary>Description</summary>
              <div><RichText text={p.description} /></div>
            </details>
          )}
          <details className="details-block">
            <summary>Delivery &amp; returns</summary>
            <div className="prose small">
              <p>Delivery availability depends on your PIN code. Free delivery on eligible orders above the free-delivery threshold.</p>
              <p><Link className="link" to="/pages/shipping">Shipping policy</Link> · <Link className="link" to="/pages/returns">Cancellation &amp; returns</Link></p>
            </div>
          </details>
        </div>
      </div>

      <Reviews slug={p.slug} />

      {p.related.length > 0 && (
        <section className="section">
          <div className="section-head"><h2 className="section-title">You may also like</h2></div>
          <ProductGrid items={p.related.slice(0, 4)} />
        </section>
      )}

      <div className="sticky-buy">
        <div style={{ flex: 1 }}><Price price={display.price} regular={display.regular_price} /></div>
        <button className="btn btn-primary" disabled={add.isPending || !display.in_stock} onClick={() => addToCart(true)}>
          {display.in_stock ? 'Buy now' : 'Sold out'}
        </button>
      </div>
      <div style={{ height: 72 }} className="only-mobile" />
    </div>
  )
}
