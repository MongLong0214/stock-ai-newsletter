/**
 * TCAR-009: Baseline Candidate Retrieval Pack
 *
 * Three retrieval surfaces for analog episode matching:
 * 1. price_volume_knn — normalized feature-space nearest neighbor
 * 2. dtw_baseline — DTW curve similarity
 * 3. regime_filtered_nn — stage-filtered combined similarity
 *
 * All functions are pure (no DB calls). Corpus filtering ensures
 * only episodes observable before query time are considered (PRD §12.1.3).
 */

import type { RetrievalSurface } from './types'
import type { Stage } from '../types/db'
import { isCalendarDay } from '../date-utils'
import { dtwSimilarity } from '../comparison/dtw'

// --- Types ---

export interface QueryInput {
  episodeId: string
  themeId: string
  snapshotDate: string
  features: Record<string, number>
  curve: number[]
  stage: Stage
}

export interface CorpusEpisode {
  episodeId: string
  themeId: string
  episodeEnd: string | null
  features: Record<string, number>
  curve: number[]
  stage: Stage
  peakDay: number
  totalDays: number
}

export interface RetrievalCandidate {
  episodeId: string
  themeId: string
  rank: number
  retrievalSurface: RetrievalSurface
  similarityScore: number
  featureSim: number | null
  curveSim: number | null
  dtwDistance: number | null
  regimeMatch: boolean
}

interface RetrievalOptions {
  topN: number
}

// --- Helpers ---

const filterObservableCorpus = (corpus: CorpusEpisode[], query: QueryInput): CorpusEpisode[] =>
  !isCalendarDay(query.snapshotDate) ? [] : corpus.filter(ep =>
    ep.episodeEnd !== null && isCalendarDay(ep.episodeEnd) && ep.episodeEnd < query.snapshotDate
    && ep.themeId !== query.themeId && ep.episodeId !== query.episodeId,
  )

/** A single level or a straight segment between two samples cannot establish a trajectory. */
export const hasCurveSignal = (values: readonly number[]): boolean =>
  values.length >= 3 && values.every(Number.isFinite) && values.some(value => value !== values[0])

const comparableFeatures = (a: Record<string, number>, b: Record<string, number>) => {
  const keys = Object.keys(a)
  return keys.length > 0 && keys.length === Object.keys(b).length
    && keys.every(key => Number.isFinite(a[key]) && Number.isFinite(b[key]))
}

const euclideanSimilarity = (a: Record<string, number>, b: Record<string, number>): number => {
  let sumSq = 0
  for (const key of Object.keys(a)) {
    const diff = a[key] - b[key]
    sumSq += diff * diff
  }
  const dist = Math.sqrt(sumSq)
  // Convert distance to [0,1] similarity
  return 1 / (1 + dist)
}

const cosineSim = (a: number[], b: number[]): number => {
  if (a.length === 0 || b.length === 0) return 0
  const minLen = Math.min(a.length, b.length)
  let dot = 0
  let normA = 0
  let normB = 0
  for (let i = 0; i < minLen; i++) {
    dot += a[i] * b[i]
    normA += a[i] * a[i]
    normB += b[i] * b[i]
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB)
  if (denom === 0) return 0
  // Clamp to [0, 1] (curves are non-negative)
  return Math.max(0, Math.min(1, dot / denom))
}

const rankCandidates = (
  scored: { episode: CorpusEpisode; score: number; featureSim: number | null; curveSim: number | null; dtwDist: number | null; regimeMatch: boolean }[],
  surface: RetrievalSurface,
  topN: number,
): RetrievalCandidate[] =>
  scored
    .filter(item => Number.isFinite(item.score))
    .sort((a, b) => b.score - a.score || a.episode.themeId.localeCompare(b.episode.themeId)
      || (b.episode.episodeEnd ?? '').localeCompare(a.episode.episodeEnd ?? '')
      || a.episode.episodeId.localeCompare(b.episode.episodeId))
    .slice(0, topN)
    .map((item, i) => ({
      episodeId: item.episode.episodeId,
      themeId: item.episode.themeId,
      rank: i + 1,
      retrievalSurface: surface,
      similarityScore: Math.max(0, Math.min(1, item.score)),
      featureSim: item.featureSim,
      curveSim: item.curveSim,
      dtwDistance: item.dtwDist,
      regimeMatch: item.regimeMatch,
    }))

// --- Retrieval Surface 1: Price-Volume kNN ---

export const retrievePriceVolumeKnn = (
  query: QueryInput,
  corpus: CorpusEpisode[],
  options: RetrievalOptions,
): RetrievalCandidate[] => {
  const observable = filterObservableCorpus(corpus, query)
  if (observable.length === 0) return []

  const scored = observable
    .filter(ep => comparableFeatures(query.features, ep.features))
    .map(ep => {
      const score = euclideanSimilarity(query.features, ep.features)
      return { episode: ep, score, featureSim: score, curveSim: null, dtwDist: null, regimeMatch: query.stage === ep.stage }
    })

  return rankCandidates(scored, 'price_volume_knn', options.topN)
}

// --- Retrieval Surface 2: DTW Baseline ---

export const retrieveDtwBaseline = (
  query: QueryInput,
  corpus: CorpusEpisode[],
  options: RetrievalOptions,
): RetrievalCandidate[] => {
  if (!hasCurveSignal(query.curve)) return []

  const observable = filterObservableCorpus(corpus, query)
  if (observable.length === 0) return []

  const scored = observable
    .filter(ep => hasCurveSignal(ep.curve))
    .map(ep => {
      const sim = dtwSimilarity(query.curve, ep.curve)
      return {
        episode: ep,
        score: sim,
        featureSim: null as number | null,
        curveSim: sim,
        dtwDist: sim > 0 ? Math.round(-Math.log(sim) * 1000) / 1000 : null,
        regimeMatch: query.stage === ep.stage,
      }
    })

  return rankCandidates(scored, 'dtw_baseline', options.topN)
}

// --- Retrieval Surface 3: Regime-Filtered NN ---

export const retrieveRegimeFilteredNn = (
  query: QueryInput,
  corpus: CorpusEpisode[],
  options: RetrievalOptions,
): RetrievalCandidate[] => {
  const observable = filterObservableCorpus(corpus, query)

  // Filter to same stage/regime
  if (!hasCurveSignal(query.curve)) return []
  const sameRegime = observable.filter(ep => ep.stage === query.stage && comparableFeatures(query.features, ep.features)
    && hasCurveSignal(ep.curve) && query.curve.length === ep.curve.length)
  if (sameRegime.length === 0) return []

  // Combined: 0.5 feature + 0.5 curve
  const scored = sameRegime.map(ep => {
    const featSim = euclideanSimilarity(query.features, ep.features)
    const curvSim = cosineSim(query.curve, ep.curve)

    return {
      episode: ep,
      score: featSim * 0.5 + curvSim * 0.5,
      featureSim: featSim,
      curveSim: curvSim,
      dtwDist: null as number | null,
      regimeMatch: true,
    }
  })

  return rankCandidates(scored, 'regime_filtered_nn', options.topN)
}
