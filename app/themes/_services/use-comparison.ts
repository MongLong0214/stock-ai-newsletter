'use client'

import { useQuery } from '@tanstack/react-query'
import type { ComparisonCatalog, ComparisonData } from '@/lib/tli/theme-comparison'
import type { VerificationStatus } from '@/lib/tli/verification-status'

async function fetchData<T>(url: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(url, { signal })
  if (!response.ok) throw new Error('데이터를 불러오지 못했습니다.')
  const result = await response.json()
  if (!result.success) throw new Error('데이터를 확인할 수 없습니다.')
  return result.data
}

const staleTime = 5 * 60 * 1000

export function useComparisonCatalog() {
  return useQuery({
    queryKey: ['tli', 'compare', 'catalog'],
    queryFn: ({ signal }) => fetchData<ComparisonCatalog>('/api/tli/compare/catalog', signal),
    staleTime,
    retry: 1,
  })
}

export function useComparison(ids: string[]) {
  return useQuery({
    queryKey: ['tli', 'compare', 'history', ids],
    queryFn: ({ signal }) => fetchData<ComparisonData>(`/api/tli/compare?ids=${ids.join(',')}`, signal),
    enabled: ids.length >= 2,
    staleTime,
    retry: 1,
  })
}

export function useVerificationStatus() {
  return useQuery({
    queryKey: ['tli', 'verification-status'],
    queryFn: ({ signal }) => fetchData<VerificationStatus | null>('/api/tli/readiness', signal),
    staleTime,
    retry: 1,
  })
}
