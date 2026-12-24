import { Component, lazy, Suspense, useEffect, type ReactNode } from 'react'
import { Route, Routes, useLocation } from 'react-router-dom'
import { PageLoader } from './components/ui'
import GoogleAnalytics from './components/GoogleAnalytics'
import StoreLayout from './components/StoreLayout'
import Home from './pages/store/Home'
import Shop from './pages/store/Shop'
import ProductPage from './pages/store/ProductPage'
import CartPage from './pages/store/CartPage'
import CheckoutPage from './pages/store/CheckoutPage'
import OrderPage from './pages/store/OrderPage'
import { AccountPage, LoginPage, RegisterPage } from './pages/store/Account'
import InfoPage from './pages/store/InfoPage'
import { ForgotPasswordPage, ResetPasswordPage } from './pages/store/Recover'
import WishlistPage from './pages/store/Wishlist'
import NotFound from './pages/store/NotFound'

// Admin code is split into its own bundle; customers never download it.
const AdminApp = lazy(() => import('./pages/admin/AdminApp'))

/** Last line of defence: a crash in one page shows a friendly message, not a blank screen. */
class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch(error: unknown) {
    console.error(error)
  }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="state">
        <h2>Something went wrong</h2>
        <p className="muted">Please refresh the page. If the problem continues, contact us.</p>
        <button className="btn btn-primary" onClick={() => window.location.reload()}>Refresh</button>
      </div>
    )
  }
}

function ScrollToTop() {
  const { pathname } = useLocation()
  useEffect(() => {
    // Braces matter: newer browsers return a Promise from scrollTo, which React would
    // otherwise treat as an (invalid) effect clean-up function.
    window.scrollTo(0, 0)
  }, [pathname])
  return null
}

export default function App() {
  return (
    <ErrorBoundary>
      <ScrollToTop />
      <GoogleAnalytics />
      <Routes>
        <Route path="/admin/*" element={<Suspense fallback={<PageLoader />}><AdminApp /></Suspense>} />
        <Route element={<StoreLayout />}>
          <Route index element={<Home />} />
          <Route path="shop" element={<Shop />} />
          <Route path="category/:slug" element={<Shop />} />
          <Route path="product/:slug" element={<ProductPage />} />
          <Route path="cart" element={<CartPage />} />
          <Route path="checkout" element={<CheckoutPage />} />
          <Route path="order/:number" element={<OrderPage />} />
          <Route path="login" element={<LoginPage />} />
          <Route path="register" element={<RegisterPage />} />
          <Route path="forgot-password" element={<ForgotPasswordPage />} />
          <Route path="reset-password" element={<ResetPasswordPage />} />
          <Route path="wishlist" element={<WishlistPage />} />
          <Route path="account/*" element={<AccountPage />} />
          <Route path="pages/:page" element={<InfoPage />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </ErrorBoundary>
  )
}
