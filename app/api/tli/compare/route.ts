import { weightedFactors } from '@/lib/tli/comparison-insights'
import { supabase } from '@/lib/supabase'
import { fetchAllRows } from '@/lib/supabase/paginate'
import { apiSuccess, apiError, handleApiError, placeholderResponse, UUID_RE } from '@/lib/tli/api-utils'
import { getKSTDateString } from '@/lib/tli/date-utils'
import {
  buildCatalog, MAX_COMPARE_THEMES, offsetDate, stockMemberships, type StockMembership,
} from '@/lib/tli/theme-comparison'

export async function GET(request: Request) {
  try {
    const idsParam = new URL(request.url).searchParams.get('ids')
    if (!idsParam) return apiError('ids 파라미터가 필요합니다.', 400)

    const warnings: string[] = []
    const validIds = new Set<string>()
    for (const id of idsParam.split(',').map(s => s.trim()).filter(Boolean)) {
      if (UUID_RE.test(id)) validIds.add(id.toLowerCase())
      else warnings.push(`Invalid UUID format: ${id}`)
    }
    if (validIds.size < 2) return apiError('서로 다른 테마 ID가 최소 2개 필요합니다.', 400)
    if (validIds.size > MAX_COMPARE_THEMES) return apiError('최대 5개까지 비교할 수 있습니다.', 400)

    const through = getKSTDateString()
    const empty = { through, themes: [], pairwiseSimilarity: [], overlappingStocks: [], commonStocks: [], warnings }
    const placeholder = placeholderResponse(empty)
    if (placeholder) return placeholder

    const { data: themes, error } = await supabase.from('themes').select('id, name, name_en')
      .in('id', [...validIds]).eq('is_active', true)
    if (error) throw error
    const byId = new Map((themes ?? []).map(t => [t.id, t]))
    const activeIds = [...validIds].filter(id => byId.has(id))
    for (const id of validIds) {
      if (!byId.has(id)) warnings.push(`Theme ${id} not found`)
    }
    if (activeIds.length < 2) return apiSuccess(empty, undefined, 'medium')

    // 테마별 날짜가 다르므로 전체 행 수를 잘라 최신 점수를 추정하지 않는다.
    // UNIQUE(theme_id, calculated_at) → 최대 5 × 33행. 최근 이틀 전 집계의 30일 전 비교까지 포함.
    const [scores, stocks] = await Promise.all([
      supabase.from('lifecycle_scores')
        .select(`
          theme_id, score, raw_score, stage, is_reigniting, calculated_at,
          weights:components->weights, interest_score:components->interest_score,
          news_momentum:components->news_momentum, volatility_score:components->volatility_score,
          activity_score:components->activity_score
        `)
        .in('theme_id', activeIds)
        .gte('calculated_at', offsetDate(through, -32)).lte('calculated_at', through)
        .order('calculated_at'),
      fetchAllRows<StockMembership>((from, to) =>
        supabase.from('theme_stocks').select('theme_id, symbol, name')
          .in('theme_id', activeIds).eq('is_active', true).order('id').range(from, to)),
    ])
    if (scores.error) throw scores.error
    const catalog = buildCatalog(activeIds.map(id => byId.get(id)!), stocks)
    const historyStart = offsetDate(through, -29)
    const sevenDays = offsetDate(through, -6)
    const results = catalog.themes.map(({ id, name, nameEn }) => {
      const all = (scores.data ?? []).filter(row => row.theme_id === id && Number.isFinite(row.score))
      const rows = all.filter(row => row.calculated_at >= historyStart)
      const prior = all.filter(row => row.calculated_at < historyStart).map(row => ({ date: row.calculated_at, score: row.score }))
      const latest = rows.at(-1)
      // 항목 합계는 보정 전 점수다. 공개 순위와 과거 변화에는 저장된 종합점수를 유지한다.
      const factors = latest ? weightedFactors(latest, latest.raw_score) : undefined
      const history = rows.map(row => ({ date: row.calculated_at, score: row.score }))
      return {
        id, name, nameEn, history, prior,
        factors,
        adjustment: factors && latest ? latest.score - latest.raw_score : undefined,
        asOf: latest?.calculated_at ?? null,
        score: latest?.score ?? null,
        stage: latest?.stage ?? null,
        isReigniting: latest?.is_reigniting ?? false,
        sparkline: history.filter(p => p.date >= sevenDays).map(p => Math.round(p.score)),
      }
    })
    const members = stockMemberships(catalog.themes, catalog.stocks)
    const overlappingStocks = members.filter(s => s.indexes.length >= 2).map(({ symbol, name }) => ({ symbol, name }))
    const commonStocks = members.filter(s => s.indexes.length === activeIds.length).map(({ symbol, name }) => ({ symbol, name }))
    // 기존 클라이언트 응답 구조 유지. 폐기된 과거 사례 점수를 재노출하지 않는다.
    const pairwiseSimilarity = activeIds.flatMap((themeA, i) =>
      activeIds.slice(i + 1).map(themeB => ({ themeA, themeB, similarity: null })))
    return apiSuccess({
      through, themes: results, pairwiseSimilarity, overlappingStocks, commonStocks, warnings,
    }, undefined, 'short')
  } catch (error) {
    return handleApiError(error, '테마 비교 데이터를 불러오지 못했습니다.')
  }
}

export const runtime = 'nodejs'
export const preferredRegion = 'sin1'
