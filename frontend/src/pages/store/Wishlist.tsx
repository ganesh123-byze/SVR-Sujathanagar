import { Link } from 'react-router-dom'
import { ProductGrid } from '../../components/product'
import { EmptyState, useSeo } from '../../components/ui'
import { useWishlist } from '../../lib/localList'

export default function WishlistPage() {
  useSeo('My wishlist')
  const { items } = useWishlist()
  return (
    <div className="container section">
      <div className="section-head"><h1 className="section-title">My wishlist</h1></div>
      {items.length === 0 ? (
        <EmptyState title="Your wishlist is empty" action={<Link to="/shop" className="btn btn-primary">Browse products</Link>}>
          Tap the heart on any product to save it here for later.
        </EmptyState>
      ) : (
        <>
          <p className="small muted" style={{ marginBottom: 'var(--s-4)' }}>
            Saved on this device. Prices and stock are shown live on each product page.
          </p>
          <ProductGrid items={items} />
        </>
      )}
    </div>
  )
}
