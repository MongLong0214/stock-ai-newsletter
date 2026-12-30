import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import ThemePrediction from './index'

vi.stubGlobal('React', React)
afterAll(() => vi.unstubAllGlobals())
const state = vi.hoisted(() => ({ prediction: vi.fn(), query: vi.fn() }))
vi.mock('../../_services/use-get-theme-prediction', () => ({ useGetThemePrediction: state.prediction }))
vi.mock('@tanstack/react-query', () => ({ useQuery: state.query }))

const sample = {
  method: 'search-trend-v1', baseDate: '2026-12-30', observedThrough: '2026-12-29',
  startDate: '2027-01-04', endDate: '2027-01-08', direction: null,
  trainingCount: 3461, trainingWeeks: 18, percentages: { up: 29, level: 39, down: 32 },
}
const render = () => renderToStaticMarkup(<ThemePrediction themeId="a" />)

describe('5거래일 검색 관심도 카드', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    state.prediction.mockReturnValue({ data: null, isLoading: false, isError: false })
    state.query.mockReturnValue({ data: { data: sample } })
  })
  it('공식 스냅샷이 없을 때만 추정치와 기준, 기간을 표시한다', () => {
    const html = render()
    for (const str of ['통계 추정', '1월 4일', '8일', '2027-01-08', '방향이 뚜렷하지 않아요', '29%', '39%', '32%', '3,461건']) {
      expect(html).toContain(str)
    }
    expect(html).not.toMatch(/결과는 18주|검증 자료를|현재 단계/)
  })
  it.each([
    ['up', '높아질', { up: 60, level: 20, down: 20 }],
    ['level', '유지될', { up: 20, level: 60, down: 20 }],
    ['down', '낮아질', { up: 20, level: 20, down: 60 }],
  ])('과반을 넘는 %s 방향을 요약한다', (direction, text, percentages) => {
    state.query.mockReturnValue({ data: { data: { ...sample, direction, percentages } } })
    expect(render()).toContain(text)
  })
  it('공식 스냅샷, 명시적 보류, 로딩, 오류를 별도 추정치로 덮지 않는다', () => {
    const item = {
      pRise: .63, ciLower: null, ciUpper: null, abstain: false, abstainReasons: [],
      phase: null, trailing90d: { n: 0, topSignalPrecision: null },
    }
    state.prediction.mockReturnValue({ data: item })
    expect(render()).toContain('63%')
    state.prediction.mockReturnValue({ data: { ...item, abstain: true } })
    expect(render()).toContain('자료 확인 필요')
    state.prediction.mockReturnValue({ data: null, isLoading: true })
    expect(render()).toContain('확인 중')
    state.prediction.mockReturnValue({ data: null, isError: true })
    expect(render()).toContain('다시 시도')
    expect(state.query).not.toHaveBeenCalled()
  })
  it('오류가 나면 캐시에 남은 숫자를 숨기고 재시도할 수 있다', () => {
    state.query.mockReturnValue({ isError: true, data: { data: sample } })
    const html = render()
    expect(html).toContain('다시 시도')
    expect(html).not.toContain('%')
  })
  it('자료 부족과 성능 미달을 구분한다', () => {
    state.query.mockReturnValue({ data: { data: null, metadata: { reason: 'quality' } } })
    expect(render()).toContain('오차')
    state.query.mockReturnValue({ data: { data: null } })
    expect(render()).toContain('검색 기록이 부족')
  })
})
