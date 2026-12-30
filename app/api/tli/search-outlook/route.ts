import { unstable_cache } from 'next/cache'
import { getServerSupabaseClient } from '@/lib/supabase/server-client'
import { apiError, apiSuccess, handleApiError, placeholderResponse, UUID_RE } from '@/lib/tli/api-utils'
import { getKSTDateString } from '@/lib/tli/date-utils'
import { loadBoard, loadModel, loadWeek, outlookBaseDate } from './load-outlook'

// Only the requested estimate leaves the server. All themes share the same fit.
// Keep cache reads independent. Nested unstable_cache calls skip the inner cache.
const readModel = unstable_cache(
  (date: string) => {
    const client = getServerSupabaseClient()
    return loadModel(client, date, origin => loadWeek(client, origin))
  },
  ['tli-search-fit-v2'], { revalidate: 21600 },
)
const readBoard = unstable_cache(
  (date: string, model: Parameters<typeof loadBoard>[2]) => loadBoard(getServerSupabaseClient(), date, model),
  ['tli-search-board-v2'], { revalidate: 300 },
)

export async function GET(request: Request) {
  const theme = new URL(request.url).searchParams.get('themeId')?.toLowerCase()
  if (!theme || !UUID_RE.test(theme)) return apiError('테마 식별자를 확인해 주세요.', 400)
  const placeholder = placeholderResponse(null)
  if (placeholder) return placeholder
  try {
    const date = outlookBaseDate(getKSTDateString(), Date.now())
    const model = await readModel(date)
    if (!model) return apiSuccess(null, { reason: 'quality' }, 'short')
    const board = await readBoard(date, model)
    return apiSuccess(board[theme] ?? null, undefined, 'short')
  } catch (error) {
    return handleApiError(error, '검색 관심도 전망을 불러오지 못했습니다.')
  }
}

export const preferredRegion = 'sin1'
