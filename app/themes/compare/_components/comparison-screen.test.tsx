import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import ComparisonScreen from './comparison-screen'
import ThemePrediction from '../../[id]/_components/theme-prediction'
import { RelatedThemes } from '../../_components/compare-links'
import type { ComparisonSeries } from '@/lib/tli/theme-comparison'

vi.stubGlobal('React', React)
afterAll(() => vi.unstubAllGlobals())
const state = vi.hoisted(() => ({
  params: 'ids=a,b',
  prediction: vi.fn(),
  readiness: vi.fn(),
  compare: vi.fn(),
}))
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(state.params) }))
vi.mock('../../[id]/_services/use-get-theme-prediction', () => ({ useGetThemePrediction: state.prediction }))
vi.mock('../../_services/use-comparison', () => ({
  useComparison: state.compare,
  useVerificationStatus: state.readiness,
  useComparisonCatalog: () => ({
    data: {
      themes: [
        { id: 'a', name: '2차전지', symbols: ['A', 'B', 'C'] },
        { id: 'b', name: '2차전지(소재/부품)', symbols: ['A', 'C'] },
        { id: 'c', name: 'IT', symbols: [] },
      ],
      stocks: { A: '가전자', B: '나산업', C: '다테크' },
    },
  }),
}))

const series = (id: string, score: number, prior: number): ComparisonSeries => ({
  id, asOf: '2026-12-29', score, stage: 'Peak', isReigniting: false,
  history: [{ date: '2026-12-22', score: prior }, { date: '2026-12-29', score }],
})
const screen = () => renderToStaticMarkup(<ComparisonScreen />)
beforeEach(() => {
  vi.clearAllMocks()
  state.params = 'ids=a,b'
  state.compare.mockReturnValue({
    data: { through: '2026-12-30', themes: [series('a', 57, 56), series('b', 59, 54)] },
  })
})

describe('비교 첫 화면', () => {
  it('실제 결론과 차이를 만드는 종목은 바로 보이고 차트, 표, 검증 진행률은 불러오지 않는다', () => {
    const html = screen()
    expect(html).toContain('소재·부품이 <em>2점</em> 앞서요')
    expect(html).toContain('일주일 전엔 2차전지가 2점 앞섰어요.')
    expect(html).toContain('모두 2차전지에 있어요')
    expect(html).toContain('2차전지에만 1종목이 더 있어요')
    expect(html).toContain('나산업')
    expect(html).not.toMatch(/<table|<dialog|전망 검증|공개 대기|유사도|날짜별 점수 표|정점/)
    expect(state.readiness).not.toHaveBeenCalled()
  })
  it('선택한 기준일의 값이 없으면 다른 날짜로 대체하지 않는다', () => {
    state.params = 'ids=a,b&days=30'
    const html = screen()
    expect(html).toContain('30일 전 기록')
    expect(html).not.toContain('일주일 전엔')
  })
  it('잘못된 주소나 선택과 다른 응답은 정상 비교처럼 표시하지 않는다', () => {
    state.params = 'ids=a,missing'
    expect(screen()).toContain('테마 선택')
    state.params = 'ids=a,c'
    const html = screen()
    expect(html).toContain('점수를 확인할 수 없어요')
    expect(html).toContain('등록되지 않았어요')
    expect(html).not.toMatch(/앞서요|겹치는 종목이 없어요/)
  })
  it('상세 진입점에서 두 테마의 포함 관계를 설명한다', () => {
    const html = renderToStaticMarkup(<RelatedThemes themeId="a" />)
    expect(html).toContain('2종목 모두 2차전지에 포함')
    expect(html).toContain('/themes/compare?ids=a,b')
  })
})

describe('테마 상세에서 예측이 없을 때', () => {
  it.each([null, { pRise: .91, ciLower: .9, ciUpper: .93, abstain: true, abstainReasons: [],
    phase: null, trailing90d: { n: 0, topSignalPrecision: null } }])('검증 중과 보류 모두 중복 지표와 예측 숫자를 숨긴다', data => {
    state.prediction.mockReturnValue({ data, isLoading: false, isError: false })
    const html = renderToStaticMarkup(<ThemePrediction themeId="a" />)
    expect(html).toContain(data ? '자료 확인 필요' : '검증 중')
    expect(html).not.toMatch(/%|현재 단계|방향|보합|예상 범위|기다려|대기|상세 안내/)
    expect(state.readiness).not.toHaveBeenCalled()
  })
  it('네트워크 오류를 검증 중으로 표시하지 않는다', () => {
    state.prediction.mockReturnValue({ data: null, isLoading: false, isError: true })
    const html = renderToStaticMarkup(<ThemePrediction themeId="a" />)
    expect(html).toContain('다시 시도')
    expect(html).not.toContain('검증 중')
  })
})
