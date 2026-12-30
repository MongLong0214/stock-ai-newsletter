import { describe, expect, it } from 'vitest'
import { addKoreanTradingDays, getKoreanTradingDateWindow } from '@/lib/tli/trading-calendar'
import { replayInterestPrecision } from '../research/evaluate-interest-precision'

function fixture() {
  const origins = Array.from({ length: 16 }, (_, index) => {
    const originDate = addKoreanTradingDays('2026-01-05', index * 5)
    return {
      originDate,
      forecastCutoff: originDate + 'T09:00:00Z',
      decisions: [{ evaluatedAt: addKoreanTradingDays(originDate, 6) + 'T11:00:00Z', eligible: true }],
    }
  })
  const samples = origins.flatMap(({ originDate, forecastCutoff }) => [false, true].map((label) => ({
    themeId: label ? 'left' : 'right',
    baseDate: originDate,
    cutoffAt: forecastCutoff,
    collectedAt: originDate + 'T08:00:00Z',
    pastDates: getKoreanTradingDateWindow({ baseDate: originDate, startOffset: -4, endOffset: 0 }),
    futureDates: getKoreanTradingDateWindow({ baseDate: originDate, startOffset: 1, endOffset: 5 }),
    availableAt: addKoreanTradingDays(originDate, 6) + 'T10:00:00Z',
    label,
    phase: null,
    dates: getKoreanTradingDateWindow({ baseDate: originDate, startOffset: -20, endOffset: -1 }),
    rounded: Array<number>(20).fill(0),
    normalized: Array.from({ length: 20 }, (_, j) => label ? j + 1 : 20 - j),
  })))
  return { studyContractId: 'study', studyContractSha256: 'a'.repeat(64), origins, samples }
}

describe('research-only interest precision replay', () => {
  it('compares the same rows, without emitting predictions or changing the locked study', () => {
    const panel = fixture()
    const result = replayInterestPrecision(panel)
    expect(result.purpose).toBe('research-only')
    expect(result.input).toMatchObject({ rows: 32, roundedAllZero: 32, roundedFlatButMoving: 32 })
    expect(result.folds).toHaveLength(2)
    expect(result.folds[0]).toMatchObject({ trainOrigins: 13, trainRows: 26, testRows: 2 })
    expect(result.paired).toMatchObject({ rows: 4, positives: 2, brier: { rounded: 0.25, phase: 0.25, climate: 0.25 } })
    expect(result.paired.brier.normalized).toBeCloseTo(((0.5 / 14) ** 2 + (0.5 / 15) ** 2) / 2)
    expect(JSON.stringify(result)).not.toContain('left')
    expect(replayInterestPrecision({ ...panel, samples: [...panel.samples].reverse() })).toEqual(result)
  })

  it('freezes the train set before looking at the test outcomes', () => {
    const panel = fixture()
    const before = replayInterestPrecision(panel)
    for (const sample of panel.samples.slice(-4)) sample.label = !sample.label
    const after = replayInterestPrecision(panel)
    expect(after.paired.brier.normalized).toBeGreaterThan(0.9)
    expect(after.paired.meanPredicted).toEqual(before.paired.meanPredicted)
    expect(after.paired.brier.rounded).toEqual(before.paired.brier.rounded)
  })

  it('does not count future eligibility decisions or delayed labels in the first fit', () => {
    const panel = fixture()
    const later = panel.origins[15].forecastCutoff
    panel.samples[0].availableAt = later
    expect(replayInterestPrecision(panel).folds.map(({ trainRows }) => trainRows)).toEqual([25, 28])
    panel.origins[0].decisions.push(
      { eligible: false, evaluatedAt: panel.origins[13].forecastCutoff },
      { eligible: true, evaluatedAt: later },
    )
    expect(() => replayInterestPrecision(panel)).toThrow('insufficient training')
  })

  it.each([
    'input after cutoff', 'gap in observations', 'bad horizon', 'invalid value', 'premature outcome',
    'duplicate key', 'empty test cohort', 'mixed cutoffs', 'missing evidence',
  ])('rejects %s instead of changing the paired sample', (reason) => {
    const panel = fixture()
    const row = panel.samples[0]
    if (reason === 'input after cutoff') row.collectedAt = row.availableAt
    if (reason === 'gap in observations') row.dates[7] = row.dates[8]
    if (reason === 'bad horizon') row.futureDates.pop()
    if (reason === 'invalid value') row.normalized[0] = Number.NaN
    if (reason === 'premature outcome') row.availableAt = row.cutoffAt
    if (reason === 'duplicate key') panel.samples.push(row)
    if (reason === 'empty test cohort') panel.samples.splice(-2)
    if (reason === 'mixed cutoffs') row.cutoffAt = row.collectedAt
    if (reason === 'missing evidence') panel.origins[0].decisions = []
    expect(() => replayInterestPrecision(panel)).toThrow('precision-replay')
  })
})
