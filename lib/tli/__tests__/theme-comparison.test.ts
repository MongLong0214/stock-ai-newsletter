import { describe, expect, it } from 'vitest'
import { alignScores, buildCatalog, stockMemberships, themeChoices, type ComparisonSeries } from '../theme-comparison'

const catalog = buildCatalog([
  { id: 'a', name: '전지', name_en: 'Battery' },
  { id: 'b', name: '소재', name_en: null },
  { id: 'c', name: '반도체', name_en: null },
  { id: 'd', name: '통신', name_en: null },
], [
  { theme_id: 'a', symbol: '001', name: '가' },
  { theme_id: 'a', symbol: '001', name: '가' },
  { theme_id: 'a', symbol: '002', name: '나전자' },
  { theme_id: 'b', symbol: '001', name: '가' },
  { theme_id: 'b', symbol: '002', name: '나전자' },
  { theme_id: 'c', symbol: '001', name: '가' },
  { theme_id: 'c', symbol: '003', name: '가' },
  { theme_id: 'retired', symbol: '004', name: '종료' },
])

describe('현재 구성 종목 비교', () => {
  it('종목 코드 기준 중복 제거, 동명 종목 구분, 비활성 테마 제외', () => {
    expect(catalog.stocks).not.toHaveProperty('004')
    expect(stockMemberships(catalog.themes.slice(0, 3), catalog.stocks)).toEqual([
      { symbol: '001', name: '가', indexes: [0, 1, 2] },
      { symbol: '002', name: '나전자', indexes: [0, 1] },
      { symbol: '003', name: '가', indexes: [2] },
    ])
  })

  it('공통 종목 수 순서와 테마명, 영문명, 종목명, 코드 검색', () => {
    expect(themeChoices(catalog, catalog.themes[0], '', true).map(c => [c.theme.id, c.shared])).toEqual([['b', 2], ['c', 1]])
    for (const [q, ids] of [['전 지', 'a'], ['batterY', 'a'], ['나 전자', 'ba'], ['003', 'c'], ['통신', 'd']]) {
      expect(themeChoices(catalog, undefined, q, false).map(c => c.theme.id).join('')).toBe(ids)
    }
  })

  it('실제 날짜에만 점수를 두고 0점과 결측을 구분한다', () => {
    const base: ComparisonSeries = { id: 'a', history: [], score: null, stage: null, asOf: null, isReigniting: false }
    const rows = alignScores([
      { ...base, history: [{ date: '2026-12-31', score: 0 }, { date: '2027-01-02', score: 14 }] },
      { ...base, id: 'b', history: [{ date: '2027-01-01', score: 12 }] },
    ], '2027-01-02', 7)
    expect(rows).toHaveLength(7)
    expect(rows.slice(-3)).toEqual([
      { date: '2026-12-31', values: [0, null] },
      { date: '2027-01-01', values: [null, 12] },
      { date: '2027-01-02', values: [14, null] },
    ])
    expect(alignScores([base], '2024-03-01', 30)[28]).toEqual({ date: '2024-02-29', values: [null] })
  })
})
