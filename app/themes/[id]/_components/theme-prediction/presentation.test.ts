import { describe, expect, it } from 'vitest'
import {
  formatPredictionSnapshotCard,
  getPeakTimingStat,
  getPredictionSnapshotForPresentation,
  getScenarioCards,
  shouldRenderPredictionPanel,
} from './presentation'

const scenarios = {
  best: { themeName: 'Fast', peakDay: 12, totalDays: 40, similarity: 0.7 },
  median: { themeName: 'Typical', peakDay: 20, totalDays: 60, similarity: 0.6 },
  worst: { themeName: 'Late', peakDay: 40, totalDays: 120, similarity: 0.5 },
}

describe('getPredictionSnapshotForPresentation', () => {
  it.each([
    { isLoading: true, isError: false },
    { isLoading: false, isError: true },
  ])('null snapshot의 loading/error 상태에서는 기존 pending view 입력을 유지한다', (queryState) => {
    expect(getPredictionSnapshotForPresentation(null, queryState)).toBeUndefined()
  })

  it('성공한 null snapshot은 fallback 입력으로 유지한다', () => {
    expect(getPredictionSnapshotForPresentation(null, {
      isLoading: false,
      isError: false,
    })).toBeNull()
  })
})

describe('getScenarioCards', () => {
  it('uses neutral labels for distinct scenarios', () => {
    const cards = getScenarioCards(scenarios)

    expect(cards.map((card) => card.label)).toEqual(['빠른 경로', '기준 경로', '긴 경로'])
  })

  it('collapses identical scenarios into a single reference card', () => {
    const cards = getScenarioCards({
      best: scenarios.best,
      median: scenarios.best,
      worst: scenarios.best,
    })

    expect(cards.map((card) => card.label)).toEqual(['참고 경로'])
  })

  it('requires both a spike date and at least three comparisons before rendering the panel shell', () => {
    expect(shouldRenderPredictionPanel('2026-01-01', 3)).toBe(true)
    expect(shouldRenderPredictionPanel(null, 3)).toBe(false)
    expect(shouldRenderPredictionPanel('2026-01-01', 2)).toBe(false)
  })

})

describe('getPeakTimingStat', () => {
  it('keeps Cooling copy descriptive instead of forward-looking', () => {
    expect(getPeakTimingStat({ phase: 'cooling', avgDaysToPeak: 0, avgPeakDay: 34 })).toEqual({
      label: '기록상 정점',
      value: '34일차 부근',
    })
  })

  it('keeps forward-looking peak copy for Rising and Hot phases', () => {
    expect(getPeakTimingStat({ phase: 'rising', avgDaysToPeak: 8, avgPeakDay: 34 })).toEqual({
      label: '예상 정점',
      value: '약 8일 후',
    })
  })
})

describe('formatPredictionSnapshotCard', () => {
  it('formats probability, expected range, and recent validation copy', () => {
    const view = formatPredictionSnapshotCard({
      id: '11111111-1111-4111-8111-111111111111',
      name: 'AI 반도체',
      themeId: '11111111-1111-4111-8111-111111111111',
      predictionDate: '2026-08-03',
      pRise: 0.68,
      ciLower: 0.59,
      ciUpper: 0.77,
      abstain: false,
      abstainReasons: [],
      modelVersion: 'm1-2026w31',
      trailing90d: { topSignalPrecision: 0.63, n: 214 },
      phase: 'rising',
      deprecation: { phase: 'removed_after=2026-09-15, use pRise' },
    })

    expect(view.statusLabel).toBe('상승 가능성')
    expect(view.probabilityLabel).toBe('68%')
    expect(view.ciLabel).toBe('59-77%')
    expect(view.trailingPrecisionLabel).toBe('최근 검증: 상위 신호 63% 적중 (표본 214개)')
  })

  it('formats withheld snapshots as a clear preparation state without a fake probability', () => {
    const view = formatPredictionSnapshotCard({
      id: '11111111-1111-4111-8111-111111111111',
      name: 'AI 반도체',
      themeId: '11111111-1111-4111-8111-111111111111',
      predictionDate: '2026-08-03',
      pRise: null,
      ciLower: null,
      ciUpper: null,
      abstain: true,
      abstainReasons: ['interest_history_lt_7'],
      modelVersion: 'm1-2026w31',
      trailing90d: { topSignalPrecision: null, n: 0 },
      phase: null,
      deprecation: { phase: 'removed_after=2026-09-15, use pRise' },
    })

    expect(view.statusLabel).toBe('데이터 7일 확보 중')
    expect(view.probabilityLabel).toBe('대기')
    expect(view.ciLabel).toBeNull()
    expect(view.trailingPrecisionLabel).toBe('최근 검증: 아직 표시할 표본이 부족해요')
  })

  it('공개 보류이면 원본에 값이 남아 있어도 숫자와 구간을 감춘다', () => {
    const view = formatPredictionSnapshotCard({
      id: 'theme', name: '반도체', themeId: 'theme',
      predictionDate: '2026-12-14', pRise: .8, ciLower: .7, ciUpper: .9, abstain: true,
      abstainReasons: [], modelVersion: 'm1', trailing90d: { topSignalPrecision: null, n: 0 },
      phase: null, deprecation: { phase: 'removed_after=2026-09-15, use pRise' },
    })
    expect(view.probabilityLabel).not.toContain('%')
    expect(view.ciLabel).toBeNull()
  })
})
