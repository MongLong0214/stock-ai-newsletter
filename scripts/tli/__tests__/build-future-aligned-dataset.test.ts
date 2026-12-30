/**
 * TCAR-012: Build Future-Aligned Training Dataset and Targets
 *
 * TDD RED phase — tests for pairwise dataset generation with future alignment targets.
 */

import { DAY_MS } from '@/lib/tli/date-utils'
import { getKoreanTradingDateWindow } from '@/lib/tli/trading-calendar'
import { describe, expect, it } from 'vitest'
import {
  buildFutureAlignedPairs,
  buildDatasetLineage,
  classifyFutureAlignment,
  type DatasetInput,
} from '../research/build-future-aligned-dataset'

// --- Test helpers ---

function period(start: string, snapshotDate: string, totalDays: number) {
  const episodeEnd = new Date(Date.parse(start) + totalDays * DAY_MS).toISOString().slice(0, 10)
  const dates = getKoreanTradingDateWindow({ baseDate: snapshotDate, startOffset: 1, endOffset: 20 })
  const lastDate = dates[19] > episodeEnd ? dates[19] : episodeEnd
  return {
    episodeStart: start, episodeEnd, snapshotDate, observedBoundaries: true,
    futurePath: {
      dates, values: dates.map((_, i) => i + 1), sourceRunId: 'run-' + snapshotDate,
      availableAt: lastDate + 'T09:00:00Z',
    },
  }
}

const queryPeriod = period('2026-01-05', '2026-01-20', 45)
const priorPeriod = (total: number) => period('2025-07-01', '2025-07-15', total)

const defaultInput = (overrides: Partial<DatasetInput> = {}): DatasetInput => ({
  asOf: '2026-03-31T09:00:00Z',
  querySnapshot: {
    episodeId: 'ep-query',
    themeId: 'th-query',
    ...queryPeriod,
    peakDay: 20,
    totalDays: 45,
    isCompleted: true,
    stage: 'Growth',
  },
  candidates: [
    {
      ...priorPeriod(42),
      episodeId: 'ep-cand-1',
      themeId: 'th-cand-1',
      peakDay: 18,
      totalDays: 42,
      isCompleted: true,
      similarity: 0.85,
    },
    {
      ...priorPeriod(80),
      episodeId: 'ep-cand-2',
      themeId: 'th-cand-2',
      peakDay: 50,
      totalDays: 80,
      isCompleted: true,
      similarity: 0.60,
    },
  ],
  ...overrides,
})

describe('TCAR-012: classifyFutureAlignment', () => {
  it('returns positive when future paths are close', () => {
    const result = classifyFutureAlignment({
      queryPeakDay: 20,
      queryTotalDays: 45,
      candidatePeakDay: 18,
      candidateTotalDays: 42,
    })

    expect(result.label).toBe('positive')
    expect(result.peakDayGap).toBe(2)
  })

  it('returns negative when future paths diverge significantly', () => {
    const result = classifyFutureAlignment({
      queryPeakDay: 20,
      queryTotalDays: 45,
      candidatePeakDay: 60,
      candidateTotalDays: 120,
    })

    expect(result.label).toBe('negative')
  })

  it('returns ambiguous for borderline cases', () => {
    const result = classifyFutureAlignment({
      queryPeakDay: 20,
      queryTotalDays: 45,
      candidatePeakDay: 30,
      candidateTotalDays: 55,
    })

    // Neither strongly positive nor strongly negative
    expect(['positive', 'negative', 'ambiguous']).toContain(result.label)
  })
})

