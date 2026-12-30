/**
 * TCAR-016: Evidence-Quality Scoring and Abstention Logic
 *
 * Computes evidence quality scores and determines if forecast should abstain.
 * All functions are PURE (no DB calls).
 */
import type { EvidenceQuality } from '../analog/types'
import { ABSTENTION_THRESHOLDS } from './types'

// --- Types ---

export interface EvidenceInput {
  analogSupportCount: number
  candidateConcentrationGini: number
  top1AnalogWeight: number
  analogFuturePathCoverage: number
  mismatchCount: number
}

export interface AbstentionInput {
  analogSupportCount: number
  candidateConcentrationGini: number
  top1AnalogWeight: number
}

export type AbstentionReason =
  | 'insufficient_analog_support'
  | 'high_candidate_concentration'
  | 'dominant_single_analog'

export interface AbstentionResult {
  abstain: boolean
  reasons: AbstentionReason[]
}

// --- Constants ---

const SUPPORT_SATURATION = 20
const MISMATCH_PENALTY_FACTOR = 0.05

export const isObservationCount = (n: number) => Number.isSafeInteger(n) && n >= 0
export const isUnitMetric = (n: number) => Number.isFinite(n) && n >= 0 && n <= 1

// --- Evidence-Quality Scoring ---

export const computeEvidenceQualityScore = (input: EvidenceInput): number => {
  if (!isObservationCount(input.analogSupportCount) || !isObservationCount(input.mismatchCount)
    || !isUnitMetric(input.candidateConcentrationGini) || !isUnitMetric(input.top1AnalogWeight)
    || !isUnitMetric(input.analogFuturePathCoverage)) return 0

  // Component 1: analog support (0-1, saturates at SUPPORT_SATURATION)
  const supportScore = Math.min(input.analogSupportCount / SUPPORT_SATURATION, 1)

  // Component 2: concentration diversity (lower gini = better, invert)
  const diversityScore = 1 - Math.min(input.candidateConcentrationGini, 1)

  // Component 3: weight spread (lower top1 weight = better, invert)
  const spreadScore = 1 - Math.min(input.top1AnalogWeight, 1)

  // Component 4: coverage (direct, 0-1)
  const coverageScore = Math.max(0, Math.min(input.analogFuturePathCoverage, 1))

  // Component 5: mismatch penalty (reduces score)
  const mismatchPenalty = Math.min(input.mismatchCount * MISMATCH_PENALTY_FACTOR, 1)

  // Weighted combination
  const raw =
    0.25 * supportScore +
    0.20 * diversityScore +
    0.20 * spreadScore +
    0.25 * coverageScore -
    0.10 * mismatchPenalty

  const clamped = Math.max(0, Math.min(1, raw))
  return isFinite(clamped) ? clamped : 0
}

// --- Abstention Logic ---

export const shouldAbstain = (input: AbstentionInput): AbstentionResult => {
  const reasons: AbstentionReason[] = []

  if (!isObservationCount(input.analogSupportCount) || input.analogSupportCount < ABSTENTION_THRESHOLDS.minAnalogSupport) {
    reasons.push('insufficient_analog_support')
  }

  if (!isUnitMetric(input.candidateConcentrationGini)
    || input.candidateConcentrationGini > ABSTENTION_THRESHOLDS.maxCandidateConcentrationGini) {
    reasons.push('high_candidate_concentration')
  }

  if (!isUnitMetric(input.top1AnalogWeight) || input.top1AnalogWeight > ABSTENTION_THRESHOLDS.maxTop1AnalogWeight) {
    reasons.push('dominant_single_analog')
  }

  return { abstain: reasons.length > 0, reasons }
}

/** Persisted analog-v1 evidence and the serving reader must use the same five weights. */
export function computeCandidateConcentrationStats(similarities: number[]) {
  if (similarities.length === 0) {
    return { gini: 0, top1Weight: 0 }
  }

  const positive = similarities.map((value) => Math.max(0, value))
  const total = positive.reduce((sum, value) => sum + value, 0)
  if (total <= 0) {
    return { gini: 0, top1Weight: 0 }
  }

  const weights = positive.map((value) => value / total).sort((a, b) => a - b)
  const n = weights.length
  let weightedSum = 0
  for (let i = 0; i < n; i++) {
    weightedSum += (i + 1) * weights[i]
  }

  const gini = (2 * weightedSum) / (n * weights.reduce((sum, value) => sum + value, 0)) - (n + 1) / n

  return {
    gini: Math.max(0, Math.min(1, Math.round(gini * 1000) / 1000)),
    top1Weight: Math.max(...weights),
  }
}

export const computeEvidenceQuality = (input: {
  analogSupportCount: number
  candidateConcentrationGini: number
  top1AnalogWeight: number
}): { quality: EvidenceQuality; score: number } => {
  const thresholds = ABSTENTION_THRESHOLDS

  if (!isObservationCount(input.analogSupportCount) || !isUnitMetric(input.candidateConcentrationGini)
    || !isUnitMetric(input.top1AnalogWeight)) return { quality: 'low', score: 0 }
  const passCount = 3 - shouldAbstain(input).reasons.length

  const supportScore = Math.min(1, input.analogSupportCount / (thresholds.minAnalogSupport * 2))
  const giniScore = Math.max(0, 1 - input.candidateConcentrationGini)
  const weightScore = Math.max(0, 1 - input.top1AnalogWeight)
  const compositeScore = (supportScore * 0.4 + giniScore * 0.3 + weightScore * 0.3)

  let quality: EvidenceQuality
  if (passCount === 3) {
    quality = 'high'
  } else if (passCount >= 2) {
    quality = 'medium'
  } else {
    quality = 'low'
  }

  return {
    quality,
    score: Number.isFinite(compositeScore) ? Math.round(compositeScore * 100) / 100 : 0,
  }
}
