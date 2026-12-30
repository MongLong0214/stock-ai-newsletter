import type { AttentionMetric } from '@/lib/tli/attention-brief'
/**
 * 테마 상세 데이터 병렬 배치 쿼리 — Supabase 8개 쿼리 동시 실행
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import { isTableNotFound } from '@/lib/tli/api-utils'
import { fetchPublishedComparisonRowsV4 } from './comparison-v4-reader'

interface FetchThemeDataParams {
  id: string
  thirtyDaysAgo: string
  interestFrom?: string
  /** 내부 연구용 명시적 요청에서만 과거 후보를 읽는다. */
  includeResearchComparisons?: boolean
  /** SSR은 service-role을 넘긴다. 기본값은 API 라우트가 쓰던 anon 클라이언트. */
  client?: SupabaseClient
}

export const COMPARISON_FETCH_LIMIT = 12
interface SupabaseRes<T> {
  data: T[] | null
  error: { code?: string; message?: string } | null
}

export function isNonCriticalComparisonDetailError(
  error: { code?: string; message?: string } | null,
) {
  return error?.code === 'CERTIFICATION_REQUIRED'
}

interface ThemeDetailCriticalFetchInput {
  latestScoreRes: SupabaseRes<unknown>
  scoresRes: SupabaseRes<unknown>
  stocksRes: SupabaseRes<unknown>
  comparisonsRes: SupabaseRes<unknown>
  newsRes: SupabaseRes<unknown>
  interestRes: SupabaseRes<unknown>
  newsArticlesRes: SupabaseRes<unknown>
  keywordsRes: SupabaseRes<unknown>
  stockCount?: number
  newsArticleCount?: number
  stockCountError?: { code?: string; message?: string } | null
  newsArticleCountError?: { code?: string; message?: string } | null
}

interface ScoreRow {
  score: number
  stage: string
  is_reigniting: boolean
  calculated_at: string
  components: unknown
}

interface StockRow {
  symbol: string
  name: string
  market: string
  current_price: number | null
  price_change_pct: number | null
  volume: number | null
}

export interface FetchThemeDataResult {
  latestScoreRes: SupabaseRes<ScoreRow>
  scoresRes: SupabaseRes<ScoreRow>
  stocksRes: SupabaseRes<StockRow>
  comparisonsRes: SupabaseRes<{ id: string; past_theme_id: string; similarity_score: number; current_day: number; past_peak_day: number; past_total_days: number; message: string | null; feature_sim: number | null; curve_sim: number | null; keyword_sim: number | null; past_peak_score: number | null; past_final_stage: string | null; past_decline_days: number | null }>
  newsRes: SupabaseRes<{ time: string; article_count: number }>
  interestRes: SupabaseRes<AttentionMetric>
  newsArticlesRes: SupabaseRes<{ title: string; link: string; source: string | null; pub_date: string }>
  keywordsRes: SupabaseRes<{ keyword: string }>
  stockCount: number
  newsArticleCount: number
}

export function shouldFallbackThemeStocksMetricsQuery(error: { code?: string; message?: string } | null) {
  if (!error) return false
  const message = (error.message || '').toLowerCase()
  if (error.code === '42703') return true
  return (
    message.includes('column')
    && message.includes('does not exist')
    && (
      message.includes('current_price')
      || message.includes('price_change_pct')
      || message.includes('volume')
    )
  )
}

export function findCriticalThemeDetailError(input: ThemeDetailCriticalFetchInput) {
  const candidates = [
    input.latestScoreRes.error,
    input.scoresRes.error,
    input.stocksRes.error,
    isNonCriticalComparisonDetailError(input.comparisonsRes.error)
      ? null
      : input.comparisonsRes.error,
    input.newsRes.error,
    input.interestRes.error,
    input.keywordsRes.error,
    input.stockCountError,
    input.newsArticleCountError && !isTableNotFound(input.newsArticleCountError)
      ? input.newsArticleCountError
      : null,
    input.newsArticlesRes.error && !isTableNotFound(input.newsArticlesRes.error)
      ? input.newsArticlesRes.error
      : null,
  ]

  return candidates.find((error): error is { code?: string; message?: string } => error != null) ?? null
}

/**
 * 병렬 배치 쿼리 8개 실행
 */
