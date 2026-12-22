import { useQuery } from '@tanstack/react-query'
import { api } from '../../api/client'
import type { AdminCategory } from '../../api/types'

export function useAdminCategories() {
  return useQuery({ queryKey: ['admin', 'categories'], queryFn: () => api<AdminCategory[]>('/admin/categories') })
}

/** Flatten categories into display order (parents followed by their children) with depth. */
export function categoryTree(cats: AdminCategory[]): { cat: AdminCategory; depth: number }[] {
  const byParent = new Map<number | null, AdminCategory[]>()
  for (const c of cats) {
    const key = c.parent_id && cats.some((x) => x.id === c.parent_id) ? c.parent_id : null
    byParent.set(key, [...(byParent.get(key) ?? []), c])
  }
  const out: { cat: AdminCategory; depth: number }[] = []
  const seen = new Set<number>()
  const walk = (parent: number | null, depth: number) => {
    for (const c of byParent.get(parent) ?? []) {
      if (seen.has(c.id)) continue
      seen.add(c.id)
      out.push({ cat: c, depth })
      walk(c.id, depth + 1)
    }
  }
  walk(null, 0)
  return out
}

export function indentLabel(name: string, depth: number): string {
  return depth ? `${'\u00a0\u00a0'.repeat(depth)}└ ${name}` : name
}
