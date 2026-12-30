import { describe, expect, it, vi } from 'vitest'
import { loadAlignedAnalogs, validateAlignedAnalogs } from './aligned-analog-reader'

const { db } = vi.hoisted(() => ({ db: { from: vi.fn() } }))
vi.mock('@/lib/supabase/server-client', () => ({ getServerSupabaseClient: () => db }))

function fixture(): Parameters<typeof validateAlignedAnalogs> {
  const snapshot = {
    id: 'query', theme_id: 'current', episode_id: 'active', snapshot_date: '2026-12-10',
    source_data_cutoff: '2026-12-09', reconstruction_status: 'success' as const, days_since_episode_start: 20,
  }
  const candidates = Array.from({ length: 5 }, (_, i) => ({
    id: 'candidate-' + i, query_snapshot_id: snapshot.id, query_theme_id: snapshot.theme_id,
    candidate_theme_id: 'theme-' + i, candidate_episode_id: 'past-' + i, rank: i + 1,
    is_future_aligned: true, retrieval_surface: 'future_aligned_reranker' as const, reranker_version: 'test-v1',
    similarity_score: 0.8 - i * 0.02, feature_sim: null, curve_sim: null, keyword_sim: null,
  }))
  return [snapshot, candidates, candidates.map(c => ({
    query_snapshot_id: snapshot.id, query_theme_id: snapshot.theme_id, candidate_id: c.id,
    candidate_episode_id: c.candidate_episode_id, retrieval_reason: 'test', mismatch_summary: null,
    analog_future_path_summary: { peak_day: 5, total_days: 24, final_stage: 'Decline', post_peak_drawdown: 0.3 },
    analog_support_count: 5, candidate_concentration_gini: 0.021, top1_analog_weight: 0.8 / 3.8,
    evidence_quality: 'high', evidence_quality_score: 0.73,
  })), candidates.map(c => ({
    id: c.candidate_episode_id, theme_id: c.candidate_theme_id, is_active: false, episode_end: '2026-12-04',
    episode_start: '2026-11-10', primary_peak_date: '2026-11-15',
    boundary_source_start: 'observed', boundary_source_end: 'observed',
  })), candidates.map(c => ({
    episode_id: c.candidate_episode_id, theme_id: c.candidate_theme_id, source_data_cutoff: '2026-12-08',
    peak_date: '2026-11-15', boundary_source: 'observed',
    is_completed: true, is_promotion_eligible: true,
  }))]
}