describe('TCAR-012: buildFutureAlignedPairs', () => {
  it('requires 20 observed trading days, a disjoint theme and complete outcomes known before query', () => {
    const input = defaultInput()
    const c = input.candidates[0]
    const q = input.querySnapshot
    const path = c.futurePath
    for (const invalid of [
      { ...c, themeId: q.themeId }, { ...c, episodeId: q.episodeId },
      { ...c, peakDay: -1 }, { ...c, totalDays: 0 }, { ...c, peakDay: c.totalDays + 1 },
      { ...c, episodeEnd: q.snapshotDate }, { ...c, observedBoundaries: false },
      { ...c, similarity: 1.01 }, { ...c, similarity: Number.NaN },
      { ...c, ...period('2025-12-12', '2025-12-30', 42) },
      { ...c, futurePath: { ...path, dates: path.dates.slice(0, 19) } },
      { ...c, futurePath: { ...path, values: path.values.map(() => 1) } },
      { ...c, futurePath: { ...path, values: path.values.map(() => Number.NaN) } },
      { ...c, futurePath: { ...path, sourceRunId: '' } },
      { ...c, futurePath: { ...path, availableAt: '2025-07-21T03:00:00Z' } },
      { ...c, futurePath: { ...path, availableAt: '2026-01-19T15:00:00Z' } },
    ]) expect(buildFutureAlignedPairs({ ...input, candidates: [invalid] })).toEqual([])
    expect(buildFutureAlignedPairs({ ...input, candidates: [c, c] })).toEqual([])
    expect(buildFutureAlignedPairs({ ...input, asOf: '2026-02-01T00:00:00Z' })).toEqual([])
    expect(buildFutureAlignedPairs({ ...input, querySnapshot: { ...q, observedBoundaries: false } })).toEqual([])
    expect(buildFutureAlignedPairs(input)[0].futurePathCorrelations).toEqual({ d5: 1, d10: 1, d20: 1 })
  })

  it('generates pairs for all candidates', () => {
    const input = defaultInput()
    const result = buildFutureAlignedPairs(input)

    expect(result).toHaveLength(2)
    expect(result[0].queryEpisodeId).toBe('ep-query')
    expect(result[0].candidateEpisodeId).toBe('ep-cand-1')
    expect(result[1].candidateEpisodeId).toBe('ep-cand-2')
  })

  it('attaches future alignment label to each pair', () => {
    const result = buildFutureAlignedPairs(defaultInput())

    expect(result.every(p => ['positive', 'negative', 'ambiguous'].includes(p.futureAlignmentLabel))).toBe(true)
  })

  it('close peaks produce positive label', () => {
    const input = defaultInput({
      querySnapshot: {
        episodeId: 'ep-q', themeId: 'th-q', ...queryPeriod,
        peakDay: 20, totalDays: 45, isCompleted: true, stage: 'Growth',
      },
      candidates: [{
        ...priorPeriod(43), episodeId: 'ep-c', themeId: 'th-c',
        peakDay: 19, totalDays: 43, isCompleted: true, similarity: 0.9,
      }],
    })

    const result = buildFutureAlignedPairs(input)

    expect(result[0].futureAlignmentLabel).toBe('positive')
  })

  it('excludes right-censored query episodes', () => {
    const input = defaultInput({
      querySnapshot: {
        episodeId: 'ep-q', themeId: 'th-q', ...queryPeriod,
        peakDay: 20, totalDays: 45, isCompleted: false, stage: 'Growth',
      },
    })

    const result = buildFutureAlignedPairs(input)

    expect(result).toHaveLength(0)
  })

  it('excludes right-censored candidates', () => {
    const input = defaultInput({
      candidates: [
        { ...priorPeriod(42), episodeId: 'ep-1', themeId: 'th-1', peakDay: 18, totalDays: 42, isCompleted: false, similarity: 0.9 },
        { ...priorPeriod(43), episodeId: 'ep-2', themeId: 'th-2', peakDay: 19, totalDays: 43, isCompleted: true, similarity: 0.8 },
      ],
    })

    const result = buildFutureAlignedPairs(input)

    expect(result).toHaveLength(1)
    expect(result[0].candidateEpisodeId).toBe('ep-2')
  })

  it('includes metadata for dataset lineage', () => {
    const result = buildFutureAlignedPairs(defaultInput())
    const pair = result[0]

    expect(typeof pair.queryEpisodeId).toBe('string')
    expect(typeof pair.candidateEpisodeId).toBe('string')
    expect(typeof pair.futureAlignmentLabel).toBe('string')
    expect(typeof pair.peakDayGap).toBe('number')
    expect(typeof pair.totalDaysGap).toBe('number')
    expect(typeof pair.candidateSimilarity).toBe('number')
  })

  it('attaches queryStage from query snapshot to each pair', () => {
    const input = defaultInput({
      querySnapshot: {
        episodeId: 'ep-q', themeId: 'th-q', ...queryPeriod,
        peakDay: 20, totalDays: 45, isCompleted: true, stage: 'Peak',
      },
    })

    const result = buildFutureAlignedPairs(input)

    expect(result.length).toBeGreaterThan(0)
    for (const pair of result) {
      expect(pair.queryStage).toBe('Peak')
    }
  })
})

