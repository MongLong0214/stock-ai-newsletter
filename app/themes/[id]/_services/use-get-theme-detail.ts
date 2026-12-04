import { useQuery } from '@tanstack/react-query'
import type { ThemeDetail } from '@/lib/tli/types'
import { getThemeDetail } from '../_apis'

/** 테마 상세 데이터 조회 훅 (SSR initialData가 있으면 첫 화면을 바로 그린다) */
export function useGetThemeDetail(id: string, initialData?: ThemeDetail) {
  return useQuery({
    queryKey: ['tli', 'theme', id],
    queryFn: () => getThemeDetail(id),
    enabled: !!id,
    initialData,
    initialDataUpdatedAt: initialData ? Date.now() : undefined,
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
  })
}
