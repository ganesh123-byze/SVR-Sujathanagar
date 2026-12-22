import { useQuery } from '@tanstack/react-query'
import { api } from '../../api/client'
import type { Analytics, Dashboard, ProductAnalytics } from '../../api/types'

export function useDashboard(days = 30) {
  return useQuery({
    queryKey: ['admin', 'dashboard', days],
    queryFn: () => api<Dashboard>(`/admin/dashboard?days=${days}`),
    refetchInterval: 60_000,
  })
}

export function useAnalytics(days: number) {
  return useQuery({
    queryKey: ['admin', 'analytics', days],
    queryFn: () => api<Analytics>(`/admin/analytics?days=${days}`),
    refetchInterval: 120_000,
  })
}

export function useProductAnalytics(days: number) {
  return useQuery({
    queryKey: ['admin', 'analytics', 'products', days],
    queryFn: () => api<ProductAnalytics>(`/admin/analytics/products?days=${days}`),
    refetchInterval: 120_000,
  })
}
