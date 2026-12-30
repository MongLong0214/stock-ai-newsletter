/**
 * TCAR-017: Forecast Ship Gate and Shadow Evaluator
 *
 * Evaluates whether a forecast model candidate should be promoted to production.
 * Uses GATE_THRESHOLDS.forecastShip for all threshold checks.
 * All functions are PURE (no DB calls).
 */
import { isObservationCount, isUnitMetric, shouldAbstain } from '@/lib/tli/forecast/evidence-quality'
import { FORECAST_HORIZONS, GATE_THRESHOLDS } from '@/lib/tli/forecast/types'
import type { ForecastHorizon } from '@/lib/tli/forecast/types'

// --- Types ---

export interface BrierScoreSet {
  baseline: Record<ForecastHorizon, number>
  candidate: Record<ForecastHorizon, number>
}

export interface SliceSummary {
  liveQueries: number
  ece: number
}

export interface ShipGateInput {
  /** Skipped rows may be omitted from displayed totals, never from the verdict. */
  rejectedLiveQueryRows?: number
  prospectiveShadowWeeks: number
  totalLiveQueries: number
  ibsBaseline: number
  ibsCandidate: number
  brierScores: BrierScoreSet
  globalECE: number
  sliceSummaries: Record<string, SliceSummary>
  confidenceGating: {
    analogSupport: number
    candidateConcentrationGini: number
    top1AnalogWeight: number
  }
}

export type ShipGateFailure =
  | 'invalid_metrics'
  | 'insufficient_shadow_weeks'
  | 'insufficient_live_queries'
  | 'no_slice_coverage'
  | 'insufficient_slice_live_queries'
  | 'insufficient_ibs_improvement'
  | 'insufficient_brier_improvement'
  | 'global_ece_too_high'
  | 'worst_slice_ece_too_high'
  | 'confidence_gating_not_met'

export interface ShipGateMetrics {
  prospectiveShadowWeeks: number
  totalLiveQueries: number
  ibsRelativeImprovement: number
  brierImprovingHorizons: number
  globalECE: number
  worstSliceECE: number
  confidenceGatingPassed: boolean
}

export interface ShipGateVerdict {
  cutoverRecommended: boolean
  failedCriteria: ShipGateFailure[]
  metrics: ShipGateMetrics
}

// --- Ship Gate Evaluation ---

const T = GATE_THRESHOLDS.forecastShip

export const evaluateShipGate = (input: ShipGateInput): ShipGateVerdict => {
  const failedCriteria: ShipGateFailure[] = []

  const cg = input.confidenceGating
  const slices = Object.entries(input.sliceSummaries)
  if ((input.rejectedLiveQueryRows ?? 0) !== 0
    || !isObservationCount(input.prospectiveShadowWeeks) || !isObservationCount(input.totalLiveQueries)
    || !isUnitMetric(input.ibsBaseline) || !isUnitMetric(input.ibsCandidate) || !isUnitMetric(input.globalECE)
    || !FORECAST_HORIZONS.every(h => isUnitMetric(input.brierScores.baseline[h]) && isUnitMetric(input.brierScores.candidate[h]))
    || !slices.every(([name, s]) => name.trim() && isObservationCount(s.liveQueries)
      && s.liveQueries <= input.totalLiveQueries && isUnitMetric(s.ece))
    || !isObservationCount(cg.analogSupport) || !isUnitMetric(cg.candidateConcentrationGini) || !isUnitMetric(cg.top1AnalogWeight)) {
    failedCriteria.push('invalid_metrics')
  }

  // 1. Prospective shadow weeks
  if (input.prospectiveShadowWeeks < T.minProspectiveShadowWeeks) {
    failedCriteria.push('insufficient_shadow_weeks')
  }

  // 2. Total live queries
  if (input.totalLiveQueries < T.minLiveQueries) {
    failedCriteria.push('insufficient_live_queries')
  }

  // 3. Slice coverage existence
  if (slices.length === 0) {
    failedCriteria.push('no_slice_coverage')
  }

  // 4. Per-slice live queries
  const hasInsufficientSlice = slices.some(([, s]) => s.liveQueries < T.minSliceLiveQueries)
  if (hasInsufficientSlice) {
    failedCriteria.push('insufficient_slice_live_queries')
  }

  // 5. IBS relative improvement
  const ibsRelativeImprovement = computeIBSRelativeImprovement(
    input.ibsBaseline,
    input.ibsCandidate,
  )
  if (ibsRelativeImprovement < T.ibsRelativeImprovement) {
    failedCriteria.push('insufficient_ibs_improvement')
  }

  // 6. Brier improvement across horizons
  const brierImprovingHorizons = countImprovingHorizons(input.brierScores)
  if (brierImprovingHorizons < T.brierMinImprovingHorizons) {
    failedCriteria.push('insufficient_brier_improvement')
  }

  // 7. Global ECE
  if (input.globalECE > T.globalEceCeiling) {
    failedCriteria.push('global_ece_too_high')
  }

  // 8. Worst slice ECE
  const worstSliceECE = computeWorstSliceECE(input.sliceSummaries)
  if (worstSliceECE > T.worstSliceEceCeiling) {
    failedCriteria.push('worst_slice_ece_too_high')
  }

  // 9. Confidence gating (required — fail-closed)
  const confidenceGatingPassed = !shouldAbstain({
    analogSupportCount: cg.analogSupport,
    candidateConcentrationGini: cg.candidateConcentrationGini,
    top1AnalogWeight: cg.top1AnalogWeight,
  }).abstain
  if (!confidenceGatingPassed) {
    failedCriteria.push('confidence_gating_not_met')
  }

  const metrics: ShipGateMetrics = {
    prospectiveShadowWeeks: input.prospectiveShadowWeeks,
    totalLiveQueries: input.totalLiveQueries,
    ibsRelativeImprovement,
    brierImprovingHorizons,
    globalECE: input.globalECE,
    worstSliceECE,
    confidenceGatingPassed,
  }

  return {
    cutoverRecommended: failedCriteria.length === 0,
    failedCriteria,
    metrics,
  }
}

// --- Internal helpers ---

const computeIBSRelativeImprovement = (
  baseline: number,
  candidate: number,
): number => {
  if (baseline <= 0) return 0
  return (baseline - candidate) / baseline
}

const countImprovingHorizons = (brierScores: BrierScoreSet): number => {
  let improvingCount = 0

  for (const h of FORECAST_HORIZONS) {
    const baselineScore = brierScores.baseline[h]
    const candidateScore = brierScores.candidate[h]

    if (baselineScore <= 0) continue

    const relativeImprovement = (baselineScore - candidateScore) / baselineScore
    if (relativeImprovement >= T.brierImprovementThreshold) {
      improvingCount++
    }
  }

  return improvingCount
}

const computeWorstSliceECE = (
  sliceSummaries: Record<string, SliceSummary>,
): number => {
  const sliceNames = Object.keys(sliceSummaries)
  if (sliceNames.length === 0) return 0

  let worst = 0
  for (const name of sliceNames) {
    if (sliceSummaries[name].ece > worst) {
      worst = sliceSummaries[name].ece
    }
  }
  return worst
}
