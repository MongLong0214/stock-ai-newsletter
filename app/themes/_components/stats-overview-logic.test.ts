import { describe, expect, it } from 'vitest'
import type { ThemeListItem } from '@/lib/tli/types'
import { averageThemeStockChange } from './stats-overview-logic'

const theme = (avgStockChange: number | null | undefined) => ({ avgStockChange }) as ThemeListItem
const pools = (overrides: Partial<Record<'emerging' | 'growth' | 'peak' | 'decline' | 'reigniting', ThemeListItem[]>>) => ({
  emerging: [], growth: [], peak: [], decline: [], reigniting: [], ...overrides,
})

describe('averageThemeStockChange', () => {
  it('노출 테마 전체의 관련주 평균 등락률을 평균한다', () => {
    expect(averageThemeStockChange(pools({ emerging: [theme(3)], peak: [theme(-1)], growth: [theme(1)] }))).toBe(1)
  })

  it('값이 없는 테마는 빼고 계산한다', () => {
    expect(averageThemeStockChange(pools({ growth: [theme(2), theme(null), theme(undefined)] }))).toBe(2)
  })

  it('값이 하나도 없으면 null — 항목을 숨긴다', () => {
    expect(averageThemeStockChange(pools({ growth: [theme(null)] }))).toBeNull()
  })
})
