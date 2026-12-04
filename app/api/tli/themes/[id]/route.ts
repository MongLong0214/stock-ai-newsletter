import { NextRequest } from 'next/server'
import { apiError, apiSuccess, handleApiError, placeholderResponse, UUID_RE } from '@/lib/tli/api-utils'
import { loadThemeDetail } from './load-theme-detail'

// 특정 테마의 상세 정보 조회 (배치 쿼리 최적화)
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // placeholder 환경 처리
    const placeholder = placeholderResponse<null>(null)
    if (placeholder) return placeholder

    const { id } = await params

    // UUID 검증
    if (!UUID_RE.test(id)) {
      return apiError('잘못된 테마 ID 형식입니다.', 400)
    }

    const result = await loadThemeDetail(id)
    if (!result) {
      return apiError('테마를 찾을 수 없습니다.', 404)
    }

    return apiSuccess(result)
  } catch (error) {
    return handleApiError(error, '테마 상세 정보를 불러오는데 실패했습니다.')
  }
}

export const runtime = 'nodejs'
// Supabase DB가 싱가포르(sin1)라 함수를 같은 리전에 둔다 — 콜드 생성 시 다단계 쿼리의
// 함수↔DB 왕복 지연을 최소화(iad1 미국이면 왕복 ~250ms×수십회 = 6~10초 → sin1 ~5ms).
export const preferredRegion = 'sin1'
