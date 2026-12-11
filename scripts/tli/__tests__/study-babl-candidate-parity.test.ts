import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AttentionStudyContract } from '@/scripts/tli/collectors/babl-phase-snapshot'

const db = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[] }))
vi.mock('@/scripts/tli/shared/supabase-admin', () => ({
  supabaseAdmin: { from: () => {
    const query = {
      select: () => query,
      eq: () => query,
      in: () => query,
      order: () => query,
      range: async (from: number, to: number) => ({ data: db.rows.slice(from, to + 1), error: null }),
    }
    return query
  } },
}))
import { resolveStudyThemeInput } from '@/scripts/tli/origins/forecast-origin-manifest'
import { loadStudyBablCandidates } from '@/scripts/tli/origins/origin-sources'

const ORIGIN_DATE = '2026-12-07'
const THEME_ID = '00756b98-b4e7-47da-a6f6-e402f043315a'
const OTHER_THEME_ID = '00000000-0000-4000-8000-000000000002'
const OBSERVATION_ID = '10000000-0000-4000-8000-000000000001'
const study = {
  babl_algorithm_version: 'comparison-v4-shadow-v1',
  babl_comparison_spec_version: 'comparison-v4-spec-v1',
  babl_evaluation_horizon_days: 14,
} as AttentionStudyContract

interface ObservationOverrides {
  readonly row?: Record<string, unknown>
  readonly run?: Record<string, unknown>
  readonly snapshot?: Record<string, unknown>
  readonly comparisonRun?: Record<string, unknown>
}

// 2026-12-07 운영 행: cutoff(09:00Z) 전에 끝난 run, pool 일치, comparison run만 failed.
const observation = ({ row, run, snapshot, comparisonRun }: ObservationOverrides = {}) => ({
  id: OBSERVATION_ID,
  theme_id: THEME_ID,
  phase: 'growth',
  payload_hash: 'hash-1',
  candidate_pool: 'peer',
  computed_at: '2026-12-07T08:26:25.511+00:00',
  snapshot_date: ORIGIN_DATE,
  algorithm_version: study.babl_algorithm_version,
  comparison_spec_version: study.babl_comparison_spec_version,
  evaluation_horizon_days: study.babl_evaluation_horizon_days,
  run: {
    source: 'babl_phase',
    status: 'complete',
    collected_at: '2026-12-07T08:29:43.678+00:00',
    completed_at: '2026-12-07T08:29:43.678+00:00',
    ...run,
  },
  snapshot: {
    theme_id: THEME_ID,
    snapshot_date: ORIGIN_DATE,
    phase: 'growth',
    algorithm_version: study.babl_algorithm_version,
    comparison_spec_version: study.babl_comparison_spec_version,
    evaluation_horizon_days: study.babl_evaluation_horizon_days,
    candidate_pool: 'peer',
    created_at: '2026-12-07T08:26:25.511+00:00',
    run_type: 'prod',
    comparison_run: {
      current_theme_id: THEME_ID,
      run_date: ORIGIN_DATE,
      algorithm_version: study.babl_algorithm_version,
      comparison_spec_version: study.babl_comparison_spec_version,
      run_type: 'prod',
      status: 'failed',
      candidate_pool: 'peer',
      ...comparisonRun,
    },
    ...snapshot,
  },
  ...row,
})

const resolveFor = async (rows: Record<string, unknown>[]) => {
  db.rows = rows
  const candidates = await loadStudyBablCandidates({ originDate: ORIGIN_DATE, themeIds: [THEME_ID], study })
  return resolveStudyThemeInput(THEME_ID, candidates.get(THEME_ID) ?? [])
}

describe('study B-Abl 후보는 046 bind_tli_study_origin과 같은 missing reason을 낸다', () => {
  beforeEach(() => {
    db.rows = []
  })

  it('comparison run만 failed면 pool 불일치가 아니라 no_matching_observation이다 (2026-11-30·12-07 회귀)', async () => {
    const input = await resolveFor([observation()])

    expect(input.babl_observation_id).toBeNull()
    expect(input.babl_missing_reason).toBe('no_matching_observation')
  })

  it('comparison run이 published면 observation을 고정한다', async () => {
    const input = await resolveFor([observation({ comparisonRun: { status: 'published' } })])

    expect(input.babl_observation_id).toBe(OBSERVATION_ID)
    expect(input.babl_missing_reason).toBeNull()
  })

  it('candidate_pool이 어긋날 때만 source_pool_mismatch다', async () => {
    const input = await resolveFor([observation({ row: { candidate_pool: 'archetype' } })])

    expect(input.babl_missing_reason).toBe('source_pool_mismatch')
  })

  it.each([
    ['snapshot created_at != observation computed_at', { snapshot: { created_at: '2026-12-07T08:26:25.512+00:00' } }],
    ['snapshot phase 불일치', { snapshot: { phase: 'peak' } }],
    ['snapshot theme 불일치', { snapshot: { theme_id: OTHER_THEME_ID } }],
    ['snapshot horizon 불일치', { snapshot: { evaluation_horizon_days: 7 } }],
    ['comparison run current_theme 불일치', { comparisonRun: { current_theme_id: OTHER_THEME_ID } }],
    ['comparison run run_date 불일치', { comparisonRun: { run_date: '2026-12-04' } }],
    ['comparison run run_type 비-prod', { comparisonRun: { run_type: 'shadow' } }],
    ['collection run source 불일치', { run: { source: 'naver_datalab' } }],
  ] as const)('046 JOIN에서 빠지는 행(%s)은 후보가 아니다', async (_label, overrides) => {
    const input = await resolveFor([
      observation({
        ...overrides,
        row: { candidate_pool: 'archetype' },
        run: { status: 'running', ...('run' in overrides ? overrides.run : {}) },
      }),
    ])

    expect(input.babl_missing_reason).toBe('no_matching_observation')
  })

  it('cutoff는 마이크로초까지 비교한다', async () => {
    const justAfter = '2026-12-07T09:00:00.000001+00:00'
    const input = await resolveFor([
      observation({
        row: { computed_at: justAfter },
        snapshot: { created_at: justAfter },
        comparisonRun: { status: 'published' },
      }),
    ])

    expect(input.babl_missing_reason).toBe('source_after_cutoff')
  })

  it('cutoff는 offset이 달라도 같은 시각으로 비교한다', async () => {
    const atCutoffKst = '2026-12-07T18:00:00+09:00'
    const input = await resolveFor([
      observation({
        row: { computed_at: atCutoffKst },
        run: { collected_at: atCutoffKst, completed_at: atCutoffKst },
        snapshot: { created_at: atCutoffKst },
        comparisonRun: { status: 'published' },
      }),
    ])

    expect(input.babl_observation_id).toBe(OBSERVATION_ID)
  })
})
