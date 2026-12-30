/**
 * TCAR-018: Forecast Reader — fail-closed serving reader backed by forecast_control_v1.
 */

import { getServerSupabaseClient } from '@/lib/supabase/server-client'
import {
  buildAnalogEvidencePayload,
  buildForecastPayload,
  type AnalogEvidencePayload,
  type ForecastPayload,
} from '@/lib/tli/forecast/api-payloads'
import {
  computeAnalogWeightedForecast,
  computePostPeakRisk,
} from '@/lib/tli/forecast/model'
import { shouldAbstain } from '@/lib/tli/forecast/evidence-quality'
import { computeSurvivalHead } from '@/lib/tli/forecast/survival'
import type { ThemeForecastControl } from '@/lib/tli/types/api'
import { loadAlignedAnalogs, type AnalogCandidateServingRow, type AnalogEvidenceServingRow } from './aligned-analog-reader'
import type { ComparisonRow } from './build-comparisons'
import {
  loadRollbackTarget,
  readServingVersion,
  type ControlPlaneState,
} from '@/scripts/tli/comparison/forecast-serving'
import type { Stage } from '@/lib/tli/types/db'

export type ForecastReaderResult = ThemeForecastControl

export interface ServedForecastBundle {
  control: ForecastReaderResult
  forecast: ForecastPayload | null
  analogEvidence: AnalogEvidencePayload | null
  comparisonRows: ComparisonRow[]
}

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value)

const normalizeSummary = (
  summary: AnalogEvidenceServingRow['analog_future_path_summary'] | null | undefined,
): AnalogEvidenceServingRow['analog_future_path_summary'] | null => {
  if (!summary) return null
  if (!isFiniteNumber(summary.peak_day) || !isFiniteNumber(summary.total_days)) return null
  if (typeof summary.final_stage !== 'string' || summary.final_stage.length === 0) return null

  return {
    peak_day: summary.peak_day,
    total_days: summary.total_days,
    final_stage: summary.final_stage,
    post_peak_drawdown: isFiniteNumber(summary.post_peak_drawdown)
      ? summary.post_peak_drawdown
      : null,
  }
}

const mapControlState = (row: {
  production_version: string
  serving_status: ControlPlaneState['servingStatus']
  cutover_ready: boolean
  rollback_target_version: string | null
  fail_closed_verified: boolean
  ship_verdict_artifact_id: string | null
}): ControlPlaneState => ({
  productionVersion: row.production_version,
  servingStatus: row.serving_status,
  cutoverReady: row.cutover_ready,
  rollbackTargetVersion: row.rollback_target_version,
  failClosedVerified: row.fail_closed_verified,
  shipVerdictArtifactId: row.ship_verdict_artifact_id,
})

const mapReaderResult = (controlState: ControlPlaneState): ForecastReaderResult => {
  const serving = readServingVersion(controlState)
  const rollback = loadRollbackTarget(controlState)

  return {
    serving: serving.serving,
    version: serving.version,
    rollbackAvailable: rollback.available,
    rollbackVersion: rollback.version,
    reason: serving.reason,
  }
}

async function loadLatestControlState(): Promise<ControlPlaneState | null> {
  const supabase = getServerSupabaseClient()
  const { data, error } = await supabase
    .from('forecast_control_v1')
    .select('production_version, serving_status, cutover_ready, rollback_target_version, fail_closed_verified, ship_verdict_artifact_id')
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (error || !data) return null
  return mapControlState(data)
}

function buildServedComparisons(input: {
  currentDay: number
  candidates: AnalogCandidateServingRow[]
  evidenceByCandidateId: Map<string, AnalogEvidenceServingRow>
}): ComparisonRow[] {
  const rows: ComparisonRow[] = []

  for (const candidate of input.candidates) {
    const evidence = input.evidenceByCandidateId.get(candidate.id)
    const summary = normalizeSummary(evidence?.analog_future_path_summary)
    if (!evidence || !summary) continue

    rows.push({
      id: candidate.id,
      past_theme_id: candidate.candidate_theme_id,
      similarity_score: candidate.similarity_score,
      current_day: input.currentDay,
      past_peak_day: summary.peak_day,
      past_total_days: summary.total_days,
      message: evidence.retrieval_reason,
      feature_sim: candidate.feature_sim,
      curve_sim: candidate.curve_sim,
      keyword_sim: candidate.keyword_sim,
      past_peak_score: null,
      past_final_stage: summary.final_stage,
      past_decline_days: Math.max(summary.total_days - summary.peak_day, 0),
      supportCount: evidence.analog_support_count,
      confidenceTier: evidence.evidence_quality,
      sourceSurface: null,
      calibrationVersion: null,
      weightVersion: null,
    })
  }

  return rows
}

