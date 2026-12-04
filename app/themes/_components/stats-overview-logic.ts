import type { ThemeRanking } from '@/lib/tli/types'

type RankingPools = Pick<ThemeRanking, 'emerging' | 'growth' | 'peak' | 'decline' | 'reigniting'>

/** 화면에 노출되는 테마들의 관련주 평균 등락률(%) 평균. 값이 하나도 없으면 null. */
export function averageThemeStockChange(pools: RankingPools): number | null {
  const changes = [...pools.emerging, ...pools.growth, ...pools.peak, ...pools.decline, ...pools.reigniting]
    .map((theme) => theme.avgStockChange)
    .filter((change): change is number => typeof change === 'number' && Number.isFinite(change))

  if (changes.length === 0) return null
  return changes.reduce((sum, change) => sum + change, 0) / changes.length
}
