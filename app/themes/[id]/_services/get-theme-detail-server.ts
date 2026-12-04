import { isSupabasePlaceholder } from '@/lib/supabase'
import { getServerSupabaseClient } from '@/lib/supabase/server-client'
import { loadThemeDetail } from '@/app/api/tli/themes/[id]/load-theme-detail'
import type { ThemeDetail } from '@/lib/tli/types'

/**
 * 테마 상세 SSR 데이터 (API 라우트 경유 없이 직접 Supabase 호출).
 * 실패하면 undefined를 돌려 예전처럼 클라이언트 조회로 넘긴다 — 페이지 자체는 깨지지 않는다.
 */
export async function getThemeDetailServer(id: string): Promise<ThemeDetail | undefined> {
  if (isSupabasePlaceholder) return undefined

  try {
    // service-role: anon은 theme_news_articles 같은 대용량 테이블의 RLS 평가로 statement_timeout에 걸린 전례가 있다
    return (await loadThemeDetail(id, getServerSupabaseClient())) ?? undefined
  } catch (error: unknown) {
    console.error('[TLI] theme detail SSR load failed:', {
      id,
      error: error instanceof Error ? error.message : String(error),
    })
    return undefined
  }
}