function buildServedForecastArtifacts(input: {
  candidates: AnalogCandidateServingRow[]
  evidenceByCandidateId: Map<string, AnalogEvidenceServingRow>
}): {
  forecast: ForecastPayload | null
  analogEvidence: AnalogEvidencePayload | null
} {
  const analogs = input.candidates.flatMap((candidate) => {
    const evidence = input.evidenceByCandidateId.get(candidate.id)
    const summary = normalizeSummary(evidence?.analog_future_path_summary)
    if (!evidence || !summary) return []

    return [{
      candidate,
      evidence,
      summary,
    }]
  })

  if (analogs.length === 0) {
    return { forecast: null, analogEvidence: null }
  }

  const canonicalEvidence = analogs[0].evidence
  const forecastInput = analogs.map(({ candidate, summary }) => ({
    weight: candidate.similarity_score,
    peakDay: summary.peak_day,
    totalDays: summary.total_days,
    finalStage: summary.final_stage as Stage,
    postPeakDrawdown: summary.post_peak_drawdown,
  }))

  const forecast = computeAnalogWeightedForecast(forecastInput, { stage2Passed: true })
  const survival = computeSurvivalHead(
    forecastInput.map((analog) => ({ weight: analog.weight, peakDay: analog.peakDay })),
  )
  const postPeakRisk = computePostPeakRisk(forecastInput)
  const abstention = shouldAbstain({
    analogSupportCount: canonicalEvidence.analog_support_count,
    candidateConcentrationGini: canonicalEvidence.candidate_concentration_gini,
    top1AnalogWeight: canonicalEvidence.top1_analog_weight,
  })

  return {
    forecast: buildForecastPayload({
      probabilities: forecast.probabilities,
      expectedPeakDay: Math.round(forecast.expectedPeakDay),
      confidence: forecast.confidence,
      survivalProbabilities: survival.survivalProbabilities,
      medianTimeToPeak: survival.medianTimeToPeak,
      postPeakExpectedDrawdown: postPeakRisk.expectedDrawdown,
      severeDrawdownProb: postPeakRisk.severeDrawdownProb,
      evidenceQualityScore: canonicalEvidence.evidence_quality_score,
      abstain: abstention.abstain,
      abstentionReasons: abstention.reasons,
    }),
    analogEvidence: buildAnalogEvidencePayload({
      analogCount: analogs.length,
      topAnalogs: analogs.map(({ candidate, summary }) => ({
        episodeId: candidate.candidate_episode_id,
        themeId: candidate.candidate_theme_id,
        similarity: candidate.similarity_score,
        peakDay: summary.peak_day,
        totalDays: summary.total_days,
      })),
      concentrationGini: canonicalEvidence.candidate_concentration_gini,
      top1Weight: canonicalEvidence.top1_analog_weight,
      evidenceQuality: canonicalEvidence.evidence_quality,
    }),
  }
}

export const readForecastForTheme = (controlState: ControlPlaneState): ForecastReaderResult =>
  mapReaderResult(controlState)

export const shouldAllowLegacyComparisonFallback = (
  control: ForecastReaderResult,
): boolean => !control.serving

export async function loadServedForecastBundle(themeId: string): Promise<ServedForecastBundle> {
  const controlState = await loadLatestControlState()
  if (!controlState) {
    return {
      control: {
        serving: false,
        version: null,
        rollbackAvailable: false,
        rollbackVersion: null,
        reason: 'control_row_missing',
      },
      forecast: null,
      analogEvidence: null,
      comparisonRows: [],
    }
  }

  const control = mapReaderResult(controlState)
  if (!control.serving) {
    return {
      control,
      forecast: null,
      analogEvidence: null,
      comparisonRows: [],
    }
  }

  const result = await loadAlignedAnalogs(themeId)
  if (!result.data) {
    return {
      control: { ...control, serving: false, version: null, reason: result.reason ?? 'analog_artifacts_incomplete' },
      forecast: null,
      analogEvidence: null,
      comparisonRows: [],
    }
  }
  const { snapshot, candidates, evidenceByCandidateId } = result.data
  const comparisonRows = buildServedComparisons({
    currentDay: snapshot.days_since_episode_start,
    candidates,
    evidenceByCandidateId,
  })
  const { forecast, analogEvidence } = buildServedForecastArtifacts({
    candidates,
    evidenceByCandidateId,
  })

  if (comparisonRows.length === 0 || !forecast || !analogEvidence) {
    return {
      control: { ...control, serving: false, version: null, reason: 'analog_artifacts_incomplete' },
      forecast: null,
      analogEvidence: null,
      comparisonRows: [],
    }
  }

  return {
    control,
    forecast,
    analogEvidence,
    comparisonRows,
  }
}
