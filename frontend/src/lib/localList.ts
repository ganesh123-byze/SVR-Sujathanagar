import { useSyncExternalStore } from 'react'
import type { ProductCard } from '../api/types'

/**
 * Small browser-side list of products (wishlist, recently viewed), kept in localStorage and shared
 * between components. Cards are stored as snapshots, so price and stock are re-checked when the
 * shopper opens the product page.
 */
function createStore(key: string, max: number) {
  const listeners = new Set<() => void>()
  const read = (): ProductCard[] => {
    try {
      const v = JSON.parse(localStorage.getItem(key) ?? '[]')
      return Array.isArray(v) ? v : []
    } catch {
      return []
    }
  }
  let cache = read()
  const write = (items: ProductCard[]) => {
    cache = items.slice(0, max)
    try { localStorage.setItem(key, JSON.stringify(cache)) } catch { /* private mode: keep in memory only */ }
    listeners.forEach((l) => l())
  }
  window.addEventListener('storage', (e) => { if (e.key === key) { cache = read(); listeners.forEach((l) => l()) } })
  return {
    subscribe: (l: () => void) => { listeners.add(l); return () => listeners.delete(l) },
    get: () => cache,
    add: (p: ProductCard) => write([p, ...cache.filter((x) => x.id !== p.id)]),
    remove: (id: number) => write(cache.filter((x) => x.id !== id)),
    clear: () => write([]),
  }
}

const wishlist = createStore('svr.wishlist', 60)
const recent = createStore('svr.recent', 12)

export function useWishlist() {
  const items = useSyncExternalStore(wishlist.subscribe, wishlist.get)
  return {
    items,
    has: (id: number) => items.some((p) => p.id === id),
    toggle: (p: ProductCard) => (items.some((x) => x.id === p.id) ? wishlist.remove(p.id) : wishlist.add(p)),
    remove: wishlist.remove,
  }
}

export function useRecentlyViewed() {
  const items = useSyncExternalStore(recent.subscribe, recent.get)
  return { items, record: recent.add }
}