export async function fetchThemeData(
  params: FetchThemeDataParams,
): Promise<FetchThemeDataResult> {
  const { id, thirtyDaysAgo, client = supabase } = params

  const comparisonsPromise = params.includeResearchComparisons
    ? fetchPublishedComparisonRowsV4(id)
    : Promise.resolve<FetchThemeDataResult['comparisonsRes']>({ data: [], error: null })

  const [latestScoreRes, scoresRes, stocksRes, comparisonsRes, newsRes, interestRes, newsArticlesRes, keywordsRes, stockCountRes, newsArticleCountRes] =
    await Promise.all([
      // 최신 점수 1건 (날짜 제한 없음 - 배치 지연 시에도 유실 방지)
      client
        .from('lifecycle_scores')
        .select('score, stage, is_reigniting, calculated_at, components')
        .eq('theme_id', id)
        .order('calculated_at', { ascending: false })
        .limit(1),
      // 30일 lifecycle_scores (곡선 + change 계산용)
      client
        .from('lifecycle_scores')
        .select('score, stage, is_reigniting, calculated_at, components')
        .eq('theme_id', id)
        .gte('calculated_at', thirtyDaysAgo)
        .order('calculated_at', { ascending: true }),
      // 관련 종목 (가격/거래량 포함 — 컬럼 미존재 시 fallback)
      client
        .from('theme_stocks')
        .select('symbol, name, market, current_price, price_change_pct, volume')
        .eq('theme_id', id)
        .eq('is_active', true)
        .order('relevance', { ascending: false })
        .then(async (res) => {
          if (res.error && shouldFallbackThemeStocksMetricsQuery(res.error)) {
            const fallback = await client
              .from('theme_stocks')
              .select('symbol, name, market')
              .eq('theme_id', id)
              .eq('is_active', true)
              .order('relevance', { ascending: false })
            return {
              ...fallback,
              data: (fallback.data || []).map((s) => ({
                ...s,
                current_price: null,
                price_change_pct: null,
                volume: null,
              })),
            }
          }
          return res
        }),
      // 유사 테마 비교 (v4 reader)
      comparisonsPromise,
      // 뉴스 시계열 (30일)
      client
        .from('news_metrics')
        .select('time, article_count')
        .eq('theme_id', id)
        .gte('time', thirtyDaysAgo)
        .order('time', { ascending: true }),
      // 30일 차트와 같은 테마의 과거 관측 횟수를 한 번에 읽는다.
      client
        .from('interest_metrics')
        .select('time, normalized, anchor_scaled_value')
        .eq('theme_id', id)
        .eq('source', 'naver_datalab')
        .gte('time', params.interestFrom ?? thirtyDaysAgo)
        .order('time', { ascending: true }),
      // 최근 뉴스 기사 (최신 50건) — 테이블 미존재 시 graceful fallback
      client
        .from('theme_news_articles')
        .select('title, link, source, pub_date')
        .eq('theme_id', id)
        .order('pub_date', { ascending: false })
        .limit(50),
      // 키워드 목록
      client
        .from('theme_keywords')
        .select('keyword')
        .eq('theme_id', id)
        .order('keyword', { ascending: true }),
      // 종목 총 수 (head: true로 카운트만 가져옴)
      client
        .from('theme_stocks')
        .select('*', { count: 'exact', head: true })
        .eq('theme_id', id)
        .eq('is_active', true),
      // 뉴스 기사 총 수
      client
        .from('theme_news_articles')
        .select('*', { count: 'exact', head: true })
        .eq('theme_id', id),
    ])

  const criticalError = findCriticalThemeDetailError({
    latestScoreRes,
    scoresRes,
    stocksRes,
    comparisonsRes,
    newsRes,
    interestRes,
    newsArticlesRes,
    keywordsRes,
    stockCountError: stockCountRes.error,
    newsArticleCountError: newsArticleCountRes.error,
  })

  if (isNonCriticalComparisonDetailError(comparisonsRes.error)) {
    console.warn(
      `[TLI API] comparison detail degraded for ${id}: ${comparisonsRes.error?.message ?? comparisonsRes.error?.code ?? 'unknown comparison serving error'}`,
    )
  }

  if (criticalError) {
    throw new Error(criticalError.message || 'theme detail batch fetch failed')
  }

  return {
    latestScoreRes,
    scoresRes,
    stocksRes,
    comparisonsRes,
    newsRes,
    interestRes,
    newsArticlesRes,
    keywordsRes,
    stockCount: stockCountRes.count ?? 0,
    newsArticleCount: newsArticleCountRes.count ?? 0,
  }
}
