import { getServerSupabaseClient } from '@/lib/supabase/server-client'
import { DAY_MS, isCalendarDay } from '@/lib/tli/date-utils'
import {
  computeCandidateConcentrationStats, computeEvidenceQuality, isObservationCount, isUnitMetric as unit, shouldAbstain,
} from '@/lib/tli/forecast/evidence-quality'
import { ABSTENTION_THRESHOLDS } from '@/lib/tli/forecast/types'
import { isAuditedHistory, type ObservedEpisode as Episode, type AuditedLabel as Label } from '@/lib/tli/analog/completed-episode'
import type { AnalogCandidatesV1, QuerySnapshotV1 } from '@/lib/tli/analog/types'

export interface AnalogCandidateServingRow {
  id: string
  candidate_theme_id: string
  candidate_episode_id: string
  similarity_score: number
  feature_sim: number | null
  curve_sim: number | null
  keyword_sim: number | null
  rank: number
}

export interface AnalogEvidenceServingRow {
  candidate_id: string
  candidate_episode_id: string
  analog_future_path_summary: {
    peak_day: number
    total_days: number
    final_stage: string
    post_peak_drawdown: number | null
  }
  retrieval_reason: string
  mismatch_summary: string | null
  evidence_quality: 'high' | 'medium' | 'low'
  evidence_quality_score: number
  analog_support_count: number
  candidate_concentration_gini: number
  top1_analog_weight: number
}

type Snapshot = Pick<QuerySnapshotV1, 'id' | 'theme_id' | 'episode_id' | 'snapshot_date' | 'source_data_cutoff'
  | 'reconstruction_status' | 'days_since_episode_start'>
type Candidate = AnalogCandidateServingRow & Pick<AnalogCandidatesV1, 'is_future_aligned' | 'retrieval_surface'
  | 'reranker_version' | 'query_theme_id' | 'query_snapshot_id'>
type Evidence = AnalogEvidenceServingRow & { query_snapshot_id: string; query_theme_id: string }

const limit = ABSTENTION_THRESHOLDS.minAnalogSupport

/** Never renormalize an incomplete top five after dropping failed, mismatched or censored evidence. */
export function validateAlignedAnalogs(snapshot: Snapshot, candidates: Candidate[], evidence: Evidence[], episodes: Episode[], labels: Label[]) {
  const cutoff = snapshot.source_data_cutoff
  if (snapshot.reconstruction_status !== 'success' || !isCalendarDay(cutoff)
    || !isCalendarDay(snapshot.snapshot_date) || cutoff > snapshot.snapshot_date
    || !isObservationCount(snapshot.days_since_episode_start)
    || candidates.length !== limit || evidence.length !== limit
    || new Set(candidates.map(c => c.candidate_theme_id)).size !== limit
    || new Set(candidates.map(c => c.id)).size !== limit) return null

  const episodeById = new Map(episodes.map(e => [e.id, e]))
  const evidenceByCandidateId = new Map(evidence.map(e => [e.candidate_id, e]))
  const labelByEpisodeId = new Map(labels.map(l => [l.episode_id, l]))
  if (candidates.some(c => !unit(c.similarity_score) || c.similarity_score === 0)) return null
  const { gini, top1Weight } = computeCandidateConcentrationStats(candidates.map(c => c.similarity_score))
  const stats = { analogSupportCount: candidates.length, candidateConcentrationGini: gini, top1AnalogWeight: top1Weight }
  if (shouldAbstain(stats).abstain) return null
  const expected = computeEvidenceQuality(stats)

  if (episodes.length !== limit || labels.length !== limit || episodeById.size !== limit || labelByEpisodeId.size !== limit) return null
  for (const [index, c] of candidates.entries()) {
    const episode = episodeById.get(c.candidate_episode_id)
    const label = labelByEpisodeId.get(c.candidate_episode_id)
    const row = evidenceByCandidateId.get(c.id)
    if (!c.is_future_aligned || c.retrieval_surface !== 'future_aligned_reranker'
      || !c.reranker_version?.trim() || c.reranker_version !== candidates[0].reranker_version
      || c.query_snapshot_id !== snapshot.id || c.query_theme_id !== snapshot.theme_id
      || c.candidate_theme_id === snapshot.theme_id || c.candidate_episode_id === snapshot.episode_id
      || c.rank !== index + 1) return null
    if (!episode || episode.theme_id !== c.candidate_theme_id || !isAuditedHistory(episode, label, cutoff)) return null
    if (!episode.primary_peak_date || !episode.episode_end) return null
    const start = Date.parse(episode.episode_start)
    const path = row?.analog_future_path_summary
    if (!row || row.query_snapshot_id !== snapshot.id || row.query_theme_id !== snapshot.theme_id
      || row.candidate_episode_id !== c.candidate_episode_id
      || !path || path.peak_day !== (Date.parse(episode.primary_peak_date) - start) / DAY_MS
      || path.total_days !== (Date.parse(episode.episode_end) - start) / DAY_MS
      || path.total_days < snapshot.days_since_episode_start
      || path.post_peak_drawdown == null || !unit(path.post_peak_drawdown)
      || !['Dormant', 'Emerging', 'Growth', 'Peak', 'Decline'].includes(path.final_stage)
      || row.analog_support_count !== candidates.length || row.candidate_concentration_gini !== gini
      || !unit(row.top1_analog_weight) || Math.abs(row.top1_analog_weight - top1Weight) > 1e-12
      || row.evidence_quality !== expected.quality || row.evidence_quality_score !== expected.score) return null
  }
  return { snapshot, candidates, evidenceByCandidateId, episodeById }
}

