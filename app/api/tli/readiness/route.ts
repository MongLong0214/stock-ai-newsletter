import { unstable_cache } from 'next/cache'
import { getServerSupabaseClient } from '@/lib/supabase/server-client'
import { apiSuccess, handleApiError, placeholderResponse } from '@/lib/tli/api-utils'
import { loadReadiness } from './load-readiness'

// 선택한 테마마다 검증 원장을 다시 읽지 않는다. 반환할 공개 집계만 캐시한다.
const readSummary = unstable_cache(
  () => loadReadiness(getServerSupabaseClient()),
  ['tli-readiness-origin-v2-1'],
  { revalidate: 1800 },
)

export async function GET() {
  const placeholder = placeholderResponse(null)
  if (placeholder) return placeholder
  try {
    return apiSuccess(await readSummary(), undefined, 'short')
  } catch (error) {
    return handleApiError(error, '전망 검증 현황을 불러오지 못했습니다.')
  }
}

export const preferredRegion = 'sin1'
