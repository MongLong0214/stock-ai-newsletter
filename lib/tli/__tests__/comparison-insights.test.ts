import { describe, expect, it } from 'vitest'
import { compareScores, describeComposition, displayNames, resolveSelection, weightedFactors } from '../comparison-insights'
import { stockMemberships, type ComparisonSeries, type ComparisonTheme } from '../theme-comparison'

const theme = (name: string, symbols: string[]): ComparisonTheme => ({ id: name, name, nameEn: null, symbols })
const a = theme('2차전지', ['a', 'b', 'c', 'd'])
const b = theme('2차전지(소재/부품)', ['a', 'c', 'd'])
const c = theme('AI 반도체', ['c', 'e'])
const d = theme('로봇', ['f'])
const e = theme('통신', [])
const catalog = { themes: [d, c, b, a, e], stocks: {} }
const today = '2026-12-29'
const series = (t: ComparisonTheme, score: number | null, old: number | null, asOf = today): ComparisonSeries => ({
  id: t.id, score, asOf: score == null ? null : asOf, stage: null, isReigniting: false,
  history: [
    ...(old == null ? [] : [{ date: '2026-12-22', score: old }]),
    ...(score == null ? [] : [{ date: asOf, score }]),
  ],
})
const scores = (s: ComparisonSeries[], through = '2026-12-30') =>
  compareScores(s.map(r => catalog.themes.find(t => t.id === r.id)!), { themes: s, through, warnings: [] }, 7)
const composition = (...list: ComparisonTheme[]) => describeComposition(list, stockMemberships(list, {}))
const components = {
  interest_score: .5, news_momentum: .6, volatility_score: 0, activity_score: .75,
  weights: { interest: .5, news: .2, volatility: .1, activity: .2 },
  raw: { neverExpose: true },
}

