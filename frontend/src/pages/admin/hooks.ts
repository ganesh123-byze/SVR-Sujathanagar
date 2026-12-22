import { useQuery } from '@tanstack/react-query'
import { api } from '../../api/client'
import type { Dashboard } from '../../api/types'

export function useDashboard(days = 30) {
  return useQuery({
    queryKey: ['admin', 'dashboard', days],
    queryFn: () => api<Dashboard>(`/admin/dashboard?days=${days}`),
    refetchInterval: 60_000,
  })
}
