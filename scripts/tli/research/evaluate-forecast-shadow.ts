/**
 * TCAR-017: Shadow Evaluation Orchestrator
 *
 * Aggregates slice-level live query data and delegates
 * to the ship gate evaluator for a cutover verdict.
 * Pure function — no DB calls.
 */
import { evaluateShipGate, type ShipGateInput, type ShipGateVerdict } from './forecast-ship-gate'
import { isObservationCount, isUnitMetric } from '@/lib/tli/forecast/evidence-quality'
import type { ForecastHorizon } from '@/lib/tli/forecast/types'

// --- Types ---

export interface ShadowEvalInput {
  shadowWeeks: number
  liveQueryRows: { sliceName: string; queryCount: number; ece: number }[]
  ibsBaseline: number
  ibsCandidate: number
  brierBaseline: Record<ForecastHorizon, number>
  brierCandidate: Record<ForecastHorizon, number>
  globalECE: number
  confidenceGating: {
    analogSupport: number
    candidateConcentrationGini: number
    top1AnalogWeight: number
  }
}

export interface ShadowEvalResult {
  shipGateVerdict: ShipGateVerdict
  totalLiveQueries: number
  sliceSummaries: Record<string, { liveQueries: number; ece: number }>
}

// --- Shadow Evaluation ---

export const evaluateForecastShadow = (input: ShadowEvalInput): ShadowEvalResult => {
  const groups = new Map<string, { liveQueries: number; ece: number }>()
  let rejectedLiveQueryRows = 0
  let totalLiveQueries = 0
  for (const row of input.liveQueryRows) {
    if (typeof row.sliceName !== 'string' || !row.sliceName.trim() || !isObservationCount(row.queryCount)
      || !isUnitMetric(row.ece) || !Number.isSafeInteger(totalLiveQueries + row.queryCount)) {
      rejectedLiveQueryRows++
      continue
    }

    const existing = groups.get(row.sliceName)
    if (existing) {
      // Accumulate: weighted ECE by query count, sum queries
      const totalQueries = existing.liveQueries + row.queryCount
      existing.ece = totalQueries > 0
        ? (existing.ece * existing.liveQueries + row.ece * row.queryCount) / totalQueries
        : 0
      existing.liveQueries = totalQueries
    } else {
      groups.set(row.sliceName, { liveQueries: row.queryCount, ece: row.ece })
    }
    totalLiveQueries += row.queryCount
  }

  const sliceSummaries = Object.fromEntries(groups)
  const shipGateInput: ShipGateInput = {
    rejectedLiveQueryRows,
    prospectiveShadowWeeks: input.shadowWeeks,
    totalLiveQueries,
    ibsBaseline: input.ibsBaseline,
    ibsCandidate: input.ibsCandidate,
    brierScores: {
      baseline: input.brierBaseline,
      candidate: input.brierCandidate,
    },
    globalECE: input.globalECE,
    sliceSummaries,
    confidenceGating: input.confidenceGating,
  }

  return {
    shipGateVerdict: evaluateShipGate(shipGateInput),
    totalLiveQueries,
    sliceSummaries,
  }
}