export async function loadAlignedAnalogs(themeId: string) {
  const db = getServerSupabaseClient()
  const { data: snapshot, error } = await db.from('query_snapshot_v1')
    .select('id, theme_id, episode_id, snapshot_date, source_data_cutoff, days_since_episode_start, reconstruction_status')
    .eq('theme_id', themeId)
    .order('snapshot_date', { ascending: false })
    .order('id', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (error || !snapshot || snapshot.reconstruction_status !== 'success') {
    return { data: null, error, reason: 'snapshot_missing' }
  }
  const { data: candidates, error: candidateError } = await db.from('analog_candidates_v1')
    .select('id, query_theme_id, query_snapshot_id, candidate_theme_id, candidate_episode_id, similarity_score, feature_sim, curve_sim, keyword_sim, rank, is_future_aligned, retrieval_surface, reranker_version')
    .eq('query_snapshot_id', snapshot.id)
    .eq('query_theme_id', themeId)
    .eq('is_future_aligned', true)
    .eq('retrieval_surface', 'future_aligned_reranker')
    .order('rank', { ascending: true })
    .limit(limit)
  if (candidateError || candidates?.length !== limit) {
    return { data: null, error: candidateError, reason: 'analog_artifacts_missing' }
  }

  const episodeIds = candidates.map(c => c.candidate_episode_id)
  const [evidence, episodes, labels] = await Promise.all([
    db.from('analog_evidence_v1')
      .select('query_snapshot_id, query_theme_id, candidate_id, candidate_episode_id, analog_future_path_summary, retrieval_reason, mismatch_summary, evidence_quality, evidence_quality_score, analog_support_count, candidate_concentration_gini, top1_analog_weight')
      .eq('query_snapshot_id', snapshot.id)
      .in('candidate_id', candidates.map(c => c.id)),
    db.from('episode_registry_v1')
      .select('id, theme_id, is_active, episode_start, episode_end, primary_peak_date, boundary_source_start, boundary_source_end')
      .in('id', episodeIds),
    db.from('label_table_v1')
      .select('episode_id, theme_id, source_data_cutoff, is_completed, is_promotion_eligible, peak_date, boundary_source')
      .in('episode_id', episodeIds),
  ])
  const readError = evidence.error ?? episodes.error ?? labels.error
  const data = readError ? null : validateAlignedAnalogs(
    snapshot, candidates, evidence.data ?? [], episodes.data ?? [], labels.data ?? [],
  )
  return { data, error: readError, reason: data ? undefined : 'analog_artifacts_incomplete' }
}
