import { describe, expect, it } from 'vitest'
import type { RetrievalCandidate } from '@/lib/tli/analog/baselines'
import {
  aggregateRetrievalCandidates,
  buildCorpusEpisodeObservation,
  buildMismatchSummary,
  buildRetrievalReason,
  computeKeywordSimilarity,
  computeCandidateConcentrationStats,
  selectCandidateEpisodeCorpus,
} from '../comparison/materialize-phase0-artifacts'

describe('aggregateRetrievalCandidates', () => {
  it('merges duplicate episode candidates across retrieval surfaces and keeps the best score', () => {
    const candidates: RetrievalCandidate[] = [
      {
        episodeId: 'ep-1',
        themeId: 'theme-1',
        rank: 1,
        retrievalSurface: 'price_volume_knn',
        similarityScore: 0.71,
        featureSim: 0.71,
        curveSim: null,
        dtwDistance: null,
        regimeMatch: false,
      },
      {
        episodeId: 'ep-1',
        themeId: 'theme-1',
        rank: 2,
        retrievalSurface: 'dtw_baseline',
        similarityScore: 0.82,
        featureSim: null,
        curveSim: 0.82,
        dtwDistance: 0.12,
        regimeMatch: false,
      },
      {
        episodeId: 'ep-2',
        themeId: 'theme-2',
        rank: 1,
        retrievalSurface: 'regime_filtered_nn',
        similarityScore: 0.75,
        featureSim: 0.75,
        curveSim: 0.7,
        dtwDistance: null,
        regimeMatch: true,
      },
    ]

    const aggregated = aggregateRetrievalCandidates({ candidates, topN: 5 })

    expect(aggregated).toHaveLength(2)
    expect(aggregated[0].candidateEpisodeId).toBe('ep-1')
    expect(aggregated[0].retrievalSurface).toBe('dtw_baseline')
    expect(aggregated[0].curveSim).toBe(0.82)
    expect(aggregated[0].featureSim).toBeNull()
    expect(aggregated[0].regimeMatch).toBe(false)
    const tied = candidates.map(c => ({ ...c, similarityScore: 0.6 }))
    const invalid = { ...candidates[1], episodeId: 'invalid', similarityScore: Number.NaN }
    const stable = aggregateRetrievalCandidates({ candidates: [invalid, ...tied] })
    expect(stable).toHaveLength(2)
    expect(stable).toEqual(aggregateRetrievalCandidates({ candidates: tied.reverse() }))
    expect(new Set(stable.map(c => c.candidateThemeId)).size).toBe(2)
  })
})

