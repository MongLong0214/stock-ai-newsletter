import type { SupabaseClient } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import { isTableNotFound } from '@/lib/tli/api-utils'
import { getKSTDateString } from '@/lib/tli/date-utils'
import type { ThemeDetail } from '@/lib/tli/types'
import { fetchThemeData, findCriticalThemeDetailError } from './fetch-theme-data'
import { attentionBrief, attentionStart } from '@/lib/tli/attention-brief'
import { offsetDate } from '@/lib/tli/theme-comparison'
import { buildThemeDetailResponse } from './build-response'

/**
 * 테마 상세 응답 조립. API 라우트와 테마 상세 SSR이 같은 데이터를 내도록 한 곳에 둔다.
 * 테마가 없으면 null, 조회 실패는 throw.
 */
export async function loadThemeDetail(
  id: string,
  client: SupabaseClient = supabase,
): Promise<ThemeDetail | null> {
  // 1) 테마 기본 정보 (first_spike_date 포함)
  const { data: theme, error: themeError } = await client
    .from('themes')
    .select('id, name, name_en, description, first_spike_date, keyword_epoch')
    .eq('id', id)
    .eq('is_active', true)
    .maybeSingle()

  if (themeError) {
    if (isTableNotFound(themeError)) {
      console.warn('[TLI API] TLI tables not found')
      return null
    }
    throw themeError
  }

  if (!theme) return null

  const today = getKSTDateString()
  const thirtyDaysAgo = offsetDate(today, -30)

  // 2) 병렬 배치 쿼리 (keywords 포함)
  const {
    latestScoreRes,
    scoresRes,
    stocksRes,
    comparisonsRes,
    newsRes,
    interestRes,
    newsArticlesRes,
    keywordsRes,
    stockCount,
    newsArticleCount,
  } = await fetchThemeData({
    id,
    thirtyDaysAgo,
    interestFrom: attentionStart(today),
    client,
  })

  const criticalError = findCriticalThemeDetailError({
    latestScoreRes,
    scoresRes,
    stocksRes,
    comparisonsRes,
    newsRes,
    interestRes,
    newsArticlesRes,
    keywordsRes,
  })
  if (criticalError) {
    throw new Error(criticalError.message || 'theme detail fetch failed')
  }

  const allScores = scoresRes.data || []
  const stocks = stocksRes.data || []
  const newsList = newsRes.data || []
  const metrics = interestRes.data ?? []
  const interestList = metrics.flatMap(({ time, normalized }) =>
    time >= thirtyDaysAgo && time < today && normalized != null && Number.isFinite(normalized)
      && normalized >= 0 && normalized <= 100 ? [{ time, normalized }] : [])
  // theme_news_articles 테이블 미존재 시 빈 배열 (42P01 graceful fallback)
  const newsArticles = (newsArticlesRes.error && isTableNotFound(newsArticlesRes.error))
    ? []
    : (newsArticlesRes.data || [])
  const keywords = (keywordsRes.data || []).map(k => k.keyword)

  // --- 점수 파싱 ---

  // 최신 점수: 날짜 제한 없는 별도 쿼리 결과 사용 (30일 윈도우 밖이어도 유실 방지)
  const latestScoreData = latestScoreRes.data || []
  const latestScore = latestScoreData.length > 0 ? latestScoreData[0] : null

  // 배치 시각이 아닌 최신 관측일을 기준으로 같은 간격의 점수만 비교한다.
  const observed = latestScore?.calculated_at?.slice(0, 10)
  const atOffset = (days: number) => observed
    ? allScores.find(row => row.calculated_at.slice(0, 10) === offsetDate(observed, days)) ?? null
    : null
  const dayAgoScore = atOffset(-1)
  const weekAgoScore = atOffset(-7)

  // --- 최종 응답 조합 ---

  const detail = buildThemeDetailResponse({
    theme,
    latestScore,
    dayAgoScore,
    weekAgoScore,
    stockCount,
    stocks,
    newsCount: newsArticleCount,
    newsArticles,
    keywords,
    comparisonResults: [],
    allScores,
    newsList,
    interestList,
  })
  return { ...detail, attention: attentionBrief(metrics, today, theme.keyword_epoch) }
}