describe('shared forecast and historical comparison boundary', () => {
  it('accepts five distinct, complete, aligned and observed matches', () => {
    const result = validateAlignedAnalogs(...fixture())
    expect(result?.candidates).toHaveLength(5)
    expect(result?.evidenceByCandidateId.size).toBe(5)
  })

  it('keeps zero observed drawdown distinct from an unobserved value', () => {
    const rows = fixture()
    rows[2][0].analog_future_path_summary.post_peak_drawdown = 0
    expect(validateAlignedAnalogs(...rows)).not.toBeNull()
  })

  const cases: [string, (rows: ReturnType<typeof fixture>) => void][] = [
    ['partial latest snapshot', ([q]) => { q.reconstruction_status = 'partial' }],
    ['query source in the future', ([q]) => { q.source_data_cutoff = '2026-12-11' }],
    ['shadow candidates', ([, c]) => { c[0].is_future_aligned = false }],
    ['unranked baseline', ([, c]) => { c[0].retrieval_surface = 'dtw_baseline' }],
    ['mixed model versions', ([, c]) => { c[0].reranker_version = 'v0' }],
    ['rank gap', ([, c]) => { c[4].rank = 6 }],
    ['same theme', ([q, c]) => { c[2].candidate_theme_id = q.theme_id }],
    ['duplicate theme', ([, c,, e, l]) => {
      c[1].candidate_theme_id = e[1].theme_id = l[1].theme_id = c[0].candidate_theme_id
    }],
    ['evidence from another episode', ([,, r]) => { r[1].candidate_episode_id = 'stray' }],
    ['missing evidence', ([,, r]) => { r.pop() }],
    ['active peer', ([,,, e]) => { e[2].is_active = true }],
    ['unseen outcome', ([q,,, e]) => { e[0].episode_end = q.source_data_cutoff }],
    ['inferred start', ([,,, e]) => { e[3].boundary_source_start = 'inferred-v1' }],
    ['late completion', ([q,,,, l]) => { l[4].source_data_cutoff = q.source_data_cutoff }],
    ['invalid start', ([,,, e]) => { e[1].episode_start = '2026-11-31' }],
    ['peak after close', ([,,, e, l]) => { e[0].primary_peak_date = l[0].peak_date = '2026-12-05' }],
    ['mismatched peak', ([,,,, l]) => { l[4].peak_date = '2026-11-14' }],
    ['non-native label', ([,,,, l]) => { l[3].boundary_source = 'imported' }],
    ['duplicate label', ([,,,, l]) => { l.push(l[0]) }],
    ['duplicate episode', ([,,, e]) => { e.push(e[0]) }],
    ['unapproved label', ([,,,, l]) => { l[2].is_promotion_eligible = false }],
    ['insufficient support', ([,, r]) => { r[3].analog_support_count = 4 }],
    ['overstated support', ([,, r]) => { r[3].analog_support_count = 12 }],
    ['inconsistent Gini', ([,, r]) => { r[2].candidate_concentration_gini = 0.1 }],
    ['stale weight', ([,, r]) => { r[1].top1_analog_weight = 0.32 }],
    ['stale quality', ([,, r]) => { r[0].evidence_quality_score = 0.95 }],
    ['impossible peak', ([,, r]) => { r[4].analog_future_path_summary.peak_day = 25 }],
    ['peak offset contradicts dates', ([,, r]) => { r[1].analog_future_path_summary.peak_day++ }],
    ['length contradicts dates', ([,, r]) => { r[4].analog_future_path_summary.total_days++ }],
    ['negative drawdown', ([,, r]) => { r[2].analog_future_path_summary.post_peak_drawdown = -0.1 }],
    ['nonfinite drawdown', ([,, r]) => { r[2].analog_future_path_summary.post_peak_drawdown = NaN }],
    ['missing drawdown', ([,, r]) => { r[2].analog_future_path_summary.post_peak_drawdown = null }],
    ['impossible drawdown', ([,, r]) => { r[3].analog_future_path_summary.post_peak_drawdown = 1.1 }],
    ['past shorter than the query', ([q]) => { q.days_since_episode_start = 25 }],
    ['invalid query day', ([q]) => { q.days_since_episode_start = -1 }],
    ['nonfinite weight', ([, c]) => { c[2].similarity_score = NaN }],
    ['dominant weight despite reported balance', ([, c]) => { c.slice(1).forEach(row => { row.similarity_score = 0.1 }) }],
  ]
  it.each(cases)('suppresses the entire set for %s', (_reason, mutate) => {
    const rows = fixture()
    mutate(rows)
    expect(validateAlignedAnalogs(...rows)).toBeNull()
  })

  it('filters the shadow surfaces before the top-five limit and never falls back to an older snapshot', async () => {
    const [q] = fixture()
    const query = {
      select: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(), maybeSingle: vi.fn().mockResolvedValue({ data: q, error: null }),
      data: [], error: null,
    }
    db.from.mockReturnValue(query)
    expect((await loadAlignedAnalogs(q.theme_id)).data).toBeNull()
    expect(query.eq).toHaveBeenCalledWith('is_future_aligned', true)
    expect(query.eq).toHaveBeenCalledWith('retrieval_surface', 'future_aligned_reranker')
    expect(query.limit).toHaveBeenLastCalledWith(5)
    expect(query.eq.mock.invocationCallOrder.at(-1)).toBeLessThan(query.limit.mock.invocationCallOrder.at(-1)!)
    expect(db.from).toHaveBeenCalledTimes(2)
  })
})
