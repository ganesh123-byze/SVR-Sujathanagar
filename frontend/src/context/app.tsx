import { createContext, useCallback, useContext, useState, type ReactNode } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../api/client'
import type { Cart, PublicSettings, User } from '../api/types'

// ---------------------------------------------------------------- toasts
type Toast = { id: number; message: string; kind: 'info' | 'error' }
const ToastCtx = createContext<(message: string, kind?: Toast['kind']) => void>(() => {})

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const push = useCallback((message: string, kind: Toast['kind'] = 'info') => {
    const id = Date.now() + Math.random()
    setToasts((t) => [...t.slice(-2), { id, message, kind }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3500)
  }, [])
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toast-wrap" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.kind === 'error' ? 'toast-error' : ''}`}>
            <span>{t.message}</span>
            <button className="btn-ghost" style={{ color: '#fff', background: 'none', border: 0, cursor: 'pointer' }}
              aria-label="Dismiss" onClick={() => setToasts((x) => x.filter((y) => y.id !== t.id))}>×</button>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  )
}

export const useToast = () => useContext(ToastCtx)

// ---------------------------------------------------------------- auth
export function useAuth() {
  const qc = useQueryClient()
  const me = useQuery({ queryKey: ['me'], queryFn: () => api<User | null>('/auth/me'), staleTime: 60_000 })
  const refresh = async () => {
    await qc.invalidateQueries({ queryKey: ['me'] })
    await qc.invalidateQueries({ queryKey: ['cart'] })
  }
  const logout = useMutation({
    mutationFn: () => api('/auth/logout', { method: 'POST' }),
    onSuccess: () => {
      qc.setQueryData(['me'], null)
      qc.removeQueries({ queryKey: ['admin'] })
      qc.removeQueries({ queryKey: ['my-orders'] })
      qc.invalidateQueries({ queryKey: ['cart'] })
    },
  })
  return { user: me.data ?? null, loading: me.isLoading, refresh, logout: logout.mutateAsync }
}

// ---------------------------------------------------------------- settings
export function useStoreSettings() {
  return useQuery({ queryKey: ['settings'], queryFn: () => api<PublicSettings>('/settings/public'), staleTime: 300_000 })
}

// ---------------------------------------------------------------- cart
export function useCart() {
  const qc = useQueryClient()
  const toast = useToast()
  const cart = useQuery({ queryKey: ['cart'], queryFn: () => api<Cart>('/cart') })
  const set = (c: Cart) => qc.setQueryData(['cart'], c)
  const onError = (e: Error) => toast(e.message, 'error')

  const add = useMutation({
    mutationFn: (v: { variant_id: number; quantity: number }) => api<Cart>('/cart/items', { method: 'POST', body: v }),
    onSuccess: set,
    onError,
  })
  const update = useMutation({
    mutationFn: (v: { variant_id: number; quantity: number }) =>
      api<Cart>(`/cart/items/${v.variant_id}`, { method: 'PATCH', body: { quantity: v.quantity } }),
    onSuccess: set,
    onError,
  })
  const remove = useMutation({
    mutationFn: (variantId: number) => api<Cart>(`/cart/items/${variantId}`, { method: 'DELETE' }),
    onSuccess: set,
    onError,
  })
  const applyCoupon = useMutation({
    mutationFn: (code: string) => api<Cart>('/cart/coupon', { method: 'POST', body: { code } }),
    onSuccess: set,
  })
  const removeCoupon = useMutation({
    mutationFn: () => api<Cart>('/cart/coupon', { method: 'DELETE' }),
    onSuccess: set,
    onError,
  })
  const setPincode = useMutation({
    mutationFn: (pin: string) => api<Cart>(`/cart/pincode/${pin}`, { method: 'PUT' }),
    onSuccess: set,
  })
  return { cart: cart.data, query: cart, add, update, remove, applyCoupon, removeCoupon, setPincode }
}
