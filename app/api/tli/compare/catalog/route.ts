import { supabase } from '@/lib/supabase'
import { fetchAllRows } from '@/lib/supabase/paginate'
import { apiSuccess, handleApiError, placeholderResponse } from '@/lib/tli/api-utils'
import { buildCatalog, type StockMembership } from '@/lib/tli/theme-comparison'

export async function GET() {
  const placeholder = placeholderResponse({ themes: [], stocks: {} })
  if (placeholder) return placeholder

  try {
    const [themes, stocks] = await Promise.all([
      fetchAllRows<{ id: string; name: string; name_en: string | null }>((from, to) =>
        supabase.from('themes').select('id, name, name_en')
          .eq('is_active', true).order('id').range(from, to)),
      fetchAllRows<StockMembership>((from, to) =>
        supabase.from('theme_stocks').select('theme_id, symbol, name')
          .eq('is_active', true).order('id').range(from, to)),
    ])
    return apiSuccess(buildCatalog(themes, stocks), undefined, 'medium')
  } catch (error) {
    return handleApiError(error, '비교할 테마 목록을 불러오지 못했습니다.')
  }
}
export const preferredRegion = 'sin1'