describe('비교 요약', () => {
  it('이름을 충돌 없이 줄이고 괄호 바깥이 같은 두 테마를 뒤섞지 않는다', () => {
    expect(displayNames([a, b])).toEqual(['2차전지', '소재·부품'])
    expect(displayNames([b, c])).toEqual([b.name, c.name])
    expect(new Set(displayNames([a, b, theme('소재·부품', [])])).size).toBe(3)
  })
  it('빈 링크와 단일 테마는 실측 구성으로 짝을 정하고 깨진 공유 링크는 대체하지 않는다', () => {
    expect(resolveSelection(catalog, []).themes).toEqual([a, b])
    expect(resolveSelection(catalog, [c.id]).themes).toEqual([c, a])
    expect(resolveSelection(catalog, [d.id]).themes).toEqual([d])
    expect(resolveSelection(catalog, [b.id, 'invalid']).themes).toEqual([b])
    expect(resolveSelection(catalog, [c.id, a.id, c.id, 'invalid'])).toMatchObject({ themes: [c, a], excluded: 2 })
  })
  it('두 시점의 실제 우위와 순위 역전, 각 테마 변화를 분리한다', () => {
    const s = scores([series(a, 57, 56), series(b, 59, 54)])
    expect(s.headline).toBe('소재·부품이 2점 앞서요')
    expect(s.change).toBe('일주일 새 2차전지를 추월했어요.')
    expect(s.rows.map(r => [r.name, r.delta])).toEqual([['소재·부품', 5], ['2차전지', 1]])
    expect(s.asOf).toBe(today)
  })
  it('같은 점수, 같은 상승, 둘 다 하락, 격차 축소, 0점을 정확하게 설명한다', () => {
    expect(scores([series(a, 0, 0), series(b, 0, 0)]).headline).toContain('동점')
    expect(scores([series(a, 45, 44), series(b, 47, 46)]).change).toContain('나란히 1점')
    expect(scores([series(a, 45, 49), series(b, 47, 52)]).change).toContain('좁혔어요')
    expect(scores([series(a, 45, 49), series(b, 47, 52)]).change).not.toMatch(/상승|올랐/)
    expect(scores([series(a, 25, 25), series(b, 27, 25)]).change).toContain('동점')
    expect(scores([series(a, 26, 25), series(b, 26, 27)]).change).toContain('2점')
  })
  it('세 테마 이상이면 선두와 가장 많이 오른 테마를 구분하고 공동 선두를 지킨다', () => {
    const s = scores([series(a, 57, 56), series(b, 59, 54), series(c, 66, 66)])
    expect(s.headline).toContain('AI 반도체')
    expect(s.headline).toContain('7점')
    expect(s.change).toMatch(/소재·부품.*가장 많이 올랐/)
    expect(s.change).not.toContain('5점')
    expect(scores([series(a, 57, 56), series(b, 59, 54), series(c, 59, 66)]).headline).toContain('공동')
    expect(scores([series(a, 35, 56), series(b, 32, 54), series(c, 47, 66)]).change).not.toMatch(/상승|올랐/)
  })
  it('시점이 다르거나 오래되었으면 순위를 만들지 않고 정확히 7일 전만 사용한다', () => {
    for (const rows of [
      [series(a, 57, 56), series(b, 59, 54, '2026-12-28')],
      [series(a, 57, 56), series(b, null, null)],
      [series(a, 57, 56, '2026-12-18'), series(b, 59, 54, '2026-12-18')],
    ]) {
      const s = scores(rows)
      expect(s.asOf).toBeNull()
      expect(s.change).toBeNull()
      expect(s.headline).not.toMatch(/앞서|선두|동점/)
    }
    expect(scores([series(a, 57, null), series(b, 59, 54)]).change).toBeNull()
  })
  it('보정으로 순위가 바뀐 경우 당일 항목을 종합점수 격차의 원인으로 단정하지 않는다', () => {
    const first = { ...series(a, 52, 50), adjustment: 7, factors: { interest: 20, news: 15, volatility: 0, activity: 10 } }
    const next = { ...series(b, 50, 49), adjustment: -2, factors: { interest: 25, news: 12, volatility: 0, activity: 15 } }
    expect(scores([first, next]).driver).toBeNull()
    expect(scores([first, next]).headline).toContain('2차전지가 2점')
  })
  it('기록된 점수와 일치하는 정상 가중치만 계산하고 내부 계산 자료를 제거한다', () => {
    expect(weightedFactors(components, 52)).toEqual({ interest: 25, news: 12, volatility: 0, activity: 15 })
    expect(weightedFactors(components, 51)).toBeUndefined()
    for (const bad of [null, {}, { ...components, weights: { ...components.weights, volatility: .3 } },
      { ...components, activity_score: NaN }, { ...components, interest_score: '0.5' }]) {
      expect(weightedFactors(bad, 52)).toBeUndefined()
    }
  })
  it('두 테마 간 가장 큰 기여 항목만 보여주고 미세한 차이와 동점은 과장하지 않는다', () => {
    const one = series(a, 52, 49), two = series(b, 50, 48)
    one.factors = { interest: 25, news: 12, volatility: 0, activity: 15 }
    two.factors = { interest: 20, news: 15, volatility: 0, activity: 15 }
    expect(scores([one, two]).driver).toMatch(/검색 관심도.*5점/)
    expect(scores([one, { ...two, factors: undefined }]).driver).toBeNull()
    expect(scores([one, { ...two, score: 52 }]).driver).toBeNull()
  })
})

describe('구성 종목 해석', () => {
  it('부분집합, 완전 일치, 일부 일치, 무관, 비어 있는 목록을 구분한다', () => {
    expect(composition(a, b).headline).toBe('소재·부품 3종목이 모두 2차전지에 있어요')
    expect(composition(b, a).headline).toBe(composition(a, b).headline)
    expect(composition(a, b).detail).toContain('2차전지에만 1종목')
    expect(composition(a, theme('전지', a.symbols)).headline).toContain('같아요')
    expect(composition(a, c).headline).toContain('1종목')
    expect(composition(a, d).headline).toContain('없어요')
    expect(composition(a, e).headline).toContain('확인')
  })
  it('세 테마 이상에서 전체 공통과 일부만 겹치는 종목, 각 테마에만 있는 종목을 분리한다', () => {
    const s = composition(a, b, c)
    expect(s.shared).toBe(3)
    expect(s.common).toBe(1)
    expect(s.only).toEqual([1, 0, 1])
    expect(s.headline).toContain('1종목')
    expect(s.detail).toContain('3종목')
    expect(composition(a, b, d).headline).toContain('없어요')
    expect(composition(a, b, d).detail).toContain('3종목')
  })
})