describe('selectCandidateEpisodeCorpus', () => {
  const completedEpisode = {
    id: 'ep-completed',
    theme_id: 'theme-completed',
    episode_number: 1,
    boundary_source_start: 'observed' as const,
    boundary_source_end: 'observed' as const,
    episode_start: '2026-01-01',
    episode_end: '2026-02-01',
    is_active: false,
    multi_peak: false,
    primary_peak_date: '2026-01-15',
    peak_score: 80,
    policy_versions: {},
  }

  const activeEpisode = {
    ...completedEpisode,
    id: 'ep-active',
    theme_id: 'theme-active',
    is_active: true,
    episode_end: null,
  }

  const label = {
    episode_id: completedEpisode.id, theme_id: completedEpisode.theme_id,
    source_data_cutoff: '2026-02-01', is_completed: true, peak_date: '2026-01-15',
  }
  const select = (episode: typeof completedEpisode | typeof activeEpisode, row: typeof label | null = label,
    cutoff = '2026-02-02') => selectCandidateEpisodeCorpus({
    completedEpisodes: [episode], labelsByEpisodeId: new Map(row ? [[episode.id, row]] : []),
    currentThemeId: 'theme-query', cutoff,
  })

  it('requires a finished episode with its own complete label strictly before the query cutoff', () => {
    expect(select(completedEpisode)).toEqual([completedEpisode])
    expect(select(completedEpisode, label, '2026-02-01')).toEqual([])
    expect(select(completedEpisode, label, '2026-01-20')).toEqual([])
    expect(select(completedEpisode, null)).toEqual([])
    expect(select(activeEpisode)).toEqual([])
    expect(select({ ...completedEpisode, theme_id: 'theme-query' })).toEqual([])
    expect(select({ ...completedEpisode, primary_peak_date: '2026-02-22' })).toEqual([])
    for (const invalid of [
      { ...label, is_completed: false }, { ...label, source_data_cutoff: '2026-02-02' },
      { ...label, source_data_cutoff: '2026-01-20' }, { ...label, theme_id: 'other' },
      { ...label, episode_id: 'other' }, { ...label, peak_date: '2026-02-10' },
    ]) expect(select(completedEpisode, invalid)).toEqual([])
  })

  it('does not invent a stage or an informative curve when a prefix has no evidence', () => {
    const theme = completedEpisode.theme_id
    const rows = ['2026-01-02', '2026-01-05', '2026-01-06'].map((time, i) =>
      ({ time, normalized: 5 + i, theme_id: theme }))
    const observe = (interest = rows, scoreDate = '2026-01-06') => buildCorpusEpisodeObservation({
      queryDay: 10, episode: completedEpisode,
      interestRows: new Map([[theme, interest]]), keywordRows: new Map(), newsRows: new Map(),
      scoreRows: new Map([[theme, [{ theme_id: theme, calculated_at: scoreDate, score: 20, stage: 'Growth' }]]]),
      keywordSupportCounts: new Map(),
    })
    expect(observe(rows, '2026-01-20')).toBeNull()
    expect(observe(rows.slice(0, 1))).toBeNull()
    expect(observe([rows[0], rows[0], rows[2]])).toBeNull()
    expect(observe(rows.map(row => ({ ...row, normalized: 0 })))).toBeNull()
    expect(observe()).toMatchObject({ stage: 'Growth', episodeEnd: '2026-02-01' })
  })

  it('never substitutes active themes when no completed episodes exist', () => {
    expect(selectCandidateEpisodeCorpus({
      completedEpisodes: [], labelsByEpisodeId: new Map(), currentThemeId: 'theme-query', cutoff: '2026-02-02',
    })).toEqual([])
  })
})

describe('computeCandidateConcentrationStats', () => {
  it('returns bounded concentration metrics', () => {
    const result = computeCandidateConcentrationStats([0.9, 0.5, 0.3])

    expect(result.gini).toBeGreaterThanOrEqual(0)
    expect(result.gini).toBeLessThanOrEqual(1)
    expect(result.top1Weight).toBeGreaterThan(0)
    expect(result.top1Weight).toBeLessThanOrEqual(1)
  })
})

describe('human-readable retrieval outputs', () => {
  it('builds retrieval reasons with surface and strength signals', () => {
    const reason = buildRetrievalReason({
      surface: 'regime_filtered_nn',
      featureSim: 0.8,
      curveSim: 0.75,
      keywordSim: 0.33,
      regimeMatch: true,
    })

    expect(reason).toContain('레짐')
    expect(reason).toContain('feature')
    expect(reason).toContain('curve')
    expect(reason).toContain('연관어')
  })

  it('builds mismatch summary only for materially different paths', () => {
    expect(buildMismatchSummary({
      queryDay: 41,
      candidatePeakDay: 15,
      candidateTotalDays: 70,
    })).toContain('정점 시점 차이')

    expect(buildMismatchSummary({
      queryDay: 41,
      candidatePeakDay: 39,
      candidateTotalDays: 45,
    })).toBeNull()
  })
})

describe('computeKeywordSimilarity', () => {
  it('returns a positive weighted jaccard score when keywords overlap', () => {
    const result = computeKeywordSimilarity({
      queryKeywords: new Set(['ai', '반도체']),
      candidateKeywords: new Set(['ai', '로봇']),
      keywordSupportCounts: new Map([
        ['ai', 10],
        ['반도체', 3],
        ['로봇', 5],
      ]),
    })

    expect(result).toBeGreaterThan(0)
  })

  it('returns zero when there is no overlap', () => {
    const result = computeKeywordSimilarity({
      queryKeywords: new Set(['ai']),
      candidateKeywords: new Set(['호텔']),
      keywordSupportCounts: new Map([
        ['ai', 10],
        ['호텔', 5],
      ]),
    })

    expect(result).toBe(0)
  })
})
