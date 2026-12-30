/**
 * TCAR-012: Build Future-Aligned Training Dataset and Targets
 *
 * Pure functions for generating pairwise/contrastive training data with
 * future-path-aligned labels. Right-censored rows are explicitly excluded.
 * No DB calls — composable building blocks.
 */

import { DAY_MS, formatKSTDateFromTimestamp, isCalendarDay } from '@/lib/tli/date-utils'
import { pearson } from '@/lib/tli/eval/metrics'
import { getKoreanTradingDateWindow, isKoreanTradingDate } from '@/lib/tli/trading-calendar'
import type { Stage } from '@/lib/tli/types/db'
import { classifyFutureAlignment } from '@/lib/tli/analog/targets'
import type { FutureAlignmentLabel } from '@/lib/tli/analog/targets'

// --- Types ---

interface ClosedEpisodeRef {
  episodeId: string
  themeId: string
  snapshotDate: string
  episodeStart: string
  episodeEnd: string
  observedBoundaries: boolean
  peakDay: number
  totalDays: number
  isCompleted: boolean
  /** One response, with a stable keyword group. No cross-run level splicing.
   * availableAt is the last of path arrival and the completed episode label. */
  futurePath: {
    sourceRunId: string
    dates: readonly string[]
    values: readonly number[]
    availableAt: string
  }
}

interface QuerySnapshotRef extends ClosedEpisodeRef {
  stage: Stage
}

interface CandidateRef extends ClosedEpisodeRef {
  similarity: number
}

export interface DatasetInput {
  asOf: string
  querySnapshot: QuerySnapshotRef
  candidates: CandidateRef[]
}

export interface FutureAlignedPair {
  queryEpisodeId: string
  queryThemeId: string
  queryStage: Stage
  candidateEpisodeId: string
  candidateThemeId: string
  futureAlignmentLabel: FutureAlignmentLabel
  peakDayGap: number
  totalDaysGap: number
  candidateSimilarity: number
  /** Evaluation targets, never ranking inputs. A flat sub-window has no correlation. */
  futurePathCorrelations: { d5: number | null; d10: number | null; d20: number | null }
}

export { classifyFutureAlignment }

// --- Pair Builder ---

function hasObservedOutcome(e: ClosedEpisodeRef, asOf: number) {
  const { episodeStart, episodeEnd, snapshotDate, futurePath: path } = e
  if (!e.isCompleted || !e.observedBoundaries || !e.themeId?.trim() || !e.episodeId?.trim()
    || !isCalendarDay(episodeStart) || !isCalendarDay(episodeEnd) || !isCalendarDay(snapshotDate)
    || !isKoreanTradingDate(snapshotDate) || episodeStart > snapshotDate || snapshotDate >= episodeEnd
    || e.totalDays !== (Date.parse(episodeEnd) - Date.parse(episodeStart)) / DAY_MS
    || !Number.isInteger(e.peakDay) || e.peakDay < 0 || e.peakDay > e.totalDays
    || !path?.sourceRunId?.trim() || path.dates.length !== 20 || path.values.length !== 20
    || !path.values.every(v => Number.isFinite(v) && v >= 0) || new Set(path.values).size < 2
    || !(Date.parse(path.availableAt) <= asOf)) return false

  const dates = getKoreanTradingDateWindow({ baseDate: snapshotDate, startOffset: 1, endOffset: 20 })
  const known = formatKSTDateFromTimestamp(path.availableAt)
  return !!known && known >= episodeEnd && known >= dates[19] && dates.every((d, i) => path.dates[i] === d)
}

export const buildFutureAlignedPairs = (input: DatasetInput): FutureAlignedPair[] => {
  const q = input.querySnapshot
  const asOf = Date.parse(input.asOf)
  if (!hasObservedOutcome(q, asOf)) return []

  const counts = new Map<string, number>()
  for (const c of input.candidates) counts.set(c.episodeId, (counts.get(c.episodeId) ?? 0) + 1)
  const completedCandidates = input.candidates.filter(c =>
    counts.get(c.episodeId) === 1 && c.episodeId !== q.episodeId && c.themeId !== q.themeId
    && Number.isFinite(c.similarity) && c.similarity >= 0 && c.similarity <= 1
    && hasObservedOutcome(c, asOf)
    && formatKSTDateFromTimestamp(c.futurePath.availableAt)! < q.snapshotDate,
  )

  return completedCandidates.map(candidate => {
    const { label, peakDayGap } = classifyFutureAlignment({
      queryPeakDay: input.querySnapshot.peakDay,
      queryTotalDays: input.querySnapshot.totalDays,
      candidatePeakDay: candidate.peakDay,
      candidateTotalDays: candidate.totalDays,
    })

    const correlation = (n: number) => pearson(q.futurePath.values.slice(0, n), candidate.futurePath.values.slice(0, n))
    return {
      futurePathCorrelations: { d5: correlation(5), d10: correlation(10), d20: correlation(20) },
      queryEpisodeId: input.querySnapshot.episodeId,
      queryThemeId: input.querySnapshot.themeId,
      queryStage: input.querySnapshot.stage,
      candidateEpisodeId: candidate.episodeId,
      candidateThemeId: candidate.themeId,
      futureAlignmentLabel: label,
      peakDayGap,
      totalDaysGap: Math.abs(input.querySnapshot.totalDays - candidate.totalDays),
      candidateSimilarity: candidate.similarity,
    }
  })
}

// --- Dataset Lineage ---

export interface DatasetLineage {
  totalInputCandidates: number
  rightCensoredQueryExcluded: boolean
  rightCensoredCandidatesExcluded: number
  totalPairs: number
  positiveCount: number
  negativeCount: number
  ambiguousCount: number
  generatedAt: string
}

export const buildDatasetLineage = (input: DatasetInput, pairs: FutureAlignedPair[]): DatasetLineage => {
  const rightCensoredCandidates = input.candidates.filter(c => !c.isCompleted).length
  return {
    totalInputCandidates: input.candidates.length,
    rightCensoredQueryExcluded: !input.querySnapshot.isCompleted,
    rightCensoredCandidatesExcluded: rightCensoredCandidates,
    totalPairs: pairs.length,
    positiveCount: pairs.filter(p => p.futureAlignmentLabel === 'positive').length,
    negativeCount: pairs.filter(p => p.futureAlignmentLabel === 'negative').length,
    ambiguousCount: pairs.filter(p => p.futureAlignmentLabel === 'ambiguous').length,
    generatedAt: new Date().toISOString(),
  }
}