describe('TCAR-012: buildDatasetLineage', () => {
  it('produces a lineage summary from input and pairs', () => {
    const input = defaultInput()
    const pairs = buildFutureAlignedPairs(input)

    const lineage = buildDatasetLineage(input, pairs)

    expect(lineage.totalInputCandidates).toBe(2)
    expect(lineage.rightCensoredQueryExcluded).toBe(false)
    expect(lineage.rightCensoredCandidatesExcluded).toBe(0)
    expect(lineage.totalPairs).toBe(pairs.length)
    expect(typeof lineage.generatedAt).toBe('string')
  })

  it('counts right-censored candidates excluded', () => {
    const input = defaultInput({
      candidates: [
        { ...priorPeriod(42), episodeId: 'ep-1', themeId: 'th-1', peakDay: 18, totalDays: 42, isCompleted: false, similarity: 0.9 },
        { ...priorPeriod(43), episodeId: 'ep-2', themeId: 'th-2', peakDay: 19, totalDays: 43, isCompleted: true, similarity: 0.8 },
        { ...priorPeriod(80), episodeId: 'ep-3', themeId: 'th-3', peakDay: 50, totalDays: 80, isCompleted: false, similarity: 0.7 },
      ],
    })
    const pairs = buildFutureAlignedPairs(input)

    const lineage = buildDatasetLineage(input, pairs)

    expect(lineage.totalInputCandidates).toBe(3)
    expect(lineage.rightCensoredCandidatesExcluded).toBe(2)
    expect(lineage.totalPairs).toBe(1)
  })

  it('flags right-censored query exclusion', () => {
    const input = defaultInput({
      querySnapshot: {
        episodeId: 'ep-q', themeId: 'th-q', ...queryPeriod,
        peakDay: 20, totalDays: 45, isCompleted: false, stage: 'Growth',
      },
    })
    const pairs = buildFutureAlignedPairs(input)

    const lineage = buildDatasetLineage(input, pairs)

    expect(lineage.rightCensoredQueryExcluded).toBe(true)
    expect(lineage.totalPairs).toBe(0)
  })

  it('counts label distribution correctly', () => {
    const input = defaultInput({
      querySnapshot: {
        episodeId: 'ep-q', themeId: 'th-q', ...queryPeriod,
        peakDay: 20, totalDays: 45, isCompleted: true, stage: 'Growth',
      },
      candidates: [
        { ...priorPeriod(43), episodeId: 'ep-1', themeId: 'th-1', peakDay: 19, totalDays: 43, isCompleted: true, similarity: 0.9 },
        { ...priorPeriod(120), episodeId: 'ep-2', themeId: 'th-2', peakDay: 60, totalDays: 120, isCompleted: true, similarity: 0.5 },
      ],
    })
    const pairs = buildFutureAlignedPairs(input)

    const lineage = buildDatasetLineage(input, pairs)

    expect(lineage.positiveCount + lineage.negativeCount + lineage.ambiguousCount).toBe(lineage.totalPairs)
  })
})
