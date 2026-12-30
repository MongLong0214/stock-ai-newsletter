import { describe, expect, it } from 'vitest'
import {
  asPercentages, estimateSearch, fitSearch, searchFeatures, validateSearchWeeks,
  type Features, type SearchWeek, type TrainingRow,
} from '../search-outlook'

const sequence = Array.from({ length: 20 }, (_, i) => 20 + i)
const feature = (p: number): Features => [p, p, p, p, 0, 0, Math.abs(p), Math.abs(p)]
const rows: TrainingRow[] = Array.from({ length: 120 }, (_, i) => {
  const outcome = (i % 3) as 0 | 1 | 2
  return { outcome, features: feature(1 - outcome) }
})

function history(): SearchWeek[] {
  return Array.from({ length: 14 }, (_, i) => {
    const date = new Date(Date.UTC(2026, 6, 27 + i * 7)).toISOString().slice(0, 10)
    return { date, availableAt: Date.parse(date) + 8 * 86400000, rows }
  })
}

describe('5거래일 통계 추정', () => {
  it('동일 응답 내 검색량의 단위가 바뀌어도 결과가 같다', () => {
    const x = searchFeatures(sequence)!
    const scaled = searchFeatures(sequence.map(n => n / 5))!
    x.forEach((value, i) => expect(scaled[i]).toBeCloseTo(value, 10))
  })
  it('관측 누락, 잘못된 값, 비교 기준이 0인 경우 계산하지 않는다', () => {
    for (const x of [sequence.slice(1), [...sequence, 10], Array(20).fill(0),
      ...[-1, 101, NaN, Infinity].map(n => [n, ...sequence.slice(1)]),
      [...sequence.slice(0, 10), ...Array(5).fill(0), ...sequence.slice(-5)]]) {
      expect(searchFeatures(x)).toBeNull()
    }
  })
  it('세 가지 결과가 모두 있어야 학습하며 같은 자료에는 동일한 확률을 준다', () => {
    expect(fitSearch([])).toBeNull()
    expect(fitSearch(rows.filter(x => x.outcome !== 1))).toBeNull()
    const fit = fitSearch(rows)!
    expect(fitSearch(rows)).toEqual(fit)
    for (const row of rows.slice(0, 3)) {
      const q = estimateSearch(fit, row.features)
      expect(q[row.outcome]).toBeGreaterThan(0.5)
      expect(q[0] + q[1] + q[2]).toBeCloseTo(1, 12)
    }
  })
  it('검색 급등락 한 번이 학습 범위 너머로 확률을 밀어내지 않는다', () => {
    const fit = fitSearch(rows)!
    expect(estimateSearch(fit, feature(2))).toEqual(estimateSearch(fit, feature(20)))
    expect(estimateSearch(fit, feature(-2))).toEqual(estimateSearch(fit, feature(-20)))
  })
  it('표시 합계는 100이며 반올림 뒤 과반이 없으면 단정하지 않는다', () => {
    expect(asPercentages([.333, .333, .334])).toEqual({
      percentages: { up: 33, level: 33, down: 34 }, direction: null,
    })
    expect(asPercentages([.502, .25, .248])?.direction).toBeNull()
    expect(asPercentages([0, 0, 1])?.direction).toBe('down')
    expect(asPercentages([1, 1, 0])).toBeNull()
    expect(asPercentages([NaN, .5, .5])).toBeNull()
    for (let i = 0; i <= 100; i++) {
      const p = asPercentages([i / 100, (100 - i) / 300, (100 - i) / 150])!.percentages
      expect(p.up + p.level + p.down).toBe(100)
    }
  })
  it('모든 시험 주의 당시 기준으로 확정된 자료만 사용한다', () => {
    const data = history()
    expect(validateSearchWeeks(data)).toMatchObject({ usable: true, tests: 8, better: 8, n: 960 })
    expect(validateSearchWeeks(data.map(w => ({ ...w, availableAt: Infinity })))).toMatchObject({
      usable: false, tests: 0, n: 0,
    })
    expect(validateSearchWeeks(data.slice(0, 12)).usable).toBe(false)
  })
  it('최근 8주에 단순 과거 비율보다 나빠지면 추정을 중단한다', () => {
    const data = history().map(w => ({ ...w, rows: rows.map(r => ({ ...r, features: feature(0) })) }))
    expect(validateSearchWeeks(data).usable).toBe(false)
  })
})
